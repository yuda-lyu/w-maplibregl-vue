// e2e: 瀏覽器收回 WebGL 繪圖環境(顯示卡重置、分頁過多、裝置休眠)又恢復時, 期間之變更不遺失
//
// 規格句(規則帳本 R29、R16 與 README〈WebGL 繪圖環境遺失〉, 以下代稱):
//   J-now   恢復後以現行 opt 為準: 期間更改之底圖、資料圖層、顯隱、地形、投影、縮放範圍、位姿皆反映於地圖, 不回到遺失當時之樣式, 圖層亦不消失
//   J-keep  期間沒有更改者, 恢復後與遺失前相同, 使用端自行加入之圖層其疊序不變
//   J-err   期間之操作、樣式檔抵達或下載失敗、銷毀元件、再次遺失, 皆不拋錯, 沒有未處理之拒絕
//   J-state 恢復並重建完成後 state 為 idle、loading 屬性不出現(載入階段不重新開始)
//
// 真實 user path: 使用者看著圖台時畫面變黑(繪圖環境遺失), 期間使用者仍可點面板, 使用端之資料亦持續更新; 恢復後看到的是最新之內容。
// 遺失與恢復以瀏覽器之 WEBGL_lose_context 擴充(loseContext、restoreContext)觸發, 為真正之 webglcontextlost、webglcontextrestored 事件。
// 按鈕全清單比對: 以真滑鼠點底圖面板之 radio 與圖層面板之核取方塊; 執行期變更由父層改響應式 opt(同使用端用法)。
// 標準圖政策: 無標準圖(語意斷言與當次像素取樣)。無 i18n, 單一變體。每個 it() 各自 new browser。
import assert from 'assert/strict'
import { PNG } from 'pngjs'
import launchE2eBrowser, { ensureE2eBrowser, PW_INSTALL_BUDGET_MS } from './tools/e2eLaunch.mjs'
import { closeE2eBrowser, assertE2eBrowsersClosed } from './tools/e2eNetGuard.mjs'
import { startServer, waitUntilExist } from './tools/e2e-setup.mjs'
import { routeCdnLocal } from './tools/e2eCdnLocal.mjs'
import { routeBaseMapLocal, waitColor, TILE_COLOR } from './tools/e2eBaseMapLocal.mjs'
import { mountHost } from './tools/e2eMount.mjs'

//自有底圖: 1x1 純色 data URI, 不經網路; 甲之顏色同 TILE_COLOR.osm, 乙為 C_BLUE
const RED = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mO4o6HxHwAFPAIs0Zo91QAAAABJRU5ErkJggg=='
const BLUE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mPQcHv2HwAEQgJU1FeLxgAAAABJRU5ErkJggg=='
const C_BLUE = [40, 70, 230]
const C_STYLE = [10, 200, 10]
const POINT = [250, 10, 240]
const AT = { x: 450, y: 300 } //地圖中心(900x600), 其上有點
const OFF = { x: 450, y: 480 } //看底圖
const STYLE_URL = 'https://styles.example/a.json'
const DEM = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'
let bms = (i) => [
    { name: '甲', url: RED, colorShade: 'light', visible: i === 0 },
    { name: '乙', url: BLUE, colorShade: 'light', visible: i === 1 },
    { name: '丙', type: 'style', url: STYLE_URL, colorShade: 'light', visible: i === 2 },
]
let ring = [[23, 120.5], [23, 120.8], [23.3, 120.8], [23, 120.5]]
let genOpt = (more = {}) => ({
    zoom: 7,
    center: [23.5, 121],
    panelItems: { show: true },
    panelBaseMaps: { show: true, baseMaps: bms(0), terrainMap: {} },
    pointSets: [
        { title: '點一', visible: false, size: 14, lineWidth: 0, fillColor: `rgb(${POINT.join(',')})`, points: [{ latLng: [23.5, 121] }] },
        { title: '點二', visible: true, type: 'icon', points: [{ latLng: [24.6, 121.9] }] },
    ],
    polylineSets: [{ title: '線一', visible: true, latLngs: ring }],
    polygonSets: [{ title: '面一', visible: true, latLngs: [ring] }],
    ...more,
})

