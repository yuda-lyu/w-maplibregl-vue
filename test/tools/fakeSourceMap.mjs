// 假地圖: 來源、圖層、地形與事件, 只含來源標示清單(src/js/attributionItems.mjs)與底圖套用(src/js/basemapManager.mjs)所用之公開方法; 圖層依加入順序由下而上
export function createSourceMap() {
    let sources = {}
    let layers = []
    let terrain = null
    let hs = {}
    let find = (id) => layers.find((l) => l.id === id)
    let map = {
        sources,
        layers,
        handlers: hs,
        nList: 0, //列出圖層之次數
        wheeling: false, //是否滾輪縮放中
        on: (t, f) => {
            (hs[t] = hs[t] || []).push(f)
        },
        off: (t, f) => {
            hs[t] = (hs[t] || []).filter((x) => x !== f)
        },
        fire: (t, e) => [...(hs[t] || [])].forEach((f) => f({ type: t, ...e })),
        getStyle: () => ({ sources, layers }),
        getSource: (id) => sources[id],
        addSource: (id, spec) => {
            sources[id] = { ...spec }
        },
        removeSource: (id) => {
            delete sources[id]
        },
        getLayer: (id) => find(id),
        addLayer: (spec) => {
            layers.push(spec)
        },
        removeLayer: (id) => {
            layers.splice(layers.findIndex((l) => l.id === id), 1)
        },
        getLayersOrder: () => {
            map.nList += 1
            return layers.map((l) => l.id)
        },
        getLayoutProperty: (id, k) => (find(id).layout || {})[k],
        setLayoutProperty: (id, k, v) => {
            let l = find(id)
            l.layout = { ...l.layout, [k]: v }
        },
        getTerrain: () => terrain,
        setTerrain: (v) => {
            terrain = v
        },
        getGlyphs: () => null,
        getSprite: () => [],
        scrollZoom: { isZooming: () => map.wheeling },
    }
    return map
}

/** raster 底圖條目; colorShade 為 '' 者為疊加層 */
export function raster(name, attribution, ext) {
    return { name, url: `https://${name}.example/{z}/{x}/{y}.png`, colorShade: 'light', visible: true, attribution, ...ext }
}
