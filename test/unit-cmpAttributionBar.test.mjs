// unit: 底部資訊列元件(src/components/CmpAttributionBar.vue)與圖台元件之接線(src/components/WMaplibreglVue.vue; 規則帳本 R24)
//
// 規格句(src/components/WMaplibreglVue.vue 之 @vue-prop, 以下代稱):
//   J-bar   type: 「'bar'(由左而右為比例尺、底圖服務之標誌、來源文字與圖資來源鈕, 點該鈕開啟逐層列出來源之面板)」「沒有任何來源標示時不出現圖資來源鈕」「預設'strip'」
//   J-fit   inlineKinds: 「放得下即列於列內, 放不下時浮於列上, 經showMs或使用者操作地圖後收起」「未列入者只列於圖資來源面板」
//   J-ms    showMs: 「自文字真正顯示於畫面起算(圖台隱藏或捲出畫面者不計)」
//   J-keep  baseMaps[i].attributionCollapsible: 「放不下時一直浮於列上並可折行」
//   J-clean 來源文字一律經清除後才顯示(R24)
//   J-rate  R24: 重新列出來源至多每次畫面重繪一次, 內容未變者不改動響應式資料; 只於與標示有關之地圖事件為之
//   J-off   R24: 銷毀後不留監聽、觀察與計時
//   J-size  maxWidth、maxHeight: 「圖台較窄(較矮)時隨之縮小」
//   J-height @vue-event attrib-height: 「type為'bar'時為底部資訊列」之高度
//   J-note  @vue-event attrib-note-height: 「不可收合之來源於列內放不下而一直浮於列上時, 該文字於底部資訊列上方所占之高度(含與資訊列之間距10)」「沒有者為0(初始即沒有者不送)」「會自行收起之來源文字與圖資來源面板不計」
//   J-scale panelScale.position: 「type為'bar'時比例尺固定於底部資訊列之左側」
//
// 真瀏覽器之顯示、版面與計時由 test/e2e-attributionbar.test.mjs 驗證。
import assert from 'assert/strict'
import { mock } from 'node:test'
import { link } from './tools/attributionCases.mjs'
import { createSourceMap, raster } from './tools/fakeSourceMap.mjs'
import { applyBaseMaps } from '../src/js/basemapManager.mjs'
import { loadBar } from './tools/mountBar.mjs'
import { loadMountOpt } from './tools/mountOpt.mjs'
import { guardNet } from './tools/nodeNetGuard.mjs'
import { compileTemplate, findAll, toTree } from './tools/vnodeTree.mjs'

const NOTHING = { bar: '', note: '', btn: 0, rows: null }
//圖台寬 360 而無比例尺與標誌者, 列內可放 312px: 每字 6px 並進位 1px, 故 51 字放得下、52 字放不下
const FIT = 'F'.repeat(51)
const LONG = 'L'.repeat(52)

//本檔各案皆不得連外(守門本身之有效性見 unit-attributionBar AC0)
let useGuard = () => {
    let guard = null
    before(function() {
        guard = guardNet()
    })
    afterEach(function() {
        guard.assertNone()
    })
    after(function() {
        guard.undo()
    })
}

