// unit: 等值線之使用端函數(getColor、legendTextFormater、legendTextExtra)回傳無效或拋錯時之處置; 羅盤圖標之深淺
//
// 規格句(規則帳本 R34、R35 與 src/components/WMaplibreglVue.vue 之 JSDoc, 以下代稱):
//   J-color  getColor 之回傳須為有內容之字串, 其餘(含空字串與只含空白者)用色階之顏色
//   J-extra  legendTextExtra 之回傳須為字串或有限數, 其餘為空字串
//   J-throw  拋錯者只有該項用預設(色階之顏色、原文字、空字串), 該組與其他組照繪
//   J-once   拋錯者以一則警告說明組別、鍵名與所用之預設並附該錯誤; 同一組同一函數持續拋錯者不重複警告, 其後不再拋錯又拋錯者再警告
//   J-shade  羅盤之深淺依可見且有給 colorShade 之底圖中, 清單之最後一張(疊於最上者)
import assert from 'assert/strict'
import { buildContourLegend, getContourColor, renderContourSets } from '../src/js/layerRenderers.mjs'
import { loadMountOpt } from './tools/mountOpt.mjs'
import { guardNet } from './tools/nodeNetGuard.mjs'

const POINTS = [[24, 121, 1], [25, 121, 2], [25, 122, 5], [24, 122, 3], [24.5, 121.5, 9]]
const BOOM = new Error('boom')
const DESC = { getColor: '改用色階之顏色', legendTextFormater: '改用原文字', legendTextExtra: '該文字留空' }
const KEYS = Object.keys(DESC)
const BLANKS = ['', ' ', '\t\n', '\u3000', '\u00a0']

let boom = () => {
    throw BOOM
}
let msgOf = (kcs, key) => `[WMaplibreglVue] contourSets[${kcs}].${key} 拋錯, ${DESC[key]}`

//執行 fn 並取得期間 console.warn 之各次引數
function warnsOf(fn) {
    let msgs = []
    let warn0 = console.warn
    console.warn = (...args) => msgs.push(args)
    try {
        fn()
    }
    finally {
        console.warn = warn0
    }
    return msgs
}

//只記錄來源與圖層之假地圖
function fakeMap() {
    let sources = {}
    let layers = []
    return {
        style: {},
        sources,
        getStyle: () => ({ layers, sources }),
        getSource: (id) => sources[id],
        getLayer: (id) => layers.find((l) => l.id === id),
        addSource: (id, s) => {
            sources[id] = {
                ...s,
                setData: (d) => {
                    sources[id].data = d
                }
            }
        },
        addLayer: (l) => layers.push(l),
        removeSource: (id) => delete sources[id],
        removeLayer: (id) => layers.splice(layers.findIndex((l) => l.id === id), 1),
        removeFeatureState() {},
        on() {},
        off() {},
        getCanvas: () => ({ style: {} }),
    }
}


