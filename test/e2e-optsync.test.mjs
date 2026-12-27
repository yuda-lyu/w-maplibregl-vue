// e2e: 使用端與元件都會改 opt 時之同步: 位姿取位後寫回(R12-10), 以及使用者點圖層面板之當下清單正被使用端更改(R28)
//
// 規格句(規則帳本 R12、R28 與 README〈opt 位姿契約〉, 以下代稱):
//   J-once  父層把地圖寫出之位姿取位、轉字串後寫回者, 地圖至多再移動一次即靜止, 終值為父層所給之值
//   J-hold  使用者正在拖曳時, 父層寫回之舊值不得把地圖拉回
//   J-other 父層給真正不同之位姿者照舊移動
//   J-list  點圖層面板者以 opt 之現行清單為準: 所點之組仍在者切換該組, 已移除者不動作; 面板之勾選、opt 之 visible 與地圖圖層三者一致, 不新增亦不復活任何一組
//
// 真實 user path: 使用者以真滑鼠拖曳、滾輪操作地圖, 父層監看 opt.center、opt.zoom 而取位寫回(同使用端用法); 使用者點圖層面板之核取方塊, 該次點擊同時使使用端移除一組資料。
// 相機呼叫次數於頁內包一層地圖之 panTo、jumpTo、setZoom 計之(只計最外層), 不以時間判斷。
// 按鈕全清單比對: 圖層面板之核取方塊; 其餘面板按鈕由他檔涵蓋。
// 標準圖政策: 無標準圖(語意斷言)。無 i18n, 單一變體。每個 it() 各自 new browser。
import assert from 'assert/strict'
import launchE2eBrowser, { ensureE2eBrowser, PW_INSTALL_BUDGET_MS } from './tools/e2eLaunch.mjs'
import { closeE2eBrowser, assertE2eBrowsersClosed } from './tools/e2eNetGuard.mjs'
import { startServer, waitUntilExist } from './tools/e2e-setup.mjs'
import { routeCdnLocal } from './tools/e2eCdnLocal.mjs'
import { routeBaseMapLocal } from './tools/e2eBaseMapLocal.mjs'
import { mountHost } from './tools/e2eMount.mjs'

const AT = { x: 450, y: 300 } //地圖中心(900x600)
const BASE = { zoom: 10, center: [23.5, 121], pointSets: [], panelBaseMaps: { baseMaps: [], terrainMap: {} }, panelLabels: { show: true, position: 'bottomleft' } }

