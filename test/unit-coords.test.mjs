// unit: 座標有效性之單一判定(numOpts 之 readLatLng、readLatLngs)與其全部站點(點、折線、多邊形、等值線之剔除與保留、panTo、popupPoint、popupFeatureById)
//
// 規格句(src/components/WMaplibreglVue.vue 之 JSDoc 與規則帳本〈座標之單一判定〉, 以下代稱):
//   J-ll    座標為陣列 [緯度, 經度]: 兩值皆為有效數字(數字字串照收並轉為數字), 緯度在 ±90 內, 經度不限; 第 3 個起之元素忽略; 不改寫傳入者
//   J-lls   折線 2~4 層、多邊形 2~4 層; 頂點以上各層之空陣列略去; 沒有任何頂點者為無資料, 不畫不提示
//   J-skip  任一頂點無效、層數不合、多邊形任一環不足 3 點(首尾同點者尾點不計)或構不成面者, 略過該組並警告一次, 其餘照繪
//   J-msg   警告只含索引與鍵名, 不含傳入值
//   J-keep  集合之 latLngs、點之 latLng 維持使用端所給之內容
//   J-pt    點未給 latLng(undefined、null、[])者靜默略過; 有給而無效者, 每組每次繪製合計警告一次
//   J-ct    等值線三個多邊形鍵之判定同多邊形, 無資料者當作未給; 無效或算不出等值線者略過該組、清空其圖例並警告一次
//   J-band  等值線各組之色帶資料每輪重建, 只含本輪所繪之組(R21)
//   J-pan   panTo、centerTo、getMapObject().panTo: 座標無效(含 funLatLng 之回傳值)即拋錯, 拋錯前不移動; 偏移後之緯度夾在 ±90; 地圖尚未建立者不動作也不拋錯
//   J-pop   popupPoint、popupFeatureById: 座標無效或無資料回 null, 不開彈窗、不改 active*; 有效者回 [Number, Number]
import assert from 'assert/strict'
import cloneDeep from 'lodash-es/cloneDeep.js'
import * as numOpts from '../src/js/numOpts.mjs'
import { calcPanToCenter, calcPolygonCenter, calcPolylineCenter, getMapObject } from '../src/js/publicApi.mjs'
import { renderContourSets, renderPointSets, renderPolygonSets, renderPolylineSets } from '../src/js/layerRenderers.mjs'
import { loadWithStubs, removeTmp } from './tools/loadWithStubs.mjs'
import { guardNet } from './tools/nodeNetGuard.mjs'
import { BAD, throwing } from './tools/numCases.mjs'

const MSG = 'invalid latLng: must be an array of a latitude between -90 and 90 and a longitude'
const [A, B, C, D] = [[24, 121], [25, 121], [25, 122], [24, 122]]
const RING = [A, B, C, D]
const HOLE = [[24.2, 121.2], [24.8, 121.2], [24.8, 121.8]]
const LINE = [A, B, C]

//各層之數字轉為字串; 含頭尾空白與科學記號兩種寫法
let toStr = (v) => Array.isArray(v) ? v.map(toStr) : v === 24 ? ' 2.4e1 ' : String(v)
let json = (v) => JSON.stringify(v)

//執行 fn 並取得期間之 console.warn 文字
function warnsOf(fn) {
    let msgs = []
    let warn0 = console.warn
    console.warn = (...args) => msgs.push(args.map(String).join(' '))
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
        setLayoutProperty() {},
        removeFeatureState() {},
        moveLayer() {},
        on() {},
        off() {},
        getCanvas: () => ({ style: {} }),
    }
}

let genTracked = () => ({ sourceIds: [], layerIds: [] })
let featuresOf = (map, sid) => (map.sources[sid] ? map.sources[sid].data.features : [])


