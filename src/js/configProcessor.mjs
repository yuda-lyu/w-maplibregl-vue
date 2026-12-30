/**
 * configProcessor.mjs
 * 負責將傳入的 opt prop 正規化為各面板配置，全部為純函式（無副作用）
 */
import isEqual from 'lodash-es/isEqual.js'
import omit from 'lodash-es/omit.js'
import isbol from 'wsemi/src/isbol.mjs'
import isstr from 'wsemi/src/isstr.mjs'
import isobj from 'wsemi/src/isobj.mjs'
import isarr from 'wsemi/src/isarr.mjs'
import { optReader, readText, readLatLng, readLevelNums, readLevelColors, SPEC_NONNEG, SPEC_POSITIVE, CLUSTER_LEVEL_NUM_MAX, TIMER_MAX } from './numOpts.mjs'
import { copyOpt, listOpt } from './copyOpt.mjs'
import { ATTRIBUTION_KINDS } from './attributionItems.mjs'


const PANEL_SIZE_KEYS = ['width', 'maxWidth', 'height', 'maxHeight']

const PANEL_POSITIONS = ['topleft', 'topright', 'bottomleft', 'bottomright']

const POPUP_POSITIONS = ['top', 'bottom', 'left', 'right']

//地圖資訊區之項目, 亦為其預設次序
const LABEL_ITEMS = ['lng', 'lat', 'zoom']

//底部資訊列之預設文字
const ATTRIBUTION_TEXT = { title: '圖資來源', close: '關閉', baseMap: '底圖', overlay: '套圖', terrain: '地形', other: '其他' }

//深色資訊區塊(底部資訊列、橫排之地圖資訊區)之預設顏色
const DARK_COLORS = {
    backgroundColor: 'rgba(17,22,30,0.82)',
    lineColor: 'rgba(255,255,255,0.12)',
    textColor: 'rgba(255,255,255,0.88)',
    textColorSecondary: 'rgba(255,255,255,0.55)',
}

//3D指北針之預設提示文字
const COMPASS3D_TEXT = { faceNorth: 'Click to face north', reset2d: 'Click to reset 2D north-up view' }

//縮放按鈕之預設提示文字
const ZOOM_TEXT = { zoomIn: '放大', zoomOut: '縮小' }


//使用端一個面板設定之讀取器: 一次計算只建一個, 供該面板之各鍵共用
function readPanel(opt, name) {
    return optReader(optReader(opt).read(name))
}


//讀取面板之一鍵, 有效與否依鍵名與 def 之種類而定: position 限四角, 布林限布林, 陣列限陣列, 其餘(文字, 可為空字串)限字串; 無效或未給者用 def
function readPanelKey(rd, k, def) {
    if (k === 'position') return rd.enum(k, def, PANEL_POSITIONS)
    if (isbol(def)) return rd(k, def, isbol, 'a boolean')
    if (isarr(def)) return rd(k, def, isarr, 'an array')
    return rd(k, def, isstr, 'a string')
}


//讀取使用端之面板設定(rd 為其讀取器): numKeys 為數值鍵(def 無該鍵者, 無效或未給時結果亦無), def 所列之其他鍵見 readPanelKey, 兩者皆未列者原樣帶入。
//逐鍵經讀取器, 不以展開運算子整份合併: 展開會觸發存取器, 任一鍵讀取拋錯即使整個面板失敗
function mergePanel(def, rd, numKeys = []) {
    let keys = Object.keys(def).filter((k) => !numKeys.includes(k))
    let others = Object.keys(rd.rest([...keys, ...numKeys]))
    let p = {
        ...def,
        ...Object.fromEntries(others.map((k) => [k, rd.read(k)])),
        ...Object.fromEntries(keys.map((k) => [k, readPanelKey(rd, k, def[k])])),
    }
    numKeys.forEach((k) => {
        let v = rd.num(k, null, SPEC_NONNEG, 'a non-negative number') //無效或未給者不覆蓋, 沿用 p 內展開自 def 之值
        if (v !== null) p[k] = v
    })
    return p
}


//讀取 def 所列之各文字鍵(顏色、標題等): 須為有內容之字串, 其餘一律用 def 之值
function readTexts(rd, def) {
    return Object.fromEntries(Object.keys(def).map((k) => [k, readText(rd, k, def[k])]))
}


