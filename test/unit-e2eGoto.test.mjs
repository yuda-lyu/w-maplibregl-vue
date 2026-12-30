// unit: e2e 進場載入條件之共用(test/tools/e2e-setup.mjs 之 gotoApp, 規則帳本 R5〈e2e 進場載入條件〉, 排程第 550 項 wml550b)
//
// 緣起: 首頁預設範例(size)載入遠端底圖, e2e 以 page.goto(baseUrl, { waitUntil: 'networkidle' }) 進場時, networkidle 取決於外網,
//   外網慢時 30 秒逾時(與被測功能無關; 2026-11 批 6 跟跑之 e2e-zoomrange E2E-Z16、wml550 全套之 e2e-displayorder E2E-001、e2e-zoomrange E2E-Z12b 各現一次, 皆時敗時過)。
//
// 規格句(主控 2026-11-19 裁定, wml550b):
//   G1 e2e 進場不以 networkidle 為載入條件(程式碼中不得出現; 說明文字不計)
//   G2 經 dev server 首頁進場之 e2e 以共用 gotoApp(page) 進場, 各檔不另寫一份; 任何 page.goto(baseUrl, ...) 之載入條件只可為 domcontentloaded
//   G3 gotoApp 之載入條件為 domcontentloaded, 其後以可觀察狀態(waitUntilExist: App 選單已渲染)判定就緒, 不以固定延時代替
//   G4 e2e 不連外網(規則帳本 R22 第 6 點): 內建底圖與地形之請求由 routeBaseMapLocal(ctx) 供應, 且早於 routeCdnLocal(ctx) 註冊(後註冊者優先);
//      於內建底圖之頁面截圖或點擊者另等 waitBaseMapReady(page)(底圖圖層已加入);
//      每案結束以 closeE2eBrowser(browser) 關閉瀏覽器, 其斷言「未由替身回應也未中止」之外部請求為 0(行為守門, 不論該檔用哪一種替身);
//      檔末以 after(assertE2eBrowsersClosed) 斷言沒有未經該斷言之瀏覽器
//   G5 上述行為守門之判定: 放行(continue)、無替身攔下、以 route.fetch() 向外取回(其後 fulfill 亦然)之外部請求與頁面之外部 WebSocket 皆列出;
//      由替身回應、中止、本機與不連網者不列。替身之事件形狀同真瀏覽器(WebSocket 只有頁面之 websocket 事件, 沒有 request 事件; 由 api-e2eLaunch EL-07 以真瀏覽器核對)
//   G6 已啟動而未經 closeE2eBrowser 關閉之瀏覽器(同時多個、以他法關閉、全案未關)使檔末之斷言失敗並一併關閉; 各檔之計數互不影響
//
// 本檔除 G5、G6 外為規則盤點測試(原始碼文字比對), 不 import e2e-setup.mjs(模組頂層會保留埠, 單元測試不得為此 import, 見經驗檔)。
// 行為面之證據為各 e2e 檔之實跑與變異檢驗(報告 wml550b-修正報告)。
import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { EventEmitter } from 'events'
import { guardBrowser, closeE2eBrowser, assertE2eBrowsersClosed } from './tools/e2eNetGuard.mjs'

