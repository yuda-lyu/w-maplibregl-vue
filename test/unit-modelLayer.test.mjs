// 三維模型於元件內之接線(R33): 以真實 Vue 掛載元件, 引擎換成記錄用之替身。實際繪製由 e2e-model 驗
//
// 規格句(以下代稱):
//   ML-none    沒有給 modelSets 者不建立引擎, 不說明任何事
//   ML-once    引擎只建立一次, 其後改清單者交由 setSets; 改無關之設定者不處理、不讀模型
//   ML-bad     未給引擎、引擎拋錯或回傳不合者說明一次, 其餘資料照常
//   ML-click   點擊模型呼叫 modelSetsClick; 同一點有向量圖徵者由圖徵處理
//   ML-lost    繪圖環境遺失期間之變更於恢復後補做, 且模型加回
//   ML-free    銷毀元件即釋放引擎, 於使用端函數內銷毀者亦然
//   ML-tilt    指南針圓盤之傾斜於預設時逐值不變, 最大傾斜角加大者至其上限前仍隨之變化
//   ML-err     地圖建不起來者依序送出 loading true、loading false、map-error(附原因), 其後之變更與方法不拋錯
//   ML-order   圖徵由下到上為影像、等值線、面、GeoJSON、線、點(R30): 重排與同一點之點擊讓位皆依此
import assert from 'assert/strict'
import get from 'lodash-es/get.js'
import { loadMountOpt } from './tools/mountOpt.mjs'

