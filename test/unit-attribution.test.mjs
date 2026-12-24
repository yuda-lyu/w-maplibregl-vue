// unit: 來源標示之寫入與版面讓位(src/js/basemapManager.mjs、src/components/WMaplibreglVue.vue; 規則帳本 R22)
//
// 規格句(src/components/WMaplibreglVue.vue 之 @vue-prop, 以下代稱):
//   J-attr  baseMaps[i].attribution: 「type為raster、wms、vector時」「不給或非有效字串時raster與wms不列、vector沿用其TileJSON自帶者, type為'style'時不適用」
//           → 只有非空字串寫入 source, 其餘不寫鍵(source 規格與未給時逐鍵相同; vector 明給者優先於 TileJSON, 寫入空值會蓋掉自帶者)
//   J-tattr terrainMap.terrainSource.attribution: 「給法同baseMaps[i].attribution」; hillshadeSource: 「欄位同terrainSource」「url與terrainSource.url相同時共用地形來源(…attribution以terrainSource為準)」
//   J-diff  R8: 就地更新只限透明度與填色、可見性、順序, 其餘欄位變更 → 完整重建
//   J-pos   R22: 底部兩角之面板依來源標示行之實際高度上移, 該行不出現時不位移; 元件銷毀時停止追蹤
//   J-ctrl  R22: 建圖時給 maplibre 之 attributionControl 為 { compact: false }(來源標示常駐, 窄圖台亦不收合成按鈕)
//
// 真地圖上之顯示、切換與版面由 test/e2e-attribution.test.mjs 驗證。
import assert from 'assert'
import { createBaseMapStyleLoader, getBaseMapStyle } from '../src/js/baseMapStyles.mjs'
import { applyBaseMaps, applyTerrain, isBaseMapsStructuralDiff, isBaseMapsPaintOnlyDiff } from '../src/js/basemapManager.mjs'
import defBaseMaps from '../src/js/defBaseMaps.mjs'
import defTerrainMap from '../src/js/defTerrainMap.mjs'
import { loadWithStubs, removeTmp } from './tools/loadWithStubs.mjs'

//genMap, 記錄 addSource 之假 map
function genMap() {
    let sources = {}
    return {
        sources,
        getStyle: () => ({ sources, layers: [] }),
        getSource: (id) => sources[id],
        getLayer: () => undefined,
        addSource: (id, spec) => {
            sources[id] = spec
        },
        addLayer: () => {},
        removeSource: (id) => {
            delete sources[id]
        },
        removeLayer: () => {},
        getGlyphs: () => null,
        getSprite: () => [],
        setTerrain: () => {},
    }
}

let sourcesOfBaseMap = (bm) => {
    let map = genMap()
    applyBaseMaps(map, [bm])
    return Object.values(map.sources)
}
let sourcesOfTerrain = (tm) => {
    let map = genMap()
    applyTerrain(map, tm, [])
    return map.sources
}

//各來源類型: 給定附加欄位, 回傳其 source 規格
const KINDS = {
    raster: (ext) => sourcesOfBaseMap({ name: 'a', url: 'https://x/{z}/{x}/{y}.png', colorShade: 'light', visible: true, ...ext })[0],
    wms: (ext) => sourcesOfBaseMap({ name: 'a', type: 'wms', url: 'https://x/wms', layers: '0', colorShade: '', visible: true, ...ext })[0],
    vector: (ext) => sourcesOfBaseMap({ name: 'a', type: 'vector', url: 'https://x/tj.json', layer: 'b', colorShade: '', visible: true, ...ext })[0],
    terrain: (ext) => sourcesOfTerrain({ terrainSource: { url: 'https://t/{z}/{x}/{y}.png', ...ext } })['terrain-src'],
    hillshade: (ext) => sourcesOfTerrain({ terrainSource: { url: 'https://t/{z}/{x}/{y}.png' }, hillshadeSource: { url: 'https://h/{z}/{x}/{y}.png', ...ext } })['terrain-hillshade-src'],
}
//各來源類型於未給 attribution 時之 source 鍵集合
const KEYS = {
    raster: ['tileSize', 'tiles', 'type'],
    wms: ['tileSize', 'tiles', 'type'],
    vector: ['type', 'url'],
    terrain: ['encoding', 'tileSize', 'tiles', 'type'],
    hillshade: ['encoding', 'tileSize', 'tiles', 'type'],
}

