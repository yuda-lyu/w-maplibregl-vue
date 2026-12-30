/**
 * basemapManager.mjs
 * 底圖與 3D 地形的新增、切換、透明度控制
 */
import each from 'lodash-es/each.js'
import get from 'lodash-es/get.js'
import omit from 'lodash-es/omit.js'
import cloneDeep from 'lodash-es/cloneDeep.js'
import findLastIndex from 'lodash-es/findLastIndex.js'
import isEqual from 'lodash-es/isEqual.js'
import groupBy from 'lodash-es/groupBy.js'
import countBy from 'lodash-es/countBy.js'
import partition from 'lodash-es/partition.js'
import sortBy from 'lodash-es/sortBy.js'
import str2md5 from 'wsemi/src/str2md5.mjs'
import isobj from 'wsemi/src/isobj.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import isenum from 'wsemi/src/isenum.mjs'
import isarr from 'wsemi/src/isarr.mjs'
import { optReader, readText, isBaseMapShown, clampUnit, readOverlayOpacity, readDemTileSize, SPEC_NONNEG, SPEC_RATIO } from './numOpts.mjs'
import { getBaseMapStyle, needBaseMapStyle, setBaseMapSprite, haltBaseMapSprite, isBaseMapSpriteHalted } from './baseMapStyles.mjs'


// vector 型底圖之圖層型別(layerType), 其餘值視為未給 → fill
const LAYER_TYPES = ['fill', 'line', 'fill-extrusion']
function getLayerType(bm) {
    return optReader(bm).enum('layerType', 'fill', LAYER_TYPES)
}


// 圖磚層級欄位正規化: 數字或數字字串; 非有限數、負數、非數值回 null(視為未給)。
// maxzoom 無條件捨去、minzoom 無條件進位: maplibre 對小數層級之實際效果等同進位, 故捨去 maxzoom、進位 minzoom 方不請求服務沒有之層級
function toTileZoom(v, kind) {
    if (!isenum(v, SPEC_NONNEG)) return null
    let n = Number(v)
    return kind === 'min' ? Math.ceil(n) : Math.floor(n)
}


// 將設定之 minzoom/maxzoom 有效值寫入 source spec(未給或無效者不寫鍵, spec 與未給時完全相同);
// 兩者皆有效但 minzoom > maxzoom 時只捨 minzoom 並警告(maxzoom 為保護性欄位, 不可因 minzoom 誤設而失去)。
// useMin=false 供地形/陰影: DEM 低於 minzoom 時地形變平而非不顯示, 語義與底圖不同故不開放
function assignSourceZoomRange(spec, cfg, label, useMin = true) {
    let rd = optReader(cfg)
    let maxz = toTileZoom(rd.read('maxzoom'), 'max')
    let minz = useMin ? toTileZoom(rd.read('minzoom'), 'min') : null
    if (minz !== null && maxz !== null && minz > maxz) {
        console.warn(`[basemapManager] ${label}: minzoom(${minz}) > maxzoom(${maxz}), 忽略 minzoom`)
        minz = null
    }
    if (minz !== null) spec.minzoom = minz
    if (maxz !== null) spec.maxzoom = maxz
    return spec
}


// 將設定之來源標示(HTML 字串)寫入 source spec, 由 maplibre 之 AttributionControl 於該來源有可見圖層(或地形啟用)時顯示;
// 非有效字串視為未給而不寫鍵: spec 與未給時完全相同, 且 vector 得沿用其 TileJSON 自帶者(明給者優先於 TileJSON)
function assignSourceAttribution(spec, cfg) {
    let v = optReader(cfg).read('attribution')
    if (isestr(v)) spec.attribution = v
    return spec
}


/**
 * 疊加層(colorShade 空字串)透明度之單一擁有者(R14): 預設值與值域只在此決定, 渲染(vector/raster 建立與 paint 更新)與面板一律呼叫之。
 * bm.opacity 為數字或數字字串 → 夾在 0~1 之有限數(0 有效); 非數值/非有限(NaN、±Infinity、'abc'、布林、陣列…)視為未給 → vector 預設 0.8、其餘(raster/wms)預設 1;
 * type 為 'style' 不支援整組透明度(各層自帶 opacity, 常為 zoom 表達式) → 回 null
 * @param {Object} bm - 底圖條目
 * @returns {Number|null}
 */
export function getBaseMapOpacity(bm) {
    let rd = optReader(bm)
    let type = rd.read('type')
    if (type === 'style') return null
    let def = type === 'vector' ? 0.8 : 1
    let v = rd.num('opacity', null, undefined, 'a number')
    return v === null ? def : clampUnit(v) //超出 0~1 夾限(文件載明)
}


// fill-extrusion 建物色: 有效之 colorFillExtrusion(有內容之字串)則統一上色, 否則回退資料 colour 屬性(向後相容)
function fxColorExpr(bm) {
    return readText(optReader(bm), 'colorFillExtrusion', ['coalesce', ['get', 'colour'], '#aaaaaa'])
}