let fdTest = path.resolve('./test')
let rd = (rel) => fs.readFileSync(path.join(fdTest, rel), 'utf8')
//去註解(同 unit-e2ePortReserve): 區塊註解、整行註解、行尾註解(保留 'http://' 這類字串內之 //)
let stripComments = (src) => src.replace(/(^|\s)\/\*[\s\S]*?\*\//g, '$1').replace(/^\s*\/\/.*$/gm, '').replace(/([^:'"`\\])\/\/.*$/gm, '$1')

//經 dev server 首頁進場、改呼叫共用 gotoApp 之 e2e 檔與其呼叫次數(E2E-Z10 另走主選單, 同檔共 2 處)
const GOTO_APP_SITES = {
    'e2e-basemapzoom.test.mjs': 1,
    'e2e-displayorder.test.mjs': 1,
    'e2e-hover.test.mjs': 1,
    'e2e-labelsbar.test.mjs': 1, //範例頁一案; 其餘各案經 mountHost
    'e2e-model.test.mjs': 1,
    'e2e-numopts.test.mjs': 1,
    'e2e-opacity.test.mjs': 1,
    'e2e-popupresize.test.mjs': 1,
    'e2e-runtime.test.mjs': 1,
    'e2e-zoomrange.test.mjs': 2,
}

//以共用 mountHost 進場並掛載元件實例之 e2e 檔(gotoApp 與 waitBaseMapReady 由 tools/e2eMount.mjs 呼叫)
const MOUNT_HOST_SITES = ['e2e-attribution.test.mjs', 'e2e-attributionbar.test.mjs', 'e2e-basemapstyle.test.mjs', 'e2e-contextlost.test.mjs', 'e2e-optsync.test.mjs', 'e2e-ready.test.mjs']

//自掛 route('**/*') 中止全部外部請求者(不套 routeBaseMapLocal); 測試頁自給底圖而不經首頁者
const ABORT_ALL_SITES = ['e2e-diffpath.test.mjs', 'e2e-numopts.test.mjs', 'e2e-popupresize.test.mjs']
const OWN_PAGE_SITES = ['e2e-fileprotocol.test.mjs']
//於內建底圖(style 型, 圖層晚於首次 idle 加入)之頁面截圖或點擊者
const BASE_MAP_READY_SITES = ['tools/e2eMount.mjs', 'e2e-displayorder.test.mjs', 'e2e-hover.test.mjs', 'e2e-model.test.mjs', 'e2e-runtime.test.mjs']

let listE2eFiles = () => fs.readdirSync(fdTest).filter((f) => /^e2e-.*\.test\.mjs$/.test(f)).sort()
let countOf = (src, re) => (src.match(re) || []).length

describe('unit-e2eGoto', function() {

    it('G1 e2e 進場不以 networkidle 為載入條件(test/ 下全部 .mjs 之程式碼, 說明文字不計)', function() {
        let files = []
        let walk = (d) => {
            for (let e of fs.readdirSync(d, { withFileTypes: true })) {
                let fp = path.join(d, e.name)
                if (e.isDirectory()) {
                    if (e.name === '_tmp' || e.name === 'fixtures') continue
                    walk(fp)
                }
                else if (e.name.endsWith('.mjs') && e.name !== 'unit-e2eGoto.test.mjs') files.push(fp)
            }
        }
        walk(fdTest)
        assert.ok(files.length >= 20, `前提: 盤點到 test/ 之 .mjs 檔(實際 ${files.length})`)
        let hits = []
        for (let fp of files) {
            stripComments(fs.readFileSync(fp, 'utf8')).split(/\r?\n/).forEach((line, i) => {
                if (/networkidle/.test(line)) hits.push(`${path.relative(fdTest, fp)}: ${line.trim()}`)
            })
        }
        assert.deepStrictEqual(hits, [], 'G1: 程式碼中不得以 networkidle 為載入條件(首頁預設範例載入遠端底圖, 取決於外網)')
    })

    it('G2 首頁進場: 16 檔以共用 gotoApp(page)(其中 6 檔只經 mountHost)進場且不另寫 page.goto(baseUrl; 全部 e2e 之 page.goto(baseUrl 載入條件只可為 domcontentloaded', function() {
        for (let [f, n] of Object.entries(GOTO_APP_SITES)) {
            let code = stripComments(rd(f))
            assert.ok(/import \{[^}]*\bgotoApp\b[^}]*\} from '\.\/tools\/e2e-setup\.mjs'/.test(code), `G2: ${f} 須自 e2e-setup 匯入 gotoApp`)
            assert.strictEqual(countOf(code, /\bgotoApp\(page\)/g), n, `G2: ${f} 應呼叫 gotoApp(page) ${n} 次`)
            assert.strictEqual(countOf(code, /page\.goto\(baseUrl/g), 0, `G2: ${f} 不得另寫 page.goto(baseUrl(進場改走共用 gotoApp)`)
        }
        assert.strictEqual(countOf(stripComments(rd('tools/e2eMount.mjs')), /await gotoApp\(page\)/g), 1, 'G2: mountHost 以共用 gotoApp(page) 進場')
        for (let f of MOUNT_HOST_SITES) {
            let code = stripComments(rd(f))
            assert.ok(/import \{ mountHost\b[^}]*\} from '\.\/tools\/e2eMount\.mjs'/.test(code), `G2: ${f} 須自 e2eMount 匯入 mountHost`)
            assert.strictEqual(countOf(code, /page\.goto\(|\bgotoApp\(/g), 0, `G2: ${f} 不得另寫進場`)
        }
        //全部 e2e 檔(含 e2e-movestate、e2e-diffpath 既有之 inline 寫法): 凡 page.goto(baseUrl, 載入條件皆為 domcontentloaded
        let bad = []
        for (let f of listE2eFiles()) {
            stripComments(rd(f)).split(/\r?\n/).forEach((line) => {
                if (/page\.goto\(baseUrl/.test(line) && !/waitUntil:\s*'domcontentloaded'/.test(line)) bad.push(`${f}: ${line.trim()}`)
            })
        }
        assert.deepStrictEqual(bad, [], 'G2: page.goto(baseUrl 之載入條件只可為 domcontentloaded')
    })

    it('G3 gotoApp: 載入條件 domcontentloaded, 其後以 waitUntilExist 等 App 選單已渲染(可觀察狀態), 不用固定延時', function() {
        let src = stripComments(rd('tools/e2e-setup.mjs'))
        let m = /export async function gotoApp\(page\) \{([\s\S]*?)\n\}/.exec(src)
        assert.ok(m, 'G3: e2e-setup.mjs 須匯出 gotoApp(page)')
        let body = m[1]
        let iGoto = body.search(/page\.goto\(baseUrl,\s*\{\s*waitUntil:\s*'domcontentloaded'\s*\}\)/)
        let iWait = body.search(/waitUntilExist\(page,/)
        assert.ok(iGoto >= 0, 'G3: 須以 page.goto(baseUrl, { waitUntil: \'domcontentloaded\' }) 載入')
        assert.ok(iWait > iGoto, 'G3: 載入後須以 waitUntilExist 等就緒')
        assert.ok(/clsMainMenu-basic/.test(body) && /clsSubMenu-basic/.test(body), 'G3: 就緒條件為主選單與子選單項已渲染(App.vue)')
        assert.ok(!/waitForTimeout|setTimeout|sleep\(|delay\(/.test(body), 'G3: 就緒不得以固定延時代替')
        assert.ok(!/networkidle/.test(body), 'G3: 不得含 networkidle')
    })

    it('G4 e2e 不連外網: 每個瀏覽器情境先以 routeBaseMapLocal(ctx) 供應內建底圖與地形再註冊 routeCdnLocal(ctx); 內建底圖頁面之截圖或點擊前另等底圖圖層已加入', function() {
        let files = listE2eFiles()
        let stub = files.filter((f) => !ABORT_ALL_SITES.includes(f) && !OWN_PAGE_SITES.includes(f))
        assert.ok(stub.length >= 8, `前提: 盤點到套用之 e2e 檔(實際 ${stub.length})`)
        for (let f of stub) {
            let code = stripComments(rd(f))
            let nCtx = countOf(code, /\.newContext\(/g)
            assert.ok(nCtx > 0, `前提: ${f} 有建立瀏覽器情境`)
            assert.strictEqual(countOf(code, /await routeBaseMapLocal\(ctx\)[\s\S]{0,200}?await routeCdnLocal\(ctx\)/g), nCtx, `G4: ${f} 之每個情境(${nCtx} 個)須先 routeBaseMapLocal(ctx) 再 routeCdnLocal(ctx)`)
        }
        for (let f of ABORT_ALL_SITES) {
            assert.ok(/ctx\.route\('\*\*\/\*'/.test(stripComments(rd(f))), `G4: ${f} 須自掛 route('**/*') 中止外部請求`)
        }
        for (let f of BASE_MAP_READY_SITES) {
            assert.ok(/await waitBaseMapReady\(page/.test(stripComments(rd(f))), `G4: ${f} 於截圖或點擊前須等 waitBaseMapReady(page)`)
        }
        //行為守門之接線: 全部 e2e 檔皆以 closeE2eBrowser 於 afterEach 關閉, 不直接關閉(否則該案之斷言不執行); 記錄由唯一啟動點接上
        for (let f of files) {
            let code = stripComments(rd(f))
            assert.ok(/ afterEach\(async function\(\) \{\s*if \(browser\) await closeE2eBrowser\(browser\)\n/.test(code), `G4: ${f} 須於 afterEach 以 closeE2eBrowser(browser) 關閉瀏覽器`)
            assert.strictEqual(countOf(code, /\n {4}after\(assertE2eBrowsersClosed\)\n/g), 1, `G4: ${f} 須於檔末以 after(assertE2eBrowsersClosed) 斷言瀏覽器皆經上述關閉`)
            assert.strictEqual(countOf(code, /\.close\(/g), 0, `G4: ${f} 不得直接關閉瀏覽器或情境`)
        }
        assert.ok(/return guardBrowser\(await wpw\.launchChromium\(/.test(stripComments(rd('tools/e2eLaunch.mjs'))), 'G4: 啟動點須以 guardBrowser 記錄外部請求')
    })

    //G5、G6 之替身: 情境與頁面可註冊 route, send 模擬瀏覽器發出一個請求(先通知 request 事件, 再交最後註冊且網址相符之處理函數)
    //  WebSocket(ws、wss)只由頁面之 websocket 事件通知, 不經 request 事件與 route
    let passed = [] //放行(continue、fallback)所收到之選項
    let genBrowser = () => {
        let target = (o) => {
            let routes = []
            return Object.assign(o, { routes, route: async (match, handler) => routes.push([match, handler]) })
        }
        let b = { closed: 0, close: async () => b.closed++ }
        b.newContext = async () => {
            let ctx = target(new EventEmitter())
            ctx.newPage = async () => {
                let page = target(new EventEmitter())
                ctx.emit('page', page)
                page.send = async (url) => {
                    if (/^wss?:/.test(url)) return page.emit('websocket', { url: () => url })
                    let req = { url: () => url }
                    ctx.emit('request', req)
                    let hit = [...ctx.routes, ...page.routes].reverse().find(([m]) => m === '**/*' || url.startsWith(m))
                    let fetch = async (opt) => {
                        if (/down\.example/.test(url)) throw new Error('net::ERR_NAME_NOT_RESOLVED')
                        return { opt }
                    }
                    let pass = async (opt) => passed.push(opt)
                    if (hit) await hit[1]({ request: () => req, fulfill: async () => {}, abort: async () => {}, continue: pass, fallback: pass, fetch }, req)
                }
                return page
            }
            return ctx
        }
        return b
    }

    it('G5 行為守門: 放行、改送外部或未攔下之外部請求使 closeE2eBrowser 失敗並列出網址(不含查詢字串); 已回應、已中止、本機與不連網者不列; 皆會關閉瀏覽器', async function() {
        const URL_X = 'https://a.example/1.png'
        let run = async (setup, urls) => {
            let browser = guardBrowser(genBrowser())
            let ctx = await browser.newContext()
            let page = null
            await setup(ctx, async () => (page = await ctx.newPage()))
            if (!page) page = await ctx.newPage()
            for (let u of urls) await page.send(u)
            let err = null
            await closeE2eBrowser(browser, { timeout: 0 }).catch((e) => {
                err = e
            })
            assert.strictEqual(browser.closed, 1, 'G5: 斷言失敗時亦須關閉瀏覽器')
            return err ? err.actual : []
        }
        let by = (k) => (route) => route[k]()
        assert.deepStrictEqual(await run((ctx) => ctx.route('**/*', by('fulfill')), [URL_X]), [], '由替身回應')
        assert.deepStrictEqual(await run((ctx) => ctx.route('**/*', by('abort')), [URL_X]), [], '已中止')
        assert.deepStrictEqual(await run((ctx) => ctx.route('**/*', by('continue')), [`${URL_X}?k=1`, URL_X]), [URL_X, URL_X], '放行')
        assert.deepStrictEqual(await run(async () => {}, [URL_X, 'http://b.example/']), [URL_X, 'http://b.example/'], '無替身攔下')
        //WebSocket: 不經 route, 中止全部請求者亦攔不到
        assert.deepStrictEqual(await run((ctx) => ctx.route('**/*', by('abort')), [URL_X, 'wss://a.example/ws?k=1', 'ws://b.example/']), ['wss://a.example/ws', 'ws://b.example/'], '外部 WebSocket')
        //route.fetch(): 向外取回後再 fulfill 亦列; 改取本機網址者不列; 本機請求改取外部者列; 選項與回傳原樣轉交
        let got = []
        let viaFetch = (opt) => async (route) => {
            got.push(await route.fetch(opt))
            await route.fulfill()
        }
        assert.deepStrictEqual(await run((ctx) => ctx.route('**/*', viaFetch()), [`${URL_X}?k=1`]), [URL_X], 'route.fetch() 向外取回')
        assert.deepStrictEqual(await run((ctx) => ctx.route('**/*', viaFetch({ url: 'http://127.0.0.1:8080/a' })), [URL_X]), [], 'route.fetch() 改取本機')
        assert.deepStrictEqual(await run((ctx, newPage) => newPage().then((page) => page.route('**/*', viaFetch({ url: URL_X, method: 'HEAD' }))), ['http://127.0.0.1:8080/a']), [URL_X], 'route.fetch() 自本機改取外部')
        assert.deepStrictEqual(got.map((v) => v.opt), [{}, { url: 'http://127.0.0.1:8080/a' }, { url: URL_X, method: 'HEAD' }])
        //向外取回失敗後改以中止處置: 請求已送出, 仍列
        assert.deepStrictEqual(await run((ctx) => ctx.route('**/*', async (route) => {
            try {
                await route.fulfill({ response: await route.fetch() })
            }
            catch (err) {
                await route.abort()
            }
        }), ['https://down.example/a?k=1']), ['https://down.example/a'], 'route.fetch() 失敗')
        //continue、fallback: 選項把請求改送外部者列入; 改送本機或只改其他選項之本機請求不列; 選項原樣轉交
        for (let k of ['continue', 'fallback']) {
            passed.length = 0
            let via = (opt) => run((ctx) => ctx.route('**/*', (route) => route[k](opt)), ['http://127.0.0.1:8080/a'])
            assert.deepStrictEqual(await via({ url: `${URL_X}?k=1`, method: 'HEAD' }), [URL_X], `${k} 改送外部`)
            assert.deepStrictEqual(await via({ url: 'http://127.0.0.1:8080/b' }), [], `${k} 改送本機`)
            assert.deepStrictEqual(await via({ method: 'HEAD' }), [], `${k} 未改網址`)
            assert.deepStrictEqual(await via(), [], `${k} 無選項`)
            assert.deepStrictEqual(passed, [{ url: `${URL_X}?k=1`, method: 'HEAD' }, { url: 'http://127.0.0.1:8080/b' }, { method: 'HEAD' }, {}])
        }
        //第二個以後之頁面亦受監看
        assert.deepStrictEqual(await run(async (ctx, newPage) => {
            await newPage()
            await newPage()
        }, ['wss://a.example/p2']), ['wss://a.example/p2'], '第二個頁面之 WebSocket')
        assert.deepStrictEqual(await run(async () => {}, ['http://127.0.0.1:8080/a', 'ws://localhost:8080/ws', 'data:image/png;base64,AA', 'blob:http://127.0.0.1:8080/x', 'file:///C:/a.html', 'about:blank']), [], '本機與不連網')
        //只攔下部分網址: 其餘列出; 頁面自掛之 route 亦計入
        assert.deepStrictEqual(await run(async (ctx, newPage) => {
            await ctx.route('https://a.example/', by('fulfill'))
            let page = await newPage()
            await page.route('https://b.example/', by('abort'))
        }, [URL_X, 'https://b.example/', 'https://c.example/']), ['https://c.example/'], '部分攔下')
    })

    it('G6 檔末守門: 未經 closeE2eBrowser 關閉之瀏覽器使 assertE2eBrowsersClosed 失敗並一併關閉; 皆經者通過; 斷言失敗者亦算已經; 前一檔之遺漏不計入次一檔', async function() {
        let launch = () => guardBrowser(genBrowser())
        let end = () => assertE2eBrowsersClosed().then(() => 0, (err) => err.actual)
        assert.strictEqual(await end(), 0, 'G6: 沒有啟動者通過')
        let bs = [launch(), launch(), launch()]
        await closeE2eBrowser(bs[0])
        await bs[1].close() //以他法關閉者未斷言其外部請求
        assert.strictEqual(await end(), 2, 'G6: 遺漏者之個數')
        assert.deepStrictEqual(bs.map((b) => b.closed), [1, 2, 1], 'G6: 遺漏者一併關閉, 不留瀏覽器行程')
        assert.strictEqual(await end(), 0, 'G6: 前一檔之遺漏不計入次一檔')
        let b = launch()
        let page = await (await b.newContext()).newPage()
        await page.send('https://a.example/')
        await assert.rejects(closeE2eBrowser(b, { timeout: 0 }))
        assert.strictEqual(await end(), 0, 'G6: 已經斷言(不論成敗)者不再計')
        await assert.rejects(closeE2eBrowser(b), /須經 launchE2eBrowser 啟動/)
    })
})
