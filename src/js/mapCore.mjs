/**
 * mapCore.mjs
 * 地圖實例建立、投影管理
 */
import * as maplibregl from 'maplibre-gl' //maplibre-gl 6.x 起為 ESM-only 且移除 default export, 須以 namespace 方式匯入
import { computeBasicOpt, computeViewOpt } from './configProcessor.mjs'
import { ensureWorkerUrl } from './maplibreWorker.mjs'


/**
 * 建立 MapLibre 地圖實例
 * @param {HTMLElement} container - 地圖容器 DOM 元素
 * @param {Object} opt - Vue component 的 opt prop
 * @returns {maplibregl.Map}
 */
export function createMap(container, opt) {

    //須早於首次建立地圖(worker 於地圖初始化時即被取用)
    ensureWorkerUrl()

    //center/zoom/縮放範圍之正規化只在 computeBasicOpt(R11、R13); 範圍由地圖把關, zoom 超出範圍者由 maplibre 建構時之 jumpTo 夾入
    let basic = computeBasicOpt(opt)
    if (basic.ignoredMin) console.warn(`[mapCore] opt.minZoom 大於 opt.maxZoom(有效 maxZoom=${basic.maxZoom}), 忽略 minZoom`)

    let view = computeViewOpt(opt)

    return new maplibregl.Map({
        container,
        style: {
            version: 8,
            sources: {},
            layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#f0f0f0' } }],
        },
        center: [basic.center[1], basic.center[0]],
        zoom: basic.zoom,
        minZoom: basic.minZoom,
        maxZoom: basic.maxZoom,
        attributionControl: { compact: false }, //來源標示須常駐顯示(圖磚服務之條款), 不收合成按鈕; 版面見 WMaplibreglVue.vue 之 watchAttribution 與樣式
        maxPitch: view.maxPitch,
        canvasContextAttributes: { antialias: view.antialias }, //maplibre-gl 6 起移至此處, 寫在外層者無作用
    })
}


/**
 * 切換 globe/mercator 投影
 * @param {Object} map - MapLibre 地圖實例
 * @param {String} projection - '' | 'globe' | 'mercator'（'' = auto 模式）
 */
export function applyProjection(map, projection) {
    if (!map) return
    let target
    if (projection === '') {
        target = map.getZoom() <= 8 ? 'globe' : 'mercator'
    }
    else {
        target = projection
    }
    try {
        map.setProjection({ type: target })
    }
    catch (e) {
        console.warn('[mapCore] setProjection error:', e)
    }
}


/**
 * 執行期變更圖台縮放範圍: maplibre 之 setMinZoom 拋錯當新 min 大於現行 max、setMaxZoom 拋錯當新 max 小於現行 min,
 * 故先設不會與現行另一端衝突者; 範圍外之現行層級由 maplibre 自行拉入範圍(同步觸發 zoomend/moveend)
 * @param {Object} map - MapLibre 地圖實例
 * @param {{ minZoom: Number, maxZoom: Number }} next - computeZoomRange 之結果
 */
export function applyZoomRange(map, next) {
    if (!map) return
    try {
        if (next.maxZoom >= map.getMinZoom()) {
            map.setMaxZoom(next.maxZoom); map.setMinZoom(next.minZoom)
        }
        else {
            map.setMinZoom(next.minZoom); map.setMaxZoom(next.maxZoom)
        }
    }
    catch (e) {
        console.warn('[mapCore] applyZoomRange error:', e)
    }
}
