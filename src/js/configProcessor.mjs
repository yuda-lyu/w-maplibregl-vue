/**
 * configProcessor.mjs
 * 負責將傳入的 opt prop 正規化為各面板配置，全部為純函式（無副作用）
 */
import each from 'lodash-es/each.js'
import get from 'lodash-es/get.js'
import cloneDeep from 'lodash-es/cloneDeep.js'
import size from 'lodash-es/size.js'
import isNumber from 'lodash-es/isNumber.js'
import isEqual from 'lodash-es/isEqual.js'
import omit from 'lodash-es/omit.js'
import isbol from 'wsemi/src/isbol.mjs'
import isstr from 'wsemi/src/isstr.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import isobj from 'wsemi/src/isobj.mjs'
import isarr from 'wsemi/src/isarr.mjs'
import { optReader, SPEC_NONNEG, SPEC_POSITIVE, CLUSTER_LEVEL_NUM_MAX, TIMER_MAX } from './numOpts.mjs'
import { ATTRIBUTION_KINDS } from './attributionItems.mjs'


const PANEL_SIZE_KEYS = ['width', 'maxWidth', 'height', 'maxHeight']

//底部資訊列之預設文字
const ATTRIBUTION_TEXT = { title: '圖資來源', close: '關閉', baseMap: '底圖', overlay: '套圖', terrain: '地形', other: '其他' }


//取使用端面板設定中 keys 以外之各鍵; 不讀取 keys 所列者(其存取器可能拋錯, 由呼叫端另以讀取器讀)
function getRest(user, keys) {
    return isobj(user) ? Object.fromEntries(Object.keys(user).filter((k) => !keys.includes(k)).map((k) => [k, user[k]])) : {}
}


//合併面板設定: 數值鍵另以讀取器讀(無效或未給者沿用 def 之值, def 無該鍵者結果亦無), 其餘鍵原樣覆蓋 def;
//不以展開運算子整份合併, 因展開會觸發存取器, 讀取拋錯之數值鍵即使整個面板失敗
function mergePanel(def, user, numKeys) {
    let p = { ...def, ...getRest(user, numKeys) }
    let rd = optReader(user)
    numKeys.forEach((k) => {
        let v = rd.num(k, null, SPEC_NONNEG, 'a non-negative number') //無效或未給者不覆蓋, 沿用 p 內展開自 def 之值
        if (v !== null) p[k] = v
    })
    return p
}


//讀取 def 所列之各文字鍵(顏色、標題等): 須為有內容之字串, 未給、讀取拋錯與其餘(null、數字、空白字串等)一律用 def 之值
function readTexts(rd, def) {
    return Object.fromEntries(Object.keys(def).map((k) => [k, rd(k, def[k], (v) => isestr(v) && v.trim() !== '', 'a non-empty string')]))
}


/** 面板尺寸樣式輔助（純函式）: p 之 width、maxWidth、height、maxHeight 須大於等於 0(單位 px), 無效者不寫樣式 */
export function buildPanelStyle(p) {
    let s = {}
    let rd = optReader(p)
    PANEL_SIZE_KEYS.forEach((k) => {
        let v = rd.num(k, null, SPEC_NONNEG, 'a non-negative number')
        if (v !== null) s[k] = `${v}px`
    })
    return s
}


/**
 * 取得使用端所給之底圖清單, 全套件只由此取得(R22): 只認 panelBaseMaps 之自有鍵 baseMaps 且為陣列者, 其內非物件之元素略過
 * @param {Object} opt - Vue component 的 opt prop
 * @returns {Array|null} 使用端之各條目(原物件, 非副本); 未給或非陣列者為 null
 */
function getOptBaseMaps(opt) {
    let p = get(opt, 'panelBaseMaps', null)
    let baseMaps = isobj(p) && Object.keys(p).includes('baseMaps') ? p.baseMaps : null
    return isarr(baseMaps) ? baseMaps.filter(isobj) : null
}


//底圖清單之正規化(回傳副本): colorShade 未給時補文件預設 ''(疊加層), 使面板分類(radio/checkbox)、switchBaseMap 與渲染端 isestr 判斷一致
function normBaseMaps(baseMaps) {
    let r = cloneDeep(baseMaps)
    each(r, (bm) => {
        if (!isstr(bm.colorShade)) bm.colorShade = ''
    })
    return r
}


