// unit: 首次載入完成之判定(根節點 loading 屬性與 loading 事件之來源 src/js/readyState.mjs 與元件之接線, 規則帳本 R16)
//
// 規格句(src/components/WMaplibreglVue.vue 之 @vue-event loading 與規則帳本 R16 第 5 點, 以下代稱):
//   J-end   地圖 load 之後下列任一先到即結束: ① maplibre 首次 idle 事件 ② state 轉為 'idle' ③ 滿 3 秒(地圖仍在移動亦然)
//   J-once  loading 事件 true、false 各恰一次, 其他訊號其後再到不重複通知
//   J-inv   load 之後 state 轉為 'idle' 當下, loading 必已結束; 反向不成立(由③結束者 state 可能仍為 'moving')
//   J-pre   load 之前 state 已為 'idle' 者不結束, load 之後仍等 ① 或 ③
//   J-off   元件銷毀後不再改 loading 或發事件, 不留計時器與監聽
//   J-gone  建圖至 load 處理完之間, 使用端之程式被同步執行時即可能銷毀元件(loading 事件之處理函數、opt 之 sync 監看與存取器、地圖事件之監聽、等值線之函數):
//           其後之步驟皆不執行, 不拋錯, 不留監聽、監看與計時; loading(true) 之處理函數內即已銷毀者不建圖
//   J-step  load 之各步驟(投影、底圖、地形、六型別之資料處理與繪製)逐一隔離: 拋錯者以 console.error 記錄並指明步驟, 其餘照做(規則帳本 R26)
//
// 時間以假時鐘推進, 不真等。真地圖(圖磚不回應、持續移動)由 test/e2e-ready.test.mjs 驗證。
import assert from 'assert/strict'
import { mock } from 'node:test'
import { createReadyState } from '../src/js/readyState.mjs'
import { createMoveState, MOVE_IDLE_WAIT_MS } from '../src/js/moveState.mjs'
import { loadMountOpt } from './tools/mountOpt.mjs'

//假 map: 發事件時先複製監聽清單再逐一呼叫(同 maplibre), 故同一次事件中才移除之監聽仍會被呼叫
function fakeMap() {
    let hs = {}
    return {
        moving: false,
        isMoving() {
            return this.moving
        },
        on: (k, f) => {
            (hs[k] = hs[k] || []).push(f)
        },
        off: (k, f) => {
            hs[k] = (hs[k] || []).filter((x) => x !== f)
        },
        fire: (k) => {
            for (let f of [...(hs[k] || [])]) f()
        },
        count: () => Object.values(hs).flat().length,
    }
}

