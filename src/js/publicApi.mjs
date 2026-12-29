/**
 * publicApi.mjs
 * 對外公開的地圖操作方法（panTo、getMapObject 等）
 * 注意：popupPoint / popupFeatureById 因需要 Vue $refs 與 $nextTick，
 *       仍保留於 Vue 元件中，此處僅提取純邏輯計算。
 */
import get from 'lodash-es/get.js'
import each from 'lodash-es/each.js'
import isarr from 'wsemi/src/isarr.mjs'
import isearr from 'wsemi/src/isearr.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import isfun from 'wsemi/src/isfun.mjs'
import getCentroidMultiPolygon from 'w-gis/src/getCentroidMultiPolygon.mjs'
import { copyOpt } from './copyOpt.mjs'
import { optReader, readSetIndex, readLatLng, readLatLngs, clampLat } from './numOpts.mjs'


//平移之目標座標為必要值(R25): 有效者回兩個數字之新陣列, 無效者拋固定詞彙之錯誤(不含傳入值)
function needLatLng(v) {
    let ll = readLatLng(copyOpt(v)) //使用端給之陣列, 讀取元素拋錯者視為無效
    if (ll === null) throw new Error('invalid latLng: must be an array of a latitude between -90 and 90 and a longitude')
    return ll
}


/**
 * 取得 map 物件（包裝 panTo 使其相容 Leaflet 的 [lat,lng] 格式, 座標無效者拋錯; 非陣列者如 LngLat 物件原樣交給地圖）。
 * 以 Proxy 包裝而非改寫原 map 實例——就地替換 panTo 會污染共享實例,
 * 使元件內部以原生 [lng,lat] 呼叫的平移被再翻轉一次(座標顛倒)
 * @param {Object} map
 * @returns {Object|null}
 */
export function getMapObject(map) {
    if (!map) return null
    if (!map._wlfProxy) {
        let panToLatLng = (latLng, opts) => {
            if (isarr(latLng)) {
                let [lat, lng] = needLatLng(latLng)
                latLng = [lng, lat]
            }
            map.panTo(latLng, opts)
        }
        map._wlfProxy = new Proxy(map, {
            get(target, prop) {
                if (prop === 'panTo') return panToLatLng
                let v = Reflect.get(target, prop, target) //this 一律綁原 map, 避免 proxy receiver 干擾內部實作
                return typeof v === 'function' ? v.bind(target) : v
            },
        })
    }
    return map._wlfProxy
}


/**
 * 計算 panTo 偏移後的新中心座標; latLng 或 funLatLng 之回傳值無效者拋錯(panTo 無回傳值, 呼叫端無從得知未移動)
 * @param {Object} map - MapLibre 地圖實例, 尚未建立者不檢查座標
 * @param {Array} latLng - [lat, lng]
 * @param {Object} opt - { ratioHorizontal, ratioVertical, funLatLng }
 * @returns {Array|null} 新的 [lat, lng]，或 null 表示地圖尚未建立
 */
export function calcPanToCenter(map, latLng, opt) {
    if (!map) return null
    latLng = needLatLng(latLng)
    let rd = optReader(opt)
    let ratioHorizontal = rd.num('ratioHorizontal', undefined, undefined, 'a number') //非有限數等視為未給(不偏移)
    let ratioVertical = rd.num('ratioVertical', undefined, undefined, 'a number')
    let funLatLng = rd('funLatLng', null, isfun, 'a function')

    let bds = map.getBounds()
    let ne = bds.getNorthEast(); let sw = bds.getSouthWest()
    let lngRange = ne.lng - sw.lng; let latRange = ne.lat - sw.lat
    let latLngNew = [...latLng]
    let lngMin = latLngNew[1] - lngRange / 2; let lngMax = latLngNew[1] + lngRange / 2
    let latMin = latLngNew[0] - latRange / 2; let latMax = latLngNew[0] + latRange / 2

    if (ratioVertical !== undefined) {
        let latMinNew = latMin + latRange * ratioVertical; latLngNew[0] = clampLat((latMinNew + latMax) / 2) //低層級時偏移可越過極點
    }
    if (ratioHorizontal !== undefined) {
        let lngMaxNew = lngMax - lngRange * ratioHorizontal; latLngNew[1] = (lngMin + lngMaxNew) / 2
    }

    if (funLatLng !== null) {
        latLngNew = needLatLng(funLatLng(latLng, { bds, lngRange, latRange, lngMin, lngMax, latMin, latMax, ratioHorizontal, ratioVertical, latLngNew }))
    }
    return latLngNew
}


/**
 * 計算折線的中間點座標(多折線者取第一條)
 * @param {Array} latLngs 2 至 4 層
 * @returns {Array|null} [lat, lng], 沒有座標或任一頂點無效者為 null
 */
export function calcPolylineCenter(latLngs) {
    let lls = readLatLngs(latLngs, 'polyline')
    if (!isearr(lls)) return null
    let line = isarr(lls[0][0]) ? lls[0] : lls
    return line[Math.floor(line.length / 2)]
}


/**
 * 計算多邊形第一環重心座標
 * @param {Array} latLngs 2 至 4 層
 * @returns {Array|null} [lat, lng], 沒有座標或任一環無效者為 null
 */
export function calcPolygonCenter(latLngs) {
    let lls = readLatLngs(latLngs, 'polygon')
    if (!isearr(lls)) return null
    let pt = getCentroidMultiPolygon(lls) //正確處理 ringString/polygon/MultiPolygon(含 depth-4), 回傳同序 [lat,lng]
    if (!isearr(pt)) return null
    return pt
}


/**
 * 從 pointSets 中依 id 查找 point 資料
 * @param {Array} pointSets
 * @param {String} targetId - 未給或空字串者視為查無(清單內之點亦可能帶空字串之 id)
 * @returns {{ foundPt, foundPs, foundPsIndex }}
 */
export function findPointById(pointSets, targetId) {
    let foundPt = null; let foundPs = null; let foundPsIndex = -1
    if (targetId === '' || targetId === undefined || targetId === null) return { foundPt, foundPs, foundPsIndex }
    each(pointSets, (ps, kps) => {
        each(ps.points, (pt) => {
            if (pt.id === targetId) {
                foundPt = pt; foundPs = ps; foundPsIndex = kps; return false
            }
        })
        if (foundPt) return false
    })
    return { foundPt, foundPs, foundPsIndex }
}


/**
 * 解析 feature id 並取得對應資料（折線/多邊形）
 * @param {String} id - 例如 'polylineSet-0' 或 'polygonSet-0'
 * @param {Array} polylineSets
 * @param {Array} polygonSets
 * @returns {{ center, featureData, ownerPath, type } | null}
 */
export function resolveFeatureById(id, polylineSets, polygonSets) {
    if (!isestr(id)) return null
    if (id.startsWith('polylineSet-')) {
        let idx = readSetIndex(id.slice('polylineSet-'.length)); if (idx === null) return null
        let pls = get(polylineSets, idx, null); if (!pls) return null
        let center = calcPolylineCenter(get(pls, 'latLngs', []))
        if (!center) return null
        return { center, featureData: pls, ownerPath: `polylineSets.${idx}`, type: 'polyline' }
    }
    if (id.startsWith('polygonSet-')) {
        let idx = readSetIndex(id.slice('polygonSet-'.length)); if (idx === null) return null
        let pg = get(polygonSets, idx, null); if (!pg) return null
        let center = calcPolygonCenter(get(pg, 'latLngs', []))
        if (!center) return null
        return { center, featureData: pg, ownerPath: `polygonSets.${idx}`, type: 'polygon' }
    }
    return null
}
