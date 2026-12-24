// e2e 啟動點之真路徑(規則帳本 R20; 排程第 442 項; R-PW-WIRING「至少一案走真路徑」): 經 w-playwright 實際啟動 headless shell 一次並關閉。
//
// 只啟動 headless shell(無頭、不給通道與執行檔): 不啟動真 Chrome／Edge／完整 Chromium, 不觸發 w-playwright 之登入守門讀取。
// 替身只記錄 w-playwright 合併後之選項, 再以 next() 走真 Playwright, 故同時證明「替身確被呼叫」與「真路徑可啟動」。
// 取得(排程第 632 項): 子行程之真啟動不自動安裝(autoInstall: false), 故本檔第一個 before 先經真路徑之 ensureE2eBrowser() 取得受管瀏覽器(缺檔時於此下載安裝,
//   時限為安裝預算; 同一 mocha 行程只做一次, 之後各 e2e 檔之呼叫為記憶命中); EL-05b 驗其真路徑之回傳與記憶。
// EL-07 於本行程以啟動點另啟動一次, 核對外部請求守門(tools/e2eNetGuard.mjs)所依賴之真瀏覽器事件形狀; 名稱解析於瀏覽器端一律失敗, 向外取回者改指本機, 不連外網。
// 跑法: npx mocha test/api-e2eLaunch.test.mjs --timeout 180000
import http from 'http'
import path from 'path'
import assert from 'assert'
import { spawnSync } from 'child_process'
import { fileURLToPath } from 'url'
import launchE2eBrowser, { ensureE2eBrowser, PW_INSTALL_BUDGET_MS } from './tools/e2eLaunch.mjs'
import { closeE2eBrowser, assertE2eBrowsersClosed } from './tools/e2eNetGuard.mjs'

const A = assert.strict
const fdTest = path.dirname(fileURLToPath(import.meta.url))
const projRoot = path.join(fdTest, '..')
const CHILD = path.join(fdTest, 'tools', 'e2eLaunchChild.mjs')

