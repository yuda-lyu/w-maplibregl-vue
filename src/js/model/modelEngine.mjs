/**
 * modelEngine.mjs
 * 三維模型之繪製引擎(規則帳本 R33): 以一個 maplibre custom layer 承載全部模型, 共用一個 WebGLRenderer。
 * 本檔為獨立產物 w-maplibregl-vue-model 之進入點, three 只由此匯入; 元件本體不匯入本檔, 由使用端以 opt.modelEngine 給入
 */
import * as THREE from 'three'
import { createModelMatrix, getDepthRange, setDepth, getEye, getRay } from './modelMatrix.mjs'
import { readModel } from './readModel.mjs'
import { createModelRunner } from './modelRunner.mjs'
import { createModelScene } from './modelScene.mjs'
import workerSource from './modelWorkerInline.mjs'


const MODEL_LID = 'model-agg'
const NUM_LITE = 60000 //移動中各模型所畫之三角形數(約)
const MS_SLOW = 45 //移動中連續數格之間隔超過此時間(ms)者, 視為需要簡化
const NUM_SLOW = 4


//繪圖裝置是否為軟體繪圖(沒有顯示卡), 取不到名稱者視為有顯示卡
let isSoftware = (gl) => {
    try {
        let ext = gl.getExtension('WEBGL_debug_renderer_info')
        return /swiftshader|llvmpipe|softpipe|basic render/i.test(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
    }
    catch (err) {
        return false
    }
}


//離屏繪製後疊到畫面上: 不讀寫地圖之深度。顏色已乘上透明度
let createOverlay = (samples) => {
    let target = new THREE.WebGLRenderTarget(1, 1, { samples })
    let material = new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: 'in vec3 position; void main() { gl_Position = vec4(position, 1.0); }',
        fragmentShader: 'precision mediump float; uniform sampler2D uMap; out vec4 outColor; void main() { outColor = texelFetch(uMap, ivec2(gl_FragCoord.xy), 0); }',
        uniforms: { uMap: { value: target.texture } },
        transparent: true,
        premultipliedAlpha: true,
        depthTest: false,
        depthWrite: false,
    })
    let geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))
    let mesh = new THREE.Mesh(geometry, material)
    mesh.frustumCulled = false
    let scene = new THREE.Scene()
    scene.add(mesh)
    return {
        target,
        scene,
        dispose: () => {
            target.dispose()
            material.dispose()
            geometry.dispose()
        },
    }
}


/**
 * @param {Object} map - maplibre 地圖實例
 * @param {Object} [opt]
 * @param {Function} [opt.onError] - 模型不能顯示或有所調整時呼叫, 引數為說明文字
 * @param {Function} [opt.findPlace] - (全部圖層 id, 模型之圖層 id) => 應置於其下之圖層 { beforeId }, 已在該位置者為 null; 未給者只於加入時置於最上
 * @returns {{ setSets, restore, place, pick, dispose, getState }}
 */