// 底圖/疊加層的穩定身分 key: 由內容(type/url/layer/layerType/colorShade/layers)衍生, 不綁陣列索引,
// 使重排時同一份內容的圖層 ID 不變 → 可用 moveLayer 增量重排, 免整批重抓圖磚.
// 本函數得一個條目之內容; 無法加入地圖之條目(非物件、url 無效、任一欄位無法轉為文字)回 null, 不拋錯: 其他條目不受影響
function baseMapContent(bm) {
    let rd = optReader(bm)
    if (!isestr(rd.read('url'))) return null
    try {
        return JSON.stringify(['type', 'url', 'layer', 'layerType', 'colorShade', 'layers'].map((k) => {
            let v = rd.read(k)
            return v == null ? '' : String(v)
        }))
    }
    catch (err) {
        return null
    }
}


// 全陣列的 key 串列(與陣列同序, 無法加入地圖之條目為 null), 各條目之 key 皆不同, 且不因次序而變:
// key 為內容之非英數字元改為 _ 所得; 內容不同而所得相同者(如只差中文圖層名), 該群全部條目於其後加內容之短雜湊;
// 內容完全相同者, 第二個起加尾碼 __2、__3…(已為他人所用者續增)。
// 計算量隨清單長度而增, 一輪處理多個條目者只算一次, 不逐條目重算
function baseMapKeys(baseMaps) {
    let contents = (isarr(baseMaps) ? baseMaps : []).map(baseMapContent)
    let rows = Object.entries(groupBy(Object.keys(contents).filter((i) => contents[i] !== null), (i) => contents[i])) //[內容, 各條目之索引]
        .map(([content, idxs]) => ({ content, idxs, key: JSON.parse(content).join('|').replace(/[^a-zA-Z0-9]/g, '_') }))
    let nums = countBy(rows, 'key')
    let [singles, others] = partition(sortBy(rows, 'content'), (row) => nums[row.key] === 1)
    let keys = contents.map(() => null)
    let used = new Set()
    let put = (i, key, n) => {
        let k = n === 1 ? key : `${key}__${n}`
        while (used.has(k)) k = `${key}__${++n}`
        used.add(k)
        keys[i] = k
    }
    each(singles, ({ key, idxs }) => put(idxs[0], key, 1)) //先給不加雜湊者, 他人加尾碼時避開
    each(others, ({ key, idxs, content }) => put(idxs[0], `${key}_${str2md5(content).slice(0, 8)}`, 1))
    each([...singles, ...others], ({ idxs }) => {
        each(idxs.slice(1), (i, j) => put(i, keys[idxs[0]], j + 2))
    })
    return keys
}


/**
 * 建立由來源 id 找回底圖條目之函數(鍵只算一次, 供逐一查找多個來源者用)
 * @param {Array} baseMaps - 底圖配置陣列
 * @returns {Function} (srcId) => 底圖條目(原物件), 非底圖之來源或已不在清單者為 null; style 型之各來源(id 帶 `-<來源名>` 尾碼)皆得其條目
 */
export function createBaseMapFinder(baseMaps) {
    let prefix = 'basemap-src-'
    let mp = new Map(baseMapKeys(baseMaps).map((key, k) => [key, baseMaps[k]]))
    return (srcId) => srcId.startsWith(prefix) ? mp.get(srcId.slice(prefix.length).split('-')[0]) || null : null
}


// 建立取得條目實際對應之所有 layer id 之函數 (索引) => id 陣列: style 型別展開為一組 layer(id 帶 `-<序號>-<原id>` 尾碼),
// 其餘型別為單一 layer。key 不含 '-', 故 `${id}-` 前綴過濾不會誤命中其他條目。
// 一輪處理建立一個, 逐條目取用: 鍵與地圖之圖層清單各只取一次
function createLayerIdsFinder(map, baseMaps, keys = baseMapKeys(baseMaps)) {
    let all = null
    return (idx) => {
        if (!map) return []
        let id = `basemap-layer-${keys[idx]}`
        let bm = get(baseMaps, idx, null)
        if (isobj(bm) && bm.type === 'style') {
            if (all === null) all = get(map.getStyle ? map.getStyle() : null, 'layers', []).map((l) => get(l, 'id', '')).filter((v) => isestr(v))
            return all.filter((v) => v.indexOf(`${id}-`) === 0)
        }
        return map.getLayer(id) ? [id] : []
    }
}


// 字型(glyphs)與圖示(sprite)之來源為全圖台單例: 改為該份樣式檔之設定; 與現值相同者不動作, 避免重載字型與圖示(圖示於下載途中被中止者除外, 須重新載入)
// sprite 僅支援字串形式(常見), 陣列形式不處理
function useStyleAssets(map, st) {
    if (isestr(st.glyphs) && map.getGlyphs() !== st.glyphs) map.setGlyphs(st.glyphs)
    let sprite = get((map.getSprite() || []).find((sp) => get(sp, 'id') === 'default'), 'url', null)
    if (isestr(st.sprite) && (sprite !== st.sprite || isBaseMapSpriteHalted(map, st.sprite))) setBaseMapSprite(map, st.sprite)
}


// 圖層已在地圖上、由隱藏轉為可見而樣式檔已自快取移除者: 地圖 → 最近一次之樣式檔網址, 待其重新下載後(addBaseMapStyles)才切換字型與圖示
let kpAssetUrl = new WeakMap()


