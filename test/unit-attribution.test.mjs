// unit: 來源標示之寫入與版面讓位(src/js/basemapManager.mjs、src/components/WMaplibreglVue.vue; 規則帳本 R22)
//
// 規格句(src/components/WMaplibreglVue.vue 之 @vue-prop, 以下代稱):
//   J-attr  baseMaps[i].attribution: 「type為raster、wms、vector時」「不給或非有效字串時raster與wms不列、vector沿用其TileJSON自帶者, type為'style'時不適用」
//           → 只有非空字串寫入 source, 其餘不寫鍵(source 規格與未給時逐鍵相同; vector 明給者優先於 TileJSON, 寫入空值會蓋掉自帶者)
//   J-tattr terrainMap.terrainSource.attribution: 「給法同baseMaps[i].attribution」; hillshadeSource: 「欄位同terrainSource」「url與terrainSource.url相同時共用地形來源(…attribution以terrainSource為準)」
//   J-diff  R8: 就地更新只限透明度與填色、可見性、順序, 其餘欄位變更 → 完整重建
//   J-pos   R22: 底部兩角之面板依來源標示行之實際高度上移, 該行不出現時不位移; 元件銷毀時停止追蹤
//   J-evt   @vue-event attrib-height: 該行之實際高度改變時送出, 值為高度(px), 該行不出現時為 0; 初始視為 0 不送
//           R22: 於尺寸觀察之回呼結束後才送出, 同一輪多次改變只送最後一次, 與上次所送相同者不送; 元件內部之高度仍於回呼內立即更新; 銷毀後不送
//   J-ctrl  R22: 建圖時給 maplibre 之 attributionControl 為 { compact: false }(來源標示常駐, 窄圖台亦不收合成按鈕)
//
// 真地圖上之顯示、切換與版面由 test/e2e-attribution.test.mjs 驗證。
import assert from 'assert'
import { mock } from 'node:test'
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
        let frames = [] //requestAnimationFrame 之替身: 已排而未執行(未取消)者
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
            globalThis.requestAnimationFrame = (fun) => {
                frames.push(fun)
                return fun
            }
            globalThis.cancelAnimationFrame = (fun) => {
                frames = frames.filter((f) => f !== fun)
            }
        })
        after(function() {
            if (RO0) globalThis.ResizeObserver = RO0
            else delete globalThis.ResizeObserver
            delete globalThis.requestAnimationFrame
            delete globalThis.cancelAnimationFrame
        })
        //送出事件之延後以假時鐘推進
        beforeEach(function() {
            frames = []
            mock.timers.enable({ apis: ['setTimeout'] })
        })
        //下一次重繪: 執行已排者, 並推進其所排之計時
        let nextFrame = () => {
            frames.splice(0).forEach((f) => f())
            mock.timers.tick(0)
        }
        afterEach(function() {
            mock.timers.reset()
        })
        //假 vm: 地圖容器內只有右下角控制項容器; 送出之事件記於 sent
        let genVm = () => {
            let el = { offsetHeight: 0 }
            let sent = []
            let vm = {
                $emit: (...args) => sent.push(args),
                attribHeight: 0,
                map: { getContainer: () => ({ querySelector: (sel) => sel === '.maplibregl-ctrl-bottom-right' ? el : null }), remove: () => {} },
                onWindowResize: () => {},
                wats: [],
            }
            //該行高度改變而觸發尺寸觀察之回呼
            let resize = (h) => {
                el.offsetHeight = h
                ob.cb()
            }
            return { vm, el, sent, resize }
        }
        let destroy = (vm) => {
            let w0 = globalThis.window
            globalThis.window = { removeEventListener: () => {} }
            try {
                C.beforeDestroy.call(vm)
            }
            finally {
                if (w0 === undefined) delete globalThis.window
                else globalThis.window = w0
            }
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
            let { vm } = genVm()
            C.methods.watchAttribution.call(vm)
            destroy(vm)
            assert.strictEqual(ob.off, 1) //J-pos
            assert.strictEqual(vm.attribObserver, null)
            assert.doesNotThrow(() => destroy({ wats: [] })) //J-pos、J-evt
        })

        it('AT9 高度改變即送出 attrib-height: 初始之 0 與未改變者不送, 歸 0 時送 0; 事件晚於回呼而內部高度立即更新', function() {
            let { vm, sent, resize } = genVm()
            C.methods.watchAttribution.call(vm)
            let got = []
            for (let h of [0, 20, 20, 40, 0, 0, 20]) {
                resize(h)
                assert.strictEqual(vm.attribHeight, h)
                assert.strictEqual(sent.length, 0, '不得於回呼內送出') //J-evt
                mock.timers.tick(0)
                got.push(...sent.splice(0))
            }
            assert.deepStrictEqual(got, [20, 40, 0, 20].map((h) => ['attrib-height', h])) //J-evt
        })

        it('AT10 同一輪多次改變只送最後一次, 回到上次所送者不送; 送出之值取當下之高度', function() {
            let { vm, el, sent, resize } = genVm()
            C.methods.watchAttribution.call(vm)
            let round = (...hs) => {
                hs.forEach(resize)
                mock.timers.tick(0)
                return sent.splice(0).map((v) => v[1])
            }
            assert.deepStrictEqual(round(20, 0), []) //J-evt: 上次為初始之 0
            assert.deepStrictEqual(round(20, 40), [40])
            assert.deepStrictEqual(round(60, 40), [])
            resize(20)
            el.offsetHeight = 30 //回呼之後、送出之前又改變
            mock.timers.tick(0)
            assert.deepStrictEqual(sent.splice(0).map((v) => v[1]), [30]) //J-evt
            assert.deepStrictEqual(round(30), [])
        })

        it('AT11 銷毀時尚未送出者不送(同一輪改變一次或多次)', function() {
            for (let hs of [[20], [20, 40]]) {
                let { vm, sent, resize } = genVm()
                C.methods.watchAttribution.call(vm)
                hs.forEach(resize)
                destroy(vm)
                mock.timers.tick(1000)
                assert.deepStrictEqual(sent, [], `改變 ${hs.length} 次`) //J-evt
            }
        })

        it('AT12 處理函數改變該行之高度而無尺寸通知: 下一次重繪後補送; 每次都改變者每次重繪只送一次; 未改變者不排', function() {
            let { vm, el, sent, resize } = genVm()
            let heights = () => sent.map((v) => v[1])
            let emit = vm.$emit
            let to = [40] //各次送出時處理函數改成之高度, 用完即不再改變
            vm.$emit = (...args) => {
                emit(...args)
                if (to.length > 0) el.offsetHeight = to.shift()
            }
            C.methods.watchAttribution.call(vm)
            resize(40)
            el.offsetHeight = 60 //回呼之後、送出之前改變
            mock.timers.tick(1000)
            assert.deepStrictEqual(heights(), [60], '重繪前只送一次') //J-evt
            nextFrame()
            assert.deepStrictEqual(heights(), [60, 40]) //J-evt
            assert.strictEqual(frames.length, 0, '已送出者與現高相同即不再檢查')

            sent.splice(0)
            to = [50, 60, 50, 60]
            resize(60)
            mock.timers.tick(1000)
            for (let want of [[60], [60, 50], [60, 50, 60], [60, 50, 60, 50], [60, 50, 60, 50, 60], [60, 50, 60, 50, 60]]) {
                assert.deepStrictEqual(heights(), want) //J-evt
                nextFrame()
            }

            //同一次重繪內另有尺寸通知者仍只送一次
            sent.splice(0)
            to = [50]
            resize(40)
            mock.timers.tick(0)
            frames.splice(0).forEach((f) => f())
            resize(50)
            mock.timers.tick(1000)
            assert.deepStrictEqual(heights(), [40, 50]) //J-evt
            assert.strictEqual(frames.length, 0)
        })

        it('AT13 處理函數內銷毀, 或補送之前銷毀: 不再送出, 不留待執行者', function() {
            for (let inHandler of [true, false]) {
                let { vm, el, sent, resize } = genVm()
                let emit = vm.$emit
                vm.$emit = (...args) => {
                    emit(...args)
                    el.offsetHeight = 0
                    if (inHandler) destroy(vm)
                }
                C.methods.watchAttribution.call(vm)
                resize(20)
                mock.timers.tick(0)
                assert.strictEqual(sent.length, 1, '前提: 已送出一次')
                if (!inHandler) {
                    assert.strictEqual(frames.length, 1, '前提: 已排下一次檢查')
                    destroy(vm)
                }
                assert.strictEqual(frames.length, 0, `處理函數內銷毀 ${inHandler}`) //J-evt
                nextFrame()
                assert.strictEqual(sent.length, 1) //J-evt
            }
        })
    })

})