/**
 * 使用端之底圖清單自上次處理後是否已改: 換成另一份(內容相同亦算)、增刪、調換順序、就地改內容。只比對底圖清單, 工作量與其筆數成正比
 * @param {Object} opt - Vue component 的 opt prop
 * @param {Array|null} optBaseMaps - 上次處理時之使用端清單(computePanelBaseMaps 所回傳者)
 * @param {Array|null} baseMapsDataTemp - 上次套用之底圖資料快照
 * @returns {Boolean}
 */
export function isOptBaseMapsChanged(opt, optBaseMaps, baseMapsDataTemp) {
    let now = getOptBaseMaps(opt)
    if (now === null || optBaseMaps === null) return now !== optBaseMaps
    return now.some((bm, k) => bm !== optBaseMaps[k]) || !isEqual(normBaseMaps(now), baseMapsDataTemp)
}


/**
 * 計算底圖面板配置。baseMaps 給陣列者照用(空陣列為明確之無底圖), 其內非物件之元素略過;
 * 未給或非陣列者, 首次用預設底圖, 其後沿用目前清單(含空清單)(R22)
 * @param {Object} opt - Vue component 的 opt prop
 * @param {Array} currentBaseMaps - 目前 panelBaseMaps.baseMaps（用於保留已選底圖）
 * @param {Object} currentTerrainMapTemp - 上次 terrainMap 快照（用於 diff）
 * @param {Array|null} currentBaseMapsDataTemp - 上次底圖資料快照（用於 diff），null 為尚未套用過（首次）
 * @param {Array} defBaseMapsData - 預設底圖配置
 * @param {Object} defTerrainMapData - 預設地形配置
 * @returns {{ panelBaseMaps, optBaseMaps, terrainMap, baseMapsChanged, terrainChanged, terrainExaggerationOnly }} optBaseMaps 為 panelBaseMaps.baseMaps 所由來之使用端各條目(索引一致), 供寫回; 使用端未給清單者為 null
 */
export function computePanelBaseMaps(opt, currentBaseMaps, currentTerrainMapTemp, currentBaseMapsDataTemp, defBaseMapsData, defTerrainMapData) {
    let def = { show: true, position: 'topleft', baseMaps: null, stopWheel: false }
    let p = mergePanel(def, get(opt, 'panelBaseMaps', null), PANEL_SIZE_KEYS)
    let optBaseMaps = getOptBaseMaps(opt)
    p = cloneDeep({ ...p, baseMaps: null }); p.style = buildPanelStyle(p)
    p.baseMaps = normBaseMaps(optBaseMaps || (isarr(currentBaseMapsDataTemp) ? currentBaseMaps : defBaseMapsData).filter(isobj))

    let tm = get(p, 'terrainMap', null)
    if (!isobj(tm)) tm = cloneDeep(defTerrainMapData)
    let terrainChanged = !isEqual(currentTerrainMapTemp, tm)
    //僅 exaggeration 變更(其餘欄位完全相同): 呼叫端可同來源就地更新倍率, 不整組重套(不重抓 DEM); 首次(無上次快照)或其餘欄位有變者為 false
    let terrainExaggerationOnly = terrainChanged && isobj(currentTerrainMapTemp) && isEqual(omit(currentTerrainMapTemp, 'exaggeration'), omit(tm, 'exaggeration'))

    let baseMapsChanged = !isEqual(currentBaseMapsDataTemp, p.baseMaps)

    return { panelBaseMaps: p, optBaseMaps, terrainMap: tm, baseMapsChanged, terrainChanged, terrainExaggerationOnly }
}


/**
 * 計算羅盤圖標面板配置
 * @param {Object} opt
 * @param {{ iconCompassRoseLight, iconCompassRoseDark }} uiResData
 * @returns {Object} panelCompassRose
 */
export function computePanelCompassRose(opt, uiResData) {
    let def = {
        show: false,
        position: 'topright',
        size: 120,
        withPanel: false,
        iconSrc: null,
        iconSrcLight: uiResData.iconCompassRoseLight,
        iconSrcDark: uiResData.iconCompassRoseDark,
    }
    return cloneDeep(mergePanel(def, get(opt, 'panelCompassRose', null), ['size']))
}


/** 計算 3D 指北針面板配置 */
export function computePanelCompass3d(opt) {
    let def = { show: true, position: 'topright', size: 44 }
    return cloneDeep(mergePanel(def, get(opt, 'panelCompass3d', null), ['size']))
}


