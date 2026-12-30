// unit: 數值設定之檢測(configProcessor、publicApi、popupManager、basemapManager、layerRenderers)
//
// 依據為自有套件〈輸入參數之檢測機制〉: 選填數值以有效數字(isenum; 整數以 iseint)判定, 數字字串照收並轉為數字;
// 非有限數、'0x10'、'12abc'、''、布林、null、物件、超出範圍者視為未給而取現行預設; 只讀設定物件之自有屬性, 讀取拋錯視為未給。
// 各鍵之範圍與無效時之行為寫於 src/components/WMaplibreglVue.vue 之 @vue-prop 與 README(本檔各表之 J- 代稱)
import assert from 'assert'
import { createRequire } from 'module'
import { fileURLToPath, pathToFileURL } from 'url'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import { computeClusterOpts, computeBasicOpt, computeZoomRange, computePanelBaseMaps, computePanelCompassRose, computePanelCompass3d, computePanelLabels, computePanelItems, computePanelZoom, computePanelScale, computePanelLegends } from '../src/js/configProcessor.mjs'
import { calcPanToCenter, resolveFeatureById } from '../src/js/publicApi.mjs'
import { applyBaseMaps, applyTerrain, updateTerrainExaggeration, getBaseMapOpacity, setOverlayOpacity, previewOverlayOpacity, updateBaseMapPaint } from '../src/js/basemapManager.mjs'
import { buildContourLegend, renderContourSets, renderImageSets, renderPointSets } from '../src/js/layerRenderers.mjs'
import { optReader, readSetBase, readSetNums, readPointSet, readPointCircle, readPointIcon, readPointType, readPointDraw, keepPointDraws, getPointDraws, readImageSetNums, readContourNums, readGradient, readPopupSizes, readLegendNumDig, readSetIndex } from '../src/js/numOpts.mjs'
import { loadWithStubs, removeTmp } from './tools/loadWithStubs.mjs'
import { guardNet } from './tools/nodeNetGuard.mjs'
import { BAD, badArrays, withInherited, throwing, merge, checkKey } from './tools/numCases.mjs'

