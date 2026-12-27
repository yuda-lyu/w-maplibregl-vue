// e2e: style 型底圖之樣式檔於首次顯示時才下載, 可見底圖不等其他底圖, 下載失敗後自動或經再次點選恢復
//
// 規格句(規則帳本 R22〈樣式檔之下載與恢復〉與 src/components/WMaplibreglVue.vue 之 @vue-prop baseMaps[i].type, 以下代稱):
//   S-lazy  首次要顯示時才下載, 未顯示者不下載; 可見者取得後即加入地圖, 不等其他底圖
//   S-fail  失敗(下載失敗、下載滿 30 秒未完成、內容無法套用)後 3、10、30 秒各自動重新下載一次, 其後再次點選該底圖時重新下載
//   S-warn  每一次顯示嘗試只給一則 console.warn, 含底圖名稱, 不含網址
//   S-stop  自動再試用盡後, 切換其他圖層、改名稱與順序皆不再下載也不再警告
//   S-asset 字型與圖示來源隨可見之底圖切換
//   S-stale 過期結果(抓回前切走、銷毀)一律不套用
//   S-ok    底圖無法取得時, 資料圖層與面板照常可用
//
// 真實 user path(5 步):
//   1. 使用端掛載元件, 看到可見之底圖(其他樣式檔不回應、很慢或失敗時亦同)
//   2. 點選底圖面板之另一底圖(真實點擊 radio), 首次點選者於下載後出現
//   3. 樣式檔回應前改點他筆, 看到最後點選者
//   4. 服務中斷時: 面板與點位照常顯示; 服務恢復後底圖自動出現
//   5. 自動再試用盡後, 再點一次已選取之底圖(真實點擊), 底圖出現
//
// 按鈕全清單比對: 底圖面板之 radio(真實點擊)、疊加層 checkbox(BS7 真實點擊); 其餘按鈕與本功能無關。
// 樣式檔由本檔自掛之替身供應, 可扣住、延遲或失敗; 其餘請求由 routeBaseMapLocal 供應, 不連外網。自動再試之間隔以瀏覽器情境之假時鐘快轉, 不真等。
// 標準圖政策: 無標準圖(語意斷言與當次像素取樣)。無 i18n, 單一變體。每個 it() 各自 new browser。
import assert from 'assert/strict'
import { PNG } from 'pngjs'
import launchE2eBrowser, { ensureE2eBrowser, PW_INSTALL_BUDGET_MS } from './tools/e2eLaunch.mjs'
import { closeE2eBrowser, assertE2eBrowsersClosed } from './tools/e2eNetGuard.mjs'
import { startServer, waitUntilExist } from './tools/e2e-setup.mjs'
import { routeCdnLocal } from './tools/e2eCdnLocal.mjs'
import { routeBaseMapLocal, waitColor, STYLE_BACKGROUND, TILE_COLOR } from './tools/e2eBaseMapLocal.mjs'
import { mountHost, clickBaseMap } from './tools/e2eMount.mjs'

//各樣式檔之背景色; 網址為 https://style.example/<名稱>.json
const COLOR = { a: [30, 160, 60], b: [170, 60, 190], c: [240, 170, 20] }
const EMPTY = [240, 240, 240] //無底圖時之地圖底色(mapCore.mjs 之 background)
const URL_OSM = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png' //由 routeBaseMapLocal 回應純色圖磚
const POINTS = [{ title: 'ps', visible: true, points: [{ title: 'p1', latLng: [23.5, 121] }] }]
let style = (k, name, ext) => ({ name, type: 'style', url: `https://style.example/${k}.json`, colorShade: 'light', visible: false, ...ext })