// 條目之圖層顯隱(layout 之 visibility)
function getVisibility(bm) {
    return isBaseMapShown(bm) ? 'visible' : 'none'
}


// 依條目之 visible 設定其全部圖層之顯隱(圖層尚未加入者不動作);
// style 型由隱藏轉為可見者, 字型與圖示之來源一併改回該份之設定(期間可能已改為他份者)
function applyBaseMapVisible(map, bm, ids) {
    if (needBaseMapStyle(bm) && ids.length > 0 && map.getLayoutProperty(ids[0], 'visibility') === 'none') {
        let st = getBaseMapStyle(bm.url)
        if (st) useStyleAssets(map, st)
        kpAssetUrl.set(map, st ? null : bm.url)
    }
    each(ids, (id) => {
        map.setLayoutProperty(id, 'visibility', getVisibility(bm))
    })
}


// 將一份樣式檔之整組 sources/layers 加入現有 map(不可用 setStyle, 會清除資料圖層與地形); 加入者皆為可見。
// 字型來源須先於圖層設定(引擎於加入文字圖層時即檢查); 圖示來源於全部加入成功後才設定, 失敗者不得動到可見底圖之圖示。
// 內容有誤致地圖方法拋錯者: 移除已加入之部分、還原字型來源並回傳 false, 不外拋(其他底圖、資料圖層與面板不受影響); 警告與再試由樣式檔下載器處置
function addStyleGroup(map, bm, key, beforeId) {
    let st = getBaseMapStyle(bm.url)
    let srcPrefix = `basemap-src-${key}-`
    let layerPrefix = `basemap-layer-${key}-`
    let sids = []
    let lids = []
    let glyphs = map.getGlyphs() //沒有者為 null
    try {
        useStyleAssets(map, { glyphs: st.glyphs })
        each(Object.keys(st.sources || {}), (sn) => {
            if (map.getSource(srcPrefix + sn)) return
            map.addSource(srcPrefix + sn, st.sources[sn])
            sids.push(srcPrefix + sn)
        })
        each(st.layers, (l, i) => {
            let spec = cloneDeep(l)
            spec.id = `${layerPrefix}${i}-${l.id}` //共用條目前綴: 供 createLayerIdsFinder 聚合與 applyBaseMaps 前綴清除回收
            if (spec.source) spec.source = srcPrefix + spec.source
            spec.layout = { ...(spec.layout || {}), visibility: 'visible' }
            map.addLayer(spec, beforeId)
            lids.push(spec.id)
        })
        useStyleAssets(map, st)
        return true
    }
    catch (e) {
        each(lids, (id) => {
            if (map.getLayer(id)) map.removeLayer(id)
        })
        each(sids, (id) => {
            if (map.getSource(id)) map.removeSource(id)
        })
        if (map.getGlyphs() !== glyphs) map.setGlyphs(glyphs)
        return false
    }
}


/**
 * 將可見、樣式檔已下載而圖層尚未在地圖上之 style 型底圖加入地圖; 沒有可見之 style 型底圖者, 中止仍在下載之圖示檔。
 * 只加入該底圖自己之來源與圖層, 插在清單順序所定之位置(同 applyBaseMaps: 底圖在下、疊加層在上, 各依陣列序), 其餘圖層不動、不重抓圖磚
 * @param {Object} map - MapLibre 地圖實例
 * @param {Array} baseMaps - 底圖配置陣列
 * @returns {Array} 內容無法套用(地圖拋錯)之樣式檔網址, 不重複; 皆可套用者為空陣列
 */
export function addBaseMapStyles(map, baseMaps) {
    if (!map || !isarr(baseMaps)) return []
    if (!baseMaps.some(needBaseMapStyle)) haltBaseMapSprite(map)
    let bads = []
    let keys = baseMapKeys(baseMaps)
    let getLayerIds = createLayerIdsFinder(map, baseMaps, keys)
    let idxs = Object.keys(keys).map(Number)
    let isBase = (k) => isestr(get(baseMaps, [k, 'colorShade']))
    let order = [...idxs.filter(isBase), ...idxs.filter((k) => !isBase(k))] //由下而上之疊序
    each(order, (k, n) => {
        let bm = baseMaps[k]
        if (keys[k] === null || !needBaseMapStyle(bm) || !getBaseMapStyle(bm.url) || bads.includes(bm.url)) return
        if (getLayerIds(k).length > 0) { //已在地圖上
            if (kpAssetUrl.get(map) === bm.url) {
                kpAssetUrl.delete(map)
                useStyleAssets(map, getBaseMapStyle(bm.url))
            }
            return
        }
        //插入點: 疊序在前之條目(與地圖自有之背景層)中最上層者之上一層; 其上無圖層者加於最上
        let ids = map.getStyle().layers.map((l) => l.id)
        let lowers = order.slice(0, n).map((j) => `basemap-layer-${keys[j]}`)
        let top = findLastIndex(ids, (id) => id === 'background' || lowers.some((v) => id === v || id.indexOf(`${v}-`) === 0))
        if (!addStyleGroup(map, bm, keys[k], ids[top + 1])) bads.push(bm.url)
    })
    return bads
}