export default function createModelEngine(map, { onError = (msg) => console.warn(`[modelEngine] ${msg}`), findPlace = () => null } = {}) {
    let rows = new Map() //識別碼對 { set, getModel, isLoading, cancel, sc, mx, M, isOn }
    let renderer = null
    let overlay = null
    let camera = new THREE.Camera()
    let disposed = false
    let lost = false
    let soft = false
    let slow = 0
    let last = 0
    let num = 0 //現行所畫之三角形數
    let near0 = 0 //現行之近裁切面(深度), 其前者未畫出
    let isLite = false

    let runner = createModelRunner({
        source: workerSource,
        numLite: NUM_LITE,
        onDown: (reason) => onError(`背景執行緒不能使用(${reason}), 改於主執行緒計算, 移動中不簡化模型`),
    })

    // ===== 繪製 =====

    //移動中是否改畫簡化模型: 軟體繪圖者一律, 其餘於移動中連續數格太慢後固定啟用。停下後之第一格即為完整模型, 故地圖之 idle 不會早於它
    let checkLite = () => {
        let moving = map.isMoving()
        let t = performance.now()
        if (slow < NUM_SLOW) slow = moving && last > 0 && t - last > MS_SLOW ? slow + 1 : 0
        last = moving ? t : 0
        return moving && (soft || slow >= NUM_SLOW)
    }

    //依深度由遠到近畫一輪, solid 為 true 者只畫不透明之面
    let draw = (list, solid) => {
        list.forEach(({ r }) => {
            if (!r.sc.show(solid)) return
            camera.projectionMatrix.fromArray(r.M)
            renderer.render(r.sc.scene, camera)
        })
    }

    let render = (gl, args) => {
        isLite = checkLite()
        num = 0
        let list = []
        let lng = map.getCenter().lng
        rows.forEach((r) => {
            r.isOn = false
            if (!r.set.visible || !r.sc || r.sc.isEmpty()) return
            let box = r.sc.getBox()
            r.M = r.mx.calc(args, lng, r.M || new Float64Array(16))
            r.isOn = r.mx.isShown(args, r.M, box)
            if (!r.isOn) return
            let [near, far] = getDepthRange(r.M, box)
            list.push({ r, near, far })
            num += r.sc.prepare(getEye(r.M), isLite)
        })
        if (list.length === 0) return

        //全部模型共用一組裁切面, 彼此才能正確遮蔽; 不沿用地圖者, 其遠裁切面只顧及地面
        near0 = Math.max(args.nearZ, Math.min(...list.map((v) => v.near)) * 0.99)
        let far0 = Math.max(near0 * 2, Math.max(...list.map((v) => v.far)) * 1.01)
        list.forEach(({ r }) => setDepth(r.M, near0, far0))
        list.sort((a, b) => b.near + b.far - a.near - a.far)

        renderer.resetState()
        renderer.setViewport(0, 0, gl.canvas.width, gl.canvas.height)
        //模型恆在底圖、地形與立體建物之上, 不與其比深度。地形與球面之深度為其後之圖層所用, 故該二者先畫到離屏畫布再疊上; 其餘直接清除深度
        let useOverlay = !!map.getTerrain() || args.defaultProjectionData.projectionTransition > 0
        if (useOverlay) {
            if (!overlay) overlay = createOverlay(gl.getContextAttributes().antialias ? 4 : 0) //平滑與畫布一致
            overlay.target.setSize(gl.canvas.width, gl.canvas.height)
            renderer.setRenderTarget(overlay.target)
            renderer.clear()
        }
        else {
            renderer.clearDepth()
        }
        draw(list, true)
        draw(list, false)
        if (useOverlay) {
            renderer.setRenderTarget(null)
            renderer.render(overlay.scene, camera)
        }
    }

    let layer = {
        id: MODEL_LID,
        type: 'custom',
        renderingMode: '3d',
        onAdd(mp, gl) {
            if (renderer) return //每建一個 renderer 有數張貼圖不會釋放, 故移除後再加入者沿用
            renderer = new THREE.WebGLRenderer({ canvas: mp.getCanvas(), context: gl })
            renderer.autoClear = false
            renderer.setClearColor(0x000000, 0)
            soft = isSoftware(gl)
        },
        render,
    }

    // ===== 圖層之位置 =====

    let hasLayer = () => !lost && !!map.style && map.getLayer(MODEL_LID) !== undefined

    //圖層重排、底圖更換、影像增減後移回應在之位置; 已在該位置者不動, 不使地圖重繪。於 styledata 事件內移動者, 該格即以新次序繪製
    let place = () => {
        if (disposed || !hasLayer()) return
        let r = findPlace(map.getLayersOrder(), MODEL_LID)
        if (r) map.moveLayer(MODEL_LID, r.beforeId)
    }

    let add = () => {
        if (disposed || lost || rows.size === 0 || hasLayer()) return
        let r = findPlace(map.getLayersOrder(), MODEL_LID)
        map.addLayer(layer, r ? r.beforeId : undefined)
    }

    //釋放繪圖裝置上之資源; 各模型之陣列仍在記憶體內, 恢復後重新加入即自動再上傳
    let release = () => {
        rows.forEach((r) => {
            if (r.sc) r.sc.release()
        })
        if (overlay) overlay.dispose()
        overlay = null
        if (renderer) renderer.dispose()
        renderer = null
    }

    //繪圖環境遺失: maplibre 不保存 custom layer 並為其印警告, 故搶在其處理之前(捕獲階段)先移除, 恢復後由 restore 加回
    let onLost = () => {
        if (lost) return
        if (hasLayer()) map.removeLayer(MODEL_LID)
        lost = true
        release()
    }

    // ===== 載入 =====

    let clear = (r) => {
        if (r.cancel) r.cancel()
        r.cancel = null
        r.isLoading = false
        if (r.sc) r.sc.release()
        r.sc = null
        r.isOn = false
    }

    let load = async(r) => {
        let getModel = r.set.getModel
        if (r.cancel) r.cancel()
        r.cancel = null
        r.getModel = getModel
        r.isLoading = true
        let isOld = () => disposed || r.getModel !== getModel //期間已移除或換成別的模型
        let warn = (msg) => onError(`modelSets[${r.set.k}].getModel: ${msg}`)
        let fail = (err) => { //與一開始即無效者相同, 不留下先前之模型
            clear(r)
            warn(String((err && err.message) || err))
            map.triggerRepaint()
        }
        try {
            let res = await getModel()
            if (isOld()) return
            let { parts, meshs, warns } = readModel(res)
            warns.forEach(warn)
            r.cancel = runner.run(meshs, (d) => {
                try {
                    if (d.type === 'error') throw new Error(d.msg)
                    if (d.type === 'full') {
                        if (r.sc) r.sc.release() //換模型者, 新者可顯示時才移除原者
                        r.sc = createModelScene(parts)
                        r.sc.setSkins(d.skins)
                        r.sc.setStyle(r.set)
                        r.mx = createModelMatrix(r.set.origin)
                        r.isLoading = false
                    }
                    if (d.type === 'lite') r.sc.setLites(d.lites)
                    map.triggerRepaint()
                }
                catch (err) {
                    fail(err)
                }
            })
        }
        catch (err) {
            if (!isOld()) fail(err)
        }
    }

    // ===== 對外 =====

    /**
     * 依清單增刪與更新; 只在首次要顯示與 getModel 之參照改變時載入, 其餘只改樣式與位置
     * @param {Array} sets - readModelSets 之結果, 各組之 id 不重複
     */
    let setSets = (sets) => {
        rows.forEach((r, id) => {
            if (sets.some((v) => v.id === id)) return
            r.getModel = null
            clear(r)
            rows.delete(id)
        })
        sets.forEach((set) => {
            let r = rows.get(set.id)
            if (!r) {
                r = { getModel: null, isLoading: false, cancel: null, sc: null, mx: null, M: null, isOn: false }
                rows.set(set.id, r)
            }
            r.set = set
            if (r.getModel !== set.getModel) {
                if (set.visible) load(r)
                else {
                    r.getModel = null
                    clear(r)
                }
            }
            if (!r.sc) return
            r.sc.setStyle(set)
            if (!r.isLoading) r.mx = createModelMatrix(set.origin) //換模型途中者, 位置與新模型一併改變
        })
        if (rows.size === 0 && hasLayer()) map.removeLayer(MODEL_LID)
        if (rows.size === 0) num = 0
        add()
        map.triggerRepaint()
    }

    let restore = () => {
        lost = false
        add()
    }

    /**
     * 畫面上一點所見之模型
     * @param {{ x: Number, y: Number }} point - 畫布上之位置(px), 左上為原點
     * @returns {{ id: String, part: String, point: Array, depth: Number }|null}
     */
    let pick = (point) => {
        if (!hasLayer()) return null
        let cv = map.getCanvas()
        let nx = (point.x / cv.clientWidth) * 2 - 1
        let ny = 1 - (point.y / cv.clientHeight) * 2
        let best = null
        rows.forEach((r, id) => {
            if (!r.isOn || !r.sc || !r.set.visible) return
            let ray = getRay(r.M, nx, ny)
            let hit = r.sc.pick({ ...ray, near: near0 / ray.depth })
            let depth = hit ? hit.distance * ray.depth : 0 //各模型之公尺於畫面上略異(依其原點之緯度), 故以深度比較
            if (hit && (!best || depth < best.depth)) best = { id, part: hit.part, point: hit.point, depth }
        })
        return best
    }

    //於畫面未更新時結束之移動(如 map.stop), 其後未必有下一格
    let onMoveEnd = () => {
        if (isLite) map.triggerRepaint()
    }

    let canvas = map.getCanvas()
    let dispose = () => {
        if (disposed) return
        disposed = true
        canvas.removeEventListener('webglcontextlost', onLost, true)
        map.off('webglcontextlost', onLost)
        map.off('styledata', place)
        map.off('moveend', onMoveEnd)
        runner.dispose()
        if (hasLayer()) map.removeLayer(MODEL_LID)
        release()
        rows.clear()
    }

    canvas.addEventListener('webglcontextlost', onLost, true)
    map.on('webglcontextlost', onLost) //maplibre 因執行緒重啟而重建樣式者, 只發地圖之事件
    map.on('styledata', place)
    map.on('moveend', onMoveEnd)
    return { setSets, restore, place, pick, dispose, getState: () => ({ isLite, soft, num, isDown: runner.isDown() }) }
}