//面板尺寸樣式(單位 px): p 為 mergePanel 之結果, 其自有之 width、maxWidth、height、maxHeight 即為有效數字
function buildPanelStyle(p) {
    return Object.fromEntries(Object.keys(p).filter((k) => PANEL_SIZE_KEYS.includes(k)).map((k) => [k, `${p[k]}px`]))
}


/**
 * 取得使用端所給之底圖清單, 全套件只由此取得(R22): 只認 panelBaseMaps 之自有鍵 baseMaps 且為陣列者, 其內非物件之元素略過
 * @param {Function} rd - panelBaseMaps 之讀取器
 * @returns {Array|null} 使用端之各條目(原物件, 非副本); 未給或非陣列者為 null
 */
function getOptBaseMaps(rd) {
    let baseMaps = listOpt(rd.read('baseMaps'))
    return baseMaps === null ? null : baseMaps.filter(isobj)
}


//底圖清單之正規化(回傳副本, 類別實例之欄位視為未給): colorShade 未給時補文件預設 ''(疊加層), 使面板分類(radio/checkbox)、switchBaseMap 與渲染端 isestr 判斷一致;
//visible 限布林, 給了其他值者為不顯示(面板之勾選與地圖一致)
function normBaseMaps(baseMaps) {
    return baseMaps.map((v) => {
        let bm = copyOpt(optReader(v).rest([]))
        if (!isstr(bm.colorShade)) bm.colorShade = ''
        if (bm.visible && !isbol(bm.visible)) bm.visible = false
        return bm
    })
}


/**
 * 使用端之底圖清單自上次處理後是否已改: 換成另一份(內容相同亦算)、增刪、調換順序、就地改內容。只比對底圖清單, 工作量與其筆數成正比
 * @param {Object} opt - Vue component 的 opt prop
 * @param {Array|null} optBaseMaps - 上次處理時之使用端清單(computePanelBaseMaps 所回傳者)
 * @param {Array|null} baseMapsDataTemp - 上次套用之底圖資料快照
 * @returns {Boolean}
 */
export function isOptBaseMapsChanged(opt, optBaseMaps, baseMapsDataTemp) {
    let now = getOptBaseMaps(readPanel(opt, 'panelBaseMaps'))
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
    let def = { show: true, position: 'topleft', stopWheel: false }
    let rd = readPanel(opt, 'panelBaseMaps')
    let optBaseMaps = getOptBaseMaps(rd)
    let p = copyOpt({ ...mergePanel(def, rd, PANEL_SIZE_KEYS), baseMaps: null }); p.style = buildPanelStyle(p)
    p.baseMaps = normBaseMaps(optBaseMaps || (isarr(currentBaseMapsDataTemp) ? currentBaseMaps : defBaseMapsData).filter(isobj))

    let tm = isobj(p.terrainMap) ? p.terrainMap : copyOpt(defTerrainMapData)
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
    return copyOpt(mergePanel(def, readPanel(opt, 'panelCompassRose'), ['size']))
}


/** 計算 3D 指北針面板配置 */
export function computePanelCompass3d(opt) {
    let def = { show: true, position: 'topright', size: 44 }
    let rd = readPanel(opt, 'panelCompass3d')
    return copyOpt({ ...mergePanel(def, rd, ['size']), text: readTexts(optReader(rd.read('text')), COMPASS3D_TEXT) })
}


/** 計算地圖資訊面板配置; useItems 只收 LABEL_ITEMS 所列者, 其餘略過並於 opt 或面板設定之 debug 為 true 時提示, 順序與重複照原樣; 各顏色只供 type 為 'bar' 時使用 */
export function computePanelLabels(opt) {
    let def = { show: true, title: '', useItems: LABEL_ITEMS, lng: 'Longitude', lat: 'Latitude', zoom: 'Zoom', position: 'topright' }
    let rdOpt = optReader(opt)
    let rd = optReader(rdOpt.read('panelLabels'))
    let p = copyOpt({ ...mergePanel(def, rd, PANEL_SIZE_KEYS), type: rd.enum('type', 'table', ['table', 'bar']), zoomDigits: rd.int('zoomDigits', null, { min: 0, max: 5 }, 'an integer from 0 to 5'), ...readTexts(rd, DARK_COLORS) }); p.style = buildPanelStyle(p)
    let items = p.useItems.filter((v) => LABEL_ITEMS.includes(v))
    if (items.length < p.useItems.length) (rdOpt.debug ? rdOpt : rd).warn('useItems', `an array of ${LABEL_ITEMS.map((v) => `'${v}'`).join(', ')}`)
    p.useItems = items
    return p
}


