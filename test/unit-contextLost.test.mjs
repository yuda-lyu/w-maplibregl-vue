// WebGL 繪圖環境遺失與恢復(R29): 遺失期間不對地圖增修來源、圖層、投影、地形(引擎會改用空白樣式, 恢復後全部圖層消失), 元件內部之資料、面板與 opt 照常更新;
// 恢復而樣式載入完成後, 以現行 opt 為準只補做有變更者。真引擎之恢復結果由 e2e-contextlost 驗
import assert from 'assert/strict'
import { setBaseMapSprite } from '../src/js/baseMapStyles.mjs'
import { loadMountOpt } from './tools/mountOpt.mjs'

const NAME = 'contextLost'

describe('繪圖環境遺失與恢復(R29)', function() {
    let T = null
    let errs = [] //console.error 之內容
    let rejects = [] //未處理之拒絕
    let error0 = console.error
    let onReject = (err) => rejects.push(String(err && err.message))

    before(async function() {
        this.timeout(120000)
        T = await loadMountOpt(NAME)
        process.on('unhandledRejection', onReject)
    })
    after(function() {
        process.off('unhandledRejection', onReject)
        T.cleanup()
    })
    beforeEach(function() {
        T.errors.length = 0
        errs = []
        rejects = []
        console.error = (...a) => errs.push(a.map((v) => (v instanceof Error ? v.message : v)).join(' '))
    })
    afterEach(async function() {
        console.error = error0
        await new Promise((resolve) => setImmediate(resolve))
        assert.deepEqual([T.errors, rejects], [[], []])
    })

    let ring = [[23, 121], [23, 122], [24, 122], [23, 121]]
    let bms = () => [
        { name: 'A', url: 'https://a.example/{z}/{x}/{y}.png', visible: true, colorShade: 'light' },
        { name: 'B', url: 'https://b.example/{z}/{x}/{y}.png', visible: false, colorShade: 'light' },
        { name: 'O', url: 'https://o.example/{z}/{x}/{y}.png', visible: false, colorShade: '' },
    ]
    let mkOpt = (more = {}) => ({
        zoom: 7,
        center: [23.5, 121],
        panelBaseMaps: { baseMaps: bms(), terrainMap: {} },
        pointSets: [{ title: 'P0', points: [{ latLng: [23, 121] }] }, { title: 'P1', points: [{ latLng: [24, 121] }] }],
        polylineSets: [{ title: 'L0', latLngs: ring }],
        polygonSets: [{ title: 'G0', latLngs: ring }],
        geojsonSets: [{ title: 'J0', geojson: { type: 'FeatureCollection', features: [] } }],
        imageSets: [{ title: 'I0', visible: true, image: { url: 'a.png', lngMin: 121, lngMax: 122, latMin: 23, latMax: 24 } }],
        contourSets: [{ title: 'C0', visible: true, points: [[23, 121, 1], [23, 122, 2], [24, 122, 3]] }],
        clusterPoints: false,
        projection: '',
        minZoom: 0,
        ...more,
    })
    let open = async (more, cfg) => {
        let vm = await T.mount(mkOpt(more), cfg)
        vm.map.ops = []
        return vm
    }
    let lose = (vm) => vm.map.fire('webglcontextlost')
    let restore = async (vm) => {
        vm.map.fire('webglcontextrestored')
        vm.map.fire('style.load')
        await T.settle()
    }
    //恢復後一律檢查已下載之樣式檔是否尚未加入(沒有缺者時不動地圖)
    const CHECK = 'addBaseMapStyles'

    it('遺失期間沒有變更者, 恢復後不動地圖', async function() {
        let vm = await open()
        lose(vm)
        await T.settle()
        await restore(vm)
        assert.deepEqual([vm.map.ops, vm.mapLoaded], [[CHECK], true])
        vm.$destroy()
    })

    it('地形開啟中遺失者, 恢復後先移除再以同一設定重建地形, 早於其餘補做; 期間又改地形設定者照樣套用', async function() {
        const terrain = { source: 'terrain-source', exaggeration: 1.5 }
        let rebuilt = ['setTerrain:null', `setTerrain:${JSON.stringify(terrain)}`]
        let vm = await open()
        vm.map.st.terrain = terrain
        lose(vm)
        vm.opt.polygonSets.splice(0, 1)
        await T.settle()
        assert.deepEqual(vm.map.ops, []) //R29: 期間不動地圖
        await restore(vm)
        assert.deepEqual(vm.map.ops, [...rebuilt, CHECK, 'draw:polygonSets']) //R29: 恢復後重建地形
        assert.ok(vm.map.st.terrain !== terrain) //交給地圖者為副本
        vm.map.ops = []
        lose(vm)
        vm.opt.panelBaseMaps.terrainMap = { terrainSource: { url: 'https://t.example/{z}/{x}/{y}.png' } }
        await T.settle()
        await restore(vm)
        assert.deepEqual(vm.map.ops, [...rebuilt, CHECK, 'applyTerrain'])
        vm.$destroy()
    })

    //遺失期間之更改 → 恢復後對地圖補做者(依序)
    let changes = {
        '六型資料: 點': [(vm) => vm.opt.pointSets[0].points.push({ latLng: [23.2, 121] }), ['draw:pointSets']],
        '六型資料: 折線': [(vm) => vm.opt.polylineSets.push({ title: 'L1', latLngs: ring }), ['draw:polylineSets']],
        '六型資料: 多邊形': [(vm) => vm.opt.polygonSets.splice(0, 1), ['draw:polygonSets']],
        '六型資料: geojson': [(vm) => vm.opt.geojsonSets.splice(0, 1, { title: 'J1', geojson: { type: 'FeatureCollection', features: [] } }), ['draw:geojsonSets']],
        '六型資料: 圖片': [(vm) => vm.opt.imageSets.splice(0, 1), ['draw:imageSets']],
        '六型資料: 等值線': [(vm) => vm.opt.contourSets.splice(0, 1), ['draw:contourSets']],
        '顯隱: 改 opt': [(vm) => T.Vue.set(vm.opt.polylineSets[0], 'visible', false), ['draw:polylineSets']],
        '顯隱: 方法, 兩型': [(vm) => vm.modifyItemsVisible((v) => !['P1', 'G0'].includes(v.name)), ['draw:pointSets', 'draw:polygonSets']],
        '顯隱: 面板之一列': [(vm) => vm.toggleItemVisible(0), ['draw:imageSets']],
        '底圖: 改 opt 之可見性': [(vm) => {
            vm.opt.panelBaseMaps.baseMaps[0].visible = false
            vm.opt.panelBaseMaps.baseMaps[1].visible = true
        }, ['updateBaseMapsIncremental', CHECK]],
        '底圖: 換清單': [(vm) => {
            vm.opt.panelBaseMaps.baseMaps = bms().slice(1)
        }, ['applyBaseMaps', CHECK]],
        '底圖: 只改透明度': [(vm) => T.Vue.set(vm.opt.panelBaseMaps.baseMaps[1], 'opacity', 0.5), ['updateBaseMapPaint']],
        '地形': [(vm) => {
            vm.opt.panelBaseMaps.terrainMap = { terrainSource: { url: 'https://t.example/{z}/{x}/{y}.png' } }
        }, ['applyTerrain']],
        '投影': [(vm) => {
            vm.opt.projection = 'mercator'
        }, ['projection:mercator']],
        '叢集': [(vm) => {
            vm.opt.clusterPoints = true
        }, ['draw:pointSets']],
        '叢集與點資料同時改: 點只重繪一次者以重建為準': [(vm) => {
            vm.opt.clusterPoints = true
            vm.opt.pointSets.splice(0, 1)
        }, ['draw:pointSets', 'draw:pointSets']],
        '縮放範圍: 期間即生效; 層級改變者, 自動投影於恢復後重算': [(vm) => {
            vm.opt.minZoom = 9
        }, ['projection:']],
        '層級與中心: 期間即生效; 自動投影於恢復後重算': [(vm) => {
            vm.opt.zoom = 9
            vm.opt.center = [24, 121]
        }, ['projection:']],
        '層級(已明給投影)與中心: 期間即生效, 恢復後不必補做': [(vm) => {
            vm.opt.zoom = 9
        }, [], { projection: 'globe' }],
        '面板設定: 與地圖無關': [(vm) => T.Vue.set(vm.opt, 'panelScale', { show: true }), []],
    }
    for (let [name, [act, ops, more]] of Object.entries(changes)) {
        it(`遺失期間更改(${name}): 期間不增修地圖, 恢復後只補做有變更者, 結果同未遺失者`, async function() {
            let vm = await open(more)
            lose(vm)
            act(vm)
            await T.settle()
            assert.deepEqual(vm.map.ops, [])
            await restore(vm)
            let isBaseMap = (v) => v.includes('BaseMap')
            let isProj = (v) => v.startsWith('projection')
            assert.deepEqual(vm.map.ops, [...ops.filter(isProj), ...ops.filter(isBaseMap), CHECK, ...ops.filter((v) => !isProj(v) && !isBaseMap(v))])
            //對照: 未遺失而做同一更改者, 當下即對地圖做同樣之更新, 元件內部之資料與地圖所得者相同
            let want = await open(more)
            act(want)
            await T.settle()
            assert.deepEqual(want.map.ops, ops)
            assert.deepEqual(T.read(vm), T.read(want))
            assert.deepEqual(vm.map.drawn, want.map.drawn)
            assert.deepEqual([vm.map.getZoom(), vm.map.getCenter(), vm.opt.zoom, [...vm.opt.center]], [want.map.getZoom(), want.map.getCenter(), want.opt.zoom, [...want.opt.center]])
            assert.deepEqual(errs, [])
            vm.$destroy()
            want.$destroy()
        })
    }

    it('全部同時改且整個換掉 opt: 恢復後各補做一次, 依投影、底圖、地形、圖徵之順序', async function() {
        let vm = await open()
        lose(vm)
        T.setOpt(vm, {
            zoom: 9,
            center: [24, 121.5],
            projection: 'globe',
            panelBaseMaps: { baseMaps: bms().slice(1, 2), terrainMap: { terrainSource: { url: 'https://t.example/{z}/{x}/{y}.png' } } },
            pointSets: [{ title: 'N', points: [{ latLng: [23, 121] }] }],
        })
        await T.settle()
        assert.deepEqual(vm.map.ops, [])
        await restore(vm)
        let i = (k) => vm.map.ops.indexOf(k)
        assert.equal(i('projection:globe'), 0)
        assert.ok(i('applyBaseMaps') > 0 && i('applyTerrain') > i('applyBaseMaps') && i('draw:pointSets') > i('applyTerrain'))
        assert.deepEqual(vm.map.ops.filter((v) => v.startsWith('draw:')).sort(), T.TYPES.map((t) => `draw:${t}`).sort())
        assert.deepEqual([vm.map.drawn.pointSets.map((v) => v.title), vm.map.drawn.polylineSets, vm.map.getZoom()], [['N'], [], 9])
        vm.$destroy()
    })

    it('改了又改回者: 底圖清單與恢復前地圖上者相同, 不重新套用', async function() {
        let vm = await open()
        lose(vm)
        vm.opt.panelBaseMaps.baseMaps[1].visible = true
        vm.opt.panelBaseMaps.baseMaps[0].visible = false
        await T.settle()
        vm.opt.panelBaseMaps.baseMaps[1].visible = false
        vm.opt.panelBaseMaps.baseMaps[0].visible = true
        await T.settle()
        await restore(vm)
        assert.deepEqual(vm.map.ops, [CHECK])
        vm.$destroy()
    })

    it('恢復後之樣式尚未載完即再次遺失: 兩段期間之更改皆於最後補做, 底圖以第一次遺失前之地圖為準', async function() {
        let vm = await open()
        lose(vm)
        vm.opt.panelBaseMaps.baseMaps[0].visible = false
        vm.opt.panelBaseMaps.baseMaps[1].visible = true
        vm.opt.polylineSets.splice(0, 1)
        await T.settle()
        vm.map.fire('webglcontextrestored')
        lose(vm)
        vm.opt.polygonSets.splice(0, 1)
        await T.settle()
        assert.deepEqual([vm.map.ops, vm.mapLoaded], [[], false])
        await restore(vm)
        assert.deepEqual(vm.map.ops, ['updateBaseMapsIncremental', CHECK, CHECK, 'draw:polylineSets', 'draw:polygonSets'])
        //補做完再次遺失與恢復: 不重複補做
        vm.map.ops = []
        lose(vm)
        await restore(vm)
        assert.deepEqual(vm.map.ops, [CHECK])
        vm.$destroy()
    })

    it('底圖清單變更所得之引數, 以及整組更換後之疊序(山影、資料圖層依序移回底圖之上, 再依型別重排): 遺失與否皆同', async function() {
        for (let isLost of [false, true]) {
            let vm = await open()
            let act = async (f) => {
                vm.map.ops = []
                vm.map.args = []
                if (isLost) lose(vm)
                f()
                await T.settle()
                if (isLost) await restore(vm)
            }
            await act(() => {
                T.Vue.set(vm.opt.panelBaseMaps.baseMaps[1], 'opacity', 0.5)
            })
            let list = vm.panelBaseMaps.baseMaps
            let args = vm.map.args.filter((v) => v[0] === 'updateBaseMapPaint')
            assert.deepEqual(args.map((v) => [v[1] === list, v[2]]), [[true, undefined]]) //全部條目一次更新(未給索引)
            assert.equal(list[1].opacity, 0.5)

            //地圖上有山影、已追蹤之兩個資料圖層與其他圖層; 已追蹤而不在地圖上者不移動
            let has = ['basemap-x', 'terrain-hillshade', 'polyline-a', 'polygon-a', 'user-1']
            let moves = []
            vm.map.getLayer = (id) => has.includes(id) ? { id } : undefined
            vm.map.getStyle = () => ({ layers: has.map((id) => ({ id })), sources: {} })
            vm.map.moveLayer = (...a) => moves.push(a)
            vm.trackedLayerIds = ['polyline-a', 'gone', 'polygon-a']
            await act(() => {
                vm.opt.panelBaseMaps.baseMaps = bms().slice(1)
            })
            assert.equal(vm.map.ops[0], 'applyBaseMaps')
            assert.deepEqual(moves, [['terrain-hillshade'], ['polyline-a'], ['polygon-a'], ['polygon-a'], ['polyline-a']])
            moves = []
            has.splice(1, 1) //沒有山影者不移動它
            await act(() => {
                vm.opt.panelBaseMaps.baseMaps = bms()
            })
            assert.deepEqual(moves.map((v) => v[0]), ['polyline-a', 'polygon-a', 'polygon-a', 'polyline-a'])
            vm.$destroy()
        }
    })

    it('整組更換底圖後, 資料圖層依更換前之疊序移回, 不依各圖層加入追蹤之先後: 遺失與否皆同', async function() {
        for (let isLost of [false, true]) {
            let vm = await open()
            let has = ['basemap-x', 'point-a', 'point-b', 'point-c', 'user-1']
            let moves = []
            vm.map.getLayer = (id) => has.includes(id) ? { id } : undefined
            vm.map.getStyle = () => ({ layers: has.map((id) => ({ id })), sources: {} })
            vm.map.moveLayer = (...a) => moves.push(a)
            vm.trackedLayerIds = ['point-c', 'point-a', 'point-b'] //圖標載完者之加入次序與疊序不同
            if (isLost) lose(vm)
            vm.opt.panelBaseMaps.baseMaps = bms().slice(1)
            await T.settle()
            if (isLost) await restore(vm)
            assert.deepEqual(moves.slice(0, 3), [['point-a'], ['point-b'], ['point-c']], `遺失 ${isLost}`) //R30: 執行中更換底圖與重新掛載之疊序一致
            vm.$destroy()
        }
    })

    it('地圖載入完成前改投影、叢集設定: 不動地圖, 由 load 事件套用', async function() {
        let vm = await T.mount(mkOpt(), { load: false })
        let key0 = vm.clusterOpts.key
        vm.map.ops = []
        vm.opt.projection = 'mercator'
        vm.opt.clusterPoints = true
        await T.settle()
        assert.deepEqual(vm.map.ops, [])
        assert.notEqual(vm.clusterOpts.key, key0)
        vm.map.fire('load')
        await T.settle()
        assert.deepEqual([vm.map.ops[0], vm.map.ops.filter((v) => v === 'draw:pointSets').length], ['projection:mercator', 1])
        vm.$destroy()
    })

    it('地圖載入完成前即遺失: 恢復後由 load 事件以現行 opt 全部套用一次', async function() {
        let vm = await T.mount(mkOpt(), { load: false })
        vm.map.ops = []
        lose(vm)
        vm.opt.pointSets.splice(0, 1)
        vm.opt.projection = 'mercator'
        await T.settle()
        vm.map.fire('webglcontextrestored')
        vm.map.fire('style.load')
        await T.settle()
        assert.deepEqual([vm.map.ops, vm.mapLoaded, vm.loading], [[], false, true])
        vm.map.fire('load')
        await T.settle()
        assert.deepEqual([vm.map.ops[0], vm.map.ops.filter((v) => v === 'draw:pointSets').length, vm.map.drawn.pointSets.map((v) => v.title), vm.mapLoaded], ['projection:mercator', 1, ['P1'], true])
        vm.map.fire('idle')
        assert.equal(vm.loading, false)
        vm.$destroy()
    })

    it('建圖後第一次之 style.load(沒有遺失)不動地圖', async function() {
        let vm = await open()
        vm.map.fire('style.load')
        await T.settle()
        assert.deepEqual([vm.map.ops, vm.mapLoaded], [[], true])
        vm.$destroy()
    })

    it('圖標於遺失期間才載完者(尚有未繪製之點集合), 恢復後重繪點', async function() {
        let vm = await open()
        let { isDrawable } = vm.map.pointEvents
        assert.equal(isDrawable(), true)
        lose(vm)
        assert.equal(isDrawable(), false)
        vm.map.isPending = true
        await restore(vm)
        assert.deepEqual([vm.map.ops, isDrawable()], [[CHECK, 'draw:pointSets'], true])
        assert.equal(vm.map.pendingOf, vm.pointSets) //以現行之點集合判斷
        vm.$destroy()
    })

    it('圖示檔(sprite)載入途中遺失: 恢復後由本元件重新起始該來源, 先於底圖清單之補做', async function() {
        const url = 'https://s.example/sprite'
        let vm = await open()
        vm.map.getSprite = () => [{ id: 'default', url }]
        let genStyle = () => {
            let style = {
                _spriteRequest: null,
                setSprite: (u) => {
                    vm.map.ops.push('sprite:' + u)
                    style._spriteRequest = new AbortController()
                },
            }
            return style
        }
        vm.map.style = genStyle()
        setBaseMapSprite(vm.map, url)
        assert.deepEqual(vm.map.ops, ['sprite:' + url])
        lose(vm)
        vm.opt.panelBaseMaps.baseMaps[0].visible = false
        vm.opt.panelBaseMaps.baseMaps[1].visible = true
        await T.settle()
        vm.map.ops = []
        let engine = new AbortController() //引擎恢復時依樣式自行起始者
        vm.map.style = genStyle()
        vm.map.style._spriteRequest = engine
        await restore(vm)
        assert.deepEqual([vm.map.ops, engine.signal.aborted], [['sprite:' + url, 'updateBaseMapsIncremental', CHECK, CHECK], true])
        vm.$destroy()
    })

    it('叢集設定改變: 移除點之圖層與來源及其追蹤紀錄後才重建, 他型不動; 遺失與否皆同', async function() {
        for (let isLost of [false, true]) {
            let vm = await open()
            vm.map.getLayer = (id) => ({ id })
            vm.map.getSource = (id) => ({ id })
            vm.map.removeLayer = (id) => vm.map.ops.push('removeLayer:' + id)
            vm.map.removeSource = (id) => vm.map.ops.push('removeSource:' + id)
            vm.trackedLayerIds = ['point-a', 'polyline-a']
            vm.trackedSourceIds = ['point-a-src', 'polyline-a-src']
            if (isLost) lose(vm)
            vm.opt.clusterPoints = true
            await T.settle()
            if (isLost) {
                assert.deepEqual([vm.map.ops, vm.trackedLayerIds.length], [[], 2])
                await restore(vm)
            }
            assert.deepEqual(vm.map.ops.filter((v) => v !== CHECK), ['removeLayer:point-a', 'removeSource:point-a-src', 'draw:pointSets'])
            assert.deepEqual([[...vm.trackedLayerIds], [...vm.trackedSourceIds]], [['polyline-a'], ['polyline-a-src']])
            vm.$destroy()
        }
    })

    it('遺失期間銷毀: 不拋錯, 其後之事件不再動地圖', async function() {
        let vm = await open()
        let map = vm.map
        lose(vm)
        vm.opt.pointSets.splice(0, 1)
        vm.$destroy()
        await T.settle()
        map.fire('webglcontextrestored')
        map.fire('style.load')
        await T.settle()
        assert.deepEqual([map.ops, vm.map], [[], null])
    })

    it('補做時某一步拋錯者記錄而其餘照做; 某一步途中銷毀者其後不做, 地圖於該步結束後移除', async function() {
        let vm = await open()
        lose(vm)
        for (let t of ['polylineSets', 'polygonSets']) vm.opt[t].splice(0, 1)
        await T.settle()
        vm.renderPolylineSets = () => {
            throw new Error('boom')
        }
        await restore(vm)
        assert.deepEqual(vm.map.ops, [CHECK, 'draw:polygonSets'])
        assert.deepEqual(errs, ['[WMaplibreglVue] polylineSets error: boom'])
        lose(vm)
        for (let t of ['polylineSets', 'polygonSets']) vm.opt[t].push({ title: 'N', latLngs: ring })
        await T.settle()
        let map = vm.map
        map.ops = []
        let removed = 0
        map.remove = () => removed++
        vm.renderPolylineSets = () => {
            vm.$destroy()
            assert.equal(removed, 0) //該步仍在使用地圖
        }
        await restore(vm)
        assert.deepEqual([map.ops, removed, vm.map], [[CHECK], 1, null])
    })

    it('移動狀態與載入階段: 遺失本身不改變兩者; 載入階段不因恢復而重新開始, 恢復所引起之移動於 idle 後落定', async function() {
        let got = []
        let vm = await open({}, { on: { loading: (b) => got.push(b) } })
        assert.deepEqual([vm.state, vm.loading, got], ['idle', false, [true, false]])
        lose(vm)
        assert.deepEqual([vm.state, vm.loading], ['idle', false])
        vm.map.fire('webglcontextrestored')
        vm.map.fire('movestart') //引擎恢復時重設尺寸
        vm.map.fire('moveend')
        assert.equal(vm.state, 'moving')
        vm.map.fire('style.load')
        vm.map.fire('idle')
        assert.deepEqual([vm.state, vm.loading, got], ['idle', false, [true, false]])
        vm.$destroy()
    })

    describe('樣式檔', function() {
        let fetch0 = null
        let held = []
        const url = (k) => `https://styles.example/${NAME}-${k}.json`
        let styleBm = (k, visible) => ({ name: 'S', type: 'style', url: url(k), visible, colorShade: 'light' })
        beforeEach(function() {
            fetch0 = globalThis.fetch
            held = []
            globalThis.fetch = (u, { signal }) => new Promise((resolve, reject) => {
                signal.addEventListener('abort', () => reject(new Error('aborted')))
                held.push({ url: u, ok: () => resolve({ ok: true, json: async () => ({ version: 8, sources: {}, layers: [] }) }), bad: () => resolve({ ok: false }), cut: () => reject(new Error('net')) })
            })
        })
        afterEach(function() {
            globalThis.fetch = fetch0
        })
        let flush = async () => {
            for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve))
        }

        it('遺失期間才要顯示者: 恢復後才下載, 取得後加入地圖', async function() {
            let vm = await open({ panelBaseMaps: { baseMaps: [...bms(), styleBm('a', false)], terrainMap: {} } })
            lose(vm)
            vm.opt.panelBaseMaps.baseMaps[0].visible = false
            vm.opt.panelBaseMaps.baseMaps[3].visible = true
            await T.settle()
            assert.deepEqual([held.length, vm.map.ops], [0, []])
            await restore(vm)
            assert.deepEqual(held.map((v) => v.url), [url('a')])
            vm.map.ops = []
            held[0].ok()
            await flush()
            assert.deepEqual(vm.map.ops, [CHECK])
            vm.$destroy()
        })

        it('下載途中遺失而於期間抵達: 期間不動地圖、沒有未處理之拒絕, 恢復後加入而不重新下載', async function() {
            let vm = await open({ panelBaseMaps: { baseMaps: [styleBm('b', true)], terrainMap: {} } })
            assert.equal(held.length, 1)
            lose(vm)
            held[0].ok()
            await flush()
            assert.deepEqual(vm.map.ops, [])
            await restore(vm)
            assert.deepEqual([vm.map.ops, held.length], [[CHECK], 1])
            vm.$destroy()
        })

        for (let way of ['bad', 'cut']) {
            it(`下載途中遺失而於期間失敗(${way === 'bad' ? '伺服器回應錯誤' : '連線中斷'}): 沒有未處理之拒絕, 恢復後立即重新下載`, async function() {
                let warn0 = console.warn
                let warns = []
                console.warn = (...a) => warns.push(a.join(' '))
                try {
                    let vm = await open({ panelBaseMaps: { baseMaps: [styleBm('c' + way, true)], terrainMap: {} } })
                    lose(vm)
                    held[0][way]()
                    await flush()
                    assert.deepEqual([vm.map.ops, held.length, warns.length], [[], 1, 1])
                    await restore(vm)
                    assert.equal(held.length, 2)
                    vm.map.ops = []
                    held[1].ok()
                    await flush()
                    assert.deepEqual(vm.map.ops, [CHECK])
                    vm.$destroy()
                }
                finally {
                    console.warn = warn0
                }
            })
        }
    })
})