describe('unit-cmpAttributionBar', function() {

    useGuard()
    let t = null
    before(async function() {
        t = await loadBar('unit-cmpAttributionBar')
    })
    after(function() {
        t.cleanup()
    })
    beforeEach(function() {
        mock.timers.enable({ apis: ['setTimeout'] })
        t.errors.length = 0
    })
    afterEach(function() {
        mock.timers.reset()
        assert.deepEqual(t.errors, [])
    })

    //掛載: 底圖條目套用於假地圖後列出
    let mount = async (baseMaps, ext) => {
        let map = createSourceMap()
        applyBaseMaps(map, baseMaps)
        return await t.mount({ map, baseMaps, width: 360, ...ext })
    }
    let overlay = (name, attribution, ext) => raster(name, attribution, { colorShade: '', ...ext })
    let tick = async (h, ms) => {
        mock.timers.tick(ms)
        await h.settle()
    }

    describe('CB1 列內之內容', function() {

        it('CB1a 由左而右為比例尺、標誌(其間有分隔線)、來源文字、圖資來源鈕', async function() {
            let logo = { src: 'data:x', width: 65, height: 20, href: 'https://a.example/', title: 'A' }
            let h = await mount([raster('b', 'B', { logo }), overlay('o', 'O', { logo: { ...logo, src: 'data:y', href: '', title: 'Y' } })], { width: 900, scale: { width: 70, text: '50 km' } })
            let [left, right] = h.find('clsBar')[0].children
            assert.deepEqual(left.children.map((v) => v.cls), [['clsBarScale'], ['clsBarSep'], ['clsBarLogo'], ['clsBarSep'], ['clsBarLogo']]) //J-bar
            assert.deepEqual([left.children[0].children[0].style, left.children[0].text], [{ width: '70px' }, '50 km'])
            //上層者在前: 無連結者為圖, 有連結者為連結包圖
            let [y, a] = h.find('clsBarLogo')
            assert.deepEqual([y.tag, y.attrs, y.style], ['img', { src: 'data:y', alt: 'Y', title: 'Y' }, { width: '65px', height: '20px' }])
            assert.deepEqual([a.tag, a.attrs], ['a', { href: 'https://a.example/', title: 'A', target: '_blank', rel: 'noopener' }])
            assert.deepEqual([a.children[0].tag, a.children[0].attrs, a.children[0].style], ['img', { src: 'data:x', alt: 'A' }, { width: '65px', height: '20px' }])
            assert.deepEqual(right.children.map((v) => v.cls), [['clsBarText'], ['clsBarBtn']]) //J-bar
            assert.deepEqual(h.read(), { bar: 'B | O', note: '', btn: 1, rows: null }) //J-fit
        })

        it('CB1b 沒有比例尺者首個標誌前無分隔線; 比例尺可執行期出現', async function() {
            let h = await mount([raster('b', 'B', { logo: { src: 'data:x', width: 9, height: 9 } })])
            assert.deepEqual([h.find('clsBarScale').length, h.find('clsBarSep').length, h.find('clsBarLogo').length], [0, 0, 1])
            await h.set('scale', { width: 10, text: '1 m' })
            assert.deepEqual([h.find('clsBarScale').length, h.find('clsBarSep').length], [1, 1])
            let two = await mount(['x', 'y'].map((v) => raster(v, v, { logo: { src: `data:${v}`, width: 9, height: 9 } })))
            assert.deepEqual([two.find('clsBarLogo').length, two.find('clsBarSep').length], [2, 1], '標誌之間有分隔線')
        })

        it('CB1c 沒有任何來源標示: 只有比例尺, 不出現圖資來源鈕', async function() {
            let h = await mount([], { scale: { width: 70, text: '50 km' } })
            assert.deepEqual([h.read(), h.find('clsBarScale').length], [NOTHING, 1]) //J-bar
            assert.deepEqual((await mount([raster('b', '<img src="x">')])).read(), NOTHING, '清除後沒有文字者不算') //J-clean
        })

        it('CB1d 顏色與高度以樣式變數給定', async function() {
            let h = await mount([], { panel: { height: 30, backgroundColor: '#111', lineColor: '#222', textColor: '#333', textColorSecondary: '#444', iconColorActive: '#555' } })
            assert.deepEqual(h.vm.tree.style, { '--wmb-h': '30px', '--wmb-bg': '#111', '--wmb-line': '#222', '--wmb-text': '#333', '--wmb-text2': '#444', '--wmb-active': '#555' })
        })

        it('CB1e 列內、浮動文字、面板三處皆經清除; 相同之來源於列內只列一次', async function() {
            let html = '<a href="https://a.example/" onclick="x">A</a><script>x</script>'
            let want = link('https://a.example/', 'A')
            let bms = [raster('b', html), overlay('o', html), overlay('p', `${html}<i class="c">P</i>`)]
            let h = await mount(bms, { width: 900 })
            assert.equal(h.read().bar, `${want} | ${want}<i>P</i>`) //J-clean
            await h.resize(60)
            assert.equal(h.read().note, `${want} | ${want}<i>P</i>`) //J-clean
            await h.click(h.find('clsBarBtn')[0])
            assert.deepEqual(h.read().rows, [['底圖：b', want], ['套圖：p', `${want}<i>P</i>`], ['套圖：o', want]]) //J-clean
        })
    })

    describe('CB2 放不下之來源文字', function() {

        it('CB2a 剛好放得下即列於列內; 多一字即浮於列上; 含換行者不列於列內', async function() {
            assert.deepEqual((await mount([raster('b', FIT)])).read(), { bar: FIT, note: '', btn: 1, rows: null }) //J-fit
            assert.deepEqual((await mount([raster('b', LONG)])).read(), { bar: '', note: LONG, btn: 1, rows: null }) //J-fit
            assert.deepEqual((await mount([raster('b', 'A<br>B')])).read(), { bar: '', note: 'A<br>B', btn: 1, rows: null })
            let h = await mount([raster('b', FIT)], { width: 355 }) //列內可放 307px, 恰為 FIT 之寬
            assert.equal(h.read().bar, FIT) //J-fit
            await h.resize(354)
            assert.deepEqual([h.read().note, h.find('clsBarText').length], [FIT, 0], '列內不留空元素') //J-fit
            //標誌與比例尺皆占寬
            assert.equal((await mount([raster('b', FIT)], { scale: { width: 1, text: '' } })).read().bar, '')
            assert.equal((await mount([raster('b', FIT, { logo: { src: 'data:x', width: 1, height: 1 } })])).read().bar, '')
        })

        it('CB2b 自真正顯示於畫面起算 showMs 後收起, 圖資來源鈕留著', async function() {
            let h = await mount([raster('b', LONG)], { panel: { showMs: 1000 } })
            await tick(h, 5000)
            assert.equal(h.read().note, LONG, '尚未出現於畫面者不計') //J-ms
            await h.see(0.5)
            await tick(h, 999)
            assert.equal(h.read().note, LONG)
            await tick(h, 1)
            assert.deepEqual(h.read(), { ...NOTHING, btn: 1 }) //J-fit
        })

        it('CB2c 捲出畫面者停止計時, 再次出現重新起算; 半數以上可見才算', async function() {
            let h = await mount([raster('b', LONG)], { panel: { showMs: 1000 } })
            assert.deepEqual(h.vm.noteObserver.opt, { threshold: 0.5 })
            assert.deepEqual([...h.vm.noteObserver.els], [h.vm.$refs.note])
            await h.see(1)
            await tick(h, 900)
            await h.see(0.49)
            await tick(h, 5000)
            assert.equal(h.read().note, LONG) //J-ms
            await h.see(1)
            await tick(h, 999)
            assert.equal(h.read().note, LONG) //J-ms
            await tick(h, 1)
            assert.equal(h.read().note, '')
        })

        it('CB2j 切到其他頁籤者停止計時, 切回後重新起算', async function() {
            let h = await mount([raster('b', LONG)], { panel: { showMs: 1000 } })
            await h.see(1)
            await tick(h, 900)
            await h.setHidden(true)
            await h.see(1) //其間之可見通知亦不起算
            await tick(h, 60000)
            assert.equal(h.read().note, LONG) //J-ms
            await h.setHidden(false)
            await tick(h, 999)
            assert.equal(h.read().note, LONG) //J-ms
            await tick(h, 1)
            assert.equal(h.read().note, '')
        })

        it('CB2k 浮動文字限高於圖台之內, 超過者於框內捲動; 與面板並存時各占一半', async function() {
            let h = await mount([raster('b', LONG, { attributionCollapsible: false })], { width: 320, height: 180 })
            let max = () => h.find('clsBarNote')[0].style.maxHeight
            assert.equal(max(), '132px') //180-28-10*2; R24 第 10 點
            await h.click(h.find('clsBarBtn')[0])
            assert.equal(max(), '62px')
            await h.resize(320, 40)
            assert.equal(max(), '0px')
        })

        it('CB2d 圖台隱藏(尺寸為 0)者不顯示亦不計時, 顯示後才起算', async function() {
            let h = await mount([raster('b', LONG)], { width: 0, height: 0 })
            assert.deepEqual(h.read(), { ...NOTHING, btn: 1 })
            await tick(h, 60000)
            h.map.fire('movestart', { originalEvent: {} }) //尚未顯示過, 不算看過
            await h.resize(360, 600)
            assert.equal(h.read().note, LONG) //J-ms
            await h.see(1)
            await tick(h, 4999)
            assert.equal(h.read().note, LONG) //J-ms
            await tick(h, 1)
            assert.equal(h.read().note, '')
        })

        it('CB2e 收起後, 不可收合者留著: 放得下者改列於列內, 放不下者續浮於列上', async function() {
            let bms = [raster('b', FIT, { attributionCollapsible: false }), overlay('o', 'O')]
            let h = await mount(bms, { panel: { inlineKinds: ['overlay'] } })
            assert.equal(h.read().note, `${FIT} | O`, '不可收合者不論種類皆列') //J-keep
            await h.see(1)
            await tick(h, 5000)
            assert.deepEqual(h.read(), { bar: FIT, note: '', btn: 1, rows: null }) //J-keep
            await h.resize(355) //列內可放 307px, 恰為 FIT 之寬
            assert.equal(h.read().bar, FIT) //J-keep
            await h.resize(354)
            assert.deepEqual(h.read(), { bar: '', note: FIT, btn: 1, rows: null }) //J-keep
            await h.see(1)
            await tick(h, 60000)
            h.map.fire('click', { originalEvent: {} })
            await h.settle()
            assert.equal(h.read().note, FIT) //J-keep
        })

        it('CB2f 使用者操作地圖即收起: 拖曳與鍵盤(movestart 帶 originalEvent)、滾輪(不帶者以滾輪縮放中判斷)、點擊、縮放按鈕(點擊之同一輪內開始之移動); 程式移動者不收', async function() {
            let acts = {
                拖曳: (h) => h.map.fire('movestart', { originalEvent: {} }),
                點擊: (h) => h.map.fire('click', { originalEvent: {} }),
                滾輪: (h) => {
                    h.map.wheeling = true
                    h.map.fire('movestart')
                },
                縮放按鈕: (h) => {
                    h.root.click()
                    h.map.fire('movestart')
                },
            }
            for (let [k, act] of Object.entries(acts)) {
                let h = await mount([raster('b', LONG)])
                h.map.fire('movestart')
                await h.settle()
                assert.equal(h.read().note, LONG, '程式移動')
                act(h)
                await h.settle()
                assert.deepEqual(h.read(), { ...NOTHING, btn: 1 }, k) //J-fit
            }
            //點擊之後才由程式移動者, 不屬該次點擊
            let h = await mount([raster('b', LONG)])
            h.root.click()
            h.root.click()
            mock.timers.tick(0)
            h.map.fire('movestart')
            await h.settle()
            assert.equal(h.read().note, LONG)
        })

        it('CB2g 來源文字改變者重新顯示與計時; 放得下後又變窄者亦同', async function() {
            let h = await mount([raster('b', LONG)], { panel: { showMs: 1000 } })
            await h.see(1)
            await tick(h, 1000)
            assert.equal(h.read().note, '')
            Object.values(h.map.sources)[0].attribution = 'x' //來源之值以設定為準, 改設定
            await h.set('baseMaps', [raster('b', `${LONG}2`)])
            await h.frame()
            assert.equal(h.read().note, `${LONG}2`) //J-fit
            //計時中文字又改變者重新起算(元素沿用, 可見狀態不變)
            await h.see(1)
            await tick(h, 900)
            await h.set('baseMaps', [raster('b', `${LONG}3`)])
            await h.frame()
            await tick(h, 999)
            assert.equal(h.read().note, `${LONG}3`)
            await tick(h, 1)
            assert.equal(h.read().note, '')
            await h.resize(900)
            assert.equal(h.read().bar, `${LONG}3`)
            await tick(h, 60000) //放得下之期間不計時
            await h.resize(360)
            assert.equal(h.read().note, `${LONG}3`) //J-fit
            //顯示中而已起算者變寬: 放得下之期間不計時, 再變窄時仍重新顯示
            await h.see(1)
            await h.resize(900)
            await tick(h, 60000)
            await h.resize(360)
            assert.equal(h.read().note, `${LONG}3`) //J-fit、J-ms
        })

        it('CB2h 執行期改 showMs 者重新起算; 改 inlineKinds 者重新列出', async function() {
            let h = await mount([raster('b', LONG), overlay('o', 'O')], { panel: { inlineKinds: ['baseMap'], showMs: 1000 } })
            assert.equal(h.read().note, LONG)
            await h.see(1)
            await h.set('panel', { inlineKinds: ['baseMap'], showMs: 3000 })
            await tick(h, 2999)
            assert.equal(h.read().note, LONG)
            await tick(h, 1)
            assert.equal(h.read().note, '')
            await h.set('panel', { inlineKinds: ['overlay'], showMs: 3000 })
            await h.frame()
            assert.deepEqual(h.read(), { bar: 'O', note: '', btn: 1, rows: null }) //J-fit
            await h.set('panel', { inlineKinds: [] })
            await h.frame()
            assert.deepEqual(h.read(), { ...NOTHING, btn: 1 }) //J-fit
        })

        it('CB2i 已換掉之浮動文字元素, 晚到之可見通知不採用, 亦不再觀察', async function() {
            let h = await mount([raster('b', LONG)], { panel: { showMs: 1000 } })
            let old = h.vm.$refs.note
            await h.resize(900)
            assert.equal(h.vm.noteObserver.els.size, 0)
            await h.resize(360)
            assert.notEqual(h.vm.$refs.note, old)
            assert.deepEqual([...h.vm.noteObserver.els], [h.vm.$refs.note])
            await h.see(1, old)
            await tick(h, 5000)
            assert.equal(h.read().note, LONG) //J-ms
            h.vm.noteObserver.cb([{ target: h.vm.$refs.note, intersectionRatio: 0 }, { target: h.vm.$refs.note, intersectionRatio: 1 }, { target: old, intersectionRatio: 0 }]) //同一批以最後一筆為準
            await tick(h, 1000)
            assert.equal(h.read().note, '')
        })
    })

    describe('CB3 圖資來源面板', function() {

        it('CB3a 點鈕開啟、再點或按關閉即收起; 逐層列出全部來源(含未直接列於列內者); 鈕之狀態隨之', async function() {
            let h = await mount([raster('b', 'B'), overlay('', 'O')], { width: 900, panel: { inlineKinds: ['baseMap'], text: { title: '來源', close: '關', baseMap: 'BM' } } })
            h.map.addSource('mine', { attribution: 'M' })
            h.map.addLayer({ id: 'm', type: 'line', source: 'mine' })
            h.map.fire('styledata')
            await h.frame()
            let btn = () => h.find('clsBarBtn')[0]
            assert.deepEqual([btn().cls, btn().attrs], [['clsBarBtn'], { 'type': 'button', 'title': '來源', 'aria-label': '來源', 'aria-expanded': 'false' }])
            await h.click(btn())
            assert.deepEqual(h.read(), { bar: 'B', note: '', btn: 1, rows: [['BM：b', 'B'], ['套圖', 'O'], ['其他', 'M']] }) //J-bar、J-fit
            assert.deepEqual([btn().cls, btn().attrs['aria-expanded']], [['clsBarBtn', 'active'], 'true'])
            let head = h.find('clsBarListHead')[0]
            assert.deepEqual([head.text, head.children[1].attrs], ['來源', { 'type': 'button', 'title': '關', 'aria-label': '關' }])
            await h.click(head.children[1])
            assert.equal(h.read().rows, null)
            await h.click(btn())
            await h.click(btn())
            assert.equal(h.read().rows, null)
        })

        it('CB3b 開啟時可收合之浮動文字即收起, 期間來源改變者亦不疊出, 關閉後才顯示; 不可收合者並存', async function() {
            let h = await mount([raster('b', LONG)])
            await h.click(h.find('clsBarBtn')[0])
            assert.deepEqual(h.read(), { ...NOTHING, btn: 1, rows: [['底圖：b', LONG]] })
            await h.set('baseMaps', [raster('b', `${LONG}2`)])
            await h.frame()
            assert.deepEqual(h.read(), { ...NOTHING, btn: 1, rows: [['底圖：b', `${LONG}2`]] })
            await h.click(h.find('clsBarBtn')[0])
            assert.equal(h.read().note, `${LONG}2`) //J-fit

            let k = await mount([raster('b', LONG, { attributionCollapsible: false })])
            await k.click(k.find('clsBarBtn')[0])
            assert.deepEqual(k.read(), { bar: '', note: LONG, btn: 1, rows: [['底圖：b', LONG]] }) //J-keep
            assert.deepEqual(k.find('clsBarFloats')[0].children.map((v) => v.cls[1]), ['clsBarList', 'clsBarNote'], '面板在上, 浮動文字在下')
        })

        it('CB3c 全部來源消失者面板關閉, 其後再有來源時不自行開啟', async function() {
            let h = await mount([raster('b', 'B')])
            await h.click(h.find('clsBarBtn')[0])
            let id = h.map.layers[0].id
            for (let [v, want] of [['none', NOTHING], ['visible', { bar: 'B', note: '', btn: 1, rows: null }]]) {
                h.map.setLayoutProperty(id, 'visibility', v)
                h.map.fire('styledata')
                await h.frame()
                assert.deepEqual(h.read(), want) //J-bar
            }
        })

        it('CB3d 尺寸依設定, 圖台較窄或較矮時縮小; 位置避開四角面板, 隱藏之面板不計', async function() {
            //圖台 900×600, 資訊列 28: 右下角有寬 190 之面板, 左下角有縮放按鈕
            let corners = {
                'clsCornerTopLeft': [10, 10, [{ left: 0, top: 0, width: 200, height: 100 }]],
                'clsCornerTopRight': [600, 10, [{ left: 0, top: 0, width: 0, height: 560 }]],
                'bottom-left': [10, 480, [{ left: 0, top: 20, width: 30, height: 61, zoom: true }]],
                'bottom-right': [700, 400, [{ left: 5, top: 0, width: 185, height: 162 }]],
            }
            let bms = [raster('b', 'B'.repeat(200))]
            let h = await mount(bms, { width: 900, corners })
            let floats = () => h.find('clsBarFloats')[0].style
            let list = () => h.find('clsBarList')[0].style
            assert.deepEqual(floats(), { right: '205px', bottom: '38px', maxWidth: '645px', maxHeight: '552px' }) //J-size
            await h.click(h.find('clsBarBtn')[0])
            assert.deepEqual([list(), floats().right], [{ width: '300px', maxHeight: '240px' }, '205px']) //J-size
            //面板之高度範圍較浮動文字大: 只有面板碰得到者, 開啟時才避開
            h.root.setCorners({ 'bottom-right': [700, 300, [{ left: 0, top: 0, width: 190, height: 100 }]] })
            await h.resize()
            assert.equal(floats().right, '210px')
            await h.click(h.find('clsBarBtn')[0])
            assert.equal(floats().right, '10px')
            //窄而矮之圖台
            h.root.setCorners({})
            await h.click(h.find('clsBarBtn')[0])
            await h.resize(250, 200)
            assert.deepEqual([list(), floats()], [{ width: '230px', maxHeight: '152px' }, { right: '10px', bottom: '38px', maxWidth: '230px', maxHeight: '152px' }]) //J-size
            await h.resize(250, 30)
            assert.equal(floats().maxHeight, '0px')
            //有寬度之面板皆避開; 含換行之文字(寬不定)亦同
            for (let width of [1, 190]) {
                let k = await mount([raster('b', 'A<br>B')], { width: 900, corners: { 'bottom-right': [700, 480, [{ left: 0, top: 0, width, height: 80 }]] } })
                assert.equal(k.find('clsBarFloats')[0].style.right, '210px')
            }
        })

        it('CB3f 執行期改變資訊列之高: 底部面板隨之移動而尺寸不變, 仍重新量測其位置', async function() {
            //右下角高 20 之面板: 資訊列高 28 時在 542~562, 改為 60 後移至 510~530
            let corners = (top) => ({ 'bottom-right': [700, top, [{ left: 0, top: 0, width: 190, height: 20 }]] })
            let h = await mount([raster('b', LONG)], { corners: corners(542), width: 900, scale: { width: 1, text: '' } })
            assert.equal(h.find('clsBarFloats')[0].style.right, '210px')
            h.root.setCorners(corners(510))
            await h.set('panel', { height: 60 })
            assert.deepEqual([h.find('clsBarFloats')[0].style.right, h.vm.panels[0].top], ['210px', 510]) //J-size
        })

        it('CB3e 浮動文字之所需寬: 收起前以全部文字計, 其後以不可收合者計', async function() {
            //避開右下角面板後剩 143: 全部文字須有 180, 故疊在其上; 只剩不可收合者時須 121+22, 恰可避開
            let keep = 'K'.repeat(20)
            let h = await mount([raster('b', keep, { attributionCollapsible: false, logo: { src: 'data:x', width: 65, height: 20 } }), overlay('o', LONG)], {
                scale: { width: 70, text: '50 km' },
                corners: { 'bottom-right': [163, 480, [{ left: 0, top: 0, width: 187, height: 80 }]] },
            })
            let read = () => [h.read().note, h.find('clsBarFloats')[0].style.right]
            assert.deepEqual(read(), [`${keep} | ${LONG}`, '10px']) //J-size
            h.map.fire('click', { originalEvent: {} })
            await h.settle()
            assert.deepEqual(read(), [keep, '207px']) //J-size
        })

        it('CB3g 窄圖台而右下角有寬圖例與縮放按鈕: 只避開縮放按鈕', async function() {
            let h = await mount([raster('b', LONG)], {
                width: 320,
                height: 400,
                corners: { 'bottom-right': [10, 200, [{ left: 0, top: 0, width: 300, height: 90 }, { left: 270, top: 101, width: 30, height: 61, zoom: true }]] },
            })
            let { right, maxWidth } = h.find('clsBarFloats')[0].style
            assert.deepEqual([right, maxWidth], ['50px', '260px']) //R24 第 10 點
        })

        it('CB3h 角落內之面板互換寬度而角落之尺寸不變(無尺寸通知)者, 浮動文字再次出現時重新量測', async function() {
            //右下角上下兩面板(400~440、480~520), 只有下方者在浮動文字之高度範圍(482~562)內
            let corners = (...widths) => ({ 'bottom-right': [700, 400, widths.map((width, i) => ({ left: 190 - width, top: i * 80, width, height: 40 }))] })
            let h = await mount([raster('b', 'B'.repeat(200))], { width: 900, corners: corners(190, 100) })
            let read = () => [h.read().note, h.find('clsBarFloats')[0].style.right]
            assert.deepEqual(read(), ['B'.repeat(200), '120px'])
            await h.see(1)
            await tick(h, 5000)
            assert.equal(h.read().note, '')
            h.root.setCorners(corners(100, 190))
            await h.set('baseMaps', [raster('b', 'C'.repeat(200))]) //同寬之文字, 量測用元素之尺寸亦不變
            await h.frame()
            assert.deepEqual(read(), ['C'.repeat(200), '210px']) //J-size
        })
    })

    describe('CB3 面板與浮動文字之避讓', function() {

        it('CB3i 只改四角面板之順序(角落與面板之尺寸皆不變): 重新量測其位置', async function() {
            //右下角: 寬 240 之圖例在下、縮放按鈕在上, 其後對調
            let corners = (zoomTop, legendTop) => ({ 'bottom-right': [70, 200, [{ left: 210, top: zoomTop, width: 30, height: 61, zoom: true }, { left: 0, top: legendTop, width: 240, height: 90 }]] })
            let h = await mount([raster('b', LONG)], { width: 320, height: 400, corners: corners(0, 71) })
            let right = () => h.find('clsBarFloats')[0].style.right
            assert.equal(right(), '10px')
            h.root.setCorners(corners(100, 0))
            await h.set('panelsOrder', ['panelLegends', 'panelZoom'])
            assert.equal(right(), '50px') //R24 第 10 點
        })

        it('CB3j 面板與不可收合之浮動文字並存: 兩者之總高範圍內之面板皆避開', async function() {
            //圖台 900×600: 面板限高 240 時占 322~562, 其下另有浮動文字時上緣再高約 88
            let corners = { 'bottom-right': [700, 240, [{ left: 0, top: 0, width: 190, height: 60 }]] }
            for (let [ext, right] of [[{}, '10px'], [{ attributionCollapsible: false }, '210px']]) {
                let h = await mount([raster('b', 'B'.repeat(200), ext)], { width: 900, corners })
                await h.click(h.find('clsBarBtn')[0])
                assert.equal(h.find('clsBarFloats')[0].style.right, right, JSON.stringify(ext)) //R24 第 10 點
            }
        })
    })

    describe('CB6 一直浮著之來源文字所占之高度', function() {

        const KEEP = { attributionCollapsible: false }

        it('CB6a 不可收合而放不下者為其高加間距; 放得下、可收合、沒有來源、圖台隱藏者為 0', async function() {
            for (let [label, bms, width, want] of [
                ['不可收合而放不下', [raster('b', LONG, KEEP)], 360, 26],
                ['折成兩行', [raster('b', `${LONG}<br>X`, KEEP)], 360, 42],
                ['不可收合而放得下', [raster('b', FIT, KEEP)], 360, 0],
                ['可收合而放不下', [raster('b', LONG)], 360, 0],
                ['不可收合者放得下, 與可收合者合計放不下', [raster('b', 'K', KEEP), overlay('o', LONG)], 360, 0],
                ['可收合而圖台極窄', [raster('b', LONG)], 20, 0],
                ['沒有來源而圖台極窄', [raster('b', '')], 20, 0],
                ['圖台隱藏', [raster('b', LONG, KEEP)], 0, 0],
                ['圖台寬 1', [raster('b', LONG, KEEP)], 1, 26],
            ]) {
                assert.equal((await mount(bms, { width })).vm.getNoteHeight(), want, label) //J-note
            }
        })

        it('CB6d 剛好放得下(文字寬等於可用寬)者不浮著, 再窄 1px 即浮著; 浮著而圖台隱藏者通知圖台元件', async function() {
            let h = await mount([raster('b', FIT, KEEP)], { width: 360 })
            let w = 360 - (h.vm.room - h.vm.widthKeep)
            let n = 0
            h.vm.$on('note-size', () => {
                n += 1
            })
            await h.resize(w)
            assert.deepEqual([n, h.vm.widthKeep, h.vm.getNoteHeight()], [0, h.vm.room, 0]) //J-note
            await h.resize(w - 1)
            assert.deepEqual([n > 0, h.vm.getNoteHeight()], [true, 26]) //J-note
            n = 0
            await h.resize(0)
            assert.deepEqual([n, h.vm.getNoteHeight()], [1, 0]) //J-note
        })

        it('CB6b 可收合者收起後只以仍浮著者計; 圖資來源面板不計; 換成可收合者歸 0', async function() {
            let h = await mount([raster('b', LONG, KEEP), overlay('o', 'O<br>O')])
            assert.equal(h.vm.getNoteHeight(), 42)
            await h.see(1)
            await tick(h, 5000)
            assert.deepEqual([h.read().note, h.vm.getNoteHeight()], [LONG, 26]) //J-note
            await h.click(h.find('clsBarBtn')[0])
            assert.equal(h.vm.getNoteHeight(), 26) //J-note
            await h.set('baseMaps', [raster('b', LONG)])
            applyBaseMaps(h.map, [raster('b', LONG)])
            await h.frame()
            assert.equal(h.vm.getNoteHeight(), 0) //J-note
        })

        it('CB6c 該高度可能改變時通知圖台元件: 出現、尺寸改變、消失; 與其無關之改變不通知', async function() {
            let h = await mount([raster('b', FIT, KEEP)])
            let n = 0
            h.vm.$on('note-size', () => {
                n += 1
            })
            await h.resize(358)
            assert.equal(n, 0)
            await h.resize(354)
            assert.deepEqual([n, h.vm.getNoteHeight()], [1, 26]) //J-note
            assert.deepEqual([...h.vm.noteSizer.els], [h.vm.$refs.note])
            h.resizeNote()
            assert.equal(n, 2) //J-note
            await h.resize(360)
            assert.deepEqual([n, h.vm.getNoteHeight(), h.vm.noteSizer.els.size], [3, 0, 0]) //J-note
        })
    })

    describe('CB4 重新列出之時機與次數', function() {

        it('CB4a 與標示有關之地圖事件才重新列出; 同一次重繪內之多次事件只列一次; 內容未變不改動資料', async function() {
            let h = await mount([raster('b', 'B')])
            let list = h.vm.list
            let n = h.map.nList
            assert.ok(Object.isFrozen(list), '不逐層轉為響應式')
            for (let i = 0; i < 20; i++) {
                h.map.fire('styledata')
                h.map.fire('sourcedata', { sourceDataType: 'metadata' })
            }
            assert.deepEqual([h.countFrames(), h.map.nList], [1, n]) //J-rate
            await h.frame()
            assert.deepEqual([h.map.nList, h.vm.list === list], [n + 1, true]) //J-rate
            for (let e of [{ sourceDataType: 'content' }, { sourceDataType: 'idle' }, {}]) h.map.fire('sourcedata', e)
            assert.equal(h.countFrames(), 0, '圖磚載入不重新列出') //J-rate
            for (let [k, e] of [['styledata', {}], ['terrain', {}], ['sourcedata', { sourceDataType: 'metadata' }], ['sourcedata', { sourceDataType: 'visibility' }]]) {
                h.map.fire(k, e)
                assert.equal(h.countFrames(), 1, k)
                await h.frame()
            }
            await h.set('baseMaps', [raster('b', 'B', { name: '新名' })])
            await h.frame()
            await h.click(h.find('clsBarBtn')[0])
            assert.deepEqual(h.read().rows, [['底圖：新名', 'B']], '底圖改名')
        })

        it('CB4b 銷毀後不留監聽、觀察、待執行之重繪與計時', async function() {
            let h = await mount([raster('b', LONG)], { corners: { a: [0, 0, []], b: [0, 0, []] } })
            assert.deepEqual([...h.vm.sizeObserver.els], [h.root, h.vm.$refs.bar, h.vm.$refs.measureAll, h.vm.$refs.measureKeep, ...h.root.corners])
            assert.deepEqual(h.root.listeners.map((v) => [v[0], v[2]]), [['click', true]])
            assert.deepEqual(h.doc.listeners.map((v) => v[0]), ['visibilitychange'])
            assert.deepEqual(Object.values(h.map.handlers).map((v) => v.length), [1, 1, 1, 1, 1])
            await h.see(1)
            h.map.fire('styledata')
            h.root.click()
            h.root.click() //同一輪內兩次, 只留一個計時
            h.vm.$destroy()
            assert.deepEqual(Object.values(h.map.handlers).map((v) => v.length), [0, 0, 0, 0, 0]) //J-off
            assert.deepEqual([h.root.listeners.length, h.doc.listeners.length, h.countFrames(), h.vm.sizeObserver.closed, h.vm.noteObserver.closed, h.vm.noteSizer.closed], [0, 0, 0, true, true, true]) //J-off
            mock.timers.tick(60000)
            assert.deepEqual([h.vm.expired, h.vm.inClick], [false, true], '計時不再觸發') //J-off
        })
    })

})