/** 計算地圖資訊面板配置 */
export function computePanelLabels(opt) {
    let def = { show: true, title: '', useItems: ['lng', 'lat', 'zoom'], lng: 'Longitude', lat: 'Latitude', zoom: 'Zoom', position: 'topright' }
    let p = cloneDeep(mergePanel(def, get(opt, 'panelLabels', null), PANEL_SIZE_KEYS)); p.style = buildPanelStyle(p)
    return p
}


/** 計算圖層顯隱面板配置 */
export function computePanelItems(opt) {
    let def = { show: true, position: 'topleft', stopWheel: false }
    let p = cloneDeep(mergePanel(def, get(opt, 'panelItems', null), PANEL_SIZE_KEYS)); p.style = buildPanelStyle(p)
    return p
}


/** 計算縮放按鈕面板配置 */
export function computePanelZoom(opt) {
    let def = { show: true, position: 'bottomleft' }
    let defColors = {
        backgroundColor: 'rgba(255,255,255,0.95)',
        backgroundColorHover: 'rgba(230,230,230,1)',
        iconColor: '#000',
        iconColorHover: '#000',
        lineColor: '#ccc',
    }
    let p = get(opt, 'panelZoom', null)
    return cloneDeep({ ...def, ...getRest(p, Object.keys(defColors)), ...readTexts(optReader(p), defColors) })
}


/** 計算比例尺面板配置 */
export function computePanelScale(opt) {
    let def = { show: true, position: 'bottomright' }
    let p = get(opt, 'panelScale', null); if (!isobj(p)) p = {}
    return cloneDeep({ ...def, ...p })
}


/**
 * 計算來源標示之顯示設定
 * @param {Object} opt
 * @returns {{ type, inlineKinds, showMs, height, maxWidth, maxHeight, backgroundColor, lineColor, textColor, textColorSecondary, iconColorActive, text }}
 */
export function computePanelAttribution(opt) {
    let rd = optReader(optReader(opt).read('panelAttribution'))
    //種類全數無效者視為未給; 明給空陣列者為全不直接列出
    let kinds = rd.read('inlineKinds')
    let inlineKinds = isarr(kinds) ? ATTRIBUTION_KINDS.filter((k) => kinds.includes(k)) : []
    if (inlineKinds.length === 0 && !(isarr(kinds) && kinds.length === 0)) inlineKinds = [...ATTRIBUTION_KINDS]
    return {
        type: rd.enum('type', 'strip', ['strip', 'bar']),
        inlineKinds,
        showMs: rd.num('showMs', 5000, { gt: 0, max: TIMER_MAX }, `a number greater than 0 and at most ${TIMER_MAX}`),
        height: rd.num('height', 28, { min: 16 }, 'a number greater than or equal to 16'),
        maxWidth: rd.num('maxWidth', 300, SPEC_POSITIVE, 'a number greater than 0'),
        maxHeight: rd.num('maxHeight', 240, SPEC_POSITIVE, 'a number greater than 0'),
        ...readTexts(rd, {
            backgroundColor: 'rgba(17,22,30,0.82)',
            lineColor: 'rgba(255,255,255,0.12)',
            textColor: 'rgba(255,255,255,0.88)',
            textColorSecondary: 'rgba(255,255,255,0.55)',
            iconColorActive: '#ff5c93',
        }),
        text: readTexts(optReader(rd.read('text')), ATTRIBUTION_TEXT),
    }
}


/** 計算圖例面板配置 */
export function computePanelLegends(opt) {
    let def = { show: true, position: 'bottomright', maxWidth: 300, stopWheel: false }
    let p = cloneDeep(mergePanel(def, get(opt, 'panelLegends', null), PANEL_SIZE_KEYS)); p.style = buildPanelStyle(p)
    return p
}


/**
 * 計算叢集化設定
 * @param {Object} opt
 * @returns {{ enabled, radius, maxZoom, levelNum, levelValues, levelRadius,
 *             levelFillColors, levelLineColors, levelLineWidths, levelTextSizes, levelTextColors, key }}
 */
