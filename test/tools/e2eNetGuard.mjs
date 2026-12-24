// e2e 不連外網之行為守門(規則帳本 R22): 記錄「未由替身回應也未中止」之外部請求, 每案結束時應為 0
//
// 原理: 瀏覽器情境之每個請求發出時記下; 任一 route 處理函數以 fulfill 或 abort 處置者除名。外部請求仍留在名單上者, 即放行(continue)或沒有任何替身攔下, 會送到外網。
//   下列三種一出現即已送往外網, 記下後不除名:
//     - 頁面之 WebSocket: 瀏覽器不以 request 事件通知, 只有頁面之 websocket 事件
//     - 處理函數以 route.fetch() 向外取回(不論成敗, 其後即使 fulfill 亦然); 改取本機網址者不算
//     - 處理函數以 route.continue()、route.fallback() 之選項把請求改送外部網址
//   不看請求之成敗: 測試機離線時放行之請求亦會失敗, 以成敗判斷會漏報。
// 接線: e2eLaunch.mjs 之 launchE2eBrowser 對每個瀏覽器呼叫 guardBrowser(各檔無須另寫); 各檔之 afterEach 以 closeE2eBrowser(browser) 關閉並斷言,
//   檔末 after(assertE2eBrowsersClosed) 斷言沒有未經該斷言之瀏覽器(同案啟動兩個而只關一個、提前以他法關閉者)。
//   unit-e2eGoto G4 驗各檔皆如此接線, G5、G6 以替身驗本模組之判定, api-e2eLaunch EL-07 以真瀏覽器驗替身之事件形狀。
// 不涵蓋: 測試行程自身送出之請求(不經瀏覽器頁面者, 如 node 之 fetch、ctx.request)。
import assert from 'assert'

//瀏覽器 → { open: 未處置之外部請求(Playwright Request 物件之集合), out: 已送往外網之網址 }; 已啟動而未經 closeE2eBrowser 者皆在此
let live = new Map()

//外部: http(s)、ws(s) 而主機非本機者; data:、blob:、about:、file: 不連網
export function isExternal(url) {
    let u = new URL(url)
    return /^(?:https?|wss?):$/.test(u.protocol) && !['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname)
}

//包裝 target(情境或頁面)之 route, 使處理函數以 fulfill、abort 處置之請求自 open 除名, 以 fetch 向外取回者與以 continue、fallback 改送外部者記入 out
function guardRoute(target, { open, out }) {
    let route0 = target.route.bind(target)
    target.route = (url, handler, opt) => route0(url, (route, request) => {
        for (let k of ['fetch', 'continue', 'fallback']) {
            let fun = route[k].bind(route)
            route[k] = (opt2 = {}) => {
                let u = opt2.url || (k === 'fetch' ? route.request().url() : '') //continue、fallback 未改網址者, 原請求若為外部已在 open
                if (u && isExternal(u)) out.push(u)
                return fun(opt2)
            }
        }
        for (let k of ['fulfill', 'abort']) {
            let fun = route[k].bind(route)
            route[k] = (...args) => {
                open.delete(route.request())
                return fun(...args)
            }
        }
        return handler(route, request)
    }, opt)
}

/**
 * 記錄一個瀏覽器其後建立之每個情境與頁面之外部請求
 * @param {Object} browser - Playwright Browser
 * @returns {Object} 原 browser
 */
export function guardBrowser(browser) {
    let rec = { open: new Set(), out: [] }
    live.set(browser, rec)
    let newContext0 = browser.newContext
    browser.newContext = async (...args) => {
        let ctx = await newContext0.apply(browser, args)
        ctx.on('request', (req) => {
            if (isExternal(req.url())) rec.open.add(req)
        })
        ctx.on('page', (page) => {
            page.on('websocket', (ws) => {
                if (isExternal(ws.url())) rec.out.push(ws.url())
            })
            guardRoute(page, rec)
        })
        guardRoute(ctx, rec)
        return ctx
    }
    return browser
}

/**
 * 關閉瀏覽器, 並斷言其全部情境沒有放行之外部請求
 * @param {Object} browser - 經 guardBrowser 之 Playwright Browser
 * @param {Object} [opt={}] - opt.timeout 為等候處理函數完成處置之上限毫秒(請求剛發出而處理函數尚未執行者)
 */
export async function closeE2eBrowser(browser, { timeout = 3000 } = {}) {
    let rec = live.get(browser)
    assert.ok(rec, '瀏覽器須經 launchE2eBrowser 啟動, 且只關閉一次')
    live.delete(browser)
    let { open, out } = rec
    let t0 = Date.now()
    while (open.size > 0 && Date.now() - t0 < timeout) {
        await new Promise((resolve) => setTimeout(resolve, 50))
    }
    let urls = [...[...open].map((req) => req.url()), ...out].map((u) => u.split('?')[0]) //不印查詢字串(可能含金鑰)
    await browser.close()
    assert.deepStrictEqual(urls, [], '未由替身回應也未中止之外部請求應為 0')
}

/**
 * 斷言已啟動之瀏覽器皆經 closeE2eBrowser 關閉(其外部請求皆已斷言); 未經者一併關閉。各 e2e 檔以 after(assertE2eBrowsersClosed) 於檔末呼叫
 */
export async function assertE2eBrowsersClosed() {
    let rest = [...live.keys()]
    live.clear()
    await Promise.all(rest.map((browser) => browser.close()))
    assert.strictEqual(rest.length, 0, '已啟動而未經 closeE2eBrowser 關閉之瀏覽器應為 0')
}
