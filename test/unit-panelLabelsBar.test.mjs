// 單元測試: 地圖資訊區橫排(opt.panelLabels.type 為 'bar')與 3D 指北針提示文字之呈現; 以真模板求得畫面內容
//
// 規格:
//   LB-type  type 為 'table'(預設)者維持直排之表格, 'bar' 者改為一列, 兩者不同時出現; 可執行期切換
//   LB-item  依 useItems 之順序列出, 標注與值各一, 標注為空字串者只列值; 標題有內容才列
//   LB-value 值與直排者相同: 經緯度為滑鼠所在位置, 縮放為目前層級, 皆隨之更新
//   LB-digit 給 zoomDigits 者縮放固定顯示該位數(兩種呈現皆然), 橫排之保留寬為整數二位加所給之小數位數; 未給者至多 5 位且略去尾端之 0, 保留寬用樣式之預設
//   LB-zoom  縮放按鈕之提示文字為所給者
//   LB-color 四色與面板尺寸寫入該區, 不使用 panelBackgroundColor
//   LB-panel 位置、顯隱、面板順序與直排者同一套設定
//   LB-fit   橫排者所在之列(上或下)左右兩角同處一彈性容器, 該角可縮窄; 直排、隱藏或位置無效者不套用, 四角之版面與改前相同
//   LB-opt   元件不改寫 opt.panelLabels
//   LB-tip   指北針提示文字依視角是否傾斜取用
//   LB-live  呈現方式與提示文字於執行期改變者, 畫面隨即更新, 不須另有其他設定改變
import assert from 'assert/strict'
import { loadMountOpt } from './tools/mountOpt.mjs'
import { guardNet } from './tools/nodeNetGuard.mjs'
import { compileTemplate, findAll, toTree } from './tools/vnodeTree.mjs'