//MapLibre 之樣式規格檢查器: 為 maplibre-gl 之相依套件, 由其所在位置解析, 本套件不另宣告相依
const { validateStyleMin } = await import(pathToFileURL(createRequire(fileURLToPath(new URL('../node_modules/maplibre-gl/package.json', import.meta.url))).resolve('@maplibre/maplibre-gl-style-spec')).href)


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
        style: {},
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
    let net = null

    before(function() {
        net = guardNet()
    })

    afterEach(function() {
        net.assertNone()
    })

    after(function() {
        net.undo()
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

        it('未給各級陣列時之預設隨級數增減: 較少者取前幾級; 較多者門檻逐級乘 10、半徑逐級加 5, 其餘沿用末級', function() {
            let run = (n) => {
                let r = computeClusterOpts({ clusterPointsLevelNum: n })
                return [r.levelValues, r.levelRadius, r.levelLineWidths, r.levelTextSizes, r.levelFillColors, r.levelLineColors, r.levelTextColors]
            }
            let [a, b, c] = ['rgba(140, 40, 25, 0.75)', 'rgba(255, 125, 50, 0.75)', 'rgba(255, 50, 100, 0.75)']
            let same = (v, n) => Array(n).fill(v)
            assert.deepStrictEqual(run(2), [[10], [10, 15], same(2, 2), same(12, 2), [a, b], same('#fff', 2), same('#fff', 2)])
            assert.deepStrictEqual(run(5), [[10, 100, 1000, 10000], [10, 15, 20, 25, 30], same(2, 5), same(12, 5), [a, b, c, c, c], same('#fff', 5), same('#fff', 5)])
        })

        //四個數值陣列: 鍵、結果欄位、有效例(3 級)、預設(3 級)、另加之無效元素
        const NUM_ARRAYS = [
            ['clusterPointsLevelValues', 'levelValues', [5, 50], [10, 100], []],
            ['clusterPointsLevelRadius', 'levelRadius', [12, 16, 22], [10, 15, 20], [-1]],
            ['clusterPointsLevelLineWidths', 'levelLineWidths', [1, 3, 4], [2, 2, 2], [-1]],
            ['clusterPointsLevelTextSizes', 'levelTextSizes', [11, 13, 14], [12, 12, 12], [-1]],
        ]
        for (let [key, field, good, def, bads] of NUM_ARRAYS) {
            it(`${key}: 有效者照用(數字字串轉為數字), 與給數字者得同一識別鍵`, function() {
                let a = computeClusterOpts({ [key]: good })
                let b = computeClusterOpts({ [key]: good.map((v, i) => (i === 1 ? ` ${v} ` : String(v))) })
                assert.deepStrictEqual(a[field], good)
                assert.deepStrictEqual(b[field], good)
                assert.strictEqual(a.key, b.key)
            })
            it(`${key}: 任一元素無效、長度不符或非陣列者整個取預設`, function() {
                assert.deepStrictEqual(computeClusterOpts({})[field], def)
                for (let [label, v] of badArrays(good, { bads })) {
                    assert.deepStrictEqual(computeClusterOpts({ [key]: v })[field], def, label)
                }
            })
            it(`${key}: 不讀繼承鍵; 讀取拋錯(整個或其一元素)者取預設; 不改寫傳入之陣列`, function() {
                assert.deepStrictEqual(withInherited(key, good, () => computeClusterOpts({}))[field], def)
                assert.deepStrictEqual(computeClusterOpts(throwing(key))[field], def)
                let arr = [...good]
                Object.defineProperty(arr, 1, {
                    get() {
                        throw new Error('boom')
                    },
                })
                assert.deepStrictEqual(computeClusterOpts({ [key]: arr })[field], def)
                let own = good.map(String)
                computeClusterOpts({ [key]: own })
                assert.deepStrictEqual(own, good.map(String))
            })
        }

        it('clusterPointsLevelValues 須嚴格遞增(比較轉換後之數值); 負值與 0 照用', function() {
            let run = (v) => computeClusterOpts({ clusterPointsLevelValues: v }).levelValues
            for (let v of [[10, 10], [100, 10], ['10', 10], ['100', '20']]) assert.deepStrictEqual(run(v), [10, 100], JSON.stringify(v))
            assert.deepStrictEqual(run(['9', '10']), [9, 10])
            assert.deepStrictEqual(run([-5, 0]), [-5, 0])
        })

        it('半徑、線寬、字級可為 0; 1 級時門檻為空陣列', function() {
            let r = computeClusterOpts({ clusterPointsLevelNum: 1, clusterPointsLevelValues: [], clusterPointsLevelRadius: [0], clusterPointsLevelLineWidths: ['0'], clusterPointsLevelTextSizes: [0] })
            assert.deepStrictEqual([r.levelValues, r.levelRadius, r.levelLineWidths, r.levelTextSizes], [[], [0], [0], [0]])
        })

        it('三個顏色陣列: 任一元素非有內容之字串、長度不符或非陣列者整個取預設', function() {
            for (let [key, field, def] of [
                ['clusterPointsLevelFillColors', 'levelFillColors', ['rgba(140, 40, 25, 0.75)', 'rgba(255, 125, 50, 0.75)', 'rgba(255, 50, 100, 0.75)']],
                ['clusterPointsLevelLineColors', 'levelLineColors', ['#fff', '#fff', '#fff']],
                ['clusterPointsLevelTextColors', 'levelTextColors', ['#fff', '#fff', '#fff']],
            ]) {
                let run = (v) => computeClusterOpts({ [key]: v })[field]
                assert.deepStrictEqual(run(['red', '#0f0', 'rgb(0,0,255)']), ['red', '#0f0', 'rgb(0,0,255)'], key)
                for (let e of [undefined, null, 5, '', ' ', {}, ['red'], true]) {
                    for (let i of [0, 1, 2]) {
                        assert.deepStrictEqual(run(['red', 'red', 'red'].map((c, j) => (j === i ? e : c))), def, `${key}[${i}]=${JSON.stringify(e)}`)
                    }
                }
                // eslint-disable-next-line no-sparse-arrays -- 測試空位
                for (let v of [['red', , 'red'], ['red', 'red'], ['red', 'red', 'red', 'red'], 'red', null, {}]) assert.deepStrictEqual(run(v), def, `${key}=${JSON.stringify(v)}`)
                assert.deepStrictEqual(withInherited(key, ['red', 'red', 'red'], () => computeClusterOpts({}))[field], def, key)
            }
        })

        it('給了數字字串或無效元素時, 兩個叢集圖層仍符合 MapLibre 樣式規格', function() {
            let layersOf = (o) => {
                let map = fakeMap()
                map.on = () => {}
                renderPointSets(map, [{ kid: 'a', visible: true, points: [{ latLng: [23, 121] }] }], computeClusterOpts({ clusterPoints: true, ...o }), { sourceIds: [], layerIds: [] }, { getDisplayOrderByType: () => false }, { src: '', size: [24, 40], key: 'def' })
                let src = map.sources['point-a-src']
                let errs = validateStyleMin({ version: 8, glyphs: 'https://x/{fontstack}/{range}.pbf', sources: { 'point-a-src': { type: 'geojson', data: src.data, cluster: true } }, layers: map.layers })
                return { n: map.layers.filter((l) => l.id.includes('cluster')).length, errs: errs.map((e) => e.message) }
            }
            assert.deepStrictEqual(layersOf({}), { n: 2, errs: [] })
            for (let [key, , good] of NUM_ARRAYS) {
                for (let v of [good.map(String), good.map((g, i) => (i === 0 ? NaN : g)), good.map((g, i) => (i === 1 ? 'abc' : g)), [...good].reverse()]) {
                    assert.deepStrictEqual(layersOf({ [key]: v }), { n: 2, errs: [] }, `${key}=${JSON.stringify(v)}`)
                }
            }
            for (let key of ['clusterPointsLevelFillColors', 'clusterPointsLevelLineColors', 'clusterPointsLevelTextColors']) {
                for (let e of [null, 5, '', {}]) {
                    assert.deepStrictEqual(layersOf({ [key]: ['red', e, 'red'] }), { n: 2, errs: [] }, `${key} 含 ${JSON.stringify(e)}`)
                }
            }
        })

        it('clusterPoints 只認自有之布林', function() {
            assert.strictEqual(computeClusterOpts({ clusterPoints: true }).enabled, true)
            for (let v of ['true', 1, null, undefined]) assert.strictEqual(computeClusterOpts({ clusterPoints: v }).enabled, false, String(v))
            assert.strictEqual(withInherited('clusterPoints', true, () => computeClusterOpts({})).enabled, false)
            assert.strictEqual(computeClusterOpts(throwing('clusterPoints')).enabled, false)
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
                displayOrderByType: true,
                popupPosition: 'top',
                tooltipPosition: 'left',
                projection: '',
            })
        })

        it('其餘各鍵: 有效者照用, 無效者視為未給, 不讀繼承鍵, 讀取拋錯不影響其他鍵', function() {
            for (let [key, def, oks, bads] of [
                ['center', [23.5, 121.1], [[24, 120], [-90, 200]], [null, 'abc', [1], [91, 0], [NaN, 1], ['24', '0x10'], [null, 120], ['', 120], [24, 120, 5]]],
                ['panelBackgroundColor', 'rgba(255,255,255,0.95)', ['red', ''], [null, 5, {}]],
                ['displayOrderByType', true, [false, true], [null, 0, 'false']],
                ['popupPosition', 'top', ['top', 'bottom', 'left', 'right'], [null, 'abc', 'Top', '', 5, ['top']]],
                ['tooltipPosition', 'left', ['top', 'bottom', 'left', 'right'], [null, 'abc', 'Top', '', 5, ['top']]],
                ['projection', '', ['globe', 'mercator'], [null, 'abc', '', 5]],
            ]) {
                for (let v of oks) assert.deepStrictEqual(computeBasicOpt({ [key]: v })[key], v, `${key}=${JSON.stringify(v)}`)
                for (let v of bads) assert.deepStrictEqual(computeBasicOpt({ [key]: v })[key], def, `${key}=${JSON.stringify(v)}`)
                assert.deepStrictEqual(withInherited(key, oks[0], () => computeBasicOpt({}))[key], def, `${key} 繼承`)
                assert.deepStrictEqual(computeBasicOpt(merge({ zoom: 9 }, throwing(key))), { ...computeBasicOpt({}), zoom: 9 }, `${key} 讀取拋錯`)
            }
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
            assert.deepStrictEqual(bm.panelBaseMaps.baseMaps.map((v) => v.url), ['https://x/{z}/{x}/{y}.png']) //底圖清單照用
            assert.deepStrictEqual(computePanelLegends({ panelLegends: { ...p } }).style, { height: '20px', maxWidth: '300px' })
            assert.deepStrictEqual(computePanelLegends({}).style, { maxWidth: '300px' })
            //結果之尺寸鍵: 有效者為數字, 無效者不帶入
            let sizes = (r) => [r.width, r.height, r.maxWidth, r.maxHeight]
            assert.deepStrictEqual(sizes(computePanelItems({ panelItems: { ...p } })), [undefined, 20, undefined, undefined])
            assert.deepStrictEqual(sizes(computePanelLabels({ panelLabels: { ...p } })), [undefined, 20, undefined, undefined])
            assert.deepStrictEqual(sizes(bm.panelBaseMaps), [undefined, 20, undefined, undefined])
            assert.deepStrictEqual(sizes(computePanelLegends({ panelLegends: { ...p } })), [undefined, 20, 300, undefined])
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

        //各面板: opt 之鍵、計算函數、位置預設、顯示預設、其他布林鍵(預設皆 false)、文字鍵與預設
        const PANELS = [
            ['panelBaseMaps', (opt) => computePanelBaseMaps(opt, [], null, null, [], {}).panelBaseMaps, 'topleft', true, ['stopWheel'], {}],
            ['panelCompassRose', (opt) => computePanelCompassRose(opt, ui), 'topright', false, ['withPanel'], { iconSrc: null, iconSrcLight: 'l', iconSrcDark: 'd' }],
            ['panelCompass3d', computePanelCompass3d, 'topright', true, [], {}],
            ['panelLabels', computePanelLabels, 'topright', true, [], { title: '', lng: 'Longitude', lat: 'Latitude', zoom: 'Zoom' }],
            ['panelItems', computePanelItems, 'topleft', true, ['stopWheel'], {}],
            ['panelZoom', computePanelZoom, 'bottomleft', true, [], {}],
            ['panelScale', computePanelScale, 'bottomright', true, [], {}],
            ['panelLegends', computePanelLegends, 'bottomright', true, ['stopWheel'], {}],
        ]
        for (let [name, compute, position, show, bools, texts] of PANELS) {
            it(`${name}: 位置限四角、開關限布林、文字限字串, 其餘取預設; 不讀繼承鍵, 讀取拋錯不影響同面板之其他鍵`, function() {
                let run = (o) => compute({ [name]: o })
                let check = (key, def, oks, bads) => {
                    for (let v of oks) assert.deepStrictEqual(run({ [key]: v })[key], v, `${key}=${JSON.stringify(v)}`)
                    for (let v of bads) assert.deepStrictEqual(run({ [key]: v })[key], def, `${key}=${JSON.stringify(v)}`)
                    assert.deepStrictEqual(run({})[key], def, `${key} 未給`)
                    assert.deepStrictEqual(withInherited(key, oks[0], () => Object.getOwnPropertyDescriptor(run({}), key).value), def, `${key} 繼承`)
                    assert.deepStrictEqual(run(merge({ other: 1 }, throwing(key))), { ...run({}), other: 1 }, `${key} 讀取拋錯`)
                }
                check('position', position, ['topleft', 'topright', 'bottomleft', 'bottomright'], [null, undefined, '', 'center', 'TopLeft', 5, ['topleft']])
                check('show', show, [true, false], [null, undefined, 0, 1, 'false', {}])
                for (let k of bools) check(k, false, [true, false], [null, 1, 'true'])
                for (let k of Object.keys(texts)) check(k, texts[k], ['abc', ''], [null, undefined, 5, {}, ['a']])
                assert.deepStrictEqual(withInherited(name, { show: !show, position: 'bottomright', other: 1 }, () => compute({})), compute({}), '整個面板為繼承鍵')
                assert.deepStrictEqual(compute(throwing(name)), compute({}), '整個面板讀取拋錯')
            })
        }

        it('panelLabels.useItems: 須為陣列, 其餘取預設', function() {
            let run = (v) => computePanelLabels({ panelLabels: { useItems: v } }).useItems
            assert.deepStrictEqual(run(['zoom']), ['zoom'])
            assert.deepStrictEqual(run([]), [])
            for (let v of [null, undefined, 'lng', 5, { 0: 'lng', length: 1 }]) assert.deepStrictEqual(run(v), ['lng', 'lat', 'zoom'], JSON.stringify(v))
        })

        it('panelLabels.useItems: 只收 lng、lat、zoom, 其餘略過; 順序與重複照所給者; 不改寫原陣列', function() {
            let run = (v) => computePanelLabels({ panelLabels: { useItems: v } }).useItems
            for (let [v, exp] of [
                [['zoom', 'lat', 'zoom'], ['zoom', 'lat', 'zoom']],
                [['lat', 'msg', 'title', 'lng'], ['lat', 'lng']],
                [['a', 'Zoom', ' lng', '', null, 5, {}, ['lat']], []],
            ]) {
                let v0 = [...v]
                assert.deepStrictEqual(run(v), exp, JSON.stringify(v))
                assert.deepStrictEqual(v, v0)
            }
        })

        it('panelLabels.type: 限 table、bar, 其餘取 table; 不讀繼承鍵, 讀取拋錯不影響其他鍵', function() {
            let run = (o) => computePanelLabels({ panelLabels: o })
            for (let v of ['table', 'bar']) assert.strictEqual(run({ type: v }).type, v)
            for (let v of [undefined, null, '', 'Bar', ' bar', 'strip', 5, true, {}, ['bar']]) assert.strictEqual(run({ type: v }).type, 'table', JSON.stringify(v))
            assert.strictEqual(withInherited('type', 'bar', () => run({})).type, 'table')
            assert.deepStrictEqual(run(throwing('type')), run({}))
        })

        it('panelLabels.zoomDigits: 限 0 至 5 之整數(可為數字字串), 其餘視為未給; 不讀繼承鍵, 讀取拋錯不影響其他鍵', function() {
            let run = (o) => computePanelLabels({ panelLabels: o })
            for (let [v, exp] of [[0, 0], [2, 2], [5, 5], ['2', 2]]) assert.strictEqual(run({ zoomDigits: v }).zoomDigits, exp, JSON.stringify(v))
            for (let v of [undefined, null, -1, 6, 1.5, NaN, Infinity, '', 'abc', '1.5', true, {}, [2]]) assert.strictEqual(run({ zoomDigits: v }).zoomDigits, null, String(v))
            assert.strictEqual(withInherited('zoomDigits', 2, () => run({})).zoomDigits, null)
            assert.deepStrictEqual(run(throwing('zoomDigits')), run({}))
        })

        it('panelLabels 之四個顏色: 須為有內容之字串, 其餘取預設; 不讀繼承鍵, 讀取拋錯不影響其他鍵', function() {
            let defs = { backgroundColor: 'rgba(17,22,30,0.82)', lineColor: 'rgba(255,255,255,0.12)', textColor: 'rgba(255,255,255,0.88)', textColorSecondary: 'rgba(255,255,255,0.55)' }
            let run = (o) => {
                let r = computePanelLabels({ panelLabels: o })
                return Object.fromEntries(Object.keys(defs).map((k) => [k, Object.hasOwn(r, k) ? r[k] : undefined]))
            }
            assert.deepStrictEqual(run(undefined), defs)
            for (let k of Object.keys(defs)) {
                assert.deepStrictEqual(run({ [k]: 'red' }), { ...defs, [k]: 'red' }, k)
                for (let v of [undefined, null, '', ' ', 5, {}, ['red']]) assert.deepStrictEqual(run({ [k]: v }), defs, `${k}=${JSON.stringify(v)}`)
                assert.deepStrictEqual(withInherited(k, 'red', () => run({})), defs, `${k} 繼承`)
                assert.deepStrictEqual(run(throwing(k)), defs, `${k} 讀取拋錯`)
            }
        })

        let TEXTS = [
            ['panelCompass3d', computePanelCompass3d, { faceNorth: 'Click to face north', reset2d: 'Click to reset 2D north-up view' }],
            ['panelZoom', computePanelZoom, { zoomIn: '放大', zoomOut: '縮小' }],
        ]
        for (let [name, compute, defs] of TEXTS) {
            it(`${name}.text: 各鍵須為有內容之字串, 其餘取預設; 不讀繼承鍵, 讀取拋錯不影響其他鍵`, function() {
                let run = (text) => compute({ [name]: { text } }).text
                for (let v of [undefined, null, '', 5, 'x', []]) assert.deepStrictEqual(run(v), defs, JSON.stringify(v))
                for (let k of Object.keys(defs)) {
                    assert.deepStrictEqual(run({ [k]: '甲' }), { ...defs, [k]: '甲' }, k)
                    for (let v of [undefined, null, '', ' ', 5, {}]) assert.deepStrictEqual(run({ [k]: v }), defs, `${k}=${JSON.stringify(v)}`)
                    assert.deepStrictEqual(withInherited(k, '甲', () => run({})), defs, `${k} 繼承`)
                    assert.deepStrictEqual(run(throwing(k)), defs, `${k} 讀取拋錯`)
                }
                assert.deepStrictEqual(compute({ [name]: throwing('text') }).text, defs)
            })
        }

        it('panelZoom 之五個顏色: 須為有內容之字串, 其餘取預設; 不讀繼承鍵, 讀取拋錯不影響其他鍵', function() {
            let defs = { backgroundColor: 'rgba(255,255,255,0.95)', backgroundColorHover: 'rgba(230,230,230,1)', iconColor: '#000', iconColorHover: '#000', lineColor: '#ccc' }
            let run = (o) => {
                let r = computePanelZoom({ panelZoom: o })
                return Object.fromEntries(Object.keys(defs).map((k) => [k, Object.hasOwn(r, k) ? r[k] : undefined]))
            }
            assert.deepStrictEqual(run(undefined), defs)
            for (let k of Object.keys(defs)) {
                assert.deepStrictEqual(run({ [k]: 'red' }), { ...defs, [k]: 'red' }, k)
                for (let v of [undefined, null, '', ' ', 5, {}, ['red']]) assert.deepStrictEqual(run({ [k]: v }), defs, `${k}=${JSON.stringify(v)}`)
                assert.deepStrictEqual(withInherited(k, 'red', () => run({})), defs, `${k} 繼承`)
                assert.deepStrictEqual(run(throwing(k)), defs, `${k} 讀取拋錯`)
            }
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

        it('funLatLng 收到之視野範圍以目標座標為中心; 傳入之座標不被改寫', function() {
            let got = null
            let latLng = [1, 2]
            let funLatLng = (ll, info) => {
                got = { ll, ...info }
                return ll
            }
            assert.deepStrictEqual(calcPanToCenter(map, latLng, { funLatLng }), [1, 2])
            let { ll, bds, latLngNew, ...box } = got
            assert.deepStrictEqual([ll, ll !== latLng], [[1, 2], true]) //為轉換後之副本, 函數改寫之亦不影響傳入者
            assert.deepStrictEqual([bds.getNorthEast(), latLngNew], [{ lng: 10, lat: 10 }, [1, 2]])
            assert.deepStrictEqual(box, { lngRange: 20, latRange: 20, lngMin: -8, lngMax: 12, latMin: -9, latMax: 11, ratioHorizontal: undefined, ratioVertical: undefined })
            assert.deepStrictEqual([calcPanToCenter(map, latLng, { ratioHorizontal: 0.25, ratioVertical: 0.25 }), latLng], [[3.5, -0.5], [1, 2]])
        })

        it('funLatLng: 不讀繼承鍵; 非函數或讀取拋錯者視為未給', function() {
            let f = () => [9, 9]
            assert.deepStrictEqual(run({ funLatLng: f }), [9, 9])
            assert.deepStrictEqual(withInherited('funLatLng', f, () => run({})), [0, 0])
            assert.deepStrictEqual(run(throwing('funLatLng')), [0, 0])
            assert.deepStrictEqual(run({ funLatLng: 'abc' }), [0, 0])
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

        it('插槽是否有內容(hasPopupSlot): 可縮放外框內之元素與非空白文字算; 外框之把手、空白文字與佔位註解不算, 沒有外框者為否', function() {
            let el = (cls = '') => ({ nodeType: 1, classList: { contains: (c) => c === cls } })
            let text = (v) => ({ nodeType: 3, textContent: v })
            let comment = { nodeType: 8, textContent: 'v-if' }
            let run = (childNodes) => pm.hasPopupSlot({ firstElementChild: { childNodes } })
            assert.deepStrictEqual([[el()], [text('a')], [comment, el('rpf-handle'), el('x')], [text(' '), text(' a ')]].map(run), [true, true, true, true])
            assert.deepStrictEqual([[], [comment], [text(' \n')], [el('rpf-handle'), el('rpf-handle'), text(''), comment]].map(run), [false, false, false, false])
            assert.deepStrictEqual([undefined, null, { firstElementChild: null }].map((v) => pm.hasPopupSlot(v)), [false, false, false])
        })

        //open, 以指定方向與額外偏移開彈窗; 回傳地圖引擎所收之偏移與彈窗記錄
        let open = (dir, anchorOffset, proj = { x: 500, y: 400 }) => {
            globalThis.__popupOpts = made = []
            let popup = pm.createDirectionalPopup({ ...map, project: () => proj }, [0, 0], {}, dir, 5, {}, anchorOffset)
            delete globalThis.__popupOpts
            return { anchor: made[0].anchor, offset: made[0].offset, meta: popup._dirMeta }
        }

        it('anchorOffset 有效者(數字字串轉為數字, 只用前兩個元素)加計於各方向之偏移', function() {
            for (let v of [[3, -7], ['3', '-7'], [3, -7, 'x']]) {
                assert.deepStrictEqual(['top', 'bottom', 'left', 'right'].map((d) => open(d, v).offset), [[3, -12], [3, -2], [-2, -7], [8, -7]], JSON.stringify(v))
                assert.deepStrictEqual(open('top', v).meta.anchorOffset, [3, -7], JSON.stringify(v))
            }
        })

        it('anchorOffset 任一元素無效、長度不足或非陣列者為 [0, 0]', function() {
            for (let [label, v] of badArrays([3, -7], { longer: true })) {
                assert.deepStrictEqual(['top', 'bottom', 'left', 'right'].map((d) => open(d, v).offset), [[0, -5], [0, 5], [-5, 0], [5, 0]], label)
                assert.deepStrictEqual(open('top', v).meta.anchorOffset, [0, 0], label)
            }
        })

        it('超出範圍之判斷以轉換後之偏移計算: 數字字串與數字得同一方向', function() {
            //預估高 160: 上方需 y - 5 + 偏移 - 160 >= 0
            for (let [dy, anchor] of [[-40, 'top'], [40, 'bottom']]) {
                assert.strictEqual(open('top', [0, dy], { x: 500, y: 180 }).anchor, anchor, `${dy}`)
                assert.strictEqual(open('top', ['0', String(dy)], { x: 500, y: 180 }).anchor, anchor, `'${dy}'`)
            }
        })
    })

    describe('圖標註冊之內容比對(registerIconImage)', function() {
        let pm = null
        let g0 = {}
        let imgs = []
        before(async function() {
            pm = await loadWithStubs('src/js/popupManager.mjs', { 'maplibre-gl': 'export class Popup {}' }, 'unit-numOpts')
            g0 = { Image: globalThis.Image, document: globalThis.document }
            globalThis.Image = class {
                constructor() {
                    imgs.push(this)
                }
            }
            globalThis.document = { createElement: () => ({ getContext: () => ({ drawImage() {}, getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) }) }) }
        })
        beforeEach(function() {
            imgs = []
        })
        after(function() {
            for (let [k, v] of Object.entries(g0)) {
                if (v === undefined) delete globalThis[k]
                else globalThis[k] = v
            }
        })
        let iconMap = () => {
            let icons = {}
            return {
                style: {},
                icons,
                hasImage: (k) => Object.hasOwn(icons, k),
                addImage: (k, v) => {
                    icons[k] = v
                },
                removeImage: (k) => {
                    delete icons[k]
                },
            }
        }
        //長度與頭尾各 64 字相同而只有中段不同之兩份圖
        let src = (c) => `data:image/png;base64,${'A'.repeat(100)}${c}${'B'.repeat(100)}`

        it('等長而只有中段不同者視為不同內容: 載入並換上新圖', async function() {
            let map = iconMap()
            let p1 = pm.registerIconImage(map, 'k', src('x'), 2, 2)
            imgs[0].onload()
            await p1
            let first = map.icons.k
            let p2 = pm.registerIconImage(map, 'k', src('y'), 2, 2)
            assert.strictEqual(imgs.length, 2)
            assert.strictEqual(imgs[1].src, src('y'))
            imgs[1].onload()
            await p2
            assert.notStrictEqual(map.icons.k, first)
        })

        it('同內容同尺寸不重複載入(載入中者共用同一次); 尺寸不同者重新載入', async function() {
            let map = iconMap()
            let p1 = pm.registerIconImage(map, 'k', src('x'), 2, 2)
            let p2 = pm.registerIconImage(map, 'k', src('x'), 2, 2)
            assert.strictEqual(imgs.length, 1)
            imgs[0].onload()
            await Promise.all([p1, p2])
            await pm.registerIconImage(map, 'k', src('x'), 2, 2)
            assert.strictEqual(imgs.length, 1)
            let p3 = pm.registerIconImage(map, 'k', src('x'), 2, 3)
            assert.strictEqual(imgs.length, 2)
            imgs[1].onload()
            await p3
            assert.deepStrictEqual([map.icons.k.width, map.icons.k.height], [2, 3])
            let p4 = pm.registerIconImage(map, 'k', src('x'), 3, 3)
            assert.strictEqual(imgs.length, 3)
            imgs[2].onload()
            await p4
            assert.deepStrictEqual([map.icons.k.width, map.icons.k.height], [3, 3])
        })

        it('載入中又換內容: 較舊者較晚完成亦不覆寫; 每鍵只留最新一筆載入中者, 換回原內容者重新載入', async function() {
            let map = iconMap()
            let ps = [pm.registerIconImage(map, 'k', src('x'), 2, 2), pm.registerIconImage(map, 'k', src('y'), 3, 3)]
            imgs[1].onload()
            imgs[0].onload()
            await Promise.all(ps)
            assert.strictEqual(map.icons.k.width, 3)

            ps = [pm.registerIconImage(map, 'j', src('x'), 2, 2), pm.registerIconImage(map, 'j', src('y'), 3, 3), pm.registerIconImage(map, 'j', src('x'), 2, 2)]
            assert.deepStrictEqual(imgs.slice(2).map((img) => img.src), ['', '', src('x')]) //被取代者中止載入
            imgs[4].onload()
            await ps[2]
            assert.strictEqual(map.icons.j.width, 2)
            imgs[3].onload()
            imgs[2].onerror() //中止者由瀏覽器通知
            await Promise.all(ps)
            assert.strictEqual(map.icons.j.width, 2)
        })

        it('連續換 1,000 種內容: 載入中者恆為一筆, 最後之圖登錄後為 0 筆; 全部等候者皆結束', async function() {
            let map = iconMap()
            let ps = []
            for (let i = 0; i < 1000; i++) {
                ps.push(pm.registerIconImage(map, 'k', src(`n${i}`), 2, 2 + i))
                assert.strictEqual(Object.keys(map.__wmlgvIconPending).length, 1)
            }
            assert.deepStrictEqual([imgs.length, imgs.filter((img) => img.src !== '').length], [1000, 1])
            for (let img of [...imgs].reverse()) img.onload()
            await Promise.all(ps)
            assert.deepStrictEqual([map.icons.k.height, Object.keys(map.__wmlgvIconPending)], [1001, []])
        })

        it('不同識別鍵互不影響; 載入失敗者仍結束, 其後可重新載入', async function() {
            let map = iconMap()
            let pa = pm.registerIconImage(map, 'a', src('x'), 2, 2)
            let pb = pm.registerIconImage(map, 'b', src('x'), 2, 2)
            assert.strictEqual(imgs.length, 2)
            imgs[0].onerror()
            imgs[1].onload()
            await Promise.all([pa, pb])
            assert.deepStrictEqual(Object.keys(map.icons), ['b'])
            let pc = pm.registerIconImage(map, 'a', src('x'), 2, 2)
            assert.strictEqual(imgs.length, 3)
            imgs[2].onload()
            await pc
            assert.deepStrictEqual(Object.keys(map.icons).sort(), ['a', 'b'])
        })

        it('回傳之 Promise 於圖片登錄後才完成: 載入中之同內容得同一個 Promise; 被他內容取代者於其載入結束時完成, 其間不影響新者; 已登錄者亦回 Promise', async function() {
            let map = iconMap()
            let done = []
            let p1 = pm.registerIconImage(map, 'k', src('x'), 2, 2)
            assert.strictEqual(pm.registerIconImage(map, 'k', src('x'), 2, 2), p1)
            let p2 = pm.registerIconImage(map, 'k', src('y'), 3, 3)
            assert.notStrictEqual(p2, p1)
            assert.strictEqual(pm.registerIconImage(map, 'k', src('y'), 3, 3), p2)
            p1.then(() => done.push(1))
            p2.then(() => done.push(2))
            imgs[0].onerror()
            await p1
            assert.deepStrictEqual([done, Object.keys(map.icons)], [[1], []])
            assert.strictEqual(pm.registerIconImage(map, 'k', src('y'), 3, 3), p2)
            imgs[1].onload()
            await p2
            assert.deepStrictEqual([map.icons.k.width, imgs.length], [3, 2])
            assert.ok(pm.registerIconImage(map, 'k', src('y'), 3, 3) instanceof Promise)
            assert.strictEqual(imgs.length, 2)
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

        //地形與陰影之來源: 圖磚邊長下限 16 為 MapLibre 之限制(小於者建立來源即拋錯)
        for (let [name, sid] of [['terrainSource', 'terrain-src'], ['hillshadeSource', 'terrain-hillshade-src']]) {
            describe(name, function() {
                let demOf = (o) => {
                    let map = fakeMap()
                    applyTerrain(map, { terrainSource: { url: 'https://t/{z}/{x}/{y}.png' }, hillshadeSource: { url: 'https://h/{z}/{x}/{y}.png' }, [name]: merge({ url: 'https://s/{z}/{x}/{y}.png' }, o) }, [])
                    return map.sources[sid]
                }
                checkKey({ key: 'tileSize', run: (o) => demOf(o).tileSize, def: 256, ok: [[16, 16], [256, 256], ['512', 512], [' 512 ', 512]], bad: [15, '15', 15.999, 0, -256] })
                it('encoding: 只認 terrarium 與 mapbox, 其餘取預設 terrarium; 不讀繼承鍵, 讀取拋錯視為未給', function() {
                    assert.strictEqual(demOf({ encoding: 'mapbox' }).encoding, 'mapbox')
                    assert.strictEqual(demOf({ encoding: 'terrarium' }).encoding, 'terrarium')
                    for (let v of [undefined, null, '', 'Mapbox', 'custom', 'abc', 5, ['mapbox'], {}]) assert.strictEqual(demOf({ encoding: v }).encoding, 'terrarium', JSON.stringify(v))
                    assert.strictEqual(withInherited('encoding', 'mapbox', () => demOf({})).encoding, 'terrarium')
                    assert.strictEqual(demOf(throwing('encoding')).encoding, 'terrarium')
                })
                it('網址與來源標示取自該來源自己之設定', function() {
                    let r = demOf({ attribution: 'ATT' })
                    assert.deepStrictEqual([r.tiles, r.attribution], [['https://s/{z}/{x}/{y}.png'], 'ATT'])
                    assert.strictEqual(Object.hasOwn(demOf({}), 'attribution'), false)
                })
            })
        }

        it('layerType: 只認 fill、line、fill-extrusion, 其餘取預設 fill; 建立、透明度提交、預覽與更新四處一致', function() {
            let run = (v) => {
                let map = fakeMap()
                let bms = [{ name: 'v', type: 'vector', url: 'https://x/tj.json', layer: 'b', layerType: v, colorShade: '', visible: true, opacity: 0.5 }]
                applyBaseMaps(map, bms)
                let props = [() => setOverlayOpacity(map, bms, 0, 0.4), () => previewOverlayOpacity(map, bms, 'v', 0.3), () => updateBaseMapPaint(map, bms, 0)].map((f) => {
                    map.paints.length = 0
                    f()
                    return map.paints[map.paints.length - 1].prop
                })
                return [map.layers[0].type, ...props]
            }
            for (let v of ['fill', 'line', 'fill-extrusion']) assert.deepStrictEqual(run(v), [v, `${v}-opacity`, `${v}-opacity`, `${v}-opacity`], v)
            for (let v of [undefined, null, '', 'raster', 'symbol', 'Fill', 5, ['line'], {}]) assert.deepStrictEqual(run(v), ['fill', 'fill-opacity', 'fill-opacity', 'fill-opacity'], JSON.stringify(v))
        })

        it('底圖條目之欄位給錯以致無法加入者: 只略過該條目並警告一次, 其他底圖照常加入', function() {
            let good = { name: 'g', url: 'https://g/{z}/{x}/{y}.png', colorShade: 'light', visible: true }
            for (let bad of [
                { name: 'b' }, //缺 url
                { name: 'b', url: 5 },
                { name: Symbol('b'), url: null },
                { name: 'b', type: 'wms', url: 'https://b/wms', layers: Symbol('b') },
            ]) {
                let map = fakeMap()
                let msgs = captureWarn(() => applyBaseMaps(map, [{ colorShade: 'light', visible: true, ...bad }, good]))
                assert.deepStrictEqual(Object.values(map.sources).map((s) => s.tiles[0]), [good.url])
                assert.deepStrictEqual(map.layers.length, 1)
                assert.strictEqual(msgs.length, 1)
                assert.ok(msgs[0].startsWith('[basemapManager] baseMaps[0]'), msgs[0])
            }
        })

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

        it('legendTextFormater 回傳之 low、up、delimiter 各須為字串或有限數, 缺漏或其他者用未經該函數時之文字', function() {
            let textOf = (r) => {
                let [e] = buildContourLegend(data, { legendNumDig: 1, legendTextFormater: () => r })
                return [e.low, e.up, e.delimiter]
            }
            assert.deepStrictEqual(textOf({ low: 'a', up: 'b', delimiter: '~' }), ['a', 'b', '~'])
            assert.deepStrictEqual(textOf({ low: 0, up: '', delimiter: '' }), [0, '', ''])
            assert.deepStrictEqual(textOf({ low: 'a' }), ['a', '2.3', '-'])
            for (let v of [undefined, null, 'abc', 5, {}, [], { low: null, up: undefined, delimiter: null }, { low: {}, up: [], delimiter: true }, { low: NaN, up: Infinity, delimiter: () => {} }]) {
                assert.deepStrictEqual(textOf(v), ['1.2', '2.3', '-'], JSON.stringify(v))
            }
        })

        it('legendTextFormater 收到取位後之 low、up、全部色帶之範圍與序號', function() {
            let ranges = [{ low: 1.23, up: 2.34 }, { low: 2.34, up: 3.45 }]
            let got = []
            buildContourLegend({ polygonSets: ranges.map((range) => ({ range, color: 'red' })) }, {
                legendNumDig: 1,
                legendTextFormater: (p) => {
                    got.push(p)
                    return p
                },
            })
            assert.deepStrictEqual(got, [{ low: '1.2', up: '2.3', legends: ranges, index: 0 }, { low: '2.3', up: '3.5', legends: ranges, index: 1 }])
        })
    })

    describe('等值線之色階(gradient)', function() {
        let points = [[23, 120, 0], [23, 121, 10], [24, 120, 20], [24, 121, 80], [23.5, 120.5, 40]]
        let render = (gradients, o) => {
            let map = fakeMap()
            map.on = () => {}
            map.addSource = (id, spec) => {
                map.sources[id] = spec
            }
            let sets = gradients.map((gradient) => ({ visible: true, points, gradient, lineColor: '', lineColorHover: '', changeStyleWhenHover: false, ...o }))
            renderContourSets(map, sets, { sourceIds: [], layerIds: [] }, { getDisplayOrderByType: () => false })
            return sets.map((s) => (s.legend || []).map((e) => e.color))
        }

        it('可解析且涵蓋 0 與 1 者照用; 其餘改用預設色, 不影響其他集合', function() {
            let [def, gray, mid] = render([undefined, { 0: '#fff', 1: '#000' }, { 0: '#fff', 0.5: '#f00', 1: '#000' }])
            assert.ok(def.length > 2)
            //圖例由大到小, 首尾即色階之兩端
            for (let v of [gray, mid]) assert.deepStrictEqual([v[0], v[v.length - 1]], ['rgba(0, 0, 0, 1)', 'rgba(255, 255, 255, 1)'])
            assert.notDeepStrictEqual(mid, gray)
            for (let v of [null, 5, 'red', [], {}, { 0: 'zzz', 1: 'yyy' }, { 0: 5, 1: 6 }, { 0: '#fff', 1: 'zzz' }, { 0: null }, { 0: 'red' }, { 0: 'red', 0.5: 'blue' }, { 0.5: 'red', 1: 'blue' },
                { start: 'red', 1: 'blue' }, { 0: 'red', x: 'green', 1: 'blue' }, { 0: 'red', 1: 'blue', 2: 'green' }, { '-1': 'green', '0': 'red', '1': 'blue' }, { '0': 'red', '': 'green', '1': 'blue' }, { 0: 'red', NaN: 'green', 1: 'blue' }]) {
                assert.deepStrictEqual(render([v, { 0: '#fff', 1: '#000' }]), [def, gray], JSON.stringify(v))
            }
        })

        it('getColor 收到各色帶之色階色、序號、總數與該色帶, 其回傳之顏色即為所用', function() {
            let [exp] = render([undefined])
            let got = []
            let getColor = (p) => {
                got.push(p)
                return `rgb(${p.k}, 0, 0)`
            }
            let [colors] = render([undefined], { getColor })
            let n = exp.length - 1
            assert.deepStrictEqual(got.map((p) => [p.k, p.n, p.defaultColor]), [...exp].reverse().map((c, k) => [k, n, c]))
            assert.ok(got.every((p, k) => p.polygonSet.range.low < p.polygonSet.range.up && (k === 0 || p.polygonSet.range.low > got[k - 1].polygonSet.range.low)))
            assert.deepStrictEqual(colors, exp.map((_, i) => `rgb(${n - i}, 0, 0)`))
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
            assert.deepStrictEqual(computePanelCompass3d({}), { show: true, position: 'topright', size: 44, text: { faceNorth: 'Click to face north', reset2d: 'Click to reset 2D north-up view' } })
            assert.deepStrictEqual([computePanelLegends({}).maxWidth, computePanelItems({}).position], [300, 'topleft'])
        })

        it('面板尺寸樣式只寫大於等於 0 之有效數字(單位 px)', function() {
            for (let [name, fun] of [['panelLabels', computePanelLabels], ['panelItems', computePanelItems], ['panelLegends', computePanelLegends]]) {
                let p = fun({ [name]: { width: -1, height: '0x10', maxWidth: '12', maxHeight: 0 } }).style
                assert.deepStrictEqual([p.width, p.height, p.maxWidth, p.maxHeight], [undefined, undefined, '12px', '0px'], name)
            }
        })
    })

    describe('讀取次數(R21: 一次計算每鍵只讀一次)', function() {

        //counted, 各鍵改為計次之存取器; 回傳 [物件, 各鍵次數]
        let counted = (o) => {
            let n = {}
            let r = {}
            Object.keys(o).forEach((k) => {
                n[k] = 0
                Object.defineProperty(r, k, {
                    enumerable: true,
                    get() {
                        n[k]++
                        return o[k]
                    }
                })
            })
            return [r, n]
        }

        it('各面板: 面板本身與其內各鍵皆只讀一次, 第二次讀取才拋錯者仍得第一次之值', function() {
            let size = { width: 1, maxWidth: 2, height: 3, maxHeight: 4 }
            for (let [name, fun, keys] of [
                ['panelBaseMaps', (o) => computePanelBaseMaps(o, [], null, null, [], {}).panelBaseMaps, { show: true, position: 'topleft', ...size, baseMaps: [{ url: 'u' }], terrainMap: {}, 自訂: 1 }],
                ['panelCompassRose', (o) => computePanelCompassRose(o, {}), { show: true, position: 'topleft', size: 5, 自訂: 1 }],
                ['panelCompass3d', computePanelCompass3d, { show: true, position: 'topleft', size: 5, 自訂: 1 }],
                ['panelLabels', computePanelLabels, { show: true, type: 'bar', position: 'topleft', ...size, title: 'x', lng: 'x', zoomDigits: 2, useItems: ['lat'], backgroundColor: 'red', lineColor: 'red', textColor: 'red', textColorSecondary: 'red', 自訂: 1 }],
                ['panelItems', computePanelItems, { show: true, position: 'topleft', ...size, 自訂: 1 }],
                ['panelZoom', computePanelZoom, { show: true, position: 'topleft', backgroundColor: 'red', iconColor: 'red', lineColor: 'red', 自訂: 1 }],
                ['panelScale', computePanelScale, { show: true, position: 'topleft', 自訂: 1 }],
                ['panelLegends', computePanelLegends, { show: true, position: 'topleft', ...size, 自訂: 1 }],
            ]) {
                let [panel, n] = counted(keys)
                let [opt, m] = counted({ [name]: panel })
                let r = fun(opt)
                assert.deepStrictEqual(n, Object.fromEntries(Object.keys(keys).map((k) => [k, 1])), name)
                assert.deepStrictEqual(m, { [name]: 1 }, name)
                for (let k of Object.keys(keys)) if (!['baseMaps', 'terrainMap'].includes(k)) assert.deepStrictEqual(r[k], keys[k], `${name}.${k}`)
            }
        })

        it('底圖條目: 各鍵一次計算只讀一次', function() {
            let bm = { name: 'g', url: 'https://g/{z}/{x}/{y}.png', colorShade: '', visible: true, 自訂: 1 }
            let [entry, n] = counted(bm)
            let r = computePanelBaseMaps({ panelBaseMaps: { baseMaps: [entry] } }, [], null, null, [], {})
            assert.deepStrictEqual([r.panelBaseMaps.baseMaps, n], [[bm], Object.fromEntries(Object.keys(bm).map((k) => [k, 1]))])
        })

        it('點: 圓點只讀圓點之鍵, 圖標點只讀圖標之鍵, 各一次', function() {
            let all = { size: 6, radius: 7, fillColor: 'red', lineColor: 'blue', lineWidth: 2, iconSrc: 'data:x', iconSize: [1, 2], iconAnchor: [0, 0], popupAnchor: [1, 1], tooltipAnchor: [2, 2] }
            let st = readPointSet({})
            let run = (type, key) => {
                let [pt, n] = counted({ type, ...all })
                let r = readPointDraw(pt, st, key)
                return [r, Object.keys(n).filter((k) => n[k] === 1), Object.values(n).every((v) => v <= 1)]
            }
            assert.deepStrictEqual(run('circle'), [{ type: 'circle', radius: 6, fillColor: 'red', lineColor: 'blue', lineWidth: 2 }, ['type', 'size', 'fillColor', 'lineColor', 'lineWidth'], true])
            assert.deepStrictEqual(run('circle', 'radius'), [{ type: 'circle', radius: 7, fillColor: 'red', lineColor: 'blue', lineWidth: 2 }, ['type', 'radius', 'fillColor', 'lineColor', 'lineWidth'], true])
            assert.deepStrictEqual(run('icon'), [
                { type: 'icon', isOwnSrc: true, iconSrc: 'data:x', iconSize: [1, 2], iconAnchor: [0, 0], popupAnchor: [1, 1], tooltipAnchor: [2, 2] },
                ['type', 'iconSrc', 'iconSize', 'iconAnchor', 'popupAnchor', 'tooltipAnchor'], true])
        })

        it('getPointDraws: 正規化時已記下者直接取用, 未記下者當場判定(半徑取 radius); 非陣列者為空', function() {
            let st = readPointSet({ size: 9 })
            let [pt, n] = counted({ type: 'circle', radius: 7, size: 6 })
            let points = [pt]
            let draws = [readPointDraw(pt, st)]
            keepPointDraws(points, draws)
            assert.strictEqual(getPointDraws(points, st), draws)
            assert.deepStrictEqual([draws[0].radius, n.type], [6, 1])
            assert.deepStrictEqual(getPointDraws([{ radius: 7, size: 6 }, null, {}], st).map((d) => d.radius), [7, 9, 9])
            for (let v of [null, undefined, 'ab', { length: 1 }]) assert.deepStrictEqual(getPointDraws(v, st), [])
        })

        it('繪製端用正規化已記下之值, 不再讀取點之外觀各鍵', function() {
            let map = fakeMap()
            map.on = () => {}
            let [pt, n] = counted({ latLng: [23, 121], type: 'circle', radius: 7, fillColor: 'red', lineColor: 'blue', lineWidth: 2 })
            let points = [pt]
            keepPointDraws(points, [{ type: 'circle', radius: 3, fillColor: 'a', lineColor: 'b', lineWidth: 4 }])
            renderPointSets(map, [{ kid: 'k', visible: true, points }], computeClusterOpts({ clusterPoints: false }), { sourceIds: [], layerIds: [] }, { getDisplayOrderByType: () => false }, {})
            let p = map.sources['point-k-src'].data.features[0].properties
            assert.deepStrictEqual([p._radius, p._fillColor, p._lineColor, p._lineWidth], [3, 'a', 'b', 4])
            assert.deepStrictEqual([n.type, n.radius, n.fillColor, n.lineColor, n.lineWidth], [0, 0, 0, 0, 0])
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

        it('繪製之半徑取正規化所得之 radius, 不取使用端之 size', function() {
            let map = render([{ kid: 'a', visible: true, size: 14, points: [{ latLng: [23, 121], size: 3, radius: 7 }] }])
            assert.strictEqual(map.sources['point-a-src'].data.features[0].properties._radius, 7)
        })

        it('預設圖標以呼叫端所給之識別鍵、圖片與尺寸登錄, 同一輪只登錄一次', function() {
            let calls = []
            let registerIcon = (...a) => {
                calls.push(a)
                return Promise.resolve()
            }
            let map = fakeMap()
            map.on = () => {}
            renderPointSets(map, [{ kid: 'a', visible: true, type: 'icon', points: [{ latLng: [23, 121] }, { latLng: [23, 122] }] }], { enabled: false }, { sourceIds: [], layerIds: [] }, { registerIcon, getDisplayOrderByType: () => false }, { src: 'data:d', size: [24, 40], key: 'def' })
            assert.deepStrictEqual(calls, [['def', 'data:d', 24, 40]])
        })

        it('圖標載入期間地圖已銷毀(map.style 不存在): 不再操作地圖, 不產生未處理之拒絕', async function() {
            let lost = []
            let onLost = (err) => lost.push(err.message)
            process.on('unhandledRejection', onLost)
            try {
                let map = fakeMap()
                map.on = () => {}
                let done = null
                let registerIcon = () => new Promise((resolve) => {
                    done = resolve
                })
                renderPointSets(map, [{ kid: 'a', visible: true, type: 'icon', points: [{ latLng: [23, 121] }] }], { enabled: false }, { sourceIds: [], layerIds: [] }, { registerIcon, getDisplayOrderByType: () => false }, { src: 'data:d', size: [24, 40], key: 'def' })
                let n = 0
                map.style = undefined
                map.getSource = () => {
                    n++
                    throw new TypeError('style is undefined') //地圖引擎於銷毀後之行為
                }
                done()
                await new Promise((resolve) => setTimeout(resolve, 20)) //觀察窗: 未處理之拒絕於微任務之後才回報
                assert.deepStrictEqual([n, lost], [0, []])
            }
            finally {
                process.off('unhandledRejection', onLost)
            }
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
        let oneOf = (...vs) => `one of ${vs.map((v) => `'${v}'`).join(', ')}`

        it('集合、彈窗與等值線之數值鍵', function() {
            expectWarn(() => readLegendNumDig(bad('legendNumDig')), 'legendNumDig', 'an integer from 0 to 100')
            expectWarn(() => readSetNums(bad('order'), 3), 'order', 'a finite number')
            expectWarn(() => readSetNums(bad('lineWidth'), 3), 'lineWidth', 'a non-negative number')
            for (let [key, desc] of [['title', 'a non-empty string'], ['msg', 'a non-empty string'], ['visible', 'a boolean']]) {
                expectWarn(() => readSetBase({ debug: true, [key]: 5 }, false), key, desc)
            }
            for (let [key, desc] of [['size', 'a non-negative number'], ['lineWidth', 'a non-negative number']]) {
                expectWarn(() => readPointSet(bad(key)), key, desc)
                expectWarn(() => readPointCircle(optReader(bad(key)), readPointSet({})), key, desc)
            }
            for (let [key, desc] of [['iconSize', 'an array of 2 positive numbers'], ['iconAnchor', 'an array of 2 finite numbers']]) {
                expectWarn(() => readPointSet(bad(key)), key, desc)
                expectWarn(() => readPointIcon(optReader(bad(key)), readPointSet({})), key, desc)
            }
            for (let key of ['popupAnchor', 'tooltipAnchor']) {
                expectWarn(() => readPointSet(bad(key)), key, 'an array of 2 finite numbers')
            }
            for (let key of ['fillColor', 'lineColor', 'iconSrc']) {
                expectWarn(() => readPointSet({ debug: true, [key]: 5 }), key, 'a non-empty string')
            }
            expectWarn(() => readPointSet(bad('type')), 'type', oneOf('circle', 'icon'))
            expectWarn(() => readGradient(bad('gradient')), 'gradient', 'an object of parsable colors covering 0 to 1')
            expectWarn(() => readImageSetNums(bad('order')), 'order', 'a finite number')
            for (let [key, desc] of [['order', 'a finite number'], ['lineWidth', 'a non-negative number'], ['fillOpacity', 'a number from 0 to 1'], ['lineWidthHover', 'a non-negative number'], ['fillOpacityHover', 'a number from 0 to 1']]) {
                expectWarn(() => readContourNums(bad(key)), key, desc)
            }
            expectWarn(() => readPopupSizes(bad('minWidth')), 'minWidth', 'a non-negative number')
            expectWarn(() => buildContourLegend({ polygonSets: [{ range: { low: 1, up: 2 }, color: 'red' }] }, { legendTextFormater: () => ({ debug: true, low: { a: SECRET } }) }), 'low', 'a string or a finite number')
        })

        it('type 之警告與 wsemi 讀取器之列舉讀取(rd.enum)所得者相同, 含實際採用之預設', function() {
            let msgs = warnsOf(() => readPointType(optReader(bad('type')), 'icon'))
            assert.strictEqual(msgs.length, 1)
            assert.ok(msgs[0].includes('using default \'icon\''), msgs[0])
            assert.deepStrictEqual(msgs, warnsOf(() => optReader(bad('type')).enum('type', 'icon', ['circle', 'icon'])))
        })

        it('定長陣列: 其一元素無效亦警告; 全部有效者不警告', function() {
            expectWarn(() => readPointSet({ debug: true, iconSize: [20, SECRET] }), 'iconSize', 'an array of 2 positive numbers')
            expectWarn(() => computeClusterOpts({ debug: true, clusterPointsLevelValues: [100, 10] }), 'clusterPointsLevelValues', 'an array of 2 strictly increasing numbers')
            assert.deepStrictEqual(warnsOf(() => {
                readPointSet({ debug: true, iconSize: [20, '30'], iconAnchor: [0, -1], popupAnchor: [1, 2, 3], tooltipAnchor: ['1', 2] })
                computeClusterOpts({ debug: true, clusterPointsLevelValues: [5, 50], clusterPointsLevelRadius: ['1', 2, 3], clusterPointsLevelFillColors: ['red', 'red', 'red'] })
                computeBasicOpt({ debug: true, center: [24, 121] })
            }), [])
        })

        it('底圖、地形、面板、叢集、縮放與平移之數值鍵', function() {
            expectWarn(() => getBaseMapOpacity(bad('opacity', { type: 'raster' })), 'opacity', 'a number')
            let terrain = (key) => {
                let map = fakeMap()
                applyTerrain(map, bad(key, { terrainSource: { url: 'https://t/{z}/{x}/{y}.png' }, hillshadeSource: { url: 'https://t/{z}/{x}/{y}.png' } }), [])
            }
            expectWarn(() => terrain('exaggeration'), 'exaggeration', 'a non-negative number')
            expectWarn(() => terrain('hillshadeExaggeration'), 'hillshadeExaggeration', 'a number from 0 to 1')
            for (let [key, desc] of [['tileSize', 'a number of at least 16'], ['encoding', oneOf('terrarium', 'mapbox')]]) {
                expectWarn(() => applyTerrain(fakeMap(), { terrainSource: bad(key, { url: 'https://t/{z}/{x}/{y}.png' }) }, []), key, desc)
            }
            expectWarn(() => applyBaseMaps(fakeMap(), [bad('layerType', { type: 'vector', url: 'https://t/v.json', name: 'v', colorShade: '' })]), 'layerType', oneOf('fill', 'line', 'fill-extrusion'))
            expectWarn(() => computePanelLabels({ panelLabels: bad('position') }), 'position', oneOf('topleft', 'topright', 'bottomleft', 'bottomright'))
            expectWarn(() => computePanelLabels({ panelLabels: bad('show') }), 'show', 'a boolean')
            expectWarn(() => computePanelLabels({ panelLabels: bad('type') }), 'type', oneOf('table', 'bar'))
            expectWarn(() => computePanelLabels({ panelLabels: bad('zoomDigits') }), 'zoomDigits', 'an integer from 0 to 5')
            expectWarn(() => computePanelLabels({ panelLabels: { debug: true, title: 5 } }), 'title', 'a string')
            expectWarn(() => computePanelLabels({ panelLabels: bad('useItems') }), 'useItems', 'an array')
            for (let [d1, d2, num] of [[true, undefined, 1], [undefined, true, 1], [true, true, 1], [undefined, undefined, 0]]) { //opt 或面板設定之 debug
                let run = (useItems) => () => computePanelLabels({ debug: d1, panelLabels: { debug: d2, useItems } })
                if (num) expectWarn(run(['lng', SECRET]), 'useItems', 'an array of \'lng\', \'lat\', \'zoom\'')
                assert.strictEqual(warnsOf(run(['lng', SECRET])).length, num, `${d1} ${d2}`)
                assert.deepStrictEqual(warnsOf(run(['lng', 'lng'])), [], '全部有效者不警告')
            }
            expectWarn(() => computeBasicOpt({ debug: true, panelBackgroundColor: 5 }), 'panelBackgroundColor', 'a string')
            for (let [key, desc] of [
                ['clusterPointsLevelValues', 'an array of 2 strictly increasing numbers'],
                ['clusterPointsLevelRadius', 'an array of 3 non-negative numbers'],
                ['clusterPointsLevelLineWidths', 'an array of 3 non-negative numbers'],
                ['clusterPointsLevelTextSizes', 'an array of 3 non-negative numbers'],
                ['clusterPointsLevelFillColors', 'an array of 3 non-empty strings'],
                ['clusterPointsLevelLineColors', 'an array of 3 non-empty strings'],
                ['clusterPointsLevelTextColors', 'an array of 3 non-empty strings'],
                ['clusterPoints', 'a boolean'],
            ]) {
                expectWarn(() => computeClusterOpts(bad(key)), key, desc)
            }
            for (let [key, desc] of [['displayOrderByType', 'a boolean'], ['popupPosition', oneOf('top', 'bottom', 'left', 'right')], ['projection', oneOf('globe', 'mercator')], ['center', 'an array of 2 finite numbers with latitude from -90 to 90']]) {
                expectWarn(() => computeBasicOpt(bad(key)), key, desc)
            }
            expectWarn(() => computePanelCompass3d({ panelCompass3d: bad('size') }), 'size', 'a non-negative number')
            expectWarn(() => computePanelItems({ panelItems: bad('width') }), 'width', 'a non-negative number')
            expectWarn(() => computeClusterOpts(bad('clusterPointsRadius')), 'clusterPointsRadius', 'a number greater than 0')
            expectWarn(() => computeClusterOpts(bad('clusterPointsMaxZoom')), 'clusterPointsMaxZoom', 'a number from 0 to 24')
            expectWarn(() => computeClusterOpts(bad('clusterPointsLevelNum')), 'clusterPointsLevelNum', 'an integer from 1 to 16')
            expectWarn(() => computeZoomRange(bad('minZoom')), 'minZoom', 'a number')
            expectWarn(() => computeBasicOpt(bad('zoom')), 'zoom', 'a number')
            let map = { getBounds: () => ({ getNorthEast: () => ({ lat: 24, lng: 122 }), getSouthWest: () => ({ lat: 23, lng: 121 }) }) }
            expectWarn(() => calcPanToCenter(map, [23.5, 121.5], bad('ratioHorizontal')), 'ratioHorizontal', 'a number')
            expectWarn(() => calcPanToCenter(map, [23.5, 121.5], bad('ratioVertical')), 'ratioVertical', 'a number')
            expectWarn(() => calcPanToCenter(map, [23.5, 121.5], bad('funLatLng')), 'funLatLng', 'a function')
        })
    })

})