describe('e2e-contextlost', function() {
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
    let errs = [] //頁面未捕捉之錯誤與未處理之拒絕
    let logs = [] //console 之錯誤
    let hold = false //是否扣住樣式檔之回應
    let held = []
    let nStyle = 0 //樣式檔之請求數
    beforeEach(async function() {
        browser = await launchE2eBrowser({ headless: true })
        let ctx = await browser.newContext({ viewport: { width: 1000, height: 760 } })
        await routeBaseMapLocal(ctx) //底圖與地形請求由本機替身供應, 其餘外部請求一律中止(須早於 routeCdnLocal)
        await routeCdnLocal(ctx)
        hold = false
        held = []
        nStyle = 0
        await ctx.route('https://styles.example/**', async (route) => {
            nStyle++
            if (hold) return held.push(route)
            await replyStyle(route)
        })
        page = await ctx.newPage()
        errs = []
        logs = []
        page.on('pageerror', (e) => errs.push(String(e.message)))
        page.on('console', (m) => {
            if (m.type() === 'error') logs.push(m.text())
        })
    })
    afterEach(async function() {
        if (browser) await closeE2eBrowser(browser)
        browser = null
        page = null
    })
    after(assertE2eBrowsersClosed)

    let cors = { 'access-control-allow-origin': '*' }
    let replyStyle = (route) => route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': `rgb(${C_STYLE.join(',')})` } }] }) })
    let ev = (fn, arg) => page.evaluate(fn, arg)
    let mount = async (opt) => {
        await mountHost(page, opt, { waitBaseMap: false })
        await waitIdle()
    }
    let waitIdle = () => waitUntilExist(page, 'state 為 idle 且地圖載完', () => {
        let { vm } = window.__d
        return vm.$el.getAttribute('state') === 'idle' && !!vm.map.style && vm.map.loaded()
    }, { timeout: 30000 })
    let lose = async () => {
        await ev(() => new Promise((resolve) => {
            let map = window.__d.vm.map
            let canvas = map.getCanvas()
            let gl = canvas.getContext('webgl2') || canvas.getContext('webgl')
            window.__ext = window.__ext || gl.getExtension('WEBGL_lose_context')
            map.once('webglcontextlost', () => resolve())
            window.__ext.loseContext()
        }))
        assert.equal(await ev(() => !!window.__d.vm.map.style), false, '前提: 引擎於遺失期間移除樣式')
    }
    let restore = () => ev(() => new Promise((resolve) => {
        window.__d.vm.map.once('webglcontextrestored', () => resolve())
        window.__ext.restoreContext()
    }))
    //等期間之更改經監看與防抖處理完: 圖層面板之列為期望者(顯示者列名, 隱藏者名前加 -)
    let waitItems = (want) => waitUntilExist(page, `圖層面板為 ${want}`, (s) => window.__d.vm.items.map((v) => (v.visible ? '' : '-') + v.name).join() === s, { arg: want })
    //地圖上可見之圖層(底圖以其網址或樣式辨識)
    let read = () => ev(() => {
        let { vm } = window.__d
        let map = vm.map
        let s = map.getStyle()
        return {
            layers: s.layers.filter((l) => (l.layout || {}).visibility !== 'none').map((l) => l.id.replace(/^basemap-layer-.*$/, 'basemap')).filter((v, i, vs) => v !== vs[i - 1]),
            projection: (s.projection || {}).type,
            isTerrain: !!s.terrain,
            zoom: map.getZoom(),
            center: map.getCenter().toArray().map((v) => Number(v.toFixed(6))),
            state: vm.$el.getAttribute('state'),
            loading: vm.$el.getAttribute('loading'),
            optZoom: vm.opt.zoom,
        }
    })
    let assertQuiet = () => assert.deepEqual([errs, logs.filter((v) => !/status of 500/.test(v))], [[], []]) //J-err
    const DATA = ['polygon-agg-fill', 'polygon-agg-line', 'polyline-agg-line']

    it('E2E-C1 期間以真滑鼠點選另一底圖、勾選與取消圖層, 使用端加一點並刪除多邊形: 恢復後皆為最新之內容', async function() {
        await mount(genOpt())
        await waitColor(page, TILE_COLOR.osm, '遺失前之底圖', OFF)
        await lose()
        await page.locator('#e2eHost label', { hasText: '乙' }).locator('input').click()
        await page.locator('#e2eHost label', { hasText: '點一' }).locator('input').click()
        await page.locator('#e2eHost label', { hasText: '線一' }).locator('input').click()
        await ev(() => {
            let { opt } = window.__d.parent
            opt.pointSets[0].points.push({ latLng: [24.2, 121] })
            opt.polygonSets = []
        })
        await waitItems('點一,點二,-線一')
        assert.deepEqual(errs, [])
        await restore()
        await waitIdle()
        let r = await read()
        assert.deepEqual(r.layers, ['background', 'basemap', 'point-0-circle', 'point-0-symbol', 'point-1-circle', 'point-1-symbol']) //J-now
        assert.deepEqual([r.state, r.loading], ['idle', null]) //J-state
        assert.equal(await ev(() => window.__d.vm.map.getSource('point-0-src').serialize().data.features.length), 2) //J-now
        await waitColor(page, POINT, '中心之點', AT)
        await waitColor(page, C_BLUE, '底圖已換', OFF)
        assert.deepEqual(await page.locator('#e2eHost input[type=radio]').evaluateAll((els) => els.map((el) => el.checked)), [false, true, false])
        assertQuiet()
        //恢復後之操作照常
        await page.locator('#e2eHost label', { hasText: '甲' }).locator('input').click()
        await waitColor(page, TILE_COLOR.osm, '再切回原底圖', OFF)
        assertQuiet()
    })

    it('E2E-C2 期間開啟地形、改投影、收窄縮放範圍、移動: 圖層不消失, 投影、地形、層級與中心皆為現行設定', async function() {
        await mount(genOpt({ projection: '', minZoom: 0 }))
        let before = await read()
        await lose()
        await ev((url) => {
            let { opt } = window.__d.parent
            opt.projection = 'mercator'
            opt.minZoom = 8
            opt.center = [24, 121.5]
            opt.panelBaseMaps.terrainMap = { terrainSource: { url } }
        }, DEM)
        await waitUntilExist(page, 'opt.zoom 寫回受限後之層級', () => window.__d.parent.opt.zoom > 7.5)
        await restore()
        await waitIdle()
        let r = await read()
        assert.deepEqual(r.layers.filter((v) => v !== 'terrain-hillshade'), before.layers) //J-now
        assert.deepEqual([r.projection, r.isTerrain, r.zoom, r.center, r.optZoom, r.state, r.loading], ['mercator', true, 8, [121.5, 24], 8, 'idle', null]) //J-now, J-state
        assertQuiet()
    })

    it('E2E-C3 期間整個換掉 opt, 且恢復後隨即再次遺失: 最後恢復之內容為現行 opt', async function() {
        await mount(genOpt())
        await lose()
        await ev((baseMaps) => {
            window.__d.parent.opt = { zoom: 7, center: [23.5, 121], panelItems: { show: true }, panelBaseMaps: { show: true, baseMaps, terrainMap: {} }, polylineSets: [{ title: '線二', visible: true, latLngs: [[23, 120.5], [23.4, 121.2]] }] }
        }, bms(1).slice(1, 2))
        await waitItems('線二')
        await restore()
        await lose()
        await ev(() => window.__d.parent.opt.polylineSets.push({ title: '線三', visible: false, latLngs: [[23, 120.5], [23.4, 121.2]] }))
        await waitItems('線二,-線三')
        await restore()
        await waitIdle()
        let r = await read()
        assert.deepEqual(r.layers, ['background', 'basemap', 'polyline-agg-line']) //J-now
        assert.deepEqual([r.state, r.loading], ['idle', null]) //J-state
        assertQuiet()
    })

    it('E2E-C4 樣式檔下載途中遺失: 期間抵達者恢復後即顯示而不重新下載; 期間失敗者恢復後重新下載', async function() {
        for (let isFail of [false, true]) {
            hold = true
            nStyle = 0
            await mount(genOpt({ panelBaseMaps: { show: true, baseMaps: bms(2).map((v) => (v.type ? { ...v, url: `${STYLE_URL}?${isFail}` } : v)), terrainMap: {} } }))
            await lose()
            assert.equal(held.length, 1, '前提: 樣式檔下載中')
            hold = false
            let route = held.pop()
            if (isFail) await route.fulfill({ status: 500, headers: cors, body: 'x' })
            else await replyStyle(route)
            await page.waitForTimeout(300) //否定斷言之觀察窗: 抵達或失敗後不拋錯
            assert.deepEqual(errs, []) //J-err
            await restore()
            await waitColor(page, C_STYLE, isFail ? '失敗者' : '抵達者', OFF) //J-now
            await waitIdle()
            assert.equal(nStyle, isFail ? 2 : 1)
            assertQuiet()
        }
    })

    it('E2E-C5 期間沒有更改: 圖層、位姿與疊序皆同遺失前, 使用端自行加入者仍在最上; 期間銷毀元件不拋錯', async function() {
        await mount(genOpt())
        await ev(() => window.__d.vm.getMapObject().addLayer({ id: 'mine', type: 'background', paint: { 'background-color': '#123456', 'background-opacity': 0.1 } }))
        await waitIdle()
        let before = await read()
        assert.deepEqual(before.layers, ['background', 'basemap', ...DATA, 'point-1-circle', 'point-1-symbol', 'mine'])
        await lose()
        await restore()
        await waitIdle()
        assert.deepEqual(await read(), before) //J-keep
        await lose()
        await ev(() => {
            let { parent } = window.__d
            parent.opt.pointSets = []
            parent.$destroy()
        })
        await page.waitForTimeout(500) //否定斷言之觀察窗: 銷毀後之排程不拋錯
        assert.equal(await ev(() => window.__d.vm.map), null)
        assertQuiet() //J-err
    })

    //圖台之畫面: 連拍至相鄰兩張相同
    let shot = async () => {
        await page.mouse.move(0, 700)
        let prev = null
        for (let i = 0; i < 20; i++) {
            let buf = await page.locator('#e2eHost').screenshot()
            if (prev && prev.equals(buf)) return PNG.sync.read(buf)
            prev = buf
            await page.waitForTimeout(200)
        }
        throw new Error('圖台之畫面 20 次連拍未穩定')
    }
    let countDiff = (a, b) => {
        assert.deepEqual([a.width, a.height], [b.width, b.height])
        let n = 0
        for (let p = 0; p < a.data.length; p += 4) if ([0, 1, 2].some((c) => Math.abs(a.data[p + c] - b.data[p + c]) > 8)) n++
        return n
    }

    it('E2E-C6 地形開啟中遺失: 恢復後之畫面同遺失前; 期間換底圖、加入圖徵者同重新掛載, 線與面不錯位、不消失', async function() {
        let opt = genOpt({ panelBaseMaps: { show: true, baseMaps: bms(0), terrainMap: { terrainSource: { url: DEM } } } })
        await mount(opt)
        assert.equal((await read()).isTerrain, true, '前提: 地形已開啟')
        let before = await shot()
        await lose()
        await restore()
        await waitIdle()
        let after = await shot()
        assert.ok(countDiff(before, after) < 100, `遺失前後之畫面相差 ${countDiff(before, after)} 像素`) //J-keep(修前 30 萬像素以上)
        await lose()
        await ev(([baseMaps, latLngs]) => {
            let { opt: o } = window.__d.parent
            o.panelBaseMaps.baseMaps = baseMaps
            o.polygonSets.push({ title: '面二', visible: true, latLngs: [latLngs] })
        }, [bms(1), [[23.6, 121.2], [23.6, 121.7], [24, 121.7], [23.6, 121.2]]])
        await waitItems('-點一,點二,線一,面一,面二')
        await restore()
        await waitIdle()
        let got = await shot()
        assert.ok(countDiff(after, got) > 100000, '前提: 期間之更改使畫面不同')
        assertQuiet()
        let now = await ev(() => JSON.parse(JSON.stringify(window.__d.parent.opt)))
        await mount(now)
        let want = await shot()
        assert.ok(countDiff(got, want) < 100, `恢復後與重新掛載之畫面相差 ${countDiff(got, want)} 像素`) //J-now
    })
})