// WMS 之 LAYERS 參數: 逗號所分之各圖層名逐一編碼(名稱可含 #、&、空白等); 已是百分號編碼者照用, 不重複編碼;
// 冒號與斜線於查詢字串內合法(如 工作區:圖層), 保持原字
function encodeWmsLayers(v) {
    return `${v}`.split(',').map((s) => { //不可轉為文字者(如 Symbol)於此拋錯, 該條目略過
        try {
            if (decodeURIComponent(s) !== s) return s
        }
        catch (err) {} //有 % 而不是百分號編碼者
        return encodeURIComponent(s).replace(/%3A/g, ':').replace(/%2F/g, '/')
    }).join(',')
}


/**
 * 將底圖配置套用到 map（建立 raster/vector/wms/style source 與 layer）
 * style 型別只加入可見且樣式檔已下載者; 其餘(含內容無法套用者)由呼叫端其後之 addBaseMapStyles 補加或回報
 * @param {Object} map - MapLibre 地圖實例
 * @param {Array} baseMaps - 底圖配置陣列
 */
export function applyBaseMaps(map, baseMaps) {
    if (!map) return
    let keys = baseMapKeys(baseMaps) //須先於移除既有圖層: 其後才拋錯者, 既有底圖已移除而新的未加入
    //先掃除既有全部 basemap 圖層/來源: 結構性重套時, 被刪除或 key 變更(如換 url)的舊條目不得殘留——
    //否則舊圖層持續顯示且面板已無項目可控制, 反覆變更會累積 source/layer
    let style = map.getStyle ? (map.getStyle() || {}) : {}
    each((style.layers || []), (l) => {
        if (l && isestr(l.id) && l.id.indexOf('basemap-layer-') === 0 && map.getLayer(l.id)) map.removeLayer(l.id)
    })
    each(Object.keys(style.sources || {}), (id) => {
        if (id.indexOf('basemap-src-') === 0 && map.getSource(id)) map.removeSource(id)
    })
    let addBaseMapLayer = (bm, k) => {
        let rd = optReader(bm)
        if (!isestr(rd.read('url'))) {
            console.warn(`[basemapManager] baseMaps[${k}](${rd.read('name')}) url 無效, 略過`)
            return
        }
        if (keys[k] === null) {
            console.warn(`[basemapManager] baseMaps[${k}] 有欄位無法轉為文字, 略過`)
            return
        }
        if (bm.type === 'style') {
            if (needBaseMapStyle(bm) && getBaseMapStyle(bm.url)) addStyleGroup(map, bm, keys[k])
            return
        }
        let srcId = `basemap-src-${keys[k]}`; let layerId = `basemap-layer-${keys[k]}`
        if (map.getLayer(layerId)) map.removeLayer(layerId)
        if (map.getSource(srcId)) map.removeSource(srcId)
        if (bm.type === 'vector') {
            let u = bm.url; if (u.startsWith('//')) u = 'https:' + u
            map.addSource(srcId, assignSourceAttribution(assignSourceZoomRange({ type: 'vector', url: u }, bm, `baseMaps[${k}]`), bm)) //明給之 minzoom/maxzoom、attribution 優先於 TileJSON
            let layerType = getLayerType(bm)
            let sourceLayer = bm.layer || ''
            let op = getBaseMapOpacity(bm)
            let paint = {}
            if (layerType === 'fill-extrusion') {
                paint = {
                    'fill-extrusion-color': fxColorExpr(bm),
                    'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 15, 0, 15.05, ['coalesce', ['get', 'render_height'], ['get', 'height'], 0]],
                    'fill-extrusion-base': ['interpolate', ['linear'], ['zoom'], 15, 0, 15.05, ['coalesce', ['get', 'render_min_height'], ['get', 'min_height'], 0]],
                    'fill-extrusion-opacity': op,
                    'fill-extrusion-opacity-transition': { duration: 0, delay: 0 },
                }
            }
            else if (layerType === 'fill') {
                paint = { 'fill-color': '#aaaaaa', 'fill-opacity': op, 'fill-opacity-transition': { duration: 0, delay: 0 } }
            }
            else if (layerType === 'line') {
                //初始即套用 opacity(與 setOverlayOpacity/updateBaseMapPaint 之更新路徑一致, 不可漏掉初建)
                paint = { 'line-opacity': op, 'line-opacity-transition': { duration: 0, delay: 0 } }
            }
            map.addLayer({ 'id': layerId, 'type': layerType, 'source': srcId, 'source-layer': sourceLayer, paint, 'layout': { visibility: getVisibility(bm) } })
            return
        }
        let tiles = []
        if (bm.type === 'wms') {
            let u = bm.url
            if (!u.includes('?')) u += '?'
            else if (!u.endsWith('?') && !u.endsWith('&')) u += '&' //url 已帶 query 參數時須以 & 續接, 避免直接黏接壞掉
            u += `SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=${encodeWmsLayers(bm.layers || '')}&STYLES=&FORMAT=image/png&TRANSPARENT=true&SRS=EPSG:3857&WIDTH=256&HEIGHT=256&BBOX={bbox-epsg-3857}`
            tiles = [u]
        }
        else {
            let u = bm.url
            tiles = u.includes('{s}') ? ['a', 'b', 'c'].map((s) => u.split('{s}').join(s)) : [u] //一個網址內有多處者皆為同一子網域
            tiles = tiles.map((t) => t.startsWith('//') ? 'https:' + t : t)
        }
        let op = getBaseMapOpacity(bm)
        //maxzoom(選填): 服務之最大圖磚層級, 超出時以該級圖磚放大顯示; 未給時 256px 圖磚於地圖層級 z 請求 round(z+1) 級, 服務沒有即空白並報錯
        map.addSource(srcId, assignSourceAttribution(assignSourceZoomRange({ type: 'raster', tiles, tileSize: 256 }, bm, `baseMaps[${k}]`), bm))
        map.addLayer({ id: layerId, type: 'raster', source: srcId, paint: { 'raster-opacity': op, 'raster-opacity-transition': { duration: 0, delay: 0 } }, layout: { visibility: getVisibility(bm) } })
    }
    //任一條目拋錯(欄位無法轉為字串等)者只略過該條目, 其他底圖照常加入
    let tryAddBaseMapLayer = (bm, k) => {
        try {
            addBaseMapLayer(bm, k)
        }
        catch (e) {
            console.warn(`[basemapManager] baseMaps[${k}] 無法加入地圖, 略過:`, e)
        }
    }
    let isBase = (bm) => isestr(optReader(bm).read('colorShade'))
    // 第一輪：底圖（colorShade 非空），確保先渲染在下方
    each(baseMaps, (bm, k) => {
        if (isBase(bm)) tryAddBaseMapLayer(bm, k)
    })
    // 第二輪：疊加圖層（colorShade 空字串），後渲染在底圖上方
    each(baseMaps, (bm, k) => {
        if (!isBase(bm)) tryAddBaseMapLayer(bm, k)
    })
}


