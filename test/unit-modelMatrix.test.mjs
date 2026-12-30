// 三維模型之座標換算(R33): modelMatrix.mjs。純計算; 與地圖引擎所畫位置之比對(以同座標之標記為參考)由 e2e-model 驗
//
// 規格句(以下代稱):
//   MM-merc   墨卡托: 區域座標(東, 北, 上)公尺落在該經緯度; 最近之一份世界
//   MM-globe  球面: 區域座標為原點處切平面上之點, 上方為離開球心之方向; 過渡中為墨卡托與球面兩結果依比例混合
//   MM-ellip  水平之公尺以 WGS84 橢球換為經緯度; 平面近似之偏差同 README 所列(北緯 24 度, 半寬 1、5、10、30、60 公里)
//   MM-shown  模型所在之地面在地圖遠裁切面之外或在地球背面者不畫
//   MM-depth  以指定之近、遠裁切面填入深度, 畫面位置(x、y、w)不變, 近、遠兩端各為 -1、1
//   MM-ray    畫面一點之射線自相機出發, 其上各點皆投影到該點
import assert from 'assert/strict'
import fs from 'node:fs'
import proj4 from 'proj4'
import { createModelMatrix, getDepthRange, setDepth, getEye, getRay } from '../src/js/model/modelMatrix.mjs'

const R = 6371008.8
const RAD = Math.PI / 180

//經緯度各 1 弧度於該處之地面長度(公尺): 由橢球之直角座標(ECEF)差分求得, 不用曲率半徑之公式
let ecef = (lat, lng) => {
    let f = 1 / 298.257223563
    let e2 = f * (2 - f)
    let n = 6378137 / Math.sqrt(1 - e2 * Math.sin(lat) ** 2)
    return [n * Math.cos(lat) * Math.cos(lng), n * Math.cos(lat) * Math.sin(lng), n * (1 - e2) * Math.sin(lat)]
}
let getLens = (lat) => {
    let h = 1e-4
    let b = lat * RAD
    let len = (p, q) => Math.hypot(...p.map((v, i) => v - q[i])) / (2 * h)
    return { east: len(ecef(b, h), ecef(b, -h)), north: len(ecef(b + h, 0), ecef(b - h, 0)) }
}

//參考解以欄優先之 4x4 逐元素相乘, 不用被測檔之任何函數
let mul = (A, B) => {
    let C = new Array(16).fill(0)
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) C[c * 4 + r] += A[k * 4 + r] * B[c * 4 + k]
    return C
}
let apply = (M, [x, y, z]) => [0, 1, 2, 3].map((r) => M[r] * x + M[4 + r] * y + M[8 + r] * z + M[12 + r])
let rotX = (a) => [1, 0, 0, 0, 0, Math.cos(a), Math.sin(a), 0, 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1]
let rotZ = (a) => [Math.cos(a), Math.sin(a), 0, 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
let move = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]
let scale = (x, y, z) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1]
let persp = (f, near, far) => [f / 1.5, 0, 0, 0, 0, f, 0, 0, 0, 0, -(far + near) / (far - near), -1, 0, 0, (-2 * far * near) / (far - near), 0]

//墨卡托: 世界為 0~1, y 朝南, z 之單位與 x 相同; 相機在 (lng, lat) 上方 dist(像素)處, 傾斜 pitch、方位 bearing
let mercOf = (lat, lng) => [(lng + 180) / 360, 0.5 - Math.asinh(Math.tan(lat * RAD)) / (2 * Math.PI)]
let genMerc = ({ lat, lng, zoom, pitch = 0, bearing = 0, near = 10, far = 5000 }) => {
    let [x, y] = mercOf(lat, lng)
    let ws = 512 * 2 ** zoom
    return [persp(3, near, far), move(0, 0, -900), rotX(-pitch * RAD), rotZ(bearing * RAD), scale(ws, -ws, ws), move(-x, -y, 0)].reduce(mul)
}
//球面: 單位球, 地理座標之換算同 maplibre(x 為東經 90 度、y 為北極、z 為經緯度 0); 畫面中央為 (lat, lng)
let sphereOf = (lat, lng) => [Math.sin(lng * RAD) * Math.cos(lat * RAD), Math.sin(lat * RAD), Math.cos(lng * RAD) * Math.cos(lat * RAD)]
let genGlobe = ({ lat, lng, zoom, pitch = 0 }) => {
    let r = 512 * 2 ** zoom / 2 / Math.PI / Math.cos(lat * RAD)
    let rotY = (a) => [Math.cos(a), 0, -Math.sin(a), 0, 0, 1, 0, 0, Math.sin(a), 0, Math.cos(a), 0, 0, 0, 0, 1]
    return [persp(3, 10, 9e5), move(0, 0, -900), rotX(-pitch * RAD), move(0, 0, -r), scale(r, r, r), rotX(lat * RAD), rotY(-lng * RAD)].reduce(mul)
}
let genArgs = (o) => ({ nearZ: 10, farZ: 5000, defaultProjectionData: { projectionTransition: 0, clippingPlane: [0, 0, 0, 0], ...o } })
//畫面位置(以 ±1 為界)
let toXy = (M, p) => {
    let [x, y, , w] = apply(M, p)
    return [x / w, y / w]
}
let near = (a, b, tol, msg = '') => assert.ok(a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= tol), `${msg} ${a} 與 ${b} 差逾 ${tol}`)

