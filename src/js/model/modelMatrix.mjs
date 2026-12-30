/**
 * modelMatrix.mjs
 * 模型之區域座標(公尺, X東、Y北、Z上, 原點處之切平面)與地圖裁切座標之換算; 純計算, 不依賴 three 與 DOM。
 * 水平之公尺依 WGS84 橢球換為經緯度: 量測所得之座標皆在橢球上, 用 maplibre 之球半徑者, 南北向於緯度 24 度差 0.4%(10 公里差 39 公尺)。高度則沿用 maplibre 之公尺, 與其地形一致
 * 矩陣皆為欄優先之 4x4, 先以雙精度相乘, 交給顯示端時才轉單精度, 避免高層級時模型抖動。
 * 裁切座標之 w 為相機至該點之深度(像素), 墨卡托與球面兩種矩陣單位相同, 故可依過渡比例線性混合(同 maplibre 之 projectTileFor3D)
 */


const RADIUS = 6371008.8 //地球半徑(公尺), 同 maplibre-gl 之 earthRadius
const EARTH = 2 * Math.PI * RADIUS
const WGS84_A = 6378137 //長半徑(公尺)
const WGS84_E2 = 0.00669437999014 //第一離心率之平方


let cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
let dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
let getRows = (M) => [[M[0], M[4], M[8]], [M[1], M[5], M[9]], [M[3], M[7], M[11]]] //x、y、w 三列之方向部分


/**
 * 建立一個模型原點之換算
 * @param {Array} latLng - 模型原點 [緯度, 經度], 緯度須於墨卡托之範圍內
 * @returns {{ calc: Function, isShown: Function }}
 */
export function createModelMatrix([lat, lng]) {
    let a = (lng * Math.PI) / 180
    let b = (lat * Math.PI) / 180
    //墨卡托: 全球為 0~1, 原點位置與 1 公尺之長度
    let ox = (180 + lng) / 360
    let oy = (180 - (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + b / 2))) / 360
    let s = 1 / (EARTH * Math.cos(b))
    //該緯度之卯酉圈(東西向)與子午圈(南北向)曲率半徑, 及其對球半徑之比
    let w2 = 1 - WGS84_E2 * Math.sin(b) ** 2
    let re = WGS84_A / Math.sqrt(w2)
    let rn = (re * (1 - WGS84_E2)) / w2
    let [ke, kn] = [RADIUS / re, RADIUS / rn]
    //球面: maplibre 之單位球座標, 原點位置(即向上之方向)與東、北之方向
    let up = [Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)]
    let east = [Math.cos(a), 0, -Math.sin(a)]
    let north = [-Math.sin(a) * Math.sin(b), Math.cos(b), -Math.cos(a) * Math.sin(b)]

    /**
     * 區域座標至裁切座標之矩陣, z 列由 setDepth 填入
     * @param {Object} args - maplibre custom layer 之 render 第 2 參數
     * @param {Number} lngCenter - 地圖中心之經度, 用以取最近之一份世界(跨 180 度經線)
     * @param {Float64Array} M - 存放結果之陣列
     * @returns {Float64Array} M
     */
    let calc = (args, lngCenter, M) => {
        let { mainMatrix, fallbackMatrix, projectionTransition: t } = args.defaultProjectionData
        let m = t > 0 ? fallbackMatrix : mainMatrix
        let x = ox + Math.round((180 + lngCenter) / 360 - ox)
        for (let i = 0; i < 4; i++) {
            M[i] = m[i] * s * ke
            M[4 + i] = -m[4 + i] * s * kn //墨卡托之Y朝南
            M[8 + i] = m[8 + i] * s
            M[12 + i] = m[i] * x + m[4 + i] * oy + m[12 + i]
        }
        if (t > 0) {
            let g = mainMatrix
            for (let i = 0; i < 4; i++) {
                let col = [g[i], g[4 + i], g[8 + i]]
                let vs = [dot(col, east) / re, dot(col, north) / rn, dot(col, up) / RADIUS, dot(col, up) + g[12 + i]]
                vs.forEach((v, k) => {
                    M[k * 4 + i] = M[k * 4 + i] * (1 - t) + v * t
                })
            }
        }
        return M
    }

    /**
     * 模型所在之地面是否在地圖所顯示之範圍內: 遠裁切面之外(傾斜時之遠方)與地球背面者為 false
     * @param {Object} args - 同 calc
     * @param {Float64Array} M - calc 之結果
     * @param {{ min: Array, max: Array }} box - 模型之範圍
     * @returns {Boolean}
     */
    let isShown = (args, M, box) => {
        let { projectionTransition: t, clippingPlane: p } = args.defaultProjectionData
        let { min, max } = box
        //下列兩項判斷對 x、y 皆為線性, 故只看四角
        let pts = [[min[0], min[1]], [max[0], min[1]], [min[0], max[1]], [max[0], max[1]]]
        if (pts.every(([x, y]) => M[3] * x + M[7] * y + M[15] > args.farZ)) return false
        if (t <= 0.999) return true //過渡中之地面介於平面與球面之間, 沒有明確之背面
        let isFront = ([x, y]) => dot(p, up) + (dot(p, east) * x) / re + (dot(p, north) * y) / rn + p[3] >= 0
        return pts.some(isFront)
    }

    return { calc, isShown }
}


