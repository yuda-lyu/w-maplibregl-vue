/**
 * readModel.mjs
 * getModel 回傳值之檢查與轉換; 純計算。readModel 只看結構而不逐元素讀取, 於主執行緒執行; readMeshs 逐元素檢查, 於背景執行緒執行。
 * 有誤者一律拋錯而整個模型不顯示, 訊息只說明是哪個部位之第幾個元素, 不含資料內容
 */
import isarr from 'wsemi/src/isarr.mjs'
import isobj from 'wsemi/src/isobj.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import oc from 'wsemi/src/color.mjs'


//座標絕對值之上限(公尺): 地球半徑約 6.4e6 公尺, 逾此者切平面已無意義, 多為直接給了大地座標(單精度於 270 萬公尺處只能分辨 0.25 公尺)
export const COORD_MAX = 1e6
export const COLOR_DEF = '#999999'

const TYPES = ['Float32Array', 'Float64Array', 'Int8Array', 'Uint8Array', 'Uint8ClampedArray', 'Int16Array', 'Uint16Array', 'Int32Array', 'Uint32Array', 'Array']


//種類名稱, 如 Float32Array、DataView、Undefined; 資料可能來自另一個執行環境(iframe), 故不用 instanceof
let getType = (v) => Object.prototype.toString.call(v).slice(8, -1)


//顏色轉為 #rrggbb, 無法解析者為 null
let toHex = (v) => {
    try {
        return oc.toHexString(v)
    }
    catch (err) {
        return null
    }
}


/**
 * 檢查 getModel 回傳值之結構
 * @param {*} model
 * @returns {{ parts: Array, meshs: Array, warns: Array }} parts 各元素為 { key, color }(color 為 #rrggbb), warns 為不影響顯示之說明
 */
export function readModel(model) {
    let { parts, meshs } = isobj(model) ? model : {}
    if (!isarr(parts) || !isarr(meshs) || parts.length !== meshs.length || parts.length === 0) {
        throw new Error('須回傳 { parts, meshs }, 兩者為等長且不為空之陣列')
    }
    let badColors = []
    let sames = []
    let keys = new Set()
    let rs = Array.from(parts, (p, k) => {
        if (!isobj(p)) throw new Error(`parts[${k}] 須為物件`)
        let key = isestr(p.key) ? p.key : ''
        if (key !== '' && keys.has(key)) sames.push(k)
        keys.add(key)
        let hex = p.color === undefined ? COLOR_DEF : toHex(p.color)
        if (hex === null) badColors.push(k)
        return { key, color: hex === null ? COLOR_DEF : hex }
    })
    let ms = Array.from(meshs, (m, k) => {
        if (!isobj(m)) throw new Error(`meshs[${k}] 須為物件`)
        let { position, normal, index } = m
        for (let [name, v] of Object.entries({ position, normal, index })) {
            if (!TYPES.includes(getType(v))) throw new Error(`meshs[${k}].${name} 為 ${getType(v)}, 須為數字之型別陣列或陣列`)
            if (v.length % 3 !== 0) throw new Error(`meshs[${k}].${name} 之長度須為 3 之倍數`)
        }
        if (position.length !== normal.length) throw new Error(`meshs[${k}] 之 position 與 normal 長度須相同`)
        return { position, normal, index }
    })
    let warns = []
    if (badColors.length > 0) warns.push(`parts 第 ${badColors.join('、')} 個(自 0 起)之 color 無法解析, 改用預設色`)
    if (sames.length > 0) warns.push(`parts 第 ${sames.join('、')} 個(自 0 起)之 key 與前面之部位重複, 共用同一組樣式`)
    return { parts: rs, meshs: ms, warns }
}


//轉為單精度陣列, 已是者沿用; 各元素須為有限數且絕對值不逾 max
let toFloats = (vs, name, max) => {
    let r = getType(vs) === 'Float32Array' ? vs : new Float32Array(vs.length)
    for (let i = 0; i < vs.length; i++) {
        let v = vs[i]
        if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`${name}[${i}] 不是有限數`)
        if (v > max || v < -max) throw new Error(`${name}[${i}] 之絕對值逾 ${max} 公尺, 座標須為相對於原點之公尺, 不可直接給大地座標`)
        if (r !== vs) r[i] = v
    }
    return r
}


//法向只取方向而不論長度, 故整數型別不必換算; Int16Array 原樣沿用以節省記憶體
let toNormals = (vs, name) => (getType(vs) === 'Int16Array' ? vs : toFloats(vs, name, 3e38))


//轉為 Uint32Array, 已是者沿用; 各元素須為小於頂點數之非負整數
let toIndex = (vs, name, num) => {
    let r = getType(vs) === 'Uint32Array' ? vs : new Uint32Array(vs.length)
    for (let i = 0; i < vs.length; i++) {
        let v = vs[i]
        if (!Number.isInteger(v) || v < 0) throw new Error(`${name}[${i}] 不是非負整數`)
        if (v >= num) throw new Error(`${name}[${i}] 超出頂點數 ${num}`)
        if (r !== vs) r[i] = v
    }
    return r
}


/**
 * 逐元素檢查各網格並轉為繪製所用之型別, 不改寫傳入之陣列
 * @param {Array} meshs - readModel 之 meshs
 * @returns {Array} 各元素為 { position: Float32Array, normal: Float32Array|Int16Array, index: Uint32Array }
 */
export function readMeshs(meshs) {
    let rs = meshs.map((m, k) => ({
        position: toFloats(m.position, `meshs[${k}].position`, COORD_MAX),
        normal: toNormals(m.normal, `meshs[${k}].normal`),
        index: toIndex(m.index, `meshs[${k}].index`, m.position.length / 3),
    }))
    if (rs.every((m) => m.index.length === 0)) throw new Error('meshs 沒有任何三角形')
    return rs
}
