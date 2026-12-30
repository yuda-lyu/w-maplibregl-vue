/**
 * modelScene.mjs
 * 一個模型之三維場景: 各面之網格、部位之樣式、該畫哪些面、點選
 */
import * as THREE from 'three'


//光照於頂點計算, 像素只做內插: 以 CPU 繪圖時每像素之計算量最少。法向長度為 0 者只有環境光
const vertexShader = `
in vec3 position;
in vec3 normal;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform mat3 normalMatrix;
uniform vec3 uColor;
uniform float uSign;
out vec3 vColor;
const vec3 SUN = vec3(-0.6442, -0.4993, 0.5798);
const vec3 FILL = vec3(0.8295, 0.4608, 0.3226);
void main() {
    gl_Position = projectionMatrix * (modelViewMatrix * vec4(position, 1.0));
    vec3 n = normalMatrix * normal;
    n *= uSign / max(length(n), 1e-20);
    float e = 0.334 + 0.796 * max(dot(n, SUN), 0.0) + 0.27 * max(dot(n, FILL), 0.0);
    vec3 c = min(uColor * e, 1.0);
    vColor = mix(1.055 * pow(c, vec3(0.41666)) - 0.055, c * 12.92, vec3(lessThanEqual(c, vec3(0.0031308))));
}`
const fragmentShader = `
precision mediump float;
in vec3 vColor;
uniform float uOpacity;
out vec4 outColor;
void main() {
    outColor = vec4(vColor, uOpacity);
}`


/**
 * 一個模型之場景。材質固定沿用, 改顏色、透明度、顯隱皆不重建
 * @param {Array} parts - 各部位 { key, color }, 由上而下排列(半透明時之先後依此)
 * @returns {Object}
 */
