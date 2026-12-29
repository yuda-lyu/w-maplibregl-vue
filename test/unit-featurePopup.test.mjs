// unit: 主元件(src/components/WMaplibreglVue.vue)之圖徵彈窗、提示與等值線圖例(規則帳本 R27)
//
// 規格句(README〈點擊圖徵與彈窗〉〈以 HTML 顯示的欄位〉, 以下代稱):
//   J-slot  有插槽內容者, 點擊即開該插槽之彈窗; 沒有者點擊只觸發回呼
//   J-api   popupPoint、popupFeatureById: 有插槽內容者用該插槽, 沒有者用文字彈窗, 顯示該圖徵之 title、msg
//   J-size  文字彈窗與各插槽彈窗依同一份 opt.popupResize 調整大小
//   J-text  title、msg 照原文顯示: 粗體標題、換行、說明
//   J-html  等值線圖例之 title 照原文顯示; legendMsg 以 HTML 顯示
//   J-track 規則帳本 R30: 加入地圖之每一個資料圖層與來源皆在元件之追蹤紀錄內
//   J-order opt.displayOrderByType 為 false 者不重排
//
// 模板以原始碼原樣編譯並產生虛擬節點, 不需 DOM; 圖徵之正規化與繪製亦原樣執行, 地圖與彈窗之建立為替身。
// 真瀏覽器之顯示與拖曳由 test/e2e-runtime.test.mjs E2E-017、E2E-018 驗證。
import assert from 'assert/strict'
import { loadMountOpt } from './tools/mountOpt.mjs'
import { loadWithStubs, removeTmp } from './tools/loadWithStubs.mjs'
import { compileTemplate, findAll, toTree } from './tools/vnodeTree.mjs'

const FILE = 'src/components/WMaplibreglVue.vue'
const REFS = ['refPointPopupInner', 'refPolylinePopupInner', 'refPolygonPopupInner', 'refGeojsonPopupInner', 'refContourPopupInner', 'refTextPopupInner']
//會被當成標籤或跳脫字元者
const TITLE = '標題 <b>甲</b> & "乙"'
const MSG = '說明 <hr>\n&lt;丙&gt;'
const RING = [[23, 121], [23, 122], [24, 122], [23, 121]]

