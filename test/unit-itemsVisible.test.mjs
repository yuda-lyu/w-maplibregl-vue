// 資料圖層之顯隱操作(圖層面板與 modifyItemsVisible)於使用端同時更改清單時(R28), 以及同一物件於清單內重複者(R21)。
// 規則: 操作當下以 opt 之現行清單為準; 寫回只落在現存之組, 不新增、不復活任何一組; opt 之顯隱、面板之列、地圖所得之資料三者一致
//
// 三維模型(R33)與六型圖徵同一套規則, 另有(以下代稱):
//   IV-skip    缺有效 origin 或 getModel 之組不列, 其餘各列之 updatePath 為於 opt.modelSets 之索引
//   IV-engine  opt.modelEngine 不是函數時全部不列, 其後補給者隨即列出; 引擎已建立者, 其後由設定移除仍照列; 引擎建立失敗者照列, 再由設定移除者不列
//   IV-order   order 只作用於面板之列序, 未給者列於六型之後; 既有各列之次序與索引不變
//   IV-cost    切換只改顯示: 不再次呼叫 getModel, 引擎只更新一次, 他型不重繪
//   IV-data    面板之列不含 getModel 與模型資料
//   IV-lost    繪圖環境遺失期間可操作, 恢復後以現行 visible 顯示
//   IV-none    沒有給 modelSets 者不更新面板之清單
import assert from 'assert/strict'
import { findClickedRow, findOptSet, findSetRow, readSetRows } from '../src/js/optSets.mjs'
import { loadMountOpt } from './tools/mountOpt.mjs'
import { compileTemplate, findAll, toTree } from './tools/vnodeTree.mjs'

const NAME = 'itemsVisible'
const TYPES = ['imageSets', 'pointSets', 'polylineSets', 'polygonSets', 'geojsonSets', 'contourSets', 'modelSets']
const ring = [[23, 121], [23, 122], [24, 122], [23, 121]]

//各型別之圖形資料
const shapes = {
    imageSets: () => ({ image: { url: 'a.png', lngMin: 121, lngMax: 122, latMin: 23, latMax: 24 } }),
    pointSets: () => ({ points: [{ latLng: [23, 121] }] }),
    polylineSets: () => ({ latLngs: ring.map((v) => [...v]) }),
    polygonSets: () => ({ latLngs: ring.map((v) => [...v]) }),
    geojsonSets: () => ({ geojson: { type: 'FeatureCollection', features: [] } }),
    contourSets: () => ({ points: [[23, 121, 1], [23, 122, 2], [24, 122, 3]] }),
    modelSets: () => ({ origin: [23, 121], getModel: () => ({ parts: [], meshs: [] }) }),
}

//三維模型引擎之替身: 所得之清單逐次複製(漏交者即看得出), 並依引擎之約定載入——首次要顯示時與 getModel 之參照改變時呼叫
const modelEngine = (map) => {
    let loaded = new Map()
    return {
        setSets: (sets) => {
            map.ops.push('draw:modelSets')
            map.drawn.modelSets = sets.map((v) => ({ ...v }))
            loaded.forEach((f, id) => {
                if (!sets.some((v) => v.id === id)) loaded.delete(id)
            })
            sets.forEach((v) => {
                if (!v.visible || loaded.get(v.id) === v.getModel) return
                loaded.set(v.id, v.getModel)
                v.getModel()
            })
        },
        restore: () => map.ops.push('restore:modelSets'),
        pick: () => null,
        dispose() {},
    }
}
const mk = (type, title, more = {}) => ({ title, visible: true, ...shapes[type](), ...more })

//更改清單之方式: (型別, 原清單) => 於 opt 上執行更改之函數
const edits = {
    '不變': () => {},
    '刪第一組': (t, opt) => opt[t].splice(0, 1),
    '刪中間一組': (t, opt) => opt[t].splice(1, 1),
    '刪最後一組': (t, opt) => opt[t].splice(2, 1),
    '全部刪除': (t, opt) => opt[t].splice(0, 3),
    '最前面加一組': (t, opt) => opt[t].unshift(mk(t, 'N')),
    '最後面加一組': (t, opt) => opt[t].push(mk(t, 'N')),
    '換掉一組': (t, opt) => opt[t].splice(1, 1, mk(t, 'N')),
    '前兩組對調': (t, opt) => opt[t].splice(0, 2, opt[t][1], opt[t][0]),
    '換成內容相同之整份新清單': (t, opt) => {
        opt[t] = opt[t].map((v) => ({ ...v }))
    },
    '換成四組之新清單': (t, opt) => {
        opt[t] = ['P', 'Q', 'R', 'S'].map((n) => mk(t, n))
    },
    '換成一組之新清單': (t, opt) => {
        opt[t] = [mk(t, 'P')]
    },
    '同一輪先刪後加再對調': (t, opt) => {
        opt[t].splice(0, 1)
        opt[t].push(mk(t, 'N'))
        opt[t].reverse()
    },
    '同一輪換兩次整份': (t, opt) => {
        opt[t] = [mk(t, 'X')]
        opt[t] = ['P', 'Q', 'R', 'S'].map((n) => mk(t, n))
    },
}