// 地形高度誇張倍率之單一解讀(整組重套與就地更新共用): 大於等於 0 之有效數字(或數字字串)取其值, 其餘視為未給 → 預設 1.5
function getTerrainExaggeration(tm) {
    return optReader(tm).num('exaggeration', 1.5, SPEC_NONNEG, 'a non-negative number')
}


// 地形與陰影之 DEM 來源 spec; encoding 限 terrarium、mapbox, 其餘值視為未給 → terrarium
const DEM_ENCODINGS = ['terrarium', 'mapbox']
function getDemSourceSpec(url, src, label) {
    let spec = {
        type: 'raster-dem',
        tiles: [url],
        tileSize: readDemTileSize(src),
        encoding: optReader(src).enum('encoding', 'terrarium', DEM_ENCODINGS),
    }
    assignSourceZoomRange(spec, src, label, false)
    return assignSourceAttribution(spec, src)
}


/**
 * 就地更新 3D 地形倍率(僅倍率變更時用): 以同一來源 map.setTerrain 一次, 不移除/重建 DEM 來源 → 不重抓 DEM、hillshade 不動。
 * 目前未啟用地形(無 terrain-src 來源或地形非指向它)或 setTerrain 拋錯時回 false, 由呼叫端改走 applyTerrain 整組重套。
 * @param {Object} map - MapLibre 地圖實例
 * @param {Object} terrainMap - 地形配置物件(取其 exaggeration)
 * @returns {Boolean} true 表已就地更新; false 表無法就地更新(呼叫端須整組重套)
 */
export function updateTerrainExaggeration(map, terrainMap) {
    if (!map || !isobj(terrainMap)) return false
    if (!map.getSource('terrain-src')) return false
    let cur = map.getTerrain ? map.getTerrain() : null
    if (!isobj(cur) || cur.source !== 'terrain-src') return false
    try {
        map.setTerrain({ source: 'terrain-src', exaggeration: getTerrainExaggeration(terrainMap) })
    }
    catch (e) {
        console.error('[basemapManager] updateTerrainExaggeration setTerrain error:', e)
        return false
    }
    return true
}


/**
 * 以現行設定重建 3D 地形, 來源與圖層不變; 未啟用地形者不動作
 *
 * 供繪圖環境恢復後使用: 引擎(maplibre-gl 6.23.1 及以前)恢復時, 把遺失前之地形貼圖放入新繪圖環境之回收區再取用, 線、面與底圖因而畫在錯誤之圖磚或成為空白。
 * 先移除地形即清空回收區, 其後重建者不受影響。
 * @param {Object} map - MapLibre 地圖實例
 */
export function rebuildTerrain(map) {
    let terrain = map.getTerrain()
    if (!terrain) return
    map.setTerrain(null)
    map.setTerrain({ ...terrain })
}


/**
 * 套用 3D 地形（清除舊地形後重新設定）
 * @param {Object} map - MapLibre 地圖實例
 * @param {Object} terrainMap - 地形配置物件
 * @param {Array} trackedLayerIds - 追蹤的 layer ID（用於 hillshade 插入位置）
 */