export function createModelScene(parts) {
    let scene = new THREE.Scene()
    let root = new THREE.Group()
    scene.add(root)
    let pts = parts.map((p) => {
        let uniforms = { uColor: { value: new THREE.Color(p.color) }, uOpacity: { value: 1 } }
        let gen = (side, sign) => new THREE.RawShaderMaterial({
            glslVersion: THREE.GLSL3,
            vertexShader,
            fragmentShader,
            side,
            uniforms: { ...uniforms, uSign: { value: sign } },
        })
        return { key: p.key, visible: true, opacity: 1, uniforms, front: gen(THREE.FrontSide, 1), back: gen(THREE.BackSide, -1) }
    })
    let items = []
    let box = new THREE.Box3()

    //釋放繪圖裝置上之緩衝與程式; 記憶體內之陣列仍在, 再次繪製時自動重新上傳
    let release = () => {
        items.forEach((v) => {
            v.full.dispose()
            if (v.lite) v.lite.dispose()
        })
        pts.forEach((p) => {
            p.front.dispose()
            p.back.dispose()
        })
    }

    //一個面最多兩個網格: 正面為 inner 部位之外表, 背面為 outer 部位之外表, 頂點與索引共用
    let setSkins = (skins) => {
        skins.forEach((s, k) => {
            let full = new THREE.BufferGeometry()
            full.setAttribute('position', new THREE.BufferAttribute(s.position, 3))
            full.setAttribute('normal', new THREE.BufferAttribute(s.normal, 3, s.normal instanceof Int16Array))
            full.setIndex(new THREE.BufferAttribute(s.index, 1))
            full.computeBoundingBox()
            box.union(full.boundingBox)
            let add = (own, other, material) => {
                let mesh = new THREE.Mesh(full, material)
                mesh.frustumCulled = false
                root.add(mesh)
                items.push({ k, own, other, mesh, full, lite: null })
            }
            add(pts[s.inner], pts[s.outer], pts[s.inner].front)
            if (s.outer >= 0) add(pts[s.outer], pts[s.inner], pts[s.outer].back)
        })
        root.updateMatrixWorld(true)
    }

    //簡化模型只換索引, 頂點與完整模型共用同一份緩衝
    let setLites = (lites) => {
        let gs = lites.map((ix, k) => {
            if (!ix) return null
            let { full } = items.find((v) => v.k === k)
            let g = new THREE.BufferGeometry()
            g.setAttribute('position', full.getAttribute('position'))
            g.setAttribute('normal', full.getAttribute('normal'))
            g.setIndex(new THREE.BufferAttribute(ix, 1))
            return g
        })
        items.forEach((v) => {
            v.lite = gs[v.k]
        })
    }

    //模型現況之範圍, 含垂直放大與抬升
    let getBox = () => {
        let toZ = (z) => z * root.scale.z + root.position.z
        return { min: [box.min.x, box.min.y, toZ(box.min.z)], max: [box.max.x, box.max.y, toZ(box.max.z)] }
    }

    let isSolid = (p) => p !== undefined && p.visible && p.opacity >= 1

    //由該處之相機可見之面: 另一側之部位不透明且顯示者, 該面自模型外看不到; 相機在模型範圍內者全部要畫
    let getDrawns = (eye) => {
        let { min, max } = getBox()
        let inside = eye.every((v, i) => v >= min[i] && v <= max[i])
        return items.filter((v) => v.own.visible && v.own.opacity > 0 && (inside || !isSolid(v.other)))
    }

    /**
     * 決定這一格要畫之面與其先後
     * @param {Array} eye - 相機位置
     * @param {Boolean} useLite - 是否用簡化模型
     * @returns {Number} 三角形數
     */
    let prepare = (eye, useLite) => {
        let { min, max } = getBox()
        let up = eye[2] >= (min[2] + max[2]) / 2
        let drawns = getDrawns(eye)
        items.forEach((v) => {
            v.isOn = drawns.includes(v)
            v.mesh.geometry = useLite && v.lite ? v.lite : v.full
            //半透明之部位由遠到近: 部位由上而下排列, 相機在上方時由下往上畫
            let i = pts.indexOf(v.own)
            v.mesh.renderOrder = up ? pts.length - i : i
        })
        return drawns.reduce((s, v) => s + v.mesh.geometry.index.count / 3, 0)
    }

    /** 只留不透明(或半透明)之面供繪製, 回傳是否有可畫者; 多個模型時全部不透明者須先畫 */
    let show = (solid) => {
        items.forEach((v) => {
            v.mesh.visible = v.isOn && (v.own.opacity >= 1) === solid
        })
        return items.some((v) => v.mesh.visible)
    }

    /** 各部位之顯隱與透明度(Map, 鍵為部位之 key), 及整體之垂直放大與抬升 */
    let setStyle = ({ parts: styles, scaleZ, lift }) => {
        pts.forEach((p) => {
            let { visible, opacity } = styles.get(p.key) || { visible: true, opacity: 1 }
            p.visible = visible
            p.opacity = opacity
            p.uniforms.uOpacity.value = opacity
            for (let mt of [p.front, p.back]) {
                mt.transparent = opacity < 1
                mt.depthWrite = opacity >= 1
            }
        })
        root.scale.z = scaleZ
        root.position.z = lift
        root.updateMatrixWorld(true)
    }

    /**
     * 射線所遇最近之部位, 只看得到者可點
     * @param {{ origin: Array, dir: Array, near: Number }} ray - near 為近裁切面沿射線之距離, 其前者未畫出
     * @returns {{ part: String, distance: Number, point: Array }|null} point 為模型座標(未含垂直放大與抬升)
     */
    let pick = ({ origin, dir, near }) => {
        let rc = new THREE.Raycaster(new THREE.Vector3(...origin), new THREE.Vector3(...dir), near)
        let best = null
        getDrawns(origin).forEach((v) => {
            let geometry = v.mesh.geometry
            v.mesh.geometry = v.full //一律以完整模型計算
            let hit = rc.intersectObject(v.mesh, false)[0]
            v.mesh.geometry = geometry
            if (hit && (best === null || hit.distance < best.hit.distance)) best = { hit, own: v.own }
        })
        if (best === null) return null
        let { x, y, z } = best.hit.point
        return { part: best.own.key, distance: best.hit.distance, point: [x, y, (z - root.position.z) / root.scale.z] }
    }

    return { scene, setSkins, setLites, setStyle, getBox, prepare, show, pick, release, isEmpty: () => items.length === 0 }
}
