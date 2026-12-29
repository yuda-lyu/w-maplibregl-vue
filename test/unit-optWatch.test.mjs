// unit: 元件對 opt 之監看——設定與圖徵資料分開監看後, 設定變更(含每次平移之位姿寫回)不走訪圖徵資料, 且任一種改法皆不漏更新
//
// 圖徵資料之期望值: 以同一份 opt 重新建立元件之結果(首次建立不經監看, 故可作為基準)
// 規格句出自 README 之[大資料]、[opt 位姿契約]、[Breaking changes](點之 point 唯讀), 與 sgud/rule/rulebook_pose.md 之 R12、R23
import assert from 'assert'
import vmNode from 'vm'
import cloneDeep from 'lodash-es/cloneDeep.js'
import dig from 'wsemi/src/dig.mjs'
import { loadMountOpt } from './tools/mountOpt.mjs'


describe('unit-optWatch', function() {
    this.timeout(60000)
    let T = null
    let Vue = null

    before(async function() {
        T = await loadMountOpt('unit-optWatch')
        Vue = T.Vue
        Vue.config.productionTip = false
    })

    after(function() {
        T.cleanup()
    })

    //元件之監看不得拋錯(Vue 會攔下, 畫面則停在舊狀態)
    afterEach(function() {
        assert.deepStrictEqual(T.errors.splice(0), [])
    })

    // ===== 圖徵資料 =====

    const TYPES = ['imageSets', 'pointSets', 'polylineSets', 'polygonSets', 'geojsonSets', 'contourSets']
    //各型別之座標欄位
    const COORD = { imageSets: 'image', pointSets: 'points', polylineSets: 'latLngs', polygonSets: 'latLngs', geojsonSets: 'geojson', contourSets: 'points' }
    const ring = (d) => [[23 + d, 121], [23 + d, 121.1], [23.1 + d, 121.1]]
    const mkCoord = {
        imageSets: (d) => ({ url: `u${d}`, latMin: 22, latMax: 23 + d, lngMin: 120, lngMax: 121 }),
        pointSets: (d) => [{ latLng: [23 + d, 121], title: 'p0', msg: 'm' }, { latLng: [24 + d, 121], title: 'p1', msg: 'm', info: { a: [1, { z: 1 }] } }],
        polylineSets: ring,
        polygonSets: ring,
        geojsonSets: (d) => ({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: { a: d }, geometry: { type: 'Point', coordinates: [121, 23 + d] } }] }),
        contourSets: (d) => [[23 + d, 121, 1], [23.5 + d, 121.2, 2], [24 + d, 121, 3]],
    }
    //座標欄位內之就地改法: Vue 觀察得到
    const mutSeen = {
        imageSets: (h) => {
            h.latMax = 25
        },
        pointSets: (h) => {
            h[0].latLng = [25, 121]
        },
        polylineSets: (h) => {
            h[0].splice(0, 1, 23.77)
        },
        polygonSets: (h) => {
            h[0].splice(0, 1, 23.77)
        },
        geojsonSets: (h) => {
            h.features[0].properties.a = 99
        },
        contourSets: (h) => {
            h[0].splice(2, 1, 9)
        },
    }
    //座標欄位內之就地改法: Vue 觀察不到(索引指定、直接加鍵)
    const mutUnseen = {
        imageSets: (h) => {
            h.extra = 1
        },
        pointSets: (h) => {
            h[0] = { latLng: [25, 121], title: 'IDX', msg: 'm' }
        },
        polylineSets: (h) => {
            h[0] = [25, 121]
        },
        polygonSets: (h) => {
            h[0] = [25, 121]
        },
        geojsonSets: (h) => {
            h.features[0] = { type: 'Feature', properties: { a: 7 }, geometry: { type: 'Point', coordinates: [120, 22] } }
        },
        contourSets: (h) => {
            h[0] = [25, 121, 5]
        },
    }
    const mkSet = (t, i) => ({ msg: '', title: `s${i}`, visible: true, [COORD[t]]: mkCoord[t](i / 10) })
    const mkOpt = (t, sets) => ({ zoom: 8, center: [23.5, 121], panelBaseMaps: { baseMaps: [] }, panelLabels: { show: true, title: 'T', useItems: ['lng'] }, [`${t}Click`]: null, ...(sets ? { [t]: sets } : {}) })
    //每次呼叫皆不同之標題: 多步測試中重複給同一值者 Vue 不會觸發
    let nTitle = 0
    const newTitle = () => `t${++nTitle}`
    const freezeDeep = (v) => {
        if (v !== null && typeof v === 'object') {
            Object.values(v).forEach(freezeDeep)
            Object.freeze(v)
        }
        return v
    }
    class Row {
        constructor(o) {
            Object.assign(this, o)
        }
    }

    //資料之準備方式
    const PREP = {
        缺座標: (s, t) => {
            delete s[2][COORD[t]]
        },
        座標深凍結: (s, t) => {
            s.forEach((x) => freezeDeep(x[COORD[t]]))
        },
        座標只凍結最外層: (s, t) => {
            s.forEach((x) => Object.freeze(x[COORD[t]]))
        },
        整組凍結: (s) => {
            s.forEach(freezeDeep)
        },
        同一組放兩次: (s) => {
            s[1] = s[0]
        },
        兩組共用座標: (s, t) => {
            s[1][COORD[t]] = s[0][COORD[t]]
        },
        組為類別實例: (s) => {
            s[1] = new Row(s[1])
        },
        座標來自其他環境: (s, t) => {
            s[1][COORD[t]] = vmNode.runInNewContext('JSON.parse(s)', { s: JSON.stringify(s[1][COORD[t]]) })
        },
        顯隱未宣告: (s) => {
            s.forEach((x) => {
                delete x.visible
            })
        },
    }

    //改資料之方式: [名稱, 執行(c: t 型別, h 座標欄位名, o 目前之 opt, vm), 準備方式]
    const WAYS = [
        ['整個 opt 換新', (c) => {
            T.setOpt(c.vm, mkOpt(c.t, [mkSet(c.t, 5), mkSet(c.t, 6)]))
        }],
        ['整個 opt 換新而沿用原本之組', (c) => {
            T.setOpt(c.vm, { ...c.o })
        }],
        ['集合換新', (c) => {
            c.o[c.t] = [mkSet(c.t, 5), mkSet(c.t, 6)]
        }],
        ['集合換新而沿用原本之組並重排', (c) => {
            c.o[c.t] = [...c.o[c.t]].reverse()
        }],
        ['push 一組', (c) => {
            c.o[c.t].push(mkSet(c.t, 8))
        }],
        ['splice 刪一組', (c) => {
            c.o[c.t].splice(0, 1)
        }],
        ['splice 換一組', (c) => {
            c.o[c.t].splice(1, 1, mkSet(c.t, 7))
        }],
        ['reverse', (c) => {
            c.o[c.t].reverse()
        }],
        ['清空', (c) => {
            c.o[c.t] = []
        }],
        ['設為 null 再設回', async(c) => {
            let s = c.o[c.t]
            c.o[c.t] = null
            await T.settle()
            c.o[c.t] = s
        }],
        ['$delete 整個集合', (c) => {
            Vue.delete(c.o, c.t)
        }],
        ['改標題', (c) => {
            c.o[c.t][1].title = newTitle()
        }],
        ['改顯隱', (c) => {
            c.o[c.t][1].visible = false
        }],
        ['改顯隱兩次', async(c) => {
            c.o[c.t][1].visible = false
            await T.settle()
            c.o[c.t][1].visible = true
        }],
        ['改顯隱', (c) => {
            Vue.set(c.o[c.t][1], 'visible', c.t === 'imageSets' || c.t === 'contourSets')
        }, '顯隱未宣告'],
        ['座標就地改', (c) => {
            mutSeen[c.t](c.o[c.t][1][c.h])
        }],
        ['座標換新', (c) => {
            c.o[c.t][1][c.h] = mkCoord[c.t](0.33)
        }],
        ['座標換成同內容之新物件, 之後就地改', async(c) => {
            c.o[c.t][1][c.h] = cloneDeep(c.o[c.t][1][c.h])
            await T.settle()
            mutSeen[c.t](c.o[c.t][1][c.h])
        }],
        ['$set 新增一般鍵, 之後再改', async(c) => {
            Vue.set(c.o[c.t][1], 'order', 3)
            await T.settle()
            c.o[c.t][1].order = 5
        }],
        ['$set 補上座標', (c) => {
            Vue.set(c.o[c.t][2], c.h, mkCoord[c.t](0.4))
        }, '缺座標'],
        ['$delete 一般鍵', (c) => {
            Vue.delete(c.o[c.t][1], 'title')
        }],
        ['$delete 座標', (c) => {
            Vue.delete(c.o[c.t][2], c.h)
        }],
        ['同一輪 $delete 座標再 $set, 之後就地改', async(c) => {
            Vue.delete(c.o[c.t][1], c.h)
            Vue.set(c.o[c.t][1], c.h, mkCoord[c.t](0.5))
            await T.settle()
            mutSeen[c.t](c.o[c.t][1][c.h])
        }],
        ['原生 delete, 再改同組', (c) => {
            delete c.o[c.t][1].title
            c.o[c.t][1].msg = newTitle()
        }],
        ['原生 delete, 再改別組', (c) => {
            delete c.o[c.t][1].title
            c.o[c.t][0].msg = newTitle()
        }],
        ['直接加鍵, 再改別組', (c) => {
            c.o[c.t][1].lineColor = `rgba(1,2,${++nTitle},1)`
            c.o[c.t][0].title = newTitle()
        }],
        ['座標以索引改, 再改同組標題', (c) => {
            mutUnseen[c.t](c.o[c.t][1][c.h])
            c.o[c.t][1].title = newTitle()
        }],
        ['座標以索引改, 再改別組標題', (c) => {
            mutUnseen[c.t](c.o[c.t][1][c.h])
            c.o[c.t][0].title = newTitle()
        }],
        ['座標以索引改, 再改別組顯隱', (c) => {
            mutUnseen[c.t](c.o[c.t][1][c.h])
            c.o[c.t][0].visible = false
        }],
        ['座標以索引改, 再 $set 別組新鍵', (c) => {
            mutUnseen[c.t](c.o[c.t][1][c.h])
            Vue.set(c.o[c.t][0], 'order', 3)
        }],
        ['座標以索引改, 再換外層陣列', (c) => {
            mutUnseen[c.t](c.o[c.t][1][c.h])
            c.o[c.t] = [...c.o[c.t]]
        }],
        ['座標以索引改, 再換整個 opt', (c) => {
            mutUnseen[c.t](c.o[c.t][1][c.h])
            T.setOpt(c.vm, { ...c.o })
        }],
        ['組以索引換, 再改別組, 之後改換入之組', async(c) => {
            let n = Vue.observable(mkSet(c.t, 9))
            c.o[c.t][1] = n
            c.o[c.t][0].title = newTitle()
            await T.settle()
            n.title = newTitle()
            mutSeen[c.t](n[c.h])
        }],
        ['換成新的凍結座標', (c) => {
            c.o[c.t][1][c.h] = freezeDeep(mkCoord[c.t](0.6))
        }, '座標深凍結'],
        ['就地改後改同組標題', (c) => {
            if (c.t === 'imageSets') return
            mutSeen[c.t](c.o[c.t][1][c.h])
            c.o[c.t][1].title = newTitle()
        }, '座標只凍結最外層'],
        ['splice 換一凍結組', (c) => {
            c.o[c.t].splice(1, 1, freezeDeep(mkSet(c.t, 4)))
        }, '整組凍結'],
        ['改標題', (c) => {
            c.o[c.t][0].title = newTitle()
        }, '同一組放兩次'],
        ['座標就地改', (c) => {
            mutSeen[c.t](c.o[c.t][0][c.h])
        }, '同一組放兩次'],
        ['改顯隱', (c) => {
            c.o[c.t][0].visible = false
        }, '同一組放兩次'],
        ['座標就地改', (c) => {
            mutSeen[c.t](c.o[c.t][0][c.h])
        }, '兩組共用座標'],
        ['改標題', (c) => {
            c.o[c.t][1].title = newTitle()
        }, '組為類別實例'],
        ['座標就地改', (c) => {
            mutSeen[c.t](c.o[c.t][1][c.h])
        }, '座標來自其他環境'],
        ['同一輪改多組', (c) => {
            c.o[c.t][0].title = newTitle()
            mutSeen[c.t](c.o[c.t][1][c.h])
            c.o[c.t].push(mkSet(c.t, 8))
        }],
        ['同一輪改完改回, 之後真改', async(c) => {
            let s = c.o[c.t][1]
            let v = s.title
            s.title = newTitle()
            s.title = v
            await T.settle()
            s.title = newTitle()
        }],
        ['防抖期間再改另一欄位', async(c) => {
            c.o[c.t][1].title = newTitle()
            await Vue.nextTick()
            mutSeen[c.t](c.o[c.t][1][c.h])
        }],
        ['防抖期間換成別的陣列, 改原組, 再換回', async(c) => {
            let s = [...c.o[c.t]]
            c.o[c.t] = [mkSet(c.t, 9)]
            await Vue.nextTick()
            s[0].title = newTitle()
            c.o[c.t] = s
        }],
        ['移出一組, 改它, 再放回, 之後再改', async(c) => {
            let q = c.o[c.t]
            let m = q[1]
            q.splice(1, 1)
            await T.settle()
            m.title = newTitle()
            await T.settle()
            q.splice(1, 0, m)
            await T.settle()
            mutSeen[c.t](m[c.h])
        }],
        ['組內自訂之巢狀欄位就地改', async(c) => {
            Vue.set(c.o[c.t][1], 'extra', { a: [1, { z: 1 }] })
            await T.settle()
            c.o[c.t][1].extra.a[1].z = 5
        }],
        ['同一輪改設定與資料', (c) => {
            c.o.panelLabels.title = newTitle()
            c.o.center = [24, 120]
            c.o[c.t][1].title = newTitle()
        }],
        ['平移停下後改資料', async(c) => {
            c.vm.map.userMove([22.9, 120.4], 9)
            await T.settle()
            mutSeen[c.t](c.o[c.t][1][c.h])
        }],
    ]

    //改法所需之對象; o 每次重讀, 因 opt 可能已整個換新
    function ctx(vm, t) {
        return {
            vm,
            t,
            h: COORD[t],
            get o() {
                return vm.opt
            },
        }
    }

    async function mountSets(t, prep) {
        let sets = [mkSet(t, 0), mkSet(t, 1), mkSet(t, 2)]
        if (prep) PREP[prep](sets, t)
        return await T.mount(mkOpt(t, sets))
    }

    async function assertSameAsFresh(vm, msg) {
        let ref = await T.mount(cloneDeep(vm.opt))
        assert.deepStrictEqual(T.read(vm), T.read(ref), msg)
        for (let t of TYPES) assert.strictEqual(vm.map.drawn[t], vm[t], `${msg}: 地圖收到之 ${t} 非目前資料`)
        ref.$destroy()
    }

    describe('任一種改法皆不漏更新', function() {

        for (let t of TYPES) {
            describe(t, function() {
                for (let [name, act, prep] of WAYS) {
                    it(`${name}${prep ? `(${prep})` : ''}`, async function() {
                        let vm = await mountSets(t, prep)
                        await act(ctx(vm, t))
                        await T.settle()
                        await assertSameAsFresh(vm, name)
                        vm.$destroy()
                    })
                }

                it('原未宣告集合, 以 $set 補上, 之後就地改', async function() {
                    let vm = await T.mount(mkOpt(t, null))
                    Vue.set(vm.opt, t, [mkSet(t, 3)])
                    await T.settle()
                    assert.strictEqual(vm[t].length, 1)
                    mutSeen[t](vm.opt[t][0][COORD[t]])
                    await T.settle()
                    await assertSameAsFresh(vm, '補上集合')
                    vm.$destroy()
                })

                for (let v0 of [undefined, null]) {
                    it(`掛載時 opt 為 ${v0}, 之後才給`, async function() {
                        let vm = await T.mount(v0)
                        T.setOpt(vm, mkOpt(t, [mkSet(t, 0)]))
                        await T.settle()
                        assert.strictEqual(vm[t].length, 1)
                        vm.opt[t][0].title = 'Z'
                        vm.opt.panelLabels.title = 'P'
                        await T.settle()
                        assert.strictEqual(vm.panelLabels.title, 'P')
                        await assertSameAsFresh(vm, '遲給 opt')
                        vm.$destroy()
                    })
                }

                //影像沒有點擊函數
                if (t !== 'imageSets') {
                    it('換點擊函數', async function() {
                        let vm = await mountSets(t)
                        let f = () => 1
                        vm.opt[`${t}Click`] = f
                        await T.settle()
                        assert.strictEqual(vm[t][0].funSetsClick, f)
                        await assertSameAsFresh(vm, '換點擊函數')
                        vm.$destroy()
                    })
                }
            })
        }

        it('多步隨機改動(固定種子), 每步皆同重新建立者', async function() {
            let seed = 20261224
            let rnd = (n) => {
                seed = (seed * 1103515245 + 12345) % 2147483648
                return Math.floor(seed / 2147483648 * n)
            }
            //[座標以索引改]會留下 Vue 未觀察之座標, 之後就地改本就不觸發, 故不列入
            let ways = WAYS.filter((w) => !w[2] && !w[0].startsWith('座標以索引改'))
            let n = 0
            for (let k = 0; k < 40; k++) {
                let o = mkOpt('pointSets', null)
                for (let t of TYPES) o[t] = [mkSet(t, 0), mkSet(t, 1), mkSet(t, 2)]
                let vm = await T.mount(o)
                let log = []
                for (let i = 0; i < 6; i++) {
                    let t = TYPES[rnd(TYPES.length)]
                    let [name, act] = ways[rnd(ways.length)]
                    //前一步可能已使集合過短、被刪或缺鍵: 補足三組再執行
                    let ss = vm.opt[t]
                    if (!Array.isArray(ss) || ss.length < 3 || ss.some((s) => !s[COORD[t]] || !('title' in s))) Vue.set(vm.opt, t, [mkSet(t, 0), mkSet(t, 1), mkSet(t, 2)])
                    log.push(`${t} ${name}`)
                    await act(ctx(vm, t))
                    await T.settle()
                    await assertSameAsFresh(vm, log.join(' → '))
                    n++
                }
                vm.$destroy()
            }
            assert.strictEqual(n, 240)
        })
    })

    // ===== 設定變更不走訪圖徵資料 =====

    describe('設定變更不讀取圖徵座標', function() {
        //六型別各一組, 座標欄位為計數之存取器
        async function mountCounted() {
            let cnt = { n: 0 }
            let o = mkOpt('pointSets', null)
            for (let t of TYPES) {
                let s = mkSet(t, 0)
                let h = s[COORD[t]]
                Object.defineProperty(s, COORD[t], {
                    enumerable: true,
                    configurable: true,
                    get: () => {
                        cnt.n++
                        return h
                    },
                })
                o[t] = [s]
            }
            let vm = await T.mount(o)
            assert.ok(cnt.n > 0, '存取器未生效')
            cnt.n = 0
            return { vm, cnt }
        }

        let acts = {
            使用者平移後停下: (vm) => vm.map.userMove([22.9, 120.4]),
            使用者縮放後停下: (vm) => vm.map.userMove([22.9, 120.4], 11),
            改中心: (vm) => {
                vm.opt.center = [24, 120]
            },
            改層級: (vm) => {
                vm.opt.zoom = 10
            },
            改面板標題: (vm) => {
                vm.opt.panelLabels.title = 'P'
            },
            換面板設定: (vm) => {
                vm.opt.panelLabels = { show: true, title: 'P2' }
            },
        }
        for (let [name, act] of Object.entries(acts)) {
            it(name, async function() {
                let { vm, cnt } = await mountCounted()
                act(vm)
                await T.settle()
                vm.map.endPan()
                await T.settle()
                assert.strictEqual(cnt.n, 0)
                vm.$destroy()
            })
        }
    })

    describe('設定之處理次數', function() {
        //動作完成後 changeOpt 之執行次數; 平移停下以外之各項不含其後之位姿寫回
        let cases = [
            ['掛載', async() => {}, 1],
            ['使用者平移後停下', (vm) => vm.map.userMove([22.9, 120.4]), 1],
            ['改面板標題', (vm) => {
                vm.opt.panelLabels.title = 'P'
            }, 1],
            ['同一輪改六型別之資料', (vm) => TYPES.forEach((t) => {
                vm.opt[t][0].title = 'Z'
            }), 1],
            ['$set 原未宣告之設定', (vm) => Vue.set(vm.opt, 'panelZoom', { show: false }), 2],
            ['整個 opt 換新', (vm) => {
                T.setOpt(vm, { ...vm.opt })
            }, 2],
        ]
        for (let [name, act, max] of cases) {
            it(`${name}: 至多 ${max} 次`, async function() {
                let o = mkOpt('pointSets', null)
                for (let t of TYPES) o[t] = [mkSet(t, 0)]
                let vm = await T.mount(o)
                if (name !== '掛載') vm.nChangeOpt = 0
                await act(vm)
                await T.settle()
                assert.ok(vm.nChangeOpt >= 1 && vm.nChangeOpt <= max, `實際 ${vm.nChangeOpt} 次`)
                vm.$destroy()
            })
        }
    })

    // ===== Vue 觀察不到之設定變更 =====

    describe('未宣告而直接賦值之設定, 隨同一輪之資料變更生效', function() {
        //R23 要求 3: 任一資料鍵變更, 設定皆於同一輪重算。逐鍵驗, 且每鍵連續兩次(只在第一次生效者會漏第二次)
        let changes = [
            ...TYPES.map((t) => [t, (o) => {
                o[t][0].title = newTitle()
            }]),
            //影像沒有點擊函數
            ...TYPES.filter((t) => t !== 'imageSets').map((t) => [`${t}Click`, (o) => {
                o[`${t}Click`] = () => newTitle()
            }]),
        ]
        it('資料鍵共 11 個', function() {
            assert.strictEqual(changes.length, 11)
        })
        for (let [key, change] of changes) {
            it(`${key}: 連續兩次變更皆帶動設定`, async function() {
                let o = mkOpt('pointSets', null)
                for (let t of TYPES) {
                    o[t] = [mkSet(t, 0)]
                    if (t !== 'imageSets') o[`${t}Click`] = null
                }
                let vm = await T.mount(o)
                for (let show of [false, true]) {
                    vm.opt.panelZoom = { show } //未宣告, 直接賦值: Vue 觀察不到
                    await T.settle()
                    assert.strictEqual(vm.panelZoom.show, !show, '對照: 資料未變更時不生效')
                    change(vm.opt)
                    await T.settle()
                    assert.strictEqual(vm.panelZoom.show, show)
                }
                vm.$destroy()
            })
        }

        async function mountBare() {
            let o = mkOpt('pointSets', [mkSet('pointSets', 0)])
            delete o.zoom
            delete o.center
            return await T.mount(o)
        }

        it('zoom、center', async function() {
            let vm = await mountBare()
            vm.opt.center = [24.1, 120.7]
            vm.opt.zoom = 11
            vm.opt.pointSets = [mkSet('pointSets', 1)]
            await T.settle()
            assert.strictEqual(vm.map.getZoom(), 11)
            assert.deepStrictEqual(vm.map.getCenter(), { lat: 24.1, lng: 120.7 })
            vm.$destroy()
        })

        it('panelZoom、clusterPoints', async function() {
            let vm = await mountBare()
            vm.opt.panelZoom = { show: false }
            vm.opt.clusterPoints = true
            vm.opt.pointSets[0].points[0].title = 'Z'
            await T.settle()
            assert.strictEqual(vm.panelZoom.show, false)
            assert.strictEqual(vm.clusterOpts.enabled, true)
            vm.$destroy()
        })

        it('底圖清單多筆同時只改透明度, 或只改名稱與次序: 整份更新一次, 不逐筆呼叫', async function() {
            let bms = ['a', 'b', 'c'].map((name) => ({ name, type: 'raster', url: `https://${name}/{z}/{y}/{x}.png`, colorShade: '', visible: true, opacity: 1 }))
            let vm = await T.mount({ ...mkOpt('pointSets', null), panelBaseMaps: { baseMaps: bms } })
            let run = async (change) => {
                vm.map.ops.length = 0
                change(vm.opt.panelBaseMaps)
                await T.settle()
                return vm.map.ops.filter((v) => /BaseMap/.test(v))
            }
            assert.deepStrictEqual(await run((p) => p.baseMaps.forEach((bm) => {
                bm.opacity = 0.5
            })), ['updateBaseMapPaint'])
            assert.deepStrictEqual((await run((p) => {
                p.baseMaps = p.baseMaps.toReversed().map((bm) => ({ ...bm, name: `${bm.name}2` }))
            })).filter((v) => v !== 'addBaseMapStyles'), ['updateBaseMapsIncremental'])
            vm.$destroy()
        })

        it('以索引改 panelLabels.useItems', async function() {
            let vm = await mountBare()
            vm.opt.panelLabels.useItems[0] = 'lat'
            vm.opt.pointSets[0].title = 'Z'
            await T.settle()
            assert.deepStrictEqual(vm.panelLabels.useItems, ['lat'])
            vm.$destroy()
        })

        it('賦值為已觀察之物件者, 之後就地改該物件亦生效', async function() {
            for (let trigger of ['pointSets', 'panelLabels']) {
                let vm = await mountBare()
                let mine = Vue.observable({ show: true })
                vm.opt.panelZoom = mine
                if (trigger === 'pointSets') vm.opt.pointSets = [mkSet('pointSets', 1)]
                else vm.opt.panelLabels.title = 'P'
                await T.settle()
                assert.strictEqual(vm.panelZoom.show, true)
                mine.show = false
                await T.settle()
                assert.strictEqual(vm.panelZoom.show, false, `由 ${trigger} 帶出`)
                vm.$destroy()
            }
        })
    })

    // ===== 位姿 =====

    it('平移、縮放、改 center 與 zoom 交錯後, 地圖與 opt 一致, 且使用者操作不引發相機呼叫(R12)', async function() {
        let seed = 7
        let rnd = () => {
            seed = (seed * 1103515245 + 12345) % 2147483648
            return seed / 2147483648
        }
        let ll = () => [22 + rnd() * 3, 120 + rnd() * 2]
        for (let k = 0; k < 60; k++) {
            let vm = await T.mount(mkOpt('pointSets', [mkSet('pointSets', 0)]))
            for (let i = 0; i < 8; i++) {
                let r = Math.floor(rnd() * 5)
                let n0 = vm.map.st.calls.length
                if (r === 0) vm.map.userMove(ll())
                if (r === 1) vm.map.userMove(ll(), 5 + rnd() * 10)
                if (r === 2) vm.opt.center = ll()
                if (r === 3) vm.opt.zoom = 5 + Math.floor(rnd() * 10)
                if (r === 4) {
                    vm.opt.center = ll(); vm.opt.zoom = 5 + Math.floor(rnd() * 10)
                }
                if (rnd() < 0.5) vm.opt.pointSets[0].points[0].latLng = ll()
                let want = [...vm.opt.center]
                let wantZoom = vm.opt.zoom
                await T.settle()
                vm.map.endPan()
                await T.settle()
                if (r <= 1) assert.strictEqual(vm.map.st.calls.length, n0)
                let c = vm.map.getCenter()
                assert.deepStrictEqual([c.lat, c.lng], want)
                assert.strictEqual(vm.map.getZoom(), wantZoom)
                assert.deepStrictEqual(vm.opt.center, want)
                assert.strictEqual(vm.opt.zoom, wantZoom)
                assert.deepStrictEqual(vm.showLoc, { lat: dig(want[0], 7), lng: dig(want[1], 7) }) //面板之經緯度文字為地圖中心
            }
            vm.$destroy()
        }
    })

    it('掛載時 opt.zoom 被地圖夾入範圍者寫回實際層級; 在範圍內者(含未給)不寫, 相差 1e-9 以內視為相同(R12-7)', async function() {
        let run = async (z) => {
            let o = mkOpt('pointSets', [mkSet('pointSets', 0)])
            delete o.zoom
            let vm = await T.mount({ ...o, ...z }, { load: false })
            let r = ['zoom' in vm.opt, vm.opt.zoom]
            vm.$destroy()
            return r
        }
        assert.deepStrictEqual(await run({ zoom: 4.5, minZoom: 5 }), [true, 5])
        assert.deepStrictEqual(await run({ zoom: 9, maxZoom: 8 }), [true, 8])
        assert.deepStrictEqual(await run({}), [false, undefined])
        assert.deepStrictEqual(await run({ zoom: '7' }), [true, '7'])
        assert.deepStrictEqual(await run({ zoom: 1e-9, minZoom: 0, maxZoom: 0 }), [true, 1e-9])
    })

    it('移動停下而中心未變者不改寫 opt.center(陣列仍為同一個), 改變者寫入新值(R12)', async function() {
        let vm = await T.mount(mkOpt('pointSets', [mkSet('pointSets', 0)]))
        let c = vm.opt.center
        vm.map.userMove([23.5, 121], 10)
        await T.settle()
        assert.strictEqual(vm.opt.zoom, 10)
        assert.strictEqual(vm.opt.center, c)
        vm.map.userMove([23.5, 121.5])
        await T.settle()
        assert.deepStrictEqual([[...vm.opt.center], [...c]], [[23.5, 121.5], [23.5, 121]])
        vm.$destroy()
    })

    it('opt.center 為數字字串: 建圖即以其為中心; 執行期改給者, 與地圖中心相同即不平移也不改寫, 不同則只平移一次, 停下後寫回數字而不再平移(R12)', async function() {
        let vm = await T.mount({ ...mkOpt('pointSets', [mkSet('pointSets', 0)]), center: ['24', '121'] })
        let pans = () => vm.map.st.calls.filter((v) => v[0] !== 'setZoom').map((v) => v[1])
        assert.deepStrictEqual([vm.map.st.center, pans(), [...vm.opt.center]], [[24, 121], [], ['24', '121']])
        vm.map.userMove([24, 121]) //移動停下後之寫回照寫數字
        await T.settle()
        assert.deepStrictEqual([pans(), [...vm.opt.center]], [[], [24, 121]])
        vm.opt.center = ['24', '121']
        await T.settle()
        assert.deepStrictEqual([pans(), [...vm.opt.center]], [[], ['24', '121']])
        vm.opt.center = ['25', '122']
        await T.settle()
        assert.deepStrictEqual([pans(), [...vm.opt.center]], [[[122, 25]], ['25', '122']])
        vm.map.endPan()
        let n = vm.nChangeOpt
        await T.settle()
        assert.deepStrictEqual([pans(), [...vm.opt.center], vm.nChangeOpt - n], [[[122, 25]], [25, 122], 1])
        assert.deepStrictEqual(vm.showLoc, { lat: dig(25, 7), lng: dig(122, 7) })
        vm.$destroy()
    })

    it('panelsOrder: 陣列者照用其副本, 其餘為預設順序; 內容未變者不更換', async function() {
        let vm = await T.mount({ ...mkOpt('pointSets', [mkSet('pointSets', 0)]), panelsOrder: ['panelZoom', 'panelScale'] })
        let p = vm.panelsOrder
        assert.deepStrictEqual([...p], ['panelZoom', 'panelScale'])
        assert.notStrictEqual(p, vm.opt.panelsOrder)
        vm.opt.panelLabels.title = 'P'
        await T.settle()
        assert.strictEqual(vm.panelsOrder, p)
        for (let bad of [5, null, []]) {
            vm.opt.panelsOrder = ['panelZoom']
            await T.settle()
            assert.deepStrictEqual([...vm.panelsOrder], ['panelZoom'])
            vm.opt.panelsOrder = bad
            await T.settle()
            assert.deepStrictEqual([...vm.panelsOrder], ['panelBaseMaps', 'panelLabels', 'panelScale', 'panelCompassRose', 'panelCompass3d', 'panelZoom', 'panelItems', 'panelLegends'], JSON.stringify(bad))
        }
        vm.$destroy()
    })

    it('minZoom 大於 maxZoom 之警告:建圖後由元件於兩值之組合改變時再發, 其他設定改變與回復有效者不發(R12)', async function() {
        let msgs = []
        let warn0 = console.warn
        console.warn = (...args) => msgs.push(args.map(String).join(' '))
        try {
            let vm = await T.mount({ ...mkOpt('pointSets', [mkSet('pointSets', 0)]), minZoom: 12, maxZoom: 10 })
            let steps = [
                [() => {}, 0], //建圖時之一次由建圖處發出, 此處為替身
                [() => {
                    vm.opt.panelLabels.title = 'P'
                }, 0],
                [() => {
                    vm.opt.minZoom = 13
                }, 1],
                [() => {
                    vm.opt.maxZoom = 9
                }, 2],
                [() => {
                    vm.opt.minZoom = 5
                }, 2],
                [() => {
                    vm.opt.minZoom = 13
                }, 3],
            ]
            for (let [act, n] of steps) {
                act()
                await T.settle()
                assert.strictEqual(msgs.length, n, JSON.stringify(msgs))
            }
            vm.$destroy()
        }
        finally {
            console.warn = warn0
        }
        assert.ok(msgs.every((m) => m.includes('忽略 minZoom')), JSON.stringify(msgs))
    })

    it('縮放結束而移動仍持續(moveend 尚未發出)時即寫回層級, 中心待移動停下(R12)', async function() {
        let vm = await T.mount(mkOpt('pointSets', [mkSet('pointSets', 0)]))
        let c = vm.opt.center
        vm.map.st.zoom = 7.5
        vm.map.st.center = [24, 120]
        vm.map.fire('zoomend')
        assert.deepStrictEqual([vm.opt.zoom, vm.currentZoom, vm.opt.center === c], [7.5, 7.5, true])
        vm.map.fire('moveend')
        assert.deepStrictEqual([vm.opt.zoom, [...vm.opt.center]], [7.5, [24, 120]])
        await T.settle()
        vm.$destroy()
    })

    it('切換投影時層級與中心被地圖改動而不發 zoomend、moveend: 於 projectiontransition 寫回 opt; 未改動者不寫(R12-6)', async function() {
        let vm = await T.mount(mkOpt('pointSets', [mkSet('pointSets', 0)]))
        let c = vm.opt.center
        vm.map.fire('projectiontransition')
        assert.strictEqual(vm.opt.center, c)
        vm.map.st.zoom = 7.5
        vm.map.st.center = [24, 120]
        vm.map.fire('projectiontransition')
        assert.deepStrictEqual([vm.opt.zoom, [...vm.opt.center], vm.currentZoom, [...vm.currentCenter]], [7.5, [24, 120], 7.5, [24, 120]])
        await T.settle()
        vm.$destroy()
    })

    // ===== 面板之經緯度文字 =====

    describe('面板之經緯度文字: 掛載時與改 opt 所引起之移動停下後, 為地圖中心(R12)', function() {
        let bare = () => {
            let o = mkOpt('pointSets', [mkSet('pointSets', 0)])
            delete o.zoom
            delete o.center
            return o
        }
        let loc7 = (lat, lng) => ({ lat: lat.toFixed(7), lng: lng.toFixed(7) })
        //動畫結束後, 文字須為地圖中心, 且地圖中心為預期之位置
        let assertLoc = async (vm, want) => {
            await T.settle()
            vm.map.endPan()
            await T.settle()
            let c = vm.map.getCenter()
            assert.deepStrictEqual([c.lat, c.lng], want, '地圖中心')
            assert.deepStrictEqual(vm.showLoc, loc7(...want), '面板文字')
        }

        it('掛載、改 center、使用者平移後停下', async function() {
            let vm = await T.mount(mkOpt('pointSets', [mkSet('pointSets', 0)]))
            await assertLoc(vm, [23.5, 121])
            vm.opt.center = [24.1, 120.7]
            await assertLoc(vm, [24.1, 120.7])
            vm.map.userMove([22.9, 120.4])
            await assertLoc(vm, [22.9, 120.4])
            vm.$destroy()
        })

        it('掛載時未宣告 center 者為預設中心', async function() {
            let vm = await T.mount(bare())
            await assertLoc(vm, [23.5, 121.1])
            vm.$destroy()
        })

        it('滑鼠在圖上移動時為滑鼠位置', async function() {
            let vm = await T.mount(mkOpt('pointSets', [mkSet('pointSets', 0)]))
            vm.map.fire('mousemove', { lngLat: { lat: 24.5, lng: 120.25 } })
            assert.deepStrictEqual(vm.showLoc, loc7(24.5, 120.25))
            vm.$destroy()
        })

        //README〈opt 位姿契約〉T2: 新 opt 不帶 center、zoom 者跳到預設位姿
        for (let [name, extra] of [['未宣告 center、zoom', {}], ['只宣告 zoom', { zoom: 6 }]]) {
            it(`使用者平移後, 縮放動畫中 opt 整個換新(${name})`, async function() {
                let vm = await T.mount({ ...bare(), ...extra })
                vm.map.userMove([24.3, 122.4])
                await T.settle()
                vm.zoomIn()
                assert.strictEqual(vm.map.isMoving(), true)
                T.setOpt(vm, { ...bare(), ...extra })
                await assertLoc(vm, [23.5, 121.1])
                vm.$destroy()
            })
        }

        it('未宣告 center 而直接賦值, 平移動畫中再次賦值, 皆於同一輪 $set 新設定', async function() {
            let vm = await T.mount(bare())
            vm.opt.center = [24, 120]
            Vue.set(vm.opt, 'panelZoom', { show: true })
            await T.settle()
            assert.strictEqual(vm.map.isMoving(), true)
            vm.opt.center = [22, 122]
            Vue.set(vm.opt, 'panelScale', { show: true })
            await assertLoc(vm, [22, 122])
            vm.$destroy()
        })
    })

    // ===== 點擊回呼與插槽所得之 point =====

    describe('點擊回呼與插槽所得之 point: 整體唯讀, 改 opt 內之原資料後得新值', function() {
        let writes = {
            巢狀物件之欄位: (p) => {
                p.info.note = 'x'
            },
            巢狀物件加新欄位: (p) => {
                p.info.add = 1
            },
            巢狀陣列: (p) => {
                p.info.tags.push('b')
            },
            第一層欄位: (p) => {
                p.title = 'x'
            },
            第四層以下之物件: (p) => {
                p.info.a.b.c.d = 'x'
            },
            第四層以下之陣列: (p) => {
                p.info.a.b.list.push('x')
            },
        }
        let deep = () => ({ b: { c: { d: 'd0' }, list: [['l0']] } })
        let mkPoint = () => ({ latLng: [23, 121], title: 'p', msg: 'm', info: { note: 'n0', tags: ['a'], a: deep() } })

        for (let [name, write] of Object.entries(writes)) {
            it(`${name}: 改寫即拋 TypeError, 內容不變`, async function() {
                let got = null
                let o = mkOpt('pointSets', [{ ...mkSet('pointSets', 0), points: [mkPoint()] }])
                o.pointSetsClick = ({ point }) => {
                    got = point
                    assert.throws(() => write(point), TypeError)
                }
                let vm = await T.mount(o)
                T.clickPoint(vm)
                T.enterPoint(vm)
                assert.deepStrictEqual([got.title, got.info], ['p', { note: 'n0', tags: ['a'], a: deep() }])
                //插槽 point-popup、point-tooltip 所得者
                for (let k of ['activePoint', 'activePointTooltip']) {
                    assert.throws(() => write(vm[k]), TypeError, k)
                    assert.deepStrictEqual([vm[k].title, vm[k].info], ['p', { note: 'n0', tags: ['a'], a: deep() }], k)
                }
                vm.$destroy()
            })
        }

        it('改 opt 內之原資料後, 再次點擊與移入得新值; 原資料不因被取用而凍結', async function() {
            let got = []
            let o = mkOpt('pointSets', [{ ...mkSet('pointSets', 0), points: [mkPoint()] }])
            o.pointSetsClick = ({ point }) => got.push(point.info.note)
            let vm = await T.mount(o)
            for (let note of ['n0', 'n1', 'n2']) {
                vm.opt.pointSets[0].points[0].info.note = note
                await T.settle()
                T.clickPoint(vm)
                T.enterPoint(vm)
                assert.strictEqual(vm.activePoint.info.note, note)
                assert.strictEqual(vm.activePointTooltip.info.note, note)
            }
            assert.deepStrictEqual(got, ['n0', 'n1', 'n2'])
            vm.$destroy()
        })
    })

    // ===== Vue 不觀察之物件 =====

    it('地圖物件不被 Vue 觀察, 使用端仍可對它呼叫 markRaw', async function() {
        let vm = await T.mount(mkOpt('pointSets', [mkSet('pointSets', 0)]))
        assert.strictEqual('__ob__' in vm.map, false)
        assert.strictEqual('__ob__' in vm.map.st, false)
        assert.strictEqual(Object.keys(vm.map).includes('__v_skip'), false)
        assert.strictEqual(Vue.markRaw(vm.map), vm.map)
        vm.$destroy()
    })

    it('元件不另以響應式資料存放圖徵資料之副本', async function() {
        let mark = 'only-in-points'
        let s = mkSet('pointSets', 0)
        s.points[1].info = { mark }
        let vm = await T.mount(mkOpt('pointSets', [s]))
        //pointSets 為正規化後之資料; map 為假地圖, 記有繪圖收到之資料
        let ks = Object.keys(vm.$data).filter((k) => !['pointSets', 'map'].includes(k) && (JSON.stringify(vm.$data[k]) || '').includes(mark))
        assert.deepStrictEqual(ks, [])
        vm.$destroy()
    })

    it('地圖載入之前, 圖徵資料與清單已處理', async function() {
        let vm = await T.mount(mkOpt('pointSets', [mkSet('pointSets', 0)]), { load: false })
        assert.strictEqual(vm.pointSets.length, 1)
        assert.deepStrictEqual(vm.items.map((v) => v.name), ['s0'])
        vm.$destroy()
    })

    it('銷毀後改 opt 不再處理', async function() {
        let o = Vue.observable(mkOpt('pointSets', [mkSet('pointSets', 0)]))
        let vm = await T.mount(o)
        let data = vm.pointSets
        vm.$destroy()
        vm.nChangeOpt = 0
        o.panelLabels.title = 'P'
        o.pointSets[0].title = 'Z'
        await T.settle()
        assert.strictEqual(vm.nChangeOpt, 0)
        assert.strictEqual(vm.pointSets, data)
    })
})
