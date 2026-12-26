/**
 * numOpts.mjs
 * 數值設定之單一判定來源(依自有套件〈輸入參數之檢測機制〉): 元件、圖層渲染、底圖與公開方法讀數值一律經本檔。
 * 選填數值以 wsemi isenum(整數以 iseint)判定, 數字字串照收並轉為數字; 非有限數(NaN、±Infinity)、'0x10'、'12abc'、''、布林、null、物件、
 * 超出各鍵範圍者一律視為未給, 由呼叫端取現行預設; 各讀取函數不拋錯, 且只讀設定物件之自有屬性(非一般物件之設定物件其鍵視為未給)
 */
import getOptReader from 'wsemi/src/getOptReader.mjs'
import isenum from 'wsemi/src/isenum.mjs'
import iseint from 'wsemi/src/iseint.mjs'


const TAG = 'w-maplibregl-vue'


//叢集分級數量上限: ①MapLibre step 表達式要求門檻嚴格遞增, 預設門檻逐級乘 10(10、100…), 分級 16 時最末門檻 10^15 仍為可精確表示之整數
//(10^16 > 2^53); ②地圖符號分級超過約 9~12 級即難以目視分辨, 16 已留餘裕。超出者視為未給(預設 3)
export const CLUSTER_LEVEL_NUM_MAX = 16


//計時器之上限(毫秒): 瀏覽器以 32 位元有號整數計時, 超過者會立即觸發
export const TIMER_MAX = 2147483647


//各類範圍(isenum 之 spec); 透明度兩類: 文件載明夾限者(底圖、影像)不用 SPEC_RATIO 而另行夾限
export const SPEC_POSITIVE = Object.freeze({ use: 'positive' })
export const SPEC_NONNEG = Object.freeze({ use: 'nonnegative' })
export const SPEC_RATIO = Object.freeze({ use: 'ratio' })


/**
 * 取得設定物件之讀取器(wsemi getOptReader): 只讀自有屬性、每鍵只取一次、讀取拋錯視為未給
 * @param {Object} [obj] 設定物件, 非一般物件者各鍵視為未給
 * @returns {Function} rd(key, def, check, desc, defDesc), 另有 rd.num、rd.int、rd.enum、rd.read 等
 */
export function optReader(obj) {
    return getOptReader(TAG, obj)
}


/**
 * 透明度之值域夾限至 0~1(文件載明「超出範圍夾限」之欄位: 底圖與影像之 opacity)
 * @param {Number} v 有限數
 * @returns {Number}
 */
export function clampUnit(v) {
    return Math.min(Math.max(v, 0), 1)
}


/**
 * 影像透明度(imageSets[i].opacity): 有效數字者夾限 0~1(文件載明超出範圍夾限), 其餘(含非有限)為 1
 * @param {Object} imageSet
 * @returns {Number}
 */
export function readImageOpacity(imageSet) {
    let v = optReader(imageSet).num('opacity', null)
    return v === null ? 1 : clampUnit(v)
}


/**
 * 影像四至(imageSets[i].image 之 lngMin、lngMax、latMin、latMax)為必要值: 任一缺漏或非有效數字即回 null(由呼叫端略過該影像並警告)
 * @param {Object} image
 * @returns {{ lngMin: Number, lngMax: Number, latMin: Number, latMax: Number }|null}
 */
export function readImageBounds(image) {
    let rd = optReader(image)
    let lngMin = rd.num('lngMin', null)
    let lngMax = rd.num('lngMax', null)
    let latMin = rd.num('latMin', null)
    let latMax = rd.num('latMax', null)
    if (lngMin === null || lngMax === null || latMin === null || latMax === null) return null
    return { lngMin, lngMax, latMin, latMax }
}


/**
 * 等值線圖例小數位數(contourSets[i].legendNumDig): 0~100 之整數(dig 之位數範圍), 其餘為 null(不取位)
 * @param {Object} contourSet
 * @returns {Number|null}
 */
export function readLegendNumDig(contourSet) {
    return optReader(contourSet).int('legendNumDig', null, { use: 'digits' }, 'an integer from 0 to 100')
}


