// 以真實 Vue 掛載 src/components/WMaplibreglVue.vue, 供 Node 單元測試觀察[改 opt → 設定與圖徵資料之處理]。
//
// 監看、設定計算、資料正規化、位姿寫回皆以原始碼原樣執行; 只換掉與瀏覽器相依之外圍:
//   - 模板: 換成空節點(不需 DOM)
//   - 建圖: 換成假地圖(相機方法與事件之先後同 maplibre: setZoom、jumpTo 同步發 zoomend、moveend; panTo、zoomIn 為動畫, 由 endPan 結束, 被中斷時同步補發事件)
//   - 繪圖: 換成記錄器, 收到之資料記於 map.drawn; 對地圖所做之增修(底圖、地形、投影、各型圖徵)依序記於 map.ops, 底圖函數之引數記於 map.args; 底圖清單差異之判定用真函數; 點之事件與取資料函數記於 map.pointEvents, 由 clickPoint、enterPoint 觸發
//   - 防抖: 換成手動沖刷(各型別延遲不同, 以計時器等待會慢且不穩定); 尚未執行者之數由 countPending 取得
//   - 下載: 全域 fetch 換成本機替身, 一律回空樣式, 網址記於 fetched(未給底圖清單者用內建清單, 其預設底圖須下載樣式檔, 不換即真的連外)
import { createRequire } from 'module'
import cloneDeep from 'lodash-es/cloneDeep.js'
import { computeBasicOpt } from '../../src/js/configProcessor.mjs'
import { loadWithStubs, removeTmp } from './loadWithStubs.mjs'

const Vue = createRequire(import.meta.url)('vue')
const TYPES = ['imageSets', 'pointSets', 'polylineSets', 'polygonSets', 'geojsonSets', 'contourSets']
const RENDERS = TYPES.map((t) => `render${t[0].toUpperCase()}${t.slice(1)}`)

function createFakeMap(opt) {
    let hs = {}
    let o = computeBasicOpt(opt) //同 mapCore: 位姿與層級範圍之讀取不拋錯
    //land 為所求中心對實際落點之函數, 供模擬浮點雜訊、範圍限制與地形漂移
    let st = { zoom: o.zoom, center: [...o.center], min: o.minZoom, max: o.maxZoom, pan: null, calls: [], land: (c) => c }
    let clamp = (z) => Math.min(Math.max(z, st.min), st.max)
    st.zoom = clamp(st.zoom) //同 maplibre: 建圖時即夾入範圍
    let fire = (t, e) => [...(hs[t] || [])].forEach((f) => f(e || {}))
    let stop = () => {
        if (!st.pan) return
        let z = (st.zoom + st.pan.zoom) / 2 //縮放動畫停在中途之層級; 平移者停在起點
        st.pan = null
        if (z !== st.zoom) {
            st.zoom = z; fire('zoomend')
        }
        fire('moveend')
    }
    let jump = (center, zoom) => {
        let z = zoom === undefined ? st.zoom : clamp(zoom)
        let ch = z !== st.zoom
        st.zoom = z
        if (center) st.center = st.land(center)
        if (ch) fire('zoomend')
        fire('moveend')
    }
    let el = { clientWidth: 0, clientHeight: 0, offsetHeight: 0, querySelector: () => el, addEventListener() {}, removeEventListener() {} }
    let map = {
        st,
        drawn: {},
        ops: [],
        args: [], //底圖各函數之引數(不含地圖): [函數名, ...引數]
        fire,
        on: (t, f) => {
            (hs[t] = hs[t] || []).push(f)
        },
        off: (t, f) => {
            hs[t] = (hs[t] || []).filter((x) => x !== f)
        },
        once: (t, f) => {
            let g = (e) => {
                map.off(t, g); f(e)
            }
            map.on(t, g)
        },
        getZoom: () => st.zoom,
        getMinZoom: () => st.min,
        getMaxZoom: () => st.max,
        getCenter: () => ({ lat: st.center[0], lng: st.center[1] }),
        getPitch: () => 0,
        getBearing: () => 0,
        getContainer: () => el,
        getCanvasContainer: () => el,
        getCanvas: () => el,
        getStyle: () => ({ layers: [], sources: {} }),
        getLayer: () => null,
        getTerrain: () => st.terrain || null,
        setTerrain: (v) => {
            st.terrain = v; map.ops.push(`setTerrain:${JSON.stringify(v)}`)
        },
        isMoving: () => st.pan !== null,
        stop,
        setZoom: (z) => {
            stop(); st.calls.push(['setZoom', z]); jump(null, z)
        },
        jumpTo: (c) => {
            stop(); st.calls.push(['jumpTo', c]); jump(c.center ? [c.center[1], c.center[0]] : null, c.zoom)
        },
        panTo: (c) => {
            stop(); st.calls.push(['panTo', c]); st.pan = { center: [c[1], c[0]], zoom: st.zoom }
        },
        zoomIn: () => {
            stop(); st.pan = { center: st.center, zoom: clamp(st.zoom + 1) }
        },
        endPan: () => {
            if (!st.pan) return
            let { center, zoom } = st.pan
            st.pan = null; jump(center, zoom)
        },
        //使用者以滑鼠操作: 移到指定位置(可帶層級)後停下
        userMove: (center, zoom) => {
            st.pan = null; jump(center, zoom)
        },
        applyRange: (b) => {
            st.min = b.minZoom; st.max = b.maxZoom
            if (clamp(st.zoom) !== st.zoom) jump(null, st.zoom)
        },
        remove() {},
        resize() {},
    }
    return map
}