describe('unit-readyState', function() {

    let tick = (ms) => mock.timers.tick(ms)
    beforeEach(function() {
        mock.timers.enable({ apis: ['setTimeout'] })
    })
    afterEach(function() {
        mock.timers.reset()
    })

    describe('判定', function() {
        let map = null
        let n = 0 //通知次數
        let timers = null //進行中之計時
        let rs = null
        beforeEach(function() {
            map = fakeMap()
            n = 0
            timers = new Set()
            rs = createReadyState(map, () => {
                n++
            }, {
                setTimer: (f, ms) => {
                    let h = setTimeout(() => {
                        timers.delete(h); f()
                    }, ms)
                    timers.add(h)
                    return h
                },
                clearTimer: (h) => {
                    timers.delete(h); clearTimeout(h)
                },
            })
        })

        const SIGNALS = {
            '① idle 事件': () => map.fire('idle'),
            '② state 轉為 idle': () => rs.changeState('idle'),
            '③ 滿 3 秒': () => tick(3000),
        }
        for (let [k, signal] of Object.entries(SIGNALS)) {
            it(`RD1 ${k}: 通知一次, 不留計時器與監聽; 其後全部訊號再到不重複通知`, function() {
                rs.start()
                tick(2999)
                rs.changeState('moving')
                assert.equal(n, 0) //J-end: 三者皆未到
                if (k.startsWith('③')) tick(1)
                else signal()
                assert.equal(n, 1) //J-end
                assert.deepEqual([timers.size, map.count()], [0, 0])
                for (let f of Object.values(SIGNALS)) f()
                assert.equal(n, 1) //J-once
            })
        }

        it('RD2 load 之前: idle 事件、state 為 idle 與時間經過皆不通知; 其後三種訊號仍各自有效', function() {
            for (let f of Object.values(SIGNALS)) f()
            assert.equal(n, 0) //J-pre
            rs.start()
            tick(2999)
            assert.equal(n, 0) //J-pre: 先前之 idle 不算
            tick(1)
            assert.equal(n, 1) //J-end ③
        })

        it('RD3 銷毀: 其後全部訊號皆不通知, 不留計時器與監聽; load 之前或已通知後銷毀亦然', function() {
            rs.start()
            rs.dispose()
            assert.deepEqual([timers.size, map.count()], [0, 0])
            for (let f of Object.values(SIGNALS)) f()
            assert.equal(n, 0) //J-off
            createReadyState(map, () => {
                n++
            }).dispose()
            assert.equal(n, 0)
            rs.dispose()
            assert.equal(n, 0)
        })

        it('RD4 同一次 idle 事件先經 state 通知, 再輪到自己之監聽: 只通知一次', function() {
            let ms = createMoveState(map, (s) => rs.changeState(s))
            map.fire('load')
            rs.start()
            map.fire('idle')
            assert.deepEqual([n, ms.getState()], [1, 'idle']) //J-once
            ms.dispose()
        })

        it('RD5 未注入計時器者用 setTimeout、clearTimeout; 上限同 state 之逾時後備', function() {
            let make = () => createReadyState(map, () => {
                n++
            })
            make().start()
            tick(MOVE_IDLE_WAIT_MS - 1)
            assert.equal(n, 0)
            tick(1)
            assert.equal(n, 1)
            assert.equal(MOVE_IDLE_WAIT_MS, 3000)
            let clear0 = mock.method(globalThis, 'clearTimeout')
            try {
                let r = make()
                r.start()
                r.dispose()
                assert.ok(clear0.mock.calls.some((c) => c.arguments[0]), '銷毀時清除計時器')
            }
            finally {
                clear0.mock.restore()
            }
        })
    })

    describe('元件之接線', function() {
        let t = null
        let log = [] //loading 事件之值, 與各次事件當下之 state
        let on = { loading: (v) => log.push(v) }
        before(async function() {
            t = await loadMountOpt('unit-readyState')
        })
        beforeEach(function() {
            log = []
        })
        after(function() {
            t.cleanup()
        })
        let mount = () => t.mount({}, { load: false, on })
        let see = (vm) => [vm.loading, vm.state]

        it('RD6 首次 idle 事件結束 loading; 事件 true、false 各恰一次', async function() {
            let vm = await mount()
            assert.deepEqual([...see(vm), log], [true, 'moving', [true]])
            vm.map.fire('load')
            assert.deepEqual([...see(vm), log], [true, 'moving', [true]])
            vm.map.fire('idle')
            assert.deepEqual([...see(vm), log], [false, 'idle', [true, false]]) //J-end ①、J-once
            tick(10000)
            vm.map.fire('idle')
            assert.deepEqual(log, [true, false]) //J-once
            assert.deepEqual(t.errors, [])
        })

        it('RD7 idle 事件一直不來(圖磚不回應): 滿 3 秒結束, state 轉為 idle 當下 loading 已結束', async function() {
            let vm = await mount()
            let seen = [] //state 轉為 idle 後第一次可見之 loading(同一輪更新)
            vm.$watch('state', (s) => seen.push([s, vm.loading]))
            //state 與 loading 之計時皆自 load 起算而同時到期, 前者在先, 兩者之間瀏覽器即可能重繪: 於其間讀一次
            let mid = null
            let start0 = vm.readyState.start
            vm.readyState.start = () => {
                setTimeout(() => {
                    mid = see(vm)
                }, 3000)
                start0()
            }
            vm.map.fire('load')
            tick(2999)
            assert.deepEqual([...see(vm), log, mid], [true, 'moving', [true], null])
            tick(1)
            assert.deepEqual(mid, [false, 'idle']) //J-end ②、J-inv
            assert.deepEqual([...see(vm), log], [false, 'idle', [true, false]]) //J-end
            await t.settle()
            assert.deepEqual(seen, [['idle', false]]) //J-inv
        })

        it('RD8 load 之後持續移動: 滿 3 秒結束 loading 而 state 仍為 moving', async function() {
            let vm = await mount()
            vm.map.fire('load')
            tick(1000)
            vm.map.panTo([121, 24])
            vm.map.fire('movestart')
            tick(1999)
            assert.deepEqual(see(vm), [true, 'moving'])
            tick(1)
            assert.deepEqual([...see(vm), log], [false, 'moving', [true, false]]) //J-end ③、J-inv 反向
        })

        it('RD9 load 之前 state 已逾時轉為 idle: 不結束 loading; load 之後等 idle 事件或滿 3 秒', async function() {
            for (let kind of ['idle', 'timeout']) {
                log = []
                let vm = await mount()
                vm.map.fire('moveend') //載入中之相機移動結束, state 之逾時後備開始計時
                tick(3000)
                assert.deepEqual([...see(vm), log], [true, 'idle', [true]]) //J-pre
                vm.map.fire('load')
                tick(2999)
                assert.deepEqual([...see(vm), log], [true, 'idle', [true]]) //J-pre
                if (kind === 'idle') vm.map.fire('idle')
                else tick(1)
                assert.deepEqual([...see(vm), log], [false, 'idle', [true, false]], kind) //J-end
            }
        })

        //地圖銷毀後不再發事件, 故只推進時間; 其後之 idle 事件不通知見 RD3
        it('RD10 銷毀(load 之前、load 與結束之間、結束之後): 其後時間經過不改 loading、不發事件', async function() {
            for (let kind of ['load 之前', 'load 之後', '結束之後']) {
                log = []
                let vm = await mount()
                let map = vm.map
                if (kind !== 'load 之前') map.fire('load')
                if (kind === '結束之後') map.fire('idle')
                let seen = [vm.loading, [...log]]
                vm.$destroy()
                tick(10000)
                assert.deepEqual([vm.loading, log], seen, kind) //J-off
            }
            assert.deepEqual(t.errors, [])
        })

        it('RD11 load 之處理中途拋錯(如自給之資料有誤): 仍滿 3 秒結束 loading', async function() {
            let vm = await mount()
            vm.applyTerrain = () => {
                throw new Error('x')
            }
            assert.deepEqual(errorsOf(() => vm.map.fire('load')), ['[WMaplibreglVue] applyTerrain error: Error: x']) //J-step
            tick(3000)
            assert.deepEqual([...see(vm), log], [false, 'idle', [true, false]]) //J-end、J-inv
        })

        //銷毀後之殘留: 視窗之監聽、待執行之防抖、其後改 opt 是否仍有監看執行(opt 之設定鍵與資料鍵各一, 及資料變更時令設定重算者)
        let nWin = 0 //掛載前視窗之監聽數(先前各案未銷毀者)
        beforeEach(function() {
            nWin = t.winListeners.size
        })
        let leftOf = async (vm) => {
            let ns = [t.winListeners.size - nWin, t.countPending()]
            let [tick0, n0] = [vm.dataTick, vm.nChangeOpt]
            vm.opt.center = [24, 120]
            vm.opt.polygonSets = [{ latLngs: [] }]
            await t.Vue.nextTick()
            ns.push(vm.dataTick - tick0, vm.nChangeOpt - n0)
            let t0 = vm.optTick
            vm.dataTick++
            await t.Vue.nextTick()
            return [...ns, vm.optTick - t0]
        }
        //於 loading(true) 之處理函數內取得元件, 此時尚未建圖
        let mountWith = (opt, fun) => t.mount({ center: [23.5, 121], polygonSets: [], ...opt }, {
            load: false,
            on: {
                loading(v) {
                    log.push(v)
                    if (v) fun(this)
                },
            },
        })

        it('RD12 loading(true) 之處理函數內銷毀元件: 不建圖, 不拋錯, 不留監聽、監看與計時, 其後不發事件', async function() {
            let n = t.maps.length
            let vm = await mountWith({ pointSets: [{ points: [[23.5, 121]] }] }, (vm) => vm.$destroy())
            assert.deepEqual([t.maps.length - n, vm.map, t.errors], [0, null, []]) //J-gone
            assert.deepEqual(await leftOf(vm), [0, 0, 0, 0, 0]) //J-gone
            tick(10000)
            assert.deepEqual(log, [true]) //J-off
        })

        it('RD13 對照: 未銷毀者之監聽、監看與計時皆在, 且銷毀後皆歸零', async function() {
            let vm = await mountWith({}, () => {})
            assert.deepEqual(await leftOf(vm), [1, 0, 1, 2, 1]) //防抖已於掛載時沖刷; 設定之監看因資料變更而再執行一次
            assert.ok(t.countPending() > 0, '前提: 防抖待執行')
            vm.$destroy()
            assert.deepEqual(await leftOf(vm), [0, 0, 0, 0, 0]) //J-off
        })

        it('RD14 建圖中與掛載中銷毀(初始層級寫回 opt 時之 sync 監看, opt 資料之存取器): 其後之步驟不執行, 不拋錯, 不留監聽與監看', async function() {
            let list = {
                //層級超出範圍, 建圖後即寫回: 使用端以 sync 監看 opt.zoom
                層級寫回: [{ zoom: 9, maxZoom: 5 }, (vm) => new t.Vue({ data: { opt: vm.opt } }).$watch('opt.zoom', () => vm.$destroy(), { sync: true })],
                //建圖時讀取 opt.zoom
                建圖之存取器: [{}, (vm) => Object.defineProperty(vm.opt, 'zoom', {
                    enumerable: true,
                    configurable: true,
                    get: () => {
                        vm.$destroy()
                        return 6
                    },
                    set: () => {},
                })],
                //首個資料鍵之存取器於處理時執行
                存取器: [{}, (vm) => {
                    let ps = { points: [] }
                    Object.defineProperty(ps, 'title', {
                        enumerable: true,
                        configurable: true,
                        get: () => {
                            if (vm.map) vm.$destroy()
                            return 'x'
                        },
                    })
                    vm.$set(vm.opt, 'imageSets', [ps])
                }],
            }
            for (let [k, [opt, fun]] of Object.entries(list)) {
                let n = t.maps.length
                let vm = await mountWith(opt, fun)
                assert.deepEqual([t.maps.length - n, vm.map, t.errors.splice(0)], [1, null, []], k) //J-gone
                assert.deepEqual(await leftOf(vm), [0, 0, 0, 0, 0], k) //J-gone
            }
        })

        it('RD15 資料處理途中銷毀(防抖到期後, opt 資料之存取器): 不拋錯, 不再排入面板清單之更新', async function() {
            let vm = await mountWith({}, () => {})
            let ps = { points: [] }
            let armed = false
            let nRead = 0
            Object.defineProperty(ps, 'title', {
                enumerable: true,
                configurable: true,
                get: () => {
                    if (armed && vm.map) vm.$destroy()
                    return `${nRead++}` //每次相異, 使處理判定資料已變而排入面板清單之更新
                },
            })
            vm.$set(vm.opt, 'pointSets', [ps])
            await t.settle()
            let n = 0
            vm.changeItems = () => n++
            vm.changePointSetsDebounce()
            await t.settle()
            assert.equal(n, 1, '前提: 未銷毀者會排入')
            n = 0
            vm.changePointSetsDebounce()
            armed = true
            await t.settle()
            assert.deepEqual([vm.map, n, t.countPending(), t.errors], [null, 0, 0, []]) //J-gone
        })

        it('RD16 load 之處理中銷毀: 其後之步驟皆不執行, 不拋錯, 不留計時', async function() {
            let steps = ['applyProjection', 'applyBaseMaps', 'applyTerrain', 'ensureDataProcessed', 'applyAllDataLayers']
            for (let at of [...steps, '(不銷毀)']) {
                nWin = t.winListeners.size
                let vm = await mountWith({}, () => {})
                let map = vm.map
                let ran = []
                let removed = 0
                map.remove = () => removed++
                for (let k of steps) {
                    let fun = vm[k]
                    vm[k] = () => {
                        ran.push(k)
                        if (k !== at) return fun()
                        vm.$destroy()
                        assert.deepEqual([vm.map === map, removed], [true, 0], `${at} 尚未結束, 其餘部分仍會用到地圖`) //J-gone
                    }
                }
                assert.doesNotThrow(() => map.fire('load'), at)
                if (at !== '(不銷毀)') assert.deepEqual([vm.map, removed], [null, 1], at) //J-gone
                assert.deepEqual(ran, steps.slice(0, (steps.indexOf(at) + 1) || steps.length), at) //J-gone
                if (at !== '(不銷毀)') assert.deepEqual(await leftOf(vm), [0, 0, 0, 0, 0], at) //J-gone
                vm.$destroy()
                assert.equal(removed, 1, at)
            }

            //途中銷毀而該步又拋錯者, 地圖仍移除, 其後之步驟不執行
            let vm = await mountWith({}, () => {})
            let [map, removed, ran] = [vm.map, 0, 0]
            map.remove = () => removed++
            vm.applyTerrain = () => {
                vm.$destroy()
                throw new Error('x')
            }
            vm.renderPointSets = () => ran++
            assert.deepEqual(errorsOf(() => map.fire('load')), ['[WMaplibreglVue] applyTerrain error: Error: x']) //J-step
            assert.deepEqual([vm.map, removed, ran], [null, 1, 0]) //J-gone
            assert.deepEqual(t.errors, [])
        })

        //執行 fn 並取得期間之 console.error 文字
        let errorsOf = (fn) => {
            let msgs = []
            let error0 = console.error
            console.error = (...args) => msgs.push(args.map(String).join(' '))
            try {
                fn()
            }
            finally {
                console.error = error0
            }
            return msgs
        }

        it('RD19 load 之任一步驟拋錯: 記錄恰一次並指明步驟, 其餘步驟照做, 載入階段照常結束', async function() {
            let types = ['PointSets', 'PolylineSets', 'PolygonSets', 'GeojsonSets', 'ContourSets', 'ImageSets']
            let steps = ['applyProjection', 'applyBaseMaps', 'applyTerrain', ...types.map((k) => `change${k}`), ...types.map((k) => `render${k}`)]
            let opt = Object.fromEntries(t.TYPES.map((k) => [k, [{ title: 'a' }]]))
            for (let at of [...steps, '(皆不拋錯)']) {
                log = []
                let vm = await mountWith(opt, () => {})
                for (let k of t.TYPES) vm[k] = null //有給而尚未處理, 使載入時之補處理亦執行
                let ran = []
                for (let k of steps) {
                    vm[k] = () => {
                        ran.push(k)
                        if (k === at) throw new Error('boom')
                    }
                }
                let errs = errorsOf(() => assert.doesNotThrow(() => vm.map.fire('load'), at))
                assert.deepEqual(errs, at === '(皆不拋錯)' ? [] : [`[WMaplibreglVue] ${at} error: Error: boom`], at) //J-step
                assert.deepEqual(ran, steps, at) //J-step
                tick(3000)
                assert.deepEqual([vm.loading, log], [false, [true, false]], at) //J-end ③、J-once
                vm.$destroy()
            }
        })

        it('RD20 載入前即排入之點圖層繪製(首次 idle 時)拋錯: 每次繪製各記錄一次, 不影響其後之 idle 監聽', async function() {
            let vm = await mountWith({}, () => {})
            vm.$set(vm.opt, 'pointSets', [{ points: [[23.5, 121]] }])
            await t.settle()
            let n = 0
            vm.map.once('idle', () => n++) //較元件晚登記
            let nRender = 0
            vm.renderPointSets = () => {
                nRender++
                throw new Error('boom')
            }
            let errs = errorsOf(() => assert.doesNotThrow(() => vm.map.fire('idle')))
            assert.ok(nRender > 0, '前提: 有登記繪製')
            assert.deepEqual([errs, n], [Array(nRender).fill('[WMaplibreglVue] renderPointSets error: Error: boom'), 1]) //J-step
            assert.deepEqual(t.errors, [])
        })

        it('RD17 同一次地圖操作接連發出數個事件, 前一個之處理使元件銷毀(寫回 opt.zoom 時之 sync 監看): 其餘事件不處理, 不拋錯', async function() {
            let vm = await mount()
            let map = vm.map
            let parent = new t.Vue({ data: { opt: vm.opt } })
            parent.$set(vm.opt, 'zoom', 6)
            await t.settle()
            parent.$watch('opt.zoom', () => vm.$destroy(), { sync: true })
            assert.doesNotThrow(() => map.userMove([24, 120], 9)) //J-gone: zoomend 之後為 moveend
            assert.equal(vm.map, null, '前提: 已於 zoomend 之處理中銷毀')
            for (let k of ['load', 'mousemove', 'zoomend', 'moveend', 'projectiontransition', 'move', 'pitch', 'rotate', 'resize', 'idle']) {
                assert.doesNotThrow(() => map.fire(k, { lngLat: { lat: 1, lng: 2 } }), k) //J-gone
            }
            assert.deepEqual([vm.opt.center, vm.showLoc.lat, t.errors], [undefined, '23.5000000', []]) //J-gone
        })

        it('RD18 loading(false) 之處理函數內銷毀元件(由 idle 事件、由逾時): 不拋錯, 不留監聽與計時', async function() {
            for (let kind of ['idle', 'timeout']) {
                log = []
                let vm = await t.mount({ center: [23.5, 121], polygonSets: [] }, {
                    load: false,
                    on: {
                        loading(v) {
                            log.push(v)
                            if (!v) this.$destroy()
                        },
                    },
                })
                let map = vm.map
                map.fire('load')
                assert.doesNotThrow(() => kind === 'idle' ? map.fire('idle') : tick(3000), kind)
                assert.deepEqual([vm.map, log], [null, [true, false]], kind) //J-once
                assert.deepEqual(await leftOf(vm), [0, 0, 0, 0, 0], kind) //J-off
            }
            assert.deepEqual(t.errors, [])
        })
    })

})