describe('api-e2eLaunch', function() {
    this.timeout(180000)

    before(async function() {
        //首次取得受管瀏覽器(缺檔時於此下載安裝, 時限對齊安裝預算; 排程第 632 項); 其後子行程之真啟動只用已備妥者
        this.timeout(PW_INSTALL_BUDGET_MS + 60000)
        await ensureE2eBrowser()
    })
    after(assertE2eBrowsersClosed)

    it('EL-05b 取得之真路徑: ensureE2eBrowser() 以 w-playwright 之 ensureChromium 備妥 headless shell, 回傳 { kind } 且同行程重複呼叫為同一個 Promise(記憶)', async function() {
        //spec 句: 取得集中於共用工具, 同一 Node 行程只做一次(接縫不用替身: 此處走真 wpw.ensureChromium)
        let p1 = ensureE2eBrowser()
        let p2 = ensureE2eBrowser()
        A.equal(p1, p2, '同行程之重複呼叫須回傳同一個 Promise')
        let r = await p1
        A.equal(r.kind, 'headless-shell')
    })

    it('EL-05 真路徑: 啟動點經 w-playwright(替身被呼叫 1 次, 含守門選項)並真的啟動 headless shell、取得版本、關閉', function() {
        //spec 句: 接縫至少一案不用替身(此處替身只記錄, 以 next() 走真 Playwright)
        let env = { ...process.env }
        for (let k of ['PWDEBUG', 'SELENIUM_REMOTE_URL', 'SELENIUM_REMOTE_CAPABILITIES']) {
            delete env[k]
        }
        let r = spawnSync(process.execPath, [CHILD, 'real'], { cwd: projRoot, env, encoding: 'utf8', windowsHide: true, timeout: 150000 })
        let line = String(r.stdout || '').split(/\r?\n/).reverse().find((s) => s.startsWith('RESULT:'))
        if (!line) {
            throw new Error(`子行程未回報結果 status=${r.status} stderr=${String(r.stderr || '').slice(-1500)}`)
        }
        let out = JSON.parse(line.slice('RESULT:'.length))
        A.equal(out.calls, 1)
        let args = out.seen[0].args
        A.match(args[args.length - 1], /^--disable-features=.*AutofillAiWalletPrivatePasses/)
        A.equal(out.seen[0].channelUndefined && out.seen[0].executablePathUndefined, true)
        A.match(out.version, /^\d+\.\d+/)
    })

    it('EL-07 外部請求守門於真瀏覽器: 頁面之外部 WebSocket、route.fetch() 向外取回者與以 continue、fallback 改送外部者使關閉時之斷言失敗; 本機之 WebSocket 與改取本機者不列', async function() {
        //spec 句: 規則帳本 R22 第 6 點之行為守門(unit-e2eGoto G5 之替身須與此相同)
        let servers = []
        let listen = async (ip, body) => {
            let server = http.createServer((req, res) => res.end(body))
            servers.push(server)
            await new Promise((resolve) => server.listen({ port: 0, host: ip }, resolve)) //埠由系統指派
            return `${ip}:${server.address().port}`
        }
        let run = async (act) => { //開本機頁面後執行 act, 回傳期間之事件(末項為關閉時之斷言結果)與 act 之結果
            let host = `127.0.0.1:${servers[0].address().port}`
            let browser = await launchE2eBrowser({ headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE 127.0.0.2'] })
            let events = []
            let bodies = []
            try {
                let ctx = await browser.newContext()
                ctx.on('request', (req) => events.push(['request', req.url()]))
                let page = await ctx.newPage()
                page.on('websocket', (ws) => events.push(['websocket', ws.url()]))
                await page.goto(`http://${host}/`)
                events.length = 0
                bodies.push(await act(page))
            }
            finally {
                await closeE2eBrowser(browser).catch((err) => events.push(['未處置', ...err.actual]))
            }
            return [events, ...bodies]
        }
        //頁內開 WebSocket 並等其結束(名稱解析失敗或對方不是 WebSocket 伺服器)
        let ws = (url) => (page) => page.evaluate((u) => new Promise((resolve) => {
            new WebSocket(u).onclose = () => resolve('closed')
        }), url)
        //以 route 攔下頁面之請求, 以 route.fetch() 取回後回應
        let viaFetch = (url, opt) => async (page) => {
            await page.route('**/data*', async (route) => route.fulfill({ response: await route.fetch(opt), headers: { 'access-control-allow-origin': '*' } }))
            return await page.evaluate((u) => fetch(u).then((r) => r.text()), url)
        }
        try {
            let host = await listen('127.0.0.1', 'ok')
            A.deepEqual(await run(ws('wss://a.example/ws?k=1')), [[['websocket', 'wss://a.example/ws?k=1'], ['未處置', 'wss://a.example/ws']], 'closed'])
            A.deepEqual(await run(ws(`ws://${host}/ws`)), [[['websocket', `ws://${host}/ws`]], 'closed'])
            A.deepEqual(await run(viaFetch('https://a.example/data', { url: `http://${host}/x` })), [[['request', 'https://a.example/data']], 'ok'])
            //向外取回: 目標主機為本機之另一名稱(非 127.0.0.1、localhost, 守門視為外部), 實際仍只到本機
            let alias = `http://${await listen('127.0.0.2', 'ok2')}/data`
            A.deepEqual(await run(viaFetch(`http://${host}/data`, { url: alias })), [[['request', `http://${host}/data`], ['未處置', alias]], 'ok2'])
            //以選項改送外部: 請求確實送到該主機
            for (let k of ['continue', 'fallback']) {
                let via = async (page) => {
                    await page.route('**/data*', (route) => route[k]({ url: alias }))
                    return await page.evaluate((u) => fetch(u).then((r) => r.text()), `http://${host}/data`)
                }
                A.deepEqual(await run(via), [[['request', `http://${host}/data`], ['未處置', alias]], 'ok2'], k)
            }
        }
        finally {
            for (let server of servers) {
                server.closeAllConnections()
                await new Promise((resolve) => server.close(resolve))
            }
        }
    })
})
