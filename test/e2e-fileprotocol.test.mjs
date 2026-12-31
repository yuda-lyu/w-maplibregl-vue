// e2e: 以 file:// 直接開啟之頁面(於檔案總管雙擊 html)與不透明來源(sandbox iframe)須能載入 maplibre worker 並繪出點位與面板(規則帳本 R17, Gitea #46)
//
// 目的: 本套件以 module Blob 供 worker, maplibre 於 file:// 判為跨來源而以 module worker 載入 Blob, 不透明來源(sandbox iframe)亦以 module worker 載入 Blob,
//   Chromium 皆載入失敗('Worker failed to load', 建構子不丟錯、失敗於非同步 error 事件), 點位(GeoJSON, 須經 worker)與面板皆不顯示, 底圖照常(1.0.5 正常)。
//   修正後該等環境改供 classic 版 worker(Blob URL 加 '#.cjs', src/js/maplibreWorker.mjs), 結果須與 http 相同; http(s) 路徑不變(仍為 module Blob)。
//   本測試同時釘住 maplibreWorker.mjs 所依賴之 maplibre 內部判斷(僅 '.cjs' 結尾走 classic): maplibre-gl 升版改了判斷時, F1、F3～F7 即紅。
//
// 須測當前 src 之產物, 不得靜默測到過期之 dist: before 把 src、toolg/gDistRollupComps.mjs(script.txt 之建置列)、package.json 複製到 test/_tmp/e2e-fileprotocol/(副本),
//   以該夾為 cwd 執行 node toolg/gDistRollupComps.mjs, 產物為副本之 dist(test/_tmp/e2e-fileprotocol/dist), 不讀 ./dist; 建置選項只在 toolg 腳本內, 測試不另寫; after 刪除該夾(含 dist)。
//   內嵌 worker(src/js/maplibreWorkerInline.mjs)須已由 toolg/gDistRollupWorkerFuncs.mjs 產製(unit-workerClassic U47 檢查其與切分規則同步, unit-workerBuild U54 檢查其與重跑產製腳本之結果一致)。
//
// 真實 user path(3 步):
//   1. 開啟頁面(file://: 於檔案總管雙擊 test/fixtures/fileProtocol.html; 頁面以相對路徑載入本機 vue 與上述 umd)
//   2. 等地圖首次完成(idle)
//   3. 看到點位(地圖上 3 個點)與面板(圖層面板之點組名稱、底圖面板之底圖名稱)
//   (act 為「開啟頁面」, F7 另按一次頁面之重新掛載鈕; 斷言走使用者可觀察之結果: 點位出現在畫面、面板文字可見、無 worker 載入錯誤)
//
// 重要流程(spec bullets):
//   - E2E-F1 file:// 開啟: 無 'Worker failed to load'; 地圖 idle; 3 個點位繪出(地圖上 Point 圖徵 3 個且畫面上有點位色); 面板列出點組名稱 'pts A' 與底圖名稱 'base red'; worker 為 classic
//   - E2E-F2 http 開啟(對照, 現行路徑不變): 同上結果; worker 為 module 且來自 blob:
//   - E2E-F3 sandbox iframe(src, 不透明來源〔window.origin 為 'null'〕但 location.origin 仍為該頁來源、protocol 為 http:): 同 F1 結果; worker 為 classic
//   - E2E-F4 sandbox iframe(srcdoc, location.origin 為 'null'、protocol 為 about:): 同 F3
//   - E2E-F5 file:// 且頁面自帶 CSP(worker-src blob:; connect-src 'self', 不放行 data:): 同 F1 結果(README 之 CSP 需求只有 worker-src blob:)
//   - E2E-F6 sandbox iframe(src)且頁面自帶同一 CSP: 同 F3 結果
//   - E2E-F7 file:// 開啟後移除地圖再重新掛載(單頁應用切換畫面): worker 重新建立(所供之 worker URL 仍有效), 結果同 F1
//   - E2E-F8 樣式檔網址暫時回應 200 而內容為網頁(只帶 Last-Modified, 瀏覽器會快取): 恢復後自動再試即出現(規則帳本 R22〈樣式檔之下載與恢復〉: 曾失敗之網址其後越過瀏覽器快取)
//   - E2E-F9 同上, 於恢復後切到另一底圖再切回: 出現
//   - E2E-F10 樣式檔已開始回應而本體一直未傳完: 滿 30 秒即中止連線並警告, 其後自動再試即出現
//   - E2E-F11 圖示來源各異之底圖 A、B、C: 切到 B(再切到 C)而其圖示檔較慢, 即切回 A: 較晚到達者不蓋掉 A 之圖示, 地圖內與畫面上皆為 A 之圖示(R22: 設定圖示來源前先中止前一份未完成之載入)
//   - E2E-F12 A 可見時勾選內容無法套用且自帶字型與圖示來源之疊加層: 首次與自動再試皆不請求其圖示檔, 圖示仍為 A 所有且未重載; 字型來源還原為沒有
//   - E2E-F13 引擎守門: 進行中之圖示載入可由 map.style._spriteRequest 中止, map.style.setSprite 於完成時通知(中止者給錯誤); 兩者為 src/js/baseMapStyles.mjs 之 setBaseMapSprite 所依之內部介面, maplibre-gl 升版後改變時本案即紅
//   - E2E-F14 使用端以 getMapObject().addSprite 自行加入之圖示仍在載入時, 預設底圖之樣式檔才到達、其後又改選底圖: 使用端之圖示照常出現
//   - E2E-F15 B 之圖示檔已下載完而瀏覽器解碼中時切回 A(中止不及): 解碼完成後仍為 A 之圖示
//   - E2E-F16 連續切換兩份後於圖示載入途中銷毀: 兩份之請求皆中止
//   - E2E-F17 圖示檔下載途中清空底圖清單、關閉最後一份可見之 style 型底圖: 該請求中止且主控台無錯誤, 使用端自行加入之圖示不受影響; 尚有其他可見者不中止; 再顯示時重新載入(R22)
//   - E2E-F18 載入兩個 dist 檔(w-maplibregl-vue、w-maplibregl-vue-model)之頁面(test/fixtures/modelSets.html): 三維模型顯示且點得到, 以背景執行緒計算(規則帳本 R33)
//   - E2E-F19 同上而頁面之 CSP 不許任何 worker: 模型改於主執行緒計算, 仍顯示且點得到, 說明一次
//   - E2E-F20 頁面以 window['w-maplibregl-vue'].maplibregl 註冊自訂協定供應圖磚: 底圖出現(README〈取得地圖引擎〉: 與元件所用者為同一份引擎)
//   F8 至 F17 以真 HTTP 伺服器(tools/styleServer.mjs; 127.0.0.1, 埠由系統指派)供應頁面(test/fixtures/styleCache.html)與樣式檔, 不掛任何 route: 掛了 route 之情境瀏覽器停用 HTTP 快取, 測不到快取之作用
//   F5、F6 之 CSP(connect-src 'self')同時擋下本測試頁之 data: 底圖圖磚(底圖僅見灰底), 故兩案只斷言 worker、點位與面板
//
// F2 至 F6 之 http 與 sandbox 以 context.route 於瀏覽器內供應(來源為虛擬之 127.0.0.1:8195, 不開 port、不連外); file:// 為真實檔案路徑。
// 標準圖政策: 依規則帳本〈e2e 映射〉無跨 run 標準圖(語意斷言 + 畫面取樣)。每個 it() 各自 new browser。
import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { fileURLToPath, pathToFileURL } from 'url'
import { PNG } from 'pngjs'
import launchE2eBrowser, { ensureE2eBrowser, PW_INSTALL_BUDGET_MS } from './tools/e2eLaunch.mjs'
import { closeE2eBrowser, assertE2eBrowsersClosed } from './tools/e2eNetGuard.mjs'
import { waitColor, TILE_COLOR } from './tools/e2eBaseMapLocal.mjs'
import { startStyleServer } from './tools/styleServer.mjs'
import { copyToCopy, runNodeInCopy } from './tools/toolgCopy.mjs'