describe('三維模型之座標換算(R33)', function() {

    it('MM1 墨卡托: 原點、向東、向北、向上皆落在該經緯度與高度', function() {
        for (let [lat, lng] of [[23.93, 120.92], [-45, -70.5], [0, 0], [66, 179.9]]) {
            let v = { lat: lat + 0.001, lng: lng - 0.001, zoom: 14, pitch: 50, bearing: 33 }
            let main = genMerc(v)
            let M = createModelMatrix([lat, lng]).calc(genArgs({ mainMatrix: main }), v.lng, new Float64Array(16))
            for (let [e, n, z] of [[0, 0, 0], [100, 0, 0], [0, 100, 0], [0, 0, 100], [-70, 40, -30]]) {
                let { east, north } = getLens(lat)
                let [x, y] = mercOf(lat + n / north / RAD, lng + e / east / RAD)
                let ref = [x, y, z / (2 * Math.PI * R * Math.cos(lat * RAD))]
                near(toXy(M, [e, n, z]), toXy(main, ref), 2e-6, `${lat},${lng},${e},${n},${z}`) // MM-merc
            }
        }
    })

    it('MM2 墨卡托之多份世界: 取離地圖中心最近之一份, 中心跨過 180 度經線或經度多繞數圈者亦然', function() {
        for (let [lng, center] of [[179.9, -179.9], [-179.9, 179.95], [121, 481.2], [121, -239.1], [-60, 300], [0, 179.7], [0, -179.7], [0, 180.3], [0, -180.3]]) {
            let main = genMerc({ lat: 10, lng: center, zoom: 9 })
            let M = createModelMatrix([10, lng]).calc(genArgs({ mainMatrix: main }), center, new Float64Array(16))
            let ref = mercOf(10, center + (((lng - center) % 360) + 540) % 360 - 180)
            near(toXy(M, [0, 0, 0]), toXy(main, [...ref, 0]), 1e-9, `${lng}/${center}`) // MM-merc
        }
    })

    it('MM3 球面: 原點在球上, 東、北沿切平面, 上為離開球心; 寫入所給之陣列', function() {
        for (let [lat, lng] of [[23.93, 120.92], [-60, -70], [0, 0], [89, 10]]) {
            let main = genGlobe({ lat: lat - 1, lng: lng + 1, zoom: 5, pitch: 30 })
            let M = new Float64Array(16)
            let got = createModelMatrix([lat, lng]).calc(genArgs({ mainMatrix: main, fallbackMatrix: genMerc({ lat, lng, zoom: 5 }), projectionTransition: 1 }), lng, M)
            assert.ok(got === M)
            let o = sphereOf(lat, lng)
            //切線方向以差分求得, 不用解析式
            let h = 1e-4
            let dir = (a, b) => {
                let d = a.map((v, i) => v - b[i])
                let len = Math.hypot(...d)
                return d.map((v) => v / len)
            }
            let east = dir(sphereOf(lat, lng + h), sphereOf(lat, lng - h))
            let north = dir(sphereOf(lat + h, lng), sphereOf(lat - h, lng))
            let lens = getLens(lat)
            for (let [e, n, z] of [[0, 0, 0], [20000, 0, 0], [0, 20000, 0], [0, 0, 9000], [-7000, 4000, -3000]]) {
                let ref = o.map((v, i) => v * (1 + z / R) + east[i] * e / (lens.east / Math.cos(lat * RAD)) + north[i] * n / lens.north)
                near(toXy(M, [e, n, z]), toXy(main, ref), 2e-7, `${lat},${lng},${e},${n},${z}`) // MM-globe
            }
        }
    })

    it('MM4 過渡: 裁切座標為墨卡托與球面兩結果依比例混合, 比例 0 時只用 mainMatrix(墨卡托)', function() {
        let at = [23.93, 120.92]
        let merc = genMerc({ lat: 24, lng: 121, zoom: 11 })
        let globe = genGlobe({ lat: 24, lng: 121, zoom: 11 })
        let calc = (o) => Array.from(createModelMatrix(at).calc(genArgs(o), 121, new Float64Array(16)))
        let a = calc({ mainMatrix: merc })
        let b = calc({ mainMatrix: globe, fallbackMatrix: merc, projectionTransition: 1 })
        for (let t of [0.25, 0.8]) {
            let c = calc({ mainMatrix: globe, fallbackMatrix: merc, projectionTransition: t })
            c.forEach((v, i) => assert.ok(Math.abs(v - (a[i] * (1 - t) + b[i] * t)) <= 1e-9 * (Math.abs(a[i]) + Math.abs(b[i]) + 1), `${t}/${i}`)) // MM-globe
        }
        assert.deepEqual(calc({ mainMatrix: merc, fallbackMatrix: globe, projectionTransition: 0 }), a)
    })

    it('MM5 是否在地圖所顯示之範圍: 地面全在遠裁切面之外者不畫, 有一處在內者畫; 地下深處不影響', function() {
        let main = genMerc({ lat: 24, lng: 121, zoom: 14, pitch: 60 })
        let run = (lat, half, farZ, z = 0) => {
            let mx = createModelMatrix([lat, 121])
            let args = { ...genArgs({ mainMatrix: main }), farZ }
            return mx.isShown(args, mx.calc(args, 121, new Float64Array(16)), { min: [-half, -half, z - 10], max: [half, half, z] })
        }
        assert.deepEqual([run(24, 100, 2000), run(24, 100, 2000, -5000), run(24.2, 100, 2000), run(24.2, 30000, 2000)], [true, true, false, true]) // MM-shown
    })

    it('MM12 是否顯示只看模型範圍於地面之四角, 任一角在內即畫, 恰在界線上者亦畫', function() {
        let mx = createModelMatrix([0, 0]) //此處之東、北、上為單位球座標之 x、y、z
        let box = { min: [-3000, -5000, -9], max: [2000, 7000, 9] }
        let [re, rn] = [6378137, 6378137 * (1 - 0.00669437999014)]
        for (let [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
            //遠裁切面: 地面之深度 w 只由第 3、7、15 元素得之, 其餘填 NaN 以確認不讀取
            let M = new Float64Array(16).fill(NaN)
            M[3] = sx; M[7] = sy; M[15] = 1e5
            let w = 1e5 + sx * (sx > 0 ? -3000 : 2000) + sy * (sy > 0 ? -5000 : 7000) //最近之一角
            let isIn = (farZ) => mx.isShown({ ...genArgs({}), farZ }, M, box)
            assert.deepEqual([w - 1, w, w + 1].map(isIn), [false, true, true], `遠裁切面 ${sx},${sy}`) // MM-shown
            //可見半球之界面: 最靠可見側之一角
            let d = -(sx * (sx > 0 ? 2000 : -3000) / re + sy * (sy > 0 ? 7000 : -5000) / rn)
            let isFront = (e, t = 1) => mx.isShown({ ...genArgs({ projectionTransition: t, clippingPlane: [sx, sy, 0, d + e] }), farZ: 2e5 }, M, box)
            assert.deepEqual([isFront(-1e-6), isFront(0), isFront(1e-6), isFront(-1e-6, 0.999)], [false, true, true, true], `背面 ${sx},${sy}`)
        }
    })

    it('MM13 深度範圍: 深度沿各軸不論遞增或遞減, 皆取得八個角之最小與最大', function() {
        let box = { min: [-3, -5, -7], max: [2, 11, 13] }
        for (let c = 0; c < 8; c++) {
            let s = [c & 1 ? 1 : -1, c & 2 ? 1 : -1, c & 4 ? 1 : -1]
            let M = new Float64Array(16).fill(NaN) //其餘元素與深度無關, 不讀取
            M[3] = s[0]; M[7] = s[1]; M[11] = s[2]; M[15] = 50
            let sum = (f) => s.reduce((r, v, i) => r + f(v * box.min[i], v * box.max[i]), 50)
            assert.deepEqual(getDepthRange(M, box), [sum(Math.min), sum(Math.max)], s.join()) // MM-depth
        }
    })

    it('MM11 長度: 高度用 maplibre 之地球半徑, 東、北用橢球於該緯度之曲率半徑', function() {
        let radius = Number(/earthRadius = ([\d.]+)/.exec(fs.readFileSync(new URL('../node_modules/maplibre-gl/src/geo/lng_lat.ts', import.meta.url), 'utf8'))[1])
        for (let lat of [0, 24, -60]) {
            //單位矩陣為地圖矩陣時, 各軸 1 公尺即墨卡托座標(全球為 1)之長度
            let M = createModelMatrix([lat, 121]).calc(genArgs({ mainMatrix: scale(1, 1, 1) }), 121, new Float64Array(16))
            let { east, north } = getLens(lat)
            let k = 2 * Math.PI * Math.cos(lat * RAD)
            near([1 / M[10] / k / radius, 1 / M[0] / 2 / Math.PI / east, -1 / M[5] / k / north], [1, 1, 1], 1e-8, `緯度 ${lat}`) // MM-merc, MM-ellip
        }
    })

    it('MM6 地球背面: 完全為球面時, 整個在背面者不畫, 橫跨邊緣者畫; 過渡中不判', function() {
        //clippingPlane 為單位球座標之平面, 其正側為可見之半球
        let run = (lat, lng, half, t = 1) => {
            let main = genGlobe({ lat: 0, lng: 0, zoom: 3 })
            let mx = createModelMatrix([lat, lng])
            let args = { ...genArgs({ mainMatrix: main, fallbackMatrix: genMerc({ lat: 0, lng: 0, zoom: 3 }), projectionTransition: t, clippingPlane: [...sphereOf(0, 0), -0.4] }), farZ: 1e9 }
            return mx.isShown(args, mx.calc(args, 0, new Float64Array(16)), { min: [-half, -half, -100], max: [half, half, 0] })
        }
        assert.deepEqual([run(0, 0, 1000), run(30, 40, 1000), run(0, 80, 1000), run(0, 180, 1000), run(-85, 0, 1000)], [true, true, false, false, false]) // MM-shown
        //平面所對之角度為 acos(0.4)=66.42 度; 邊緣外 0.2 度(約 22 公里)者, 模型夠大才跨到可見之一側
        assert.deepEqual([[66.3, 1000], [66.6, 1000], [66.6, 60000], [-66.6, 60000]].map(([v, h]) => run(0, v, h)), [true, false, true, true])
        assert.deepEqual([[66.3, 1000], [66.6, 1000], [66.6, 60000], [-66.6, 60000]].map(([v, h]) => run(v, 0, h)), [true, false, true, true])
        assert.equal(run(0, 180, 1000, 0.5), true)
    })

    it('MM7 深度範圍為八個角之 w 之最小與最大; 填入深度後近、遠兩端為 -1、1 而 x、y、w 不變', function() {
        let main = genMerc({ lat: 24, lng: 121, zoom: 15, pitch: 55, bearing: 200 })
        let M = createModelMatrix([24.001, 121.002]).calc(genArgs({ mainMatrix: main }), 121, new Float64Array(16))
        let box = { min: [-300, -200, -900], max: [250, 400, 50] }
        let ws = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => apply(M, [box[i & 1 ? 'max' : 'min'][0], box[i & 2 ? 'max' : 'min'][1], box[i & 4 ? 'max' : 'min'][2]])[3])
        let [n, f] = getDepthRange(M, box)
        near([n, f], [Math.min(...ws), Math.max(...ws)], 1e-9) // MM-depth
        let keep = Array.from(M)
        setDepth(M, n, f)
        Array.from(M).forEach((v, i) => {
            if (i % 4 !== 2) assert.equal(v, keep[i])
        })
        //深度只與 w 有關: 沿 w 由近到遠遞增
        let depth = (p) => {
            let c = apply(M, p)
            return [c[3], c[2] / c[3]]
        }
        let ds = [[-300, -200, -900], [250, 400, 50], [0, 0, 0], [250, -200, 50], [-300, 400, -900], [-300, -200, 50], [250, 400, -900], [-300, 400, 50], [250, -200, -900]].map(depth).sort((a, b) => a[0] - b[0])
        near([ds[0][1], ds.at(-1)[1]], [-1, 1], 1e-9)
        assert.ok(ds.every((v, i) => i === 0 || v[1] > ds[i - 1][1]))
    })

    it('MM8 相機位置之裁切座標 x、y、w 皆為 0; 射線自相機出發朝前方, 其上之點投影到所給之畫面位置, 深度每公尺增加 depth', function() {
        for (let [pitch, zoom, lat, lng] of [[0, 13, 24, 121], [60, 15, 24.003, 121.004], [85, 18, 24, 121.0005]]) {
            let main = genMerc({ lat: 24, lng: 121, zoom, pitch, bearing: 75 })
            let M = createModelMatrix([lat, lng]).calc(genArgs({ mainMatrix: main }), 121, new Float64Array(16))
            let eye = getEye(M)
            let c = apply(M, eye)
            near([c[0], c[1], c[3]], [0, 0, 0], 1e-6, `傾斜 ${pitch}`) // MM-ray
            assert.ok(eye[2] > 0)
            for (let [nx, ny] of [[0, 0], [0.7, -0.4], [-1, 1]]) {
                let { origin, dir, depth } = getRay(M, nx, ny)
                assert.deepEqual(origin, eye)
                near([Math.hypot(...dir)], [1], 1e-12)
                assert.ok(depth > 0)
                for (let s of [10, 3000]) {
                    let p = origin.map((v, i) => v + dir[i] * s)
                    near(toXy(M, p), [nx, ny], 1e-6)
                    near([apply(M, p)[3]], [depth * s], 1e-6 * depth * s + 1e-6)
                }
            }
            //左右相反或整體縮放之矩陣, 射線仍朝相機前方
            let q = getRay(M.map((v, i) => (i % 4 === 0 ? -v : v) * 1e-4), -0.7, -0.4)
            let p = getRay(M, 0.7, -0.4)
            near([...q.origin, ...q.dir, q.depth * 1e4], [...p.origin, ...p.dir, p.depth], 1e-6)
        }
    })

    it('MM9 射線與地面之交點換回經緯度後即為該處: 層級 13～22、傾斜 0～60, 差不逾 0.0025 公尺', function() {
        for (let zoom of [13, 16, 19, 22]) {
            for (let pitch of [0, 30, 60]) {
                let main = genMerc({ lat: 23.93, lng: 120.92, zoom, pitch, bearing: 20 })
                let mx = createModelMatrix([23.93, 120.92])
                let M = mx.calc(genArgs({ mainMatrix: main }), 120.92, new Float64Array(16))
                let span = 20000 / 2 ** (zoom - 10)
                for (let [e, n] of [[0, 0], [span, 0], [0, -span], [-span, span]]) {
                    let [x, y] = mercOf(23.93, 120.92)
                    let { east, north } = getLens(23.93)
                    let [nx, ny] = toXy(main, [x + e / east / 2 / Math.PI, y - n / north / Math.cos(23.93 * RAD) / 2 / Math.PI, 0])
                    let { origin, dir } = getRay(M, nx, ny)
                    let s = -origin[2] / dir[2]
                    near([origin[0] + dir[0] * s, origin[1] + dir[1] * s], [e, n], 0.0025, `z${zoom} 傾斜${pitch}`) // MM-ray
                }
            }
        }
    })

    it('MM10 平面近似之水平偏差: 與橢球橫麥卡托(中央經線過原點)之真位置比對, 不逾 README 所列', function() {
        let tm = proj4('+proj=tmerc +lat_0=24 +lon_0=121 +k=1 +x_0=0 +y_0=0 +ellps=WGS84 +units=m')
        //單位矩陣為地圖矩陣時, 裁切座標即墨卡托座標
        let M = createModelMatrix([24, 121]).calc(genArgs({ mainMatrix: scale(1, 1, 1) }), 121, new Float64Array(16))
        for (let [half, axis, all] of [[1, 0.04, 0.07], [5, 0.9, 1.8], [10, 3.5, 7], [30, 32, 63], [60, 126, 253]]) {
            let max = [0, 0]
            for (let i = -10; i <= 10; i++) {
                for (let j = -10; j <= 10; j++) {
                    let p = [i * half * 100, j * half * 100]
                    let [x, y] = apply(M, [...p, 0])
                    let q = tm.forward([x * 360 - 180, Math.atan(Math.sinh((0.5 - y) * 2 * Math.PI)) / RAD])
                    let d = Math.hypot(q[0] - p[0], q[1] - p[1])
                    if (i === 0 || j === 0) max[0] = Math.max(max[0], d)
                    max[1] = Math.max(max[1], d)
                }
            }
            assert.ok(max[0] <= axis && max[1] <= all, `半寬 ${half} 公里: ${max}`) // MM-ellip
        }
    })
})
