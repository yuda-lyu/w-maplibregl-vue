// e2e: 地圖資訊區橫排(opt.panelLabels.type 為 'bar')於真瀏覽器之版面、滑鼠移動時之更新與執行期切換
//
// 規格句(src/components/WMaplibreglVue.vue 之 @vue-prop、規則帳本 R32, 以下代稱):
//   L-row   'bar': 橫排於一列, 各項目以直線分隔, 列內放不下時折行; 每列之首條分隔線不顯示
//   L-in    不超出圖台, 不與其他面板重疊, 各角之面板貼齊所在之側(左右各距 10px)(圖台寬 1100、340、230 × 瀏覽器縮放 100%、125% × 四角)
//   L-val   經緯度為滑鼠所在位置, 縮放為目前層級; 滑鼠移入地圖後隨之更新
//   L-still 滑鼠移動、縮放而位數或正負號改變時, 區塊之位置與尺寸不變; 元件重繪次數不多於 'table'
//   L-digit 給 zoomDigits 者, 縮放之位數固定, 任何層級之區塊同寬, 且右側留白與左側相差不逾 15px; 未給者各層級亦同寬
//   L-run   執行期變更 type、各色、指北針提示文字立即生效, opt 不被寫入
//   L-rest  底部資訊列與其餘各角之面板不受影響: 位置與直排時相同, 按鈕照常可點
//   L-size  width、maxWidth、height、maxHeight 皆套用於區塊, 內容超出者可捲動看全; title 有內容者為第一項
//
// 真實 user path: 開圖台 → 滑鼠移入地圖看座標 → 縮放 → 窄圖台(手機寬)看同一區塊; 於範例頁點按鈕切換呈現方式。
// 按鈕全清單比對: 範例頁 AppPLBType 之 table(default)、bar、bar(light)、bar(zoomDigits:2) 四鈕, 全數 covered。
// 標準圖: 寬圖台一列、窄圖台折行各一張(test/pics/labelsbar); 其餘為語意斷言。無 i18n, 單一變體。每個 it() 各自 new browser。
import assert from 'assert/strict'
import launchE2eBrowser, { ensureE2eBrowser, PW_INSTALL_BUDGET_MS } from './tools/e2eLaunch.mjs'
import { closeE2eBrowser, assertE2eBrowsersClosed } from './tools/e2eNetGuard.mjs'
import { gotoApp, startServer, waitUntilExist } from './tools/e2e-setup.mjs'
import { routeCdnLocal } from './tools/e2eCdnLocal.mjs'
import { routeBaseMapLocal } from './tools/e2eBaseMapLocal.mjs'
import { mountHost } from './tools/e2eMount.mjs'
import { assertPic } from './tools/e2ePics.mjs'

//自有底圖: 1x1 純色 data URI, 不經網路
const TILE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mPQcHv2HwAEQgJU1FeLxgAAAABJRU5ErkJggg=='
const N = { lng: '經度', lat: '緯度', zoom: '縮放' }
const CORNERS = ['topleft', 'topright', 'bottomleft', 'bottomright']
const H = 600
let genOpt = (labels, more = {}) => ({
    zoom: 7,
    center: [25.0067135, 121.6358888],
    projection: 'mercator',
    panelBaseMaps: { show: true, baseMaps: ['淺灰', '明亮'].map((name, i) => ({ name, url: TILE, colorShade: 'light', visible: i === 0 })), terrainMap: {} },
    panelItems: { show: false },
    panelLabels: labels,
    ...more,
})

