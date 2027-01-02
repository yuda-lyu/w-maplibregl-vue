/**
 * numOpts.mjs
 * 數值設定之單一判定來源(依自有套件〈輸入參數之檢測機制〉): 元件、圖層渲染、底圖與公開方法讀數值一律經本檔。
 * 選填數值以 wsemi isenum(整數以 iseint)判定, 數字字串照收並轉為數字; 非有限數(NaN、±Infinity)、'0x10'、'12abc'、''、布林、null、物件、
 * 超出各鍵範圍者一律視為未給, 由呼叫端取現行預設; 各讀取函數不拋錯, 且只讀設定物件之自有屬性(非一般物件之設定物件其鍵視為未給)。
 * 數值陣列(尺寸、錨點、叢集各級)之任一元素無效即整個視為未給; 點與點集合之各鍵、等值線之色階亦由本檔讀取, 使正規化、繪製與彈窗三處一致
 */
import getOptReader from 'wsemi/src/getOptReader.mjs'
import isenum from 'wsemi/src/isenum.mjs'
import iseint from 'wsemi/src/iseint.mjs'
import isarr from 'wsemi/src/isarr.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import iseobj from 'wsemi/src/iseobj.mjs'
import isbol from 'wsemi/src/isbol.mjs'
import isPlainObj from 'wsemi/src/isPlainObj.mjs'
import omit from 'lodash-es/omit.js'
import oc from 'wsemi/src/color.mjs'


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
 * 讀取文字鍵(顏色、標題、圖片來源等): 須為有內容之字串, 其餘(含空字串與只含空白者)回 def。
 * 只檢測是否為字串, 不檢測顏色是否可解析: MapLibre 未公開其判定, wsemi 之顏色解析與其接受範圍不同(如 #ffff 只有前者拒收)
 * @param {Function} rd 設定物件之讀取器
 * @param {String} key
 * @param {*} def
 * @returns {*}
 */
export function readText(rd, key, def) {
    return rd(key, def, isText, 'a non-empty string')
}


/**
 * 是否為有內容之字串(空字串與只含空白者不算)
 * @param {*} v
 * @returns {Boolean}
 */
export function isText(v) {
    return isestr(v) && v.trim() !== ''
}


/**
 * 讀取定長陣列: 逐一轉換前 n 個元素, 全數有效才回傳轉換後之新陣列, 其餘(非陣列、長度不符、任一元素無效)回 null
 * @param {Function} rd 設定物件之讀取器
 * @param {String} key
 * @param {Number} n 長度
 * @param {Function} conv (元素) => 程式所用之值, 無效者回 null
 * @param {String} desc 種類描述
 * @param {Object} [opt] longer: 是否容許較長(只取前 n 個), 預設 false; check: (轉換後之陣列) => 是否有效
 * @returns {Array|null}
 */
function readItems(rd, key, n, conv, desc, { longer = false, check = () => true } = {}) {
    let r = null
    rd(key, null, (v) => {
        if (!isarr(v) || v.length < n || (!longer && v.length > n)) return false
        let items = Array.from({ length: n }, (_, i) => conv(v[i]))
        if (items.includes(null) || !check(items)) return false
        r = items
        return true
    }, desc)
    return r
}


//數值元素之轉換: 依 spec 之範圍判定, 無效回 null
function toNum(spec) {
    return (v) => (isenum(v, spec) ? Number(v) : null)
}


/**
 * 叢集各級之數值陣列(門檻、半徑、線寬、字級)
 * @param {Function} rd 設定物件之讀取器
 * @param {String} key
 * @param {Number} n 長度
 * @param {Boolean} [increasing=false] true 為門檻: 有限數且嚴格遞增(MapLibre step 表達式之要求); false 為其餘三者: 大於等於 0
 * @returns {Array|null} 無效者為 null
 */
export function readLevelNums(rd, key, n, increasing = false) {
    if (increasing) {
        return readItems(rd, key, n, toNum(), `an array of ${n} strictly increasing numbers`, { check: (vs) => vs.every((v, i) => i === 0 || v > vs[i - 1]) })
    }
    return readItems(rd, key, n, toNum(SPEC_NONNEG), `an array of ${n} non-negative numbers`)
}


/**
 * 叢集各級之顏色陣列: 各元素須為有內容之字串(不檢測是否可解析, 理由見 readText)
 * @param {Function} rd 設定物件之讀取器
 * @param {String} key
 * @param {Number} n 長度
 * @returns {Array|null} 無效者為 null
 */
export function readLevelColors(rd, key, n) {
    return readItems(rd, key, n, (v) => (isText(v) ? v : null), `an array of ${n} non-empty strings`)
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
 * 六型集合與三維模型共用之標題、說明與顯隱
 * @param {Object} set
 * @param {Boolean} defVisible 顯隱預設
 * @returns {{ title: String, msg: String, visible: Boolean }}
 */
export function readSetBase(set, defVisible) {
    let rd = optReader(set)
    return {
        title: rd('title', '', isestr, 'a non-empty string'),
        msg: rd('msg', '', isestr, 'a non-empty string'),
        visible: rd('visible', defVisible, isbol, 'a boolean'),
    }
}


//六型集合之設定鍵(圖形資料 points、latLngs、geojson、image 以外之文件所列各鍵)
const SET_KEYS = [
    'key', 'title', 'msg', 'order', 'visible', 'lineColor', 'lineWidth', 'fillColor', 'opacity',
    'type', 'size', 'iconSrc', 'iconSize', 'iconAnchor', 'popupAnchor', 'tooltipAnchor',
    'legendMsg', 'thresholds', 'gradient', 'getColor', 'fillOpacity', 'lineColorHover', 'lineWidthHover', 'fillOpacityHover', 'changeStyleWhenHover',
    'legendNumDig', 'legendTextFormater', 'legendTextExtra', 'polygonClipOuter', 'polygonsClipInner', 'polygonsContainInner',
]


/**
 * 集合之各欄位, 供正規化結果帶入圖形資料與自訂欄位: 類別實例之設定鍵視為未給, 故去除(否則攤平為一般物件後, 其後之讀取又當成有給)
 * @param {Object} set
 * @returns {Object} 新物件
 */
export function getSetFields(set) {
    return isPlainObj(set) ? { ...set } : omit({ ...set }, SET_KEYS)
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


//每點皆讀一次(數萬點), 說明文字先組好而不用 rd.enum(其每次呼叫皆重組說明文字, 5 萬點約多 10ms)
const POINT_TYPES = ['circle', 'icon']
const POINT_TYPES_DESC = `one of ${POINT_TYPES.map((v) => `'${v}'`).join(', ')}`
const isPointType = (v) => POINT_TYPES.includes(v)


//圖標尺寸 [寬, 高]: 圖片以整數像素登錄, 故取四捨五入後之整數(至少 1), 圖標偏移與彈窗位置亦以此計算
function readIconSize(rd) {
    let v = readItems(rd, 'iconSize', 2, toNum(SPEC_POSITIVE), 'an array of 2 positive numbers')
    return v === null ? null : v.map((n) => Math.max(1, Math.round(n)))
}


//圖標定位位置 [x, y]: 由圖標左上角起算, 可為負值與 0
function readIconAnchor(rd) {
    return readItems(rd, 'iconAnchor', 2, toNum(), 'an array of 2 finite numbers')
}


/**
 * 錨點之額外偏移 [dx, dy](popupAnchor、tooltipAnchor、anchorOffset): 只用前兩個元素, 可為負值與 0
 * @param {Function} rd 設定物件之讀取器
 * @param {String} key
 * @returns {Array|null} 無效者為 null
 */
export function readAnchor(rd, key) {
    return readItems(rd, key, 2, toNum(), 'an array of 2 finite numbers', { longer: true })
}


/**
 * 點集合(pointSets[i])中供各點繼承之設定
 * @param {Object} set
 * @returns {{ order, lineWidth, type, size, fillColor, lineColor, iconSrc, iconSize, iconAnchor, popupAnchor, tooltipAnchor }}
 *          iconSrc 未給者為 ''; iconAnchor、popupAnchor、tooltipAnchor 未給者為 null
 */
export function readPointSet(set) {
    let rd = optReader(set)
    return {
        ...readSetNums(set, 1),
        type: readPointType(rd, 'circle'),
        size: rd.num('size', 10, SPEC_NONNEG, 'a non-negative number'),
        fillColor: readText(rd, 'fillColor', 'rgba(0,150,255,0.65)'),
        lineColor: readText(rd, 'lineColor', 'rgba(255,255,255,1)'),
        iconSrc: readText(rd, 'iconSrc', ''),
        iconSize: readIconSize(rd) || [25, 41],
        iconAnchor: readIconAnchor(rd),
        popupAnchor: readAnchor(rd, 'popupAnchor'),
        tooltipAnchor: readAnchor(rd, 'tooltipAnchor'),
    }
}


/**
 * 點或點集合之呈現類型: 'circle' 或 'icon', 其餘回 def
 * @param {Function} rd 設定物件之讀取器
 * @param {String} def
 * @returns {String}
 */
export function readPointType(rd, def) {
    return rd('type', def, isPointType, POINT_TYPES_DESC, `'${def}'`)
}


/**
 * 點自身之數值(半徑、線寬): 大於 0 之有效數字才覆蓋, 其餘(含 0, 沿用既有「未給則繼承」之行為)回 def
 * @param {Function} rd 點之讀取器
 * @param {String} key
 * @param {Number} def
 * @returns {Number}
 */
export function readPointNum(rd, key, def) {
    let v = rd.num(key, null, SPEC_NONNEG, 'a non-negative number')
    return v === null || v === 0 ? def : v
}


/**
 * 圓點之外觀: 點未給或無效者繼承點集合
 * @param {Function} rd 點之讀取器
 * @param {Object} set readPointSet 之結果
 * @param {String} [keySize='size'] 半徑之鍵名: 使用端所給之點為 'size', 正規化後之點為 'radius'
 * @returns {{ radius, fillColor, lineColor, lineWidth }}
 */
export function readPointCircle(rd, set, keySize = 'size') {
    return {
        radius: readPointNum(rd, keySize, set.size),
        fillColor: readText(rd, 'fillColor', set.fillColor),
        lineColor: readText(rd, 'lineColor', set.lineColor),
        lineWidth: readPointNum(rd, 'lineWidth', set.lineWidth),
    }
}


/**
 * 圖標點之圖片、尺寸、定位位置與彈窗及提示之偏移: 各自於點未給或無效時繼承點集合
 * @param {Function} rd 點之讀取器
 * @param {Object} set readPointSet 之結果
 * @returns {{ isOwnSrc: Boolean, iconSrc, iconSize, iconAnchor, popupAnchor, tooltipAnchor }} isOwnSrc 為圖片是否由點自給
 */
export function readPointIcon(rd, set) {
    let src = readText(rd, 'iconSrc', '')
    return {
        isOwnSrc: src !== '',
        iconSrc: src || set.iconSrc,
        iconSize: readIconSize(rd) || set.iconSize,
        iconAnchor: readIconAnchor(rd) || set.iconAnchor,
        popupAnchor: readAnchor(rd, 'popupAnchor') || set.popupAnchor,
        tooltipAnchor: readAnchor(rd, 'tooltipAnchor') || set.tooltipAnchor,
    }
}


/**
 * 一個點之繪製值: 只建一個讀取器, 圓點不讀圖標之鍵, 圖標點不讀圓點之鍵(數萬點)
 * @param {Object} pt 點
 * @param {Object} set readPointSet 之結果
 * @param {String} [keySize] 半徑之鍵名, 見 readPointCircle
 * @returns {Object} type 與該型別之各值(readPointCircle 或 readPointIcon 之結果)
 */
export function readPointDraw(pt, set, keySize) {
    let rd = optReader(pt)
    let type = readPointType(rd, set.type)
    return Object.assign({ type }, type === 'circle' ? readPointCircle(rd, set, keySize) : readPointIcon(rd, set))
}


//正規化後之 points 陣列(已凍結) → 各點之繪製值
let kpPointDraws = new WeakMap()


/**
 * 記下正規化時已判定之各點繪製值, 供繪製端直接使用而不再逐點判定
 * @param {Array} points 正規化後之 points, 其後不得再改
 * @param {Array} draws 各點之 readPointDraw 結果, 索引一致
 */
export function keepPointDraws(points, draws) {
    kpPointDraws.set(points, draws)
}


/**
 * 取得各點之繪製值
 * @param {Array} points 點集合之 points
 * @param {Object} set readPointSet 之結果
 * @returns {Array} 索引與 points 一致; 未經正規化者(直接呼叫繪製函數)於此逐點判定
 */
export function getPointDraws(points, set) {
    return kpPointDraws.get(points) || (isarr(points) ? Array.from(points, (pt) => readPointDraw(pt, set, 'radius')) : [])
}


/**
 * 點之彈窗或提示之指向偏移: 依序用點自給者、點集合所給者, 皆無效者依所繪圖形計算(圓點之彈窗在圓頂、提示在圓心; 圖標皆在圖標頂端)
 * @param {String} key 'popupAnchor' 或 'tooltipAnchor'
 * @param {Object} pt 點
 * @param {Object} set 點集合
 * @param {Object} p 該點之繪製屬性(feature properties)
 * @returns {Array} [dx, dy]
 */
export function getPointAnchor(key, pt, set, p) {
    let rd = optReader(pt)
    let st = readPointSet(set)
    let isPopup = key === 'popupAnchor'
    let v = readAnchor(rd, key) || st[key]
    if (v !== null) return v
    if (p._ptype === 'circle') return isPopup ? [0, -p._radius] : [0, 0]
    let defY = isPopup ? p._defPopupAnchorY : p._defTooltipAnchorY //以預設圖標繪製者, 其頂端之偏移於繪製時記下
    return [0, isenum(defY) ? defY : -readPointIcon(rd, st).iconSize[1]]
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


//色階之鍵須皆為 0 至 1 之數字字串, 且兩端皆取得顏色(任一色無法解析者 interp 拋錯)
function isGradient(v) {
    if (!iseobj(v) || !Object.keys(v).every((k) => isenum(k, SPEC_RATIO))) return false
    let f = oc.interp(v)
    return isestr(f(0)) && isestr(f(1))
}


/**
 * 等值線之色階(contourSets[i].gradient)
 * @param {Object} contourSet
 * @returns {Object|null} 未給或無法解析者為 null(用預設色)
 */
export function readGradient(contourSet) {
    return optReader(contourSet)('gradient', null, isGradient, 'an object of parsable colors covering 0 to 1')
}


//DEM 圖磚邊長之下限: MapLibre 對小於 16 者於建立來源時拋錯(maplibre-gl 6.23.1 source/load_tilejson.ts 之 MIN_TILE_SIZE)
const DEM_TILE_SIZE_MIN = 16


/**
 * 地形與陰影 DEM 圖磚之邊長(terrainSource、hillshadeSource 之 tileSize)
 * @param {Object} src
 * @returns {Number}
 */
export function readDemTileSize(src) {
    return optReader(src).num('tileSize', 256, { min: DEM_TILE_SIZE_MIN }, `a number of at least ${DEM_TILE_SIZE_MIN}`)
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
 * 底圖條目是否顯示(baseMaps[i].visible): 限布林 true, 其餘(含 'false'、1)為不顯示
 * @param {Object} bm - 底圖條目
 * @returns {Boolean}
 */
export function isBaseMapShown(bm) {
    return optReader(bm).read('visible') === true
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


const LAT_MAX = 90


/**
 * 座標之單一判定(R25): 陣列之前兩個元素為 [緯度, 經度], 皆為有效數字(數字或數字字串)且緯度在 ±90 內; 經度不限範圍(跨換日線者合法), 其後之元素忽略
 * @param {*} v
 * @returns {Array|null} 兩個數字之新陣列, 無效者為 null
 */
export function readLatLng(v) {
    if (!isarr(v) || !isenum(v[0]) || !isenum(v[1])) return null
    let lat = Number(v[0])
    return Math.abs(lat) <= LAT_MAX ? [lat, Number(v[1])] : null
}


/**
 * 緯度限於 ±90(平移之偏移量由本套件算出者)
 * @param {Number} lat 有限數
 * @returns {Number}
 */
export function clampLat(lat) {
    return Math.min(Math.max(lat, -LAT_MAX), LAT_MAX)
}


//折線與多邊形座標之層數: 2 為單一線或環, 3 為多線或多環, 4 為再包一層者
const LATLNGS_LEVEL_MIN = 2
const LATLNGS_LEVEL_MAX = 4


//是否沒有任何內容: 只由空陣列構成, 其內至多再有 n 層
function isBlank(v, n = LATLNGS_LEVEL_MAX) {
    return n >= 0 && isarr(v) && v.every((c) => isBlank(c, n - 1))
}


//層數: 逐層取第一個有內容之陣列子元素, 沒有者即為頂點(1 層); 只數到上限之次一層, 循環參照者亦止於此
function countLevel(v, n = 1) {
    let c = n > LATLNGS_LEVEL_MAX ? undefined : v.find((c) => isarr(c) && !isBlank(c))
    return c === undefined ? n : countLevel(c, n + 1)
}


//level 層之座標轉為數字: 線、環以上各層略去沒有內容之子元素(線、環內之空陣列為無效頂點); 任一頂點無效、層數不一或多邊形之環不足 3 點(首尾同點者尾點不計)者回 null
function toLatLngs(v, level, isPolygon) {
    if (level === 1) return readLatLng(v)
    if (!isarr(v)) return null
    let r = []
    for (let c of v) {
        if (isBlank(c, level - 3)) continue
        let t = toLatLngs(c, level - 1, isPolygon)
        if (t === null) return null
        r.push(t)
    }
    if (isPolygon && level === 2) {
        let p = r[0]
        let q = r[r.length - 1]
        let closed = p[0] === q[0] && p[1] === q[1]
        if (r.length - (closed ? 1 : 0) < 3) return null
    }
    return r
}


/**
 * 折線與多邊形之座標(polylineSets[i].latLngs、polygonSets[i].latLngs 與等值線之剔除、保留多邊形): 各頂點依 readLatLng 判定並轉為數字
 * @param {*} v 2 至 4 層之陣列; 折線之 4 層者只取第一個有內容之多折線, 其餘不讀不判
 * @param {String} kind 'polyline' 或 'polygon'(各環須至少 3 點)
 * @returns {Array|null} 層數不變之新陣列(折線 4 層者為 3 層); 沒有內容者(未給、非陣列、只由空陣列構成)為 [], 無效者為 null
 */
export function readLatLngs(v, kind) {
    if (!isarr(v) || isBlank(v)) return []
    let level = countLevel(v)
    if (level < LATLNGS_LEVEL_MIN || level > LATLNGS_LEVEL_MAX) return null
    if (kind === 'polygon') return toLatLngs(v, level, true)
    return level === LATLNGS_LEVEL_MAX ? toLatLngs(v.find((c) => !isBlank(c, level - 3)), level - 1, false) : toLatLngs(v, level, false)
}


/**
 * 圖徵 id 之索引尾段('polylineSet-<n>'之 n): 非負整數之字串回索引, 其餘回 null
 * @param {String} s
 * @returns {Number|null}
 */
export function readSetIndex(s) {
    return iseint(s, { use: 'index' }) ? Number(s) : null
}
