// unit: 數值設定之檢測(configProcessor、publicApi、popupManager、basemapManager、layerRenderers)
//
// 依據為自有套件〈輸入參數之檢測機制〉: 選填數值以有效數字(isenum; 整數以 iseint)判定, 數字字串照收並轉為數字;
// 非有限數、'0x10'、'12abc'、''、布林、null、物件、超出範圍者視為未給而取現行預設; 只讀設定物件之自有屬性, 讀取拋錯視為未給。
// 各鍵之範圍與無效時之行為寫於 src/components/WMaplibreglVue.vue 之 @vue-prop 與 README(本檔各表之 J- 代稱)
import assert from 'assert'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import { computeClusterOpts, computeBasicOpt, computeZoomRange, computePanelBaseMaps, computePanelCompassRose, computePanelCompass3d, computePanelLabels, computePanelItems, computePanelLegends, buildPanelStyle } from '../src/js/configProcessor.mjs'
import { calcPanToCenter, resolveFeatureById } from '../src/js/publicApi.mjs'
import { applyBaseMaps, applyTerrain, updateTerrainExaggeration, getBaseMapOpacity, setOverlayOpacity, previewOverlayOpacity } from '../src/js/basemapManager.mjs'
import { buildContourLegend, renderImageSets, renderPointSets } from '../src/js/layerRenderers.mjs'
import { readSetNums, readPointLineWidth, readImageSetNums, readContourNums, readPopupSizes, readLegendNumDig, readSetIndex } from '../src/js/numOpts.mjs'
import { loadWithStubs, removeTmp } from './tools/loadWithStubs.mjs'
import { BAD, withInherited, merge, checkKey } from './tools/numCases.mjs'


//暫時攔截 console.warn, 回傳期間之警告字串
function captureWarn(fn) {
    let msgs = []
    let warn0 = console.warn
    console.warn = (...args) => {
        msgs.push(args.map(String).join(' '))
    }
    try {
        fn()
    }
    finally {
        console.warn = warn0
    }
    return msgs
}

//fakeMap, 記錄圖層/來源操作之假 map
function fakeMap() {
    let sources = {}
    let layers = []
    let paints = []
    let terrain = []
    return {
        sources,
        layers,
        paints,
        terrain,
        getStyle: () => ({ sources, layers }),
        getSource: (id) => sources[id],
        getLayer: (id) => layers.find((l) => l.id === id),
        addSource: (id, spec) => {
            sources[id] = spec
        },
        addLayer: (spec) => {
            layers.push(spec)
        },
        removeSource: (id) => {
            delete sources[id]
        },
        removeLayer: (id) => {
            let i = layers.findIndex((l) => l.id === id)
            if (i >= 0) layers.splice(i, 1)
        },
        moveLayer: () => {},
        setTerrain: (t) => {
            terrain.push(t)
        },
        getTerrain: () => (terrain.length ? terrain[terrain.length - 1] : null),
        setPaintProperty: (id, prop, val) => {
            paints.push({ id, prop, val })
        },
    }
}


