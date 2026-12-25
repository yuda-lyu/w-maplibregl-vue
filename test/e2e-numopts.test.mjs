// e2e: 數值設定之檢測於真地圖上之行為(影像四至略過、setOverlayOpacity 拒收、改 opt 之無效值取預設)
//
// 規格句(src/components/WMaplibreglVue.vue 之 @vue-prop 與公開方法說明, 以下代稱):
//   J-bounds imageSets[i].image 之 lngMin、lngMax、latMin、latMax 為必要值: 任一缺漏或非有效數字即略過該影像並警告, 不影響其他影像
//   J-setop  setOverlayOpacity(idx, val): val 須為 0~1 之有效數字(數字或數字字串), 無效或超界不改動任何資料並回 false
//   J-zoom   opt.zoom 非有限數、'0x10' 等無效值視為未給(取預設 6); 初始設定與執行期變更一致
//   J-level  clusterPointsLevelNum 為 1~16 之整數, 否則取預設 3(極大值不卡頁面)
//
// 真實 user path(使用端): 使用端以響應式 opt 掛載元件、改 opt、呼叫公開方法 setOverlayOpacity; 觀察地圖來源與圖層、繪製屬性、回傳值與 console 警告。
//   第二個元件實例以 Vue 父層持有響應式 opt 掛載(同使用端用法); 圖磚與影像以 route 回應(永不連外)。
//
// 標準圖政策: 無標準圖(語意斷言)。無 i18n, 單一變體。每個 it() 各自 new browser。
//
// 重要流程(spec bullets):
//   - E2E-N1 一張有效影像與一張四至無效影像: 有效者有來源與圖層, 無效者皆無, console 警告為固定詞彙(不含傳入值), 無 pageerror
//   - E2E-N2 setOverlayOpacity: 'abc'、2、'0.5abc'、NaN 回 false, 實繪與 opt、元件資料不變; '0.35' 回 true, 三處皆 0.35
//   - E2E-N3 opt.zoom: 初始給 '0x10' 為 6; 改 10 為 10; 改 '0x10' 回 6 並寫回 opt
//   - E2E-N4 clusterPointsLevelNum: 初始 Infinity 可掛載且為 3 級; 改 5 為 5 級; 改 Infinity 回 3 級
import assert from 'assert'
import launchE2eBrowser, { ensureE2eBrowser, PW_INSTALL_BUDGET_MS } from './tools/e2eLaunch.mjs'
import { closeE2eBrowser, assertE2eBrowsersClosed } from './tools/e2eNetGuard.mjs'
import { gotoApp, startServer, waitUntilExist } from './tools/e2e-setup.mjs'
import { routeCdnLocal } from './tools/e2eCdnLocal.mjs'

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAEBgIApD5fRAAAAABJRU5ErkJggg==', 'base64')
const CORS = { 'access-control-allow-origin': '*', 'content-type': 'image/png' }

//第二個實例之 opt; NaN、Infinity 經 page.evaluate 引數照傳
let optBase = () => ({
    zoom: '0x10',
    center: [0, 0],
    clusterPointsLevelNum: Infinity,
    panelBaseMaps: {
        baseMaps: [
            { name: 'base', url: 'http://tile.local/base/{z}/{x}/{y}.png', colorShade: 'x', visible: true },
            { name: 'ov', url: 'http://tile.local/ov/{z}/{x}/{y}.png', colorShade: '', visible: true, opacity: 0.6 },
        ],
    },
    imageSets: [
        { title: 'ok', visible: true, image: { url: 'http://tile.local/img/ok.png', lngMin: -10, lngMax: 10, latMin: -10, latMax: 10 } },
        { title: 'bad', visible: true, image: { url: 'http://tile.local/img/bad.png', lngMin: -10, lngMax: 10, latMin: -10, latMax: 'abc' } },
    ],
})

