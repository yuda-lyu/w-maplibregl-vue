// e2e: 圖磚不回應時仍能就緒、明確不要底圖、來源標示行之高度事件
//
// 規格句(src/components/WMaplibreglVue.vue 之 @vue-prop、@vue-event 與規則帳本 R16 第 5 點、R22, 以下代稱):
//   J-end   loading: 「地圖 load 之後, maplibre 首次 idle 事件、state 轉為 idle、滿 3 秒(仍在移動亦然), 任一先到即結束」
//   J-inv   R16: state 首次轉為 idle 當下 loading 屬性已移除; 反向不成立(持續移動者 loading 先結束而 state 仍為 moving)
//   J-draw  R16: 圖磚未載完而 loading 已結束者, 其後變更之資料仍會繪出
//   J-arr   opt.panelBaseMaps.baseMaps: 「空陣列為無底圖: 只有地圖底色, 不顯示底圖面板, 不請求任何底圖資源」「執行期可給空陣列移除底圖, 再給非空陣列恢復」
//   J-off   opt.panelBaseMaps.baseMaps: 「完全不對外連線須另給 terrainMap 為 {}」
//   J-tick  loading: 「事件送出時根節點屬性與面板尚未重繪, 要讀畫面者請等下一次更新($nextTick)」
//   J-stale R22: 樣式檔抓回前已不需要者, 其結果不套用
//   J-evt   attrib-height: 「右下角來源標示行之實際高度改變時送出, 值為高度(px), 折行時為多行之高, 該行不出現時為 0(初始即不出現者不送)」
//           「處理函數內可直接改變其他元素之位置與尺寸」; 元件銷毀後不再送出
//           「處理函數改變該行之高度者, 於下一次重繪後再送出改變後之高度, 每次重繪最多送一次」
//   J-op    opt.panelBaseMaps.baseMaps: 面板操作與公開方法以呼叫當下之清單為準, 舊清單不變(R22)
//   J-gone  R16: 載入階段中(loading 事件之處理函數、地圖事件之監聽)銷毀元件者不拋錯, 不留畫布與請求; 於 loading(true) 之處理函數內直接銷毀者不建圖
//
// 真實 user path(5 步):
//   1. 使用端給連得上但不回應之底圖而掛載元件, 數秒內看到面板(期間拖曳地圖亦同), 其後加入之點看得到
//   2. 使用端把自有底圖改為空陣列, 底圖與底圖面板消失而點仍在; 再給回自有底圖即恢復
//   3. 封閉網路之使用端給 baseMaps: []、terrainMap: {}, 看到底色與其餘面板, 沒有任何對外請求
//   4. 使用端依 attrib-height 把自有面板停在縮放鈕上方, 來源標示行折行或消失時跟著移動
//   5. 元件銷毀後不再收到事件
//
// 按鈕全清單比對: 本檔只觀察面板之出現與位置, 不涉其按鈕; 地圖以真滑鼠拖曳與滾輪操作。執行期變更由父層改響應式 opt(同使用端用法)。
//
// 不回應之圖磚與樣式檔由本檔自掛之替身扣住, 其餘對外請求由 routeBaseMapLocal 供應或中止並計數, 不連外網。
// 標準圖政策: 無標準圖(語意斷言與當次像素取樣)。無 i18n, 單一變體。每個 it() 各自 new browser。
import assert from 'assert/strict'
import launchE2eBrowser, { ensureE2eBrowser, PW_INSTALL_BUDGET_MS } from './tools/e2eLaunch.mjs'
import { closeE2eBrowser, assertE2eBrowsersClosed, isExternal } from './tools/e2eNetGuard.mjs'
import { startServer, waitUntilExist } from './tools/e2e-setup.mjs'
import { routeCdnLocal } from './tools/e2eCdnLocal.mjs'
import { routeBaseMapLocal, waitColor, TILE_COLOR } from './tools/e2eBaseMapLocal.mjs'
import { mountHost } from './tools/e2eMount.mjs'