describe('e2e-labelsbar', function() {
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
    let errs = [] //頁面未捕捉之錯誤
    let openPage = async (deviceScaleFactor = 1) => {
        let ctx = await browser.newContext({ viewport: { width: 1120, height: 760 }, deviceScaleFactor })
        await routeBaseMapLocal(ctx) //底圖與地形請求由本機替身供應, 其餘外部請求一律中止(須早於 routeCdnLocal)
        await routeCdnLocal(ctx)
        page = await ctx.newPage()
        page.on('pageerror', (e) => errs.push(String(e.message)))
    }
    beforeEach(async function() {
        errs = []
        browser = await launchE2eBrowser({ headless: true })
        await openPage()
    })
    afterEach(async function() {
        if (browser) await closeE2eBrowser(browser)
        browser = null
        page = null
        assert.deepEqual(errs, [])
    })
    after(assertE2eBrowsersClosed)

    let mount = (opt, width) => mountHost(page, opt, { width, height: H, waitBaseMap: false })
    let setLabels = async (v) => {
        await page.evaluate((x) => {
            window.__d.parent.opt.panelLabels = x
        }, v)
        await waitUntilExist(page, `地圖資訊區為 ${v.type} 且位於 ${v.position}`, ([type, corner]) => {
            let sel = type === 'bar' ? '.clsLabelsBar' : '.clsPanel table'
            return !!document.querySelector(`#e2eHost .clsCorner-${corner} ${sel}`)
        }, { arg: [v.type, v.position] })
    }
    //區塊與其他面板之位置(相對圖台左上), 及各項目分處幾列、分隔線與是否折行
    let measure = () => page.evaluate(() => {
        let host = document.querySelector('#e2eHost').getBoundingClientRect()
        let of = (el) => {
            let r = el.getBoundingClientRect()
            return [r.left - host.left, r.top - host.top, r.right - host.left, r.bottom - host.top].map((v) => Number(v.toFixed(2)))
        }
        let bar = document.querySelector('#e2eHost .clsLabelsBar') || document.querySelector('#e2eHost .clsPanel table').closest('.clsPanel')
        let inner = bar.firstElementChild
        let items = [...bar.querySelectorAll('.clsLabelsBarItem')]
        let left = bar.getBoundingClientRect().left + bar.clientLeft //框線內緣
        return {
            box: of(bar),
            rows: Object.values(items.reduce((rs, el) => {
                let r = el.getBoundingClientRect()
                let k = Math.round(r.top)
                rs[k] = [...(rs[k] || []), Number((r.left - left).toFixed(2))]
                return rs
            }, {})), //各列之項目左緣(相對框線內緣); 列首項目之分隔線寬 1px, 左緣為 -1 者即落在框線內緣之外而不顯示
            lines: items.map((el) => getComputedStyle(el).borderLeftWidth),
            scroll: [inner.scrollWidth - inner.clientWidth, inner.scrollHeight - inner.clientHeight],
            others: [...document.querySelectorAll('#e2eHost .clsCorner > *')].filter((el) => el !== bar && el.offsetWidth > 0).map(of),
            sides: [...document.querySelectorAll('#e2eHost .clsCorner > *')].filter((el) => el.offsetWidth > 0).map((el) => /-(top|bottom)right/.test(el.parentElement.className) ? host.width - of(el)[2] : of(el)[0]), //各面板與所在之側之距離
        }
    })
    let assertIn = (m, width, tag) => {
        let [l, t, r, b] = m.box
        assert.ok(l >= 0 && t >= 0 && r <= width && b <= H, `${tag} 超出圖台: ${m.box}`) //L-in
        for (let o of m.others) assert.ok(Math.min(r, o[2]) - Math.max(l, o[0]) < 0.5 || Math.min(b, o[3]) - Math.max(t, o[1]) < 0.5, `${tag} ${m.box} 與其他面板 ${o} 重疊`) //L-in
        assert.ok(m.others.length >= 3, `${tag} 對照: 另有底圖、指北針、縮放等面板`)
        assert.ok(m.sides.every((v) => Math.abs(v - 10) < 0.6), `${tag} 各面板貼齊所在之側(距 10px): ${m.sides}`) //L-in
    }
    let assertRows = (m, tag) => {
        for (let lefts of m.rows) {
            assert.ok(Math.abs(lefts[0] + 1) < 0.6, `${tag} 列首之分隔線應藏於框線之外: ${JSON.stringify(m.rows)}`) //L-row
            for (let v of lefts.slice(1)) assert.ok(v > 1, `${tag} 其餘項目之分隔線可見`)
        }
        assert.ok(m.lines.every((v) => v === '1px'), tag)
    }
    let texts = () => page.locator('#e2eHost .clsLabelsBarItem').evaluateAll((els) => els.map((el) => [...el.children].map((v) => v.textContent.trim())))

    it('E2E-L1 寬圖台: 一列, 滑鼠移入地圖後經緯度隨之更新, 指北針之提示文字為所給者', async function() {
        await mount(genOpt({ ...N, type: 'bar' }, { panelCompass3d: { text: { faceNorth: '轉回正北', reset2d: '轉回正北並取消傾斜' } } }), 1100)
        let m = await measure()
        assertIn(m, 1100, '1100')
        assertRows(m, '1100')
        assert.equal(m.rows.length, 1) //L-row
        assert.deepEqual(await texts(), [['經度', '121.6358888'], ['緯度', '25.0067135'], ['縮放', '7']]) //L-val: 尚未移入者為地圖中心
        //真滑鼠移到地圖中心右方 256px、上方 0px: 層級 7 之世界寬為 512 × 2^7 px, 故經度加 256 / 65536 × 360 = 1.40625
        await page.mouse.move(550, 300)
        await page.mouse.move(806, 300)
        await waitUntilExist(page, '經度更新', () => /^123\.04/.test(document.querySelector('#e2eHost .clsLabelsBarValue-lng').textContent))
        let [lng, lat] = (await texts()).map((v) => Number(v[1]))
        assert.ok(Math.abs(lng - 123.0421388) < 1e-4 && Math.abs(lat - 25.0067135) < 1e-4, `${lng}, ${lat}`) //L-val
        //指北針: 停留之提示文字; 視角傾斜後改為另一則
        let tip = () => page.locator('#e2eHost [title^="轉回正北"]').getAttribute('title')
        assert.equal(await tip(), '轉回正北')
        await page.evaluate(() => {
            window.__d.vm.getMapObject().jumpTo({ pitch: 30 })
        })
        await waitUntilExist(page, '傾斜後之提示文字', () => !!document.querySelector('#e2eHost [title="轉回正北並取消傾斜"]'))
        await page.locator('#e2eHost [title^="轉回正北"]').click()
        await waitUntilExist(page, '點選後回正', () => !!document.querySelector('#e2eHost [title="轉回正北"]') && !window.__d.vm.getMapObject().isMoving())
        await page.mouse.move(550, 300)
        await assertPic(page, 'labelsbar', 'labelsbar-E2E-L1-wide', { width: 1100, height: H })
    })

    for (let scale of [1, 1.25]) {
        it(`E2E-L2 圖台寬 1100、340、230, 瀏覽器縮放 ${scale * 100}%, 四角各放一次: 不超出、不與其他面板重疊, 折行後各列首之分隔線不顯示`, async function() {
            if (scale !== 1) await openPage(scale) //beforeEach 所開之頁面不再使用, 與瀏覽器一併於 afterEach 關閉
            for (let width of [1100, 340, 230]) {
                await mount(genOpt({ ...N, type: 'bar' }), width)
                let nRow = {}
                for (let position of CORNERS) {
                    await setLabels({ ...N, type: 'bar', position })
                    let m = await measure()
                    let tag = `${width} ${position}`
                    assertIn(m, width, tag)
                    assertRows(m, tag)
                    assert.ok(m.scroll[0] <= 0 && m.scroll[1] <= 0, `${tag} 內容完整可見而不須捲動: ${m.scroll}`) //L-row
                    nRow[position] = m.rows.length
                }
                if (width === 1100) assert.deepEqual(Object.values(nRow), [1, 1, 1, 1]) //L-row
                else assert.ok(Object.values(nRow).every((v) => v > 1), `${width} 應折行: ${JSON.stringify(nRow)}`) //L-row
                if (width === 340 && scale === 1) {
                    await setLabels({ ...N, type: 'bar', position: 'topright' })
                    await assertPic(page, 'labelsbar', 'labelsbar-E2E-L2-narrow', { width, height: H })
                }
            }
        })
    }

    it('E2E-L3 滑鼠橫越經緯度之正負與位數變化處並縮放: 區塊之位置與尺寸不變; 同一軌跡下元件重繪次數不多於直排', async function() {
        let runs = {}
        for (let type of ['table', 'bar']) {
            await mount(genOpt({ ...N, type }, { zoom: 2, center: [0, 0] }), 1100)
            await page.evaluate(() => {
                let { vm } = window.__d
                let render = vm._render
                window.__n = 0
                window.__t = performance.now() //最近一次重繪之時刻
                vm._render = function() {
                    window.__n += 1
                    window.__t = performance.now()
                    return render.call(this)
                }
            })
            //mount 於地圖載入完成即返回, 其後之重繪(移動狀態等)與滑鼠無關, 故先等其落定才計次
            await waitUntilExist(page, '掛載後之重繪已落定', () => {
                let { vm } = window.__d
                return !vm.loading && vm.$el.getAttribute('state') === 'idle' && performance.now() - window.__t > 500
            })
            await page.evaluate(() => {
                window.__n = 0
            })
            let boxes = new Set()
            let seen = new Set()
            let add = async () => {
                boxes.add(JSON.stringify((await measure()).box))
                for (let v of await page.evaluate(() => [...document.querySelectorAll('#e2eHost .clsLabelsBarValue, #e2eHost .clsPanel tr td:last-child')].map((el) => el.textContent.trim()))) seen.add(v)
            }
            await add()
            for (let i = 0; i <= 24; i++) { //經度約 -88 至 88, 緯度約 40 至 -40
                await page.mouse.move(50 + i * 40, 130 + i * 15)
                await add()
            }
            let nMove = await page.evaluate(() => window.__n)
            await page.mouse.move(550, 300)
            await page.mouse.wheel(0, -300)
            await waitUntilExist(page, '縮放後之層級已更新', () => {
                let { vm } = window.__d
                return vm.getMapObject().getZoom() > 2.2 && !vm.getMapObject().isMoving() && Math.abs(vm.currentZoom - vm.getMapObject().getZoom()) < 1e-9
            })
            await add()
            let lens = [...seen].map((v) => v.length)
            assert.ok(Math.max(...lens) >= 10 && Math.min(...lens) <= 2 && [...seen].some((v) => v[0] === '-'), `對照: 位數與正負號確有變化 ${[...seen].slice(0, 6)}`)
            runs[type] = { nBox: boxes.size, nMove }
        }
        console.log(`      重繪次數與位置數: ${JSON.stringify(runs)}`)
        assert.equal(runs.bar.nBox, 1) //L-still
        assert.ok(runs.bar.nMove <= runs.table.nMove, JSON.stringify(runs)) //L-still
    })

    it('E2E-L7 縮放層級之小數位數: 各層級之區塊同寬; 給二位者左右留白相近', async function() {
        let run = async (labels) => {
            await mount(genOpt({ ...N, type: 'bar', ...labels }), 1100)
            let rs = []
            for (let zoom of [0.5, 7, 7.5, 12.34567, 22]) {
                await page.evaluate((z) => {
                    window.__d.vm.getMapObject().jumpTo({ zoom: z })
                }, zoom)
                await waitUntilExist(page, `層級 ${zoom} 已更新`, (z) => Math.abs(window.__d.vm.currentZoom - z) < 1e-6 && !window.__d.vm.getMapObject().isMoving(), { arg: zoom })
                await waitUntilExist(page, `層級 ${zoom} 已顯示`, (z) => Math.abs(Number(document.querySelector('#e2eHost .clsLabelsBarValue-zoom').textContent) - z) < 0.006, { arg: zoom })
                rs.push(await page.evaluate(() => {
                    let of = (el) => { //文字本身之範圍
                        let r = document.createRange()
                        r.selectNodeContents(el)
                        return r.getBoundingClientRect()
                    }
                    let bar = document.querySelector('#e2eHost .clsLabelsBar').getBoundingClientRect()
                    let value = document.querySelector('#e2eHost .clsLabelsBarValue-zoom')
                    return { text: value.textContent, width: bar.width, left: of(document.querySelector('#e2eHost .clsLabelsBarName')).left - bar.left, right: bar.right - of(value).right }
                }))
            }
            return rs
        }
        let a = await run({ zoomDigits: 2 })
        let b = await run({})
        console.log(`      左右留白: ${JSON.stringify([a, b].map((rs) => rs.map((v) => [v.text, Math.round(v.width), Math.round(v.left), Math.round(v.right)])))}`)
        assert.deepEqual(a.map((v) => v.text), ['0.50', '7.00', '7.50', '12.35', '22.00']) //L-digit
        assert.deepEqual(b.map((v) => v.text), ['0.5', '7', '7.5', '12.34567', '22']) //L-digit
        for (let rs of [a, b]) assert.ok(rs.every((v) => Math.abs(v.width - rs[0].width) < 0.6), JSON.stringify(rs)) //L-digit
        assert.ok(a.every((v) => v.right >= v.left - 1 && v.right - v.left < 15), JSON.stringify(a)) //L-digit
        assert.ok(b[1].right - b[1].left > 30, '對照: 未給位數者整數層級之右側留白較大')
        assert.ok(a[0].width < b[0].width)
    })

    it('E2E-L4 範例頁: 點按鈕切換直排、橫排與淺色, 立即生效且不寫入 opt', async function() {
        await gotoApp(page)
        await page.locator('.clsMainMenu-basic', { hasText: 'panelLabels' }).first().click()
        await page.locator('.clsSubMenu-basic', { hasText: 'panelLabels.type' }).first().click()
        await waitUntilExist(page, '橫排之地圖資訊區', () => !!document.querySelector('.clsLabelsBar'), { timeout: 60000 })
        let read = () => page.evaluate(() => {
            let bar = document.querySelector('.clsLabelsBar')
            let el = document.querySelector('.maplibregl-canvas')
            while (el && !(el.__vue__ && el.__vue__.getMapObject)) el = el.parentElement
            let get = (e, k) => e ? getComputedStyle(e)[k] : null
            return {
                isTable: [...document.querySelectorAll('.clsPanel td')].some((v) => v.textContent.trim() === 'Longitude'),
                background: get(bar, 'backgroundColor'),
                color: get(bar, 'color'),
                line: get(bar, 'borderTopColor'),
                name: get(document.querySelector('.clsLabelsBarName'), 'color'),
                tip: !!document.querySelector('[title="North up"]') && !!document.querySelector('[title="Zoom in"]') && !!document.querySelector('[title="Zoom out"]'),
                opt: JSON.parse(JSON.stringify(el.__vue__.opt.panelLabels)),
            }
        })
        let dark = { isTable: false, background: 'rgba(17, 22, 30, 0.82)', color: 'rgba(255, 255, 255, 0.88)', line: 'rgba(255, 255, 255, 0.12)', name: 'rgba(255, 255, 255, 0.55)', tip: true, opt: { type: 'bar' } }
        assert.deepEqual(await read(), dark) //L-run
        await page.getByRole('button', { name: 'bar(light)', exact: true }).click()
        assert.deepEqual(await read(), { isTable: false, background: 'rgba(255, 255, 255, 0.92)', color: 'rgb(51, 51, 51)', line: 'rgba(0, 0, 0, 0.12)', name: 'rgb(102, 102, 102)', tip: true, opt: { type: 'bar', backgroundColor: 'rgba(255,255,255,0.92)', lineColor: 'rgba(0,0,0,0.12)', textColor: '#333', textColorSecondary: '#666' } }) //L-run
        await page.getByRole('button', { name: 'bar(zoomDigits:2)', exact: true }).click()
        assert.deepEqual(await read(), { ...dark, opt: { type: 'bar', zoomDigits: 2 } }) //L-run
        assert.match(await page.locator('.clsLabelsBarValue-zoom').textContent(), /^\d+\.\d\d$/) //L-digit
        await page.getByRole('button', { name: 'table(default)', exact: true }).click()
        let t = await read()
        assert.deepEqual([t.isTable, t.background, t.opt.type], [true, null, 'table']) //L-run
        await page.getByRole('button', { name: 'bar', exact: true }).click()
        assert.deepEqual(await read(), dark) //L-run
    })

    it('E2E-L6 與底部資訊列並用, 依序置於四角: 資訊列之圖資來源鈕照常可點, 其餘各角之面板位置與直排時相同', async function() {
        let baseMaps = [{ name: '淺灰', url: TILE, colorShade: 'light', visible: true, attribution: '來源甲' }]
        await mount(genOpt({ ...N, type: 'table', position: 'topright' }, { panelAttribution: { type: 'bar' }, panelBaseMaps: { show: true, baseMaps, terrainMap: {} } }), 1100)
        let read = (position) => page.evaluate((p) => {
            let host = document.querySelector('#e2eHost').getBoundingClientRect()
            let of = (el) => {
                let r = el.getBoundingClientRect()
                return [r.left - host.left, r.top - host.top, r.right - host.left, r.bottom - host.top].map((v) => Number(v.toFixed(1)))
            }
            let els = [...document.querySelectorAll('#e2eHost .clsCorner > *')].filter((el) => el.offsetWidth > 0)
            let isHere = (el) => el.parentElement.classList.contains(`clsCorner-${p}`)
            return { strip: of(document.querySelector('#e2eHost .clsBar')), here: els.filter(isHere).map(of), others: els.filter((el) => !isHere(el)).map(of) }
        }, position)
        let btn = page.locator('#e2eHost .clsBar .clsBarBtn')
        for (let position of CORNERS) {
            let got = {}
            for (let type of ['table', 'bar']) {
                await setLabels({ ...N, type, position })
                got[type] = await read(position)
                for (let open of ['true', 'false']) {
                    await btn.click({ timeout: 5000 })
                    assert.equal(await btn.getAttribute('aria-expanded'), open, `${position} ${type}`) //L-rest
                }
            }
            assert.ok(got.table.others.length >= 2, `${position} 對照: 其餘各角另有面板`)
            assert.deepEqual([got.bar.others, got.bar.strip], [got.table.others, got.table.strip], position) //L-rest
            for (let box of got.bar.here) assert.ok(box[3] <= got.bar.strip[1], `${position} ${box} 不壓在資訊列 ${got.bar.strip} 上`) //L-rest
        }
    })

    it('E2E-L5 給寬高與標題者: 固定寬、固定高、最大寬、最大高皆套用於區塊, 內容可捲動看全, 首條分隔線不顯示', async function() {
        await mount(genOpt({ ...N, type: 'bar' }), 1100)
        for (let position of CORNERS) {
            for (let [size, want] of [[{ maxWidth: 200 }, { w: 200, rows: 3 }], [{ width: 600 }, { w: 600, rows: 1 }], [{ maxWidth: 200, maxHeight: 40 }, { w: 200, h: 40, rows: 3 }], [{ maxHeight: 40 }, { rows: 1 }], [{ height: 80 }, { h: 80, rows: 1 }], [{ maxWidth: 200, height: 40 }, { w: 200, h: 40, rows: 3 }], [{ title: '位置' }, { rows: 1, n: 4 }]]) {
                await setLabels({ ...N, type: 'bar', position, ...size })
                await waitUntilExist(page, '尺寸已套用', (n) => document.querySelectorAll('#e2eHost .clsLabelsBarItem').length === n, { arg: want.n || 3 })
                let m = await measure()
                let tag = `${position} ${JSON.stringify(size)} ${JSON.stringify(m.box)} ${JSON.stringify(m.rows)}`
                assertIn(m, 1100, tag)
                assertRows(m, tag)
                assert.equal(m.rows.length, want.rows, tag)
                let [l, t, r, b] = m.box
                if (want.w) assert.ok(r - l <= want.w + 2 && r - l > want.w - 60, `${tag} 寬`) //框線與內層左移各 1px; 最大寬者依內容折行而較窄
                if (size.width) assert.ok(Math.abs(r - l - want.w) <= 2, `${tag} 固定寬`)
                if (want.h) assert.ok(Math.abs(b - t - want.h - 18) <= 1, `${tag} 高`) //L-size; 上下內距各 8、框線各 1
                if (want.h === 40) {
                    assert.ok(m.scroll[1] > 0, `${tag} 對照: 內容高於區塊而可捲動`)
                    //真滾輪捲到底可看到末項
                    await page.mouse.move((l + r) / 2, (t + b) / 2)
                    await page.mouse.wheel(0, 400)
                    await waitUntilExist(page, '捲到底', () => {
                        let el = document.querySelector('#e2eHost .clsLabelsBarItems')
                        return el.scrollTop > 0 && el.scrollTop + el.clientHeight >= el.scrollHeight - 1
                    })
                    let last = await page.evaluate(() => {
                        let a = document.querySelector('#e2eHost .clsLabelsBarItems').getBoundingClientRect()
                        let z = [...document.querySelectorAll('#e2eHost .clsLabelsBarItem')].pop().getBoundingClientRect()
                        return [z.top - a.top, a.bottom - z.bottom]
                    })
                    assert.ok(last.every((v) => v > -1), `${tag} 末項完整可見 ${last}`)
                }
            }
        }
    })
})