//以模組位置定位(不依執行目錄)
let ROOT = fileURLToPath(new URL('../', import.meta.url))
let DIR_TMP = path.join(ROOT, 'test', '_tmp', 'e2e-fileprotocol')
let DIR_DIST = path.join(DIR_TMP, 'dist')
let FP_PAGE = path.join(ROOT, 'test', 'fixtures', 'fileProtocol.html')

//虛擬 http 來源(由 context.route 攔截供應, 不開 port)
let ORIGIN = 'http://127.0.0.1:8195'
let PATH_PAGE = '/test/fixtures/fileProtocol.html'
let PATH_SANDBOX_SRC = '/test/fixtures/sandboxSrc.html'
let PATH_SANDBOX_SRCDOC = '/test/fixtures/sandboxSrcdoc.html'
let PATH_PAGE_CSP = '/test/fixtures/fileProtocolCsp.html'
let PATH_SANDBOX_CSP = '/test/fixtures/sandboxCsp.html'

//使用端頁面自帶之 CSP: 只放行 worker-src blob:, connect-src 不含 data:
let CSP = `worker-src blob:; connect-src 'self'`

//測試頁原文加上 CSP meta(須在任何 script 之前)
let pageWithCsp = (s) => {
    let t = s.replace('<meta charset="utf-8">', `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${CSP}">`)
    assert.notStrictEqual(t, s, '須已插入 CSP meta')
    return t
}

let MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8' }

//供 route 取檔之白名單(測試頁、本機 vue、本測試建置之 umd)
let isServable = (pathname) => pathname === PATH_PAGE || pathname === '/node_modules/vue/dist/vue.min.js' || pathname === '/test/_tmp/e2e-fileprotocol/dist/w-maplibregl-vue.umd.js'

let escapeAttr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;')

let sandboxHtml = (frameAttrs) => `<!DOCTYPE html><html><head><meta charset="utf-8"><title>sandbox parent</title></head><body style="margin:0;"><iframe id="f" sandbox="allow-scripts" style="width:920px;height:620px;border:0;" ${frameAttrs}></iframe></body></html>`

//以 context.route 供應虛擬 http 來源之頁面: 測試頁、sandbox 外層頁(src 與 srcdoc 兩種)與其所需之 js
async function serveVirtualHttp(ctx) {
    await ctx.route(`${ORIGIN}/**`, async (route) => {
        let pathname = new URL(route.request().url()).pathname
        if (pathname === PATH_SANDBOX_SRC) {
            return route.fulfill({ status: 200, contentType: MIME['.html'], body: sandboxHtml('src="fileProtocol.html"') })
        }
        if (pathname === PATH_SANDBOX_SRCDOC) {
            //srcdoc 之相對路徑以外層頁(本 URL)為基準, 故內容與 fileProtocol.html 相同
            return route.fulfill({ status: 200, contentType: MIME['.html'], body: sandboxHtml(`srcdoc="${escapeAttr(fs.readFileSync(FP_PAGE, 'utf8'))}"`) })
        }
        if (pathname === PATH_SANDBOX_CSP) {
            return route.fulfill({ status: 200, contentType: MIME['.html'], body: sandboxHtml('src="fileProtocolCsp.html"') })
        }
        if (pathname === PATH_PAGE_CSP) {
            return route.fulfill({ status: 200, contentType: MIME['.html'], body: pageWithCsp(fs.readFileSync(FP_PAGE, 'utf8')) })
        }
        if (!isServable(pathname)) {
            return route.fulfill({ status: 404, body: 'not found' })
        }
        let body = fs.readFileSync(path.join(ROOT, pathname))
        return route.fulfill({ status: 200, contentType: MIME[path.extname(pathname)] || 'application/octet-stream', body })
    })
}

//記錄頁面(含 iframe)內所有 new Worker(url, options)之 URL 開頭與 type(只讀觀察, 不改行為)
let recordWorkers = () => {
    let W = window.Worker
    window.__workers = []
    window.Worker = new Proxy(W, {
        construct(target, args) {
            window.__workers.push({ url: String(args[0]).slice(0, 12), type: (args[1] && args[1].type) || 'classic' })
            return Reflect.construct(target, args)
        },
    })
}

//點位色(pointSets fillColor #2196f3)之像素數: 取地圖左上 900x600 區內三個點位中心附近(zoom 10, 每度約 1456px: p1 中心、p2 偏右上 44x29、p3 偏左下 44x29)
function countPointPixels(buf) {
    let png = PNG.sync.read(buf)
    let centers = [[450, 300], [494, 271], [406, 329]]
    return centers.map(([cx, cy]) => {
        let n = 0
        for (let y = cy - 12; y <= cy + 12; y++) {
            for (let x = cx - 12; x <= cx + 12; x++) {
                let i = (y * png.width + x) * 4
                let r = png.data[i]
                let g = png.data[i + 1]
                let b = png.data[i + 2]
                //藍(#2196f3 = 33,150,243)而非底圖紅(220,40,40)
                if (b > 200 && r < 90 && g > 110 && g < 190) n++
            }
        }
        return n
    })
}

