// unit: 元件(src/components/WMaplibreglVue.vue)之數值設定——computed popupResizeCfg、各集合之正規化、底圖透明度寫回 opt、
// setOverlayOpacity 方法、changeOpt 之層級寫回。元件原始碼原樣載入(只換掉子元件與 css 匯入), 以假 vm 呼叫其方法
//
// 規格句出自同檔之 @vue-prop(各鍵之範圍與無效時取預設)與 README
import assert from 'assert'
import { loadWithStubs, removeTmp } from './tools/loadWithStubs.mjs'
import { BAD, merge, checkKey } from './tools/numCases.mjs'


describe('unit-componentNums', function() {
    let C = null

    before(async function() {
        C = (await loadWithStubs('src/components/WMaplibreglVue.vue', {
            './CmpPopupResizable.vue': 'export default {}',
            'maplibre-gl/dist/maplibre-gl.css': null,
        }, 'unit-componentNums')).default
    })

    after(function() {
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
        })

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