/**
 * 載入元件並回傳掛載工具
 *
 * @param {String} nameTmp 輸入暫存夾名稱字串(同測試檔名)
 * @returns {Promise} 回傳Promise，resolve回傳物件，含Vue、TYPES、errors、fetched、maps、winListeners、countPending、mount、setOpt、settle、clickPoint、enterPoint、read、cleanup
 */
export async function loadMountOpt(nameTmp) {
    let box = globalThis[`__mountOpt_${nameTmp}`] = { dbc: new Map(), maps: [], createFakeMap }
    let g = `globalThis['__mountOpt_${nameTmp}']`
    let C = (await loadWithStubs('src/components/WMaplibreglVue.vue', {
        './CmpPopupResizable.vue': 'export default {}',
        'maplibre-gl/dist/maplibre-gl.css': null,
        'wsemi/src/debounce.mjs': `export default () => { let run = (f) => { ${g}.dbc.set(run, f) }; run.cancel = () => { ${g}.dbc.delete(run) }; return run }`,
        '../js/mapCore.mjs': `export const createMap = (el, opt) => { let m = ${g}.createFakeMap(opt); ${g}.maps.push(m); return m }; export const applyProjection = (m, p) => { if (m) m.ops.push('projection:' + p) }; export const applyZoomRange = (m, b) => m.applyRange(b)`,
        '../js/basemapManager.mjs': ['applyBaseMaps', 'addBaseMapStyles', 'applyTerrain', 'updateTerrainExaggeration', 'switchBaseMap', 'toggleOverlayVisible', 'setOverlayOpacity', 'previewOverlayOpacity', 'getBaseMapOpacity', 'updateBaseMapPaint', 'updateBaseMapsIncremental'].map((k) => `export const ${k} = (m, ...a) => { if (m && m.ops) { m.ops.push('${k}'); m.args.push(['${k}', ...a]) } }`).join('\n') + `\nexport { isBaseMapsPaintOnlyDiff, isBaseMapsStructuralDiff, rebuildTerrain } from '${new URL('../../src/js/basemapManager.mjs', import.meta.url).href}'`,
        '../js/layerRenderers.mjs': RENDERS.map((k, i) => `export const ${k} = (m, sets, ...a) => { if (!m) return; m.ops.push('draw:${TYPES[i]}'); m.drawn.${TYPES[i]} = sets${k === 'renderPointSets' ? '; m.pointEvents = a[2]' : ''} }`).join('\n') + '\nexport const hasPendingPointSets = (m, sets) => { m.pendingOf = sets; return !!m.isPending }',
    }, nameTmp)).default

    //記錄設定處理之次數
    let changeOpt = C.methods.changeOpt
    C.methods.changeOpt = function() {
        this.nChangeOpt = (this.nChangeOpt || 0) + 1
        return changeOpt.call(this)
    }
    C.render = (h) => h('div')
    let Comp = Vue.extend(C)
    Comp.prototype.__patch__ = () => ({}) //不產生 DOM; 只覆寫本子類別, 不影響同行程之其他測試檔

    //監看與生命週期內拋出之錯誤由 Vue 攔下而不使測試失敗, 故記下供測試斷言
    let errors = []
    let errorHandler = Vue.config.errorHandler
    Vue.config.errorHandler = (err) => errors.push(err.message)

    let fetched = []
    let g0 = { window: globalThis.window, ResizeObserver: globalThis.ResizeObserver, fetch: globalThis.fetch }
    globalThis.fetch = async (url) => {
        fetched.push(String(url))
        return { ok: true, json: async () => ({ version: 8, sources: {}, layers: [] }) }
    }
    let winListeners = new Set() //視窗上尚未移除之監聽
    globalThis.window = { addEventListener: (k, f) => winListeners.add(f), removeEventListener: (k, f) => winListeners.delete(f), devicePixelRatio: 1 }
    globalThis.ResizeObserver = class {
        observe() {}

        disconnect() {}
    }

    //等監看與各防抖皆處理完(處理中又改 opt 者一併等完); 各防抖彼此之先後不定, isReverse 為 true 者後排入者先執行
    async function settle(isReverse = false) {
        for (let i = 0; i < 6; i++) {
            await Vue.nextTick()
            let fs = [...box.dbc.values()]
            box.dbc.clear()
            if (isReverse) fs.reverse()
            fs.forEach((f) => f())
        }
    }

    //opt 為 undefined 者即使用端尚未給 opt; 使用端之 opt 皆來自其 data, 故先使之可觀察
    //load 為 false 者停在地圖載入之前(wait 亦為 false 者, 停在第一次處理圖徵資料之前); on 為事件名稱對處理函數之物件, 於掛載前綁定(掛載當下即發之 loading 事件亦收得到)
    async function mount(opt, { load = true, wait = true, on = {} } = {}) {
        let vm = new Comp({ propsData: { opt: Vue.observable(opt) } })
        Object.keys(on).forEach((k) => vm.$on(k, on[k]))
        vm.$mount()
        if (!load) {
            if (wait) await settle()
            return vm
        }
        await Vue.nextTick()
        vm.map.fire('load')
        await settle()
        vm.map.fire('idle')
        await settle()
        return vm
    }

    //使用端整個換新 opt
    function setOpt(vm, opt) {
        vm.opt = Vue.observable(opt)
    }

    //使用者點擊、移入第 kpt 個點(未給 key 之組, 其識別碼為索引): 同繪圖端, 觸發當下才取該點之資料
    let firePoint = (name) => (vm, kps = 0, kpt = 0) => {
        let evs = vm.map.pointEvents
        let pt = evs.getPointData(String(kps), kpt)
        evs[name](pt, evs.getPointSetData(String(kps)), { _ptype: 'circle', _kid: String(kps), _radius: pt.radius }, [121, 23])
    }
    let clickPoint = firePoint('onPointClick')
    let enterPoint = firePoint('onPointEnter')

    //元件目前之圖徵資料與清單
    function read(vm) {
        return cloneDeep({ ...Object.fromEntries(TYPES.map((t) => [t, vm[t]])), items: vm.items })
    }

    function cleanup() {
        removeTmp(nameTmp)
        Vue.config.errorHandler = errorHandler
        delete globalThis[`__mountOpt_${nameTmp}`]
        for (let [k, v] of Object.entries(g0)) {
            if (v === undefined) delete globalThis[k]
            else globalThis[k] = v
        }
    }

    return { Vue, TYPES, errors, fetched, maps: box.maps, winListeners, countPending: () => box.dbc.size, mount, setOpt, settle, clickPoint, enterPoint, read, cleanup }
}
