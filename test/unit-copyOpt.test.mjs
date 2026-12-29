// unit: 使用端設定之複製、走訪與寫回(src/js/copyOpt.mjs), 及其於元件之效果——設定內之存取器讀取拋錯、設定凍結時, 其餘設定與資料照常生效
//
// 規格句(以下代稱):
//   J-copy  sgud/rule/rulebook_opts.md 之 R21: 使用端給之設定只經同一支安全複製進入元件; 讀取拋錯之鍵視為未給, 其餘照複製; 不改寫原件
//   J-write R21: 寫回使用端設定而寫不進者(凍結、只有 getter)不拋錯, 元件內部之狀態照常更新
//   J-once  R21: 圖徵資料之凍結、走訪與比較記下已造訪之物件, 循環參照不拋錯, 共用之物件只處理一次; 比較結果與 lodash isEqual 相同, 惟循環之圈數不同而逐層內容相同者可能視為相同
//   J-pos   @vue-prop opt.popupPosition 預設 'top'、opt.tooltipPosition 預設 'left': 無效視為未給; 執行中改為無效值者與未給相同
import assert from 'assert/strict'
import vmNode from 'vm'
import cloneDeep from 'lodash-es/cloneDeep.js'
import isEqual from 'lodash-es/isEqual.js'
import { copyOpt, touchOpt, isEqualOpt, readOptItem, listOpt, writeOpt } from '../src/js/copyOpt.mjs'
import { renderImageSets, renderPointSets } from '../src/js/layerRenderers.mjs'
import { loadMountOpt } from './tools/mountOpt.mjs'


//於 o 加上讀取即拋錯之鍵
function bomb(o, ...keys) {
    keys.forEach((k) => {
        Object.defineProperty(o, k, {
            enumerable: true,
            configurable: true,
            get() {
                throw new Error(`讀取 ${k}`)
            },
        })
    })
    return o
}

function freezeDeep(v) {
    if (v === null || typeof v !== 'object') return v
    Object.values(v).forEach(freezeDeep)
    return Object.freeze(v)
}

class Row {
    constructor(o) {
        Object.assign(this, o)
    }
}