describe('unit-numOpts', function() {

    after(function() {
        removeTmp('unit-numOpts')
    })

    describe('computeClusterOpts', function() {

        checkKey({
            key: 'clusterPointsLevelNum',
            run: (o) => computeClusterOpts(o).levelNum,
            def: 3,
            ok: [[1, 1], [5, 5], ['5', 5], [' 4 ', 4], ['2.0', 2], [16, 16]],
            bad: [0, -1, 17, 1.5, '1.5', 1e6, 1.7976931348623157e308, '1e308', '17'],
        })
        checkKey({
            key: 'clusterPointsRadius',
            run: (o) => computeClusterOpts(o).radius,
            def: 50,
            ok: [[12, 12], ['12', 12], [0.5, 0.5], [1e6, 1e6]],
            bad: [0, -1, '-5', '0'],
        })
        checkKey({
            key: 'clusterPointsMaxZoom',
            run: (o) => computeClusterOpts(o).maxZoom,
            def: 14,
            ok: [[0, 0], [24, 24], ['12', 12], [1.5, 1.5]],
            bad: [-1, 25, '25', -0.001],
        })

        it('clusterPointsLevelNum 為極大值或 Infinity 時整個 computeClusterOpts 於 50 ms 內回傳', function() {
            //修前: 以該值為目標長度持續配置陣列(極大值即耗盡記憶體)
            for (let v of [Infinity, 'Infinity', 1.7976931348623157e308, '1e308', 1e9]) {
                let t = process.hrtime.bigint()
                let r = computeClusterOpts({ clusterPoints: true, clusterPointsLevelNum: v })
                let ms = Number(process.hrtime.bigint() - t) / 1e6
                assert.strictEqual(r.levelNum, 3, `輸入 ${String(v)}`)
                assert.strictEqual(r.levelRadius.length, 3)
                assert.ok(ms < 50, `輸入 ${String(v)} 耗時 ${ms} ms`)
            }
        })

        it('分級上限 16: 各級陣列長度正確且門檻嚴格遞增(MapLibre step 之要求), 耗時於 50 ms 內', function() {
            let t = process.hrtime.bigint()
            let r = computeClusterOpts({ clusterPointsLevelNum: 16 })
            let ms = Number(process.hrtime.bigint() - t) / 1e6
            assert.strictEqual(r.levelNum, 16)
            assert.strictEqual(r.levelValues.length, 15)
            assert.strictEqual(r.levelRadius.length, 16)
            assert.ok(r.levelValues.every((v, i) => Number.isSafeInteger(v) && (i === 0 || v > r.levelValues[i - 1])), `${r.levelValues}`)
            assert.ok(ms < 50, `耗時 ${ms} ms`)
        })

    })

    describe('computeBasicOpt 與 computeZoomRange', function() {

        checkKey({
            key: 'zoom',
            run: (o) => computeBasicOpt(o).zoom,
            def: 6,
            ok: [[0, 0], [-1, -1], [25, 25], ['12', 12], [' 3 ', 3], [1.5, 1.5]],
        })
        checkKey({
            key: 'minZoom',
            run: (o) => computeZoomRange(o).minZoom,
            def: 0,
            ok: [[0, 0], [5, 5], ['5', 5], [-3, 0], [1.5, 1.5], [22, 22]], //-3 夾至 0(文件載明夾在 0~24)
        })
        checkKey({
            key: 'maxZoom',
            run: (o) => computeZoomRange(o).maxZoom,
            def: 22,
            ok: [[0, 0], [24, 24], [25, 24], [-1, 0], ['12', 12]], //超出 0~24 者夾限(文件載明)
        })

        it('未給任何選項時之輸出不變', function() {
            assert.deepStrictEqual(computeBasicOpt({}), {
                zoom: 6,
                minZoom: 0,
                maxZoom: 22,
                ignoredMin: false,
                center: [23.5, 121.1],
                panelBackgroundColor: 'rgba(255,255,255,0.95)',
                displayPopupOnlyone: true,
                displayOrderByType: true,
                popupPosition: null,
                tooltipPosition: null,
                projection: '',
            })
        })

    })

    describe('面板尺寸', function() {
        //style 物件未寫入之鍵讀取會沿原型鏈, 故只看自有鍵(繼承鍵案於原型上放值)
        let styleOf = (o, k) => {
            let s = computePanelLabels({ panelLabels: o }).style
            return Object.prototype.hasOwnProperty.call(s, k) ? s[k] : undefined
        }
        for (let key of ['width', 'maxWidth', 'height', 'maxHeight']) {
            checkKey({ key, run: (o) => styleOf(o, key), def: undefined, ok: [[0, '0px'], [1.5, '1.5px'], ['12', '12px'], [300, '300px']], bad: [-1, '-2', '300px', '50%'] })
        }

        it('各面板皆套同一判準(items、baseMaps、legends), legends 之 maxWidth 無效時回預設 300', function() {
            let p = { width: NaN, height: '20', maxWidth: 'abc', maxHeight: -1 }
            assert.deepStrictEqual(computePanelItems({ panelItems: { ...p } }).style, { height: '20px' })
            let bm = computePanelBaseMaps({ panelBaseMaps: { ...p, baseMaps: [{ url: 'https://x/{z}/{x}/{y}.png' }] } }, [], null, [], [], {})
            assert.deepStrictEqual(bm.panelBaseMaps.style, { height: '20px' })
            assert.deepStrictEqual(computePanelLegends({ panelLegends: { ...p } }).style, { height: '20px', maxWidth: '300px' })
            assert.deepStrictEqual(computePanelLegends({}).style, { maxWidth: '300px' })
        })

        it('面板之其他欄位原樣保留, 傳入物件不被改寫', function() {
            let opt = { panelLabels: { width: 'abc', title: 't', show: false } }
            let r = computePanelLabels(opt)
            assert.strictEqual(r.title, 't')
            assert.strictEqual(r.show, false)
            assert.deepStrictEqual(opt.panelLabels, { width: 'abc', title: 't', show: false })
        })

        let ui = { iconCompassRoseLight: 'l', iconCompassRoseDark: 'd' }
        checkKey({ key: 'size', run: (o) => computePanelCompassRose({ panelCompassRose: o }, ui).size, def: 120, ok: [[0, 0], ['60', 60], [200, 200]], bad: [-1] })
        it('panelCompass3d.size: 同一判準, 預設 44', function() {
            assert.strictEqual(computePanelCompass3d({ panelCompass3d: { size: '30' } }).size, 30)
            for (let [label, v] of BAD) {
                assert.strictEqual(computePanelCompass3d({ panelCompass3d: { size: v } }).size, 44, label)
            }
            assert.strictEqual(computePanelCompass3d({ panelCompass3d: { size: -1 } }).size, 44)
            assert.strictEqual(computePanelCompass3d({}).size, 44)
        })
    })

    describe('公開方法 panTo 之偏移比率與圖徵 id', function() {
        //假 map: 視野為 lng ±10、lat ±10
        let map = { getBounds: () => ({ getNorthEast: () => ({ lng: 10, lat: 10 }), getSouthWest: () => ({ lng: -10, lat: -10 }) }) }
        let run = (o) => calcPanToCenter(map, [0, 0], o)

        checkKey({ key: 'ratioHorizontal', run, def: [0, 0], ok: [[0, [0, 0]], [0.25, [0, -2.5]], ['0.25', [0, -2.5]], [-0.5, [0, 5]], [2, [0, -20]]] })
        checkKey({ key: 'ratioVertical', run, def: [0, 0], ok: [[0, [0, 0]], [0.25, [2.5, 0]], ['0.25', [2.5, 0]], [-0.5, [-5, 0]], [2, [20, 0]]] })

        it('funLatLng 收到之比率: 無效者為 undefined, 有效者為數字', function() {
            let got = null
            let funLatLng = (ll, info) => {
                got = info; return ll
            }
            run({ ratioHorizontal: 'abc', ratioVertical: '0.5', funLatLng })
            assert.strictEqual(got.ratioHorizontal, undefined)
            assert.strictEqual(got.ratioVertical, 0.5)
        })

        it('圖徵 id 之索引須為非負整數, 否則視為找不到', function() {
            let ps = [{ latLngs: [[1, 1], [2, 2]] }, { latLngs: [[3, 3], [4, 4]] }]
            let pg = [{ latLngs: [[1, 1], [2, 2], [1, 2]] }]
            assert.strictEqual(resolveFeatureById('polylineSet-0', ps, pg).ownerPath, 'polylineSets.0')
            assert.strictEqual(resolveFeatureById('polylineSet-1', ps, pg).ownerPath, 'polylineSets.1')
            assert.strictEqual(resolveFeatureById('polygonSet-0', ps, pg).ownerPath, 'polygonSets.0')
            for (let tail of ['1abc', '1.5', '-1', '', 'NaN', 'Infinity', '0x1', '1e400', 'true', 'abc', '2', '99999999999']) {
                assert.strictEqual(resolveFeatureById(`polylineSet-${tail}`, ps, pg), null, `polylineSet-${tail}`)
                assert.strictEqual(resolveFeatureById(`polygonSet-${tail}`, ps, pg), null, `polygonSet-${tail}`)
            }
        })
    })

    describe('popup 與錨點之間距(createDirectionalPopup 之 gap)', function() {
        let pm = null
        let made = []
        before(async function() {
            let stub = 'export class Popup { constructor(o) { globalThis.__popupOpts.push(o) } setLngLat() { return this } setDOMContent() { return this } addTo() { return this } getElement() { return null } remove() {} }'
            pm = await loadWithStubs('src/js/popupManager.mjs', { 'maplibre-gl': stub }, 'unit-numOpts')
        })
        let map = { project: () => ({ x: 500, y: 400 }), getContainer: () => ({ clientWidth: 1000, clientHeight: 800 }) }
        let offsetOf = (gap) => {
            globalThis.__popupOpts = made = []
            pm.createDirectionalPopup(map, [0, 0], {}, 'top', gap, {})
            delete globalThis.__popupOpts
            return made[0].offset
        }

        it('有效數字取絕對值(數字字串轉為數字)', function() {
            for (let [v, exp] of [[0, 0], [3, 3], [-3, 3], ['12', 12], [1.5, 1.5]]) {
                assert.strictEqual(offsetOf(v)[1] + 0, exp === 0 ? 0 : -exp, `gap=${String(v)}`) //帶號比對: 對結果取絕對值會漏掉「負間距未取絕對值」
            }
        })

        it('非有效數字者為 5', function() {
            for (let [label, v] of BAD) {
                assert.strictEqual(offsetOf(v)[1], -5, `gap=${label}`)
            }
        })
    })

    describe('底圖與地形之數值欄位', function() {

        checkKey({
            key: 'opacity',
            run: (o) => getBaseMapOpacity(merge({ type: 'raster' }, o)),
            def: 1,
            ok: [[0, 0], [0.5, 0.5], ['0.5', 0.5], [1.5, 1], [-0.2, 0]], //超出 0~1 夾限(文件載明)
        })
        it('opacity: vector 之預設 0.8, 無效值同之', function() {
            assert.strictEqual(getBaseMapOpacity({ type: 'vector', opacity: '0x10' }), 0.8)
            assert.strictEqual(getBaseMapOpacity({ type: 'vector' }), 0.8)
        })

        let srcOf = (o) => {
            let map = fakeMap()
            applyBaseMaps(map, [merge({ name: 'a', url: 'https://x/{z}/{y}/{x}.png', colorShade: '', visible: true }, o)])
            return Object.values(map.sources)[0]
        }
        //source spec 為一般物件字面值: 讀取未寫入之鍵會沿原型鏈, 故只看自有鍵(繼承鍵案於原型上放值)
        let ownOf = (o, k) => (Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined)
        checkKey({ key: 'maxzoom', run: (o) => ownOf(srcOf(o), 'maxzoom'), def: undefined, ok: [[0, 0], [17.9, 17], ['17', 17], [22, 22]], bad: [-1, '-1'] })
        checkKey({ key: 'minzoom', run: (o) => ownOf(srcOf(o), 'minzoom'), def: undefined, ok: [[0, 0], [2.1, 3], ['3', 3]], bad: [-1] })

        let terrainOf = (tm) => {
            let map = fakeMap()
            applyTerrain(map, merge({ terrainSource: { url: 'https://t/{z}/{x}/{y}.png' } }, tm), [])
            return map
        }
        checkKey({
            key: 'exaggeration',
            run: (o) => {
                let map = terrainOf(o)
                return map.terrain[map.terrain.length - 1].exaggeration
            },
            def: 1.5,
            ok: [[0, 0], [2, 2], ['2', 2], [1.5, 1.5]],
            bad: [-1, '-2'],
        })
        it('exaggeration: 就地更新倍率走同一判準', function() {
            let map = fakeMap()
            map.sources['terrain-src'] = {}
            map.setTerrain({ source: 'terrain-src', exaggeration: 1 })
            assert.strictEqual(updateTerrainExaggeration(map, { exaggeration: '0x10' }), true)
            assert.strictEqual(map.terrain[map.terrain.length - 1].exaggeration, 1.5)
        })
        let hillOf = (tm) => {
            let map = terrainOf(merge({ hillshadeSource: { url: 'https://t/{z}/{x}/{y}.png' } }, tm))
            return map.getLayer('terrain-hillshade').paint['hillshade-exaggeration']
        }
        checkKey({ key: 'hillshadeExaggeration', run: hillOf, def: 0.5, ok: [[0, 0], [1, 1], ['0.3', 0.3]], bad: [-0.1, 2, '1.01'] })

        let overlays = () => [{ name: 'ov', url: 'https://x/{z}/{y}/{x}.png', colorShade: '', opacity: 0.7 }]
        it('setOverlayOpacity: 無效或超出 0~1 時回 false, 不改 baseMaps 亦不改繪製', function() {
            for (let [label, v] of [...BAD, ['1.5', 1.5], ['-0.2', -0.2], ['\'1.5\'', '1.5']]) {
                let map = fakeMap()
                let bms = overlays()
                applyBaseMaps(map, bms)
                map.paints.length = 0
                assert.strictEqual(setOverlayOpacity(map, bms, 0, v), false, label)
                assert.strictEqual(bms[0].opacity, 0.7, label)
                assert.deepStrictEqual(map.paints, [], label)
            }
        })
        it('setOverlayOpacity: 有效值寫入數字並回 true, 與 previewOverlayOpacity 同一判準', function() {
            for (let [v, exp] of [[0, 0], [1, 1], ['0.35', 0.35], [' 0.5 ', 0.5]]) {
                let map = fakeMap()
                let bms = overlays()
                applyBaseMaps(map, bms)
                map.paints.length = 0
                assert.strictEqual(setOverlayOpacity(map, bms, 0, v), true, `${v}`)
                assert.strictEqual(bms[0].opacity, exp, `${v}`)
                assert.deepStrictEqual(map.paints.map((p) => p.val), [exp], `${v}`)
                assert.strictEqual(previewOverlayOpacity(map, bms, 'ov', v), true, `${v}`)
            }
        })
        it('setOverlayOpacity: 查無條目或 style 型回 false', function() {
            let map = fakeMap()
            assert.strictEqual(setOverlayOpacity(map, overlays(), 9, 0.5), false)
            assert.strictEqual(setOverlayOpacity(map, [{ name: 's', type: 'style', url: 'u' }], 0, 0.5), false)
        })

    })

    describe('等值線圖例小數位數(buildContourLegend)', function() {
        let data = { polygonSets: [{ range: { low: 1.23456, up: 2.34567 }, color: 'red' }] }
        let run = (o) => {
            let [e] = buildContourLegend(data, o)
            return [e.low, e.up]
        }
        checkKey({
            key: 'legendNumDig',
            run,
            def: [1.23456, 2.34567],
            ok: [[0, ['1', '2']], [2, ['1.23', '2.35']], ['2', ['1.23', '2.35']]],
            bad: [-1, 1.5, '1.5', 101],
        })
        it('legendNumDig 上限 100 照收', function() {
            assert.strictEqual(run({ legendNumDig: 100 })[0].length, 102) //'1.' 後 100 位
        })
    })

    describe('影像四至與透明度(renderImageSets)', function() {
        let url = 'data:image/png;base64,AAAA'
        let good = () => ({ kid: 'b', visible: true, image: { url, lngMin: 120, lngMax: 121, latMin: 23, latMax: 24 } })
        let render = (first) => {
            let map = fakeMap()
            let tracked = { sourceIds: [], layerIds: [] }
            let msgs = captureWarn(() => {
                renderImageSets(map, [first, good()], tracked, { getDisplayOrderByType: () => false })
            })
            return { map, msgs }
        }
        let bounds = { url, lngMin: 119, lngMax: 119.5, latMin: 22, latMax: 22.5 }

        it('四至皆有效(含數字字串)時兩影像皆加入, 座標依實際大小定東西南北', function() {
            let { map, msgs } = render({ kid: 'a', visible: true, image: { url, lngMin: '119.5', lngMax: '119', latMin: 22.5, latMax: 22 } })
            assert.deepStrictEqual(map.sources['image-src-a'].coordinates, [[119, 22.5], [119.5, 22.5], [119.5, 22], [119, 22]])
            assert.ok(map.sources['image-src-b'])
            assert.deepStrictEqual(msgs, [])
        })

        for (let k of ['lngMin', 'lngMax', 'latMin', 'latMax']) {
            it(`${k} 缺漏或無效: 略過該影像並以固定詞彙警告, 不影響其他影像`, function() {
                let without = () => {
                    let c = { ...bounds }; delete c[k]; return c
                }
                let cases = [...BAD.map(([label, v]) => [label, { ...bounds, [k]: v }]), ['缺鍵', without()],
                    ['讀取拋錯', Object.defineProperty(without(), k, {
                        get() {
                            throw new Error('boom')
                        },
                        enumerable: true,
                    })]]
                for (let [label, img] of cases) {
                    let { map, msgs } = render({ kid: 'a', visible: true, image: img })
                    assert.strictEqual(map.sources['image-src-a'], undefined, `${k}=${label}`)
                    assert.ok(map.sources['image-src-b'], `${k}: 其他影像仍加入`)
                    assert.deepStrictEqual(msgs, ['[WMaplibreglVue] imageSets[0].image 之 lngMin、lngMax、latMin、latMax 須皆為有效數字, 略過該影像'], `${k}`)
                }
            })
            it(`${k}: 原型上之值不算給了`, function() {
                let c = { ...bounds }; delete c[k]
                let { map } = withInherited(k, 119.2, () => render({ kid: 'a', visible: true, image: c }))
                assert.strictEqual(map.sources['image-src-a'], undefined)
            })
        }

        it('原已顯示之影像於四至改為無效時移除', function() {
            let map = fakeMap()
            let tracked = { sourceIds: [], layerIds: [] }
            let cb = { getDisplayOrderByType: () => false }
            renderImageSets(map, [{ kid: 'a', visible: true, image: { ...bounds } }], tracked, cb)
            assert.ok(map.sources['image-src-a'])
            captureWarn(() => {
                renderImageSets(map, [{ kid: 'a', visible: true, image: { ...bounds, latMax: NaN } }], tracked, cb)
            })
            assert.strictEqual(map.sources['image-src-a'], undefined)
            assert.strictEqual(map.getLayer('image-layer-a'), undefined)
        })

        checkKey({
            key: 'opacity',
            run: (o) => {
                let { map } = render(merge({ kid: 'a', visible: true, image: { ...bounds } }, o))
                return map.getLayer('image-layer-a').paint['raster-opacity']
            },
            def: 1,
            ok: [[0, 0], [0.4, 0.4], ['0.4', 0.4], [1.5, 1], [-1, 0]], //超出 0~1 夾限(文件載明)
        })

    })

    describe('地圖缺或圖層未加入時之 setOverlayOpacity', function() {
        let ov = () => [{ name: 'ov', url: 'https://x/{z}/{y}/{x}.png', colorShade: '', opacity: 0.7 }]

        it('仍寫入 baseMaps 並回 true, 不呼叫繪製', function() {
            let bms = ov()
            assert.strictEqual(setOverlayOpacity(null, bms, 0, 0.5), true)
            assert.strictEqual(bms[0].opacity, 0.5)

            let map = fakeMap() //未加入任何圖層
            let bms2 = ov()
            assert.strictEqual(setOverlayOpacity(map, bms2, 0, 0.5), true)
            assert.strictEqual(bms2[0].opacity, 0.5)
            assert.deepStrictEqual(map.paints, [])
        })
    })

    describe('面板設定之預設與尺寸樣式', function() {
        it('未給面板設定時各面板保有自身之預設欄位', function() {
            let labels = computePanelLabels({})
            assert.deepStrictEqual([labels.show, labels.position, labels.lng, labels.lat, labels.zoom, labels.useItems], [true, 'topright', 'Longitude', 'Latitude', 'Zoom', ['lng', 'lat', 'zoom']])
            assert.deepStrictEqual(computePanelCompass3d({}), { show: true, position: 'topright', size: 44 })
            assert.deepStrictEqual([computePanelLegends({}).maxWidth, computePanelItems({}).position], [300, 'topleft'])
        })

        it('buildPanelStyle 只寫大於等於 0 之有效數字(單位 px)', function() {
            assert.deepStrictEqual(buildPanelStyle({ width: -1, height: '0x10', maxWidth: '12', maxHeight: 0 }), { maxWidth: '12px', maxHeight: '0px' })
        })
    })

    describe('圖徵 id 之索引尾段(readSetIndex)', function() {
        it('非負整數之字串回索引, 其餘(含負整數)回 null', function() {
            for (let [s, exp] of [['0', 0], ['12', 12], ['-1', null], ['1.5', null], ['1abc', null], ['', null]]) {
                assert.strictEqual(readSetIndex(s), exp, `s=${s}`)
            }
        })
    })

    describe('點集合之框線寬度(renderPointSets)', function() {
        let render = (sets) => {
            let map = fakeMap()
            map.on = () => {}
            let tracked = { sourceIds: [], layerIds: [] }
            renderPointSets(map, sets, { enabled: false }, tracked, { getDisplayOrderByType: () => false }, { src: '', size: [25, 41], key: 'def' })
            return map
        }

        it('集合線寬無效或未給取 1; 點之線寬大於 0 之有效數字者覆蓋', function() {
            let pt = (o) => ({ latLng: [23, 121], ...o })
            let map = render([
                { kid: 'a', visible: true, points: [pt()] },
                { kid: 'b', visible: true, lineWidth: '4', points: [pt(), pt({ lineWidth: 2 }), pt({ lineWidth: 'abc' })] },
                { kid: 'c', visible: true, lineWidth: -1, points: [pt()] },
            ])
            let widths = (sid) => map.sources[sid].data.features.map((f) => f.properties._lineWidth)
            assert.deepStrictEqual(widths('point-a-src'), [1])
            assert.deepStrictEqual(widths('point-b-src'), [4, 2, 4])
            assert.deepStrictEqual(widths('point-c-src'), [1])
        })
    })

    describe('debug 為 true 時之警告: 固定詞彙含鍵名與種類描述, 不含傳入值', function() {
        let SECRET = 'SECRET-VALUE'
        let warnsOf = (fn) => {
            getOptReader.resetWarned() //同一鍵每個行程只警告一次
            return captureWarn(fn)
        }
        let expectWarn = (fn, key, desc) => {
            let msgs = warnsOf(fn)
            assert.ok(msgs.some((m) => m.includes('[w-maplibregl-vue]') && m.includes(`opt.${key}:`) && m.includes(`must be ${desc},`)), `${key}: ${JSON.stringify(msgs)}`)
            assert.ok(msgs.every((m) => !m.includes(SECRET)), `${key}: 警告不含傳入值`)
        }
        let bad = (key, o) => ({ debug: true, [key]: SECRET, ...o })

        it('集合、彈窗與等值線之數值鍵', function() {
            expectWarn(() => readLegendNumDig(bad('legendNumDig')), 'legendNumDig', 'an integer from 0 to 100')
            expectWarn(() => readSetNums(bad('order'), 3), 'order', 'a finite number')
            expectWarn(() => readSetNums(bad('lineWidth'), 3), 'lineWidth', 'a non-negative number')
            expectWarn(() => readPointLineWidth(bad('lineWidth'), 1), 'lineWidth', 'a non-negative number')
            expectWarn(() => readImageSetNums(bad('order')), 'order', 'a finite number')
            for (let [key, desc] of [['order', 'a finite number'], ['lineWidth', 'a non-negative number'], ['fillOpacity', 'a number from 0 to 1'], ['lineWidthHover', 'a non-negative number'], ['fillOpacityHover', 'a number from 0 to 1']]) {
                expectWarn(() => readContourNums(bad(key)), key, desc)
            }
            expectWarn(() => readPopupSizes(bad('minWidth')), 'minWidth', 'a non-negative number')
        })

        it('底圖、地形、面板、叢集、縮放與平移之數值鍵', function() {
            expectWarn(() => getBaseMapOpacity(bad('opacity', { type: 'raster' })), 'opacity', 'a number')
            let terrain = (key) => {
                let map = fakeMap()
                applyTerrain(map, bad(key, { terrainSource: { url: 'https://t/{z}/{x}/{y}.png' }, hillshadeSource: { url: 'https://t/{z}/{x}/{y}.png' } }), [])
            }
            expectWarn(() => terrain('exaggeration'), 'exaggeration', 'a non-negative number')
            expectWarn(() => terrain('hillshadeExaggeration'), 'hillshadeExaggeration', 'a number from 0 to 1')
            expectWarn(() => computePanelCompass3d({ panelCompass3d: bad('size') }), 'size', 'a non-negative number')
            expectWarn(() => buildPanelStyle(bad('width')), 'width', 'a non-negative number')
            expectWarn(() => computeClusterOpts(bad('clusterPointsRadius')), 'clusterPointsRadius', 'a number greater than 0')
            expectWarn(() => computeClusterOpts(bad('clusterPointsMaxZoom')), 'clusterPointsMaxZoom', 'a number from 0 to 24')
            expectWarn(() => computeClusterOpts(bad('clusterPointsLevelNum')), 'clusterPointsLevelNum', 'an integer from 1 to 16')
            expectWarn(() => computeZoomRange(bad('minZoom')), 'minZoom', 'a number')
            expectWarn(() => computeBasicOpt(bad('zoom')), 'zoom', 'a number')
            let map = { getBounds: () => ({ getNorthEast: () => ({ lat: 24, lng: 122 }), getSouthWest: () => ({ lat: 23, lng: 121 }) }) }
            expectWarn(() => calcPanToCenter(map, [23.5, 121.5], bad('ratioHorizontal')), 'ratioHorizontal', 'a number')
            expectWarn(() => calcPanToCenter(map, [23.5, 121.5], bad('ratioVertical')), 'ratioVertical', 'a number')
        })
    })

})