describe('三維模型於元件內之接線(R33)', function() {
    this.timeout(60000)

    let lib = null
    let logs = []
    let con = {}
    let vms = []
    let engines = []

    before(async function() {
        lib = await loadMountOpt('unit-modelLayer')
    })
    after(function() {
        lib.cleanup()
    })
    beforeEach(function() {
        lib.errors.length = 0
        logs = []; vms = []; engines = []
        for (let k of ['warn', 'error']) {
            con[k] = console[k]
            console[k] = (...a) => logs.push(a.map((v) => (v && v.message) || String(v)).join(' '))
        }
    })
    afterEach(function() {
        vms.forEach((vm) => vm.$destroy())
        for (let k of ['warn', 'error']) console[k] = con[k]
        assert.deepEqual(lib.errors, [], 'Vue 攔下之錯誤')
    })

    //替身引擎: 記錄所收到者; hit 為點選之結果
    let genEngine = (onMake = () => {}) => (map, opt) => {
        let e = { map, opt, ops: [], sets: null, hit: null }
        engines.push(e)
        onMake(e)
        return {
            setSets: (sets) => {
                e.sets = sets; e.ops.push('setSets')
            },
            restore: () => e.ops.push('restore'),
            pick: (pt) => (typeof e.hit === 'function' ? e.hit(pt) : e.hit),
            dispose: () => e.ops.push('dispose'),
        }
    }
    let genOpt = (o = {}) => ({
        zoom: 12,
        center: [23.9, 120.9],
        panelBackgroundColor: '#eee',
        panelBaseMaps: { baseMaps: [], terrainMap: {} },
        modelSets: [{ key: 'a', title: '地下', visible: true, origin: [23.9, 120.9], parts: { p: { visible: true, opacity: 1 } }, getModel: () => assert.fail('元件不得呼叫 getModel') }],
        modelEngine: genEngine(),
        ...o,
    })
    let mount = async(opt, ...a) => {
        let vm = await lib.mount(opt, ...a)
        vms.push(vm)
        return vm
    }

    it('ML1 沒有給 modelSets 者不建立引擎, 不說明任何事; 清空後亦不再建立', async function() {
        for (let o of [{ modelSets: undefined }, { modelSets: undefined, modelEngine: undefined }, { modelSets: null }]) {
            let vm = await mount(genOpt(o))
            vm.opt.center = [24, 121]
            await lib.settle()
            assert.equal(vm.pickModel({ x: 1, y: 1 }), null)
        }
        assert.deepEqual([engines.length, logs], [0, []]) // ML-none
    })

    it('ML2 引擎只建立一次, 收到地圖、插入位置與說明之函數; 改清單、部位與換整個 opt 者各更新一次', async function() {
        let vm = await mount(genOpt())
        assert.equal(engines.length, 1) // ML-once
        let [e] = engines
        assert.ok(e.map === vm.map)
        assert.deepEqual(e.opt.findPlace(['background', 'model-agg', 'image-0', 'point-0'], 'model-agg'), { beforeId: 'point-0' })
        e.opt.onError('某事')
        assert.deepEqual(logs, ['[WMaplibreglVue] 某事'])
        assert.deepEqual(e.sets.map((v) => [v.id, v.title, v.parts.get('p')]), [['modelSet-k-a', '地下', { visible: true, opacity: 1 }]])
        let step = async(fun) => {
            e.ops.length = 0
            fun()
            await lib.settle()
            return e.ops.join()
        }
        assert.equal(await step(() => {
            vm.opt.modelSets[0].parts.p.opacity = 0.4
        }), 'setSets')
        assert.equal(e.sets[0].parts.get('p').opacity, 0.4)
        assert.equal(await step(() => {
            vm.opt.modelSets.push({ origin: [24, 121], getModel: () => {} })
            vm.opt.modelSets[0].visible = false
        }), 'setSets')
        assert.deepEqual(e.sets.map((v) => [v.id, v.visible]), [['modelSet-k-a', false], ['modelSet-1', true]])
        assert.equal(await step(() => lib.setOpt(vm, genOpt({ modelSets: [] }))), 'setSets')
        assert.deepEqual([e.sets, engines.length], [[], 1])
        //地圖先載完而清單尚未處理者, 於載入時即處理
        let vm2 = await mount(genOpt(), { load: false, wait: false })
        vm2.map.fire('load')
        assert.deepEqual([engines.length, get(engines[1], 'sets.0.id')], [2, 'modelSet-k-a'])
        //清單先處理完而地圖後載完者
        let vm3 = await mount(genOpt(), { load: false })
        assert.equal(engines.length, 2)
        vm3.map.fire('load')
        assert.deepEqual([engines.length, get(engines[2], 'sets.0.id')], [3, 'modelSet-k-a'])
    })

    it('ML3 改無關之設定、平移與縮放者, 不更新引擎, 也不讀取模型之任何欄位', async function() {
        let num = 0
        let opt = genOpt()
        let set = opt.modelSets[0]
        let origin = set.origin
        Object.defineProperty(set, 'origin', {
            enumerable: true,
            configurable: true,
            get() {
                num++
                return origin
            }
        })
        let vm = await mount(opt)
        assert.ok(num > 0, '前提: 計次有作用')
        let [e] = engines
        num = 0
        e.ops.length = 0
        vm.opt.center = [24, 121]
        await lib.settle()
        vm.opt.zoom = 9
        await lib.settle()
        vm.map.userMove([23.5, 120.5], 10)
        await lib.settle()
        vm.opt.panelBackgroundColor = '#fff'
        await lib.settle()
        assert.deepEqual([num, e.ops], [0, []]) // ML-once
    })

    it('ML4 未給引擎者說明一次, 其餘資料照常; 其後給入即顯示', async function() {
        let vm = await mount(genOpt({ modelEngine: null, pointSets: [{ points: [{ latLng: [24, 121] }] }] }))
        vm.opt.modelSets[0].visible = false
        await lib.settle()
        assert.equal(logs.length, 1) // ML-bad
        assert.match(logs[0], /opt\.modelEngine/)
        assert.equal(vm.map.drawn.pointSets.length, 1)
        vm.opt.modelEngine = genEngine()
        await lib.settle()
        assert.deepEqual([engines.length, engines[0].ops, logs.length], [1, ['setSets'], 1])
        await mount(genOpt({ debug: true, modelEngine: 5 }))
        assert.equal(logs.filter((s) => s.includes('invalid opt.modelEngine: must be a function')).length, 1)
    })

    it('ML5 引擎拋錯或回傳不合者說明一次, 不再以同一函數重試, 其餘資料照常; 換成可用者即顯示', async function() {
        let num = 0
        let bads = [
            ['壞引擎', () => {
                throw new Error('壞引擎')
            }],
            ...[5, null, { setSets() {} }, { dispose() {} }].map((v) => ['invalid engine', () => v]),
        ]
        for (let [msg, make] of bads) {
            num = 0; logs.length = 0; engines.length = 0
            let fun = () => {
                num++
                return make()
            }
            let vm = await mount(genOpt({ modelEngine: fun, pointSets: [{ points: [{ latLng: [24, 121] }] }] }))
            vm.opt.modelSets[0].visible = false
            await lib.settle()
            assert.deepEqual([num, logs.length], [1, 1], msg) // ML-bad
            assert.ok(logs[0].includes('opt.modelEngine') && logs[0].includes(msg))
            assert.equal(vm.map.drawn.pointSets.length, 1)
            vm.opt.modelEngine = genEngine()
            await lib.settle()
            assert.deepEqual([engines.length, logs.length], [1, 1])
        }
    })

    it('ML6 點擊: 引數為所屬之集合、索引、部位與模型座標; 該處沒有模型或有向量圖徵者不呼叫, 影像不計', async function() {
        let got = []
        let opt = genOpt({ modelSetsClick: (v) => got.push(v) })
        opt.modelSets.unshift({ origin: [24, 121], getModel: () => {} })
        let vm = await mount(opt)
        let fs = []
        vm.map.queryRenderedFeatures = (pt) => (pt.x === 5 && pt.y === 6 ? fs.map((id) => ({ layer: { id } })) : [])
        let click = () => {
            got.length = 0
            vm.map.fire('click', { point: { x: 5, y: 6 } })
            return got.length
        }
        assert.equal(click(), 0) // ML-click
        engines[0].hit = (pt) => (pt.x === 5 && pt.y === 6 ? { id: 'modelSet-k-a', part: 'p', distance: 9, point: [1, 2, 3] } : null)
        assert.equal(click(), 1)
        assert.deepEqual(got, [{ ev: { point: { x: 5, y: 6 } }, modelSet: { key: 'a', title: '地下' }, kmodelSet: 1, part: 'p', point: [1, 2, 3] }])
        assert.deepEqual(vm.pickModel({ x: 5, y: 6 }), { modelSet: { key: 'a', title: '地下' }, kmodelSet: 1, part: 'p', point: [1, 2, 3] })
        fs = ['basemap-layer-0-x', 'user-a', 'image-0']
        assert.equal(click(), 1)
        for (let id of ['contour-0', 'polygon-0']) {
            fs = ['basemap-layer-0-x', id]
            assert.equal(click(), 0)
        }
        fs = []
        vm.opt.modelSetsClick = null
        await lib.settle()
        assert.equal(click(), 0)
    })

    it('ML7 繪圖環境遺失: 期間之變更於恢復後才交給引擎, 模型加回; 沒有變更者只加回', async function() {
        let vm = await mount(genOpt())
        let [e] = engines
        for (let change of [false, true]) {
            e.ops.length = 0
            vm.map.fire('webglcontextlost')
            if (change) vm.opt.modelSets[0].visible = false
            await lib.settle()
            assert.deepEqual(e.ops, []) // ML-lost
            vm.map.fire('style.load')
            await lib.settle()
            assert.deepEqual(e.ops, change ? ['setSets', 'restore'] : ['restore'])
        }
        assert.equal(e.sets[0].visible, false)
    })

    it('ML8 銷毀元件即釋放引擎, 其後之變更與點擊不再處理', async function() {
        let vm = await mount(genOpt({ modelSetsClick: () => assert.fail('已銷毀者不得呼叫') }))
        let [e] = engines
        e.hit = { id: 'modelSet-k-a', part: 'p', distance: 1, point: [0, 0, 0] }
        e.ops.length = 0
        let { map } = vm
        vm.$destroy()
        vm.opt.modelSets[0].visible = false
        await lib.settle()
        map.fire('click', { point: { x: 1, y: 1 } })
        assert.deepEqual([e.ops, vm.pickModel({ x: 1, y: 1 })], [['dispose'], null]) // ML-free
    })

    it('ML9 建立引擎之途中即銷毀元件者, 該引擎隨即釋放而不使用', async function() {
        let vm = null
        let opt = genOpt({ modelEngine: genEngine(() => vm.$destroy()) })
        vm = await mount(opt, { load: false, wait: false })
        vm.map.fire('load')
        await lib.settle()
        assert.deepEqual(engines.map((e) => e.ops), [['dispose']]) // ML-free
    })

    it('ML10 指南針圓盤之傾斜: 最大傾斜角為預設者逐值同原公式, 為 90 者至 90 度仍隨之增加且不逾 52 度', async function() {
        let vm = await mount(genOpt())
        vm.map.setMaxPitch = (v) => {
            vm.map.st.maxPitch = v
        }
        let tilt = (v) => {
            vm.currentPitch = v
            return Number(/rotateX\(([\d.e-]+)deg\)/.exec(vm.compass3dDiscStyle.transform)[1])
        }
        for (let v = 0; v <= 60; v += 0.37) assert.equal(tilt(v), Math.min(v * 0.72, 52)) // ML-tilt
        assert.equal(tilt(90), 52) //地圖拉回之前暫時大於最大傾斜角者
        vm.$set(vm.opt, 'maxPitch', 90)
        await lib.settle()
        assert.equal(vm.map.st.maxPitch, 90)
        let vs = [0, 30, 60, 70, 80, 90].map(tilt)
        assert.ok(vs.every((v, i) => i === 0 || v > vs[i - 1]) && vs.at(-1) <= 52, vs.join())
        //建圖時即給者, 圓盤依其計算, 且不再對地圖設定一次
        let vm2 = await mount(genOpt({ maxPitch: 90 }), { load: false })
        let calls = []
        vm2.map.setMaxPitch = (v) => calls.push(v)
        vm2.map.fire('load')
        vm2.opt.center = [24, 121]
        await lib.settle()
        vm2.currentPitch = 45
        assert.equal(Number(/rotateX\(([\d.e-]+)deg\)/.exec(vm2.compass3dDiscStyle.transform)[1]).toFixed(9), '26.000000000')
        assert.deepEqual([calls, vm2.opt.zoom], [[], 12])
        //地圖拒絕者(使用端自行設定之最小傾斜角大於此值)只說明一次, 其餘設定照常
        vm2.map.setMaxPitch = () => {
            throw new Error('boom')
        }
        vm2.opt.maxPitch = 30
        vm2.opt.center = [25, 121]
        await lib.settle()
        assert.equal(logs.length, 1)
        assert.match(logs[0], /setMaxPitch.*boom/)
        assert.equal(vm2.map.st.pan.center[0], 25)
        assert.deepEqual([vm2.$options.data.call(vm2).mapError, vm2.$options.data.call(vm2).maxPitch], [null, 60]) //須為響應式資料, 模板與圓盤才隨之更新
    })

    it('ML11 地圖建不起來: 依序送出 loading 之 true、false 與 map-error, 沒有地圖, 其後之變更與方法不拋錯; 途中銷毀者不再送出其後之事件', async function() {
        let box = globalThis['__mountOpt_unit-modelLayer']
        let { createFakeMap } = box
        //kill 為銷毀元件之時點: 某事件之處理函數內, 或建圖途中('create')
        let run = async (kill) => {
            let evs = []
            let self = null
            let on = {
                loading(v) {
                    self = this
                    this.$refs.panel = { querySelectorAll: () => [], replaceChildren() {}, removeAttribute() {} }
                    evs.push(v)
                    if (kill === String(v)) this.$destroy()
                },
                'map-error': (v) => evs.push(v),
            }
            box.createFakeMap = () => {
                if (kill === 'create') self.$destroy()
                throw Object.assign(new Error('沒有 WebGL2'), { name: 'GPUInitializationError' })
            }
            let vm = null
            try {
                vm = await mount(genOpt(), { load: false, on })
            }
            finally {
                box.createFakeMap = createFakeMap
            }
            return { vm, evs }
        }
        let info = { message: '沒有 WebGL2', reason: 'webgl2' }
        let { vm, evs } = await run()
        assert.deepEqual(evs, [true, false, info]) // ML-err
        assert.deepEqual([{ ...vm.mapError }, vm.loading, vm.getMapObject(), vm.pickModel({ x: 1, y: 1 })], [info, false, null, null])
        assert.deepEqual(logs, ['[WMaplibreglVue] createMap error: 沒有 WebGL2'])
        Object.assign(vm.opt, { zoom: 10, center: [24, 121] })
        vm.$set(vm.opt, 'maxPitch', 80)
        vm.opt.modelSets[0].visible = false
        await lib.settle()
        assert.equal(engines.length, 0)
        for (let [kill, want] of [['true', [true]], ['create', [true]], ['false', [true, false]]]) assert.deepEqual((await run(kill)).evs, want, kill)
    })

    it('ML12 圖徵之重排與同一點之點擊讓位皆依型別由下到上之次序, 不動其他圖層', async function() {
        let vm = await mount(genOpt({ modelSets: [] }))
        let types = ['image', 'contour', 'polygon', 'geojson', 'polyline', 'point']
        let ids = ['background', 'point-0', 'polyline-0', 'geojson-0', 'user-a', 'polygon-0', 'contour-0', 'image-0', 'image-1', 'point-gone']
        let moved = []
        vm.map.getStyle = () => ({ layers: ids.map((id) => ({ id })) })
        vm.map.getLayer = (id) => (id === 'point-gone' ? undefined : { id })
        vm.map.moveLayer = (...a) => moved.push(a.join())
        vm.raiseFeatureLayersByType()
        assert.deepEqual(moved, ['image-0', 'image-1', 'contour-0', 'polygon-0', 'geojson-0', 'polyline-0', 'point-0']) // ML-order

        let pt = { x: 5, y: 6 }
        let at = []
        vm.map.queryRenderedFeatures = (p) => (p === pt ? at : []).map((id) => ({ layer: { id } }))
        types.forEach((mine, i) => {
            types.forEach((other, j) => {
                at = [`${other}-0`]
                assert.equal(vm.shouldDeferFeatureClick(pt, mine), j > i, `${mine} 對 ${other}`)
            })
        })
        for (let ids of [['contour-0', 'point-0'], ['point-0', 'contour-0']]) {
            at = ids
            assert.equal(vm.shouldDeferFeatureClick(pt, 'polygon'), true)
        }
        at = ['background', 'user-a']
        for (let t of [...types, 'other']) assert.equal(vm.shouldDeferFeatureClick(pt, t), false)
    })
})