export function computeClusterOpts(opt) {
    let cpEnabled = get(opt, 'clusterPoints', null)
    if (!isbol(cpEnabled)) cpEnabled = false
    let rd = optReader(opt)
    let cpRadius = rd.num('clusterPointsRadius', 50, SPEC_POSITIVE, 'a number greater than 0')
    let cpMaxZoom = rd.num('clusterPointsMaxZoom', 14, { min: 0, max: LIM_ZOOM }, 'a number from 0 to 24')
    let cpLevelNum = rd.int('clusterPointsLevelNum', 3, { min: 1, max: CLUSTER_LEVEL_NUM_MAX }, `an integer from 1 to ${CLUSTER_LEVEL_NUM_MAX}`)
    //預設陣列補齊到指定長度: levelNum > 預設長度時依規則外插, 避免靜默降級成較少級數
    let padArr = (arr, n, fnNext) => {
        let r = arr.slice(0, n)
        while (r.length < n) r.push(fnNext(r[r.length - 1]))
        return r
    }
    let cpLevelValues = get(opt, 'clusterPointsLevelValues', null)
    if (!isarr(cpLevelValues) || cpLevelValues.length !== cpLevelNum - 1) cpLevelValues = padArr([10, 100], cpLevelNum - 1, (last) => last * 10)
    let cpLevelRadius = get(opt, 'clusterPointsLevelRadius', null)
    if (!isarr(cpLevelRadius) || cpLevelRadius.length !== cpLevelNum) cpLevelRadius = padArr([10, 15, 20], cpLevelNum, (last) => last + 5)
    let cpLevelFillColors = get(opt, 'clusterPointsLevelFillColors', null)
    if (!isarr(cpLevelFillColors) || cpLevelFillColors.length !== cpLevelNum) cpLevelFillColors = padArr(['rgba(140, 40, 25, 0.75)', 'rgba(255, 125, 50, 0.75)', 'rgba(255, 50, 100, 0.75)'], cpLevelNum, (last) => last)
    let cpLevelLineColors = get(opt, 'clusterPointsLevelLineColors', null)
    if (!isarr(cpLevelLineColors) || cpLevelLineColors.length !== cpLevelNum) cpLevelLineColors = padArr(['#fff', '#fff', '#fff'], cpLevelNum, (last) => last)
    let cpLevelLineWidths = get(opt, 'clusterPointsLevelLineWidths', null)
    if (!isarr(cpLevelLineWidths) || cpLevelLineWidths.length !== cpLevelNum) cpLevelLineWidths = padArr([2, 2, 2], cpLevelNum, (last) => last)
    let cpLevelTextSizes = get(opt, 'clusterPointsLevelTextSizes', null)
    if (!isarr(cpLevelTextSizes) || cpLevelTextSizes.length !== cpLevelNum) cpLevelTextSizes = padArr([12, 12, 12], cpLevelNum, (last) => last)
    let cpLevelTextColors = get(opt, 'clusterPointsLevelTextColors', null)
    if (!isarr(cpLevelTextColors) || cpLevelTextColors.length !== cpLevelNum) cpLevelTextColors = padArr(['#fff', '#fff', '#fff'], cpLevelNum, (last) => last)

    let key = JSON.stringify({
        cpEnabled,
        cpRadius,
        cpMaxZoom,
        cpLevelNum,
        cpLevelValues,
        cpLevelRadius,
        cpLevelFillColors,
        cpLevelLineColors,
        cpLevelLineWidths,
        cpLevelTextSizes,
        cpLevelTextColors,
    })

    return {
        enabled: cpEnabled,
        radius: cpRadius,
        maxZoom: cpMaxZoom,
        levelNum: cpLevelNum,
        levelValues: cpLevelValues,
        levelRadius: cpLevelRadius,
        levelFillColors: cpLevelFillColors,
        levelLineColors: cpLevelLineColors,
        levelLineWidths: cpLevelLineWidths,
        levelTextSizes: cpLevelTextSizes,
        levelTextColors: cpLevelTextColors,
        key,
    }
}


//圖台縮放範圍預設: 0~22(maxZoom 同 maplibre 預設; minZoom 0=整個世界於 512px 圖磚恰為一幅; maplibre 6.14.0 實作之 minZoom 預設為 -2〔文件寫 0〕, 故由本套件明給)
export const DEF_MIN_ZOOM = 0
export const DEF_MAX_ZOOM = 22
const LIM_ZOOM = 24 //maplibre MapOptions 之合法上限