describe('資料圖層之顯隱操作(圖層面板與 modifyItemsVisible)', function() {
    let T = null
    let warns = []
    let warn0 = console.warn

    before(async function() {
        this.timeout(120000)
        T = await loadMountOpt(NAME)
        let { mount } = T
        T.mount = (opt, ...a) => mount({ modelEngine, ...opt }, ...a) //沒有給 modelSets 者, 引擎不會建立
    })
    after(function() {
        T.cleanup()
    })
    beforeEach(function() {
        warns = []
        console.warn = (...a) => warns.push(a.join(' '))
        T.errors.length = 0
    })
    afterEach(function() {
        console.warn = warn0
    })

    //更改之時點: 操作前已處理到哪一步
    let phases = {
        '同一輪': async () => {},
        '監看已執行而延遲之更新未執行': async () => {
            await T.Vue.nextTick()
        },
        '更新已完成': () => T.settle(),
    }

    //資料已處理而面板之清單未更新(兩者之延遲各自計時, 面板較晚)
    let processOnly = (vm, t) => vm[`change${t[0].toUpperCase()}${t.slice(1)}`]()

    //三者(opt、面板之列、交給地圖之資料)與元件內部之組, 皆以標題與顯隱比對
    let readAll = (vm, t) => {
        let pick = (arr) => (arr || []).map((v) => [v.title, v.visible])
        return { opt: pick(vm.opt[t]), items: vm.items.map((v) => [v.name, v.visible]), sets: pick(vm[t]), drawn: pick(vm.map.drawn[t]) }
    }
    let assertSame = (vm, t, want, msg) => {
        let r = readAll(vm, t)
        assert.deepEqual(r, { opt: want, items: want, sets: want, drawn: want }, msg)
    }

    for (let t of TYPES) {

        it(`${t}: 清單更改之方式 × 時點 × modifyItemsVisible: 全部寫入現行清單, 組數不變, 三者一致`, async function() {
            this.timeout(60000)
            let funs = {
                '全部隱藏': () => false,
                '全部顯示': () => true,
                '只隱藏 B 與 P': (v) => !['B', 'P'].includes(v.name),
            }
            for (let [ne, edit] of Object.entries(edits)) {
                for (let [np, wait] of Object.entries(phases)) {
                    for (let [nf, fun] of Object.entries(funs)) {
                        let msg = `${ne}／${np}／${nf}`
                        let vm = await T.mount({ [t]: ['A', 'B', 'C'].map((n) => mk(t, n)) })
                        edit(t, vm.opt)
                        await wait()
                        let sets = [...vm.opt[t]]
                        let seen = []
                        vm.modifyItemsVisible((v, k) => {
                            seen.push([v.name, k])
                            return fun(v, k)
                        })
                        let want = sets.map((v) => [v.title, fun({ name: v.title })])
                        assert.deepEqual(seen, sets.map((v, k) => [v.title, k]), msg) //逐一對現行之組呼叫
                        assert.deepEqual(vm.opt[t].map((v, k) => v === sets[k]), sets.map(() => true), msg) //仍為原來之各組
                        assertSame(vm, t, want, `${msg}(操作後)`)
                        await T.settle()
                        assertSame(vm, t, want, `${msg}(更新完成後)`)
                        vm.$destroy()
                    }
                }
            }
            assert.deepEqual(T.errors, [])
        })

        it(`${t}: 清單更改之方式 × 時點 × 點面板之各列: 只切換所點之組, 已不在清單者不動作, 三者一致`, async function() {
            this.timeout(60000)
            for (let [ne, edit] of Object.entries(edits)) {
                for (let [np, wait] of Object.entries(phases)) {
                    for (let i = 0; i < 4; i++) {
                        let msg = `${ne}／${np}／第 ${i} 列`
                        let vm = await T.mount({ [t]: ['A', 'B', 'C'].map((n) => mk(t, n)) })
                        let olds = [...vm.opt[t]]
                        assert.deepEqual(vm.items.map((v) => v.name), ['A', 'B', 'C'], msg) //沒有列者其後之比對皆為空
                        edit(t, vm.opt)
                        await wait()
                        let sets = [...vm.opt[t]]
                        let rows = vm.items.map((v) => v.name) //使用者所見之列
                        if (rows[i] === undefined) {
                            vm.$destroy()
                            continue
                        }
                        //所見為更新前之清單者: 該組仍在清單內即為該組; 已移除者, 其位置改為全新之組時視為該位置之組(整份換新), 否則不動作
                        let hit = np === '更新已完成' ? i : sets.indexOf(olds[i])
                        if (hit < 0 && i < sets.length && !olds.includes(sets[i])) hit = i
                        vm.toggleItemVisible(i)
                        let want = sets.map((v, k) => [v.title, k !== hit])
                        assert.deepEqual(vm.opt[t].map((v, k) => v === sets[k]), sets.map(() => true), msg)
                        assertSame(vm, t, want, `${msg}(操作後)`)
                        await T.settle()
                        assertSame(vm, t, want, `${msg}(更新完成後)`)
                        vm.$destroy()
                    }
                }
            }
            assert.deepEqual(T.errors, [])
        })

        it(`${t}: 使用端直接改 opt 之顯隱而不動其他設定: 面板之列與地圖所得之資料跟著改變`, async function() {
            for (let isReverse of [false, true]) { //面板之更新與資料之處理, 不論何者先執行
                let vm = await T.mount({ [t]: ['A', 'B', 'C'].map((n) => mk(t, n)) })
                vm.opt[t][1].visible = false
                await T.settle(isReverse)
                assertSame(vm, t, [['A', true], ['B', false], ['C', true]])
                vm.opt[t][1].visible = true
                await T.settle(isReverse)
                assertSame(vm, t, [['A', true], ['B', true], ['C', true]])
                vm.$destroy()
            }
        })

        it(`${t}: 同一輪換成多一組之新清單後全部隱藏, 新增之組亦隱藏`, async function() {
            let vm = await T.mount({ [t]: ['A', 'B'].map((n) => mk(t, n)) })
            vm.opt[t] = ['C', 'D', 'E'].map((n) => mk(t, n))
            vm.modifyItemsVisible(() => false)
            await T.settle()
            assertSame(vm, t, [['C', false], ['D', false], ['E', false]])
            vm.$destroy()
        })

        it(`${t}: 刪除一組後, 延遲之更新尚未執行即改顯隱: 元件內部不出現已刪除之組`, async function() {
            let vm = await T.mount({ [t]: ['A', 'B'].map((n) => mk(t, n)) })
            vm.opt[t].splice(1, 1)
            await T.Vue.nextTick()
            vm.modifyItemsVisible(() => false)
            assertSame(vm, t, [['A', false]])
            vm.$destroy()
        })
    }

    it('資料已處理而面板之清單未更新時, 點面板之各列: 只切換所點之組, 已移除者不動作亦不拋錯', async function() {
        for (let t of TYPES) {
            for (let [ne, edit] of Object.entries(edits)) {
                for (let i = 0; i < 3; i++) {
                    let msg = `${t}／${ne}／第 ${i} 列`
                    let vm = await T.mount({ [t]: ['A', 'B', 'C'].map((n) => mk(t, n)) })
                    let olds = [...vm.opt[t]]
                    edit(t, vm.opt)
                    processOnly(vm, t)
                    assert.deepEqual(vm.items.map((v) => v.name), ['A', 'B', 'C'], msg)
                    let sets = [...vm.opt[t]]
                    let hit = sets.indexOf(olds[i])
                    if (hit < 0 && i < sets.length && !olds.includes(sets[i])) hit = i
                    vm.toggleItemVisible(i)
                    await T.settle()
                    assertSame(vm, t, sets.map((v, k) => [v.title, k !== hit]), msg)
                    vm.$destroy()
                }
            }
        }
        assert.deepEqual(T.errors, [])
    })

    it('面板之清單已更新而畫面未更新時, 點畫面上之各列(真模板): 切換該列所示之組; 已移除者不動作', async function() {
        let { render, staticRenderFns } = compileTemplate('src/components/WMaplibreglVue.vue')
        let cases = {
            '對調後以方法改顯隱': [(o) => o.pointSets.reverse(), [['C', true], ['B', true], ['A', false]]],
            '刪第一組後以方法改顯隱': [(o) => o.pointSets.splice(0, 1), [['B', true], ['C', true]]],
        }
        for (let [name, [edit, want]] of Object.entries(cases)) {
            let vm = await T.mount({ panelItems: { show: true }, panelBaseMaps: { baseMaps: [], terrainMap: {} }, pointSets: ['A', 'B', 'C'].map((n) => mk('pointSets', n)) })
            vm.$options.staticRenderFns = staticRenderFns
            let [boxA] = findAll(toTree(render.call(vm)), (v) => v.tag === 'input' && v.attrs.type === 'checkbox')
            edit(vm.opt)
            vm.modifyItemsVisible(() => true) //面板之清單於此同步更新
            let el = { checked: false }
            boxA.on.change({ target: el })
            await T.settle()
            assertSame(vm, 'pointSets', want, name)
            assert.equal(el.checked, true, name) //該列現在為另一組, 其為顯示
            vm.$destroy()
        }
    })

    it('modifyItemsVisible 之函數內又以同一方法改顯隱: 以外層最後回傳者為準, opt、面板與地圖三者一致', async function() {
        for (let t of TYPES) {
            for (let b of [true, false]) {
                let vm = await T.mount({ [t]: [mk(t, 'A', { visible: b })] })
                let drawn = []
                let f = vm.renderSetsByType
                vm.renderSetsByType = (k) => {
                    drawn.push(vm[t][0].visible)
                    f(k)
                }
                vm.modifyItemsVisible(() => {
                    vm.modifyItemsVisible(() => !b)
                    return b
                })
                await T.settle()
                assertSame(vm, t, [['A', b]], t)
                assert.deepEqual(drawn, [!b, b], t)
                vm.$destroy()
            }
        }
    })

    it('modifyItemsVisible 所給之列只含文件所列之鍵', async function() {
        let vm = await T.mount({ pointSets: [mk('pointSets', 'A')], modelSets: [mk('modelSets', 'M')] })
        let got = []
        vm.modifyItemsVisible((v) => {
            got.push(Reflect.ownKeys(v).filter((k) => k !== '__ob__').sort())
            return true
        })
        let keys = ['msg', 'name', 'order', 'updatePath', 'visible']
        assert.deepEqual(got, [keys, keys]) //IV-data
        vm.$destroy()
    })

    it('有給 key 之組: 整份換新且順序不同者, 點面板之一列切換同一 key 之組; 該 key 已不在者不動作', async function() {
        for (let t of TYPES) {
            let keys = ['a', 'b', 'c']
            let vm = await T.mount({ [t]: keys.map((k) => mk(t, k, { key: k })) })
            vm.opt[t] = ['c', 'a'].map((k) => mk(t, k, { key: k }))
            vm.toggleItemVisible(0) //所見為 a
            assertSame(vm, t, [['c', true], ['a', false]], t)
            vm.opt[t] = ['a', 'c'].map((k) => mk(t, k, { key: k }))
            vm.opt[t].splice(1, 1)
            vm.toggleItemVisible(0) //所見為 c
            await T.settle()
            assertSame(vm, t, [['a', true]], t)
            vm.$destroy()
        }
    })

    it('圖層面板之核取方塊(真模板): 勾選即該組之顯隱; 更改者切換該組; 所點之組已移除者, 方塊還原為該列現在之顯隱', async function() {
        let { render, staticRenderFns } = compileTemplate('src/components/WMaplibreglVue.vue')
        let vm = await T.mount({ panelItems: { show: true }, panelBaseMaps: { baseMaps: [], terrainMap: {} }, pointSets: [mk('pointSets', 'A'), mk('pointSets', 'B', { visible: false }), mk('pointSets', 'C')] })
        vm.$options.staticRenderFns = staticRenderFns
        let boxes = () => findAll(toTree(render.call(vm)), (v) => v.tag === 'input' && v.attrs.type === 'checkbox')
        assert.deepEqual(boxes().map((v) => v.props.checked), [true, false, true])
        let el = { checked: true } //瀏覽器已先切換
        boxes()[1].on.change({ target: el })
        await T.settle()
        assertSame(vm, 'pointSets', [['A', true], ['B', true], ['C', true]])
        assert.deepEqual([boxes().map((v) => v.props.checked), el.checked], [[true, true, true], true])
        let { on } = boxes()[0]
        vm.opt.pointSets.splice(0, 1)
        el = { checked: false }
        on.change({ target: el })
        await T.settle()
        assertSame(vm, 'pointSets', [['B', true], ['C', true]])
        assert.equal(el.checked, true)
        vm.$destroy()
    })

    it('modifyItemsVisible 之函數於執行途中更改清單: 已移除者不復活, 新加之組不受該次操作影響', async function() {
        for (let t of TYPES) {
            let vm = await T.mount({ [t]: ['A', 'B', 'C'].map((n) => mk(t, n)) })
            let closed = []
            vm.closePopupByOwner = (path) => closed.push(path)
            vm.modifyItemsVisible((v) => {
                if (v.name === 'A') {
                    vm.opt[t].splice(1, 1)
                    vm.opt[t].unshift(mk(t, 'N'))
                }
                return false
            })
            let want = [['N', true], ['A', false], ['C', false]]
            assertSame(vm, t, want, t)
            assert.deepEqual(closed, [`${t}.0`, `${t}.2`]) //對已移除者不做任何事; 其餘依地圖上現有之索引
            await T.settle()
            assertSame(vm, t, want, t)
            vm.$destroy()
        }
    })

    it('顯隱操作只關閉由顯示轉為隱藏者之彈出視窗', async function() {
        for (let t of TYPES) {
            let vm = await T.mount({ [t]: [mk(t, 'A'), mk(t, 'B', { visible: false }), mk(t, 'C'), mk(t, 'D', { visible: false })] })
            let closed = []
            vm.closePopupByOwner = (path) => closed.push(path)
            vm.modifyItemsVisible((v) => ['C', 'D'].includes(v.name))
            assertSame(vm, t, [['A', false], ['B', false], ['C', true], ['D', true]], t)
            assert.deepEqual(closed, [`${t}.0`])
            vm.$destroy()
        }
    })

    it('點不存在之列、元件銷毀後再操作: 不動作亦不拋錯; 所點之列已不存在者, 方塊為未勾選', async function() {
        for (let t of TYPES) {
            let vm = await T.mount({ [t]: [mk(t, 'A')] })
            vm.toggleItemVisible(5)
            assertSame(vm, t, [['A', true]], t)
            vm.opt[t].splice(0, 1)
            let el = { checked: true }
            vm.toggleItemVisible(0, { target: el })
            await T.settle()
            assertSame(vm, t, [], t)
            assert.equal(el.checked, false)
            vm.opt[t].push(mk(t, 'B'))
            await T.settle()
            vm.$destroy()
            let nCall = 0
            vm.toggleItemVisible(0)
            vm.modifyItemsVisible(() => {
                nCall++
                return false
            })
            assert.deepEqual([vm.opt[t][0].visible, nCall], [true, 0], t)
        }
    })

    it('modifyItemsVisible 之函數途中移除一組, 經另一次顯隱操作後又放回: 放回者視為新加而不受該次操作影響, 不拋錯', async function() {
        for (let t of TYPES) {
            let vm = await T.mount({ [t]: ['A', 'B', 'C'].map((n) => mk(t, n)) })
            vm.modifyItemsVisible((v) => {
                if (v.name === 'A') {
                    let [b] = vm.opt[t].splice(1, 1)
                    vm.modifyItemsVisible(() => true)
                    vm.opt[t].push(b)
                }
                return false
            })
            let want = [['A', false], ['C', false], ['B', true]]
            assertSame(vm, t, want, t)
            await T.settle()
            assertSame(vm, t, want, t)
            vm.$destroy()
        }
    })

    it('modifyItemsVisible 之函數拋錯: 錯誤照常拋出, 先前已改之組三者仍一致', async function() {
        for (let t of TYPES) {
            let vm = await T.mount({ [t]: ['A', 'B', 'C'].map((n) => mk(t, n)) })
            assert.throws(() => vm.modifyItemsVisible((v) => {
                if (v.name === 'B') throw new Error('來自使用端')
                return false
            }), /來自使用端/)
            assertSame(vm, t, [['A', false], ['B', true], ['C', true]], t)
            vm.$destroy()
        }
    })

    it('掛載後第一次資料處理之前即呼叫 modifyItemsVisible: 依 opt 之現行清單生效', async function() {
        for (let t of TYPES) {
            let vm = await T.mount({ [t]: ['A', 'B'].map((n) => mk(t, n)) }, { load: false, wait: false })
            vm.modifyItemsVisible(() => false)
            vm.map.fire('load')
            await T.settle()
            assertSame(vm, t, [['A', false], ['B', false]], t)
            vm.$destroy()
        }
    })

    it('找回一組之索引: 原索引仍為該組者即為原索引(同一物件重複者亦然), 移位者為其現行索引, 已不在者為 -1', function() {
        let [a, b, c] = ['A', 'B', 'C'].map((title) => ({ title }))
        let cases = [
            [[a, a, b], 1, a, 1],
            [[a, a, b], 0, a, 0],
            [[b, a], 0, a, 1],
            [[b], 1, a, -1],
            [[b, c], 0, a, -1],
            [[], 0, a, -1],
        ]
        for (let [sets, k, owner, want] of cases) {
            assert.equal(findOptSet(sets, k, owner), want)
            assert.equal(findSetRow(readSetRows(sets), k, owner), want)
        }
        assert.equal(findOptSet(undefined, 0, a), -1)
    })

    it('所點之列於現行清單之索引: 同一物件; 同一 key; 同位置整份換新; 皆無者為 -1', function() {
        let [a, b] = ['A', 'B'].map((title) => ({ title }))
        let [ak, ak2, bk] = [{ title: 'A', key: 'a' }, { title: 'A2', key: 'a' }, { title: 'B', key: 'b' }]
        let cases = [
            [[a, a], [a, a], 1, 1],
            [[a, b], [b, a], 0, 1],
            [[ak], [b, ak2], 0, 1],
            [[ak], [b], 0, -1],
            [[a], [b], 0, 0],
            [[a, b], [b], 0, -1], //同位置者為原有之另一組
            [[a, b], [{ title: 'N' }, a], 1, -1],
            [[a], [bk], 0, -1], //同位置者有自己之 key: 不是該組換新
            [[a], [], 0, -1],
        ]
        for (let [i, [olds, rows, k, want]] of cases.entries()) {
            assert.equal(findClickedRow(readSetRows(olds), readSetRows(rows), k), want, String(i))
        }
    })

    it('沒有更改清單時, 顯隱操作不重新複製使用端之圖徵資料, 且每個有變更之型別只重繪一次', async function() {
        let vm = await T.mount({ pointSets: ['A', 'B'].map((n) => mk('pointSets', n)), polylineSets: [mk('polylineSets', 'L')] })
        let nRead = 0
        let ps = vm.opt.pointSets[0]
        let pts = ps.points
        Object.defineProperty(ps, 'points', {
            configurable: true,
            enumerable: true,
            get: () => {
                nRead++
                return pts
            },
        })
        let draws = []
        for (let name of ['renderPointSets', 'renderPolylineSets']) {
            let f = vm[name]
            vm[name] = () => {
                draws.push(name)
                f()
            }
        }
        vm.modifyItemsVisible((v) => v.name !== 'A')
        vm.toggleItemVisible(0)
        assert.deepEqual([nRead, draws], [0, ['renderPointSets', 'renderPointSets']])
        vm.$destroy()
    })

    describe('modifyItemsVisible 之函數回傳非布林者(含漏寫回傳)', function() {
        const bads = [undefined, null, 0, 1, '', 'false', 'true', NaN, {}, [], new Boolean(false)] //eslint-disable-line no-new-wrappers

        it('該項不變更, 其餘照常; 每個元件只警告一次', async function() {
            for (let t of TYPES) {
                for (let bad of bads) {
                    warns = []
                    let vm = await T.mount({ [t]: [mk(t, 'A'), mk(t, 'B', { visible: false }), mk(t, 'C')] })
                    let run = () => vm.modifyItemsVisible((v) => (v.name === 'C' ? false : bad))
                    run()
                    run()
                    await T.settle()
                    assertSame(vm, t, [['A', true], ['B', false], ['C', false]], `${t} ${String(bad)}`)
                    assert.deepEqual(warns, ['[WMaplibreglVue] invalid return value of the function given to modifyItemsVisible: must be a boolean, the item is not changed'], `${t} ${String(bad)}`)
                    vm.$destroy()
                }
            }
        })

        it('未宣告 visible 之組: 回傳非布林者不新增該鍵, 回傳布林者照常寫入', async function() {
            let sets = () => ['A', 'B'].map((n) => {
                let s = mk('pointSets', n)
                delete s.visible
                return s
            })
            let vm = await T.mount({ pointSets: sets() })
            vm.modifyItemsVisible((v) => (v.name === 'A' ? undefined : true))
            assert.deepEqual(vm.opt.pointSets.map((v) => [Object.keys(v).includes('visible'), v.visible]), [[false, undefined], [true, true]])
            vm.$destroy()
        })

        it('兩個元件各自警告一次; 皆回傳布林者不警告', async function() {
            let vm1 = await T.mount({ pointSets: [mk('pointSets', 'A')] })
            let vm2 = await T.mount({ pointSets: [mk('pointSets', 'A')] })
            vm1.modifyItemsVisible(() => true)
            assert.equal(warns.length, 0)
            vm1.modifyItemsVisible(() => {})
            vm2.modifyItemsVisible(() => {})
            vm2.modifyItemsVisible(() => {})
            assert.equal(warns.length, 2)
            vm1.$destroy()
            vm2.$destroy()
        })

        it('給的不是函數: 不動作、不警告', async function() {
            let vm = await T.mount({ pointSets: [mk('pointSets', 'A')] })
            for (let v of [undefined, null, true, false, {}]) vm.modifyItemsVisible(v)
            await T.settle()
            assertSame(vm, 'pointSets', [['A', true]])
            assert.deepEqual(warns, [])
            vm.$destroy()
        })
    })

    describe('同一物件於清單內重複(使用端之資料不被改寫)', function() {
        //未給 title、msg 之資料
        let bare = (t) => ({ visible: true, ...shapes[t]() })
        let count = (vm, t) => [vm[t].length, vm.items.length, vm.map.drawn[t].length]

        it('同一組放兩次且皆未給標題與說明: 照常顯示兩組, 不拋錯', async function() {
            for (let t of TYPES) {
                let s = bare(t)
                let before = JSON.stringify(s)
                let vm = await T.mount({ [t]: [s, s] })
                assert.deepEqual(count(vm, t), [2, 2, 2], t)
                assert.deepEqual(vm[t].map((v) => [v.title, v.msg, v.visible]), [['', '', true], ['', '', true]], t)
                assert.equal(JSON.stringify(s), before, t)
                assert.deepEqual(T.errors, [], t)
                vm.$destroy()
            }
        })

        it('同一點於兩組、同一點於同組兩次、兩組共用同一 points 陣列、點已凍結: 各點照常, 使用端之點不多出欄位', async function() {
            let cases = {
                '同一點於兩組': (p) => [{ visible: true, points: [p] }, { visible: true, points: [p] }],
                '同一點於同組兩次': (p) => [{ visible: true, points: [p, p] }],
                '共用 points 陣列': (p) => {
                    let ps = [p]
                    return [{ visible: true, points: ps }, { visible: true, size: 20, points: ps }]
                },
                '點已凍結': (p) => [{ visible: true, points: [Object.freeze(p)] }, { visible: true, points: Object.freeze([p]) }],
            }
            for (let [name, f] of Object.entries(cases)) {
                let p = { latLng: [23, 121] }
                let sets = f(p)
                let vm = await T.mount({ pointSets: sets })
                assert.deepEqual(vm.pointSets.map((v) => v.points.map((q) => [q.latLng, q.title, q.msg])), sets.map((v) => v.points.map(() => [[23, 121], '', ''])), name)
                assert.deepEqual(count(vm, 'pointSets'), [sets.length, sets.length, sets.length], name)
                assert.equal(JSON.stringify(p), '{"latLng":[23,121]}', name)
                assert.deepEqual(T.errors, [], name)
                vm.$destroy()
            }
        })

        it('共用 points 而集合之大小不同: 各組之點依各自之集合', async function() {
            let points = [{ latLng: [23, 121] }]
            let vm = await T.mount({ pointSets: [{ visible: true, size: 10, points }, { visible: true, size: 20, points }] })
            assert.deepEqual(vm.pointSets.map((v) => v.points[0].radius), [10, 20])
            vm.$destroy()
        })

        it('同一組放兩次者全部隱藏: 各列之彈出視窗各自依其索引關閉', async function() {
            for (let t of TYPES) {
                let s = mk(t, 'A')
                let vm = await T.mount({ [t]: [s, s] })
                let closed = []
                vm.closePopupByOwner = (path) => closed.push(path)
                vm.modifyItemsVisible(() => false)
                assert.deepEqual(closed, [`${t}.0`, `${t}.1`])
                vm.$destroy()
            }
        })

        it('同一組放兩次者切換其一: 兩列指同一個物件, 兩列與 opt 一起改變', async function() {
            for (let t of TYPES) {
                let s = mk(t, 'A')
                let vm = await T.mount({ [t]: [s, s, mk(t, 'B')] })
                vm.toggleItemVisible(1)
                let want = [['A', false], ['A', false], ['B', true]]
                assertSame(vm, t, want, `${t}(操作後)`)
                await T.settle()
                assertSame(vm, t, want, `${t}(更新完成後)`)
                vm.$destroy()
            }
        })
    })

    it('各組物件已凍結(寫不進 opt)者: 不拋錯, 三維模型與六型之結果相同', async function() {
        let rs = []
        for (let t of TYPES) {
            let vm = await T.mount({ [t]: [Object.freeze(mk(t, 'A')), mk(t, 'B')] })
            let r = []
            for (let op of [() => vm.toggleItemVisible(0), () => vm.modifyItemsVisible((v) => v.name !== 'A')]) {
                op()
                await T.settle()
                r.push(readAll(vm, t))
            }
            rs.push(r)
            vm.$destroy()
        }
        for (let [i, t] of TYPES.entries()) assert.deepEqual(rs[i], rs[0], t)
        assert.deepEqual(T.errors, [])
    })

    describe('三維模型(R33)', function() {
        const t = 'modelSets'
        let model = (title, more) => mk(t, title, more)
        let rows = (vm) => vm.items.map((v) => [v.name, v.updatePath, v.visible])
        //無效之組夾在其間: 缺原點、缺 getModel、原點超出範圍、不是物件
        let genMixed = () => [model('X', { origin: undefined }), model('A'), model('Y', { getModel: 'f' }), model('B'), model('Z', { origin: [120, 23] }), null, model('C')]

        it('無效之組在前與夾在其間: 只列有效者且路徑為於 opt 之索引; 點選與方法只寫回所指之組, 無效者不被改動', async function() {
            let vm = await T.mount({ [t]: genMixed() })
            assert.deepEqual(rows(vm), [['A', 'modelSets.1.visible', true], ['B', 'modelSets.3.visible', true], ['C', 'modelSets.6.visible', true]]) //IV-skip
            let sets = [...vm.opt[t]]
            let bads = [0, 2, 4, 5]
            let bads0 = JSON.stringify(bads.map((k) => sets[k]))
            let assertAll = (want, msg) => {
                let ks = [1, 3, 6]
                assert.deepEqual(ks.map((k) => sets[k].visible), want, `opt ${msg}`)
                assert.deepEqual(rows(vm), ['A', 'B', 'C'].map((n, i) => [n, `modelSets.${ks[i]}.visible`, want[i]]), `面板 ${msg}`)
                assert.deepEqual(vm.map.drawn[t].map((v) => [v.k, v.visible]), ks.map((k, i) => [k, want[i]]), `所繪 ${msg}`)
                assert.equal(JSON.stringify(bads.map((k) => vm.opt[t][k])), bads0, msg)
            }
            let ops = [
                [() => vm.toggleItemVisible(0), [false, true, true]],
                [() => vm.toggleItemVisible(2), [false, true, false]],
                [() => vm.toggleItemVisible(1), [false, false, false]],
                [() => vm.modifyItemsVisible((v) => v.name === 'B'), [false, true, false]],
                [() => vm.modifyItemsVisible((v) => v.updatePath === 'modelSets.6.visible'), [false, false, true]],
                [() => vm.modifyItemsVisible(() => true), [true, true, true]],
            ]
            for (let [i, [op, want]] of ops.entries()) {
                op()
                assertAll(want, `第 ${i} 步(操作後)`)
                await T.settle()
                assertAll(want, `第 ${i} 步(更新完成後)`)
            }
            vm.$destroy()
        })

        it('同一輪使一組由無效改為有效、由有效改為無效(換值與就地改): 操作以現行者為準', async function() {
            let cases = {
                '補上原點': [(s) => T.Vue.set(s[0], 'origin', [23, 121]), [0, 1, 3, 6]],
                '就地補上原點': [(s) => s[4].origin.reverse(), [1, 3, 4, 6]],
                '補上 getModel': [(s) => {
                    s[2].getModel = () => ({})
                }, [1, 2, 3, 6]],
                '原點改為無效': [(s) => {
                    s[1].origin = null
                }, [3, 6]],
                '就地使原點無效': [(s) => s[1].origin.pop(), [3, 6]],
                '移除 getModel': [(s) => {
                    s[1].getModel = null
                }, [3, 6]],
            }
            for (let [name, [edit, want]] of Object.entries(cases)) {
                let vm = await T.mount({ [t]: genMixed() })
                edit(vm.opt[t])
                vm.modifyItemsVisible(() => false)
                for (let when of ['操作後', '更新完成後']) {
                    let msg = `${name}(${when})`
                    assert.deepEqual(vm.items.map((v) => [v.updatePath, v.visible]), want.map((k) => [`modelSets.${k}.visible`, false]), msg) //IV-skip
                    assert.deepEqual(vm.opt[t].map((v, k) => (v && v.visible === false ? k : -1)).filter((k) => k >= 0), want, msg)
                    assert.deepEqual(vm.map.drawn[t].map((v) => [v.k, v.visible]), want.map((k) => [k, false]), msg)
                    await T.settle()
                }
                vm.$destroy()
            }
        })

        it('函數內使該組成為無效並又以同一方法改顯隱: 該組已不列, 不寫回亦不拋錯; 其餘照常', async function() {
            let vm = await T.mount({ [t]: ['A', 'B'].map((n) => model(n)) })
            vm.modifyItemsVisible((v) => {
                if (v.name === 'A') {
                    vm.opt[t][0].origin = null
                    vm.modifyItemsVisible(() => true)
                }
                return false
            })
            await T.settle()
            assert.deepEqual([vm.opt[t].map((v) => v.visible), rows(vm)], [[true, false], [['B', 'modelSets.1.visible', false]]])
            vm.$destroy()
        })

        it('沒有引擎(未給、不是函數): 全部不列, 方法不改 opt; 其後補給者, 同一輪與更新後皆隨即列出; 引擎建立後由設定移除者照列且可操作', async function() {
            for (let bad of [undefined, null, 5, {}]) {
                for (let isNow of [true, false]) {
                    let vm = await T.mount({ modelEngine: bad, pointSets: [mk('pointSets', 'P')], [t]: ['A', 'B'].map((n) => model(n)) })
                    assert.deepEqual(vm.items.map((v) => v.name), ['P'], String(bad)) //IV-engine
                    vm.modifyItemsVisible(() => false)
                    vm.toggleItemVisible(1)
                    assert.deepEqual(vm.opt[t].map((v) => v.visible), [true, true])
                    vm.opt.modelEngine = modelEngine
                    if (!isNow) {
                        await T.settle()
                        assert.deepEqual(vm.items.map((v) => v.name), ['P', 'A', 'B'])
                        assert.deepEqual(vm.map.drawn[t].map((v) => v.visible), [true, true])
                    }
                    vm.modifyItemsVisible((v) => v.name !== 'A')
                    let want = [['P', 'pointSets.0.visible', true], ['A', 'modelSets.0.visible', false], ['B', 'modelSets.1.visible', true]]
                    assert.deepEqual([rows(vm), vm.opt[t].map((v) => v.visible)], [want, [false, true]], String(isNow))
                    await T.settle()
                    assert.deepEqual([rows(vm), vm.map.drawn[t].map((v) => v.visible)], [want, [false, true]])
                    vm.opt.modelEngine = null //引擎建立後不因設定改變而移除, 模型仍顯示
                    await T.settle()
                    assert.deepEqual(rows(vm), want)
                    vm.toggleItemVisible(2)
                    await T.settle()
                    assert.deepEqual([vm.items.map((v) => v.visible), vm.opt[t].map((v) => v.visible), vm.map.drawn[t].map((v) => v.visible)], [[true, false, false], [false, false], [false, false]])
                    vm.$destroy()
                }
            }
        })

        it('引擎是函數而建立失敗(拋錯、回傳不合): 照列, 可操作且寫回 opt; 再由設定移除者不列', async function() {
            let error0 = console.error
            console.error = () => {}
            try {
                for (let bad of [() => {
                    throw new Error('壞引擎')
                }, () => null]) {
                    let vm = await T.mount({ modelEngine: bad, [t]: [model('A')] })
                    assert.deepEqual(rows(vm), [['A', 'modelSets.0.visible', true]]) //IV-engine
                    vm.toggleItemVisible(0)
                    await T.settle()
                    assert.deepEqual([rows(vm), vm.opt[t][0].visible], [[['A', 'modelSets.0.visible', false]], false])
                    vm.opt.modelEngine = null
                    await T.settle()
                    assert.deepEqual(rows(vm), [])
                    vm.$destroy()
                }
            }
            finally {
                console.error = error0
            }
        })

        it('列序: 未給 order 者列於六型之後; 有給者與六型一起依數字排, 同值者六型在前; 判定同六型', async function() {
            let six = TYPES.slice(0, 6)
            let names = async (orders, ...ms) => {
                let vm = await T.mount({ ...Object.fromEntries(six.map((k, i) => [k, [mk(k, k, orders[i] === undefined ? {} : { order: orders[i] })]])), [t]: ms })
                let r = vm.items.map((v) => v.name)
                vm.$destroy()
                return r
            }
            assert.deepEqual(await names([], model('A'), model('B')), [...six, 'A', 'B']) //IV-order
            assert.deepEqual(await names([3, 1], model('A', { order: 2 }), model('B')), ['pointSets', 'A', 'imageSets', ...six.slice(2), 'B'])
            assert.deepEqual(await names([1], model('A', { order: 1 }), model('B', { order: '-0.5' })), ['B', 'imageSets', 'A', ...six.slice(1)])
            for (let bad of [null, undefined, '', 'x', NaN, Infinity, true, {}]) assert.deepEqual(await names([5], model('A', { order: bad })), [...six, 'A'], String(bad))
        })

        it('執行中改 title、msg、order 者面板之列隨之改變; 未給 title、msg 者同六型為空字串', async function() {
            let vm = await T.mount({ polygonSets: [{ visible: true, ...shapes.polygonSets() }], [t]: [{ ...shapes[t]() }, model('B')] })
            let pick = () => vm.items.map((v) => [v.name, v.msg, v.order])
            assert.deepEqual(pick(), [['', '', null], ['', '', null], ['B', '', null]])
            Object.entries({ title: 'A', msg: '說明', order: 2 }).forEach(([k, v]) => T.Vue.set(vm.opt[t][0], k, v))
            await T.settle()
            assert.deepEqual(pick(), [['A', '說明', 2], ['', '', null], ['B', '', null]])
            vm.$destroy()
        })

        it('切換之代價: getModel 之呼叫次數不變, 引擎每次操作只更新一次, 他型不重繪; 一開始隱藏者首次顯示才載入', async function() {
            let nums = { A: 0, B: 0 }
            let gen = (n, visible) => model(n, {
                visible,
                getModel: () => {
                    nums[n]++
                }
            })
            let vm = await T.mount({ pointSets: [mk('pointSets', 'P')], polygonSets: [mk('polygonSets', 'G')], [t]: [gen('A', true), gen('B', false)] })
            assert.deepEqual(nums, { A: 1, B: 0 })
            let step = async (op) => {
                vm.map.ops.length = 0
                op()
                await T.settle()
                return [...vm.map.ops]
            }
            for (let i = 0; i < 4; i++) assert.deepEqual(await step(() => vm.toggleItemVisible(2)), ['draw:modelSets']) //IV-cost
            assert.deepEqual(await step(() => vm.modifyItemsVisible((v) => v.name !== 'A')), ['draw:modelSets'])
            assert.deepEqual(nums, { A: 1, B: 1 })
            for (let b of [true, false, true]) await step(() => vm.modifyItemsVisible((v) => v.updatePath.startsWith('pointSets.') || b))
            assert.deepEqual(nums, { A: 1, B: 1 })
            assert.deepEqual(await step(() => vm.modifyItemsVisible(() => true)), []) //沒有改變者不重繪
            assert.deepEqual(await step(() => vm.toggleItemVisible(0)), ['draw:pointSets']) //他型之切換不更新模型
            assert.deepEqual(await step(() => {
                vm.opt[t][0].title = 'A2'
            }), ['draw:modelSets'])
            vm.$destroy()
        })

        it('同一輪換掉 getModel 後改為顯示: 只呼叫新者; 換掉 modelSetsClick 者不更新引擎', async function() {
            let calls = []
            let vm = await T.mount({ [t]: [model('A', { visible: false, getModel: () => calls.push('舊') })], modelSetsClick: () => {} })
            vm.opt[t][0].getModel = () => calls.push('新')
            vm.toggleItemVisible(0)
            await T.settle()
            assert.deepEqual(calls, ['新']) //IV-cost
            vm.map.ops.length = 0
            vm.opt.modelSetsClick = () => {}
            await T.settle()
            assert.deepEqual(vm.map.ops, [])
            vm.$destroy()
        })

        it('只留某一型: 模型隨之隱藏; 只留模型者, 六型隨之隱藏', async function() {
            let vm = await T.mount(Object.fromEntries(TYPES.map((k) => [k, [mk(k, k)]])))
            for (let only of ['pointSets', t]) {
                vm.modifyItemsVisible((v) => v.updatePath.startsWith(`${only}.`))
                await T.settle()
                assert.deepEqual(TYPES.filter((k) => vm.opt[k][0].visible), [only])
                assert.deepEqual(TYPES.filter((k) => vm.map.drawn[k][0].visible), [only])
            }
            vm.$destroy()
        })

        it('面板(真模板): 只有模型者亦出現面板與其標題、說明; 勾選即切換; show 為 false 與沒有引擎者不出現', async function() {
            let { render, staticRenderFns } = compileTemplate('src/components/WMaplibreglVue.vue')
            let base = { panelBaseMaps: { baseMaps: [], terrainMap: {} }, panelItems: { show: true } }
            let gen = async (more) => {
                let vm = await T.mount({ ...base, [t]: [model('X', { origin: null }), model('A', { msg: '說明文字' })], ...more })
                vm.$options.staticRenderFns = staticRenderFns
                return vm
            }
            let boxes = (vm) => findAll(toTree(render.call(vm)), (v) => v.tag === 'input' && v.attrs.type === 'checkbox')
            let vm = await gen()
            let text = JSON.stringify(findAll(toTree(render.call(vm)), (v) => v.tag === 'label'))
            assert.deepEqual([boxes(vm).length, text.includes('"A"'), text.includes('說明文字'), text.includes('"X"')], [1, true, true, false])
            let el = { checked: false }
            boxes(vm)[0].on.change({ target: el })
            await T.settle()
            assert.deepEqual([vm.opt[t].map((v) => v.visible), boxes(vm)[0].props.checked, el.checked], [[true, false], false, false])
            vm.$destroy()
            for (let more of [{ panelItems: { show: false } }, { modelEngine: undefined }]) {
                vm = await gen(more)
                assert.equal(boxes(vm).length, 0)
                vm.$destroy()
            }
        })

        it('繪圖環境遺失期間操作: opt 與面板隨即改變而不動地圖, 恢復後以現行者顯示一次', async function() {
            for (let op of [(vm) => vm.toggleItemVisible(1), (vm) => vm.modifyItemsVisible((v) => v.name !== 'B')]) {
                let vm = await T.mount({ [t]: ['A', 'B'].map((n) => model(n)) })
                vm.map.fire('webglcontextlost')
                vm.map.ops.length = 0
                op(vm)
                await T.settle()
                let want = [['A', 'modelSets.0.visible', true], ['B', 'modelSets.1.visible', false]]
                assert.deepEqual([rows(vm), vm.opt[t][1].visible, vm.map.ops], [want, false, []]) //IV-lost
                vm.map.fire('style.load')
                await T.settle()
                assert.deepEqual([vm.map.drawn[t].map((v) => v.visible), vm.map.ops.filter((v) => v.endsWith(t))], [[true, false], ['draw:modelSets', 'restore:modelSets']])
                vm.$destroy()
            }
        })

        it('無效之組只說明一次: 其後之操作與無關之變更不重複; 內容改變者再說明', async function() {
            let vm = await T.mount({ [t]: genMixed() })
            assert.deepEqual(warns.map((v) => /modelSets\[(\d)\]/.exec(v)[1]), ['0', '2', '4', '5'])
            for (let i = 0; i < 3; i++) {
                vm.toggleItemVisible(0)
                await T.settle()
            }
            vm.opt[t][1].title = 'A2'
            await T.settle()
            assert.equal(warns.length, 4)
            vm.opt[t][1].origin = null
            await T.settle()
            assert.deepEqual(warns.slice(4).map((v) => /modelSets\[(\d)\]/.exec(v)[1]), ['0', '1', '2', '4', '5'])
            vm.$destroy()
        })

        it('沒有給 modelSets 者, 與內容未變者: 處理三維模型之設定時不更新面板之清單與地圖; 內容改變者才更新', async function() {
            for (let sets of [undefined, null, [], [model('A')]]) {
                let vm = await T.mount({ pointSets: [mk('pointSets', 'P')], modelSetsClick: null, [t]: sets })
                vm.map.ops.length = 0
                vm.changeModelSets()
                assert.deepEqual([T.countPending(), vm.map.ops], [0, []]) //IV-none
                vm.opt[t] = [model('B')]
                vm.changeModelSets()
                assert.equal(T.countPending(), 1)
                await T.settle()
                assert.deepEqual(vm.items.map((v) => v.name), ['P', 'B'])
                vm.$destroy()
            }
        })
    })
})