describe('unit-attribution', function() {

    after(function() {
        removeTmp('unit-attribution')
    })

    for (let kind of Object.keys(KINDS)) {
        it(`AT1 ${kind}: 非空字串原樣寫入 source; 未給、空字串、非字串不寫鍵且其餘鍵不變`, function() {
            let spec = KINDS[kind]
            let base = spec({})
            assert.deepStrictEqual(Object.keys(base).sort(), KEYS[kind]) //J-attr/J-tattr: 未給時不寫鍵
            let html = '&copy; <a href="https://a.example/">A & B</a>'
            assert.deepStrictEqual(spec({ attribution: html }), { ...base, attribution: html }) //J-attr/J-tattr
            for (let v of [undefined, null, '', 0, 5, NaN, true, false, [], ['x'], {}, { html: 'x' }]) {
                assert.deepStrictEqual(spec({ attribution: v }), base, `attribution=${JSON.stringify(v)}`) //J-attr: 非有效字串視為未給
            }
        })
    }

    it('AT2 style 型不適用: 其來源照 style JSON 原樣加入, 不寫入 baseMaps[i].attribution', async function() {
        let url = 'https://x/at2-style.json'
        let st = { version: 8, sources: { s1: { type: 'vector', url: 'https://x/tj.json' } }, layers: [{ id: 'l1', type: 'line', source: 's1' }] }
        let fetch0 = globalThis.fetch
        globalThis.fetch = async () => ({ ok: true, json: async () => st })
        try {
            await new Promise((resolve) => createBaseMapStyleLoader(() => getBaseMapStyle(url) && resolve()).sync([{ name: 'st', type: 'style', url, visible: true }]))
        }
        finally {
            globalThis.fetch = fetch0
        }
        assert.deepStrictEqual(sourcesOfBaseMap({ name: 'st', type: 'style', url, colorShade: 'light', visible: true, attribution: 'x' }), [{ type: 'vector', url: 'https://x/tj.json' }]) //J-attr
    })

    it('AT3 陰影與地形同網址時共用地形來源, 以 terrainSource 之 attribution 為準', function() {
        let url = 'https://t/{z}/{x}/{y}.png'
        let s = sourcesOfTerrain({ terrainSource: { url, attribution: 'T' }, hillshadeSource: { url, attribution: 'H' } })
        assert.deepStrictEqual(Object.keys(s), ['terrain-src'])
        assert.strictEqual(s['terrain-src'].attribution, 'T') //J-tattr
    })

    it('AT4 內建清單與內建地形之來源標示寫入 source; 內建地形之其餘欄位不變', function() {
        for (let name of ['OpenStreetMap', 'OpenTopoMap']) {
            let bm = defBaseMaps.find((v) => v.name === name)
            assert.ok(typeof bm.attribution === 'string' && bm.attribution !== '', `${name} 須有來源標示`)
            assert.strictEqual(sourcesOfBaseMap(bm)[0].attribution, bm.attribution, name)
        }
        let { attribution, ...rest } = sourcesOfTerrain(defTerrainMap)['terrain-src']
        assert.ok(String(attribution).includes('href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md"'), '內建地形須連至其來源說明')
        assert.deepStrictEqual(rest, { type: 'raster-dem', tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'], tileSize: 256, encoding: 'terrarium', maxzoom: 13 })
    })

    it('AT5 執行期變更 attribution 走完整重建, 不判為僅 paint', function() {
        let prev = [{ name: 'a', url: 'https://x/{z}/{x}/{y}.png', colorShade: 'light', visible: true, attribution: 'A' }]
        let next = [{ ...prev[0], attribution: 'B' }]
        assert.strictEqual(isBaseMapsStructuralDiff(prev, next), true) //J-diff
        assert.strictEqual(isBaseMapsPaintOnlyDiff(prev, next), false) //J-diff
    })

    it('AT8 建圖時給 maplibre 之 attributionControl 為 { compact: false }', async function() {
        let { createMap } = await loadWithStubs('src/js/mapCore.mjs', {
            'maplibre-gl': 'export let seen = []\nexport class Map { constructor(o) { seen.push(o); this.opt = o } }\n',
            './maplibreWorker.mjs': 'export let ensureWorkerUrl = () => {}\n',
        }, 'unit-attribution')
        for (let opt of [{}, { center: [24, 121], zoom: 9, minZoom: 3, maxZoom: 12 }]) {
            let o = createMap('container', opt).opt
            assert.strictEqual(o.container, 'container', '前提: 選項確傳給 maplibre 之 Map')
            assert.deepStrictEqual(o.attributionControl, { compact: false }) //J-ctrl
        }
    })

    describe('元件之版面讓位', function() {
        let C = null
        let ob = null //最近建立之假 ResizeObserver
        let RO0 = globalThis.ResizeObserver
        before(async function() {
            C = (await loadWithStubs('src/components/WMaplibreglVue.vue', {
                './CmpPopupResizable.vue': 'export default {}',
                'maplibre-gl/dist/maplibre-gl.css': null,
            }, 'unit-attribution')).default
            globalThis.ResizeObserver = class {
                constructor(cb) {
                    this.cb = cb
                    this.els = []
                    this.off = 0
                    ob = this
                }

                observe(el) {
                    this.els.push(el)
                }

                disconnect() {
                    this.off++
                }
            }
        })
        after(function() {
            if (RO0) globalThis.ResizeObserver = RO0
            else delete globalThis.ResizeObserver
        })
        //假 vm: 地圖容器內只有右下角控制項容器
        let genVm = () => {
            let el = { offsetHeight: 0 }
            let vm = {
                attribHeight: 0,
                map: { getContainer: () => ({ querySelector: (sel) => sel === '.maplibregl-ctrl-bottom-right' ? el : null }), remove: () => {} },
                onWindowResize: () => {},
                wats: [],
            }
            return { vm, el }
        }
        let style = (vm) => ['topleft', 'topright', 'bottomleft', 'bottomright'].map((c) => C.methods.getCornerStyle.call(vm, c))

        it('AT6 底部兩角依該行實際高度上移, 高度歸 0 時回到原位; 上方兩角不變', function() {
            let { vm, el } = genVm()
            C.methods.watchAttribution.call(vm)
            assert.deepStrictEqual(ob.els, [el])
            for (let h of [20, 60, 0, 40]) {
                el.offsetHeight = h
                ob.cb()
                assert.deepStrictEqual(style(vm), [{}, {}, { marginBottom: `${h}px` }, { marginBottom: `${h}px` }], `高度 ${h}`) //J-pos
            }
        })

        it('AT7 元件銷毀時停止追蹤; 建圖前即銷毀者不拋錯', function() {
            let w0 = globalThis.window
            globalThis.window = { removeEventListener: () => {} }
            try {
                let { vm } = genVm()
                C.methods.watchAttribution.call(vm)
                C.beforeDestroy.call(vm)
                assert.strictEqual(ob.off, 1) //J-pos
                assert.strictEqual(vm.attribObserver, null)
                assert.doesNotThrow(() => C.beforeDestroy.call({ wats: [] }))
            }
            finally {
                if (w0 === undefined) delete globalThis.window
                else globalThis.window = w0
            }
        })
    })

})