describe('unit-coords', function() {
    let net = null

    before(function() {
        net = guardNet()
    })

    afterEach(function() {
        net.assertNone()
    })

    after(function() {
        net.undo()
        removeTmp('unit-coords')
    })

    describe('readLatLng', function() {
        let bads = [...BAD, ['Date', new Date(0)], ['\'0x18\'', '0x18'], ['\'-\'', '-'], ['BigInt', 5n]]

        it('有效: 數字、數字字串(轉為數字)、緯度邊界、經度不限範圍; 第 3 個起之元素忽略', function() {
            for (let [v, exp] of [
                [[24, 121], [24, 121]],
                [['24.6', ' 1.215e2 '], [24.6, 121.5]],
                [[90, 200], [90, 200]],
                [[-90, -540], [-90, -540]],
                [['90', '-200'], [90, -200]],
                [[0, 0], [0, 0]],
                [[24, 121, 'abc'], [24, 121]],
            ]) assert.deepEqual(numOpts.readLatLng(v), exp, json(v)) //J-ll
        })

        it('無效: 緯度、經度兩位置各放非有效數字, 緯度超出 ±90, 長度不足, 空位, 非陣列', function() {
            for (let [label, v] of bads) {
                assert.equal(numOpts.readLatLng([v, 121]), null, `緯度 ${label}`) //J-ll
                assert.equal(numOpts.readLatLng([24, v]), null, `經度 ${label}`) //J-ll
                if (!Array.isArray(v) || v.length < 2) assert.equal(numOpts.readLatLng(v), null, `非座標 ${label}`)
            }
            let sparse = []
            sparse[1] = 121
            for (let v of [[90.0001, 1], [-90.0001, 1], ['91', 1], [], [24], sparse, '24,121', { 0: 24, 1: 121, length: 2 }, { lat: 24, lng: 121 }, () => {}]) {
                assert.equal(numOpts.readLatLng(v), null, json(v)) //J-ll
            }
        })

        it('回傳新陣列, 不改寫傳入者', function() {
            let v = Object.freeze(['24', '121'])
            let r = numOpts.readLatLng(v)
            assert.deepEqual([r, v], [[24, 121], ['24', '121']]) //J-ll
            let n = [24, 121]
            assert.notEqual(numOpts.readLatLng(n), n)
        })
    })

    describe('readLatLngs', function() {
        let line = (v) => numOpts.readLatLngs(v, 'polyline')
        let poly = (v) => numOpts.readLatLngs(v, 'polygon')

        it('保留層數; 折線 4 層取第一條有內容之多折線, 其餘不讀不判', function() {
            assert.deepEqual([line(LINE), line([LINE, [D]]), line([[], [[], LINE], [[['x', 1]]]])], [LINE, [LINE, [D]], [LINE]]) //J-lls
            assert.deepEqual([poly(RING), poly([RING, HOLE]), poly([[RING], [HOLE]])], [RING, [RING, HOLE], [[RING], [HOLE]]]) //J-lls
        })

        it('無資料(未給、非陣列、只由空陣列構成)回空陣列', function() {
            for (let v of [undefined, null, 'abc', 5, { 0: LINE }, [], [[]], [[[]]], [[], []], [[[]], []], [[[[]]]], [[[[[]]]]]]) {
                assert.deepEqual([line(v), poly(v)], [[], []], json(v)) //J-lls
            }
        })

        it('頂點以上各層之空陣列略去, 層數由有內容者決定', function() {
            assert.deepEqual([line([[], LINE, []]), line([[[]], [LINE]])], [[LINE], [LINE]]) //J-lls
            assert.deepEqual([poly([RING, []]), poly([[], RING]), poly([[[]], [RING, []], []])], [[RING], [RING], [[RING]]]) //J-lls
        })

        it('層數不足 2 或超過 4、頂點層混入非陣列或空陣列者無效; 循環參照者亦然而不致無限遞迴', function() {
            let loop = []
            loop.push(loop)
            let deep = [RING]
            deep.push(deep)
            for (let v of [[24, 121], [null], [[], 5], [[[RING]]], [...RING, null], [null, ...RING], [...RING, []], [[], ...RING], [...RING, 5], [RING, null], [null, RING], [[[]], RING], [[[[]]], [RING]], [null, [RING]], loop, deep]) {
                assert.deepEqual([line(v), poly(v)], [null, null], v === loop || v === deep ? '循環參照' : json(v)) //J-skip
            }
        })

        it('多邊形各環至少 3 點, 首尾同點者尾點不計(以轉換後之值比較); 折線不限點數', function() {
            for (let v of [[A], [A, B], [A, B, A], [A, A, A], [A, B, ['24', '121']], [RING, [A, A]], [[RING], [[A, B]]]]) {
                assert.deepEqual([poly(v), line(v) === null], [null, false], json(v)) //J-skip
            }
            for (let v of [[A, B, C], [A, B, C, A], [A, B, C, [24, 122]], [A, [24, 122], C]]) assert.deepEqual(poly(v), v, json(v))
        })
    })

    //以同一組資料繪製, 回傳各組之幾何(依索引)與警告
    let drawWith = (fun, sid, key) => {
        let map = fakeMap()
        let tracked = genTracked()
        return (sets) => {
            let warns = warnsOf(() => fun(map, sets, tracked, {}))
            return { geos: Object.fromEntries(featuresOf(map, sid).map((f) => [f.properties[key], f.geometry])), warns }
        }
    }
    let genSet = (latLngs) => ({ visible: true, latLngs, lineColor: 'red', lineWidth: 1, fillColor: 'blue' })
    let lineDraw = () => drawWith(renderPolylineSets, 'polyline-agg-src', '_kpl')
    let polyDraw = () => drawWith(renderPolygonSets, 'polygon-agg-src', '_kpg')

    for (let [name, genDraw, key, good, geo0] of [
        ['折線', lineDraw, 'polylineSets', LINE, { type: 'LineString', coordinates: [[121, 24], [121, 25], [122, 25]] }],
        ['多邊形', polyDraw, 'polygonSets', RING, { type: 'MultiPolygon', coordinates: [[[[121, 24], [121, 25], [122, 25], [122, 24], [121, 24]]]] }],
    ]) {
        describe(`${name}(${genDraw === lineDraw ? 'renderPolylineSets' : 'renderPolygonSets'})`, function() {
            let one = (latLngs) => genDraw()([genSet(latLngs)])

            it('2~4 層之數字字串, 結果與數字相同', function() {
                assert.deepEqual(one(good).geos[0], geo0)
                for (let v of [good, [good], [[good]], [good, HOLE], [[good, HOLE]]]) {
                    let r = one(v)
                    assert.deepEqual([one(toStr(v)), r.warns, Object.keys(r.geos)], [r, [], ['0']], json(v)) //J-ll、J-lls
                }
            })

            it('無效頂點置於首位、中間、末位, 或層數不合: 略過並警告恰一次, 警告不含傳入值', function() {
                let re = new RegExp(`^\\[WMaplibreglVue\\] ${key}\\[0\\]\\.latLngs `)
                let bads = [null, [null, 77.125], ['', 77.125], [77.125, null], [95, 77.125], ['0x18', 77.125], [true, 77.125], [NaN, 77.125], [77.125], [], 'secret', { lat: 77.125 }]
                let vs = bads.flatMap((b) => [0, 2, good.length].map((i) => [...good.slice(0, i), b, ...good.slice(i)]))
                for (let v of [...vs, ...vs.map((x) => [x]), ...vs.map((x) => [good, x]), ...vs.map((x) => [[x]]), [null], [24, 121], [[[good]]]]) {
                    let r = one(v)
                    assert.deepEqual([r.geos, r.warns.length], [{}, 1], json(v)) //J-skip
                    assert.match(r.warns[0], re) //J-msg
                    assert.doesNotMatch(r.warns[0], /77\.125|secret|0x18|NaN|null|true/) //J-msg
                }
            })

            it('無資料者不畫也不警告; 空陣列略去後照繪有內容者', function() {
                for (let v of [undefined, null, 'abc', [], [[]], [[[]]], [[], []]]) assert.deepEqual(one(v), { geos: {}, warns: [] }, json(v)) //J-lls
                for (let v of [[[], good], [good, []], [[], [good]]]) assert.deepEqual(one(v), one([good]), json(v)) //J-lls
            })

            it('三組中第二組無效: 第一、三組照繪且結果與單獨繪製相同, 警告指明第二組', function() {
                let r = genDraw()([genSet(good), genSet([good[0], null, good[2]]), genSet([HOLE])])
                assert.deepEqual(Object.keys(r.geos), ['0', '2']) //J-skip
                assert.deepEqual([r.geos[0], r.geos[2], r.warns.length], [geo0, one([HOLE]).geos[0], 1])
                assert.match(r.warns[0], new RegExp(`${key}\\[1\\]\\.latLngs`)) //J-msg
            })

            it('執行期有效 → 無效 → 字串 → 無資料: 該組之圖形依序為有、無、有、無; 隱藏中之無效者不警告', function() {
                let draw = genDraw()
                let other = genSet([HOLE])
                let run = (v) => {
                    let r = draw([genSet(v), other])
                    return [Object.keys(r.geos).join(), r.warns.length]
                }
                assert.deepEqual([run(good), run([null, ...good]), run([null, ...good]), run(toStr(good)), run([])], [['0,1', 0], ['1', 1], ['1', 1], ['0,1', 0], ['1', 0]]) //J-skip
                assert.deepEqual(draw([{ ...genSet([null]), visible: false }, other]).warns, [])
                assert.deepEqual(draw([genSet([null])]).geos, {}) //J-skip 全部無效
            })

            it('繪製不改寫集合之 latLngs(含自交而未閉合之環, 及字串)', function() {
                for (let v of [[[0, 0], [2, 2], [0, 2], [2, 0]], toStr([good]), [good, []]]) {
                    let [set, v0] = [genSet(v), cloneDeep(v)]
                    let r = genDraw()([set])
                    assert.deepEqual([Object.keys(r.geos), set.latLngs], [['0'], v0], json(v0)) //J-keep
                    assert.equal(set.latLngs, v)
                }
            })
        })
    }

    it('折線之 Feature: 一條線為 LineString, 多條線為 MultiLineString, 座標為 [經度, 緯度]', function() {
        let cs = [[121, 24], [121, 25], [122, 25]]
        for (let [v, geometry] of [
            [LINE, { type: 'LineString', coordinates: cs }],
            [[LINE], { type: 'MultiLineString', coordinates: [cs] }],
            [[LINE, [[10, 20], [11, 21]]], { type: 'MultiLineString', coordinates: [cs, [[20, 10], [21, 11]]] }],
            [[[LINE, [['10', '20'], [11, 21]]], [[[1, 2], [3, 4]]]], { type: 'MultiLineString', coordinates: [cs, [[20, 10], [21, 11]]] }],
        ]) {
            let map = fakeMap()
            renderPolylineSets(map, [genSet(v)], genTracked(), {})
            assert.deepEqual(featuresOf(map, 'polyline-agg-src'), [{ type: 'Feature', geometry, properties: { _kpl: 0, __lineColor: 'red', __lineWidth: 1 } }], json(v)) //J-ll、J-lls
        }
    })

    describe('多邊形之環與幾何', function() {
        let one = (latLngs) => polyDraw()([genSet(latLngs)])

        it('任一環不足 3 點: 略過並警告', function() {
            for (let v of [[A, B], [A, B, A], [RING, [A, A]], [[RING], [[A, B]]]]) {
                let r = one(v)
                assert.deepEqual([r.geos, r.warns.length], [{}, 1], json(v)) //J-skip
                assert.match(r.warns[0], /polygonSets\[0\]\.latLngs .*至少 3 點/)
            }
        })

        it('頂點皆有效而構不成面(重複點、折返、兩環相同): 只略過該組並警告, 其餘照繪', function() {
            let few = '之頂點須皆為有效之 [緯度, 經度] 且各環至少 3 點' //首尾同點者尾點不計, 故 [A, A, A] 為 2 點
            let flat = '無法構成有效之面'
            for (let [v, why] of [[[A, A, A], few], [[A, B, A, B], flat], [[A, B, C, B], flat], [[RING, RING], flat]]) {
                let r = polyDraw()([genSet(RING), genSet(v), genSet(HOLE)])
                assert.deepEqual([Object.keys(r.geos), r.warns], [['0', '2'], [`[WMaplibreglVue] polygonSets[1].latLngs ${why}, 略過該多邊形`]], json(v)) //J-skip、J-msg
            }
        })

        it('幾何快取: latLngs 未變者沿用前次之幾何而不重算, 改變者重算', function() {
            let draw = polyDraw()
            let g1 = draw([genSet(RING)]).geos[0]
            assert.equal(draw([{ ...genSet(cloneDeep(RING)), lineWidth: 9 }]).geos[0], g1)
            assert.notDeepEqual(draw([genSet(HOLE)]).geos[0], g1)
        })
    })

    describe('點(renderPointSets)', function() {
        let icon = 'data:image/png;base64,AA=='

        //逐組繪製, 回傳第一組之座標、所登錄之圖片鍵與警告
        async function draw(set, clusterOpts = { enabled: false }) {
            let map = fakeMap()
            let icons = []
            let warns = warnsOf(() => renderPointSets(map, [{ kid: 'k', visible: true, ...set }], clusterOpts, genTracked(), {
                registerIcon: (key) => {
                    icons.push(key)
                    return Promise.resolve()
                },
                getDisplayOrderByType: () => false,
            }, { key: 'def', src: icon, size: [24, 40] }))
            await new Promise((resolve) => setImmediate(resolve)) //圖標登錄完成後才加入圖層
            return { coords: featuresOf(map, 'point-k-src').map((f) => [f.properties._kpt, f.geometry.coordinates]), icons, warns }
        }
        let cluster = { enabled: true, radius: 50, maxZoom: 14, levelNum: 1, levelFillColors: ['red'], levelLineColors: ['red'], levelTextColors: ['red'], levelRadius: [1], levelLineWidths: [1], levelTextSizes: [1], levelValues: [] }

        for (let [name, set, co] of [['圓點', {}], ['圖標', { type: 'icon', iconSrc: icon, iconSize: [10, 10], iconAnchor: [5, 5] }], ['叢集', {}, cluster]]) {
            it(`${name}: 無效者不產生圖徵, 其餘照繪(數字字串轉為數字), 每組合計警告恰一次`, async function() {
                let bads = [[null, 121], ['', 121], [NaN, 121], [95, 121], ['0x18', 121], [24], [24, null], 'secret', 77.125, { lat: 77.125 }]
                let points = [{ latLng: ['24', '121'] }, ...bads.map((latLng) => ({ latLng })), { latLng: B }]
                let r = await draw({ ...set, points }, co)
                assert.deepEqual(r.coords, [[0, [121, 24]], [bads.length + 1, [121, 25]]]) //J-ll、J-skip
                assert.deepEqual(r.warns, [`[WMaplibreglVue] pointSets[0] 有 ${bads.length} 個點之 latLng 須為有效之 [緯度, 經度], 略過該等點`]) //J-pt、J-msg
            })
        }

        it('未給 latLng(undefined、null、[])者靜默略過', async function() {
            let r = await draw({ points: [{}, { latLng: undefined }, { latLng: null }, { latLng: [] }, { latLng: A }] })
            assert.deepEqual([r.coords, r.warns], [[[4, [121, 24]]], []]) //J-pt
        })

        it('只有被略過之點使用之圖片不登錄', async function() {
            let own = (n) => `${icon}${n}`
            let r = await draw({ type: 'icon', iconSize: [10, 10], iconAnchor: [5, 5], points: [{ latLng: [null, 1], iconSrc: own(1) }, { latLng: A, iconSrc: own(2) }] })
            assert.deepEqual([r.icons, r.coords.length, r.warns.length], [['point-icon-pt-k-1'], 1, 1])
        })

        it('點之 latLng 維持使用端所給之內容', async function() {
            let points = [{ latLng: ['24', '121', 'x'] }, { latLng: [null, 1] }]
            await draw({ points })
            assert.deepEqual(points, [{ latLng: ['24', '121', 'x'] }, { latLng: [null, 1] }]) //J-keep
        })
    })

    describe('等值線之剔除與保留(renderContourSets)', function() {
        const KEYS = ['polygonClipOuter', 'polygonsClipInner', 'polygonsContainInner']
        const POINTS = [[24, 121, 1], [25, 121, 2], [25, 122, 5], [24, 122, 3], [24.5, 121.5, 9]]
        const BOX = [[24.2, 121.2], [24.8, 121.2], [24.8, 121.8], [24.2, 121.8]]
        const BOX2 = [[24.05, 121.05], [24.15, 121.05], [24.15, 121.15], [24.05, 121.15]]
        const INNER = [[24.4, 121.4], [24.6, 121.4], [24.6, 121.6], [24.4, 121.6]]
        let genSet = (o) => ({ visible: true, points: POINTS, thresholds: [0, 2, 4, 6, 8, 10], fillOpacity: 1, lineWidth: 1, legend: [], ...o })

        //繪製; 回傳各組之色帶幾何、圖例筆數、可供點擊查詢之組(色帶資料)與警告
        let genDraw = () => {
            let map = fakeMap()
            let tracked = genTracked()
            return (sets) => {
                let warns = warnsOf(() => renderContourSets(map, sets, tracked, {}))
                let geos = {}
                featuresOf(map, 'contour-agg-src').forEach((f) => (geos[f.properties._kcs] = geos[f.properties._kcs] || []).push(f.geometry.coordinates))
                let store = Object.values(map).find((v) => v && v.contourBands)
                return { geos, legends: sets.map((s) => s.legend.length), bands: Object.keys(store.contourBands), warns }
            }
        }
        let one = (o) => genDraw()([genSet(o)])

        it('供點擊查詢之色帶資料只留本輪所繪者: 移除、隱藏、清空之組不保留, 再加回者照常', function() {
            let two = () => [genSet({}), genSet({})]
            let draw = genDraw()
            for (let [label, sets] of [['移除', [genSet({})]], ['隱藏', [genSet({}), genSet({ visible: false })]], ['清空', [genSet({}), genSet({ points: [] })]]]) {
                assert.deepEqual(draw(two()).bands, ['0', '1'], label)
                assert.deepEqual(draw(sets).bands, ['0'], label) //J-band
            }
            assert.deepEqual(draw([]).bands, []) //J-band
        })

        let plain = null
        before(function() {
            plain = one({})
            assert.equal(plain.geos[0].length, 5)
        })

        for (let key of KEYS) {
            it(`${key}: 2~4 層之數字字串與數字同; 3 層為各自獨立之多邊形, 與補成 4 層者不同`, function() {
                let num = one({ [key]: BOX })
                assert.notDeepEqual(num.geos, plain.geos) //前提: 該鍵有作用
                assert.deepEqual([one({ [key]: [BOX] }).geos, one({ [key]: [[BOX]] }).geos], [num.geos, num.geos]) //單一多邊形各層數之結果相同
                for (let v of [BOX, [BOX], [[BOX]], [BOX, BOX2], [[BOX], [BOX2]], [[BOX, INNER]]]) {
                    let r = one({ [key]: v })
                    assert.deepEqual([one({ [key]: toStr(v) }), r.warns, r.legends[0] > 0], [r, [], true], json(v)) //J-ct
                }
                assert.notDeepEqual(one({ [key]: [BOX, INNER] }).geos, one({ [key]: [[BOX, INNER]] }).geos) //J-ct 保留原層次
            })

            it(`${key}: 無效者略過該組、清空圖例、警告一次並指明鍵名, 另一組照繪`, function() {
                let re = new RegExp(`^\\[WMaplibreglVue\\] contourSets\\[0\\]\\.${key} 之頂點須皆為有效之 \\[緯度, 經度\\] 且各環至少 3 點, 略過該等值線$`)
                for (let v of [[BOX[0], BOX[1], [null, 77.125], BOX[3]], [BOX[0], null, BOX[2]], [[95, 77.125], ...BOX], [BOX[0], BOX[1]], [BOX, [A, A]], [24, 121], [null]]) {
                    let r = genDraw()([genSet({ [key]: v, legend: [1, 2] }), genSet({})])
                    assert.deepEqual([r.geos, r.legends, r.bands, r.warns.length], [{ 1: plain.geos[0] }, [0, 5], ['1'], 1], json(v)) //J-ct
                    assert.match(r.warns[0], re) //J-msg
                    assert.doesNotMatch(r.warns[0], /77\.125|null|95/) //J-msg
                }
            })

            it(`${key}: 無資料者當作未給; 不改寫傳入之環`, function() {
                for (let v of [undefined, null, 'abc', [], [[]], [[[]]], [[], []]]) assert.deepEqual(one({ [key]: v }), plain, json(v)) //J-ct
                for (let v of [[...BOX], [[...BOX], []]]) {
                    let v0 = cloneDeep(v)
                    let set = genSet({ [key]: v })
                    assert.deepEqual(genDraw()([set]).warns, [])
                    assert.deepEqual(set[key], v0) //J-keep
                }
            })
        }

        it('算不出等值線者(剔除後無區域、點不足): 略過該組、清空圖例並警告一次; 未給點者不警告', function() {
            let far = [[10, 10], [11, 10], [11, 11]]
            for (let o of [{ polygonClipOuter: far }, { points: POINTS.slice(0, 2) }, { points: [[null, null, null], [1, 2, 'x']] }]) {
                let r = genDraw()([genSet({ ...o, legend: [1] }), genSet({})])
                assert.deepEqual([Object.keys(r.geos), r.legends, r.bands, r.warns.length], [['1'], [0, 5], ['1'], 1], json(o)) //J-ct
                assert.match(r.warns[0], /^\[WMaplibreglVue\] contourSets\[0\] 無法產生等值線\([^()]+\), 略過該等值線$/)
            }
            for (let points of [[], undefined, null]) {
                let r = genDraw()([genSet({ points, legend: [1] }), genSet({})])
                assert.deepEqual([Object.keys(r.geos), r.legends, r.bands, r.warns], [['1'], [0, 5], ['1'], []], json(points))
            }
        })

        it('色帶之面色為漸層色, 線色為 lineColor, 未給者同面色', function() {
            let map = fakeMap()
            renderContourSets(map, [genSet({ lineColor: 'rgb(1, 2, 3)' }), genSet({})], genTracked(), {})
            let colors = featuresOf(map, 'contour-agg-src').map((f) => [f.properties._kcs, f.properties.__fillColor, f.properties.__lineColor])
            let fills = colors.filter((v) => v[0] === 1).map((v) => v[1])
            assert.deepEqual([fills.length, new Set(fills).size, fills.every((v) => /^rgb/.test(v))], [5, 5, true])
            assert.deepEqual(colors, [...fills.map((v) => [0, v, 'rgb(1, 2, 3)']), ...fills.map((v) => [1, v, v])])
        })

        it('使用端函數拋錯者只略過該組並警告一次', function() {
            let boom = () => {
                throw new Error('boom')
            }
            for (let k of ['getColor', 'legendTextFormater', 'legendTextExtra']) {
                let r = genDraw()([genSet({}), genSet({ [k]: boom, legend: [1] }), genSet({})])
                assert.deepEqual([Object.keys(r.geos), r.legends, r.bands, r.warns.length], [['0', '2'], [5, 0, 5], ['0', '2'], 1], k) //J-ct
                assert.match(r.warns[0], /^\[WMaplibreglVue\] contourSets\[1\] .*Error: boom$/)
            }
        })

        it('執行期有效 → 無效 → 有效 → 隱藏: 色帶、圖例與點擊可查得之資料同步增減', function() {
            let draw = genDraw()
            let set = genSet({})
            let other = genSet({})
            let run = (o) => {
                let r = draw([Object.assign(set, o), other])
                return [Object.keys(r.geos).join(), r.legends[0], r.bands.join(), r.warns.length]
            }
            assert.deepEqual([run({}), run({ polygonClipOuter: [null] }), run({ polygonClipOuter: null })], [['0,1', 5, '0,1', 0], ['1', 0, '1', 1], ['0,1', 5, '0,1', 0]]) //J-ct
            let r = draw([Object.assign(set, { visible: false, polygonClipOuter: [null] }), other])
            assert.deepEqual([Object.keys(r.geos), r.bands, r.warns], [['1'], ['1'], []])
        })
    })

    describe('calcPanToCenter(panTo、centerTo)', function() {
        let calls = 0
        //視野為以 [24, 121] 為中心、經緯度範圍皆為 range 之假地圖
        let genMap = (range) => ({
            getBounds: () => {
                calls++
                return { getNorthEast: () => ({ lng: 121 + range / 2, lat: 24 + range / 2 }), getSouthWest: () => ({ lng: 121 - range / 2, lat: 24 - range / 2 }) }
            },
        })
        const BADS = [...BAD.map(([label, v]) => [label, v]), ['長度 0', []], ['長度 1', [24]], ['[null, 121.6]', [null, 121.6]], ['[\'\', 121.6]', ['', 121.6]], ['[false, 121.6]', [false, 121.6]], ['[[], 121.6]', [[], 121.6]], ['[true, 121.6]', [true, 121.6]],
            ['[\'0x18\', 121.6]', ['0x18', 121.6]], ['[24.6, null]', [24.6, null]], ['[NaN, 121.6]', [NaN, 121.6]], ['[\'abc\', 121.6]', ['abc', 121.6]], ['[95, 121.6]', [95, 121.6]], ['[-95, 121.6]', [-95, 121.6]], ['{ lat, lng }', { lat: 24, lng: 121 }]]

        it('座標無效者拋固定訊息, 且先於讀取地圖視野', function() {
            calls = 0
            for (let [label, v] of BADS) assert.throws(() => calcPanToCenter(genMap(1), v, {}), { message: MSG }, label) //J-pan
            assert.throws(() => calcPanToCenter(genMap(1), Object.defineProperty([0, 121], 0, { get: () => throwing('a').a }), {}), { message: MSG }) //J-pan 元素讀取即拋錯
            assert.equal(calls, 0)
        })

        it('地圖尚未建立: 不動作也不拋錯, 座標無效亦然', function() {
            for (let map of [null, undefined]) assert.deepEqual([calcPanToCenter(map, A, {}), calcPanToCenter(map, [null, 1], {}), calcPanToCenter(map)], [null, null, null]) //J-pan
        })

        it('數字字串加比率: 與數字相同(視野範圍 1 與 90)', function() {
            for (let range of [1, 90]) {
                for (let o of [{}, { ratioHorizontal: 0.4 }, { ratioVertical: 0.4 }, { ratioHorizontal: -0.3, ratioVertical: 0.2 }]) {
                    let exp = calcPanToCenter(genMap(range), [24.6, 121.5], o)
                    assert.ok(exp.every(Number.isFinite))
                    assert.deepEqual(calcPanToCenter(genMap(range), ['24.6', '121.5'], o), exp, `${range} ${json(o)}`) //J-pan
                }
            }
            assert.deepEqual(calcPanToCenter(genMap(90), ['24.6', '121.5'], { ratioHorizontal: 0.4 }), [24.6, 103.5])
        })

        it('偏移後之緯度夾在 ±90; 未逾者不變', function() {
            assert.deepEqual(calcPanToCenter(genMap(150), [60, 121.5], { ratioVertical: 0.5 }), [90, 121.5]) //J-pan
            assert.deepEqual(calcPanToCenter(genMap(150), [-60, 121.5], { ratioVertical: -0.5 }), [-90, 121.5]) //J-pan
            assert.deepEqual(calcPanToCenter(genMap(100), [60, 121.5], { ratioVertical: 0.5 }), [85, 121.5])
        })

        it('funLatLng 收到之座標與四至皆為數字, 偏移後之緯度已夾; 其回傳值照收數字字串, 不夾', function() {
            let got = null
            let run = (ll, ret, o) => calcPanToCenter(genMap(150), ll, {
                ...o,
                funLatLng: (...args) => {
                    got = args
                    return ret
                },
            })
            assert.deepEqual(run(['60', '121.5'], ['25', '122'], { ratioVertical: 0.5 }), [25, 122]) //J-pan
            let [ll, { bds, latLngNew, ...box }] = got
            assert.deepEqual([ll, latLngNew, box, bds.getNorthEast()], [[60, 121.5], [90, 121.5], { lngRange: 150, latRange: 150, lngMin: 46.5, lngMax: 196.5, latMin: -15, latMax: 135, ratioHorizontal: undefined, ratioVertical: 0.5 }, { lng: 196, lat: 99 }])
            for (let [label, v] of BADS) assert.throws(() => run(A, v), { message: MSG }, `回傳 ${label}`) //J-pan
        })

        it('傳入之座標不被改寫, 亦不交給 funLatLng', function() {
            let ll = [24, 121]
            let r = calcPanToCenter(genMap(1), ll, {
                ratioVertical: 0.5,
                funLatLng: (v, { latLngNew }) => {
                    v[0] = 1
                    latLngNew[1] = 120
                    return latLngNew
                }
            })
            assert.deepEqual([r, ll], [[24.25, 120], [24, 121]])
        })
    })

    describe('getMapObject().panTo', function() {
        let calls = []
        let genMap = () => ({
            panTo: (...args) => calls.push(args),
            getZoom() {
                return this.zoom
            },
            zoom: 7
        })
        beforeEach(function() {
            calls = []
        })

        it('陣列者由座標判定: 有效以數字移動, 無效拋固定訊息而不移動', function() {
            let mp = getMapObject(genMap())
            mp.panTo(['24', '121'], { duration: 0 })
            mp.panTo([24, 121, 5])
            assert.deepEqual(calls, [[[121, 24], { duration: 0 }], [[121, 24], undefined]]) //J-pan
            for (let v of [[null, 121.6], ['', 121.6], [true, 1], [95, 1], [24], []]) assert.throws(() => mp.panTo(v), { message: MSG }, json(v)) //J-pan
            assert.equal(calls.length, 2)
        })

        it('非陣列者原樣交給地圖; 其他方法之 this 為原地圖', function() {
            let mp = getMapObject(genMap())
            let ll = { lng: 121, lat: 24 }
            mp.panTo(ll, { a: 1 })
            assert.equal(calls[0][0], ll) //J-pan
            assert.deepEqual([calls[0][1], mp.getZoom(), getMapObject(null)], [{ a: 1 }, 7, null])
        })
    })

    describe('圖形之中心(calcPolylineCenter、calcPolygonCenter)', function() {
        it('數字之結果: 折線為第一條之中間頂點, 多邊形為重心', function() {
            for (let v of [LINE, [LINE, [D]], [[LINE], [[D]]]]) assert.deepEqual(calcPolylineCenter(v), B, json(v))
            for (let v of [RING, [RING], [[RING]], [...RING, A]]) assert.deepEqual(calcPolygonCenter(v), [24.5, 121.5], json(v))
            assert.deepEqual(calcPolylineCenter([[D], LINE]), D) //第一條只有一點者
        })

        it('多邊形有任一環不足 3 點者回 null', function() {
            for (let v of [[A, B], [RING, [A, A]], [RING, [A, B, A]], [[RING], [[A, B]]]]) assert.equal(calcPolygonCenter(v), null, json(v)) //J-pop
        })

        it('數字字串與數字同; 空陣列略去; 無效或無資料回 null', function() {
            for (let v of [RING, [RING], [[RING]], [[], RING], [[], [RING]]]) {
                assert.deepEqual([calcPolylineCenter(toStr(v)), calcPolygonCenter(toStr(v))], [C, [24.5, 121.5]], json(v)) //J-pop
            }
            for (let v of [undefined, null, 'abc', [], [[]], [[[]]], [null], [24, 121], [[null, 121], B, C, D], [A, B, [null, 122], D], [A, null, C, D], [A, B, C, [95, 1]]]) {
                assert.deepEqual([calcPolylineCenter(v), calcPolygonCenter(v)], [null, null], json(v)) //J-pop
            }
        })

        it('不改寫傳入之環', function() {
            let v = [...RING]
            calcPolygonCenter(v)
            assert.deepEqual(v, RING) //J-keep
        })
    })

    describe('popupPoint 與 popupFeatureById', function() {
        let Cmp = null
        let doc0 = globalThis.document
        let box = globalThis.__coords = { popups: [] }

        before(async function() {
            globalThis.document = { createElement: () => ({ style: {} }) }
            Cmp = (await loadWithStubs('src/components/WMaplibreglVue.vue', {
                './CmpPopupResizable.vue': 'export default {}',
                'maplibre-gl/dist/maplibre-gl.css': null,
                '../js/popupManager.mjs': `export const createDirectionalPopup = (map, lngLat) => { globalThis.__coords.popups.push(lngLat); return { remove() {} } }
                    export const recheckSinglePopupDir = (map, p) => p
                    export const hasPopupSlot = () => false
                    export const registerIconImage = () => Promise.resolve()`,
            }, 'unit-coords')).default
        })

        after(function() {
            delete globalThis.__coords
            if (doc0 === undefined) delete globalThis.document
            else globalThis.document = doc0
        })

        //呼叫公開方法, 回傳其回傳值、所開彈窗之位置與 active* 是否維持原值
        function run(method, arg, data = {}) {
            box.popups = []
            let act0 = { activePoint: 'p0', activePointSet: 's0', activePolylineSet: 'l0', activePolygonSet: 'g0' }
            let vm = {
                map: {},
                pointSets: [],
                polylineSets: [],
                polygonSets: [],
                popupPosition: 'top',
                ...act0,
                ...data,
                $refs: {},
                $nextTick: (f) => f(),
                closeAllPopupsIfOnlyone() {},
            }
            let r = Cmp.methods[method].call(vm, arg)
            return { r, popups: box.popups, same: Object.keys(act0).every((k) => vm[k] === act0[k]) }
        }
        let none = { r: null, popups: [], same: true }

        it('popupPoint: 座標無效回 null, 不開彈窗, 不改目前之點', function() {
            for (let [label, v] of BAD) {
                assert.deepEqual([run('popupPoint', { point: { latLng: [v, 121.6] } }), run('popupPoint', { point: { latLng: [24.6, v] } }), run('popupPoint', { point: { latLng: v } })], [none, none, none], label) //J-pop
            }
            assert.deepEqual([run('popupPoint', { point: { latLng: [95, 121.6] } }), run('popupPoint', { point: { latLng: [24] } })], [none, none]) //J-pop
        })

        it('popupPoint: 有效者(含數字字串)以數字開窗並回傳數字', function() {
            for (let latLng of [[24.6, 121.6], ['24.6', '121.6'], [24.6, 121.6, 5]]) {
                assert.deepEqual(run('popupPoint', { point: { latLng, title: 't' } }), { r: [24.6, 121.6], popups: [[121.6, 24.6]], same: false }, json(latLng)) //J-pop
            }
        })

        it('popupFeatureById: 數字字串以數字開窗並回傳數字; 無效頂點置於首位與中間、無資料皆回 null', function() {
            for (let [id, key, center] of [['polylineSet-0', 'polylineSets', C], ['polygonSet-0', 'polygonSets', [24.5, 121.5]]]) {
                let go = (latLngs) => run('popupFeatureById', id, { [key]: [{ latLngs }] })
                for (let v of [RING, toStr(RING), [toStr(RING)]]) assert.deepEqual(go(v), { r: center, popups: [[center[1], center[0]]], same: false }, `${id} ${json(v)}`) //J-pop
                for (let v of [[[null, 121], B, C, D], [A, B, [null, 122], D], [null, B, C, D], [A, null, C, D], [], undefined]) assert.deepEqual(go(v), none, `${id} ${json(v)}`) //J-pop
            }
        })

        it('panTo、centerTo: 有效者以數字移動, 無效者拋錯而不移動, 地圖尚未建立者不動作', function() {
            let calls = []
            let map = { getBounds: () => ({ getNorthEast: () => ({ lng: 122, lat: 25 }), getSouthWest: () => ({ lng: 120, lat: 23 }) }), panTo: (...args) => calls.push(args) }
            let vm = { map, panTo: (...args) => Cmp.methods.panTo.apply(vm, args) }
            Cmp.methods.panTo.call(vm, ['24', '121'], { ratioHorizontal: 0.5 })
            Cmp.methods.centerTo.call(vm, ['25', '122'])
            assert.deepEqual(calls, [[[120.5, 24]], [[122, 25]]]) //J-pan
            for (let v of [undefined, null, [], [null, 121]]) {
                assert.throws(() => Cmp.methods.panTo.call(vm, v), { message: MSG }) //J-pan
                assert.throws(() => Cmp.methods.centerTo.call(vm, v), { message: MSG }) //J-pan
            }
            assert.throws(() => Cmp.methods.panTo.call(vm, A, { funLatLng: () => {} }), { message: MSG }) //J-pan
            vm.map = null
            for (let v of [A, [null, 121], undefined]) assert.equal(Cmp.methods.panTo.call(vm, v), undefined) //J-pan
            assert.equal(calls.length, 2)
        })
    })

})