describe('unit-copyOpt', function() {

    describe('copyOpt', function() {

        it('結果與 lodash cloneDeep 相同: 巢狀物件與陣列、類別實例、無原型物件、Symbol 鍵、Date、Map、Set、TypedArray、RegExp、函數、原始值', function() {
            let s = Symbol('s')
            let f = () => {}
            let hidden = { a: 1 }
            Object.defineProperty(hidden, 'no', { value: 1, enumerable: false })
            for (let v of [
                { a: 1, b: { c: [1, { d: 'x' }, [2, 3]] }, f, u: undefined, n: null },
                [1, [2, [3]], { a: 1 }],
                new Row({ a: { b: 1 } }),
                Object.assign(Object.create(null), { a: [1] }),
                { [s]: { a: 1 }, b: 2 },
                { d: new Date(5), m: new Map([[1, { a: 1 }]]), s: new Set([1, 2]), t: new Float32Array([1, 2]), r: /x/g, b: Object(1) },
                hidden,
                JSON.parse('{"__proto__":{"x":1},"a":1}'),
                f, 5, 'x', true, null, undefined, NaN, s, 10n,
            ]) {
                let r = copyOpt(v)
                assert.deepEqual(r, cloneDeep([v])[0]) //J-copy
                if (v !== null && typeof v === 'object') assert.notEqual(r, v)
            }
            let src = { a: { b: [1] }, d: new Date(5) }
            let r = copyOpt(src)
            assert.ok(r.a !== src.a && r.a.b !== src.a.b && r.d !== src.d, '各層皆為新物件')
        })

        it('來自其他環境之物件與陣列照複製; 其讀取拋錯之鍵同樣略去', function() {
            let r = copyOpt(vmNode.runInNewContext('({ a: [1, { b: 2 }], get x() { throw new Error("讀取") } })'))
            assert.deepEqual(JSON.parse(JSON.stringify(r)), { a: [1, { b: 2 }] })
            assert.deepEqual([Object.keys(r), Array.isArray(r.a)], [['a'], true])
        })

        it('共用參照仍共用, 循環參照不致無窮遞迴', function() {
            let shared = { x: 1 }
            let v = { a: shared, b: [shared] }
            v.self = v
            let r = copyOpt(v)
            assert.equal(r.a, r.b[0])
            assert.equal(r.self, r)
            assert.notEqual(r.a, shared)
            let list = [1]
            list.push(list)
            let q = copyOpt({ a: list, b: list })
            assert.equal(q.a, q.b)
            assert.equal(q.a[1], q.a)
            assert.notEqual(q.a, list)
        })

        it('類別實例之自有鍵不經原型上之 setter, 複本可改寫、可刪除', function() {
            class S {
                get a() {
                    return 0
                }

                set a(v) {
                    throw new Error('setter')
                }
            }
            let src = Object.defineProperty(new S(), 'a', { value: 1, writable: true, enumerable: true, configurable: true })
            let r = copyOpt(src)
            assert.deepEqual([r.a, r instanceof S], [1, true])
            r.a = 2
            assert.deepEqual([r.a, src.a, delete r.a], [2, 1, true])
        })

        it('讀取拋錯之鍵略去、陣列之該元素為 undefined, 其餘照複製; 原件不變', function() {
            let v = bomb({ a: 1, b: bomb({ c: 2 }, 'x'), d: [1, 2, 3] }, 'y')
            Object.defineProperty(v.d, 1, {
                enumerable: true,
                get() {
                    throw new Error('讀取元素')
                }
            })
            let r = copyOpt(v)
            assert.deepEqual(r, { a: 1, b: { c: 2 }, d: [1, undefined, 3] }) //J-copy
            assert.deepEqual([Object.keys(v), Object.keys(v.b)], [['a', 'b', 'd', 'y'], ['c', 'x']], '原件不變')
        })

        it('存取器只讀取一次, 複製後為一般值', function() {
            let n = 0
            let r = copyOpt({
                get a() {
                    return ++n
                }
            })
            assert.deepEqual([r.a, r.a, n], [1, 1, 1])
        })

        it('整個無法讀取者(已撤銷之 Proxy)為 undefined, 於他物件內者略去; 只能讀到一半者不留半份給他處', function() {
            let p = Proxy.revocable({}, {})
            let q = Proxy.revocable([], {})
            p.revoke()
            q.revoke()
            assert.equal(copyOpt(p.proxy), undefined)
            assert.equal(copyOpt(q.proxy), undefined)
            assert.deepEqual(copyOpt({ a: 1, p: p.proxy, l: [q.proxy, 2] }), { a: 1, l: [undefined, 2] })
            let half = new Proxy({ a: 1 }, {
                ownKeys() {
                    throw new Error('列舉')
                }
            })
            assert.deepEqual(copyOpt({ x: half, y: half, z: 1 }), { z: 1 })
        })

        it('巢狀過深者(1000 層以上)該處起視為未給, 不以堆疊溢位收場', function() {
            for (let [label, wrap, next, cut] of [
                ['物件', (v) => ({ c: v }), (p) => p.c, {}],
                ['陣列', (v) => [v], (p) => p[0], [undefined]],
            ]) {
                let mk = (n) => {
                    let v = { end: 1, no: null }
                    for (let i = 1; i < n; i++) v = wrap(v)
                    return v
                }
                //[層數, 最內一層]
                let walk = (v) => {
                    let r = [0, null]
                    for (let p = v; p; p = next(p)) r = [r[0] + 1, p]
                    return r
                }
                assert.deepEqual([1000, 1001, 50000].map((n) => walk(copyOpt(mk(n)))), [[1000, { end: 1, no: null }], [1000, cut], [1000, cut]], label)
            }
        })

        it('無法複製之物件(Error、Promise、WeakMap)保留原參照, 不變成空物件', function() {
            for (let v of [new Error('x'), Promise.resolve(1), new WeakMap()]) {
                assert.equal(copyOpt({ v }).v, v)
                assert.equal(copyOpt(v), v)
            }
        })
    })

    describe('listOpt、readOptItem', function() {

        it('listOpt 列出原參照, 讀取拋錯之元素為 undefined; 非陣列(含類陣列、已撤銷之 Proxy)為 null', function() {
            let a = { x: 1 }
            let arr = [a, 1, 2]
            Object.defineProperty(arr, 1, {
                get() {
                    throw new Error('讀取元素')
                }
            })
            let r = listOpt(arr)
            assert.deepEqual(r, [a, undefined, 2])
            assert.equal(r[0], a)
            assert.deepEqual(listOpt([]), [])
            let p = Proxy.revocable([], {})
            p.revoke()
            let half = new Proxy([1], {
                get() {
                    throw new Error('讀取')
                }
            })
            for (let v of [null, undefined, 'ab', 5, {}, { length: 1, 0: 1 }, p.proxy, half]) assert.equal(listOpt(v), null)
        })

        it('readOptItem 以索引(數字或字串)取一元素, 超出範圍、非陣列、讀取拋錯者為 undefined', function() {
            let a = { x: 1 }
            assert.equal(readOptItem([0, a], 1), a)
            assert.equal(readOptItem([0, a], '1'), a)
            for (let [v, i] of [[[0], 1], [null, 0], [{ 0: 1 }, 0], [bomb([], '0'), 0]]) assert.equal(readOptItem(v, i), undefined)
        })
    })

    describe('writeOpt', function() {

        it('已有之鍵直接賦值並回 true(含值為 false、undefined); 沒有之鍵以 add 新增, 未給 add 者直接新增', function() {
            let o = { a: 1 }
            let adds = []
            let add = (t, k, v) => {
                adds.push(k)
                t[k] = v
                return v
            }
            assert.deepEqual([writeOpt(o, 'a', false, add), writeOpt(o, 'b', false, add), writeOpt(o, 'c', 3), writeOpt(o, 'a', undefined)], [true, true, true, true])
            assert.deepEqual([o, adds], [{ a: undefined, b: false, c: 3 }, ['b']])
        })

        it('寫不進者回 false 而不拋錯: 凍結、不可擴充、只有 getter、setter 拋錯、add 拋錯或未加入、非物件', function() {
            let throwing = () => {
                throw new Error('寫入')
            }
            let o = {}
            Object.defineProperty(o, 'k', { get: () => 1, set: throwing, configurable: true })
            for (let [t, k, add] of [
                [Object.freeze({ k: 1 }), 'k'],
                [Object.freeze({}), 'k'],
                [Object.preventExtensions({}), 'k', throwing],
                [Object.defineProperty({}, 'k', { get: () => 1 }), 'k'],
                [o, 'k'],
                [{}, 'k', throwing],
                [{}, 'k', () => 5],
                [null, 'k'],
                [undefined, 'k'],
            ]) assert.equal(writeOpt(t, k, 2, add), false) //J-write
            let n = 0
            writeOpt(Object.preventExtensions({}), 'k', 1, () => {
                n++
            })
            assert.equal(n, 0, '不可擴充者不呼叫 add')
        })
    })

    describe('真實掛載', function() {
        this.timeout(60000)
        let T = null

        before(async function() {
            T = await loadMountOpt('unit-copyOpt')
            T.Vue.config.productionTip = false
        })

        after(function() {
            T.cleanup()
        })

        afterEach(function() {
            assert.deepEqual(T.errors.splice(0), []) //監看內拋出者由 Vue 攔下, 於此斷言
        })

        const ring = [[23, 121], [23, 121.1], [23.1, 121.1]]
        const mkSets = {
            imageSets: () => [{ title: 'a', image: { url: 'u', latMin: 22, latMax: 23, lngMin: 120, lngMax: 121 } }],
            pointSets: () => [{ title: 'a', size: '12', points: [{ latLng: [23, 121], title: 'p' }, [24, 121]] }],
            polylineSets: () => [{ title: 'a', lineWidth: '2', latLngs: ring.map((v) => [...v]) }],
            polygonSets: () => [{ title: 'a', latLngs: ring.map((v) => [...v]) }],
            geojsonSets: () => [{ title: 'a', geojson: { type: 'FeatureCollection', features: [] } }],
            contourSets: () => [{ title: 'a', points: [[23, 121, 1], [23.5, 121.2, 2], [24, 121, 3]] }],
        }
        const TYPES = Object.keys(mkSets)
        const mkOpt = () => ({
            zoom: 8,
            center: [23.5, 121],
            popupPosition: 'bottom',
            tooltipPosition: 'right',
            panelsOrder: ['scale', 'zoom'],
            popupResize: { resizable: true, width: 222 },
            panelLabels: { title: 'T', useItems: ['lat'] },
            panelItems: { position: 'bottomleft' },
            panelBaseMaps: { baseMaps: [{ name: 'b', url: 'https://x/{z}/{x}/{y}.png', visible: true }] },
            ...Object.fromEntries(TYPES.map((t) => [t, mkSets[t]()])),
        })
        //設定計算之結果
        const readCfg = (vm) => cloneDeep({
            zoom: vm.currentZoom,
            center: vm.currentCenter,
            popupPosition: vm.popupPosition,
            tooltipPosition: vm.tooltipPosition,
            panelsOrder: vm.panelsOrder,
            popupResize: vm.popupResizeCfg,
            panelLabels: vm.panelLabels,
            panelItems: vm.panelItems,
            baseMaps: vm.panelBaseMaps.baseMaps,
        })

        it('單一設定鍵讀取拋錯(最外層之任一鍵): 該鍵視為未給, 其餘設定與六型資料照常; 其後之變更仍受監看', async function() {
            for (let key of [...Object.keys(mkOpt()), 'pointSetsClick', 'clusterPoints', '自訂']) {
                let opt = mkOpt()
                delete opt[key]
                let want = await T.mount(opt)
                let got = await T.mount(bomb(mkOpt(), key))
                assert.deepEqual(readCfg(got), readCfg(want), key) //J-copy
                assert.deepEqual(T.read(got), T.read(want), key) //J-copy
                //其後改設定與資料
                let kc = key === 'panelLabels' ? 'panelItems' : 'panelLabels'
                got.opt[kc] = { title: 'NEW' }
                let kd = key === 'polylineSets' ? 'polygonSets' : 'polylineSets'
                got.opt[kd].push({ ...mkSets[kd]()[0], title: 'NEW' })
                await T.settle()
                assert.deepEqual([got[kc].title, got[kd].map((v) => v.title)], ['NEW', ['a', 'NEW']], key) //J-copy
                want.$destroy()
                got.$destroy()
            }
        })

        it('設定物件內層之鍵讀取拋錯: 只該鍵視為未給', async function() {
            for (let [path, read, want] of [
                [(o) => bomb(o.popupResize, 'width'), (vm) => [vm.popupResizeCfg.resizable, vm.popupResizeCfg.width], [true, 400]],
                [(o) => bomb(o.popupResize, 'resizeModes'), (vm) => [vm.popupResizeCfg.resizeModes.length, vm.popupResizeCfg.width], [8, 222]],
                [(o) => bomb(o.panelLabels, 'title'), (vm) => vm.panelLabels.useItems, ['lat']],
                [(o) => bomb(o.panelLabels, '自訂'), (vm) => [vm.panelLabels.title, vm.panelLabels.useItems], ['T', ['lat']]],
                [(o) => bomb(o.panelBaseMaps.baseMaps[0], 'name'), (vm) => vm.panelBaseMaps.baseMaps.map((v) => [v.url, v.visible]), [['https://x/{z}/{x}/{y}.png', true]]],
            ]) {
                let opt = mkOpt()
                path(opt)
                let vm = await T.mount(opt)
                assert.deepEqual(cloneDeep(read(vm)), want) //J-copy
                assert.equal(vm.popupPosition, 'bottom')
                vm.$destroy()
            }
        })

        it('六型集合之內層鍵讀取拋錯: 該組其餘各鍵、其他組與其他型別照常', async function() {
            for (let t of TYPES) {
                let mk = (key) => {
                    let sets = [...mkSets[t](), { ...mkSets[t]()[0], title: 'b', info: { a: 1 } }]
                    if (key === 'msg') bomb(sets[1], 'msg')
                    if (key === 'info') bomb(sets[1].info, 'b')
                    return { ...mkOpt(), [t]: sets }
                }
                let want = await T.mount(mk())
                for (let key of ['msg', 'info']) {
                    let got = await T.mount(mk(key))
                    assert.deepEqual(T.read(got), T.read(want), `${t} ${key}`) //J-copy
                    got.$destroy()
                }
                want.$destroy()
            }
        })

        it('點之任一鍵讀取拋錯: 該點其餘各鍵與其他點照常', async function() {
            let opt = mkOpt()
            bomb(opt.pointSets[0].points[0], 'title')
            let vm = await T.mount(opt)
            assert.deepEqual(vm.pointSets[0].points.map((p) => [p.title, p.latLng, p.radius]), [['', [23, 121], 12], ['', [24, 121], 12]]) //J-copy
            vm.$destroy()
        })

        it('整份凍結之 opt: 掛載、使用者平移縮放、面板切換顯隱皆不拋錯, 元件內部狀態照常更新; 結果同未凍結者', async function() {
            let want = await T.mount(mkOpt())
            let got = await T.mount(freezeDeep(mkOpt()))
            assert.deepEqual(T.read(got), T.read(want)) //J-copy
            assert.deepEqual(readCfg(got), readCfg(want))
            got.map.userMove([24, 120], 9)
            await T.settle()
            assert.deepEqual([got.currentZoom, got.currentCenter, got.opt.zoom], [9, [24, 120], 8]) //J-write
            got.toggleItemVisible(0)
            got.toggleOverlayVisible(0)
            await T.settle()
            assert.equal(got.items[0].visible, !want.items[0].visible) //J-write
            want.$destroy()
            got.$destroy()
        })

        it('掛載、平移、改設定與改資料後, 使用端之原件只有位姿與顯隱被寫回, 其餘鍵與值不變', async function() {
            let opt = mkOpt()
            opt.pointSets[0].title = 5
            opt.pointSets[0].points[0].size = 'abc'
            opt.contourSets[0].order = '3'
            opt.panelBaseMaps.baseMaps[0].opacity = 0.5
            let before = cloneDeep(opt)
            let vm = await T.mount(opt)
            vm.map.userMove([24, 120], 9)
            await T.settle()
            assert.deepEqual(cloneDeep(vm.opt), { ...before, zoom: 9, center: [24, 120] }) //J-copy
            vm.$destroy()
        })

        it('類別實例之集合: 設定鍵視為未給, 圖形資料與自訂欄位保留; 由面板切換之顯隱不因其後改其他組而還原', async function() {
            let raw = new Row({ ...mkSets.polylineSets()[0], visible: false, lineColor: 'red', order: 3, 自訂: 'c' })
            let vm = await T.mount({ ...mkOpt(), polylineSets: [raw, ...mkSets.polylineSets()] })
            let s = vm.polylineSets[0]
            assert.deepEqual([s.title, s.visible, s.lineColor, s.lineWidth, s.order, s.latLngs.length, s.自訂], ['', true, 'rgba(0,150,255,1)', 3, null, 3, 'c']) //J-copy
            let i = vm.items.findIndex((v) => v.updatePath === 'polylineSets.0.visible')
            vm.toggleItemVisible(i)
            T.Vue.set(vm.opt.polylineSets[1], 'visible', false)
            await T.settle()
            assert.deepEqual(vm.polylineSets.map((v) => v.visible), [false, false])
            vm.$destroy()
        })

        it('資料含循環參照(點之自訂欄位、座標陣列含自身): 不拋錯, 各組照常交付繪製; 循環保留', async function() {
            let meta = { name: 'a' }
            meta.self = meta
            let loop = ring.map((v) => [...v])
            loop.push(loop)
            let vm = await T.mount({ ...mkOpt(), pointSets: [{ points: [{ latLng: [24, 121], title: 'p', meta }] }], polylineSets: [{ title: '循環', latLngs: loop }, { title: '正常', latLngs: ring }] })
            let pt = vm.map.drawn.pointSets[0].points[0]
            assert.deepEqual([pt.title, pt.meta.name, pt.meta.self === pt.meta, Object.isFrozen(pt)], ['p', 'a', true, true]) //J-once
            assert.deepEqual(vm.map.drawn.polylineSets.map((v) => v.title), ['循環', '正常'])
            vm.opt.pointSets[0].points[0].title = 'q'
            vm.opt.polylineSets[1].title = '正常2'
            await T.settle()
            assert.deepEqual([vm.map.drawn.pointSets[0].points[0].title, vm.map.drawn.polylineSets[1].title], ['q', '正常2'])
            vm.$destroy()
        })

        it('資料內共用之物件只處理一次: 計算量隨物件數而非使用處數增加; 30 層共用者之掛載與變更照常完成', async function() {
            //d 層, 每層兩處指向同一個下層: 物件 d + 1 個, 展開後 2^d 處
            let share = (d, x = { v: 1 }) => {
                for (let i = 0; i < d; i++) x = { a: x, b: x }
                return x
            }
            let mount = async (d) => {
                let freeze = Object.freeze
                let n = 0
                Object.freeze = (v) => {
                    n++
                    return freeze(v)
                }
                try {
                    return [await T.mount({ ...mkOpt(), pointSets: [{ title: 's', points: [{ latLng: [24, 121], x: share(d) }] }] }), () => n]
                }
                finally {
                    Object.freeze = freeze
                }
            }
            let [[vm4, n4], [vm12, n12]] = [await mount(4), await mount(12)]
            assert.equal(n12() - n4(), 8) //J-once
            vm4.$destroy()
            vm12.$destroy()
            //比較亦同: 先驗 12 層, 倍增者於此即失敗, 不停在 30 層
            let reads = 0
            let spy = () => Object.defineProperty({}, 'v', {
                enumerable: true,
                get: () => {
                    reads++
                    return 1
                },
            })
            assert.equal(isEqualOpt(share(12, spy()), share(12, spy())), true)
            assert.equal(reads, 2) //J-once
            let [vm] = await mount(30)
            vm.opt.pointSets = [{ title: 's2', points: [{ latLng: [24, 121], x: share(30) }] }]
            await T.settle()
            assert.equal(vm.map.drawn.pointSets[0].title, 's2')
            vm.$destroy()
        })

        it('popupPoint 給不在清單之點: 該物件不被改寫(不成為響應式資料), 其讀取拋錯之鍵視為未給', async function() {
            let vm = await T.mount(mkOpt())
            vm.$nextTick = () => {} //彈窗之繪製須有 DOM, 不屬本案
            let point = { id: 'x', latLng: [23.2, 121.2], radius: 7, 自訂: { a: 1 } }
            assert.deepEqual(vm.popupPoint({ point }), [23.2, 121.2])
            assert.equal(vm.activePoint.自訂.a, 1)
            assert.deepEqual([point, point.latLng, point.自訂].map((o) => Object.getOwnPropertyNames(o).includes('__ob__')), [false, false, false]) //J-copy
            assert.equal(Object.getOwnPropertyDescriptor(point, 'radius').get, undefined)
            assert.deepEqual(vm.popupPoint({ point: bomb({ id: 'y', latLng: [23.3, 121.3] }, 'title', 'radius', 'type') }), [23.3, 121.3]) //J-copy
            assert.equal(vm.activePoint.id, 'y')
            assert.equal(vm.popupPoint({ point: bomb({ id: 'z' }, 'latLng') }), null)
            vm.$destroy()
        })

        it('掛載中使用端之存取器於讀取時銷毀元件: 其後之資料鍵不再讀取', async function() {
            let vm = null
            let reads = []
            let opt = mkOpt()
            TYPES.forEach((k) => {
                let v = opt[k]
                Object.defineProperty(opt, k, {
                    enumerable: true,
                    configurable: true,
                    get() {
                        if (vm) {
                            reads.push(k)
                            if (!vm.destroyed) vm.$destroy()
                        }
                        return v
                    },
                })
            })
            //loading 於建圖時即發, 早於資料鍵之監看; 由此取得元件
            await T.mount(opt, {
                load: false,
                on: {
                    loading() {
                        vm = this
                    },
                },
            })
            assert.equal(vm.destroyed, true)
            assert.deepEqual([...new Set(reads)], ['imageSets'])
        })

        it('執行中把 popupPosition、tooltipPosition 改為無效值: 回到預設, 與未給相同', async function() {
            for (let [key, def, ok] of [['popupPosition', 'top', 'bottom'], ['tooltipPosition', 'left', 'right']]) {
                for (let bad of ['abc', null, undefined, 5, 'Top']) {
                    let vm = await T.mount({ ...mkOpt(), [key]: ok })
                    assert.equal(vm[key], ok)
                    vm.opt[key] = bad
                    await T.settle()
                    assert.equal(vm[key], def, `${key}=${bad}`) //J-pos
                    vm.$destroy()
                }
                let vm = await T.mount({ ...mkOpt(), [key]: ok })
                let next = mkOpt()
                delete next[key]
                T.setOpt(vm, next)
                await T.settle()
                assert.equal(vm[key], def, `${key} 換新 opt 而未給`) //J-pos
                vm.$destroy()
            }
        })
    })

    describe('isEqualOpt', function() {

        it('任兩值之比較結果皆與 lodash isEqual 相同: 物件、陣列、類別實例、Map、Set、日期、TypedArray、函數、共用與循環參照、原始值', function() {
            let loop = (o) => Object.assign(o, { self: o })
            let loop2 = (o) => {
                o.self = { ...o, self: o }
                return o
            }
            let share = (v) => ({ p: v, q: v })
            let f = () => {}
            let vs = () => [
                { a: 1, b: [1, { c: 'x' }] }, { b: [1, { c: 'x' }], a: 1 }, { a: 1, b: [1, { c: 'y' }] }, { a: 1 }, { a: 1, u: undefined }, {}, [],
                [1, 2], [2, 1], [1, [2]], [undefined], new Array(1), [[23, 121], [24, 121]], [[23, 121], [24, 122]],
                new Row({ a: 1 }), Object.assign(Object.create(null), { a: 1 }),
                share({ x: 1 }), { p: { x: 1 }, q: { x: 1 } }, { p: { x: 1 }, q: { x: 2 } }, { p: { x: 2 }, q: { x: 1 } },
                loop({ a: 1 }), loop({ a: 2 }), loop2({ a: 3 }),
                new Map([[{ k: 1 }, { v: 1 }], [{ k: 2 }, { v: 2 }]]), new Map([[{ k: 2 }, { v: 2 }], [{ k: 1 }, { v: 1 }]]), new Map([[{ k: 1 }, { v: 2 }]]),
                new Set([{ a: 1 }, { a: 2 }]), new Set([{ a: 2 }, { a: 1 }]), new Set([{ a: 1 }, { a: 3 }]),
                new Date(1), new Date(2), new Float32Array([1, 2]), new Float32Array([1, 3]), /x/, /x/g,
                f, () => {}, 0, -0, NaN, 1, '1', '', null, undefined, true,
            ]
            let [as, bs] = [vs(), vs()]
            let num = 0
            as.forEach((a, i) => bs.forEach((b, j) => {
                let exp = isEqual(a, b)
                if (exp && i !== j) num++
                assert.equal(isEqualOpt(a, b), exp, `${i} ${j}`) //J-once: 結果相同
            }))
            assert.ok(num > 5, String(num)) //相等而非同一筆者亦比到
            //唯一不同: 循環參照之圈數不同而逐層內容相同者可視為相同
            assert.deepEqual([isEqual, isEqualOpt].map((fun) => fun(loop2({ a: 1 }), loop({ a: 1 }))), [false, true])
            assert.equal(isEqualOpt(loop2({ a: 1 }), loop({ a: 2 })), false)
        })

        it('Map、Set 之成員次序不同而又於他處引用者: 試配時不同之一對不視為相同', function() {
            for (let wrap of [(v) => new Set(v), (v) => new Map(v.map((m) => [m, m]))]) {
                //p 為成員之一; 比較 s 時, 甲之成員 0 先與乙之首位(成員 1)試配而不同
                let mk = (order, i) => {
                    let ms = [{ k: 1 }, { k: 2 }]
                    return { s: wrap(order.map((j) => ms[j])), p: ms[i] }
                }
                for (let i of [0, 1]) {
                    let [a, b] = [mk([0, 1], 0), mk([1, 0], i)]
                    assert.deepEqual([isEqual(a, b), isEqualOpt(a, b)], [i === 0, i === 0], `${i}`) //J-once: 結果相同
                }
            }
        })

        let n = 0
        //d 層, 每層兩處指向同一個下層; 最底層之值被讀取時計次
        let share = (d) => {
            let x = {
                get v() {
                    n++
                    return 1
                },
            }
            for (let i = 0; i < d; i++) x = { a: x, b: x }
            return x
        }

        it('同一對物件只比一次, 所需次數不隨共用之層數倍增', function() {
            let count = (d) => {
                n = 0
                assert.equal(isEqualOpt(share(d), share(d)), true)
                return n
            }
            for (let d of [12, 30]) assert.equal(count(d), 2, `${d} 層`) //J-once: 兩份各讀一次; 先淺後深, 倍增者於 12 層即失敗
        })

        it('再次繪製內容相同之點集合、影像集合, 與只改透明度之影像: 比較次數不隨共用之層數倍增, 且不重送資料、不重載圖片', function() {
            let url = 'data:image/png;base64,AAAA'
            let image = (d) => ({ url, lngMin: 120, lngMax: 121, latMin: 23, latMax: 24, x: share(d) })
            let cases = {
                點集合: [renderPointSets, (d) => ({ kid: 'k', visible: true, points: [{ latLng: [24, 121], x: share(d) }] })],
                影像集合: [renderImageSets, (d) => ({ kid: 'k', visible: true, image: image(d) })],
                只改透明度: [renderImageSets, (d, i) => ({ opacity: i ? 0.5 : 1, kid: 'k', visible: true, image: image(d) })],
            }
            for (let [label, [render, mk]] of Object.entries(cases)) {
                let count = (d) => {
                    let [sources, layers, sent, painted] = [{}, {}, 0, 0]
                    let map = {
                        style: {},
                        getSource: (id) => sources[id],
                        addSource: (id) => {
                            sources[id] = { setData: () => sent++, updateImage: () => sent++ }
                        },
                        getLayer: (id) => layers[id],
                        addLayer: (l) => {
                            layers[l.id] = l
                        },
                        setPaintProperty: () => painted++,
                        setLayoutProperty() {},
                        moveLayer() {},
                        on() {},
                        off() {},
                        getCanvas: () => ({ style: {} }),
                    }
                    let tracked = { sourceIds: [], layerIds: [] }
                    let draw = (set) => render === renderPointSets ? render(map, [set], { enabled: false }, tracked, { getDisplayOrderByType: () => false }, { src: '', size: [24, 40], key: 'def' }) : render(map, [set], tracked, { getDisplayOrderByType: () => false })
                    draw(mk(d, 0))
                    assert.equal(tracked.sourceIds.length, 1, label)
                    n = 0
                    draw(mk(d, 1))
                    assert.deepEqual([sent, painted], [0, label === '只改透明度' ? 1 : 0], label) //內容相同者連樣式亦不改寫
                    return n
                }
                assert.deepEqual([count(4), count(12)], [2, 2], label) //J-once: 前後兩份各讀一次
            }
        })
    })

    describe('touchOpt(監看之相依收集)', function() {

        it('走訪各層之鍵與陣列元素各一次; 讀取拋錯之鍵略過而續讀其後者; 凍結者、標記不觀察者、函數與類別以外之值不走訪', function() {
            let log = []
            let spy = (name, o) => new Proxy(o, {
                get(t, k) {
                    if (typeof k === 'string' && !k.startsWith('__v')) log.push(`${name}.${k}`)
                    return t[k]
                }
            })
            let shared = spy('s', { x: 1 })
            let v = spy('o', bomb({ a: spy('a', { b: 1 }) }, 'boom'))
            Object.defineProperty(v, 'z', { value: spy('l', [shared, shared]), enumerable: true, configurable: true })
            touchOpt(v)
            assert.deepEqual(log.filter((k) => !/length$/.test(k)), ['o.a', 'a.b', 'o.boom', 'o.z', 'l.0', 's.x', 'l.1'])
            log = []
            touchOpt(Object.freeze(spy('f', { a: 1 })))
            touchOpt(Object.freeze({ a: spy('f', { a: 1 }) }))
            touchOpt({ __v_skip: true, a: spy('k', { a: 1 }) })
            assert.deepEqual(log, [])
            touchOpt({ __v_isRef: true, value: spy('r', { a: 1 }), other: spy('n', { a: 1 }) })
            assert.deepEqual(log, ['r.a'])
            for (let x of [null, undefined, 5, 'x', () => {}]) touchOpt(x)
            log = []
            touchOpt({ f: Object.assign(() => {}, { a: spy('f', { a: 1 }) }), l: Object.assign([1], { a: spy('l', { a: 1 }) }) })
            assert.deepEqual(log, [], '函數與陣列之附加鍵不走訪')
        })

        it('走訪之層數上限比複製多一層(1001 層), 物件、陣列、ref 皆同', function() {
            for (let [label, wrap] of [['物件', (v) => ({ c: v })], ['陣列', (v) => [v]], ['ref', (v) => ({ __v_isRef: true, value: v })]]) {
                let n = 0
                let v = {}
                for (let i = 0; i < 1500; i++) {
                    v = new Proxy(wrap(v), {
                        get(t, k) {
                            if (k === '__v_skip') n++ //每走到一層讀一次
                            return t[k]
                        }
                    })
                }
                touchOpt(v)
                assert.equal(n, 1001, label)
            }
        })

        it('巢狀 5 萬層者不以堆疊溢位收場', function() {
            let v = {}
            for (let i = 0; i < 50000; i++) v = { c: v }
            touchOpt(v)
        })
    })
})