describe('e2e-numopts', function() {
    this.timeout(180000)

    before(async function() {
        //首次取得受管瀏覽器(缺檔時於此下載安裝, 時限對齊安裝預算); 其後各案之 launchE2eBrowser 只用已備妥者
        this.timeout(PW_INSTALL_BUDGET_MS + 60000)
        await ensureE2eBrowser()
    })

    before(async function() {
        this.timeout(150000)
        await startServer()
    })

    let browser = null
    let page = null
    let errs = null
    let warns = null
    beforeEach(async function() {
        browser = await launchE2eBrowser({ headless: true })
        let ctx = await browser.newContext({ viewport: { width: 1000, height: 700 } })
        //先掛「非本機一律中止、tile.local 回 1x1 圖」, 後掛 routeCdnLocal(後掛者優先), 首頁之外部 script 仍由本機副本供應
        await ctx.route('**/*', (route) => {
            let u = route.request().url()
            if (u.startsWith('http://tile.local/')) return route.fulfill({ body: PNG, headers: CORS })
            if (u.startsWith('http://127.0.0.1') || u.startsWith('data:') || u.startsWith('blob:')) return route.continue()
            return route.abort()
        })
        await routeCdnLocal(ctx)
        page = await ctx.newPage()
        errs = []
        warns = []
        page.on('pageerror', (e) => errs.push(String(e.message)))
        page.on('console', (m) => {
            if (m.type() === 'warning') warns.push(m.text())
        })
    })
    afterEach(async function() {
        if (browser) await closeE2eBrowser(browser)
        browser = null
        page = null
    })
    after(assertE2eBrowsersClosed)

    let ev = (fn, arg) => page.evaluate(fn, arg)

    //開首頁(取其元件建構子), 於頁內掛載第二個元件實例(父層持有響應式 opt), 等載入完成且靜止
    let mount = async (opt) => {
        await gotoApp(page)
        await waitUntilExist(page, 'map canvas', () => !!document.querySelector('.maplibregl-canvas'), { timeout: 60000 })
        await ev((opt2) => {
            let el = document.querySelector('.maplibregl-canvas')
            while (el && !(el.__vue__ && el.__vue__.getMapObject)) el = el.parentElement
            let Ctor = el.__vue__.constructor
            let Vue = Ctor.super
            let host = document.createElement('div')
            host.style.cssText = 'position:fixed;left:0;top:0;width:800px;height:500px;z-index:99999;background:#fff'
            document.body.appendChild(host)
            let holder = document.createElement('div')
            host.appendChild(holder)
            let parent = new Vue({
                data: { opt: opt2 },
                render(h) {
                    return h('div', { style: 'width:800px;height:500px' }, [h(Ctor, { props: { opt: this.opt }, ref: 'wm' })])
                },
            }).$mount(holder)
            window.__d = { parent, vm: parent.$refs.wm }
        }, opt)
        await waitUntilExist(page, '第二個實例載入完成且靜止', () => window.__d.vm.mapLoaded === true && window.__d.vm.state === 'idle', { timeout: 60000 })
    }

    //以圖磚路徑找底圖之 raster 圖層, 回其繪製透明度
    let overlayPaint = () => ev(() => {
        let map = window.__d.vm.getMapObject()
        let st = map.getStyle()
        let l = st.layers.find((v) => v.type === 'raster' && (st.sources[v.source].tiles || [''])[0].includes('/ov/'))
        return map.getPaintProperty(l.id, 'raster-opacity')
    })
    let opacities = () => ev(() => ({
        vm: window.__d.vm.panelBaseMaps.baseMaps[1].opacity,
        opt: window.__d.parent.opt.panelBaseMaps.baseMaps[1].opacity,
    }))

    it('E2E-N1 一張有效影像與一張四至無效影像: 只略過無效者並以固定詞彙警告', async function() {
        await mount(optBase())
        await waitUntilExist(page, '有效影像之圖層', () => !!window.__d.vm.getMapObject().getLayer('image-layer-0'), { timeout: 30000 })
        let has = await ev(() => {
            let map = window.__d.vm.getMapObject()
            return {
                ok: [!!map.getSource('image-src-0'), !!map.getLayer('image-layer-0')],
                bad: [!!map.getSource('image-src-1'), !!map.getLayer('image-layer-1')],
            }
        })
        assert.deepStrictEqual(has, { ok: [true, true], bad: [false, false] }) //J-bounds
        let mine = warns.filter((s) => s.includes('[WMaplibreglVue] imageSets'))
        assert.ok(mine.length >= 1, `應有影像略過之警告, 實得 ${JSON.stringify(warns)}`)
        for (let s of mine) {
            assert.strictEqual(s, '[WMaplibreglVue] imageSets[1].image 之 lngMin、lngMax、latMin、latMax 須皆為有效數字, 略過該影像') //J-bounds 固定詞彙
        }
        assert.deepStrictEqual(errs, [])
    })

    it('E2E-N2 setOverlayOpacity: 無效或超界回 false 且不改任何資料, 有效回 true', async function() {
        await mount(optBase())
        assert.strictEqual(await overlayPaint(), 0.6)
        assert.deepStrictEqual(await opacities(), { vm: 0.6, opt: 0.6 })
        for (let bad of ['abc', 2, -0.1, '0.5abc', NaN, '', null]) {
            let r = await ev((v) => window.__d.vm.setOverlayOpacity(1, v), bad)
            assert.strictEqual(r, false, `輸入 ${String(bad)}`) //J-setop
            assert.strictEqual(await overlayPaint(), 0.6, `實繪 ${String(bad)}`)
            assert.deepStrictEqual(await opacities(), { vm: 0.6, opt: 0.6 }, `資料 ${String(bad)}`)
        }
        assert.strictEqual(await ev(() => window.__d.vm.setOverlayOpacity(1, '0.35')), true)
        assert.strictEqual(await overlayPaint(), 0.35)
        assert.deepStrictEqual(await opacities(), { vm: 0.35, opt: 0.35 })
        assert.deepStrictEqual(errs, [])
    })

    it('E2E-N3 opt.zoom 之無效值: 初始與執行期變更皆取預設 6', async function() {
        //固定平面投影: 層級跨越 8 時之自動投影切換會重新請求當時之圖磚, 下一幀又取消, 早於瀏覽器驅動攔截者會被連外守門計為未處置
        await mount({ ...optBase(), projection: 'mercator' })
        assert.strictEqual(await ev(() => window.__d.vm.getMapObject().getZoom()), 6) //J-zoom 初始
        await ev(() => {
            window.__d.parent.opt.zoom = 10
        })
        //另等圖台靜止才改下一次: 圖磚請求剛發出即因層級再變而被頁面取消者, 瀏覽器驅動不交給替身處置, 會被連外守門計為未處置
        await waitUntilExist(page, 'zoom 10 且靜止', () => window.__d.vm.getMapObject().getZoom() === 10 && window.__d.vm.state === 'idle', { timeout: 30000 })
        await ev(() => {
            window.__d.parent.opt.zoom = '0x10'
        })
        await waitUntilExist(page, 'zoom 回 6 並寫回', () => window.__d.vm.getMapObject().getZoom() === 6 && window.__d.parent.opt.zoom === 6, { timeout: 30000 }) //J-zoom 變更
        assert.deepStrictEqual(errs, [])
    })

    it('E2E-N4 clusterPointsLevelNum: 極大值取預設 3 級, 頁面不卡', async function() {
        await mount(optBase())
        let levels = () => ev(() => window.__d.vm.clusterOpts.levelRadius.length)
        assert.strictEqual(await levels(), 3) //J-level 初始
        await ev(() => {
            window.__d.parent.opt.clusterPointsLevelNum = 5
        })
        await waitUntilExist(page, '5 級', () => window.__d.vm.clusterOpts.levelRadius.length === 5, { timeout: 30000 })
        await ev(() => {
            window.__d.parent.opt.clusterPointsLevelNum = Infinity
        })
        await waitUntilExist(page, '回 3 級', () => window.__d.vm.clusterOpts.levelRadius.length === 3, { timeout: 30000 }) //J-level 變更
        assert.deepStrictEqual(errs, [])
    })
})