/** 計算圖層顯隱面板配置 */
export function computePanelItems(opt) {
    let def = { show: true, position: 'topleft', stopWheel: false }
    let p = copyOpt(mergePanel(def, readPanel(opt, 'panelItems'), PANEL_SIZE_KEYS)); p.style = buildPanelStyle(p)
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
    let rd = readPanel(opt, 'panelZoom')
    return copyOpt({ ...mergePanel(def, rd), ...readTexts(rd, defColors), text: readTexts(optReader(rd.read('text')), ZOOM_TEXT) })
}


/** 計算比例尺面板配置 */
export function computePanelScale(opt) {
    let def = { show: true, position: 'bottomright' }
    return copyOpt(mergePanel(def, readPanel(opt, 'panelScale')))
}


/**
 * 計算來源標示之顯示設定
 * @param {Object} opt
 * @returns {{ type, inlineKinds, showMs, height, maxWidth, maxHeight, backgroundColor, lineColor, textColor, textColorSecondary, iconColorActive, text }}
 */
export function computePanelAttribution(opt) {
    let rd = readPanel(opt, 'panelAttribution')
    //種類全數無效者視為未給; 明給空陣列者為全不直接列出
    let kinds = listOpt(rd.read('inlineKinds')) || ATTRIBUTION_KINDS
    let inlineKinds = ATTRIBUTION_KINDS.filter((k) => kinds.includes(k))
    if (inlineKinds.length === 0 && kinds.length > 0) inlineKinds = [...ATTRIBUTION_KINDS]
    return {
        type: rd.enum('type', 'strip', ['strip', 'bar']),
        inlineKinds,
        showMs: rd.num('showMs', 5000, { gt: 0, max: TIMER_MAX }, `a number greater than 0 and at most ${TIMER_MAX}`),
        height: rd.num('height', 28, { min: 16 }, 'a number greater than or equal to 16'),
        maxWidth: rd.num('maxWidth', 300, SPEC_POSITIVE, 'a number greater than 0'),
        maxHeight: rd.num('maxHeight', 240, SPEC_POSITIVE, 'a number greater than 0'),
        ...readTexts(rd, { ...DARK_COLORS, iconColorActive: '#ff5c93' }),
        text: readTexts(optReader(rd.read('text')), ATTRIBUTION_TEXT),
    }
}


/** 計算圖例面板配置 */
export function computePanelLegends(opt) {
    let def = { show: true, position: 'bottomright', maxWidth: 300, stopWheel: false }
    let p = copyOpt(mergePanel(def, readPanel(opt, 'panelLegends'), PANEL_SIZE_KEYS)); p.style = buildPanelStyle(p)
    return p
}


/**
 * 計算叢集化設定
 * @param {Object} opt
 * @returns {{ enabled, radius, maxZoom, levelNum, levelValues, levelRadius,
 *             levelFillColors, levelLineColors, levelLineWidths, levelTextSizes, levelTextColors, key }}
 */