describe('e2e-basemapstyle', function() {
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
    let ctx = null
    let mode = {} //各樣式檔之回應方式: 'ok'(預設)、'hold'(扣住, 由 release 放行)、'http'(503)、'abort'(連線中斷)、'broken'(有圖層而來源缺 type, 地圖加入時拋錯)、'asset'(帶字型與圖示來源及一個文字圖層)
    let reqs = [] //自 style.example 請求之樣式檔名稱
    let ofm = [] //自 OpenFreeMap 請求之樣式檔名稱
    let assets = [] //自 asset.example 請求之字型與圖示檔(網址路徑)
    let held = [] //扣住中之 { k, route }
    let errs = null
    let logs = null //console 之警告與錯誤
    beforeEach(async function() {
        browser = await launchE2eBrowser({ headless: true })
        ctx = await browser.newContext({ viewport: { width: 1000, height: 760 } })
        await routeBaseMapLocal(ctx) //底圖與地形請求由本機替身供應, 其餘外部請求一律中止(須早於 routeCdnLocal)
        await routeCdnLocal(ctx)
        mode = {}
        reqs = []
        ofm = []
        assets = []
        held = []
        await ctx.route('https://style.example/*.json', (route) => {
            let k = /([a-z])\.json$/.exec(route.request().url())[1]
            reqs.push(k)
            if (mode[k] === 'hold') return held.push({ k, route })
            if (mode[k] === 'http') return route.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' }, body: '' })
            if (mode[k] === 'abort') return route.abort()
            return reply(k, route)
        })
        await ctx.route('https://asset.example/**', (route) => {
            let u = new URL(route.request().url()).pathname.slice(1)
            assets.push(u)
            let [contentType, body] = { json: ['application/json', '{}'], png: ['image/png', PNG.sync.write(new PNG({ width: 1, height: 1 }))], pbf: ['application/x-protobuf', ''] }[u.split('.').pop()]
            return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, contentType, body })
        })
        await ctx.route('https://tiles.openfreemap.org/styles/*', (route) => {
            ofm.push(route.request().url().split('/').pop())
            return route.fallback()
        })
        page = await ctx.newPage()
        errs = []
        logs = []
        page.on('pageerror', (e) => errs.push(String(e.message)))
        page.on('console', (m) => {
            if (['warning', 'error'].includes(m.type())) logs.push(m.text())
        })
    })
    afterEach(async function() {
        await release() //仍扣住者放行, 使每個外部請求皆有處置(先於下方之關閉)
    })
    afterEach(async function() {
        if (browser) await closeE2eBrowser(browser)
        browser = null
        page = null
    })
    after(assertE2eBrowsersClosed)

    let genStyle = (k) => {
        let bg = { id: 'bg', type: 'background', paint: { 'background-color': `rgb(${COLOR[k].join(',')})` } }
        if (mode[k] === 'broken') return { version: 8, sources: { v: { url: 'https://asset.example/v.json' } }, layers: [bg, { 'id': 'v', 'type': 'fill', 'source': 'v', 'source-layer': 'w' }] }
        if (mode[k] !== 'asset') return { version: 8, sources: {}, layers: [bg] }
        return {
            version: 8,
            glyphs: `https://asset.example/${k}/{fontstack}/{range}.pbf`,
            sprite: `https://asset.example/${k}/sprite`,
            sources: { p: { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [121, 23.5] } } } },
            layers: [bg, { id: 'p', type: 'symbol', source: 'p', layout: { 'text-field': 'x', 'text-font': ['F'] } }],
        }
    }
    let reply = (k, route) => route.fulfill({
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify(genStyle(k)),
    })
    //放行扣住之樣式檔(k 未給則全部); 頁面已中止該請求者回應無處可去, 不視為錯誤
    let release = async (k) => {
        let rs = held.filter((v) => !k || v.k === k)
        held = held.filter((v) => !rs.includes(v))
        for (let r of rs) await reply(r.k, r.route).catch(() => {})
    }
    let ev = (fn, arg) => page.evaluate(fn, arg)
    let waitReqs = (want, label) => waitFor(() => reqs.join() === want.join(), () => `${label}: 樣式檔請求應為 ${want}, 實際 ${reqs}`)
    let waitFor = async (fn, msg, timeout = 30000) => {
        let t0 = Date.now()
        while (!fn()) {
            if (Date.now() - t0 > timeout) assert.fail(msg())
            await page.waitForTimeout(50)
        }
    }
    //目前地圖上之樣式檔底圖(依圖層 id 內之網址)與是否可見
    let styleLayers = () => ev(() => window.__d.vm.getMapObject().getStyle().layers
        .filter((l) => l.id.indexOf('basemap-layer-style_https___style_example_') === 0)
        .map((l) => `${/style_example_([a-z])_json/.exec(l.id)[1]}:${(l.layout || {}).visibility}`))
    let waitIdle = () => waitUntilExist(page, '圖台靜止且非載入中', () => window.__d.vm.state === 'idle' && !window.__d.vm.loading)
    //元件自己之訊息(瀏覽器與 maplibre 之訊息不計)
    let ownLogs = () => logs.filter((s) => /^\[(?:baseMapStyles|basemapManager|WMaplibreglVue)\]/.test(s))
    let mount = (baseMaps, cfg, opt) => mountHost(page, { center: [23.5, 121], zoom: 7, ...opt, panelBaseMaps: { terrainMap: {}, baseMaps } }, cfg)

    it('E2E-BS1 未給底圖: 只請求淺灰之樣式檔; 首次點選深色時才請求該份並顯示; 再切換不重複請求', async function() {
        await mountHost(page, { panelBaseMaps: { terrainMap: {} } })
        await waitColor(page, STYLE_BACKGROUND.positron, '預設底圖')
        await waitIdle()
        assert.deepEqual([...new Set(ofm)], ['positron']) //S-lazy: 首載只請求可見者(首頁範例之圖台尚未取得時, 兩個圖台各請求一次)
        let n = ofm.length
        await clickBaseMap(page, 'OpenFreeMap(深色)')
        await waitColor(page, STYLE_BACKGROUND.dark, '首次切換到深色')
        assert.deepEqual(ofm.slice(n), ['dark']) //S-lazy
        await clickBaseMap(page, 'OpenStreetMap')
        await waitColor(page, TILE_COLOR.osm, 'OpenStreetMap')
        await clickBaseMap(page, 'OpenFreeMap(淺灰)')
        await waitColor(page, STYLE_BACKGROUND.positron, '切回淺灰')
        assert.deepEqual(ofm.slice(n), ['dark'])
        assert.deepEqual(errs, [])
    })

    for (let [name, m] of [['不回應', 'hold'], ['延遲', 'hold'], ['失敗', 'http']]) {
        it(`E2E-BS2 另一份可見之樣式檔${name}時, 可見底圖照常出現, 載入完成且點位可見`, async function() {
            mode.b = m
            await mount([style('a', '底圖A', { visible: true }), style('b', '疊加B', { visible: true, colorShade: '' })], {}, { pointSets: POINTS })
            await waitColor(page, COLOR.a, '底圖A') //S-lazy: 不等其他底圖
            await waitIdle()
            await waitUntilExist(page, '點位已繪出', () => window.__d.vm.getMapObject().queryRenderedFeatures().some((f) => f.geometry.type === 'Point')) //S-ok
            assert.deepEqual([...reqs].sort(), ['a', 'b'])
            assert.deepEqual(await styleLayers(), ['a:visible'])
            if (name === '延遲') {
                await release('b')
                await waitColor(page, COLOR.b, '疊加B 於取得後加在底圖之上')
                assert.deepEqual(await styleLayers(), ['a:visible', 'b:visible'])
                assert.equal(await ev(() => window.__d.vm.getMapObject().queryRenderedFeatures().some((f) => f.geometry.type === 'Point')), true, '點位仍在底圖之上')
            }
            assert.equal(ownLogs().length, m === 'http' ? 1 : 0)
            assert.deepEqual(errs, [])
        })
    }

    it('E2E-BS3 服務中斷: 面板與點位照常可用, 只警告一則; 服務恢復後依間隔自動再試而出現', async function() {
        await ctx.clock.install()
        mode.a = 'http'
        await mount([style('a', '底圖A', { visible: true })], { waitBaseMap: false }, { pointSets: POINTS })
        await waitFor(() => ownLogs().length > 0, () => '應有一則警告')
        await waitIdle()
        await waitColor(page, EMPTY, '底圖未出現')
        await waitUntilExist(page, '點位已繪出', () => window.__d.vm.getMapObject().queryRenderedFeatures().some((f) => f.geometry.type === 'Point')) //S-ok
        await waitUntilExist(page, '面板列出點位組', () => [...document.querySelectorAll('#e2eHost .clsPanel label')].some((l) => l.innerText.trim() === 'ps')) //面板清單為延後更新, 晚於點位繪出
        assert.deepEqual(await ev(() => [...document.querySelectorAll('#e2eHost .clsPanel label')].filter((l) => l.querySelector('input').checked).map((l) => l.innerText.trim())), ['底圖A', 'ps']) //S-ok: 面板照常
        let n = reqs.length
        assert.ok(n >= 1)
        mode.a = 'abort'
        await ctx.clock.fastForward(10000) //首次間隔 3 秒; 快轉較長, 使載入期間已自行再試過一次者(機器忙碌)亦到期。各間隔之值由 unit-baseMapStyles 驗證
        await waitFor(() => reqs.length > n, () => '應自動再試') //S-fail
        n = reqs.length
        await waitFor(() => logs.some((s) => /ERR_FAILED/.test(s)), () => '前提: 第二次為連線中斷')
        mode.a = 'ok'
        await ctx.clock.fastForward(30000)
        await waitColor(page, COLOR.a, '服務恢復後自動出現') //S-fail
        assert.equal(reqs.length, n + 1)
        assert.equal(ownLogs().length, 1) //S-warn
        assert.ok(ownLogs()[0].includes('底圖A') && !/https?:|style\.example/.test(ownLogs()[0]), ownLogs()[0]) //S-warn
        assert.deepEqual(errs, [])
    })

    it('E2E-BS4 自動再試用盡後停止; 再次點選已選取之底圖即重新下載並出現', async function() {
        await ctx.clock.install()
        mode.a = 'http'
        await mount([style('a', '底圖A', { visible: true }), { name: 'OSM', url: URL_OSM, colorShade: 'light', visible: false }], { waitBaseMap: false })
        await waitFor(() => ownLogs().length > 0, () => '應有一則警告')
        //推進到四次請求皆已失敗, 其後再推進亦不再請求
        for (let i = 1; i <= 4; i++) {
            await waitFor(() => reqs.length >= i, () => `第 ${i} 次請求`) //S-fail
            await waitFor(() => logs.filter((s) => /503/.test(s)).length >= i, () => `第 ${i} 次請求已失敗`)
            await ev(() => new Promise((resolve) => requestAnimationFrame(resolve))) //元件已處理該次失敗
            await ctx.clock.fastForward(30000) //最長之間隔; 每次快轉至多觸發一次再試
        }
        await ctx.clock.fastForward(600000)
        await ev(() => new Promise((resolve) => requestAnimationFrame(resolve)))
        assert.equal(reqs.length, 4) //S-fail: 共 3 次
        mode.a = 'ok'
        await clickBaseMap(page, '底圖A') //已選取之 radio
        await waitColor(page, COLOR.a, '再次點選後出現') //S-fail
        assert.equal(reqs.length, 5)
        assert.equal(ownLogs().length, 1) //S-warn
        assert.deepEqual(errs, [])
    })

    it('E2E-BS5 樣式檔回應前切走、連續切換: 只顯示最後點選者; 先前者遲到之回應不套用; 點回者重新下載', async function() {
        Object.assign(mode, { a: 'hold', b: 'hold', c: 'hold' })
        await mount([style('a', '底圖A', { visible: true }), style('b', '底圖B'), style('c', '底圖C'), { name: 'OSM', url: URL_OSM, colorShade: 'light', visible: false }], { waitBaseMap: false })
        await waitReqs(['a'], '首載')
        await clickBaseMap(page, '底圖B')
        await waitReqs(['a', 'b'], '點 B')
        await clickBaseMap(page, 'OSM')
        await waitColor(page, TILE_COLOR.osm, 'OSM')
        await clickBaseMap(page, '底圖C')
        await waitReqs(['a', 'b', 'c'], '點 C')
        await release('b')
        await release('a')
        await release('c')
        await waitColor(page, COLOR.c, '最後點選者')
        assert.deepEqual(await styleLayers(), ['c:visible']) //S-stale
        mode.a = 'ok'
        await clickBaseMap(page, '底圖A')
        await waitColor(page, COLOR.a, '點回 A')
        assert.deepEqual(reqs, ['a', 'b', 'c', 'a'])
        assert.deepEqual(await styleLayers(), ['a:visible', 'c:none'])
        assert.deepEqual([...ownLogs(), ...errs], [])
    })

    it('E2E-BS6 樣式檔回應前銷毀元件: 請求中止, 遲到之回應不產生錯誤', async function() {
        mode.a = 'hold'
        await mount([style('a', '底圖A', { visible: true })], { waitBaseMap: false })
        await waitReqs(['a'], '首載')
        let failed = page.waitForEvent('requestfailed', { predicate: (r) => r.url() === 'https://style.example/a.json', timeout: 30000 })
        await ev(() => window.__d.parent.$destroy())
        await failed //S-stale: 請求已中止
        await release()
        await ev(() => new Promise((resolve) => setTimeout(resolve, 200)))
        assert.deepEqual([...ownLogs(), ...errs], [])
    })

    it('E2E-BS7 內容無法套用: 只警告一則並依間隔重新下載, 用盡即停; 其後切換疊加層、改名稱與順序皆不再下載也不再警告; 檔案修正後再次點選即出現', async function() {
        await ctx.clock.install()
        mode.a = 'broken'
        let finished = 0
        page.on('requestfinished', (r) => {
            if (r.url() === 'https://style.example/a.json') finished++
        })
        await mount([style('a', '底圖A', { visible: true }), style('b', '疊加B', { colorShade: '' }), style('c', '疊加C', { colorShade: '' })], { waitBaseMap: false }, { pointSets: POINTS })
        let frame = () => ev(() => new Promise((resolve) => requestAnimationFrame(resolve)))
        for (let [i, ms] of [3000, 10000, 30000, 600000].entries()) { //前三者為再試之間隔, 第 4 次失敗後不再請求
            await waitFor(() => finished > i, () => `第 ${i + 1} 次請求應已取得`) //S-fail
            if (i === 0) await waitFor(() => ownLogs().length > 0, () => '無法套用當下即應警告, 不待下載時限(30 秒)', 20000) //S-warn
            await frame() //元件已處理該次結果
            await ctx.clock.fastForward(ms)
        }
        await frame()
        assert.deepEqual([reqs.length, ownLogs().length], [4, 1]) //S-fail、S-warn
        assert.ok(ownLogs()[0].includes('底圖A') && !/https?:|style\.example/.test(ownLogs()[0]), ownLogs()[0]) //S-warn
        await waitIdle()
        await waitColor(page, EMPTY, '底圖未出現')
        assert.deepEqual([await styleLayers(), await ev(() => Object.keys(window.__d.vm.getMapObject().getStyle().sources).filter((k) => k.includes('style_example')))], [[], []], '已加入之部分須移除')
        //S-stop
        await clickBaseMap(page, '疊加B')
        await waitColor(page, COLOR.b, '疊加B')
        await clickBaseMap(page, '疊加B')
        await waitColor(page, EMPTY, '疊加B 隱藏')
        await ev(() => (window.__d.parent.opt.panelBaseMaps.baseMaps[1].name = '疊加B2'))
        await waitUntilExist(page, '改名已套用', () => [...document.querySelectorAll('#e2eHost label')].some((e) => e.innerText.includes('疊加B2')))
        await ev(() => (window.__d.parent.opt.panelBaseMaps.baseMaps = [0, 2, 1].map((i) => window.__d.parent.opt.panelBaseMaps.baseMaps[i])))
        await waitUntilExist(page, '順序已套用', () => /疊加C[\s\S]*疊加B2/.test(document.querySelector('#e2eHost').innerText))
        await ctx.clock.fastForward(600000)
        await frame()
        assert.deepEqual([reqs.join(), ownLogs().length], ['a,a,a,a,b', 1]) //S-stop
        mode.a = 'ok'
        await clickBaseMap(page, '底圖A')
        await waitColor(page, COLOR.a, '修正後再次點選') //S-fail
        assert.deepEqual([reqs.length, ownLogs().length, errs], [6, 1, []])
    })

    it('E2E-BS8 樣式檔 30 秒仍未回應: 請求中止並警告一則, 其後自動再試而出現', async function() {
        await ctx.clock.install()
        mode.a = 'hold'
        let failed = page.waitForEvent('requestfailed', { predicate: (r) => r.url() === 'https://style.example/a.json', timeout: 60000 })
        await mount([style('a', '底圖A', { visible: true })], { waitBaseMap: false }, { pointSets: POINTS })
        await waitFor(() => reqs.length > 0, () => '應已請求')
        mode.a = 'ok'
        await ctx.clock.fastForward(30000)
        await failed //S-fail: 請求已中止
        await waitFor(() => ownLogs().length > 0, () => '應有一則警告') //S-warn
        await ctx.clock.fastForward(3000)
        await waitColor(page, COLOR.a, '自動再試後出現') //S-fail
        assert.deepEqual([reqs, ownLogs().length, errs], [['a', 'a'], 1, []])
    })

    it('E2E-BS9 兩份樣式檔之字型與圖示來源不同: 切到乙再切回甲, 改以甲之來源取得字型與圖示', async function() {
        Object.assign(mode, { a: 'asset', b: 'asset' })
        await mount([style('a', '底圖A', { visible: true }), style('b', '底圖B')])
        await waitColor(page, COLOR.a, '底圖A')
        let want = ['F/0-255.pbf', 'sprite.json', 'sprite.png']
        for (let [i, k] of ['a', 'b', 'a'].entries()) {
            if (i > 0) {
                assets.length = 0
                await clickBaseMap(page, k === 'a' ? '底圖A' : '底圖B')
                await waitColor(page, COLOR[k], `切到 ${k}`)
            }
            await waitFor(() => want.every((u) => assets.includes(`${k}/${u}`)), () => `應自 ${k} 取得字型與圖示, 實際 ${assets}`) //S-asset
            assert.deepEqual(assets.filter((u) => !u.startsWith(`${k}/`)), [], `只自 ${k} 取得`)
        }
        assert.deepEqual(reqs, ['a', 'b']) //樣式檔不重複下載
        assert.deepEqual([...ownLogs(), ...errs], [])
    })
})
