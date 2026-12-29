/**
 * copyOpt.mjs
 * 使用端所給設定之複製、走訪、比較、列舉與寫回之單一來源(R21): 設定內之存取器讀取拋錯者視為未給, 其餘照常, 且不改寫原件。
 * 使用端給之資料不得直接 cloneDeep、展開、深層監看或賦值: 任一鍵拋錯即使整份設定失敗
 */
import cloneDeep from 'lodash-es/cloneDeep.js'
import isEqual from 'lodash-es/isEqual.js'
import isEqualWith from 'lodash-es/isEqualWith.js'


//物件之巢狀層數上限: 超過者視為未給, 不以堆疊溢位收場
const DEPTH_MAX = 1000

//整個無法讀取者(如已撤銷之 Proxy); 有別於值為 undefined
const UNREADABLE = Symbol('unreadable')


//讀取一鍵, 拋錯者回 UNREADABLE
function readKey(o, k) {
    try {
        return o[k]
    }
    catch (err) {
        return UNREADABLE
    }
}


//Array.isArray 對已撤銷之 Proxy 拋錯
function isArray(v) {
    try {
        return Array.isArray(v)
    }
    catch (err) {
        return false
    }
}


//自有而可列舉之鍵, 含 Symbol 鍵
function ownKeys(o) {
    let ks = Object.keys(o)
    let ss = Object.getOwnPropertySymbols(o)
    return ss.length === 0 ? ks : ks.concat(ss.filter((s) => Object.prototype.propertyIsEnumerable.call(o, s)))
}


function copyArray(v, seen, depth) {
    let r = []
    seen.set(v, r)
    let n = v.length
    for (let i = 0; i < n; i++) {
        let c = copyValue(readKey(v, i), seen, depth)
        r.push(c === UNREADABLE ? undefined : c)
    }
    return r
}


function copyObject(v, seen, depth) {
    let proto = Object.getPrototypeOf(v)
    let plain = proto === Object.prototype || proto === null
    let r = plain ? {} : Object.create(proto)
    seen.set(v, r)
    let ks = ownKeys(v)
    for (let i = 0; i < ks.length; i++) {
        let k = ks[i]
        let c = copyValue(readKey(v, k), seen, depth)
        if (c === UNREADABLE) continue
        if (plain && k !== '__proto__') r[k] = c
        else Object.defineProperty(r, k, { value: c, writable: true, enumerable: true, configurable: true }) //不經原型上之 setter
    }
    return r
}


function copyValue(v, seen, depth) {
    if (v === UNREADABLE || v === null || typeof v !== 'object') return v
    let c = seen.get(v)
    if (c !== undefined) return c
    if (depth >= DEPTH_MAX) return UNREADABLE
    try {
        if (Array.isArray(v)) return copyArray(v, seen, depth + 1)
        if (Object.prototype.toString.call(v) === '[object Object]') return copyObject(v, seen, depth + 1)
        return cloneDeep([v])[0] //Date、Map、TypedArray 等依 lodash; 包一層使無法複製者(DOM 元素、Error 等)保留原參照
    }
    catch (err) {
        seen.delete(v) //只複製到一半者不得為他處所引用
        return UNREADABLE
    }
}


/**
 * 複製使用端所給之設定, 結果與 lodash cloneDeep 相同(含類別實例之原型、共用與循環參照), 惟不拋錯:
 * 讀取拋錯之鍵略去, 陣列之該元素為 undefined
 * @param {*} v
 * @returns {*} 整個無法讀取者為 undefined
 */
export function copyOpt(v) {
    let r = copyValue(v, new Map(), 0)
    return r === UNREADABLE ? undefined : r
}


function touchValue(v, seen, depth) {
    if (v === null || typeof v !== 'object' || seen.has(v) || depth > DEPTH_MAX) return
    seen.add(v)
    try {
        if (v.__v_skip || Object.isFrozen(v)) return
        if (v.__v_isRef === true) return touchValue(readKey(v, 'value'), seen, depth + 1)
        if (Array.isArray(v)) {
            for (let i = 0; i < v.length; i++) touchValue(readKey(v, i), seen, depth + 1)
            return
        }
        let ks = Object.keys(v)
        for (let i = 0; i < ks.length; i++) touchValue(readKey(v, ks[i]), seen, depth + 1)
    }
    catch (err) {
        //整個無法讀取者略過
    }
}


/**
 * 走訪設定之全部內容, 供 Vue 之監看函數收集相依: 範圍同 Vue 2.7 之 deep 監看(略過凍結者與標記 __v_skip 者), 惟讀取拋錯之鍵略過。
 * 不用 deep 監看: 其走訪途中拋錯者監看建立不成, 該次及其後之設定皆不生效
 * @param {*} v
 */
export function touchOpt(v) {
    touchValue(v, new Set(), 0)
}


/**
 * 比較兩份圖徵資料, 結果與 lodash isEqual 相同, 惟同一對物件只比一次: 任一對不同即整體不同, 故途中再遇到同一對者可視為相同。
 * lodash 對共用之物件逐處重比, 所需時間隨共用之層數倍增。
 * 唯一不同: 循環參照之圈數不同而逐層內容相同者(如 o.self 為 o, 與 o.self 為另一份指回 o 者), 此處可能視為相同
 * @param {*} a
 * @param {*} b
 * @returns {Boolean}
 */
export function isEqualOpt(a, b) {
    let seen = new Map()
    return isEqualWith(a, b, (x, y) => {
        if (x === null || y === null || typeof x !== 'object' || typeof y !== 'object') return undefined
        if (x instanceof Map || x instanceof Set) return isEqual(x, y) //成員為逐一試配, 不同之一對不代表整體不同
        if (seen.get(x) === y) return true
        seen.set(x, y)
        return undefined
    })
}


/**
 * 讀取使用端所給陣列之一元素(原參照, 非副本)
 * @param {*} v
 * @param {Number|String} i 索引
 * @returns {*} 非陣列、超出範圍或讀取拋錯者為 undefined
 */
export function readOptItem(v, i) {
    let e = isArray(v) ? readKey(v, i) : undefined
    return e === UNREADABLE ? undefined : e
}


/**
 * 列出使用端所給陣列之各元素(原參照, 非副本), 讀取拋錯之元素為 undefined
 * @param {*} v
 * @returns {Array|null} 非陣列者為 null
 */
export function listOpt(v) {
    try {
        return isArray(v) ? Array.from({ length: v.length }, (_, i) => readOptItem(v, i)) : null
    }
    catch (err) {
        return null
    }
}


/**
 * 寫回使用端之設定物件一鍵: 凍結、只有 getter 或 setter 拋錯而寫不進者不拋錯
 * @param {Object} o
 * @param {String} k
 * @param {*} v
 * @param {Function} [add] 原無此鍵時之新增方式(o, k, v), 如 Vue 之 $set
 * @returns {Boolean} 是否已寫入
 */
export function writeOpt(o, k, v, add = Reflect.set) {
    let has = () => Object.prototype.hasOwnProperty.call(o, k)
    try {
        if (has()) return Reflect.set(o, k, v)
        if (!Object.isExtensible(o)) return false
        add(o, k, v)
        return has() //不看 add 之回傳: Vue 之 $set 回傳所設之值
    }
    catch (err) {
        return false
    }
}