describe('e2e-optsync', function() {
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
    let errs = []
    beforeEach(async function() {
        browser = await launchE2eBrowser({ headless: true })
        let ctx = await browser.newContext({ viewport: { width: 1000, height: 760 } })
        await routeBaseMapLocal(ctx) //底圖與地形請求由本機替身供應, 其餘外部請求一律中止(須早於 routeCdnLocal)
        await routeCdnLocal(ctx)
        page = await ctx.newPage()
        errs = []
        page.on('pageerror', (e) => errs.push(String(e.message)))
    })
    afterEach(async function() {
        if (browser) await closeE2eBrowser(browser)
        browser = null
        page = null
        assert.deepEqual(errs, [])
    })
    after(assertE2eBrowsersClosed)

    let ev = (fn, arg) => page.evaluate(fn, arg)

    //掛載並接上父層: nd 為位數, isStr 為轉字串; isHeld 者先記下, 由 window.__flush() 才寫回
    let mount = async (opt, { nd, isStr = false, isHeld = false }) => {
        await mountHost(page, { ...BASE, ...opt }, { waitBaseMap: false })
        await ev((cfg) => {
            let { parent, vm } = window.__d
            let depth = 0
            window.__calls = []
            for (let k of ['panTo', 'jumpTo', 'setZoom']) {
                let f = vm.map[k]
                vm.map[k] = function(...a) {
                    if (depth === 0) window.__calls.push(k)
                    depth++
                    try {
                        return f.apply(this, a)
                    }
                    finally {
                        depth--
                    }
                }
            }
            let one = (v) => {
                let s = Number(v).toFixed(cfg.nd)
                return cfg.isStr ? s : Number(s)
            }
            let held = []
            let put = (key, conv) => parent.$watch(() => parent.opt[key], (v) => {
                let run = () => {
                    let r = conv(v)
                    if (JSON.stringify(r) !== JSON.stringify(parent.opt[key])) parent.opt[key] = r
                }
                cfg.isHeld ? held.push(run) : run()
            })
            put('center', (c) => c.map(one))
            put('zoom', one)
            window.__flush = () => {
                cfg.isHeld = false //其後即時寫回
                held.splice(0).forEach((f) => f())
            }
        }, { nd, isStr, isHeld })
        await waitIdle()
    }
    let waitIdle = () => waitUntilExist(page, 'state 為 idle 而相機靜止', () => {
        let { vm } = window.__d
        return vm.$el.getAttribute('state') === 'idle' && !vm.map.isMoving()
    }, { timeout: 30000 })
    let read = () => ev(() => {
        let { parent, vm } = window.__d
        let c = vm.map.getCenter()
        return { calls: window.__calls, center: JSON.parse(JSON.stringify(parent.opt.center)), zoom: parent.opt.zoom, map: [c.lat, c.lng, vm.map.getZoom()], isMoving: vm.map.isMoving() }
    })
    //以真滑鼠拖曳; 慢拖而放開前停住, 不帶慣性
    let drag = async (dx, dy, isUp = true) => {
        await page.mouse.move(AT.x, AT.y)
        await page.mouse.down()
        await page.mouse.move(AT.x + dx, AT.y + dy, { steps: 6 })
        if (isUp) await page.mouse.up()
    }
    let near = (a, b, msg) => assert.ok(Math.abs(Number(a) - b) <= 1e-9, `${msg}: ${a} 與 ${b}`)

    for (let [nd, isStr] of [[4, false], [0, false], [6, true]]) {
        it(`E2E-O1 拖曳後父層取 ${nd} 位${isStr ? '並轉字串' : ''}寫回: 地圖至多再移動一次即靜止, opt 終值為父層所給, 與地圖一致`, async function() {
            await mount({}, { nd, isStr })
            for (let [dx, dy] of [[137, 71], [-60, -140]]) {
                await ev(() => window.__calls.splice(0))
                let c0 = (await read()).map
                await drag(dx, dy)
                await waitUntilExist(page, '寫回', ([lat, n]) => {
                    let { opt } = window.__d.parent
                    return Number(opt.center[0]) !== lat && (String(opt.center[0]).split('.')[1] || '').length <= n
                }, { arg: [c0[0], nd] })
                await waitIdle()
                let r = await read()
                assert.ok(r.calls.length <= 1, `相機呼叫 ${r.calls}`) //J-once
                assert.equal(typeof r.center[0], isStr ? 'string' : 'number')
                assert.ok(r.center.every((v) => (String(v).split('.')[1] || '').length <= nd), JSON.stringify(r.center)) //J-once: 終值
                r.center.forEach((v, i) => near(v, r.map[i], '中心'))
                near(r.zoom, r.map[2], '層級')
            }
            //J-other
            await ev(() => {
                window.__calls.splice(0)
                window.__d.parent.opt.center = [24, 122] //任一位數取位後不變
                window.__d.parent.opt.zoom = 9
            })
            await waitIdle()
            let r = await read()
            assert.deepEqual([r.calls, r.map.map((v) => Number(v.toFixed(9)))], [['jumpTo'], [24, 122, 9]])
        })
    }

    it('E2E-O2 mercator 縮到最小而父層取整寫回: 地圖受限於視窗高度而到不了所給之層級, 仍於有限次內靜止, opt.zoom 為父層所給', async function() {
        await mount({ zoom: 1, projection: 'mercator' }, { nd: 0 })
        await page.mouse.move(AT.x, AT.y)
        await page.mouse.wheel(0, 2400)
        await waitUntilExist(page, '縮小', () => window.__d.vm.map.getZoom() < 0.99)
        await waitIdle()
        let r = await read()
        assert.ok(r.map[2] > 0 && r.map[2] < 0.5, `前提: 層級受限(實際 ${r.map[2]})`)
        assert.equal(r.zoom, 0) //J-once
        assert.ok(r.calls.length <= 2, `相機呼叫 ${r.calls}`) //J-once: 中心與層級至多各一次
    })

    it('E2E-O3 第二次拖曳尚未放開時, 父層才寫回第一次之位姿: 地圖不被拉回, 放開後以停下之位姿為準', async function() {
        await mount({}, { nd: 2, isHeld: true })
        await drag(150, 0)
        await waitIdle()
        let first = (await read()).map
        await ev(() => window.__calls.splice(0))
        await drag(-200, 60, false)
        await waitUntilExist(page, '拖曳中', (lng) => window.__d.vm.map.getCenter().lng > lng + 0.05, { arg: first[1] })
        await page.waitForTimeout(300) //停住再放開: 引擎以放開前 160 毫秒內之移動計算慣性
        let mid = (await read()).map
        await ev(() => window.__flush())
        await ev(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
        let r = await read()
        assert.deepEqual([r.calls, r.isMoving], [[], true]) //J-hold
        assert.deepEqual(r.map, mid) //J-hold: 地圖仍在手下之位置
        await page.mouse.up()
        await waitIdle()
        r = await read()
        assert.ok(Math.abs(r.map[1] - mid[1]) <= 0.01 && Math.abs(r.map[0] - mid[0]) <= 0.01, `停在放開處(取兩位): ${r.map} 與 ${mid}`)
        assert.deepEqual(r.center, [mid[0], mid[1]].map((v) => Number(v.toFixed(2)))) //J-once
        assert.ok(r.calls.length <= 1)
    })

    it('E2E-O4 使用者點圖層面板之同時使用端移除一組: 所點者仍在則切換該組, 已移除則不動作; 勾選、opt 與地圖三者一致', async function() {
        let line = (title, k) => ({ title, visible: true, latLngs: [[23, 120.5 + k], [23.4, 120.7 + k]] })
        await mountHost(page, { ...BASE, zoom: 7, panelItems: { show: true }, polylineSets: ['甲', '乙', '丙', '丁'].map(line) }, { waitBaseMap: false })
        await waitIdle()
        //使用端: 點擊之捕獲階段移除第一組, 先於元件收到核取方塊之變更
        await ev(() => {
            window.__removing = false
            document.addEventListener('click', () => {
                if (window.__removing) window.__d.parent.opt.polylineSets.splice(0, 1)
                window.__removing = false
            }, true)
        })
        let click = async (name, isRemoving) => {
            await ev((b) => {
                window.__removing = b
            }, isRemoving)
            await page.locator('#e2eHost label', { hasText: name }).locator('input').click()
            await waitUntilExist(page, '清單處理完', () => window.__d.vm.items.length === window.__d.parent.opt.polylineSets.length)
            await ev(() => window.__d.vm.$nextTick())
            return ev(() => ({
                opt: window.__d.parent.opt.polylineSets.map((v) => [v.title, v.visible]),
                rows: [...document.querySelectorAll('#e2eHost label')].filter((el) => /[甲乙丙丁]/.test(el.textContent)).map((el) => [el.textContent.trim(), el.querySelector('input').checked]),
                map: window.__d.vm.map.getSource('polyline-agg-src').serialize().data.features.length,
            }))
        }
        let assertAll = (r, want) => assert.deepEqual(r, { opt: want, rows: want, map: want.filter((v) => v[1]).length }) //J-list
        assertAll(await click('乙', true), [['乙', false], ['丙', true], ['丁', true]])
        assertAll(await click('乙', true), [['丙', true], ['丁', true]]) //所點者已移除
        assertAll(await click('丁', false), [['丙', true], ['丁', false]])
        assertAll(await click('丁', true), [['丁', true]])
    })
})