describe('unit-featurePopup', function() {

    describe('模板', function() {
        let M = null
        let tpl = null

        before(async function() {
            M = await loadMountOpt('unit-featurePopup')
            tpl = compileTemplate(FILE)
        })

        after(function() {
            M.cleanup()
        })

        afterEach(function() {
            assert.deepEqual(M.errors.splice(0), [])
        })

        //以真模板產生元件目前之畫面內容
        function draw(vm) {
            vm.$options.staticRenderFns = tpl.staticRenderFns
            return tpl.render.call(vm, vm.$createElement)
        }

        //依 ref 找虛擬節點
        function findRef(vnode, ref) {
            if (vnode.data && vnode.data.ref === ref) return vnode
            for (let v of vnode.children || []) {
                let r = findRef(v, ref)
                if (r) return r
            }
            return null
        }

        //某彈窗之可縮放外框, slot 為其內之虛擬節點
        function getBox(vm, ref) {
            let boxes = findRef(draw(vm), ref).children.filter((v) => v.tag)
            assert.equal(boxes.length, 1, `${ref} 只含外框一層`)
            return { ...toTree(boxes[0]), slot: (boxes[0].componentOptions.children || []).filter((v) => v.tag) }
        }

        for (let popupResize of [
            { resizable: true, resizeModes: ['right', 'bottom'], minWidth: 11, minHeight: 12, width: 210, height: 130 },
            { resizable: false, resizeModes: ['left'], minWidth: 21, minHeight: 22, width: 310, height: 230 },
        ]) {
            it(`文字彈窗與各插槽彈窗用同一份尺寸設定, 縮放之起訖通知同一處(resizable ${popupResize.resizable})`, async function() {
                let vm = await M.mount({ popupResize })
                for (let ref of REFS) {
                    let box = getBox(vm, ref)
                    assert.equal(box.tag, 'CmpPopupResizable', ref)
                    assert.deepEqual(box.attrs, popupResize, ref) //J-size
                    assert.ok(box.on['resizing-change'] === vm.onPopupResizingChange, ref) //J-size
                }
                vm.$destroy()
            })
        }

        it('文字彈窗之內容: 粗體標題、換行、說明, 皆照原文; 可縮放時撐滿外框, 內容過長可捲動', async function() {
            for (let resizable of [false, true]) {
                let vm = await M.mount({ popupResize: { resizable } })
                vm.popupText = { title: TITLE, msg: MSG }
                let { slot } = getBox(vm, 'refTextPopupInner')
                assert.equal(slot.length, 1)
                let node = toTree(slot[0])
                assert.deepEqual(node.children.map((v) => [v.tag, v.text]), [['b', TITLE], ['br', ''], [undefined, MSG]]) //J-text
                assert.deepEqual(findAll(node, (v) => v.html !== undefined), []) //J-text
                let style = slot[0].data.style.split(';').map((v) => v.trim()).filter((v) => v !== '')
                assert.deepEqual(style, ['padding:8px', ...(resizable ? ['height:100%', 'box-sizing:border-box', 'overflow:auto'] : [])]) //J-size
                vm.$destroy()
            }
        })

        it('等值線圖例: title 照原文, legendMsg 以 HTML 交付', async function() {
            let vm = await M.mount({ contourSets: [{ title: TITLE, legendMsg: '<i>副標題</i>', visible: true, points: [[23, 121, 1], [24, 121, 2], [24, 122, 3]] }] })
            let boxes = findAll(toTree(draw(vm)), (v) => v.key === 'contourSet:0')
            assert.equal(boxes.length, 1)
            assert.equal(findAll(boxes[0], (v) => v.tag === 'div' && v.html === undefined && v.children.length === 1 && !v.children[0].tag && v.text === TITLE).length, 1) //J-html
            assert.deepEqual(findAll(boxes[0], (v) => v.tag === 'div' && v.html !== undefined).map((v) => v.html), ['<i>副標題</i>']) //J-html
            vm.$destroy()
        })
    })

    describe('事件與方法 → 彈窗與提示', function() {
        const NAME = 'unit-featurePopup-wire'
        let C = null
        let box = globalThis.__featurePopup = { popups: [] }
        let document0 = globalThis.document

        before(async function() {
            C = (await loadWithStubs(FILE, {
                'maplibre-gl/dist/maplibre-gl.css': null,
                '../js/popupManager.mjs': `let box = globalThis.__featurePopup
                    export const createDirectionalPopup = (map, lngLat, el, position, gap) => { let p = { lngLat, el, position, gap, removed: false }; box.popups.push(p); return { remove() { p.removed = true } } }
                    export const recheckSinglePopupDir = (map, p) => p
                    export const hasPopupSlot = (el) => !!(el && el.innerHTML)
                    export const registerIconImage = () => Promise.resolve()`,
            }, NAME)).default
            globalThis.document = { createElement: () => ({}) }
        })

        after(function() {
            if (document0 === undefined) delete globalThis.document
            else globalThis.document = document0
            delete globalThis.__featurePopup
            removeTmp(NAME)
        })

        beforeEach(function() {
            box.popups = []
        })

        function genMap() {
            let sources = {}
            let layers = {}
            let map = {
                style: {},
                sources,
                clicks: [],
                getStyle: () => ({ layers: Object.values(layers), sources }),
                getSource: (id) => sources[id],
                getLayer: (id) => layers[id],
                addSource: (id, spec) => {
                    sources[id] = spec
                },
                addLayer: (l) => {
                    layers[l.id] = l
                },
                setFeatureState() {},
                on: (type, lid, f) => {
                    if (type === 'click') map.clicks.push(f)
                },
                getCanvas: () => ({ style: {} }),
            }
            return map
        }

        //以元件之方法與替身地圖組成之最小實例; slotted 為插槽是否有內容, defer 為點擊是否讓位給較高優先之型別
        function genVm(opt, { slotted = true, defer = false } = {}) {
            let vm = Object.assign(Object.create(C.methods), {
                opt,
                map: null,
                trackedSourceIds: [],
                trackedLayerIds: [],
                popupPosition: 'top',
                tooltipPosition: 'left',
                popupText: null,
                featurePopup: null,
                featureTooltip: null,
                defers: [],
                $refs: { refTextPopupInner: { name: 'text' } },
                $nextTick: (f) => f(),
                changeItemsDebounce() {},
                scheduleRaiseFeatureLayers() {},
                closeAllPopupsIfOnlyone() {},
                shouldDeferFeatureClick: (...a) => {
                    vm.defers.push(a)
                    return defer
                },
            })
            for (let t of ['Point', 'Polyline', 'Polygon', 'Geojson', 'Contour']) {
                vm.$refs[`ref${t}PopupInner`] = { name: `${t}Popup`, innerHTML: slotted ? 'x' : '' }
                vm.$refs[`ref${t}Tooltip`] = { name: `${t}Tooltip`, innerHTML: slotted ? 'x' : '' }
            }
            return vm
        }

        let feature = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [RING.map((v) => [v[1], v[0]])] } }] }
        let TYPES = {
            Polyline: { type: 'polyline', data: { latLngs: RING } },
            Polygon: { type: 'polygon', data: { latLngs: RING } },
            Geojson: { type: 'geojson', data: { geojson: feature } },
            Contour: { type: 'contour', data: { visible: true, points: [[23, 121, 1], [23, 122, 2], [24, 122, 3], [24, 121, 4]], thresholds: [0, 2, 4] } },
        }
        for (let [name, { type, data }] of Object.entries(TYPES)) {
            it(`${name}: 點擊開該型插槽之彈窗並觸發回呼, 沒有插槽內容者只觸發回呼, 讓位者皆不動作; 移入、移出開關提示`, async function() {
                for (let [slotted, defer] of [[true, false], [false, false], [true, true]]) {
                    let label = `插槽 ${slotted} 讓位 ${defer}`
                    box.popups = []
                    let got = []
                    let vm = genVm({ [`${type}Sets`]: [{ title: TITLE, ...data }], [`${type}SetsClick`]: (msg) => got.push(msg[`${type}Set`].title) }, { slotted, defer })
                    vm[`change${name}Sets`]()
                    vm.map = genMap()
                    vm[`render${name}Sets`]()
                    let [f] = Object.values(vm.map.sources).flatMap((v) => v.data.features)
                    let ev = { lngLat: { lng: 121.5, lat: 23.5 }, point: { x: 1, y: 2 }, features: [{ ...f, id: 0 }] }

                    vm.map.clicks[0](ev)
                    assert.deepEqual(vm.defers, [[ev.point, type]], label)
                    assert.deepEqual(got, defer ? [] : [TITLE], label) //J-slot
                    assert.deepEqual(box.popups.map((v) => [v.el.name, v.lngLat, v.position]), slotted && !defer ? [[`${name}Popup`, ev.lngLat, 'top']] : [], label) //J-slot

                    box.popups = []
                    let [reg] = Object.values(vm.map.__wmlgvHoverManager.regs)
                    reg.onEnter(ev)
                    assert.deepEqual(box.popups.map((v) => [v.el.innerHTML, v.lngLat, v.position, v.removed]), slotted ? [['x', ev.lngLat, 'left', false]] : [], label)
                    reg.onLeave()
                    assert.ok(box.popups.every((v) => v.removed), label)
                }
            })
        }

        it('popupPoint、popupFeatureById: 有插槽內容者用該插槽, 沒有者用文字彈窗; 標題與說明取自所顯示者, 非字串視為未給', function() {
            let sets = { latLngs: RING, visible: true }
            for (let slotted of [true, false]) {
                for (let [given, want] of [
                    [{ title: TITLE, msg: MSG }, { title: TITLE, msg: MSG }],
                    [{ title: 5, msg: {} }, { title: '', msg: '' }],
                    [{ msg: MSG }, { title: '', msg: MSG }],
                ]) {
                    let label = `插槽 ${slotted} ${JSON.stringify(given)}`
                    let vm = genVm({}, { slotted })
                    vm.map = genMap()
                    vm.pointSets = []
                    vm.polylineSets = [{ ...sets, ...given }]
                    vm.polygonSets = [{ ...sets, ...given }]
                    for (let [name, open] of [
                        ['Point', () => vm.popupPoint({ point: { latLng: [23, 121], ...given } })],
                        ['Polyline', () => vm.popupFeatureById('polylineSet-0')],
                        ['Polygon', () => vm.popupFeatureById('polygonSet-0')],
                    ]) {
                        box.popups = []
                        vm.popupText = null
                        let [lat, lng] = open()
                        assert.deepEqual(box.popups.map((v) => [v.el.name, v.lngLat, v.position]), [[slotted ? `${name}Popup` : 'text', [lng, lat], 'top']], `${label} ${name}`) //J-api
                        assert.deepEqual(vm.popupText, want, `${label} ${name}`) //J-api
                    }
                }
            }
        })

        it('影像: 加入地圖之圖層與來源列入追蹤, 清空後移出; 依 displayOrderByType 決定是否排回清單之次序', function() {
            for (let displayOrderByType of [true, false]) {
                let moved = []
                let image = { url: 'a.png', lngMin: 121, lngMax: 122, latMin: 23, latMax: 24 }
                let vm = genVm({ imageSets: [{ key: 'a', visible: true, image }, { key: 'b', visible: true, image }] })
                vm.displayOrderByType = displayOrderByType
                vm.changeImageSets()
                vm.map = Object.assign(genMap(), {
                    moveLayer: (id) => moved.push(id),
                    removeLayer() {},
                    removeSource() {},
                })
                vm.renderImageSets()
                let lids = vm.map.getStyle().layers.map((l) => l.id)
                assert.equal(lids.length, 2)
                assert.deepEqual([vm.trackedLayerIds, vm.trackedSourceIds], [lids, Object.keys(vm.map.sources)]) //J-track
                assert.deepEqual(moved, displayOrderByType ? lids : []) //J-order
                vm.imageSets = []
                vm.renderImageSets()
                assert.deepEqual([vm.trackedLayerIds, vm.trackedSourceIds], [[], []]) //J-track
            }
        })

        it('影像: 首次處理而尚未給資料者(未給、空陣列)不重算、不重畫, 給了才畫', function() {
            for (let given of [undefined, null, []]) {
                let calls = []
                let vm = Object.assign(genVm({ imageSets: given }), { map: genMap(), mapLoaded: true, drawSets: (k) => calls.push(k) })
                vm.changeImageSets()
                assert.deepEqual([calls, vm.imageSets], [[], undefined], String(given))
                vm.opt = { imageSets: [{ key: 'a' }] }
                vm.changeImageSets()
                assert.deepEqual([calls, vm.imageSets.length], [['imageSets'], 1], String(given))
            }
        })
    })
})
