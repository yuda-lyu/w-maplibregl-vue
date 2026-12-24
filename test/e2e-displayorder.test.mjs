// e2e: displayOrderByType（圖徵展示順序 / 點擊優先權）
//
// 真實 user path（6 步）:
//   1. 開首頁(App.vue 範例選單)
//   2. 點 basic > displayOrderByType 子選單(真實點擊選單項)
//   3. 看到地圖: 一個面(polygon)覆蓋住一個點(point), 點位於地圖正中央
//   4. (E2E-002 額外) 真實點擊 checkbox 取消勾選 displayOrderByType
//   5. 真實點擊地圖正中央(點所在處, 與面重疊)
//   6. 觀察開啟哪個 popup: ON→point popup, OFF→polygon popup
//
// 按鈕全清單比對: 範例頁可點元素 = [子選單項, #chkOrder checkbox, 地圖 canvas] — 三者本測試皆有真實點擊。
// act 全走 user-facing(滑鼠點擊選單/checkbox/canvas); assert 走 user-facing(popup 顯示文字)。
// 無 i18n 文字差異(範例固定中英標籤), 故單一變體。每個 it() 各自 new browser。
import assert from 'assert'
import launchE2eBrowser, { ensureE2eBrowser, PW_INSTALL_BUDGET_MS } from './tools/e2eLaunch.mjs'
import { closeE2eBrowser, assertE2eBrowsersClosed } from './tools/e2eNetGuard.mjs'
import { gotoApp, startServer, waitUntilExist } from './tools/e2e-setup.mjs'
import { routeCdnLocal } from './tools/e2eCdnLocal.mjs'
import { routeBaseMapLocal, waitBaseMapReady } from './tools/e2eBaseMapLocal.mjs'

describe('e2e-displayorder', function() {
    this.timeout(180000)

    before(async function() {
        //首次取得受管瀏覽器(缺檔時於此下載安裝, 時限對齊安裝預算; 排程第 632 項); 其後各案之 launchE2eBrowser 只用已備妥者
        this.timeout(PW_INSTALL_BUDGET_MS + 60000)
        await ensureE2eBrowser()
    })

    before(async function() {
        this.timeout(150000)
        await startServer()
    })

    let browser = null
    let page = null
    beforeEach(async function() {
        //launchE2eBrowser 經 w-playwright 啟動(守門參數, 規則帳本 R20); 只用已備妥之瀏覽器(上方第一個 before 之 ensureE2eBrowser 已取得, autoInstall: false)
        browser = await launchE2eBrowser({ headless: true })
        let ctx = await browser.newContext({ viewport: { width: 1000, height: 760 } })
        await routeBaseMapLocal(ctx) //底圖與地形請求由本機替身供應, 其餘外部請求一律中止(test/tools/e2eBaseMapLocal.mjs; 須早於 routeCdnLocal)
        await routeCdnLocal(ctx) //首頁之外部 script 以本機同版副本回應, 進場不依賴外部 CDN(test/tools/e2eCdnLocal.mjs)
        page = await ctx.newPage()
    })
    afterEach(async function() {
        if (browser) await closeE2eBrowser(browser)
        browser = null
        page = null
    })
    after(assertE2eBrowsersClosed)

    let gotoExample = async () => {
        await gotoApp(page)
        await page.locator('.clsSubMenu-basic', { hasText: 'displayOrderByType' }).first().click()
        await waitUntilExist(page, 'map canvas', () => !!document.querySelector('.maplibregl-canvas'))
        await waitBaseMapReady(page) // 預設底圖為 style 型, 其圖層待 style JSON 載入後才加入
        await page.waitForTimeout(2000) // 等點圖層(circle 同步加入)render + idle 型別重排就位
    }
    let clickMapCenter = async () => {
        let c = await page.locator('.maplibregl-canvas').boundingBox() // 點位於 opt.center, 即 canvas 正中央
        await page.mouse.click(c.x + c.width / 2, c.y + c.height / 2)
        await page.waitForTimeout(600)
    }
    let popupText = async () => {
        let el = await page.$('.maplibregl-popup-content')
        return el ? (await el.innerText()) : ''
    }

    it('E2E-001 displayOrderByType=ON: 點面重疊處點擊 → 命中點, 開 point popup', async function() {
        await gotoExample()
        await clickMapCenter()
        let t = await popupText()
        // spec: 開啟時點在最上層、點擊命中小面積圖徵(點)而非被面攔截
        assert.ok(t.includes('[Point popup]'), `應開 point popup, 實際 popup 文字=${JSON.stringify(t)}`)
        assert.ok(!t.includes('[Polygon popup]'), `不應開 polygon popup, 實際 popup 文字=${JSON.stringify(t)}`)
    })

    it('E2E-002 displayOrderByType=OFF: 取消勾選後同處點擊 → 回到面勝, 開 polygon popup', async function() {
        await gotoExample()
        await page.locator('#chkOrder').click() // 真實點擊取消勾選 → opt.displayOrderByType=false
        await page.waitForTimeout(400)
        await clickMapCenter()
        let t = await popupText()
        // 對照組: 關閉時不做點擊優先權, 回到 maplibre 各 listener 皆觸發、最後者(面)勝
        assert.ok(t.includes('[Polygon popup]'), `關閉後應開 polygon popup, 實際 popup 文字=${JSON.stringify(t)}`)
    })

})