//超出 0~24 者夾限(文件載明); 非有效數字者回 null(視為未給)
function toZoomLimit(rd, key) {
    let v = rd.num(key, null, undefined, 'a number')
    return v === null ? null : Math.min(Math.max(v, 0), LIM_ZOOM)
}

/**
 * 正規化圖台縮放範圍(opt.minZoom、opt.maxZoom): 有效數字或數字字串依數值; 非有限數、'0x10' 等非有效數字視為未給用預設(0、22); 夾在 0~24;
 * minZoom 大於 maxZoom 時忽略 minZoom(ignoredMin=true, 由呼叫端警告一次; 同圖磚 minzoom/maxzoom 之作法, maxZoom 為保護性欄位)。
 * 範圍只交給地圖把關(R11), 元件側不另夾 opt.zoom
 * @param {Object} opt
 * @returns {{ minZoom: Number, maxZoom: Number, ignoredMin: Boolean }}
 */
export function computeZoomRange(opt) {
    let rd = optReader(opt)
    let mn = toZoomLimit(rd, 'minZoom')
    let mx = toZoomLimit(rd, 'maxZoom')
    let minZoom = mn === null ? DEF_MIN_ZOOM : mn
    let maxZoom = mx === null ? DEF_MAX_ZOOM : mx
    let ignoredMin = false
    if (minZoom > maxZoom) {
        ignoredMin = true
        minZoom = Math.min(DEF_MIN_ZOOM, maxZoom)
    }
    return { minZoom, maxZoom, ignoredMin }
}

//center 合法: 兩值皆為有限數且緯度在 ±90 內(經度不限, maplibre 會 wrap); isNumber 對 NaN 為 true, 故須另驗有限
function isValidCenter(c) {
    return isarr(c) && size(c) === 2 && isNumber(c[0]) && isNumber(c[1]) && Number.isFinite(c[0]) && Number.isFinite(c[1]) && Math.abs(c[0]) <= 90
}

/**
 * 計算基本 opt 設定（zoom, minZoom, maxZoom, center, panelBackgroundColor 等）。對任何輸入皆回合法值且不拋錯(R13)
 * @param {Object} opt
 * @param {Number} currentZoom
 * @param {Array} currentCenter
 * @returns {{ zoom, minZoom, maxZoom, ignoredMin, center, panelBackgroundColor, displayPopupOnlyone, displayOrderByType, popupPosition, tooltipPosition, projection }}
 */
export function computeBasicOpt(opt, currentZoom, currentCenter) {
    let pbc = get(opt, 'panelBackgroundColor', null)
    if (!isstr(pbc)) pbc = 'rgba(255,255,255,0.95)'

    let zr = computeZoomRange(opt)

    //zoom 不在此夾值: 層級範圍只由地圖之 minZoom/maxZoom 把關(地圖實際可達層級另受投影影響, 如 globe 之下限隨緯度而略低於 minZoom,
    //元件側另夾一次必與地圖實際值不一致而拉回); 超出範圍之值交 map.setZoom/jumpTo, 由 changeOpt 以地圖實際值回寫;
    //非有限數、'0x10' 等非有效數字視為未給(預設 6)
    let zoom = optReader(opt).num('zoom', 6, undefined, 'a number')

    let center = get(opt, 'center', null)
    if (!isValidCenter(center)) center = [23.5, 121.1]
    center = cloneDeep(center)

    let displayPopupOnlyone = get(opt, 'displayPopupOnlyone', null)
    if (!isbol(displayPopupOnlyone)) displayPopupOnlyone = true

    let displayOrderByType = get(opt, 'displayOrderByType', null)
    if (!isbol(displayOrderByType)) displayOrderByType = true

    let pp = get(opt, 'popupPosition', null)
    let popupPosition = (isestr(pp) && ['top', 'bottom', 'left', 'right'].includes(pp)) ? pp : null

    let tp = get(opt, 'tooltipPosition', null)
    let tooltipPosition = (isestr(tp) && ['top', 'bottom', 'left', 'right'].includes(tp)) ? tp : null

    let projection = get(opt, 'projection', null)
    if (!isstr(projection) || !['globe', 'mercator'].includes(projection)) projection = ''

    return { zoom, minZoom: zr.minZoom, maxZoom: zr.maxZoom, ignoredMin: zr.ignoredMin, center, panelBackgroundColor: pbc, displayPopupOnlyone, displayOrderByType, popupPosition, tooltipPosition, projection }
}