const EMPTY = [240, 240, 240] //無底圖時之地圖底色(mapCore.mjs 之 background, #f0f0f0)
const POINT = [250, 10, 240]
const AT = { x: 450, y: 300 } //地圖中心(900x600)
const OFF = { x: 450, y: 420 } //中心以外, 看底圖或底色
const VIEW = { center: [23.5, 121], zoom: 7 }
const POINTS = [{ title: 'ps', visible: true, size: 14, lineWidth: 0, fillColor: `rgb(${POINT.join(',')})`, points: [{ title: 'p1', latLng: [23.5, 121] }] }]
//自有底圖: 1x1 純色 data URI(顏色同 TILE_COLOR.osm), 不經網路
const TILE_RED = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mO4o6HxHwAFPAIs0Zo91QAAAABJRU5ErkJggg=='
let own = (ext) => ({ name: '自有', url: TILE_RED, colorShade: 'light', visible: true, ...ext })
//連得上但不回應之底圖
const HANG = { baseMaps: [{ name: '不回應', url: 'https://hang.example/{z}/{x}/{y}.png', colorShade: 'light', visible: true }], terrainMap: {} }
const LONG = 'Provider of the base map with a long statement which wraps into several lines on a narrow map'

describe('e2e-ready', function() {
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
    let holding = false //是否扣住 hang.example 之請求
    let held = [] //扣住中之 route
    let reqs = [] //對外請求之網址
    let errs = null
    beforeEach(async function() {
        browser = await launchE2eBrowser({ headless: true })
        let ctx = await browser.newContext({ viewport: { width: 1000, height: 760 } })
        await routeBaseMapLocal(ctx) //底圖與地形請求由本機替身供應, 其餘外部請求一律中止(須早於 routeCdnLocal)
        await routeCdnLocal(ctx)
        holding = true
        held = []
        await ctx.route('https://hang.example/**', (route) => holding ? held.push(route) : route.abort())
        reqs = []
        ctx.on('request', (req) => {
            if (isExternal(req.url())) reqs.push(req.url())
        })
        page = await ctx.newPage()
        errs = []
        page.on('pageerror', (e) => errs.push(String(e.message)))
    })
    afterEach(async function() {
        await release() //仍扣住者中止, 使每個外部請求皆有處置(先於下方之關閉)
    })
    afterEach(async function() {
        if (browser) await closeE2eBrowser(browser)
        browser = null
        page = null
    })
    after(assertE2eBrowsersClosed)

    //處置扣住之請求(reply 未給則中止); 頁面已中止該請求者無處可去, 不視為錯誤
    let release = async (reply = (route) => route.abort()) => {
        holding = false
        for (let route of held.splice(0)) await reply(route).catch(() => {})
    }
    let ev = (fn, arg) => page.evaluate(fn, arg)
    let mount = (opt, cfg) => mountHost(page, { ...VIEW, pointSets: [], ...opt }, cfg)
    let readLog = (k) => ev((k2) => window.__d.log.filter((v) => !k2 || v.k === k2), k)
    let waitState = (s) => waitUntilExist(page, `state 為 ${s}`, (s2) => window.__d.vm.$el.getAttribute('state') === s2, { arg: s, timeout: 30000 })
    //loading 自地圖 load 起至結束之毫秒, 與結束當下之 state
    let readReady = async () => {
        let log = await readLog()
        assert.deepEqual(log.filter((v) => v.k === 'loading').map((v) => v.v), [true, false], 'loading 事件 true、false 各恰一次')
        let end = log.find((v) => v.k === 'loading' && !v.v)
        return { ms: end.t - log.find((v) => v.k === 'load').t, state: end.state }
    }
    let waitReady = () => waitUntilExist(page, 'loading 結束', () => window.__d.log.some((v) => v.k === 'loading' && !v.v), { timeout: 12000 })
    //地圖上之底圖圖層與來源數、面板數、點圖層是否在全部底圖圖層之上
    let readMap = () => ev(() => {
        let { layers, sources } = window.__d.vm.getMapObject().getStyle()
        let at = (s) => layers.flatMap((l, i) => l.id.indexOf(s) === 0 ? [i] : [])
        let base = at('basemap-layer-')
        return {
            layers: base.length,
            sources: Object.keys(sources).filter((id) => id.indexOf('basemap-src-') === 0).length,
            panels: document.querySelectorAll('#e2eHost .clsPanel').length,
            pointOnTop: at('point-').length > 0 && Math.min(...at('point-')) > Math.max(-1, ...base),
        }
    })
    let waitMap = (want, label) => waitUntilExist(page, label, ({ n, panels }) => {
        let ids = window.__d.vm.getMapObject().getStyle().layers.map((l) => l.id)
        return ids.filter((id) => id.indexOf('basemap-layer-') === 0).length === n && document.querySelectorAll('#e2eHost .clsPanel').length === panels
    }, { arg: want })
    let setBaseMaps = (list) => ev((v) => {
        window.__d.parent.opt.panelBaseMaps.baseMaps = v
    }, list)
    let setAttribution = (s) => ev((v) => {
        let bm = window.__d.parent.opt.panelBaseMaps.baseMaps[0]
        if (v) window.__d.parent.$set(bm, 'attribution', v)
        else window.__d.parent.$delete(bm, 'attribution')
    }, s)

    it('E2E-R1 圖磚永不回應: load 起約 3 秒 loading 即結束而面板出現, state 首次為 idle 當下 loading 屬性已移除; 其後加入之點仍會繪出', async function() {
        await mount({ panelBaseMaps: HANG }, { waitBaseMap: false, waitPanel: false })
        await ev(() => {
            let { parent, vm } = window.__d
            let read = () => [vm.$el.getAttribute('loading'), !!document.querySelector('#e2eHost .clsPanel')]
            vm.$on('loading', () => {
                window.__seen = [read()]
                parent.$nextTick(() => window.__seen.push(read()))
            })
        })
        await waitReady()
        assert.deepEqual(await ev(() => window.__seen), [['true', false], [null, true]]) //J-tick
        let { ms } = await readReady()
        assert.ok(ms >= 2900 && ms <= 8000, `loading 應於 load 起 2,900～8,000 ms 內結束, 實際 ${ms}`) //J-end
        await waitUntilExist(page, '面板', () => !!document.querySelector('#e2eHost .clsPanel'))
        await waitState('idle')
        let first = (await readLog('attr')).find((v) => v.v.state === 'idle')
        assert.deepEqual(first.v, { loading: null, state: 'idle' }) //J-inv
        assert.ok(held.length > 0, '前提: 圖磚請求已送出而未回應')

        await ev((v) => {
            window.__d.parent.opt.pointSets = v
        }, POINTS)
        await waitColor(page, POINT, '點', AT) //J-draw
        assert.ok(held.length > 0 && holding, '前提: 圖磚仍未回應')
        assert.deepEqual(errs, [])
    })

    it('E2E-R2 圖磚永不回應且逾時前後持續拖曳地圖: loading 仍結束而 state 仍為 moving; 放開後 state 轉為 idle', async function() {
        await mount({ panelBaseMaps: HANG }, { waitBaseMap: false, waitPanel: false })
        await page.mouse.move(AT.x, AT.y)
        await page.mouse.down()
        await page.mouse.move(AT.x + 20, AT.y)
        let t0 = await ev(() => performance.now())
        let tEnd = null
        for (let i = 0; tEnd === null || Date.now() < tEnd + 1000; i++) {
            await page.mouse.move(AT.x + 20 + (i % 2) * 20, AT.y + (i % 4))
            await page.waitForTimeout(30)
            if (tEnd === null && (await readLog('loading')).some((v) => !v.v)) tEnd = Date.now()
            if (await ev((t) => performance.now() - t > 12000, t0)) break
        }
        assert.ok(tEnd !== null, '拖曳期間 loading 應結束') //J-end
        assert.ok(t0 < (await readLog('load'))[0].t + 2900, '前提: 逾時之前已開始拖曳')
        let { ms, state } = await readReady()
        assert.ok(ms >= 2900 && ms <= 8000, `loading 應於 load 起 2,900～8,000 ms 內結束, 實際 ${ms}`) //J-end
        assert.equal(state, 'moving') //J-inv 反向
        assert.deepEqual((await readLog('attr')).filter((v) => v.v.state === 'idle'), [], '拖曳期間 state 不得轉為 idle')
        await page.mouse.up()
        await waitState('idle')
        assert.deepEqual(errs, [])
    })

    it('E2E-R3 執行期 自有底圖 → 空陣列 → 自有底圖: 底圖圖層、來源與面板 1、0、1, 點始終在其上; 只有疊加層者面板仍顯示', async function() {
        let off = Object.fromEntries(['panelLabels', 'panelItems', 'panelLegends', 'panelZoom', 'panelScale'].map((k) => [k, { show: false }])) //只留底圖面板
        await mount({ pointSets: POINTS, panelBaseMaps: { baseMaps: [own()], terrainMap: {} }, ...off })
        for (let [list, n, rgb] of [[null, 1, TILE_COLOR.osm], [[], 0, EMPTY], [[own()], 1, TILE_COLOR.osm]]) {
            if (list) await setBaseMaps(list)
            await waitMap({ n, panels: n }, `底圖圖層 ${n}、面板 ${n}`)
            await waitColor(page, rgb, `底圖 ${n} 筆`, OFF)
            await waitColor(page, POINT, '點', AT)
            assert.deepEqual(await readMap(), { layers: n, sources: n, panels: n, pointOnTop: true }) //J-arr
        }
        await setBaseMaps([])
        await waitMap({ n: 0, panels: 0 }, '再次清空')
        await setBaseMaps([own({ name: '疊加', colorShade: '' })])
        await waitMap({ n: 1, panels: 1 }, '只有疊加層') //J-arr: 只在清單為空時不顯示
        assert.deepEqual(errs, [])
    })

    it('E2E-R4 baseMaps 為空陣列、terrainMap 為 {}: 只有底色, 其餘面板照常, 載入與縮放皆無對外請求', async function() {
        await mount({ panelBaseMaps: { baseMaps: [], terrainMap: {} } }, {
            waitBaseMap: false,
            onHome: () => {
                reqs = [] //首頁圖台之請求不計
            },
        })
        await waitState('idle')
        await waitColor(page, EMPTY, '底色', OFF) //J-arr
        assert.deepEqual({ ...await readMap(), panels: await ev(() => document.querySelector('#e2eHost .clsPanel').innerText.includes('Longitude')) }, { layers: 0, sources: 0, panels: true, pointOnTop: false })
        let z0 = await ev(() => window.__d.vm.getMapObject().getZoom())
        await page.mouse.move(OFF.x, OFF.y)
        await page.mouse.wheel(0, -400)
        await waitUntilExist(page, '已縮放並靜止', (z) => window.__d.vm.getMapObject().getZoom() > z && window.__d.vm.state === 'idle', { arg: z0 })
        assert.deepEqual(reqs, []) //J-arr、J-off

        //對照: 移除 terrainMap 即載入內建之遠端地形
        await ev(() => window.__d.parent.$delete(window.__d.parent.opt.panelBaseMaps, 'terrainMap'))
        await waitUntilExist(page, '地形來源加入', () => !!window.__d.vm.getMapObject().getSource('terrain-src'))
        for (let i = 0; i < 100 && reqs.length === 0; i++) await page.waitForTimeout(50)
        assert.ok(reqs.length > 0 && reqs.every((u) => u.includes('/elevation-tiles-prod/')), `內建地形之請求: ${reqs.slice(0, 3)}`)
        assert.deepEqual(errs, [])
    })

    it('E2E-R5 樣式檔抓回前改為空陣列: 抓回後不得加回地圖; 再給該底圖時照常顯示', async function() {
        let bm = { name: '樣式', type: 'style', url: 'https://hang.example/a.json', colorShade: 'light', visible: true }
        let reply = (route) => route.fulfill({
            headers: { 'access-control-allow-origin': '*' },
            contentType: 'application/json',
            body: JSON.stringify({ version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': `rgb(${POINT.join(',')})` } }] }),
        })
        await mount({ panelBaseMaps: { baseMaps: [bm], terrainMap: {} } }, { waitBaseMap: false })
        assert.equal(held.length, 1, '前提: 樣式檔已請求而未回應')
        await setBaseMaps([])
        await waitUntilExist(page, '清單已清空', () => window.__d.vm.panelBaseMaps.baseMaps.length === 0)
        await release(reply)
        await ev(() => fetch('https://hang.example/b.json').catch(() => {})) //其後之請求已得到結果, 先前之回應必已送達
        let n = await ev(() => window.__d.vm.getMapObject().getStyle().layers.filter((l) => l.id.indexOf('basemap-layer-') === 0).length)
        assert.equal(n, 0) //J-stale
        await waitColor(page, EMPTY, '底色', OFF)

        //對照: 再給該底圖時重新請求, 取得後加入
        holding = true
        await setBaseMaps([bm])
        for (let i = 0; i < 100 && held.length === 0; i++) await page.waitForTimeout(50)
        await release(reply)
        await waitColor(page, POINT, '樣式底圖', OFF)
        assert.deepEqual(errs, [])
    })

    it('E2E-R6 attrib-height: 預設底圖載入後送出一次實際高度; 窄圖台折行時較大; 來源標示不出現時為 0, 初始即不出現者不送', async function() {
        let readHeights = async () => (await readLog('attrib-height')).map((v) => v.v)
        let waitHeight = (label, min) => waitUntilExist(page, label, (min2) => {
            let h = document.querySelector('#e2eHost .maplibregl-ctrl-bottom-right').offsetHeight
            let last = window.__d.log.filter((v) => v.k === 'attrib-height').pop()
            return h >= min2 && !!last && last.v === h
        }, { arg: min })
        await mount({})
        await waitHeight('高度已送出', 1)
        let wide = await readHeights()
        assert.equal(wide.length, 1, `只送一次: ${wide}`) //J-evt

        await mount({}, { width: 360, height: 640 })
        await waitHeight('折行之高度已送出', wide[0] + 1) //J-evt: 折行時為多行之高
        await ev((v) => window.__d.parent.$set(window.__d.parent.opt, 'panelBaseMaps', v), { baseMaps: [own()], terrainMap: {} })
        await waitUntilExist(page, '送出 0', () => window.__d.log.filter((v) => v.k === 'attrib-height').pop().v === 0) //J-evt

        await mount({ panelBaseMaps: { baseMaps: [own()], terrainMap: {} } })
        assert.deepEqual(await readHeights(), []) //J-evt: 初始即不出現
        await setAttribution('Provider')
        await waitHeight('執行期給來源標示', 1)
        assert.deepEqual(await readHeights(), wide) //J-evt: 單行之高相同, 只送一次
        assert.deepEqual(errs, [])
    })

    it('E2E-R7 依 attrib-height 移動自有面板: 始終停在縮放鈕上方, 且不引起 ResizeObserver 錯誤; 銷毀後不再送出', async function() {
        await mount({ panelBaseMaps: { baseMaps: [own({ attribution: 'Provider' })], terrainMap: {} }, panelLabels: { show: false } }, { width: 360, height: 640 })
        //自有面板: 上緣固定, 下緣依事件調整而使高度改變; 其尺寸另由使用端自己之 ResizeObserver 觀察(元件庫之元件常如此)
        await ev(() => {
            let panel = document.createElement('div')
            panel.id = 'e2ePanel'
            panel.style.cssText = 'position:absolute; left:10px; top:200px; width:80px; z-index:20; background:#fff'
            document.querySelector('#e2eHost').appendChild(panel)
            let r = window.__r = { errors: [], resized: 0 }
            r.place = (h) => {
                panel.style.bottom = `${h + 79}px` //README 範例之算式
            }
            r.place(document.querySelector('#e2eHost .maplibregl-ctrl-bottom-right').offsetHeight)
            window.addEventListener('error', (e) => r.errors.push(e.message))
            new ResizeObserver(() => r.resized++).observe(panel)
            window.__d.vm.$on('attrib-height', r.place)
        })
        let readGap = () => ev(() => {
            let [a, b] = [document.querySelector('#e2ePanel'), document.querySelector('#e2eHost .clsCorner-bottomleft').lastElementChild].map((e) => e.getBoundingClientRect())
            return Math.round(b.top - a.bottom)
        })
        let waitHeights = (n) => waitUntilExist(page, `已送出 ${n} 次`, (n2) => window.__d.log.filter((v) => v.k === 'attrib-height').length === n2, { arg: n })
        let nextFrames = () => ev(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 50)))))
        await waitHeights(1)
        let n = 1
        for (let s of [LONG, 'Provider', '', LONG, '']) {
            let k = await ev(() => window.__r.resized)
            await setAttribution(s)
            await waitHeights(++n)
            await nextFrames()
            assert.equal(await readGap(), 8, `來源標示為「${s}」`) //J-evt
            assert.ok(await ev(() => window.__r.resized) > k, '前提: 自有面板之高度已改變且受觀察')
        }
        assert.deepEqual(await ev(() => window.__r.errors), []) //J-evt: 處理函數內可直接改變其他元素
        assert.deepEqual(errs, [])

        //對照: 於尺寸觀察之回呼內同步執行同一處理函數者, 瀏覽器報錯
        await ev(() => {
            let el = document.querySelector('#e2eHost .maplibregl-ctrl-bottom-right')
            window.__r.sync = new ResizeObserver(() => window.__r.place(el.offsetHeight))
            window.__r.sync.observe(el)
        })
        await setAttribution(LONG)
        await waitHeights(++n)
        await nextFrames()
        assert.match((await ev(() => window.__r.errors)).join(), /ResizeObserver loop/)

        //銷毀: 高度已改變而事件尚未送出之當下銷毀(晚於元件之回呼, 同一輪)
        await ev(() => {
            let r = window.__r
            r.sync.disconnect()
            let el = document.querySelector('#e2eHost .maplibregl-ctrl-bottom-right')
            let h0 = el.offsetHeight
            new ResizeObserver(() => {
                if (el.offsetHeight === h0 || r.destroyed) return
                r.destroyed = true
                window.__d.parent.$destroy()
            }).observe(el)
        })
        await setAttribution('Provider')
        await waitUntilExist(page, '已銷毀', () => window.__r.destroyed)
        await nextFrames()
        assert.equal((await readLog('attrib-height')).length, n) //J-evt: 銷毀後不再送出
    })

    it('E2E-R8 attrib-height 之處理函數使該行高度回到上次尺寸通知時之值: 仍補送該高度; 每次都改變高度者每次重繪最多送一次', async function() {
        let readHeights = async () => (await readLog('attrib-height')).map((v) => v.v)
        await mount({ panelBaseMaps: { baseMaps: [own({ attribution: 'Provider' })], terrainMap: {} } })
        await waitUntilExist(page, '高度已送出', () => window.__d.log.some((v) => v.k === 'attrib-height'))
        //尺寸通知時為 40, 通知後、送出前改為 60(計時器排在元件所排者之前), 處理函數於收到 60 時改回 40: 瀏覽器所記仍為 40, 不再通知
        await ev(() => {
            let el = document.querySelector('#e2eHost .maplibregl-ctrl-bottom-right')
            let r = window.__r = { el, mode: 'back' }
            r.set = (h) => {
                el.style.height = `${h}px`
            }
            window.__d.vm.$on('attrib-height', (h) => {
                if (r.mode === 'back' && h === 60) r.set(40)
                if (r.mode === 'swap') r.set(h === 40 ? 60 : 40)
            })
        })
        let n0 = (await readHeights()).length
        await ev(() => {
            let set = window.setTimeout
            window.setTimeout = (fun, ms, ...args) => {
                if (window.__d.vm.attribHeight === 40) {
                    window.setTimeout = set
                    set(() => window.__r.set(60), 0)
                }
                return set(fun, ms, ...args)
            }
            window.__r.set(40)
        })
        await waitUntilExist(page, '已送出 60', (n) => window.__d.log.filter((v) => v.k === 'attrib-height').slice(n).some((v) => v.v === 60), { arg: n0 })
        await ev(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 50)))))
        assert.deepEqual([await ev(() => window.__r.el.offsetHeight), (await readHeights()).slice(n0)], [40, [60, 40]]) //J-evt

        //每次都改變高度: 於一段時間內計送出次數與重繪次數
        let { sends, frames } = await ev(() => new Promise((resolve) => {
            let r = window.__r
            let count = () => window.__d.log.filter((v) => v.k === 'attrib-height').length
            let k = count()
            let frames = 0
            r.mode = 'swap'
            r.set(60)
            let t0 = performance.now()
            let next = () => {
                frames++
                if (performance.now() - t0 < 1000) return requestAnimationFrame(next)
                r.mode = ''
                resolve({ sends: count() - k, frames })
            }
            requestAnimationFrame(next)
        }))
        assert.ok(sends > 2 && sends <= frames + 1, `送出 ${sends} 次, 重繪 ${frames} 次`) //J-evt
        assert.deepEqual(errs, [])
    })

    it('E2E-R9 載入階段中銷毀元件: 於 loading(true) 內直接銷毀者不建圖; 父層以 v-if 移除、加底圖途中之地圖事件內銷毀者, 皆不拋錯, 不留畫布與請求', async function() {
        await mount({ panelBaseMaps: { baseMaps: [own()], terrainMap: {} } }, { onHome: () => {} }) //首頁圖台之圖磚已載完, 其後不再請求
        await waitState('idle')
        page.on('console', (m) => {
            if (m.type() === 'error') errs.push(m.text())
        })
        //另掛一個實例; 回傳掛載當下是否已建圖、其後之畫布數與事件
        let run = (kind) => ev(({ kind: kind2, opt }) => new Promise((resolve) => {
            let Ctor = window.__d.vm.constructor
            let Vue = Ctor.super
            let host = document.createElement('div')
            host.style.cssText = 'position:fixed;left:0;top:0;width:500px;height:400px;z-index:999999;background:#fff'
            document.body.appendChild(host)
            let holder = document.createElement('div')
            host.appendChild(holder)
            let log = []
            let parent = new Vue({
                data: { opt, show: true },
                render(h) {
                    let loading = (v) => {
                        log.push(v)
                        if (kind2 === 'destroy') this.$refs.wm.$destroy()
                        if (kind2 === 'v-if') this.show = false
                    }
                    return h('div', this.show ? [h(Ctor, { props: { opt: this.opt }, style: { width: '500px', height: '400px' }, on: { loading }, ref: 'wm' })] : [])
                },
            }).$mount(holder)
            let vm = parent.$refs.wm
            let map = vm.getMapObject()
            let built = !!map
            let hit = false
            if (kind2 === 'event') {
                let fire = map.fire
                let armed = false
                map.fire = function(e, ...args) {
                    if (e && e.type === 'load') armed = true //load 之處理自此開始
                    return fire.call(this, e, ...args)
                }
                map.on('dataloading', () => {
                    if (!armed || hit) return
                    hit = true
                    vm.$destroy()
                })
            }
            setTimeout(() => {
                resolve({ built, hit, canvas: host.querySelectorAll('canvas').length, alive: !!vm.getMapObject(), log })
                parent.$destroy()
                host.remove()
            }, 2000)
        }), { kind, opt: { ...VIEW, pointSets: POINTS, panelBaseMaps: HANG } })
        let gone = { hit: false, canvas: 0, alive: false, log: [true] }
        for (let [kind, want] of [
            ['destroy', { ...gone, built: false }], //J-gone
            ['v-if', { ...gone, built: true }], //J-gone: 事件返回時元件尚在, 建圖後於同一輪移除
            ['event', { ...gone, built: true, hit: true }], //J-gone
        ]) {
            reqs = []
            assert.deepEqual([await run(kind), reqs, errs], [want, [], []], kind)
        }

        //對照: 未銷毀者有畫布並請求底圖
        let r = await run('(不銷毀)')
        assert.deepEqual([r.built, r.canvas, r.alive], [true, 1, true])
        assert.ok(reqs.length > 0)
        assert.deepEqual(errs, [])
    })

    it('E2E-R10 換底圖清單與操作交錯: 同一輪換清單後呼叫 switchBaseMap 即顯示新清單之該筆且不重複加來源; 以滑鼠拖曳透明度滑桿途中換清單, 其後之值寫入新清單', async function() {
        let bm = (name, ext) => own({ name, url: `${TILE_RED}#${name}`, ...ext }) //各筆網址各異, 換清單即須重建
        let ov = (name, opacity) => bm(name, { colorShade: '', opacity })
        let lists = {
            a: [bm('甲1'), bm('甲2', { visible: false }), ov('甲3', 0.8)],
            b: [bm('乙1'), bm('乙2', { visible: false }), ov('乙3', 0.6)],
            c: [bm('丙1'), bm('丙2', { visible: false }), ov('丙3', 0.5)],
        }
        await mount({ panelBaseMaps: { baseMaps: lists.a, terrainMap: {} } })
        await waitState('idle')
        let readOf = (list) => list.map((v) => `${v.name}${v.visible ? '+' : '-'}${v.opacity ?? ''}`).join()
        let r = await ev(async ({ b }) => {
            let { parent, vm } = window.__d
            let map = vm.getMapObject()
            let old = parent.opt.panelBaseMaps.baseMaps
            let n = 0
            let add = map.addSource
            map.addSource = function(...args) {
                n++
                return add.apply(this, args)
            }
            parent.opt.panelBaseMaps.baseMaps = b
            vm.switchBaseMap(1)
            let shown = () => map.getStyle().layers.filter((l) => l.id.indexOf('basemap-layer-') === 0 && (l.layout || {}).visibility !== 'none').length
            let r1 = [n, shown()]
            await new Promise((resolve) => setTimeout(resolve, 500)) //其後監看到來並處理完
            map.addSource = add
            window.__old = old
            return { r1, r2: [n, shown()], old, now: parent.opt.panelBaseMaps.baseMaps, inner: vm.panelBaseMaps.baseMaps }
        }, lists)
        assert.deepEqual([readOf(r.old), readOf(r.now), readOf(r.inner)], ['甲1+,甲2-,甲3+0.8', '乙1-,乙2+,乙3+0.6', '乙1-,乙2+,乙3+0.6']) //J-op
        assert.deepEqual([r.r1, r.r2], [[3, 2], [3, 2]]) //J-op: 監看到來時不再加來源

        //以滑鼠拖曳滑桿, 途中換清單而滑鼠未放開(清單之組成相同, 面板沿用同一滑桿)
        let range = page.locator('#e2eHost input[type=range]')
        let box = await range.boundingBox()
        let [x, y] = [box.x + box.width * 0.6, box.y + box.height / 2]
        await page.mouse.move(x, y)
        await page.mouse.down()
        await page.mouse.move(x + 5, y)
        let b1 = (await ev(() => window.__d.parent.opt.panelBaseMaps.baseMaps))[2].opacity
        await ev((c) => {
            window.__list = window.__d.parent.opt.panelBaseMaps.baseMaps
            window.__d.parent.opt.panelBaseMaps.baseMaps = c
        }, lists.c)
        await waitUntilExist(page, '面板已換清單', () => document.querySelector('#e2eHost .clsPanel').innerText.includes('丙1'))
        let box2 = await range.boundingBox()
        for (let i = 1; i <= 4; i++) await page.mouse.move(box2.x + box2.width * 0.1 * i, box2.y + box2.height / 2)
        await page.mouse.up()
        let s = await ev(() => ({ old: window.__list, now: window.__d.parent.opt.panelBaseMaps.baseMaps, slider: Number(document.querySelector('#e2eHost input[type=range]').value) }))
        let paint = await ev(() => window.__d.vm.getMapObject().getStyle().layers.filter((l) => l.id.indexOf('basemap-layer-') === 0).map((l) => l.paint['raster-opacity']))
        assert.equal(s.old[2].opacity, b1) //J-op: 舊清單不變
        assert.ok(Math.abs(s.slider - 0.4) < 0.08, `前提: 換清單後仍在拖曳, 滑桿為 ${s.slider}`)
        assert.deepEqual([readOf(s.now), paint], [`丙1+,丙2-,丙3+${s.slider}`, [1, 1, s.slider]]) //J-op
        assert.deepEqual(errs, [])
    })

})