describe('unit-panelLabelsBar', function() {

    let guard = null
    let t = null
    before(async function() {
        guard = guardNet()
        t = await loadMountOpt('unit-panelLabelsBar')
    })
    afterEach(function() {
        guard.assertNone()
        assert.deepEqual(t.errors, [])
    })
    after(function() {
        t.cleanup()
        guard.undo()
    })

    let view = (vm) => {
        let { render, staticRenderFns } = compileTemplate('src/components/WMaplibreglVue.vue')
        vm.$options.staticRenderFns = staticRenderFns
        return toTree(render.call(vm._renderProxy, vm.$createElement))
    }
    let textOf = (v) => v.children.length === 0 ? v.text.trim() : v.children.map(textOf).join('|')
    let bars = (vm) => findAll(view(vm), 'clsLabelsBar')
    let items = (vm) => findAll(bars(vm)[0], 'clsLabelsBarItem').map(textOf)
    let rows = (vm) => findAll(view(vm), (v) => v.tag === 'tr' && v.children.length === 3).map((v) => [textOf(v.children[0]), textOf(v.children[2])])
    let baseMaps = [{ name: '甲', url: 'https://a.example/{z}/{x}/{y}.png', colorShade: 'light', visible: true }]
    let titles = (vm) => findAll(view(vm), (v) => v.attrs && typeof v.attrs.title === 'string').map((v) => v.attrs.title)
    let mount = (o) => t.mount({ panelBaseMaps: { baseMaps }, ...o })
    let N = { lng: '經度', lat: '緯度', zoom: '縮放' }

    it('LB1 預設為直排; bar 為一列, 內容與直排相同; 兩者可於執行期切換且不同時出現', async function() {
        let vm = await mount({ center: [25.0067135, 121.6358888], panelLabels: { ...N } }) //滑鼠尚未移入者為地圖中心
        let want = [['經度', '121.6358888'], ['緯度', '25.0067135'], ['縮放', String(vm.currentZoom)]]
        assert.deepEqual([bars(vm).length, rows(vm)], [0, want]) //LB-type
        t.Vue.set(vm.opt, 'panelLabels', { ...N, type: 'bar' })
        await t.settle()
        assert.deepEqual([bars(vm).length, rows(vm), items(vm)], [1, [], want.map((v) => v.join('|'))]) //LB-type, LB-item, LB-value
        t.Vue.set(vm.opt, 'panelLabels', { ...N, type: 'table' })
        await t.settle()
        assert.deepEqual([bars(vm).length, rows(vm)], [0, want]) //LB-type
    })

    it('LB2 依 useItems 之順序; 標注為空字串者只列值; 有標題者列於最前; 滑鼠位置與層級改變即更新', async function() {
        let vm = await mount({ panelLabels: { ...N, type: 'bar', useItems: ['zoom', 'lng'], lng: '', title: '位置' } })
        vm.showLoc = { lng: 120, lat: 23 }
        vm.currentZoom = 7.123456789
        assert.deepEqual(items(vm), ['位置', '縮放|7.12346', '120']) //LB-item, LB-value
        vm.showLoc = { lng: 121.5, lat: 23 }
        vm.currentZoom = -1
        assert.deepEqual(items(vm), ['位置', '縮放|0', '121.5']) //LB-value
        vm.currentZoom = 0.25
        assert.deepEqual(items(vm), ['位置', '縮放|0.25', '121.5']) //LB-value
    })

    it('LB8 zoomDigits: 固定位數, 不略去尾端之 0; 橫排之保留寬隨位數改變; 執行期移除者回到未給之顯示', async function() {
        let zooms = [0, 7, 7.5, 12.34567, 12.999, 22, -1e-9]
        let width = (vm) => bars(vm)[0].style['--wml-zoomw']
        for (let [zoomDigits, want, w] of [
            [0, ['0', '7', '8', '12', '13', '22', '0'], '2ch'],
            [1, ['0.0', '7.0', '7.5', '12.3', '13.0', '22.0', '0.0'], '4ch'],
            [2, ['0.00', '7.00', '7.50', '12.35', '13.00', '22.00', '0.00'], '5ch'],
            [5, ['0.00000', '7.00000', '7.50000', '12.34567', '12.99900', '22.00000', '0.00000'], '8ch'],
            [undefined, ['0', '7', '7.5', '12.34567', '12.999', '22', '0'], null],
        ]) {
            let labels = { ...N, useItems: ['zoom'], ...(zoomDigits === undefined ? {} : { zoomDigits }) }
            let vm = await mount({ panelLabels: { ...labels, type: 'bar' } })
            assert.deepEqual(zooms.map((z) => {
                vm.currentZoom = z
                return items(vm)[0]
            }), want.map((v) => `縮放|${v}`), String(zoomDigits)) //LB-digit
            assert.equal(width(vm), w) //LB-digit
            t.Vue.set(vm.opt, 'panelLabels', { ...labels, type: 'table' })
            await t.settle()
            assert.deepEqual(zooms.map((z) => {
                vm.currentZoom = z
                return rows(vm)[0][1]
            }), want, String(zoomDigits)) //LB-digit
        }
        let vm = await mount({ panelLabels: { ...N, type: 'bar', zoomDigits: 2, useItems: ['zoom'] } })
        vm.currentZoom = 7
        assert.deepEqual([items(vm)[0], width(vm)], ['縮放|7.00', '5ch'])
        t.Vue.set(vm.opt, 'panelLabels', { ...N, type: 'bar', useItems: ['zoom'] })
        await t.settle()
        vm.currentZoom = 7
        assert.deepEqual([items(vm)[0], width(vm)], ['縮放|7', null]) //LB-digit
    })

    it('LB9 縮放按鈕之提示文字: 未給者為預設, 給予者為所給者, 執行期改變即更新', async function() {
        let vm = await mount({ panelZoom: {} })
        let tips = () => findAll(view(vm), 'clsZoomBtn').map((v) => [textOf(v), v.attrs.title])
        assert.deepEqual(tips(), [['+', '放大'], ['−', '縮小']]) //LB-zoom
        t.Vue.set(vm.opt, 'panelZoom', { text: { zoomIn: 'Zoom in', zoomOut: 'Zoom out' } })
        await t.settle()
        assert.deepEqual(tips(), [['+', 'Zoom in'], ['−', 'Zoom out']]) //LB-zoom
        t.Vue.set(vm.opt, 'panelZoom', { text: { zoomOut: 'Zoom out' } })
        await t.settle()
        assert.deepEqual(tips(), [['+', '放大'], ['−', 'Zoom out']]) //LB-zoom
    })

    it('LB3 四色與面板尺寸寫入該區, 不使用 panelBackgroundColor', async function() {
        let vm = await mount({ panelBackgroundColor: 'red', panelLabels: { type: 'bar', backgroundColor: '#1', lineColor: '#2', textColor: '#3', textColorSecondary: '#4', maxWidth: 200 } })
        let { style, children } = bars(vm)[0]
        assert.deepEqual([style.background, style['--wml-line'], style.color, style['--wml-text2']], ['#1', '#2', '#3', '#4']) //LB-color
        assert.equal(children[0].style.maxWidth, '200px') //LB-color
    })

    it('LB4 位置、顯隱、面板順序與直排者同一套設定', async function() {
        for (let type of ['table', 'bar']) {
            let vm = await mount({ panelLabels: { ...N, type, position: 'bottomleft' }, panelsOrder: ['panelZoom', 'panelLabels'] })
            let of = () => findAll(view(vm), 'clsCorner').map((c) => c.children.filter((p) => findAll(p, (v) => v.text === '經度').length > 0)).flatMap((v, i) => v.map((p) => [i, p.style.order]))
            let got = of()
            assert.equal(got.length, 1, type)
            if (type === 'bar') assert.deepEqual(got, LB4) //LB-panel
            else LB4 = got
            t.Vue.set(vm.opt, 'panelLabels', { ...N, type, show: false })
            await t.settle()
            assert.deepEqual(of(), [], type) //LB-panel
        }
    })
    let LB4 = null

    it('LB6 橫排者所在之列套用彈性容器, 只限該列與該角; 直排、隱藏或位置無效者四角之版面不變; opt 不被改寫', async function() {
        let of = (vm) => {
            let boxes = findAll(view(vm), (v) => v.children.some((c) => c.cls.includes('clsCorner')))
            assert.equal(boxes.length, 1)
            return [boxes[0].cls, boxes[0].children.filter((c) => c.cls.includes('clsCorner-bar')).map((c) => c.cls.filter((k) => k !== 'clsCorner' && k !== 'clsCorner-bar'))]
        }
        for (let position of ['topleft', 'topright', 'bottomleft', 'bottomright']) {
            let given = { type: 'bar', position, maxWidth: 300 }
            let vm = await mount({ panelLabels: { ...given } })
            assert.deepEqual(of(vm), [['clsFit', position.startsWith('top') ? 'clsFit-top' : 'clsFit-bottom'], [[`clsCorner-${position}`]]], position) //LB-fit
            assert.deepEqual({ ...vm.opt.panelLabels }, given, position) //LB-opt
            vm.loading = true
            assert.equal(findAll(view(vm), 'clsCorner').length, 0, position) //載入中不出現四角之面板
            vm.loading = false
            t.Vue.set(vm.opt, 'panelLabels', { ...given, show: false })
            await t.settle()
            assert.deepEqual(of(vm), [[], []], position) //LB-fit
            t.Vue.set(vm.opt, 'panelLabels', { ...given, type: 'table' })
            await t.settle()
            assert.deepEqual(of(vm), [[], []], position) //LB-fit
        }
        for (let position of ['center', '', 5, null, {}]) {
            let vm = await mount({ panelLabels: { type: 'bar', position } })
            let [cls, bar] = of(vm)
            assert.equal(cls.length > 0, bar.length > 0, String(position)) //LB-fit
        }
    })

    it('LB5 指北針之提示文字: 視角未傾斜為 faceNorth, 有傾斜為 reset2d', async function() {
        for (let [text, a, b] of [[undefined, 'Click to face north', 'Click to reset 2D north-up view'], [{ faceNorth: '轉回正北', reset2d: '轉回正北並取消傾斜' }, '轉回正北', '轉回正北並取消傾斜']]) {
            let vm = await mount({ panelCompass3d: { text } })
            vm.currentPitch = 0
            assert.deepEqual([titles(vm).includes(a), titles(vm).includes(b)], [true, false]) //LB-tip
            for (let pitch of [0.5, 30]) {
                vm.currentPitch = pitch
                assert.deepEqual([titles(vm).includes(a), titles(vm).includes(b)], [false, true], String(pitch)) //LB-tip
            }
        }
    })

    it('LB7 執行期只改呈現方式或提示文字者, 畫面隨即更新', async function() {
        let vm = await mount({ panelLabels: { ...N }, panelCompass3d: {} })
        let seen = []
        let stop = vm.$watch(() => [bars(vm).length, titles(vm).filter((v) => v === 'Click to face north' || v === '轉回正北')], (v) => seen.push(v)) //與畫面相同之相依: 樣板讀取者改變才重算
        t.Vue.set(vm.opt, 'panelLabels', { ...N, type: 'bar' })
        await t.settle()
        assert.deepEqual(seen.at(-1), [1, ['Click to face north']]) //LB-live
        t.Vue.set(vm.opt, 'panelCompass3d', { text: { faceNorth: '轉回正北' } })
        await t.settle()
        assert.deepEqual(seen.at(-1), [1, ['轉回正北']]) //LB-live
        stop()
    })
})