describe('e2e-fileprotocol', function() {
    this.timeout(180000)

    before(async function() {
        //首次取得受管瀏覽器(缺檔時於此下載安裝, 時限對齊安裝預算; 排程第 632 項); 其後各案之 launchE2eBrowser 只用已備妥者
        this.timeout(PW_INSTALL_BUDGET_MS + 60000)
        await ensureE2eBrowser()
    })

    before(async function() {
        this.timeout(300000)

        //自 src 建置當前產物: 副本夾(清空後寫入)內以 cwd 執行發布列之建置腳本, 不讀 ./dist
        fs.rmSync(DIR_TMP, { recursive: true, force: true })
        fs.mkdirSync(DIR_TMP, { recursive: true })
        copyToCopy(ROOT, DIR_TMP, ['src', 'toolg/gDistRollupComps.mjs', 'package.json'])
        let r = await runNodeInCopy(DIR_TMP, ['toolg/gDistRollupComps.mjs'])
        assert.strictEqual(r.code, 0, `建置腳本須成功離開(實得 ${r.code}): ${(r.stdout + r.stderr).slice(-1500)}`)

        //建置選項只在 toolg 腳本內, 故產物之各項由此驗(腳本選項被改壞時此處即紅): 產物與 sourcemap 存在、檔名為 kebabCase、全域匯出名、banner、無 external
        let fpUmd = path.join(DIR_DIST, 'w-maplibregl-vue.umd.js')
        assert.ok(fs.existsSync(fpUmd), `須已自 src 建置 ${fpUmd}(format umd、nameDistType kebabCase)`)
        assert.ok(fs.existsSync(fpUmd + '.map'), '須有 sourcemap')
        let code = fs.readFileSync(fpUmd, 'utf8')
        let head = code.slice(0, 1200)
        let ver = JSON.parse(fs.readFileSync(path.join(DIR_TMP, 'package.json'), 'utf8')).version
        assert.ok(head.indexOf(`w-maplibregl-vue v${ver}`) >= 0, `banner 須含 w-maplibregl-vue v${ver}`)
        //三維模型之引擎為另一個檔, three 只在該檔(規則帳本 R33)
        let codeModel = fs.readFileSync(path.join(DIR_DIST, 'w-maplibregl-vue-model.umd.js'), 'utf8')
        assert.ok(/\["w-maplibregl-vue-model"\]=\w\(\)/.test(codeModel.slice(0, 1200)), '引擎之 umd 須以全域名 w-maplibregl-vue-model 匯出')
        assert.deepStrictEqual([code, codeModel].map((s) => s.includes('WebGLRenderer')), [false, true], '元件本體不得含 three')
        assert.ok(/\["w-maplibregl-vue"\]=\w\(\)/.test(head), 'umd 須以全域名 w-maplibregl-vue 匯出(測試頁取 window[\'w-maplibregl-vue\'])')
        assert.ok(/module\.exports=\w\(\):"function"==typeof define&&define\.amd\?define\(\w\)/.test(head), 'umd 不得有 external(define 與 module.exports 皆無相依參數)')
    })
    after(function() {
        fs.rmSync(DIR_TMP, { recursive: true, force: true })
        assert.ok(!fs.existsSync(DIR_TMP), '測試專用夾須已刪除')
        try {
            fs.rmdirSync(path.dirname(DIR_TMP)) //test/_tmp 若為本測試建立且已空則一併移除(非空則保留, 其他測試之臨時夾不動)
        }
        catch (err) { /* 非空或不存在 */ }
    })

    let browser = null
    let ctx = null
    let page = null
    let errs = null
    beforeEach(async function() {
        browser = await launchE2eBrowser({ headless: true })
        ctx = await browser.newContext({ viewport: { width: 1000, height: 700 } })
        await ctx.addInitScript(recordWorkers)
        page = await ctx.newPage()
        errs = []
        page.on('console', (m) => {
            if (m.type() === 'error') errs.push(m.text())
        })
        page.on('pageerror', (e) => errs.push(String(e.message)))
    })
    afterEach(async function() {
        if (browser) await closeE2eBrowser(browser)
        browser = null
        ctx = null
        page = null
    })
    after(assertE2eBrowsersClosed)

    //共同斷言: frame(主頁面或 iframe)內之地圖已 idle、3 個點位繪出且畫面上有點位色、面板可見、無 worker 載入錯誤; 回傳 worker 記錄
    let assertMapShown = async (frame, shot) => {
        //2. 等地圖首次 idle(頁面於 idle 或 20 秒後寫入 window.__e2e)
        await frame.waitForFunction(() => window.__e2e && window.__e2e.done === true, null, { timeout: 60000 })
        let r = await frame.evaluate(() => window.__e2e)

        //3. spec: 無 worker 載入失敗; 地圖 idle; 3 個點位皆繪出; 面板列出點組與底圖名稱(面板於首次 idle 後才渲染, 以 locator 等其可見)
        assert.deepStrictEqual(errs.filter((e) => e.indexOf('Worker failed to load') >= 0), [], '不得出現 worker 載入失敗')
        assert.strictEqual(r.idle, true, '地圖須於逾時前 idle')
        assert.strictEqual(r.points, 3, '3 個點位皆繪出')
        await frame.getByText('pts A', { exact: true }).waitFor({ state: 'visible', timeout: 15000 }) //圖層面板列出點組名稱
        await frame.getByText('base red', { exact: true }).waitFor({ state: 'visible', timeout: 15000 }) //底圖面板列出底圖名稱

        //畫面上三個點位位置皆有點位色(使用者看到點)
        let counts = countPointPixels(await shot())
        for (let i = 0; i < counts.length; i++) {
            assert.ok(counts[i] > 20, `點位 p${i + 1} 附近應有點位色像素(實得 ${counts[i]})`)
        }
        return await frame.evaluate(() => window.__workers)
    }

    it('E2E-F1 以 file:// 開啟: worker 載入成功, 點位與面板皆顯示(classic worker)', async function() {
        //1. 以 file:// 開啟測試頁
        await page.goto(pathToFileURL(FP_PAGE).href, { waitUntil: 'load' })
        assert.strictEqual(await page.evaluate(() => location.protocol), 'file:', '須為 file:// 頁面')

        let workers = await assertMapShown(page.mainFrame(), () => page.screenshot())

        //經 classic 載入(本套件交付 classic 版之 Blob URL); module 者即為失效之舊路徑
        assert.ok(workers.length > 0, '須建立 worker')
        assert.deepStrictEqual([...new Set(workers.map((w) => w.type))], ['classic'], 'file:// 須以 classic worker 載入')
    })

    it('E2E-F2 以 http 開啟(對照): 結果相同, 且仍為 module Blob worker(現行路徑不變)', async function() {
        await serveVirtualHttp(ctx)
        await page.goto(ORIGIN + PATH_PAGE, { waitUntil: 'load' })
        assert.strictEqual(await page.evaluate(() => location.origin), ORIGIN, '須為 http 來源')

        let workers = await assertMapShown(page.mainFrame(), () => page.screenshot())

        assert.ok(workers.length > 0, '須建立 worker')
        assert.deepStrictEqual([...new Set(workers.map((w) => w.type))], ['module'], 'http 須維持 module worker')
        assert.deepStrictEqual([...new Set(workers.map((w) => w.url.slice(0, 5)))], ['blob:'], 'http 須維持 Blob URL')
    })

    //sandbox iframe(allow-scripts, 無 allow-same-origin)為不透明來源: window.origin 為 'null'
    //(src 載入時 location.origin 仍為該 URL 之來源, srcdoc 時為 'null'; 故判斷不能用 location.origin, 見 src/js/maplibreWorker.mjs)
    for (let [name, pathParent, expectedProtocol, expectedLocationOrigin] of [
        ['E2E-F3 sandbox iframe(src, protocol http:)', PATH_SANDBOX_SRC, 'http:', ORIGIN],
        ['E2E-F4 sandbox iframe(srcdoc, protocol about:)', PATH_SANDBOX_SRCDOC, 'about:', 'null'],
    ]) {
        it(`${name}: 不透明來源下 worker 載入成功, 點位與面板皆顯示(classic worker)`, async function() {
            await serveVirtualHttp(ctx)
            await page.goto(ORIGIN + pathParent, { waitUntil: 'load' })
            let frame = await (await page.locator('iframe#f').elementHandle()).contentFrame()
            assert.deepStrictEqual(await frame.evaluate(() => [window.origin, location.origin, location.protocol]), ['null', expectedLocationOrigin, expectedProtocol], '須為不透明來源')

            let workers = await assertMapShown(frame, () => page.locator('iframe#f').screenshot())

            //module 者即為失效之舊路徑; URL 形式不斷言(行為由 F5、F6 之 CSP 案釘住)
            assert.ok(workers.length > 0, '須建立 worker')
            assert.deepStrictEqual([...new Set(workers.map((w) => w.type))], ['classic'], '不透明來源須以 classic worker 載入')
        })
    }

    //頁面之 CSP 是否確實生效: 以 data: URL 建 worker 應被 worker-src 擋下(防 CSP meta 未套用而 F5、F6 空跑)
    let assertCspInForce = async (frame) => {
        let directive = await frame.evaluate(() => new Promise((resolve) => {
            document.addEventListener('securitypolicyviolation', (e) => resolve(e.effectiveDirective), { once: true })
            setTimeout(() => resolve(''), 5000)
            try {
                new Worker('data:text/javascript,')
            }
            catch (err) { /* 依瀏覽器可能同步拋錯, 仍以違規事件判定 */ }
        }))
        assert.strictEqual(directive, 'worker-src', '頁面之 CSP 須生效')
    }

    it('E2E-F5 以 file:// 開啟且頁面自帶 CSP(只放行 worker-src blob:): worker 載入成功, 點位與面板皆顯示', async function() {
        //測試頁副本置於測試專用夾(相對路徑基準改為該夾), 加上 CSP meta
        let fp = path.join(DIR_TMP, 'fileProtocolCsp.html')
        let s = fs.readFileSync(FP_PAGE, 'utf8')
        let t = s.replace('../../node_modules/vue/dist/vue.min.js', '../../../node_modules/vue/dist/vue.min.js').replace('../_tmp/e2e-fileprotocol/dist/', 'dist/')
        assert.ok(t.indexOf('../../../node_modules/vue/') >= 0 && t.indexOf('src="dist/w-maplibregl-vue.umd.js"') >= 0, '須已改寫相對路徑')
        fs.writeFileSync(fp, pageWithCsp(t), 'utf8')

        //1. 以 file:// 開啟
        await page.goto(pathToFileURL(fp).href, { waitUntil: 'load' })
        assert.strictEqual(await page.evaluate(() => location.protocol), 'file:', '須為 file:// 頁面')

        let workers = await assertMapShown(page.mainFrame(), () => page.screenshot())
        assert.deepStrictEqual([...new Set(workers.map((w) => w.type))], ['classic'], 'file:// 須以 classic worker 載入')
        await assertCspInForce(page.mainFrame())
    })

    it('E2E-F6 sandbox iframe(src)且頁面自帶 CSP(只放行 worker-src blob:): worker 載入成功, 點位與面板皆顯示', async function() {
        await serveVirtualHttp(ctx)
        await page.goto(ORIGIN + PATH_SANDBOX_CSP, { waitUntil: 'load' })
        let frame = await (await page.locator('iframe#f').elementHandle()).contentFrame()
        assert.strictEqual(await frame.evaluate(() => window.origin), 'null', '須為不透明來源')

        let workers = await assertMapShown(frame, () => page.locator('iframe#f').screenshot())
        assert.deepStrictEqual([...new Set(workers.map((w) => w.type))], ['classic'], '不透明來源須以 classic worker 載入')
        await assertCspInForce(frame)
    })

    it('E2E-F7 以 file:// 開啟後移除地圖再重新掛載: worker 重新建立成功, 點位與面板皆顯示', async function() {
        await page.goto(pathToFileURL(FP_PAGE).href, { waitUntil: 'load' })
        let first = await assertMapShown(page.mainFrame(), () => page.screenshot())

        //移除地圖再重新掛載; maplibre 再建 worker 時使用同一 worker URL
        await page.locator('#btnRemount').click()
        let workers = await assertMapShown(page.mainFrame(), () => page.screenshot())

        //須確有新建 worker(否則 worker 沿用, 本案無鑑別力)
        assert.ok(workers.length > first.length, `重新掛載須再建立 worker(前 ${first.length} 後 ${workers.length})`)
        assert.deepStrictEqual([...new Set(workers.map((w) => w.type))], ['classic'], 'file:// 須以 classic worker 載入')
    })

    //三維模型(規則帳本 R33): 兩個 dist 檔以 file:// 使用
    let assertModelShown = async (fp) => {
        await page.goto(pathToFileURL(fp).href, { waitUntil: 'load' })
        assert.strictEqual(await page.evaluate(() => location.protocol), 'file:', '須為 file:// 頁面')
        await page.evaluate(() => window.__m.waitHue('red'))
        await page.mouse.click(400, 250)
        await page.waitForFunction(() => window.__m.clicks.length > 0)
        return page.evaluate(() => {
            let m = window.__m
            return { clicks: m.clicks, ev: m.ev, errs: m.errs, logs: m.logs, isDown: m.state().isDown, own: window.__workers.filter((w) => w.type === 'classic').length }
        })
    }
    let FP_MODEL = path.join(ROOT, 'test', 'fixtures', 'modelSets.html')

    it('E2E-F18 以 file:// 開啟載入兩個 dist 檔之頁面: 三維模型顯示且點得到, 以背景執行緒計算', async function() {
        let r = await assertModelShown(FP_MODEL)
        assert.deepStrictEqual([r.clicks, r.errs, r.logs, r.isDown], [['A/0'], [], [], false])
        assert.deepStrictEqual(r.ev, ['loading:true', 'loading:false'])
    })

    it('E2E-F19 以 file:// 開啟且頁面之 CSP 不許任何 worker(worker-src \'none\'): 三維模型改於主執行緒計算, 仍顯示且點得到, 說明一次', async function() {
        let fp = path.join(DIR_TMP, 'modelSetsCsp.html')
        let s = fs.readFileSync(FP_MODEL, 'utf8')
        let t = s.replace('../../node_modules/', '../../../node_modules/').split('../_tmp/e2e-fileprotocol/dist/').join('dist/').replace('./modelSets.js', '../../fixtures/modelSets.js')
            .replace('<meta charset="utf-8">', `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="worker-src 'none'">`)
        assert.ok(t.includes('worker-src') && t.split('src="dist/').length === 3 && t.includes('../../fixtures/modelSets.js'), '須已改寫相對路徑')
        fs.writeFileSync(fp, t, 'utf8')
        let r = await assertModelShown(fp)
        assert.deepStrictEqual([r.clicks, r.isDown], [['A/0'], true])
        assert.strictEqual(r.logs.filter((v) => v.includes('背景執行緒不能使用')).length, 1, r.logs.join('\n'))
        await assertCspInForce(page.mainFrame())
    })

    it('E2E-F20 以元件之 maplibregl 註冊自訂協定供應圖磚: 底圖由該協定取得並顯示(與元件所用者為同一份引擎)', async function() {
        let fp = path.join(DIR_TMP, 'customProtocol.html')
        fs.writeFileSync(fp, `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<script src="../../../node_modules/vue/dist/vue.min.js"></script>
<script src="dist/w-maplibregl-vue.umd.js"></script>
</head>
<body style="margin:0;">
<div id="app" style="width:900px; height:600px;">
    <w-maplibregl-vue ref="m" style="width:100%; height:100%;" :opt="opt"></w-maplibregl-vue>
</div>
<script>
    var lib = window['w-maplibregl-vue']
    var tile = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mO4o6HxHwAFPAIs0Zo91QAAAABJRU5ErkJggg=='), function(c) { return c.charCodeAt(0) }) //[220,40,40]
    window.__urls = []
    lib.maplibregl.addProtocol('inpage', function(params) {
        window.__urls.push(params.url)
        return Promise.resolve({ data: tile.slice().buffer })
    })
    window.__vm = new Vue({
        el: '#app',
        components: { 'w-maplibregl-vue': lib },
        data: { opt: { center: [25, 121], zoom: 7, panelBaseMaps: { terrainMap: {}, baseMaps: [{ name: 'inpage', url: 'inpage://t/{z}/{x}/{y}', visible: true }] } } },
    })
</script>
</body>
</html>`, 'utf8')
        await page.goto(pathToFileURL(fp).href, { waitUntil: 'load' })
        await waitColor(page, TILE_COLOR.osm, '自訂協定之圖磚')
        let r = await page.evaluate(() => ({
            urls: window.__urls.length > 0 && window.__urls.every((u) => /^inpage:\/\/t\/\d+\/\d+\/\d+$/.test(u)),
            same: window.__vm.$refs.m.getMapObject() instanceof window['w-maplibregl-vue'].maplibregl.Map,
        }))
        assert.deepStrictEqual([r, errs], [{ urls: true, same: true }, []])
    })

    describe('樣式檔經真 HTTP 伺服器', function() {
        const COLOR = [30, 160, 60]
        const STYLE = JSON.stringify({ version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': `rgb(${COLOR.join(',')})` } }] })
        let FILES = {
            '/': [path.join(ROOT, 'test', 'fixtures', 'styleCache.html'), MIME['.html']],
            '/vue.js': [path.join(ROOT, 'node_modules', 'vue', 'dist', 'vue.min.js'), MIME['.js']],
            '/umd.js': [path.join(DIR_DIST, 'w-maplibregl-vue.umd.js'), MIME['.js']],
        }
        let server = null
        let warns = null //元件之警告
        beforeEach(async function() {
            warns = []
            server = await startStyleServer(FILES, STYLE)
            page.on('console', (m) => {
                if (m.type() === 'warning' && m.text().startsWith('[baseMapStyles]')) warns.push(m.text())
            })
            await ctx.clock.install() //假時鐘, 自動再試之間隔與下載時限以快轉到期(情境內仍不掛 route)
        })
        afterEach(async function() {
            await server.stop()
        })

        let waitFor = async (fn, msg) => {
            for (let t0 = Date.now(); !fn();) {
                if (Date.now() - t0 > 30000) assert.fail(msg())
                await page.waitForTimeout(50)
            }
        }
        let open = async (mode) => {
            server.mode = mode
            await page.goto(`${server.origin}/`, { waitUntil: 'load' })
            await page.waitForFunction(() => window.__vm.$refs.m.mapLoaded, null, { timeout: 60000 })
        }
        let click = (name) => page.locator('label', { hasText: name }).locator('input').click()
        //前提: 本情境之瀏覽器確會快取此種回應(同一網址取兩次, 伺服器只收到一次), 否則 F8、F9 沒有鑑別力
        let assertCacheable = async () => {
            for (let i = 0; i < 2; i++) await page.evaluate(() => fetch('/probe.json').then((r) => r.text()))
            assert.strictEqual(server.hits['/probe.json'], 1, '前提: 瀏覽器會快取只帶 Last-Modified 之回應')
        }

        it('E2E-F8 樣式檔暫時回應網頁(瀏覽器會快取): 服務恢復後自動再試即出現, 全程一則警告', async function() {
            await open('html')
            await waitFor(() => warns.length > 0, () => '應有一則警告')
            await assertCacheable()
            let n = server.hits['/style.json']
            server.mode = 'ok'
            await ctx.clock.fastForward(10000) //首次間隔 3 秒; 快轉較長, 使載入期間已自行再試過一次者(機器忙碌)亦到期
            await waitColor(page, COLOR, '恢復後自動出現')
            assert.deepStrictEqual([server.hits['/style.json'], warns.length], [n + 1, 1])
            assert.deepStrictEqual(errs.filter((s) => !/404/.test(s)), [])
        })

        it('E2E-F9 樣式檔暫時回應網頁(瀏覽器會快取): 服務恢復後切到另一底圖再切回即出現, 不再警告', async function() {
            await open('html')
            await waitFor(() => warns.length > 0, () => '應有一則警告')
            await assertCacheable()
            await click('base blue')
            await waitColor(page, TILE_COLOR.topo, '另一底圖')
            let n = server.hits['/style.json']
            server.mode = 'ok'
            await click('base style')
            await waitColor(page, COLOR, '切回後出現')
            assert.deepStrictEqual([server.hits['/style.json'], warns.length], [n + 1, 1])
            assert.deepStrictEqual(errs.filter((s) => !/404/.test(s)), [])
        })

        it('E2E-F10 樣式檔之本體一直未傳完: 滿 30 秒即中止連線並警告一則, 其後自動再試即出現', async function() {
            await open('stall')
            await waitFor(() => server.hits['/style.json'] === 1, () => '應已請求')
            assert.deepStrictEqual([server.cuts, warns.length], [[], 0], '前提: 時限內不中止')
            await ctx.clock.fastForward(30000)
            await waitFor(() => server.cuts.join() === '/style.json' && warns.length === 1, () => `應中止連線並警告一則, 實際 ${server.cuts}、${warns.length}`)
            server.mode = 'ok'
            await ctx.clock.fastForward(3000)
            await waitColor(page, COLOR, '自動再試後出現')
            assert.deepStrictEqual([server.hits['/style.json'], warns.length], [2, 1])
            assert.deepStrictEqual(errs.filter((s) => !/404/.test(s)), [])
        })

        //圖示來源各異之樣式檔: 底色與畫面中央之圖示顏色各異; 圖示檔各有兩個圖示: mark(各份同名而顏色不同, 即畫面上所用者)與 only-<名稱>(該份自有)
        const BG = { a: [225, 235, 225], b: [235, 225, 235], c: [225, 230, 240] }
        const ICON = { a: [230, 30, 30], b: [30, 60, 230], c: [20, 180, 60], u: [240, 160, 20] } //u 為使用端自行加入者
        let genIcon = (rgb) => {
            let png = new PNG({ width: 32, height: 32 })
            for (let i = 0; i < 32 * 32; i++) png.data.set([...rgb, 255], i * 4)
            return PNG.sync.write(png)
        }
        let rgbOf = (v) => `rgb(${v.join(',')})`
        let genIconStyle = (k, ext) => ({
            version: 8,
            sprite: `${server.origin}/icon-${k}`,
            sources: { p: { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [121, 0] } } } }, //頁面之地圖中心
            layers: [
                { id: 'bg', type: 'background', paint: { 'background-color': rgbOf(BG[k]) } },
                { id: 'p', type: 'symbol', source: 'p', layout: { 'icon-image': 'mark', 'icon-size': 2, 'icon-allow-overlap': true, 'icon-ignore-placement': true } },
            ],
            ...ext,
        })
        //供應一份圖示檔
        let putIcon = (k, cache) => {
            let icon = { x: 0, y: 0, width: 32, height: 32, pixelRatio: 1 }
            server.assets[`/icon-${k}.json`] = [{ 'content-type': 'application/json', 'cache-control': cache }, JSON.stringify({ mark: icon, [`only-${k}`]: icon })]
            server.assets[`/icon-${k}.png`] = [{ 'content-type': 'image/png', 'cache-control': cache }, genIcon(ICON[k])]
        }
        //供應各份樣式檔與圖示檔並開頁; ks 為 { 名稱: 樣式檔之其他欄位 }, 第一份為可見之底圖 A; cache 為圖示檔之 Cache-Control
        let openIcons = async (ks, { cache, overlay = '' }) => {
            for (let k of Object.keys(ks)) {
                server.assets[`/${k}.json`] = [{ 'content-type': 'application/json' }, JSON.stringify(genIconStyle(k, ks[k]))]
                putIcon(k, cache)
            }
            let baseMaps = Object.keys(ks).map((k, i) => ({ name: `base ${k}`, type: 'style', url: `${server.origin}/${k}.json`, colorShade: k === overlay ? '' : 'light', visible: i === 0 }))
            await page.addInitScript((v) => {
                window.__baseMaps = v
            }, baseMaps)
            await open('ok')
        }
        let center = { x: 450, y: 300 }
        //地圖內實際之圖示與畫面中央之圖示皆屬 k
        let assertIcon = async (k, label) => {
            await waitColor(page, ICON[k], `${label}: 畫面上之圖示`, center)
            assert.deepStrictEqual(await page.evaluate(() => window.__vm.$refs.m.getMapObject().listImages().sort()), ['mark', `only-${k}`], `${label}: 地圖內之圖示`)
        }
        let hitsOf = (k) => ['json', 'png'].map((e) => server.hits[`/icon-${k}.${e}`] || 0)

        it('E2E-F11 圖示來源各異之底圖: 切到圖示檔較慢之 B(再切到 C)後即切回 A, 較晚到達者不蓋掉 A 之圖示; 其後切到 B 仍取得 B 之圖示', async function() {
            await openIcons({ a: {}, b: {}, c: {} }, { cache: 'max-age=86400' })
            await assertIcon('a', '首載')
            for (let ks of [['b'], ['b', 'c']]) { //其後一份; 其後連續兩份(先者中止後, 後者仍須能中止)
                server.cuts.length = 0
                for (let k of ks) {
                    server.hold.add(`/icon-${k}.png`)
                    let n = hitsOf(k)[1]
                    await click(`base ${k}`)
                    await waitColor(page, BG[k], `切到 ${k}`)
                    await waitFor(() => hitsOf(k)[1] === n + 1, () => `前提: ${k} 之圖示檔應已請求而未回應`)
                }
                await click('base a')
                await waitColor(page, BG.a, '切回 a')
                await page.waitForTimeout(300) //A 之圖示取自瀏覽器快取, 先於 B、C 完成
                server.release()
                await page.waitForTimeout(700) //B、C 之圖示若仍會套用, 於此期間即蓋掉 A 者
                await assertIcon('a', `${ks} 較晚到達後`)
                assert.deepStrictEqual(server.cuts.sort(), ks.map((k) => `/icon-${k}.png`), '未完成之圖示載入皆已中止')
            }
            assert.deepStrictEqual(hitsOf('a'), [1, 1], '前提: 切回時 A 之圖示檔取自瀏覽器快取')
            server.hold.clear()
            await click('base b')
            await assertIcon('b', '對照: 切到 B')
            assert.deepStrictEqual([warns, errs.filter((s) => !/404/.test(s))], [[], []])
        })

        it('E2E-F12 A 可見時勾選內容無法套用且自帶字型與圖示來源之疊加層: 首次與各次自動再試皆不動 A 之圖示, 也不請求其圖示檔; 字型來源還原為沒有', async function() {
            let broken = { glyphs: `${server.origin}/{fontstack}/{range}.pbf`, layers: [...genIconStyle('c').layers, null] } //來源與前兩個圖層已加入後才拋錯
            await openIcons({ a: {}, c: broken }, { cache: 'no-store', overlay: 'c' })
            await assertIcon('a', '首載')
            server.hold.add('/icon-c.png')
            await click('base c')
            await waitFor(() => warns.length > 0, () => '應有一則警告')
            for (let ms of [3000, 10000, 30000]) {
                let n = server.hits['/c.json']
                await ctx.clock.fastForward(ms)
                await waitFor(() => server.hits['/c.json'] === n + 1, () => `應於 ${ms} 毫秒後再試`)
                await page.waitForTimeout(300) //已收到並嘗試套用
            }
            server.release()
            await page.waitForTimeout(700) //C 之圖示若已請求, 於此期間即蓋掉 A 者
            await assertIcon('a', '套用失敗後')
            assert.deepStrictEqual([hitsOf('c'), hitsOf('a')], [[0, 0], [1, 1]], 'C 之圖示檔未請求, A 者未重載')
            assert.deepStrictEqual(await page.evaluate(() => {
                let map = window.__vm.$refs.m.getMapObject()
                return [map.getGlyphs(), map.getSprite().map((v) => v.url), map.getStyle().layers.filter((l) => /_c_json/.test(l.id)).length]
            }), [null, [`${server.origin}/icon-a`], 0])
            assert.deepStrictEqual([warns.length, errs.filter((s) => !/404/.test(s))], [1, []])
        })

        it('E2E-F13 引擎守門: 進行中之圖示載入可由 map.style._spriteRequest 中止, 結束後清空該欄位; map.style.setSprite 於完成時通知, 中止者給錯誤', async function() {
            server.hold.add('/icon-a.png')
            await openIcons({ a: {} }, { cache: 'no-store' })
            await waitFor(() => hitsOf('a')[1] === 1, () => '前提: 圖示檔應已請求而未回應')
            let hint = 'maplibre-gl 之圖示載入已改寫, src/js/baseMapStyles.mjs 之 setBaseMapSprite 須隨之改'
            assert.strictEqual(await page.evaluate(() => {
                let ctrl = window.__vm.$refs.m.getMapObject().style._spriteRequest
                if (!(ctrl instanceof AbortController)) return String(ctrl)
                ctrl.abort()
                return 'aborted'
            }), 'aborted', `欄位應為 AbortController: ${hint}`)
            await waitFor(() => server.cuts.includes('/icon-a.png'), () => `圖示檔之請求應已中止: ${hint}`)
            server.release()
            await page.waitForFunction(() => window.__vm.$refs.m.getMapObject().style._spriteRequest === null, null, { timeout: 30000 })
            assert.deepStrictEqual(await page.evaluate(() => window.__vm.$refs.m.getMapObject().listImages()), [], `中止者之圖示不得套用: ${hint}`)
            server.hold.clear()
            assert.deepStrictEqual(await page.evaluate(async (url) => {
                let style = window.__vm.$refs.m.getMapObject().style
                let load = (abort) => new Promise((resolve) => {
                    style.setSprite(url, {}, (err) => resolve(err ? 'error' : 'done'))
                    if (abort) style._spriteRequest.abort()
                })
                return [await load(true), await load(false)]
            }, `${server.origin}/icon-a`), ['error', 'done'], `完成之通知: ${hint}`)
        })

        it('E2E-F14 使用端自行加入之圖示仍在載入時, 預設底圖之樣式檔才到達、其後改選底圖: 使用端之圖示照常出現, 其請求不被中止', async function() {
            for (let url of ['/a.json', '/icon-u.png']) server.hold.add(url)
            putIcon('u', 'no-store')
            await openIcons({ a: {}, b: {} }, { cache: 'no-store' })
            await page.evaluate((url) => {
                let map = window.__vm.$refs.m.getMapObject()
                map.addSprite('u', url)
                map.addSource('own', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [121.2, 0] } } }) //地圖中心往右約 290 像素
                map.addLayer({ id: 'own', type: 'symbol', source: 'own', layout: { 'icon-image': 'u:mark', 'icon-size': 2, 'icon-allow-overlap': true, 'icon-ignore-placement': true } })
            }, `${server.origin}/icon-u`)
            await waitFor(() => hitsOf('u')[1] === 1, () => '前提: 使用端之圖示檔應已請求而未回應')
            server.release('/a.json')
            await waitColor(page, ICON.a, '預設底圖之圖示', center)
            await click('base b')
            await waitColor(page, ICON.b, '改選後之圖示', center)
            server.release()
            await waitColor(page, ICON.u, '使用端之圖示', { x: center.x + 291, y: center.y })
            assert.deepStrictEqual([server.cuts, hitsOf('u'), warns, errs.filter((s) => !/404/.test(s))], [[], [1, 1], [], []])
        })

        it('E2E-F15 B 之圖示檔已下載完而解碼中時切回 A: 解碼完成後畫面與地圖內仍為 A 之圖示', async function() {
            await page.addInitScript(() => {
                //扣住下一次之影像解碼(引擎以 createImageBitmap 解碼圖示檔)
                let fun = window.createImageBitmap
                window.__decode = { hold: false, go: null }
                window.createImageBitmap = async (...args) => {
                    if (window.__decode.hold) {
                        window.__decode.hold = false
                        await new Promise((resolve) => (window.__decode.go = resolve))
                    }
                    return fun(...args)
                }
            })
            await openIcons({ a: {}, b: {} }, { cache: 'max-age=86400' })
            await assertIcon('a', '首載')
            await page.evaluate(() => (window.__decode.hold = true))
            await click('base b')
            await page.waitForFunction(() => window.__decode.go !== null, null, { timeout: 30000 })
            await click('base a')
            await waitColor(page, BG.a, '切回 a')
            await assertIcon('a', '解碼完成前')
            await page.evaluate(() => window.__decode.go())
            await page.waitForTimeout(700) //B 之圖示於此期間換上; 其後須改回 A 者
            await assertIcon('a', '解碼完成後')
            assert.deepStrictEqual([server.cuts, hitsOf('a'), hitsOf('b')], [[], [1, 1], [1, 1]], '前提: B 之圖示檔已完整下載')
            assert.deepStrictEqual([warns, errs.filter((s) => !/404/.test(s))], [[], []])
        })

        it('E2E-F16 連續切換兩份後於圖示載入途中銷毀: 兩份之圖示檔請求皆中止', async function() {
            await openIcons({ a: {}, b: {}, c: {} }, { cache: 'no-store' })
            await assertIcon('a', '首載')
            for (let k of ['b', 'c']) {
                server.hold.add(`/icon-${k}.png`)
                await click(`base ${k}`)
                await waitFor(() => hitsOf(k)[1] === 1, () => `前提: ${k} 之圖示檔應已請求而未回應`)
            }
            await page.evaluate(() => window.__vm.$destroy())
            await waitFor(() => server.cuts.length === 2, () => `兩份皆應中止, 實際 ${server.cuts}`)
            assert.deepStrictEqual(server.cuts.slice().sort(), ['/icon-b.png', '/icon-c.png'])
            server.release()
            await page.waitForTimeout(300)
            assert.deepStrictEqual([warns, errs.filter((s) => !/404/.test(s))], [[], []])
        })

        it('E2E-F17 圖示檔下載途中已無可見之 style 型底圖(清空清單、關閉最後一份): 該請求中止且主控台無錯誤, 使用端之圖示不受影響; 尚有其他可見者不中止; 再顯示時重新載入', async function() {
            //主控台之錯誤與警告; 引擎於任一圖示載入結束(含中止)時, 對等候中而沒有的圖示各警告一次(could not be loaded), 切換底圖而中止者亦同, 不計
            let notes = []
            page.on('console', (m) => {
                if (['error', 'warning'].includes(m.type()) && !/404|GPU stall|GL Driver|^Image "mark" could not be loaded/.test(m.text())) notes.push(m.text())
            })
            for (let k of ['a', 'u']) server.hold.add(`/icon-${k}.png`)
            putIcon('u', 'no-store')
            await openIcons({ a: {}, b: {} }, { cache: 'no-store', overlay: 'b' })
            await waitFor(() => hitsOf('a')[1] === 1, () => '前提: A 之圖示檔應已請求而未回應')
            await page.evaluate((url) => window.__vm.$refs.m.getMapObject().addSprite('u', url), `${server.origin}/icon-u`)
            await waitFor(() => hitsOf('u')[1] === 1, () => '前提: 使用端之圖示檔應已請求而未回應')

            //清空清單
            await page.evaluate(() => {
                window.__vm.opt.panelBaseMaps.baseMaps = []
            })
            await waitColor(page, [240, 240, 240], '無底圖', center)
            await waitFor(() => server.cuts.length > 0, () => 'A 之圖示檔應已中止')
            assert.deepStrictEqual(server.cuts, ['/icon-a.png'])

            //放行其餘者並給回清單
            server.hold.clear()
            server.release()
            await page.evaluate(() => {
                window.__vm.opt.panelBaseMaps.baseMaps = window.__baseMaps
            })
            await waitColor(page, ICON.a, '再顯示後之圖示', center)
            assert.deepStrictEqual(await page.evaluate(() => window.__vm.$refs.m.getMapObject().listImages().sort()), ['mark', 'only-a', 'u:mark', 'u:only-u'])
            assert.deepStrictEqual([hitsOf('a')[1], hitsOf('u')[1], server.cuts], [2, 1, ['/icon-a.png']])

            //B(疊加層)之圖示檔下載途中: 關閉 A 而 B 仍可見者不中止, 再關閉 B 才中止
            server.hold.add('/icon-b.png')
            await click('base b')
            await waitFor(() => hitsOf('b')[1] === 1, () => '前提: B 之圖示檔應已請求而未回應')
            await page.evaluate(() => {
                window.__vm.opt.panelBaseMaps.baseMaps[0].visible = false
            })
            await page.waitForFunction(() => window.__vm.$refs.m.panelBaseMaps.baseMaps[0].visible === false)
            await page.waitForTimeout(500)
            assert.deepStrictEqual(server.cuts, ['/icon-a.png'], '尚有可見者不中止')
            await click('base b')
            await waitFor(() => server.cuts.length === 2, () => `B 之圖示檔應已中止, 實際 ${server.cuts}`)
            assert.deepStrictEqual(server.cuts, ['/icon-a.png', '/icon-b.png'])
            await page.waitForTimeout(300)
            assert.deepStrictEqual([warns, notes, errs.filter((s) => !/404/.test(s))], [[], [], []])
        })
    })

})