/**
 * 集合共用之 order 與 lineWidth(pointSets、polylineSets、polygonSets、geojsonSets)
 * @param {Object} set
 * @param {Number} defLineWidth 線寬預設
 * @returns {{ order: Number|null, lineWidth: Number }} order 無效為 null; lineWidth 須大於等於 0
 */
export function readSetNums(set, defLineWidth) {
    let rd = optReader(set)
    let order = rd.num('order', null, undefined, 'a finite number')
    let lineWidth = rd.num('lineWidth', defLineWidth, SPEC_NONNEG, 'a non-negative number')
    return { order, lineWidth }
}


/**
 * 單點之框線寬度(pointSets[i].points[j].lineWidth): 大於 0 之有效數字者覆蓋, 其餘(含 0, 沿用既有「未給則繼承」之行為)回集合值
 * @param {Object} pt
 * @param {Number} setLineWidth 所屬點集合之框線寬度
 * @returns {Number}
 */
export function readPointLineWidth(pt, setLineWidth) {
    let v = optReader(pt).num('lineWidth', null, SPEC_NONNEG, 'a non-negative number')
    return v === null || v === 0 ? setLineWidth : v
}


/**
 * 影像集合之 order 與 opacity
 * @param {Object} imageSet
 * @returns {{ order: Number|null, opacity: Number }}
 */
export function readImageSetNums(imageSet) {
    let order = optReader(imageSet).num('order', null, undefined, 'a finite number')
    return { order, opacity: readImageOpacity(imageSet) }
}


/**
 * 等值線集合之數值: order、lineWidth(≥0)、fillOpacity(0~1)、lineWidthHover(≥0)、fillOpacityHover(0~1)、legendNumDig(0~100 整數)
 * @param {Object} contourSet
 * @returns {Object}
 */
export function readContourNums(contourSet) {
    let rd = optReader(contourSet)
    return {
        order: rd.num('order', null, undefined, 'a finite number'),
        lineWidth: rd.num('lineWidth', 1, SPEC_NONNEG, 'a non-negative number'),
        fillOpacity: rd.num('fillOpacity', 0.2, SPEC_RATIO, 'a number from 0 to 1'),
        lineWidthHover: rd.num('lineWidthHover', 3, SPEC_NONNEG, 'a non-negative number'),
        fillOpacityHover: rd.num('fillOpacityHover', 0.5, SPEC_RATIO, 'a number from 0 to 1'),
        legendNumDig: readLegendNumDig(contourSet),
    }
}


/**
 * popup 可調整大小之尺寸(opt.popupResize 之 minWidth、minHeight、width、height), 須大於等於 0
 * @param {Object} cfg
 * @returns {{ minWidth: Number, minHeight: Number, width: Number, height: Number }}
 */
export function readPopupSizes(cfg) {
    let rd = optReader(cfg)
    let size = (key, def) => rd.num(key, def, SPEC_NONNEG, 'a non-negative number')
    return {
        minWidth: size('minWidth', 200),
        minHeight: size('minHeight', 200),
        width: size('width', 400),
        height: size('height', 300),
    }
}


/**
 * 透明度之必要參數(setOverlayOpacity 與 previewOverlayOpacity 之 val): 有效數字且 0~1 者回數值, 其餘回 null(不夾限)
 * @param {Number|String} val
 * @returns {Number|null}
 */
export function readOverlayOpacity(val) {
    if (!isenum(val, SPEC_RATIO)) return null
    return Number(val)
}


/**
 * popup/tooltip 與錨點之間距: 有效數字取絕對值, 其餘為 5
 * @param {Number|String} gap
 * @returns {Number}
 */
export function readPopupGap(gap) {
    return isenum(gap) ? Math.abs(Number(gap)) : 5
}


/**
 * 圖徵 id 之索引尾段('polylineSet-<n>'之 n): 非負整數之字串回索引, 其餘回 null
 * @param {String} s
 * @returns {Number|null}
 */
export function readSetIndex(s) {
    return iseint(s, { use: 'index' }) ? Number(s) : null
}