export function applyTerrain(map, terrainMap, trackedLayerIds) {
    if (!map) return
    try {
        map.setTerrain(null)
    }
    catch (e) {}
    if (map.getLayer('terrain-hillshade')) map.removeLayer('terrain-hillshade')
    if (map.getSource('terrain-hillshade-src')) map.removeSource('terrain-hillshade-src')
    if (map.getSource('terrain-src')) map.removeSource('terrain-src')

    let rd = optReader(terrainMap)
    let tsrc = rd.read('terrainSource')
    let tu = optReader(tsrc).read('url'); if (!isestr(tu)) return
    if (tu.startsWith('//')) tu = 'https:' + tu
    try {
        map.addSource('terrain-src', getDemSourceSpec(tu, tsrc, 'terrainSource'))
    }
    catch (e) {
        console.error('[basemapManager] applyTerrain addSource error:', e); return
    }
    try {
        map.setTerrain({ source: 'terrain-src', exaggeration: getTerrainExaggeration(terrainMap) })
    }
    catch (e) {
        console.error('[basemapManager] applyTerrain setTerrain error:', e)
    }

    let hsrc = rd.read('hillshadeSource')
    let hu = optReader(hsrc).read('url')
    if (isestr(hu)) {
        if (hu.startsWith('//')) hu = 'https:' + hu
        let hillshadeSourceId = 'terrain-src'
        if (hu !== tu) {
            map.addSource('terrain-hillshade-src', getDemSourceSpec(hu, hsrc, 'hillshadeSource'))
            hillshadeSourceId = 'terrain-hillshade-src'
        }
        //以「實際 style 疊序」找最底層的資料圖層作為插入點: tracked 為插入序, 與 displayOrderByType
        //重排後之實際疊序不同, 依 tracked 首項會把 hillshade 插到部分資料圖層之上
        let insertBefore = null
        let tset = {}
        each((trackedLayerIds || []), (lid) => {
            tset[lid] = true
        })
        let sty = map.getStyle ? (map.getStyle() || {}) : {}
        for (let l of (sty.layers || [])) {
            if (l && tset[l.id] && map.getLayer(l.id)) {
                insertBefore = l.id; break
            }
        }
        let hillshadeSpec = {
            id: 'terrain-hillshade',
            type: 'hillshade',
            source: hillshadeSourceId,
            paint: {
                'hillshade-shadow-color': '#473B24',
                'hillshade-exaggeration': rd.num('hillshadeExaggeration', 0.5, SPEC_RATIO, 'a number from 0 to 1'),
            },
        }
        if (insertBefore && map.getLayer(insertBefore)) map.addLayer(hillshadeSpec, insertBefore)
        else map.addLayer(hillshadeSpec)
    }
}


/**
 * 切換底圖（radio 單選）
 * @param {Object} map
 * @param {Array} baseMaps - panelBaseMaps.baseMaps（直接修改 visible 屬性）
 * @param {Number} idx - 選中的底圖索引
 */
export function switchBaseMap(map, baseMaps, idx) {
    let getLayerIds = createLayerIdsFinder(map, baseMaps)
    each(baseMaps, (bm, k) => {
        if (!isestr(bm.colorShade)) return
        bm.visible = (k === idx)
        applyBaseMapVisible(map, bm, getLayerIds(k))
    })
}


/**
 * 切換疊加圖層可見性（checkbox）
 * @param {Object} map
 * @param {Array} baseMaps
 * @param {Number} idx
 */
export function toggleOverlayVisible(map, baseMaps, idx) {
    let bm = get(baseMaps, idx, null); if (!bm) return
    bm.visible = !isBaseMapShown(bm)
    applyBaseMapVisible(map, bm, createLayerIdsFinder(map, baseMaps)(idx))
}


/**
 * 調整疊加圖層透明度(提交): 值有效時寫入 baseMaps[idx].opacity(數字)並套用至地圖圖層(圖層尚未加入者僅寫值)
 * @param {Object} map
 * @param {Array} baseMaps
 * @param {Number} idx
 * @param {Number|String} val - 透明度, 須為 0~1 之有效數字(數字或數字字串), 判準同 previewOverlayOpacity
 * @returns {Boolean} 是否已寫入: false 為查無條目、style 型、val 非有效數字或超出 0~1(皆不改 baseMaps)
 */
export function setOverlayOpacity(map, baseMaps, idx, val) {
    let bm = get(baseMaps, idx, null); if (!bm) return false
    if (bm.type === 'style') return false //style 型別為整組 style 圖層, 各層自帶 opacity(常為 zoom 表達式, 且含 raster/fill-extrusion 等多種 paint), 不支援整組透明度調整
    let v = readOverlayOpacity(val); if (v === null) return false
    bm.opacity = v
    let id = `basemap-layer-${baseMapKeys(baseMaps)[idx]}`
    if (!map || !map.getLayer(id)) return true
    if (bm.type === 'vector') {
        let lt = getLayerType(bm)
        if (lt === 'fill-extrusion') map.setPaintProperty(id, 'fill-extrusion-opacity', bm.opacity)
        else if (lt === 'line') map.setPaintProperty(id, 'line-opacity', bm.opacity)
        else map.setPaintProperty(id, 'fill-opacity', bm.opacity)
    }
    else {
        map.setPaintProperty(id, 'raster-opacity', bm.opacity)
    }
    return true
}