export function computeClusterOpts(opt) {
    let rd = optReader(opt)
    let cpEnabled = rd('clusterPoints', false, isbol, 'a boolean')
    let cpRadius = rd.num('clusterPointsRadius', 50, SPEC_POSITIVE, 'a number greater than 0')
    let cpMaxZoom = rd.num('clusterPointsMaxZoom', 14, { min: 0, max: LIM_ZOOM }, 'a number from 0 to 24')
    let cpLevelNum = rd.int('clusterPointsLevelNum', 3, { min: 1, max: CLUSTER_LEVEL_NUM_MAX }, `an integer from 1 to ${CLUSTER_LEVEL_NUM_MAX}`)
    //預設陣列補齊到指定長度: levelNum > 預設長度時依規則外插, 避免靜默降級成較少級數
    let padArr = (arr, n, fnNext) => {
        let r = arr.slice(0, n)
        while (r.length < n) r.push(fnNext(r[r.length - 1]))
        return r
    }
    //各級陣列: 長度不符或任一元素無效者整個用預設
    let same = (last) => last
    let cpLevelValues = readLevelNums(rd, 'clusterPointsLevelValues', cpLevelNum - 1, true) || padArr([10, 100], cpLevelNum - 1, (last) => last * 10)
    let cpLevelRadius = readLevelNums(rd, 'clusterPointsLevelRadius', cpLevelNum) || padArr([10, 15, 20], cpLevelNum, (last) => last + 5)
    let cpLevelLineWidths = readLevelNums(rd, 'clusterPointsLevelLineWidths', cpLevelNum) || padArr([2, 2, 2], cpLevelNum, same)
    let cpLevelTextSizes = readLevelNums(rd, 'clusterPointsLevelTextSizes', cpLevelNum) || padArr([12, 12, 12], cpLevelNum, same)
    let cpLevelFillColors = readLevelColors(rd, 'clusterPointsLevelFillColors', cpLevelNum) || padArr(['rgba(140, 40, 25, 0.75)', 'rgba(255, 125, 50, 0.75)', 'rgba(255, 50, 100, 0.75)'], cpLevelNum, same)
    let cpLevelLineColors = readLevelColors(rd, 'clusterPointsLevelLineColors', cpLevelNum) || padArr(['#fff', '#fff', '#fff'], cpLevelNum, same)
    let cpLevelTextColors = readLevelColors(rd, 'clusterPointsLevelTextColors', cpLevelNum) || padArr(['#fff', '#fff', '#fff'], cpLevelNum, same)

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


/**
 * 計算檢視三維內容所需之建圖設定
 * @param {Object} opt
 * @returns {{ antialias: Boolean, maxPitch: Number }}
 */
export function computeViewOpt(opt) {
    let rd = optReader(opt)
    return {
        antialias: rd('antialias', false, isbol, 'a boolean'),
        maxPitch: rd.num('maxPitch', 60, { min: 0, max: 90 }, 'a number from 0 to 90'), //60 為 maplibre 之預設
    }
}


/**
 * 計算基本 opt 設定（zoom, minZoom, maxZoom, center, panelBackgroundColor 等）。對任何輸入皆回合法值且不拋錯(R13)
 * @param {Object} opt
 * @param {Number} currentZoom
 * @param {Array} currentCenter
 * @returns {{ zoom, minZoom, maxZoom, ignoredMin, center, panelBackgroundColor, displayOrderByType, popupPosition, tooltipPosition, projection }}
 */
export function computeBasicOpt(opt, currentZoom, currentCenter) {
    let rd = optReader(opt)
    let zr = computeZoomRange(opt)

    //zoom 不在此夾值: 層級範圍只由地圖之 minZoom/maxZoom 把關(地圖實際可達層級另受投影影響, 如 globe 之下限隨緯度而略低於 minZoom,
    //元件側另夾一次必與地圖實際值不一致而拉回); 超出範圍之值交 map.setZoom/jumpTo, 由 changeOpt 以地圖實際值回寫;
    //非有限數、'0x10' 等非有效數字視為未給(預設 6)
    let zoom = rd.num('zoom', 6, undefined, 'a number')

    let center = [23.5, 121.1]
    rd('center', center, (v) => {
        let c = copyOpt(v) //檢測之值即使用之值
        let ll = isarr(c) && c.length === 2 ? readLatLng(c) : null
        if (ll === null) return false
        center = ll
        return true
    }, 'an array of 2 finite numbers with latitude from -90 to 90')

    return {
        zoom,
        ...zr,
        center,
        panelBackgroundColor: rd('panelBackgroundColor', 'rgba(255,255,255,0.95)', isstr, 'a string'),
        displayOrderByType: rd('displayOrderByType', true, isbol, 'a boolean'),
        popupPosition: rd.enum('popupPosition', 'top', POPUP_POSITIONS),
        tooltipPosition: rd.enum('tooltipPosition', 'left', POPUP_POSITIONS),
        projection: rd.enum('projection', '', ['globe', 'mercator']),
    }
}