describe('unit-cmpAttributionBar 圖台元件之接線', function() {

    useGuard()
    let t = null
    before(async function() {
        t = await loadMountOpt('unit-cmpAttributionBar-main')
    })
    after(function() {
        t.cleanup()
    })
    //以真模板求得圖台元件目前之畫面內容
    let view = (vm) => {
        let { render, staticRenderFns } = compileTemplate('src/components/WMaplibreglVue.vue')
        vm.$options.staticRenderFns = staticRenderFns
        return toTree(render.call(vm._renderProxy, vm.$createElement))
    }
    let isBar = (v) => v.tag === 'CmpAttributionBar'
    let bm = { name: '甲', url: 'https://a.example/{z}/{x}/{y}.png', colorShade: 'light', visible: true }
    let wait = () => new Promise((resolve) => setTimeout(resolve, 20))

    it('CB5a 預設與 strip: 不出現資訊列, 比例尺面板照舊, 根節點無類名, 縮放按鈕為原色', async function() {
        for (let panelAttribution of [undefined, { type: 'strip', height: 40 }]) {
            let hs = []
            let vm = await t.mount({ panelBaseMaps: { baseMaps: [bm] }, panelAttribution }, { on: { 'attrib-height': (h) => hs.push(h) } })
            let tree = view(vm)
            assert.deepEqual([findAll(tree, isBar).length, findAll(tree, 'clsScale').length, tree.cls], [0, 1, []]) //J-bar
            let zoom = findAll(tree, (v) => v.children.some((c) => c.cls.includes('clsZoomBtn')))[0]
            assert.deepEqual([zoom.style['--wmz-bg'], zoom.style['--wmz-bg-hover'], zoom.style['--wmz-icon'], zoom.style['--wmz-icon-hover'], zoom.children[1].style], ['rgba(255,255,255,0.95)', 'rgba(230,230,230,1)', '#000', '#000', { borderTop: '1px solid #ccc' }])
            await wait()
            assert.deepEqual([vm.attribHeight, hs], [0, []])
        }
        assert.deepEqual(t.errors, [])
    })

    it('CB5b bar: 出現資訊列並收到地圖、底圖清單、設定、比例尺; 比例尺面板不再出現, 高度為資訊列之高; 可執行期切換', async function() {
        let hs = []
        let vm = await t.mount({ panelBaseMaps: { baseMaps: [bm] }, panelAttribution: { type: 'bar', height: 30 }, panelZoom: { iconColor: '#abc', lineColor: '#def', backgroundColor: '#1', backgroundColorHover: '#2', iconColorHover: '#3' } }, { on: { 'attrib-height': (h) => hs.push(h) } })
        let tree = view(vm)
        assert.deepEqual([findAll(tree, 'clsScale').length, tree.cls], [0, ['clsUseBar']]) //J-scale
        let { attrs } = findAll(tree, isBar)[0]
        assert.ok(attrs.map === vm.map, 'map')
        assert.equal(attrs.baseMaps, vm.panelBaseMaps.baseMaps)
        assert.equal(attrs.cfg, vm.panelAttribution)
        assert.deepEqual(attrs.scale, vm.scaleBar)
        assert.ok(attrs.getRoot() === vm.$el, 'getRoot')
        let zoom = findAll(tree, (v) => v.children.some((c) => c.cls.includes('clsZoomBtn')))[0]
        assert.deepEqual([zoom.style['--wmz-bg'], zoom.style['--wmz-bg-hover'], zoom.style['--wmz-icon'], zoom.style['--wmz-icon-hover'], zoom.children[1].style], ['#1', '#2', '#abc', '#3', { borderTop: '1px solid #def' }])
        await wait()
        assert.deepEqual([vm.attribHeight, hs], [30, [30]]) //J-height

        //不顯示比例尺
        let cfg = vm.panelAttribution
        t.Vue.set(vm.opt, 'panelScale', { show: false })
        await t.settle()
        assert.equal(findAll(view(vm), isBar)[0].attrs.scale, null)
        assert.equal(vm.panelAttribution, cfg, '設定未變者不換新物件')

        for (let [panelAttribution, want] of [[{ type: 'bar', height: 40 }, 40], [{ type: 'strip' }, 0], [{ type: 'bar' }, 28]]) {
            t.Vue.set(vm.opt, 'panelAttribution', panelAttribution)
            await t.settle()
            await wait()
            assert.deepEqual([findAll(view(vm), isBar).length, vm.attribHeight, hs[hs.length - 1]], [want > 0 ? 1 : 0, want, want]) //J-height
        }
        assert.deepEqual(hs, [30, 40, 0, 28]) //J-height
        assert.deepEqual(t.errors, [])
    })

    it('CB5d 一直浮著之來源文字之高度: 延後送出當下之值, 相同者不送; 資訊列移除者歸 0, 不影響 attrib-height; 銷毀後不送', async function() {
        let log = []
        let on = Object.fromEntries(['attrib-height', 'attrib-note-height'].map((k) => [k, (v) => log.push([k, v])]))
        let vm = await t.mount({ panelBaseMaps: { baseMaps: [bm] }, panelAttribution: { type: 'bar' } }, { on })
        let bar = findAll(view(vm), isBar)[0]
        assert.deepEqual([bar.ref, typeof bar.on['note-size']], ['attribBar', 'function'], '已接收資訊列之通知')
        await wait()
        assert.deepEqual(log.splice(0), [['attrib-height', 28]]) //J-note: 初始即沒有者不送
        let h = 0
        let notify = async (...hs) => {
            for (h of hs) bar.on['note-size']()
            assert.deepEqual(log, [], '不得於通知內送出')
            await wait()
            return log.splice(0)
        }
        vm.$refs.attribBar = { getNoteHeight: () => h }
        assert.deepEqual(await notify(0), []) //J-note
        assert.deepEqual(await notify(26, 42), [['attrib-note-height', 42]]) //J-note
        assert.deepEqual(await notify(42), [])
        assert.equal(vm.attribHeight, 28, '底部兩角之面板不隨之移動') //R24 第 10 點
        delete vm.$refs.attribBar
        t.Vue.set(vm.opt, 'panelAttribution', { type: 'strip' })
        await t.settle()
        await wait()
        assert.deepEqual(log.splice(0).sort(), [['attrib-height', 0], ['attrib-note-height', 0]]) //J-note
        vm.$refs.attribBar = { getNoteHeight: () => 9 }
        bar.on['note-size']()
        vm.$destroy()
        bar.on['note-size']()
        await wait()
        assert.deepEqual([log, t.errors], [[], []]) //J-note
        let n = 0
        vm.updateNoteHeight = () => {
            n += 1
        }
        bar.on['note-size']()
        assert.equal(n, 0, '銷毀後不再排入')
    })

    it('CB5c 載入期間不出現資訊列, 高度為 0; 銷毀後不再更新高度', async function() {
        let vm = await t.mount({ panelBaseMaps: { baseMaps: [bm] }, panelAttribution: { type: 'bar' } }, { load: false })
        assert.deepEqual([findAll(view(vm), isBar).length, vm.barHeight, vm.attribHeight], [0, 0, 0])
        let vm2 = await t.mount({ panelBaseMaps: { baseMaps: [bm] }, panelAttribution: { type: 'bar' } })
        assert.equal(vm2.attribHeight, 28)
        vm2.panelAttribution = { ...vm2.panelAttribution, height: 50 }
        await Promise.resolve()
        vm2.$destroy()
        await t.settle()
        assert.equal(vm2.attribHeight, 28)
        assert.deepEqual(t.errors, [])
    })

})