/**
 * 連續調整疊加圖層透明度(如拖曳滑桿)期間之輕量預覽(R18): 以名稱定位, 只對地圖上該圖層設一次 paint 屬性,
 * 不改 baseMaps(元件內部值與 opt 皆不變)、不取 style、不改版面, 可逐幀呼叫; 調整結束後由呼叫端以 setOverlayOpacity 提交。
 * 預覽值不寫入 baseMaps, 故底圖被增量更新或重套(updateBaseMapPaint/applyBaseMaps)時, 圖層回到已提交值。
 * 回傳 true 表已套用; 以下皆回傳 false 且不改繪製、不拋錯:
 * map 缺、baseMaps 非陣列、name 非非空字串、查無名稱、名稱對到多個條目(收嚴, 不擇一; 含疊加層與底圖同名)、
 * 對到底圖(colorShade 非空字串)、type 為 'style'(各層自帶 opacity)、圖層尚未加入(如 url 無效而被略過)、val 非有效數字或超出 0~1、地圖方法拋錯。
 * @param {Object} map - MapLibre 地圖實例
 * @param {Array} baseMaps - panelBaseMaps.baseMaps
 * @param {String} name - 疊加層名稱(baseMaps[i].name), 嚴格比對
 * @param {Number|String} val - 透明度, 須為 0~1 之有效數字(數字或數字字串)
 * @returns {Boolean} 是否已套用
 */
export function previewOverlayOpacity(map, baseMaps, name, val) {
    if (!map || !isarr(baseMaps) || !isestr(name)) return false
    let v = readOverlayOpacity(val); if (v === null) return false //0~1 之有效數字(與 setOverlayOpacity 同一判準); 必須參數超出範圍不夾限(與 opt 鍵之夾限不同); 檢測之值即使用之值
    try {
        let idx = -1
        let n = 0
        each(baseMaps, (e, k) => {
            if (isobj(e) && e.name === name) {
                n++; idx = k
            }
        })
        if (n !== 1) return false //查無名稱, 或對到多個條目(不擇一)
        let bm = baseMaps[idx]
        if (isestr(bm.colorShade) || bm.type === 'style') return false //僅疊加層; style 型別不支援整組透明度
        let id = `basemap-layer-${baseMapKeys(baseMaps)[idx]}`
        if (!map.getLayer(id)) return false //圖層尚未加入
        let prop = 'raster-opacity'
        if (bm.type === 'vector') {
            let lt = getLayerType(bm)
            prop = lt === 'fill-extrusion' ? 'fill-extrusion-opacity' : (lt === 'line' ? 'line-opacity' : 'fill-opacity')
        }
        map.setPaintProperty(id, prop, v)
        return true
    }
    catch (e) {
        return false //地圖尚未載入完成(style 未就緒)或陣列含無效元素等: 不外拋
    }
}


/**
 * 就地更新底圖 entry 的 paint(顏色/透明度), 不重建 layer/source —
 * 避免重抓圖磚與其他未變更圖層閃爍。供「僅 paint 變更」的快路徑使用。
 * @param {Object} map
 * @param {Array} baseMaps - 底圖配置陣列
 * @param {Number} [idx] - 索引, 未給者為全部條目(鍵只算一次, 不以逐一呼叫代之)
 */
export function updateBaseMapPaint(map, baseMaps, idx) {
    if (!map) return
    let getLayerIds = createLayerIdsFinder(map, baseMaps)
    let idxs = idx === undefined ? Object.keys(baseMaps) : [idx]
    each(idxs, (k) => setBaseMapPaint(map, get(baseMaps, k, null), getLayerIds, k))
}


// 更新一個條目之 paint; 圖層尚未加入者不動作
function setBaseMapPaint(map, bm, getLayerIds, idx) {
    if (!bm) return
    if (bm.type === 'style') return //style 型別不支援 paint 更新(理由見 setOverlayOpacity)
    let layerId = getLayerIds(idx)[0]
    if (!layerId) return
    if (bm.type === 'vector') {
        let lt = getLayerType(bm)
        let op = getBaseMapOpacity(bm)
        if (lt === 'fill-extrusion') {
            map.setPaintProperty(layerId, 'fill-extrusion-color', fxColorExpr(bm))
            map.setPaintProperty(layerId, 'fill-extrusion-opacity', op)
        }
        else if (lt === 'line') {
            map.setPaintProperty(layerId, 'line-opacity', op)
        }
        else {
            map.setPaintProperty(layerId, 'fill-opacity', op)
        }
    }
    else {
        let op = getBaseMapOpacity(bm)
        map.setPaintProperty(layerId, 'raster-opacity', op)
    }
}


/**
 * 判斷新舊 baseMaps 是否「僅 paint 欄位(colorFillExtrusion/opacity)變更」。
 * true → 可只就地 setPaintProperty(updateBaseMapPaint), 無需重建底圖;
 * false → 非僅 paint 變更, 由呼叫端再以 isBaseMapsStructuralDiff 判斷走增量或完整重套。
 * @param {Array} prev - 上次套用的 baseMaps
 * @param {Array} next - 本次 baseMaps
 * @returns {Boolean}
 */