describe('unit-contourFuns', function() {
    let net = null
    before(function() {
        net = guardNet()
    })
    afterEach(function() {
        net.assertNone()
    })
    after(function() {
        net.undo()
    })

    let genSet = (o) => ({ visible: true, points: POINTS, thresholds: [0, 2, 4, 6, 8, 10], fillOpacity: 1, lineWidth: 1, lineColor: '', legend: [], ...o })

    //於同一地圖逐次繪製; 回傳各組之面色、圖例與警告
    let genDraw = () => {
        let map = fakeMap()
        let tracked = { sourceIds: [], layerIds: [] }
        return (sets) => {
            let warns = warnsOf(() => renderContourSets(map, sets, tracked, {}))
            let colors = sets.map(() => [])
            let src = map.sources['contour-agg-src']
            if (src) src.data.features.forEach((f) => colors[f.properties._kcs].push(f.properties.__fillColor))
            return { colors, legends: sets.map((s) => s.legend), warns }
        }
    }
    let plain = null
    before(function() {
        plain = genDraw()([genSet({})])
        assert.deepEqual([plain.colors[0].length, plain.legends[0].length, plain.warns], [5, 5, []])
    })

    describe('回傳值', function() {

        it('getColor 回傳空字串、只含空白之字串或非字串: 各色帶用色階之顏色, 不警告', function() {
            for (let v of [...BLANKS, undefined, null, 0, 5, true, {}, [], ['red'], () => 'red', Symbol('red')]) {
                let r = genDraw()([genSet({ getColor: () => v })])
                assert.deepEqual([r.colors, r.legends, r.warns], [plain.colors, plain.legends, []], String(JSON.stringify(v))) //J-color
            }
        })

        it('getColor 回傳有內容之字串: 原樣採用(不去除頭尾空白, 不檢查能否解析); 只有回傳空白之色帶用色階之顏色', function() {
            for (let v of ['red', ' red ', 'not-a-color']) assert.deepEqual(genDraw()([genSet({ getColor: () => v })]).colors[0], plain.colors[0].map(() => v)) //J-color
            let r = genDraw()([genSet({ getColor: ({ k }) => (k === 2 ? ' ' : `c${k}`) })])
            assert.deepEqual(r.colors[0], ['c0', 'c1', plain.colors[0][2], 'c3', 'c4']) //J-color
            assert.deepEqual(r.legends[0].map((e) => e.color), [...r.colors[0]].reverse()) //圖例與色帶同色
        })

        it('legendTextExtra 回傳字串或有限數: 原樣採用; 其餘為空字串, 不警告', function() {
            let textOf = (v) => {
                let r = genDraw()([genSet({ legendTextExtra: () => v })])
                assert.deepEqual([r.colors, r.warns], [plain.colors, []])
                return [...new Set(r.legends[0].map((e) => e.textExt))]
            }
            for (let v of ['', ' ', '<i>註</i>', 0, -1.5]) assert.deepEqual(textOf(v), [v]) //J-extra
            for (let v of [undefined, null, true, false, NaN, Infinity, {}, { a: 1 }, [], ['a'], () => 'a', Symbol('a'), 5n]) assert.deepEqual(textOf(v), [''], String(v && v.constructor && v.constructor.name)) //J-extra
        })

        it('legendTextExtra 收到序號、總數與該色帶', function() {
            let got = []
            genDraw()([genSet({
                legendTextExtra: (p) => {
                    got.push(p)
                    return p.k
                },
            })])
            assert.deepEqual(got.map((p) => [p.k, p.n, Object.keys(p).sort().join()]), [0, 1, 2, 3, 4].map((k) => [k, 5, 'k,n,polygonSet']))
            assert.ok(got.every((p, k) => p.polygonSet.color === plain.colors[0][k]))
        })
    })

    describe('拋錯', function() {

        for (let key of KEYS) {

            it(`${key}: 該組照繪而只有該項用預設, 他組不受影響, 警告一則並附該錯誤`, function() {
                let r = genDraw()([genSet({}), genSet({ [key]: boom }), genSet({})])
                let [c, l] = [plain.colors[0], plain.legends[0]]
                assert.deepEqual([r.colors, r.legends], [[c, c, c], [l, l, l]]) //J-throw
                assert.equal(r.warns.length, 1)
                assert.deepEqual(r.warns[0].map((v) => (v === BOOM ? 'BOOM' : v)), [msgOf(1, key), 'BOOM']) //J-once
            })

            it(`${key}: 只有部分色帶拋錯者, 其餘色帶照用其回傳值; 附第一個錯誤`, function() {
                let errs = []
                let rets = { getColor: 'red', legendTextFormater: { low: 'L', up: 'U', delimiter: '~' }, legendTextExtra: 'E' }
                let r = genDraw()([genSet({
                    [key]: (p) => {
                        if ((key === 'legendTextFormater' ? p.index : p.k) === 0) return rets[key]
                        errs.push(new Error(`e${errs.length}`))
                        throw errs[errs.length - 1]
                    },
                })])
                let exp = plain.legends[0].map((e) => ({ ...e }))
                let first = exp[exp.length - 1] //圖例由大到小, 序號 0 在最後
                Object.assign(first, { getColor: { color: 'red' }, legendTextFormater: rets.legendTextFormater, legendTextExtra: { textExt: 'E' } }[key])
                assert.deepEqual(r.legends[0], exp) //J-throw
                assert.deepEqual(r.colors[0], key === 'getColor' ? ['red', ...plain.colors[0].slice(1)] : plain.colors[0]) //J-throw
                assert.deepEqual([errs.length, r.warns.length, r.warns[0][0], r.warns[0][1] === errs[0]], [4, 1, msgOf(0, key), true]) //J-once
            })

            it(`${key}: 拋出之值不是 Error(含 undefined、null)者同`, function() {
                for (let v of [undefined, null, 0, '', 'text', { a: 1 }]) {
                    let r = genDraw()([genSet({
                        [key]: () => {
                            throw v
                        },
                    })])
                    assert.deepEqual([r.colors, r.legends, r.warns], [plain.colors, plain.legends, [[msgOf(0, key), v]]], String(v)) //J-throw、J-once
                }
            })
        }

        it('三個函數皆拋錯: 各警告一則, 結果同三者皆未給', function() {
            let r = genDraw()([genSet({ getColor: boom, legendTextFormater: boom, legendTextExtra: boom })])
            assert.deepEqual([r.colors, r.legends], [plain.colors, plain.legends])
            assert.deepEqual(r.warns.map((v) => v[0]).sort(), KEYS.map((key) => msgOf(0, key)).sort()) //J-once
        })

        it('重繪時持續拋錯者不重複警告; 不再拋錯(含改為未給)後又拋錯者再警告; 隱藏後再顯示者不重複', function() {
            for (let key of KEYS) {
                let draw = genDraw()
                let set = genSet({})
                let run = (o) => draw([Object.assign(set, o), genSet({})]).warns.map((v) => v[0])
                let msg = [msgOf(0, key)]
                let boom2 = () => {
                    throw new Error('another')
                }
                assert.deepEqual([run({ [key]: boom }), run({}), run({ [key]: boom2 })], [msg, [], []], key) //J-once
                assert.deepEqual([run({ [key]: null }), run({ [key]: boom })], [[], msg], key) //J-once
                assert.deepEqual([run({ [key]: () => undefined }), run({ [key]: boom })], [[], msg], key) //J-once
                assert.deepEqual([run({ visible: false }), run({ visible: true })], [[], []], key) //J-once
            }
        })

        it('各組各自計: 一組已警告者不影響另一組; 各圖台各自計', function() {
            let draw = genDraw()
            let sets = [genSet({ getColor: boom }), genSet({})]
            assert.deepEqual(draw(sets).warns.map((v) => v[0]), [msgOf(0, 'getColor')])
            sets[1].getColor = boom
            assert.deepEqual(draw(sets).warns.map((v) => v[0]), [msgOf(1, 'getColor')]) //J-once
            sets[0].legendTextExtra = boom
            assert.deepEqual(draw(sets).warns.map((v) => v[0]), [msgOf(0, 'legendTextExtra')]) //J-once
            assert.equal(genDraw()(sets).warns.length, 3) //J-once
        })

        it('函數改動所收到之色帶而使其無從處理: 只略過該組並警告一次, 其餘照繪', function() {
            let r = genDraw()([genSet({
                legend: [1],
                getColor: ({ polygonSet }) => {
                    polygonSet.range = null
                },
            }), genSet({})])
            assert.deepEqual([r.colors, r.legends, r.warns.length], [[[], plain.colors[0]], [[], plain.legends[0]], 1])
            assert.match(r.warns[0][0], /^\[WMaplibreglVue\] contourSets\[0\] 之色帶無法處理, 略過該等值線$/)
            assert.ok(r.warns[0][1] instanceof Error)
        })
    })

    describe('直接呼叫(getContourColor、buildContourLegend)', function() {
        let data = { polygonSets: [{ range: { low: 1, up: 2 }, color: 'red' }] }

        it('未給 onError 者, 函數拋錯亦用預設而不拋出', function() {
            assert.equal(getContourColor(1, 2, { 0: '#fff', 1: '#000' }, boom, {}), getContourColor(1, 2, { 0: '#fff', 1: '#000' }, null, {})) //J-throw
            assert.deepEqual(buildContourLegend(data, { legendTextFormater: boom, legendTextExtra: boom }), buildContourLegend(data, {})) //J-throw
        })

        it('圖例函數以所屬之集合為 this', function() {
            let seen = []
            let fun = function() {
                seen.push(this)
            }
            let set = { legendTextFormater: fun, legendTextExtra: fun }
            buildContourLegend(data, set)
            assert.deepEqual(seen.map((v) => v === set), [true, true])
        })
    })

    describe('羅盤圖標之深淺', function() {
        let t = null
        before(async function() {
            t = await loadMountOpt('unit-contourFuns')
        })
        after(function() {
            t.cleanup()
        })
        let bm = (name, colorShade, visible = true) => ({ name, url: `https://${name}.example/{z}/{x}/{y}.png`, colorShade, visible })

        it('數張同時可見者依清單最後一張; 隱藏、疊加層(沒有 colorShade)不計; 皆無者用深色圖標', async function() {
            let vm = await t.mount({ panelBaseMaps: { baseMaps: [] }, panelCompassRose: { show: true, iconSrcLight: 'L', iconSrcDark: 'D' } })
            for (let [label, list, want] of [
                ['先淺後深', [bm('a', 'light'), bm('b', 'dark')], ['dark', 'L']],
                ['先深後淺', [bm('a', 'dark'), bm('b', 'light')], ['light', 'D']],
                ['三張', [bm('a', 'dark'), bm('b', 'light'), bm('c', 'dark')], ['dark', 'L']],
                ['後者隱藏', [bm('a', 'light'), bm('b', 'dark', false)], ['light', 'D']],
                ['前者隱藏', [bm('a', 'dark', false), bm('b', 'light')], ['light', 'D']],
                ['後者為疊加層', [bm('a', 'dark'), bm('b', '')], ['dark', 'L']],
                ['只有一張', [bm('a', 'dark')], ['dark', 'L']],
                ['皆隱藏', [bm('a', 'dark', false)], ['', 'D']],
                ['只有疊加層', [bm('a', '')], ['', 'D']],
            ]) {
                vm.opt.panelBaseMaps = { baseMaps: list }
                await t.settle()
                assert.deepEqual([vm.baseMapColorShade, vm.useIconCompassRose], want, label) //J-shade
            }
            assert.deepEqual(t.errors, [])
        })

        it('使用者於面板改選後隨之改變; 給 iconSrc 或 withPanel 者不看底圖', async function() {
            let list = () => [bm('a', 'light'), bm('b', 'dark')]
            let vm = await t.mount({ panelBaseMaps: { baseMaps: list() }, panelCompassRose: { show: true, iconSrcLight: 'L', iconSrcDark: 'D' } })
            assert.equal(vm.useIconCompassRose, 'L')
            vm.panelBaseMaps.baseMaps[1].visible = false
            assert.equal(vm.useIconCompassRose, 'D') //J-shade
            for (let [o, want] of [[{ iconSrc: 'S' }, 'S'], [{ withPanel: true }, 'D']]) {
                vm = await t.mount({ panelBaseMaps: { baseMaps: list() }, panelCompassRose: { show: true, iconSrcLight: 'L', iconSrcDark: 'D', ...o } })
                assert.equal(vm.useIconCompassRose, want)
            }
            assert.deepEqual(t.errors, [])
        })
    })
})
