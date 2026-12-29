// unit: 元件(src/components/WMaplibreglVue.vue)之數值設定——computed popupResizeCfg、各集合之正規化、底圖透明度寫回 opt、
// setOverlayOpacity 方法、changeOpt 之層級寫回。元件原始碼原樣載入(只換掉子元件與 css 匯入), 以假 vm 呼叫其方法
//
// 規格句出自同檔之 @vue-prop(各鍵之範圍與無效時取預設)與 README
import assert from 'assert'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import { computeClusterOpts } from '../src/js/configProcessor.mjs'
import { getPointDraws, readPointSet } from '../src/js/numOpts.mjs'
import { createPoseEcho } from '../src/js/poseEcho.mjs'
import { findPointById } from '../src/js/publicApi.mjs'
import { loadWithStubs, removeTmp } from './tools/loadWithStubs.mjs'
import { guardNet } from './tools/nodeNetGuard.mjs'
import { BAD, badArrays, merge, checkKey } from './tools/numCases.mjs'


describe('unit-componentNums', function() {
    let C = null
    let net = null
    let box = globalThis.__componentNums = { popups: [], icons: [] } //彈窗與圖標註冊之樁記錄於此

    before(async function() {
        net = guardNet()
        C = (await loadWithStubs('src/components/WMaplibreglVue.vue', {
            './CmpPopupResizable.vue': 'export default {}',
            'maplibre-gl/dist/maplibre-gl.css': null,
            '../js/popupManager.mjs': `let box = globalThis.__componentNums
                export const createDirectionalPopup = (map, lngLat, el, position, gap, opts, anchor) => { let p = { position, gap, anchor, removed: false }; box.popups.push(p); return { remove() { p.removed = true } } }
                export const recheckSinglePopupDir = (map, p) => p
                export const hasPopupSlot = (el) => !!el
                export const registerIconImage = (map, key, src, w, h) => { box.icons.push({ key, src, w, h }); return Promise.resolve() }`,
        }, 'unit-componentNums')).default
    })

    afterEach(function() {
        net.assertNone()
    })

    after(function() {
        net.undo()
        delete globalThis.__componentNums
        removeTmp('unit-componentNums')
    })

    //normalize, 取得元件各型別 changeXxxSets 交給 processSetsChange 之正規化函數並執行; opt 供點擊函數之取用
    function normalize(method, sets, opt = {}) {
        let cap = null
        let vm = {
            opt,
            processSetsChange: (o) => {
                cap = o
            },
        }
        vm.normalizeContourSets = (s) => C.methods.normalizeContourSets.call(vm, s)
        C.methods[method].call(vm)
        return cap.normalize(sets)
    }

    describe('popup 可調整大小之尺寸', function() {
        for (let [key, def] of [['minWidth', 200], ['minHeight', 200], ['width', 400], ['height', 300]]) {
            checkKey({
                key,
                run: (o) => C.computed.popupResizeCfg.call({ opt: { popupResize: o } })[key],
                def,
                ok: [[0, 0], [500, 500], ['250', 250], [1.5, 1.5]],
                bad: [-1, '-2'],
            })
        }

        it('可否調整與調整方向: resizable 限布林 true, resizeModes 限有元素之陣列; 類別實例者各鍵視為未給', function() {
            let run = (v) => {
                let r = C.computed.popupResizeCfg.call({ opt: { popupResize: v } })
                return [r.resizable, r.resizeModes, r.width]
            }
            let all = ['top', 'bottom', 'left', 'right', 'top-left', 'top-right', 'bottom-left', 'bottom-right']
            let modes = ['top']
            assert.deepStrictEqual(run({ resizable: true, resizeModes: modes, width: 5 }), [true, ['top'], 5])
            assert.notStrictEqual(run({ resizeModes: modes })[1], modes)
            for (let v of ['true', 1, null, {}]) assert.deepStrictEqual(run({ resizable: v, resizeModes: v }), [false, all, 400], JSON.stringify(v))
            assert.deepStrictEqual(run({ resizeModes: [] }), [false, all, 400])
            class R {
                constructor() {
                    Object.assign(this, { resizable: true, resizeModes: modes, width: 5 })
                }
            }
            assert.deepStrictEqual(run(new R()), [false, all, 400])
        })

        it('popupResize 為 null 或非物件時各尺寸取預設', function() {
            for (let v of [null, 'x', 5, undefined]) {
                let r = C.computed.popupResizeCfg.call({ opt: { popupResize: v } })
                assert.deepStrictEqual([r.minWidth, r.minHeight, r.width, r.height, r.resizable], [200, 200, 400, 300, false], `popupResize=${String(v)}`)
            }
        })
    })

    describe('各集合之正規化', function() {

        for (let [method, defLw] of [['changePolylineSets', 3], ['changePolygonSets', 3], ['changeGeojsonSets', 3]]) {
            describe(method, function() {
                checkKey({ key: 'order', accessor: false, run: (o) => normalize(method, [merge({}, o)])[0].order, def: null, ok: [[0, 0], [-2, -2], [1.5, 1.5], ['3', 3]] })
                checkKey({ key: 'lineWidth', accessor: false, run: (o) => normalize(method, [merge({}, o)])[0].lineWidth, def: defLw, ok: [[0, 0], [2.5, 2.5], ['4', 4]], bad: [-1, '-1'] })
            })
        }

        describe('changePointSets', function() {
            let pt = () => ({ latLng: [23, 121] })
            checkKey({ key: 'order', accessor: false, run: (o) => normalize('changePointSets', [merge({ points: [pt()] }, o)])[0].order, def: null, ok: [[0, 0], [-2, -2], ['3', 3]] })
            checkKey({ key: 'lineWidth', accessor: false, run: (o) => normalize('changePointSets', [merge({ points: [pt()] }, o)])[0].points[0].lineWidth, def: 1, ok: [[2, 2], [2.5, 2.5], ['4', 4]], bad: [-1] })

            describe('集合自身之 lineWidth(點擊回呼與插槽之 pointSet)', function() {
                checkKey({ key: 'lineWidth', accessor: false, run: (o) => normalize('changePointSets', [merge({ points: [pt()] }, o)])[0].lineWidth, def: 1, ok: [[0, 0], [2.5, 2.5], ['5', 5]], bad: [-1, '-1', 'abc'] })
            })

            it('點之 lineWidth 覆寫集合值; 無效或 0 者沿用集合值', function() {
                let run = (v) => normalize('changePointSets', [{ lineWidth: '5', points: [{ ...pt(), lineWidth: v }] }])[0].points[0].lineWidth
                assert.strictEqual(run(2), 2)
                assert.strictEqual(run('2.5'), 2.5)
                assert.strictEqual(run(0), 5) //修前即沿用集合值
                for (let [label, v] of [...BAD, ['-1', -1]]) {
                    assert.strictEqual(run(v), 5, `點 lineWidth=${label}`)
                }
            })

            it('集合線寬為 0 時點之線寬為 0', function() {
                assert.strictEqual(normalize('changePointSets', [{ lineWidth: 0, points: [pt()] }])[0].points[0].lineWidth, 0)
            })
        })

        describe('同一正規化內之其他欄位(數值改寫不得改變沿用與預設)', function() {
            let pt = () => ({ latLng: [23, 121] })

            it('visible 為布林者沿用, 其餘取預設(影像集合預設 false, 其他 true)', function() {
                for (let [method, def] of [['changePointSets', true], ['changePolylineSets', true], ['changePolygonSets', true], ['changeGeojsonSets', true], ['changeImageSets', false]]) {
                    let run = (o) => normalize(method, [method === 'changePointSets' ? { points: [pt()], ...o } : { ...o }])[0].visible
                    assert.strictEqual(run({}), def, `${method} 未給`)
                    assert.strictEqual(run({ visible: !def }), !def, `${method} 布林`)
                    assert.strictEqual(run({ visible: 'false' }), def, `${method} 非布林`)
                }
            })

            it('點: id 依集合 key 與序號, 樣式未給者沿用集合值(集合亦未給取預設), 給了者覆寫, 其餘欄位保留', function() {
                let fc = () => {}
                let [a, b] = normalize('changePointSets', [
                    { key: 'k1', size: 14, fillColor: 'red', lineColor: 'blue', points: [{ ...pt(), extra: 'e' }, { ...pt(), size: 6, fillColor: 'green', lineColor: 'black' }] },
                    { points: [pt()] },
                ], { pointSetsClick: fc })
                let pick = (p) => [p.id, p.radius, p.fillColor, p.lineColor, p.funSetsClick, p.extra]
                assert.deepStrictEqual(pick(a.points[0]), ['pointSet-k-k1-point-0', 14, 'red', 'blue', fc, 'e'])
                assert.deepStrictEqual(pick(a.points[1]), ['pointSet-k-k1-point-1', 6, 'green', 'black', fc, undefined])
                assert.deepStrictEqual(pick(b.points[0]), ['pointSet-1-point-0', 10, 'rgba(0,150,255,0.65)', 'rgba(255,255,255,1)', fc, undefined])
                assert.deepStrictEqual([a.id, a.kid, a.funSetsClick, b.id, b.kid], ['pointSet-k-k1', 'k-k1', fc, 'pointSet-1', '1'])
                assert.deepStrictEqual(a.points[0].latLng, [23, 121])
            })

            it('折線、多邊形、GeoJSON: id 依序號, 線色與填色沿用或取預設, 點擊函數取自 opt', function() {
                let fc = () => {}
                for (let [method, prefix, optKey, fill] of [['changePolylineSets', 'polylineSet', 'polylineSetsClick', false], ['changePolygonSets', 'polygonSet', 'polygonSetsClick', true], ['changeGeojsonSets', 'geojsonSet', 'geojsonSetsClick', true]]) {
                    let [a, b] = normalize(method, [{ lineColor: 'red', fillColor: 'green', extra: 'e' }, {}], { [optKey]: fc })
                    assert.deepStrictEqual([a.id, b.id], [`${prefix}-0`, `${prefix}-1`], method)
                    assert.deepStrictEqual([a.lineColor, b.lineColor, a.extra, a.funSetsClick, b.funSetsClick], ['red', 'rgba(0,150,255,1)', 'e', fc, fc], method)
                    if (fill) {
                        assert.deepStrictEqual([a.fillColor, b.fillColor], ['green', 'rgba(0,150,255,0.25)'], method)
                    }
                }
            })

            it('顏色: 空字串、只含空白、非字串者取預設(等值線之線色預設為空字串, 移入時之線色預設同線色)', function() {
                for (let v of ['', ' ', 5, null, {}, ['red']]) {
                    for (let method of ['changePolylineSets', 'changePolygonSets', 'changeGeojsonSets']) {
                        let [s] = normalize(method, [{ lineColor: v, fillColor: v }])
                        assert.strictEqual(s.lineColor, 'rgba(0,150,255,1)', `${method} lineColor=${JSON.stringify(v)}`)
                        if (method !== 'changePolylineSets') assert.strictEqual(s.fillColor, 'rgba(0,150,255,0.25)', `${method} fillColor=${JSON.stringify(v)}`)
                    }
                    let hover = (o) => normalize('changeContourSets', [o]).map((s) => [s.lineColor, s.lineColorHover])[0]
                    assert.deepStrictEqual(hover({ lineColor: v }), ['', ''], JSON.stringify(v))
                    assert.deepStrictEqual(hover({ lineColor: 'red', lineColorHover: v }), ['red', 'red'], JSON.stringify(v))
                    assert.deepStrictEqual(hover({ lineColor: v, lineColorHover: 'red' }), ['', 'red'], JSON.stringify(v))
                }
            })

            it('等值線之開關與函數: 型別不符者取預設', function() {
                let f = () => {}
                let pick = (o) => normalize('changeContourSets', [o]).map((s) => [s.changeStyleWhenHover, s.legendTextFormater, s.legendTextExtra])[0]
                assert.deepStrictEqual(pick({ changeStyleWhenHover: false, legendTextFormater: f, legendTextExtra: f }), [false, f, f])
                for (let v of [undefined, null, 'false', 0, {}]) assert.deepStrictEqual(pick({ changeStyleWhenHover: v, legendTextFormater: v, legendTextExtra: v }), [true, null, null], JSON.stringify(v))
            })

            it('點擊函數: 非函數者為 null', function() {
                for (let [method, key] of [['changePointSets', 'pointSetsClick'], ['changePolylineSets', 'polylineSetsClick'], ['changePolygonSets', 'polygonSetsClick'], ['changeGeojsonSets', 'geojsonSetsClick'], ['changeContourSets', 'contourSetsClick']]) {
                    for (let v of [undefined, null, 'f', {}, true]) assert.strictEqual(normalize(method, [{}], { [key]: v })[0].funSetsClick, null, `${key}=${JSON.stringify(v)}`)
                }
            })

            it('點之 title、msg: 有內容之字串照用, 其餘為空字串', function() {
                let ps = normalize('changePointSets', [{ points: [{ latLng: [23, 121], title: 't', msg: 'm' }, { latLng: [23, 121], title: 5, msg: null }, [23, 121]] }])[0].points
                assert.deepStrictEqual(ps.map((p) => [p.title, p.msg]), [['t', 'm'], ['', ''], ['', '']])
            })

            it('點與折線之座標逐層凍結(免 Vue 逐一觀察), 多邊形者不凍結(閉合時須可寫入)', function() {
                let ll = () => [[23, 121], [24, 121], [24, 122]]
                let isFrozen = (v) => [v, v[0], v[2]].map(Object.isFrozen)
                let ps = normalize('changePointSets', [{ points: [{ latLng: [23, 121], info: { a: [1] } }] }])[0].points
                assert.deepStrictEqual([ps, ps[0], ps[0].latLng, ps[0].info, ps[0].info.a].map(Object.isFrozen), [true, true, true, true, true])
                assert.deepStrictEqual(normalize('changePolylineSets', [{ latLngs: ll() }, { latLngs: ll() }]).map((v) => isFrozen(v.latLngs)), [[true, true, true], [true, true, true]])
                assert.deepStrictEqual(isFrozen(normalize('changePolygonSets', [{ latLngs: ll() }])[0].latLngs), [false, false, false])
            })

            it('點之繪製值於正規化時判定一次並記下, 繪製端取得者為同一份(R21)', function() {
                let ps = normalize('changePointSets', [{ size: 14, points: [{ latLng: [23, 121], size: '6' }, [23, 121]] }])[0]
                let draws = getPointDraws(ps.points, readPointSet({}))
                assert.deepStrictEqual(draws.map((d) => [d.type, d.radius]), [['circle', 6], ['circle', 14]])
                assert.strictEqual(getPointDraws(ps.points, readPointSet({})), draws)
            })

            it('點擊函數: opt.debug 為 true 而給非函數者警告一次, 內含鍵名與種類描述', function() {
                for (let [method, key] of [['changePointSets', 'pointSetsClick'], ['changePolylineSets', 'polylineSetsClick'], ['changePolygonSets', 'polygonSetsClick'], ['changeGeojsonSets', 'geojsonSetsClick'], ['changeContourSets', 'contourSetsClick']]) {
                    let msgs = []
                    let warn0 = console.warn
                    console.warn = (...args) => msgs.push(args.map(String).join(' '))
                    getOptReader.resetWarned() //同一鍵每個行程只警告一次
                    try {
                        normalize(method, [{}], { debug: true, [key]: 5 })
                    }
                    finally {
                        console.warn = warn0
                    }
                    assert.ok(msgs.length === 1 && msgs[0].includes(`opt.${key}:`) && msgs[0].includes('must be a function,'), JSON.stringify(msgs))
                }
            })

            it('等值線集合: debug 為 true 而開關、圖例函數無效者各警告一次, 內含鍵名與種類描述', function() {
                for (let [key, desc] of [['changeStyleWhenHover', 'a boolean'], ['legendTextFormater', 'a function'], ['legendTextExtra', 'a function']]) {
                    let msgs = []
                    let warn0 = console.warn
                    console.warn = (...args) => msgs.push(args.map(String).join(' '))
                    getOptReader.resetWarned() //同一鍵每個行程只警告一次
                    try {
                        normalize('changeContourSets', [{ points: [[1, 1, 1]], debug: true, [key]: 5 }])
                    }
                    finally {
                        console.warn = warn0
                    }
                    assert.ok(msgs.length === 1 && msgs[0].includes(`opt.${key}:`) && msgs[0].includes(`must be ${desc},`), JSON.stringify(msgs))
                }
            })

            it('類別實例之集合: 六型之設定鍵皆視為未給, 圖形資料與自訂欄位保留', function() {
                class Row {
                    constructor(o) {
                        Object.assign(this, o)
                    }
                }
                let f = () => {}
                let settings = {
                    key: 'k',
                    title: 't',
                    msg: 'm',
                    order: 3,
                    visible: 'x',
                    lineColor: 'red',
                    lineWidth: 9,
                    fillColor: 'red',
                    opacity: 0.1,
                    type: 'icon',
                    size: 99,
                    iconSrc: 'data:x',
                    iconSize: [1, 1],
                    iconAnchor: [0, 0],
                    popupAnchor: [1, 1],
                    tooltipAnchor: [1, 1],
                    legendMsg: 'x',
                    thresholds: [1],
                    gradient: { 0: 'red', 1: 'blue' },
                    getColor: f,
                    fillOpacity: 0.9,
                    lineColorHover: 'red',
                    lineWidthHover: 9,
                    fillOpacityHover: 0.9,
                    changeStyleWhenHover: false,
                    legendNumDig: 2,
                    legendTextFormater: f,
                    legendTextExtra: f,
                    polygonClipOuter: [1],
                    polygonsClipInner: [1],
                    polygonsContainInner: [1]
                }
                for (let [method, data] of [['changePointSets', { points: [pt()] }], ['changePolylineSets', { latLngs: [[1, 1], [2, 2]] }], ['changePolygonSets', { latLngs: [[1, 1], [2, 2], [1, 2]] }], ['changeGeojsonSets', { geojson: { type: 'Point', coordinates: [0, 0] } }], ['changeImageSets', { image: { url: 'u' } }], ['changeContourSets', { points: [[1, 1, 1]] }]]) {
                    let want = normalize(method, [{ ...data, 自訂: 'c' }])
                    assert.strictEqual(want[0].自訂, 'c', `${method} 一般物件之自訂欄位`)
                    let given = normalize(method, [{ ...data, title: 't', msg: 'm', visible: true }])[0]
                    assert.deepStrictEqual([given.title, given.msg, given.visible], ['t', 'm', true], method)
                    for (let v of [undefined, null, 5, '']) {
                        let none = normalize(method, [{ ...data, title: v, msg: v }])[0]
                        assert.deepStrictEqual([none.title, none.msg], ['', ''], `${method} ${v}`)
                    }
                    assert.deepStrictEqual(normalize(method, [new Row({ ...settings, ...data, 自訂: 'c' })]), want, method)
                }
            })

            it('影像: id 與 kid 依集合 key 或序號', function() {
                let [a, b] = normalize('changeImageSets', [{ key: 'k1' }, {}])
                assert.deepStrictEqual([a.id, a.kid, b.id, b.kid], ['imageSet-k-k1', 'k-k1', 'imageSet-1', '1'])
            })
        })

        describe('changeImageSets', function() {
            checkKey({ key: 'order', accessor: false, run: (o) => normalize('changeImageSets', [merge({}, o)])[0].order, def: null, ok: [[0, 0], [-2, -2], ['3', 3]] })
            checkKey({ key: 'opacity', accessor: false, run: (o) => normalize('changeImageSets', [merge({}, o)])[0].opacity, def: 1, ok: [[0, 0], [0.4, 0.4], ['0.4', 0.4], [1.5, 1], [-1, 0]] })
        })

        describe('changeContourSets', function() {
            let run = (key) => (o) => normalize('changeContourSets', [merge({}, o)])[0][key]
            checkKey({ key: 'order', accessor: false, run: run('order'), def: null, ok: [[0, 0], [-2, -2], ['3', 3]] })
            checkKey({ key: 'lineWidth', accessor: false, run: run('lineWidth'), def: 1, ok: [[0, 0], ['4', 4], [2.5, 2.5]], bad: [-1] })
            checkKey({ key: 'fillOpacity', accessor: false, run: run('fillOpacity'), def: 0.2, ok: [[0, 0], [1, 1], ['0.5', 0.5]], bad: [-0.1, 1.1, '1.5'] })
            checkKey({ key: 'lineWidthHover', accessor: false, run: run('lineWidthHover'), def: 3, ok: [[0, 0], ['4', 4], [2.5, 2.5]], bad: [-1] })
            checkKey({ key: 'fillOpacityHover', accessor: false, run: run('fillOpacityHover'), def: 0.5, ok: [[0, 0], [1, 1], ['0.7', 0.7]], bad: [-0.1, 1.1] })
            checkKey({ key: 'legendNumDig', accessor: false, run: run('legendNumDig'), def: null, ok: [[0, 0], [100, 100], ['2', 2]], bad: [-1, 1.5, 101] })

            it('未給任何數值時之正規化結果不變', function() {
                let [r] = normalize('changeContourSets', [{}])
                assert.deepStrictEqual(
                    [r.lineWidth, r.fillOpacity, r.lineWidthHover, r.fillOpacityHover, r.legendNumDig, r.order, r.visible],
                    [1, 0.2, 3, 0.5, null, null, false],
                )
            })

            it('gradient 給了而無法解析者警告一次並指出第幾組; 未給或可解析者不警告', function() {
                let warnsOf = (gradient) => {
                    let msgs = []
                    let warn0 = console.warn
                    console.warn = (...args) => msgs.push(args.map(String).join(' '))
                    try {
                        normalize('changeContourSets', [{}, { gradient }])
                    }
                    finally {
                        console.warn = warn0
                    }
                    return msgs
                }
                for (let v of ['abc', 5, {}, { 0: 'red' }, { 0: 'zzz', 1: 'red' }]) {
                    assert.deepStrictEqual(warnsOf(v), ['[WMaplibreglVue] contourSets[1].gradient 無法解析, 改用預設色階'], JSON.stringify(v))
                }
                for (let v of [undefined, null, { 0: 'red', 1: 'blue' }]) assert.deepStrictEqual(warnsOf(v), [], JSON.stringify(v))
            })
        })

    })

    //點圖層之完整路徑: 正規化 → renderPointSets(原樣) → 地圖事件 → 彈窗與提示之錨點; 只有地圖、彈窗建立與圖片註冊為替身
    describe('點之大小、圖標與錨點(正規化、繪製、彈窗三處一致)', function() {
        const LL = [23, 121]
        const POP_DEF = [0, -40] //預設圖標寬 24 高 40, 彈窗與提示位於其頂端
        let doc0 = globalThis.document

        before(function() {
            globalThis.document = { createElement: () => ({ style: {} }) }
        })

        after(function() {
            if (doc0 === undefined) delete globalThis.document
            else globalThis.document = doc0
        })

        function fakePointMap() {
            let sources = {}
            let layers = {}
            let events = []
            return {
                style: {},
                sources,
                layers,
                events,
                getStyle: () => ({ layers: Object.values(layers), sources }),
                getSource: (id) => sources[id],
                getLayer: (id) => layers[id],
                addSource: (id, spec) => {
                    let setData = (data) => {
                        sources[id].data = data
                    }
                    sources[id] = { ...spec, setData }
                },
                addLayer: (l) => {
                    layers[l.id] = l
                },
                setLayoutProperty: (id, k, v) => {
                    layers[id].layout[k] = v
                },
                on: (...a) => events.push(a),
                getCanvas: () => ({ style: {} }),
            }
        }

        //draw, 把 pointSets 原件放入 opt, 由元件自其複製起走完整路徑; 回傳各點之繪製屬性與圖標偏移, 以及點擊、移入、popupPoint 所得之彈窗參數
        async function draw(sets, opt = {}) {
            box.popups = []
            box.icons = []
            let map = fakePointMap()
            let inner = { innerHTML: 'x' }
            let vm = {
                opt: { ...opt, pointSets: sets },
                map: null, //正規化後才給, 使繪圖只由下方呼叫一次
                trackedSourceIds: [],
                trackedLayerIds: [],
                clusterOpts: computeClusterOpts({}),
                displayOrderByType: false,
                popupPosition: 'top',
                tooltipPosition: 'left',
                $refs: { refPointPopupInner: inner, refPointTooltip: inner },
                $nextTick: (f) => f(),
                closeAllPopupsIfOnlyone: C.methods.closeAllPopupsIfOnlyone,
                hideFeatureTooltip() {},
                scheduleRaiseFeatureLayers() {},
                changeItemsDebounce() {},
                processSetsChange: C.methods.processSetsChange,
            }
            C.methods.changePointSets.call(vm)
            vm.map = map
            C.methods.renderPointSets.call(vm)
            await new Promise((resolve) => setImmediate(resolve)) //圖標載入(替身)完成後才加入圖層
            let feat = (kps, kpt) => map.sources[`point-${vm.pointSets[kps].kid}-src`].data.features.find((f) => f.properties._kpt === kpt)
            let last = (n0) => {
                assert.strictEqual(box.popups.length, n0 + 1, '應恰開一個彈窗')
                return box.popups[n0]
            }
            return {
                vm,
                map,
                icons: box.icons,
                point: (kps = 0, kpt = 0) => vm.pointSets[kps].points[kpt],
                props: (kps = 0, kpt = 0) => feat(kps, kpt).properties,
                //icon-offset 為 literal, 或依 _kpt 之 match
                offset: (kps = 0, kpt = 0) => {
                    let e = map.layers[`point-${vm.pointSets[kps].kid}-symbol`].layout['icon-offset']
                    if (e[0] === 'literal') return e[1]
                    let i = e.indexOf(kpt, 2)
                    return e[i + 1][1]
                },
                click: (kps = 0, kpt = 0) => {
                    let n0 = box.popups.length
                    let f = feat(kps, kpt)
                    let lid = `point-${vm.pointSets[kps].kid}-${f.properties._ptype === 'circle' ? 'circle' : 'symbol'}`
                    map.events.find(([t, l]) => t === 'click' && l === lid)[2]({ features: [f] })
                    return last(n0).anchor
                },
                enter: (kps = 0, kpt = 0) => {
                    let n0 = box.popups.length
                    let f = feat(kps, kpt)
                    let lid = `point-${vm.pointSets[kps].kid}-${f.properties._ptype === 'circle' ? 'circle' : 'symbol'}`
                    map.__wmlgvHoverManager.regs[lid].onEnter({ features: [f] })
                    return last(n0).anchor
                },
                popupPoint: (point) => {
                    let n0 = box.popups.length
                    C.methods.popupPoint.call(vm, { point })
                    return last(n0).gap
                },
            }
        }
        let one = (set, pt) => draw([{ ...set, points: [{ latLng: LL, ...pt }] }])
        let eq = (a, b, label) => assert.deepStrictEqual(a.map((v) => (v === 0 ? 0 : v)), b, label) //-0 與 0 為同一位置

        describe('圓點半徑', function() {
            let radius = (set, pt) => normalize('changePointSets', [{ ...set, points: [{ latLng: LL, ...pt }] }])[0].points[0].radius
            checkKey({ key: 'size', accessor: false, run: (o) => normalize('changePointSets', [merge({ points: [{ latLng: LL }] }, o)])[0].points[0].radius, def: 10, ok: [[0, 0], [6, 6], [18, 18], ['12', 12], [1.5, 1.5]], bad: [-5, '-1'] })
            checkKey({ key: 'size', accessor: false, run: (o) => normalize('changePointSets', [{ size: 14, points: [merge({ latLng: LL }, o)] }])[0].points[0].radius, def: 14, ok: [[6, 6], [18, 18], ['12', 12], [1.5, 1.5]], bad: [0, '0', -5, '-1'] })

            it('集合與點皆無效時為 10; 集合為 0 時點未給者為 0', function() {
                assert.strictEqual(radius({ size: 'abc' }, { size: NaN }), 10)
                assert.strictEqual(radius({ size: 0 }, {}), 0)
                assert.strictEqual(radius({ size: 0 }, { size: 0 }), 0)
            })

            it('繪出之半徑、彈窗錨點與 popupPoint 之間距皆為同一數值', async function() {
                for (let [set, pt, r] of [[{ size: null }, {}, 10], [{ size: '12' }, {}, 12], [{ size: -5 }, {}, 10], [{ size: 14 }, { size: 'abc' }, 14], [{ size: 14 }, { size: '6' }, 6], [{ size: 0 }, {}, 0], [{}, {}, 10]]) {
                    let label = JSON.stringify([set, pt])
                    let d = await one(set, pt)
                    assert.strictEqual(d.props()._radius, r, `${label} 半徑`)
                    eq(d.click(), [0, 0 - r], `${label} 彈窗`)
                    eq(d.enter(), [0, 0], `${label} 提示`)
                    assert.strictEqual(d.popupPoint({ id: d.point().id, latLng: LL }), r, `${label} popupPoint`)
                }
            })

            it('popupPoint 給不在清單之點: 該物件之 radius 有效者照用, 其餘為 10; 型別無效者當作圓點, 圖標點為 5', async function() {
                let d = await one({ size: 14 }, {})
                for (let [radius, exp] of [[7, 7], ['12', 12], [0, 10], [-3, 10], ...BAD.map(([, v]) => [v, 10])]) {
                    assert.strictEqual(d.popupPoint({ id: 'x', latLng: LL, radius }), exp, String(radius))
                }
                assert.strictEqual(d.popupPoint({ id: 'x', latLng: LL, radius: 7, type: 'abc' }), 7)
                assert.strictEqual(d.popupPoint({ id: 'x', latLng: LL, radius: 7, type: 'icon' }), 5)
            })

            it('popupPoint 之點未給 id 或給空字串者: 一律顯示所給之點, 不取清單內之點(其 id 可為空字串); 給有內容之 id 者照舊取清單內之點', async function() {
                let d = await draw([{ points: [{ id: '', latLng: LL, title: '清單甲' }, { id: 'b', latLng: LL, title: '清單乙' }] }])
                for (let id of ['', undefined, null]) {
                    d.popupPoint({ id, latLng: LL, title: '所給' })
                    assert.deepStrictEqual([d.vm.activePoint.title, d.vm.popupText.title, d.vm.featurePopupOwner], ['所給', '所給', ''], String(id))
                }
                d.popupPoint({ latLng: LL, title: '所給' })
                assert.strictEqual(d.vm.activePoint.title, '所給')
                d.popupPoint({ id: 'b', latLng: LL, title: '所給' })
                assert.deepStrictEqual([d.vm.activePoint.title, d.vm.popupText.title, d.vm.featurePopupOwner], ['清單乙', '清單乙', 'pointSets.k:0'])
            })

            it('findPointById: 未給、空字串或 null 者視為查無, 不取同樣沒有 id 之點; 有內容者回傳該點、所屬集合與索引', function() {
                let ids = ['', undefined, null]
                let pss = [{ points: [] }, { points: [...ids, 'b'].map((id) => ({ id })) }]
                for (let id of [...ids, 'x']) {
                    assert.deepStrictEqual(findPointById(pss, id), { foundPt: null, foundPs: null, foundPsIndex: -1 }, String(id))
                }
                assert.deepStrictEqual(findPointById(pss, 'b'), { foundPt: { id: 'b' }, foundPs: pss[1], foundPsIndex: 1 })
            })

            it('popupPoint 給清單內未給型別之點: 型別繼承集合, 圖標之間距為 5', async function() {
                let d = await one({ type: 'icon' }, {})
                assert.strictEqual(d.popupPoint({ id: d.point().id, latLng: LL }), 5)
            })
        })

        describe('型別與顏色', function() {
            const BAD_TEXTS = [undefined, null, '', ' ', 5, true, {}, [], ['red']]

            it('type 只認 circle 與 icon: 點無效者繼承集合, 集合無效者為圓點', async function() {
                for (let v of ['abc', 'Circle', '', 5, null, {}, ['icon']]) {
                    let label = JSON.stringify(v)
                    assert.strictEqual((await one({ type: v }, {})).props()._ptype, 'circle', `集合 ${label}`)
                    assert.strictEqual((await one({ type: 'icon' }, { type: v })).props()._ptype, 'icon', `點 ${label}`)
                    assert.strictEqual((await one({ type: v }, { type: 'icon' })).props()._ptype, 'icon', `集合 ${label} 而點有效`)
                }
            })

            it('fillColor、lineColor 須為有內容之字串: 點無效者繼承集合, 集合無效者取預設; 繪製與點擊所收者相同', async function() {
                for (let [key, prop, def] of [['fillColor', '_fillColor', 'rgba(0,150,255,0.65)'], ['lineColor', '_lineColor', 'rgba(255,255,255,1)']]) {
                    for (let v of BAD_TEXTS) {
                        let label = `${key}=${JSON.stringify(v)}`
                        let a = await one({ [key]: v }, {})
                        assert.deepStrictEqual([a.props()[prop], a.point()[key]], [def, def], `集合 ${label}`)
                        let b = await one({ [key]: 'red' }, { [key]: v })
                        assert.deepStrictEqual([b.props()[prop], b.point()[key]], ['red', 'red'], `點 ${label}`)
                    }
                    let c = await one({ [key]: 'red' }, { [key]: 'blue' })
                    assert.deepStrictEqual([c.props()[prop], c.point()[key]], ['blue', 'blue'], key)
                }
            })
        })

        describe('圖標尺寸與錨點', function() {
            const SET = { type: 'icon', iconSrc: 'data:set', iconSize: [20, 30], iconAnchor: [10, 30] }

            it('有效值照用: 登錄之寬高、圖標偏移與彈窗位置皆以同一組整數計算; 小數四捨五入且至少為 1', async function() {
                for (let [iconSize, iconAnchor, wh, off] of [
                    [[38, 95], [22, 94], [38, 95], [-3, -46.5]],
                    [[24, 24], [12, 12], [24, 24], [0, 0]],
                    [[30, 30], [15, 15], [30, 30], [0, 0]],
                    [['20', '30'], ['10', '30'], [20, 30], [0, -15]],
                    [[20.4, 30.6], [10, 31], [20, 31], [0, -15.5]],
                    [[0.2, 0.3], [0, 0], [1, 1], [0.5, 0.5]],
                    [[20, 30], [-5, 0], [20, 30], [15, 15]],
                ]) {
                    let label = JSON.stringify([iconSize, iconAnchor])
                    let d = await one({ ...SET, iconSize, iconAnchor }, {})
                    assert.deepStrictEqual([d.icons[0].w, d.icons[0].h], wh, `${label} 登錄尺寸`)
                    assert.deepStrictEqual(d.offset(), off, `${label} 偏移`)
                    eq(d.click(), [0, 0 - wh[1]], `${label} 彈窗`)
                    eq(d.enter(), [0, 0 - wh[1]], `${label} 提示`)
                }
            })

            it('集合之 iconSize 任一元素無效或長度不為 2: 整組取預設 [25,41]', async function() {
                for (let [label, v] of badArrays([20, 30], { bads: [0, -1] })) {
                    let d = await one({ ...SET, iconSize: v }, {})
                    assert.deepStrictEqual([d.icons[0].w, d.icons[0].h, ...d.offset()], [25, 41, 2.5, -9.5], label)
                    eq(d.click(), [0, -41], label)
                }
            })

            it('集合之 iconAnchor 未給、任一元素無效或長度不為 2: 顯示預設圖標, 彈窗與提示在其頂端', async function() {
                for (let [label, v] of [['未給', undefined], ...badArrays([10, 30])]) {
                    let d = await one({ ...SET, iconAnchor: v }, {})
                    assert.deepStrictEqual([d.props()._iconKey, d.icons[0].w, d.icons[0].h], ['point-icon-default', 24, 40], label)
                    assert.deepStrictEqual(d.offset(), [0, -20], label)
                    eq(d.click(), POP_DEF, label)
                    eq(d.enter(), POP_DEF, label)
                }
            })

            it('點之 iconSize、iconAnchor、iconSrc 無效者整組沿用集合, 與未給時完全相同', async function() {
                let base = await one(SET, {})
                let look = (d) => [d.icons, d.props(), d.offset(), d.click(), d.enter()]
                let exp = look(base)
                for (let [key, bads] of [['iconSize', badArrays([20, 30], { bads: [0, -1] })], ['iconAnchor', badArrays([10, 30])], ['iconSrc', [['空字串', ''], ['空白', ' '], ['數字', 5], ['物件', {}]]]]) {
                    for (let [label, v] of bads) {
                        assert.deepStrictEqual(look(await one(SET, { [key]: v })), exp, `${key} ${label}`)
                    }
                }
            })

            it('點自給圖標者用自己之圖片與尺寸', async function() {
                let d = await one(SET, { iconSrc: 'data:pt', iconSize: ['40', 60], iconAnchor: [20, 60] })
                assert.deepStrictEqual(d.icons.map((v) => [v.src, v.w, v.h]), [['data:pt', 40, 60]])
                assert.deepStrictEqual(d.offset(), [0, -30])
                eq(d.click(), [0, -60])
            })

            it('點只給尺寸而沿用集合之圖片: 以點之尺寸另行登錄, 兩種尺寸不互相覆寫, 相同尺寸者共用', async function() {
                let big = { latLng: LL, iconSize: [40, 60], iconAnchor: [20, 60] }
                let d = await draw([{ ...SET, points: [{ latLng: LL }, big, { ...big }, { latLng: LL, iconSize: ['20', 30] }] }])
                assert.deepStrictEqual(d.icons.map((v) => [v.src, v.w, v.h]).sort(), [['data:set', 20, 30], ['data:set', 40, 60]])
                let sizeOf = (kpt) => {
                    let i = d.icons.find((v) => v.key === d.props(0, kpt)._iconKey)
                    return [i.w, i.h]
                }
                assert.deepStrictEqual([0, 1, 2, 3].map(sizeOf), [[20, 30], [40, 60], [40, 60], [20, 30]])
                assert.deepStrictEqual([0, 1, 2, 3].map((k) => d.offset(0, k)), [[0, -15], [0, -30], [0, -30], [0, -15]])
                eq(d.click(0, 1), [0, -60])
                assert.strictEqual(d.props(0, 0)._iconKey, 'point-icon-ps-0') //沿用集合尺寸者, 圖片識別鍵不變
            })

            it('多組多點: 每點所指之圖片與尺寸皆為自己應有者, 不同組、不同點、不同尺寸各自登錄', async function() {
                let sized = (iconSize) => ({ latLng: LL, iconSize })
                let setOf = (key) => ({ ...SET, key, iconSrc: `data:${key}`, points: [{ latLng: LL, iconSrc: `data:${key}0` }, { latLng: LL, iconSrc: `data:${key}1` }, sized([10, 20]), sized([15, 20]), sized([10, 25]), { latLng: LL }] })
                let d = await draw([setOf('a'), setOf('b')])
                for (let [kps, key] of ['a', 'b'].entries()) {
                    let iconsOf = (kpt) => d.icons.filter((v) => v.key === d.props(kps, kpt)._iconKey).map((v) => [v.src, v.w, v.h])
                    assert.deepStrictEqual([0, 1, 2, 3, 4, 5].map(iconsOf), [
                        [[`data:${key}0`, 20, 30]],
                        [[`data:${key}1`, 20, 30]],
                        [[`data:${key}`, 10, 20]],
                        [[`data:${key}`, 15, 20]],
                        [[`data:${key}`, 10, 25]],
                        [[`data:${key}`, 20, 30]],
                    ], key)
                }
            })

            it('集合與點皆無有效之 iconSrc: 雖給了尺寸與定位位置, 仍顯示預設圖標', async function() {
                for (let v of [undefined, null, '', ' ', 5]) {
                    let d = await one({ ...SET, iconSrc: v }, {})
                    assert.deepStrictEqual([d.props()._iconKey, d.icons[0].w, d.icons[0].h, ...d.offset()], ['point-icon-default', 24, 40, 0, -20], JSON.stringify(v))
                    eq(d.click(), POP_DEF, JSON.stringify(v))
                }
            })
        })

        describe('彈窗與提示之錨點', function() {
            const ICON = { type: 'icon', iconSrc: 'data:set', iconSize: [20, 30], iconAnchor: [10, 30] }

            for (let [key, act] of [['popupAnchor', 'click'], ['tooltipAnchor', 'enter']]) {
                it(`${key}: 有效者照用(數字字串轉為數字, 只用前兩個元素), 點優先於集合`, async function() {
                    for (let [v, exp] of [[[3, -7], [3, -7]], [['3', '-7'], [3, -7]], [[0, 0], [0, 0]], [[1.5, 2, 'x'], [1.5, 2]]]) {
                        eq((await one({ ...ICON, [key]: v }, {}))[act](), exp, `集合 ${JSON.stringify(v)}`)
                        eq((await one({ ...ICON, [key]: [9, 9] }, { [key]: v }))[act](), exp, `點 ${JSON.stringify(v)}`)
                        eq((await one({ [key]: v }, {}))[act](), exp, `圓點 ${JSON.stringify(v)}`)
                    }
                })

                it(`${key}: 點無效者用集合, 集合亦無效者依圖標或圓點之大小計算`, async function() {
                    for (let [label, v] of badArrays([3, -7], { longer: true })) {
                        eq((await one({ ...ICON, [key]: [9, 8] }, { [key]: v }))[act](), [9, 8], `點 ${label}`)
                        eq((await one({ ...ICON, [key]: v }, { [key]: v }))[act](), [0, -30], `皆 ${label}`)
                        eq((await one({ size: 12, [key]: v }, { [key]: v }))[act](), key === 'popupAnchor' ? [0, -12] : [0, 0], `圓點 ${label}`)
                        eq((await one({ type: 'icon', [key]: v }, { [key]: v }))[act](), POP_DEF, `預設圖標 ${label}`)
                    }
                })
            }

            it('預設圖標: 彈窗與提示之錨點各自獨立, 只給其一者另一仍在圖標頂端; 給了者不另記預設偏移', async function() {
                for (let [key, act, prop, otherAct, otherProp] of [
                    ['popupAnchor', 'click', '_defPopupAnchorY', 'enter', '_defTooltipAnchorY'],
                    ['tooltipAnchor', 'enter', '_defTooltipAnchorY', 'click', '_defPopupAnchorY'],
                ]) {
                    for (let [set, pt] of [[{ [key]: [1, 2] }, {}], [{}, { [key]: [1, 2] }]]) {
                        let label = `${key} ${JSON.stringify([set, pt])}`
                        let d = await one({ type: 'icon', ...set }, pt)
                        assert.deepStrictEqual([d.props()[prop], d.props()[otherProp]], [undefined, -40], label)
                        eq(d[act](), [1, 2], label)
                        eq(d[otherAct](), POP_DEF, label)
                    }
                }
            })

            it('任一時刻只有一個彈窗: 點擊或 popupPoint 開新者之前, 先移除舊者', async function() {
                let d = await one({}, {})
                d.click()
                d.popupPoint({ id: d.point().id, latLng: LL })
                d.click()
                assert.deepStrictEqual(box.popups.map((p) => p.removed), [true, true, false])
            })
        })

        it('圖標點之 radius 與顏色: 自給有效者照用, 無效或未給者為集合之值(同圓點)', function() {
            let run = (pt) => {
                let p = normalize('changePointSets', [{ type: 'icon', size: 14, fillColor: 'red', lineColor: 'blue', lineWidth: 3, points: [{ latLng: LL, ...pt }] }])[0].points[0]
                return [p.radius, p.fillColor, p.lineColor, p.lineWidth]
            }
            assert.deepStrictEqual(run({}), [14, 'red', 'blue', 3])
            for (let [key, i, ok, exp, bad] of [['size', 0, '6', 6, 'abc'], ['fillColor', 1, 'green', 'green', ''], ['lineColor', 2, 'black', 'black', 5], ['lineWidth', 3, '2', 2, -1]]) {
                let def = [14, 'red', 'blue', 3]
                assert.deepStrictEqual(run({ [key]: ok }), def.map((v, j) => (j === i ? exp : v)), `${key} 有效`)
                for (let v of [bad, null, undefined]) assert.deepStrictEqual(run({ [key]: v }), def, `${key}=${v}`)
            }
            assert.deepStrictEqual(run({ size: '6', fillColor: 'green', lineColor: 'black', lineWidth: '2' }), [6, 'green', 'black', 2], '四鍵皆自給')
        })

        //各鍵皆給無效值或須轉換之值, 使任何就地補值、轉換都看得出來
        let mkRaw = () => [
            { type: 'icon', iconSrc: 'data:set', iconSize: ['20.4', 30], iconAnchor: ['1', 2], popupAnchor: ['3', 4], size: '12', points: [{ latLng: LL, iconSize: ['5', 6], tooltipAnchor: [NaN, 1] }, [23, 121]] },
            { title: 5, visible: 'x', order: '3', fillColor: '', points: [{ latLng: LL, size: 'abc', title: null }] },
        ]
        let freezeDeep = (v) => {
            if (v === null || typeof v !== 'object') return v
            Object.values(v).forEach(freezeDeep)
            return Object.freeze(v)
        }

        it('傳入之 opt 不被改寫', async function() {
            let sets = mkRaw()
            await draw(sets)
            assert.deepStrictEqual(sets, mkRaw())
        })

        it('傳入凍結之 opt: 不拋錯, 結果同未凍結者', async function() {
            let d = await draw(freezeDeep(mkRaw()))
            let e = await draw(mkRaw())
            assert.deepStrictEqual(d.vm.pointSets, e.vm.pointSets)
            assert.deepStrictEqual([d.props(0, 0), d.props(0, 1), d.props(1, 0)], [e.props(0, 0), e.props(0, 1), e.props(1, 0)])
        })
    })

    it('popupPoint 未給點、給非物件或無座標之點: 回傳 null', function() {
        for (let v of [undefined, null, {}, { point: null }, { point: 5 }, { point: {} }, { point: { latLng: 5 } }]) {
            assert.strictEqual(C.methods.popupPoint.call({}, v), null, JSON.stringify(v))
        }
    })

    it('面板切換之顯隱寫回使用端之該組: 未宣告 visible 者以 $set 新增, 已宣告者直接賦值; 查無該組者不寫', function() {
        let run = (opt, path, b) => {
            let adds = []
            let vm = {
                opt,
                $set: (o, k, v) => {
                    adds.push(k)
                    o[k] = v
                },
            }
            C.methods.setOptVisibleReactive.call(vm, path, b)
            return adds
        }
        let opt = { pointSets: [{}, { visible: true }], imageSets: [null] }
        assert.deepStrictEqual(run(opt, 'pointSets.0.visible', false), ['visible'])
        assert.deepStrictEqual(run(opt, 'pointSets.1.visible', false), [])
        assert.deepStrictEqual([run(opt, 'pointSets.2.visible', true), run(opt, 'imageSets.0.visible', true), run(opt, 'polygonSets.0.visible', true)], [[], [], []])
        assert.deepStrictEqual(opt, { pointSets: [{ visible: false }, { visible: false }], imageSets: [null] })
    })

    it('地圖載入時補處理資料: 只處理有給而尚未處理之型別', function() {
        let types = ['pointSets', 'polylineSets', 'polygonSets', 'geojsonSets', 'contourSets', 'imageSets']
        let run = (opt, done) => {
            let calls = []
            let vm = { opt, runStep: C.methods.runStep }
            types.forEach((t) => {
                vm[t] = done.includes(t) ? [{ title: 'a' }] : null
                vm[`change${t[0].toUpperCase()}${t.slice(1)}`] = () => calls.push(t)
            })
            C.methods.ensureDataProcessed.call(vm)
            return calls
        }
        for (let t of types) {
            assert.deepStrictEqual(run({ [t]: [{ title: 'a' }] }, []), [t])
            assert.deepStrictEqual(run({ [t]: [{ title: 'a' }] }, [t]), [], `${t} 已處理`)
            for (let v of [undefined, null, [], 5]) assert.deepStrictEqual(run({ [t]: v }, []), [], `${t}=${JSON.stringify(v)}`)
        }
    })

    describe('底圖透明度寫回 opt(syncBaseMapsToOpt)', function() {
        let run = (opacity) => {
            let obm = { visible: false, opacity: 0.2 }
            let vm = {
                optBaseMaps: [obm],
                panelBaseMaps: { baseMaps: [{ visible: true, opacity }] },
                $set: (o, k, v) => {
                    o[k] = v
                },
            }
            C.methods.syncBaseMapsToOpt.call(vm)
            return obm
        }

        it('有限數寫回; NaN、Infinity 與非數字不寫回, visible 照寫', function() {
            assert.strictEqual(run(0.6).opacity, 0.6)
            assert.strictEqual(run(0).opacity, 0)
            for (let v of [NaN, Infinity, -Infinity, '0.6', null, undefined]) {
                let r = run(v)
                assert.strictEqual(r.opacity, 0.2, `opacity=${String(v)}`)
                assert.strictEqual(r.visible, true)
            }
        })

        it('顯隱已相同者不寫; 使用端未宣告之鍵以 $set 新增(直接賦值者 Vue 觀察不到)', function() {
            let run2 = (obm) => {
                let adds = []
                let vm = {
                    optBaseMaps: [obm],
                    panelBaseMaps: { baseMaps: [{ visible: true, opacity: 0.6 }] },
                    $set: (o, k, v) => {
                        adds.push(k)
                        o[k] = v
                    },
                }
                C.methods.syncBaseMapsToOpt.call(vm)
                return adds
            }
            let sets = []
            let spy = (visible) => Object.defineProperty({ opacity: 0.2 }, 'visible', { enumerable: true, configurable: true, get: () => visible, set: (v) => sets.push(v) })
            assert.deepStrictEqual([run2(spy(true)), sets.splice(0)], [[], []])
            assert.deepStrictEqual([run2(spy(false)), sets.splice(0)], [[], [true]])
            let obm = {}
            assert.deepStrictEqual([run2(obm), obm], [['visible', 'opacity'], { visible: true, opacity: 0.6 }])
        })
    })

    describe('setOverlayOpacity 方法', function() {
        let make = () => {
            let paints = []
            let vm = {
                map: { getLayer: () => ({}), setPaintProperty: (...a) => paints.push(a) },
                panelBaseMaps: { baseMaps: [{ name: 'ov', type: 'raster', url: 'https://x/{z}/{x}/{y}.png', colorShade: '', visible: true, opacity: 0.7 }] },
                opt: { panelBaseMaps: { baseMaps: [{ opacity: 0.7 }] } },
                flushOptBaseMaps: () => {}, //沒有尚未處理之清單(有者見 unit-baseMapStyles SP1)
                baseMapsDataTemp: null,
                forced: 0,
                paints,
                $set: (o, k, v) => {
                    o[k] = v
                },
                $forceUpdate() {
                    this.forced++
                },
            }
            vm.optBaseMaps = vm.opt.panelBaseMaps.baseMaps
            vm.syncBaseMapsToOpt = () => C.methods.syncBaseMapsToOpt.call(vm)
            return vm
        }

        it('無效或超出 0~1 時回 false, 不改 opt、內部值與面板', function() {
            for (let [label, v] of [...BAD, ['1.5', 1.5], ['-0.2', -0.2]]) {
                let vm = make()
                assert.strictEqual(C.methods.setOverlayOpacity.call(vm, 0, v), false, label)
                assert.strictEqual(vm.panelBaseMaps.baseMaps[0].opacity, 0.7, label)
                assert.strictEqual(vm.opt.panelBaseMaps.baseMaps[0].opacity, 0.7, label)
                assert.deepStrictEqual([vm.paints.length, vm.forced, vm.baseMapsDataTemp], [0, 0, null], label)
            }
        })

        it('有效值提交並回寫 opt, 回 true', function() {
            let vm = make()
            assert.strictEqual(C.methods.setOverlayOpacity.call(vm, 0, '0.35'), true)
            assert.strictEqual(vm.panelBaseMaps.baseMaps[0].opacity, 0.35)
            assert.strictEqual(vm.opt.panelBaseMaps.baseMaps[0].opacity, 0.35)
            assert.strictEqual(vm.forced, 1)
            assert.strictEqual(vm.baseMapsDataTemp[0].opacity, 0.35)
            assert.deepStrictEqual(vm.paints.map((p) => [p[1], p[2]]), [['raster-opacity', 0.35]]) //套用到地圖
        })
    })

    describe('changeOpt 之 opt.zoom', function() {
        //假 map: 縮放範圍 0~22
        let make = (zoomIn) => {
            let st = { zoom: 10 }
            let clamp = (z) => Math.min(Math.max(z, 0), 22)
            let vm = {
                opt: { zoom: zoomIn },
                map: {
                    getZoom: () => st.zoom,
                    setZoom: (z) => {
                        st.zoom = clamp(z)
                    },
                    jumpTo: (o) => {
                        st.zoom = clamp(o.zoom)
                    },
                    panTo: () => {},
                    isMoving: () => false,
                },
                st,
                currentZoom: 10,
                currentCenter: [23.5, 121.1],
                zoomRange: null,
                zoomWarnKey: '',
                prevClusterKey: '',
                panelsOrder: [],
                projection: '',
                mapLoaded: false,
                getZoomWarnKey: () => '',
                changeItemsDebounce: () => {},
                poseEcho: createPoseEcho(),
                writePose: C.methods.writePose,
                writeZoom: C.methods.writeZoom,
            }
            for (let k of ['processPanelBaseMaps', 'processPanelCompassRose', 'processPanelCompass3d', 'processPanelLabels', 'processPanelItems', 'processPanelZoom', 'processPanelScale', 'processPanelAttribution', 'processPanelLegends']) {
                vm[k] = () => {}
            }
            return vm
        }
        let apply = (zoomIn) => {
            let vm = make(zoomIn)
            C.methods.changeOpt.call(vm)
            return { map: vm.st.zoom, opt: vm.opt.zoom }
        }

        it('無效值: 地圖到預設 6, 並以實際層級回寫 opt.zoom', function() {
            for (let [label, v] of BAD) {
                assert.deepStrictEqual(apply(v), { map: 6, opt: 6 }, `zoom=${label}`)
            }
        })

        it('有效值: 地圖到該層級且不改寫 opt.zoom 之型別; 超出範圍者以地圖實際層級回寫', function() {
            assert.deepStrictEqual(apply(8), { map: 8, opt: 8 })
            assert.deepStrictEqual(apply('6'), { map: 6, opt: '6' })
            assert.deepStrictEqual(apply(25), { map: 22, opt: 22 })
        })

        it('與地圖實際層級差在 1e-9 以內視為同值不回寫, 超過則以實際層級回寫', function() {
            //地圖回報之層級固定為 real, 使差值可精確控制
            let run = (zoomIn, real) => {
                let vm = make(zoomIn)
                vm.map.getZoom = () => real
                C.methods.changeOpt.call(vm)
                return vm.opt.zoom
            }
            //假 map 之現行層級為 10, 目標層級須與之不同才會進入寫回段
            assert.strictEqual(run(1e-9, 0), 1e-9) //差恰為 1e-9
            assert.strictEqual(run(12, 12 + 5e-10), 12)
            assert.strictEqual(run(12, 11.5), 11.5)
        })

        it('clusterPointsLevelNum 之初始與執行期變更結果相同(同一判定函數)', function() {
            let vm = make(6)
            vm.opt.clusterPoints = true
            vm.opt.clusterPointsLevelNum = Infinity
            C.methods.changeOpt.call(vm)
            assert.strictEqual(vm.clusterOpts.levelNum, 3)
        })
    })

})