export function isBaseMapsPaintOnlyDiff(prev, next) {
    if (!isarr(prev) || !isarr(next) || prev.length !== next.length) return false
    let stripPaint = (e) => omit(e, ['colorFillExtrusion', 'opacity'])
    let anyChanged = false
    for (let i = 0; i < next.length; i++) {
        if (!isEqual(stripPaint(prev[i]), stripPaint(next[i]))) return false //有非 paint 變更
        if (!isEqual(prev[i], next[i])) anyChanged = true
    }
    return anyChanged
}


// 不需重建即可就地處理的欄位: paint(colorFillExtrusion/opacity)、顯隱(visible)與只供面板及底部資訊列顯示者(名稱 name、標誌 logo、來源標示之列法; 圖層 id 由 baseMapKey 衍生且不含此類欄位)
const BASEMAP_PAINT_STATE = ['colorFillExtrusion', 'opacity', 'visible', 'name', 'logo', 'attributionInline', 'attributionCollapsible']


/**
 * 判斷新舊 baseMaps 是否有「結構性變更」(新增/刪除/url/type/layer/layerType/colorShade 等)。
 * false → 僅順序/可見性/paint/名稱差異, 可走增量(updateBaseMapsIncremental), 不重建、不重抓圖磚;
 * true → 有結構性變更, 需完整重套 applyBaseMaps。
 * @param {Array} prev - 上次套用的 baseMaps
 * @param {Array} next - 本次 baseMaps
 * @returns {Boolean}
 */
export function isBaseMapsStructuralDiff(prev, next) {
    if (!isarr(prev) || !isarr(next) || prev.length !== next.length) return true
    let kp = baseMapKeys(prev); let kn = baseMapKeys(next)
    if (!isEqual(kp.slice().sort(), kn.slice().sort())) return true //key 集合不同 = 新增/刪除/url/type 變更 → 需重建
    let mp = new Map()
    each(prev, (e, i) => mp.set(kp[i], e))
    for (let i = 0; i < next.length; i++) {
        if (kn[i] === null) continue //無法加入地圖者無圖層可重建
        let p = mp.get(kn[i]); if (!p) return true
        if (!isEqual(omit(p, BASEMAP_PAINT_STATE), omit(next[i], BASEMAP_PAINT_STATE))) return true //同 key 但其餘結構欄位有變 → 需重建
    }
    return false //只剩順序/可見性/paint 差異 → 可走增量
}


/**
 * 「僅順序/可見性/paint/名稱變更」時的增量套用: 就地更新 paint 與 visibility,
 * 並用 moveLayer 將疊加層依新陣列序重排至「資料圖層之下、底圖之上」; 次序已相符者不搬移, 使用端自行加於疊加層之上的圖層不受影響。
 * 完全不 remove/add source(不重抓圖磚), 不擾動資料圖層 z-order(無閃爍)。
 * @param {Object} map
 * @param {Array} baseMaps - 本次 baseMaps(新順序)
 */
export function updateBaseMapsIncremental(map, baseMaps) {
    if (!map || !isarr(baseMaps)) return
    // 1) paint 與 visibility 全部就地更新(圖層尚未加入者兩者皆不動作)
    let getLayerIds = createLayerIdsFinder(map, baseMaps) //全程不增減圖層, 只取一次
    each(baseMaps, (bm, k) => {
        setBaseMapPaint(map, bm, getLayerIds, k)
        applyBaseMapVisible(map, bm, getLayerIds(k))
    })
    // 2) 疊加層(colorShade 空字串)依陣列序 moveLayer 至「hillshade(若有)之下, 否則首個資料圖層之下」;
    //    維持「底圖 < 疊加層 < hillshade < 資料」疊序與完整重建路徑一致, 底圖恆在最底, 不動
    let dataPrefixes = ['image-', 'contour-', 'polygon-', 'geojson-', 'polyline-', 'point-']
    let beforeId
    let style = map.getStyle()
    if (style && isarr(style.layers)) {
        let hit = style.layers.find((l) => l && isestr(l.id) && (l.id === 'terrain-hillshade' || dataPrefixes.some((p) => l.id.indexOf(p) === 0)))
        if (hit) beforeId = hit.id
    }
    let ids = [] //疊加層由下而上之應有次序; style 型別為整組, 維持組內相對順序
    let idsBase = []
    each(baseMaps, (bm, k) => {
        (isestr(bm.colorShade) ? idsBase : ids).push(...getLayerIds(k)) //僅疊加層需重排, 底圖不動
    })
    let order = get(style, 'layers', []).map((l) => get(l, 'id'))
    let ats = [...idsBase.map((id) => order.indexOf(id)).sort((a, b) => a - b).slice(-1), ...ids.map((id) => order.indexOf(id)), ...(beforeId ? [order.indexOf(beforeId)] : [])]
    if (ats.every((v, i) => v > (i === 0 ? -1 : ats[i - 1]))) return //底圖、各疊加層、資料圖層之次序已相符
    each(ids, (id) => {
        map.moveLayer(id, beforeId)
    })
}