/**
 * 模型範圍之深度
 * @param {Float64Array} M
 * @param {{ min: Array, max: Array }} box
 * @returns {Array} [最近, 最遠], 在相機後方者為負
 */
export function getDepthRange(M, box) {
    let near = Infinity
    let far = -Infinity
    for (let i = 0; i < 8; i++) {
        let x = i & 1 ? box.max[0] : box.min[0]
        let y = i & 2 ? box.max[1] : box.min[1]
        let z = i & 4 ? box.max[2] : box.min[2]
        let w = M[3] * x + M[7] * y + M[11] * z + M[15]
        near = Math.min(near, w)
        far = Math.max(far, w)
    }
    return [near, far]
}


/**
 * 以指定之近、遠裁切面填入 z 列, 畫面位置不變。地圖之遠裁切面只顧及地面, 沿用者地下之模型會被切掉
 * @param {Float64Array} M
 * @param {Number} near - 大於 0
 * @param {Number} far - 大於 near
 */
export function setDepth(M, near, far) {
    let k = (far + near) / (far - near)
    for (let i = 2; i < 16; i += 4) M[i] = k * M[i + 1]
    M[14] -= (2 * far * near) / (far - near)
}


/**
 * 相機於區域座標之位置: 裁切座標 x、y、w 皆為 0 之點
 * @param {Float64Array} M
 * @returns {Array} [x, y, z]
 */
export function getEye(M) {
    let [x, y, w] = getRows(M)
    let [yw, wx, xy] = [cross(y, w), cross(w, x), cross(x, y)]
    let d = -dot(x, yw)
    return [0, 1, 2].map((k) => (M[12] * yw[k] + M[13] * wx[k] + M[15] * xy[k]) / d)
}


/**
 * 自相機穿過畫面上一點之射線
 * @param {Float64Array} M
 * @param {Number} nx - 畫面位置, 左為 -1、右為 1
 * @param {Number} ny - 畫面位置, 下為 -1、上為 1
 * @returns {{ origin: Array, dir: Array, depth: Number }} dir 為單位向量, depth 為沿射線前進 1 公尺所增加之深度
 */
export function getRay(M, nx, ny) {
    let [x, y, w] = getRows(M)
    let v = cross(x.map((q, k) => q - nx * w[k]), y.map((q, k) => q - ny * w[k]))
    let r = Math.hypot(...v) * (dot(v, w) < 0 ? -1 : 1) //朝相機前方
    let dir = v.map((q) => q / r)
    return { origin: getEye(M), dir, depth: dot(dir, w) }
}
