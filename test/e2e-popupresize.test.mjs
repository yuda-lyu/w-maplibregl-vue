// e2e: 彈窗縮放把手(CmpPopupResizable)於真地圖上之操作: 滑鼠左鍵、觸控、其他按鍵、漏收放開、途中重繪、執行期切換
//
// 規格句(src/components/WMaplibreglVue.vue 之 @vue-prop popupResize 說明、sgud/rule/rulebook_display.md 之 R27, 以下代稱):
//   J-rs     popupResize.resizable: 可拖曳四邊、四角之把手調整大小, 滑鼠左鍵、觸控與觸控筆皆可, 其餘滑鼠按鍵不動作
//   J-min    寬高不小於 minWidth、minHeight(皆預設 200); 初始為 width、height
//   J-gain   彈窗錨定於底部(在點之上方)者水平置中, 寬之變化為指標位移之 2 倍, 使被拖之邊跟著指標; 高為 1 倍
//   J-free   放開即保留當下尺寸; 漏收放開(於視窗外放開)者, 下一次移動時結束; 結束後恢復自動翻轉
//   J-redraw 拖曳途中重繪, 尺寸仍為當下者
//   J-switch 執行期切換 resizable 後仍可拖; 為 false 時根元素無樣式、無把手
//   J-touch  觸控拖把手不移動地圖; 其餘手指不影響本次拖曳; 彈窗內容可觸控捲動
//   J-show   把手於指標停留時顯示; 無法停留之裝置(hover: none)常態顯示
//
// 真實 user path(使用端): 點圖上之點 → 彈窗開啟(在點之上方)→ 按住把手拖曳 → 放開。操作皆為真滑鼠或觸控(觸控經 CDP Input.dispatchTouchEvent);
//   漏收放開以 CDP 送出「未按任何鍵之移動」模擬(瀏覽器於視窗外放開後移回時即送出此事件)。
//   第二個元件實例以 Vue 父層持有響應式 opt 掛載(同使用端用法), 每個把手各用一個新實例, 初始皆為 320×220; 圖磚以 route 回應(永不連外)。
//
// 標準圖政策: 無標準圖(語意斷言)。無 i18n, 單一變體。每個 it() 各自 new browser。
//
// 重要流程(spec bullets):
//   - E2E-P1 八個把手各以左鍵、觸控拖 (+40, −30): 寬高如下表; minHeight 為 100 時, 下緣往上拖得 190; 地圖中心不變
//   - E2E-P2 八個把手各以右鍵、中鍵拖曳: 尺寸不變、不發 resizing-change; 右鍵選單事件照常發出
//   - E2E-P3 八個把手各於拖曳途中漏收放開: 其後移動不再改變尺寸, 平移地圖使彈窗近上緣時翻轉到下方
//   - E2E-P4 八個把手各於左鍵拖曳途中按放右鍵: 與未按者同尺寸
//   - E2E-P5 八個把手各於按住不動時重繪(改面板文字、折線資料、popupResize.minWidth): 仍為當下尺寸, 放開後亦同
//   - E2E-P6 resizable 於彈窗開啟中切換 true→false→true、false→true: 其後左鍵、觸控皆可拖; false 時根元素無樣式、無把手
//   - E2E-P7 拖曳中第二指落下、移動與離開不影響; 彈窗內容可觸控捲動
//   - E2E-P8 把手之顯示: 可停留之裝置未停留時不顯示、停留時顯示; 無法停留者常態顯示
import assert from 'assert'
import launchE2eBrowser, { ensureE2eBrowser, PW_INSTALL_BUDGET_MS } from './tools/e2eLaunch.mjs'
import { closeE2eBrowser, assertE2eBrowsersClosed } from './tools/e2eNetGuard.mjs'
import { gotoApp, startServer, waitUntilExist } from './tools/e2e-setup.mjs'
import { routeCdnLocal } from './tools/e2eCdnLocal.mjs'

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAEBgIApD5fRAAAAABJRU5ErkJggg==', 'base64')

//各把手往外之方向 [x, y]
const OUT = {
    'top': [0, -1],
    'bottom': [0, 1],
    'left': [-1, 0],
    'right': [1, 0],
    'top-left': [-1, -1],
    'top-right': [1, -1],
    'bottom-left': [-1, 1],
    'bottom-right': [1, 1],
}
const DIRS = Object.keys(OUT)
//自 320×220 往外拖 d 像素後之尺寸(J-gain)
let outSize = (dir, d) => [OUT[dir][0] ? 320 + 2 * d : 320, OUT[dir][1] ? 220 + d : 220]
let mapDirs = (fn) => Object.fromEntries(DIRS.map((dir) => [dir, fn(dir)]))

//拖 (+40, −30) 後之尺寸(J-min: 下緣各向為 190, 夾至 200)
const SIZE_40_30 = {
    'top': [320, 250],
    'bottom': [320, 200],
    'left': [240, 220],
    'right': [400, 220],
    'top-left': [240, 250],
    'top-right': [400, 250],
    'bottom-left': [240, 200],
    'bottom-right': [400, 200],
}

describe('e2e-popupresize', function() {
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
    let cdp = null
    let errs = null
    beforeEach(async function() {
        browser = await launchE2eBrowser({ headless: true })
        errs = []
    })
    afterEach(async function() {
        if (browser) await closeE2eBrowser(browser)
        browser = null
        page = null
        cdp = null
    })
    after(assertE2eBrowsersClosed)

    let ev = (fn, arg) => page.evaluate(fn, arg)

    //開首頁(其元件建構子供各案另掛實例); 觸控經 CDP
    let open = async (ctxOpt = { hasTouch: true }) => {
        let ctx = await browser.newContext({ viewport: { width: 1000, height: 700 }, ...ctxOpt })
        //先掛「非本機一律中止、tile.local 回 1x1 圖」, 後掛 routeCdnLocal(後掛者優先), 首頁之外部 script 仍由本機副本供應
        await ctx.route('**/*', (route) => {
            let u = route.request().url()
            if (u.startsWith('http://tile.local/')) return route.fulfill({ body: PNG, headers: { 'access-control-allow-origin': '*', 'content-type': 'image/png' } })
            if (u.startsWith('http://127.0.0.1') || u.startsWith('data:') || u.startsWith('blob:')) return route.continue()
            return route.abort()
        })
        await routeCdnLocal(ctx)
        page = await ctx.newPage()
        page.on('pageerror', (e) => errs.push(String(e.message)))
        cdp = await ctx.newCDPSession(page)
        await gotoApp(page)
        await waitUntilExist(page, 'map canvas', () => !!document.querySelector('.maplibregl-canvas'), { timeout: 60000 })
    }

    //換上一個新實例(圖台 800x600 置於頁面左上, 點在正中央 (400,300)), 以真滑鼠或觸控點該點開啟彈窗; 彈窗內為可捲動之內容
    let mount = async (popupResize = {}, tap = false) => {
        await ev((popupResize2) => {
            let el = document.querySelector('.maplibregl-canvas')
            if (window.__d) {
                window.__d.parent.$destroy()
                window.__d.host.remove()
            }
            while (el && !(el.__vue__ && el.__vue__.getMapObject)) el = el.parentElement
            let Ctor = window.__d ? window.__d.Ctor : el.__vue__.constructor
            let Vue = Ctor.super
            let host = document.createElement('div')
            host.id = 'e2eHost'
            host.style.cssText = 'position:fixed;left:0;top:0;width:800px;height:600px;z-index:99999;background:#fff'
            document.body.appendChild(host)
            let holder = document.createElement('div')
            host.appendChild(holder)
            let parent = new Vue({
                data: {
                    opt: {
                        zoom: 6,
                        center: [0, 0],
                        projection: 'mercator',
                        panelBaseMaps: { terrainMap: {}, baseMaps: [{ name: 'base', url: 'http://tile.local/base/{z}/{x}/{y}.png', visible: true }] },
                        panelLabels: { title: 'T0' },
                        popupResize: { resizable: true, width: 320, height: 220, minWidth: 200, minHeight: 200, ...popupResize2 },
                        pointSets: [{ title: 'P', size: 12, visible: true, points: [{ title: 'p', latLng: [0, 0] }] }],
                        polylineSets: [{ title: 'L0', visible: true, latLngs: [[-2.5, -3], [-2.5, 3]] }],
                    },
                },
                render(h) {
                    let scopedSlots = {
                        'point-popup': () => h('div', { attrs: { id: 'e2eSlot' }, style: 'width:100%;height:100%;box-sizing:border-box;overflow:auto' }, [h('div', { style: 'height:1000px' }, ['content'])]),
                    }
                    return h('div', { style: 'width:800px;height:600px' }, [h(Ctor, { props: { opt: this.opt }, style: { width: '800px', height: '600px' }, scopedSlots, ref: 'wm' })])
                },
            }).$mount(holder)
            window.__d = { parent, vm: parent.$refs.wm, host, Ctor }
        }, popupResize)
        await waitUntilExist(page, '實例載入完成且點與折線已繪製', () => {
            let { vm } = window.__d
            let map = vm.mapLoaded && vm.state === 'idle' && vm.getMapObject()
            return !!map && map.queryRenderedFeatures([400, 300]).length > 0
        }, { timeout: 60000 })
        if (tap) await page.touchscreen.tap(400, 300)
        else await page.mouse.click(400, 300)
        await waitUntilExist(page, '彈窗開啟', () => !!document.querySelector('#e2eHost .maplibregl-popup #e2eSlot'))
        //縮放元件之事件依序記於 window.__ev; 右鍵選單事件記於 window.__menus(元素之類別名, 及是否被取消)
        await ev(() => {
            let cmp = document.querySelector('#e2eSlot').parentElement.__vue__
            window.__ev = []
            window.__menus = []
            cmp.$on('resizing-change', (v) => window.__ev.push(['resizing-change', v]))
            cmp.$on('resize', (v) => window.__ev.push(['resize', v.width, v.height]))
            if (!window.__menuOn) {
                window.__menuOn = true
                window.addEventListener('contextmenu', (e) => window.__menus.push([e.target.className, e.defaultPrevented]))
            }
        })
    }

    //等畫面靜止(圖台 state 為 idle、彈窗位置與大小連續數影格相同)且把手確為該處最上層之元素, 回把手中心
    let center = async (dir) => {
        await waitUntilExist(page, `畫面靜止且把手 ${dir} 可按到`, (d) => {
            let pop = document.querySelector('#e2eHost .maplibregl-popup')
            let el = pop && pop.querySelector(`.rpf-handle.${d}`)
            if (!el || window.__d.vm.state !== 'idle') {
                window.__still = null
                return false
            }
            let r = pop.getBoundingClientRect()
            let key = [r.x, r.y, r.width, r.height].join()
            let n = window.__still && window.__still.key === key ? window.__still.n + 1 : 0
            window.__still = { key, n }
            let b = el.getBoundingClientRect()
            window.__at = [Math.round(b.x + b.width / 2), Math.round(b.y + b.height / 2)]
            return n >= 3 && document.elementFromPoint(...window.__at) === el
        }, { arg: dir })
        return ev(() => window.__at)
    }
    //等 $nextTick 與其後兩影格(此時已排入之重繪與寫入皆完成)
    let settle = () => ev(() => window.__d.vm.$nextTick().then(() => new Promise((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(resolve))
    })))
    //彈窗外框之寬高
    let size = async () => {
        await settle()
        return ev(() => {
            let r = document.querySelector('#e2eSlot').parentElement.getBoundingClientRect()
            return [r.width, r.height]
        })
    }
    let events = () => ev(() => window.__ev)
    let mapCenter = () => ev(() => window.__d.vm.getMapObject().getCenter().toArray())
    let touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) })

    //各指標之按下、移動、放開
    let POINTERS = {
        mouse: {
            down: async (x, y) => {
                await page.mouse.move(x, y)
                await page.mouse.down()
            },
            move: (x, y) => page.mouse.move(x, y),
            up: () => page.mouse.up(),
        },
        touch: {
            down: (x, y) => touch('touchStart', [[x, y]]),
            move: (x, y) => touch('touchMove', [[x, y]]),
            up: () => touch('touchEnd', []),
        },
    }
    //分四步移動 (dx, dy)
    let moveBy = async (move, [x, y], [dx, dy]) => {
        for (let i = 1; i <= 4; i++) await move(x + dx * i / 4, y + dy * i / 4)
    }
    //拖曳一次, 回放開後之尺寸
    let drag = async (dir, pointer, d) => {
        let p = POINTERS[pointer]
        let c = await center(dir)
        await p.down(...c)
        await moveBy(p.move, c, d)
        await p.up()
        return size()
    }

    for (let [pointer, name] of [['mouse', '左鍵'], ['touch', '觸控']]) {
        it(`E2E-P1 八個把手以${name}拖曳: 寬高隨指標改變, 不小於 minWidth、minHeight; 地圖不動`, async function() {
            await open()
            let got = {}
            for (let dir of DIRS) {
                await mount()
                got[dir] = await drag(dir, pointer, [40, -30])
                assert.deepStrictEqual(await mapCenter(), [0, 0], `${dir}: 地圖中心不變`) //J-touch
            }
            assert.deepStrictEqual(got, SIZE_40_30) //J-rs、J-min、J-gain
            await mount({ minHeight: 100 })
            assert.deepStrictEqual(await drag('bottom', pointer, [40, -30]), [320, 190]) //J-min: 未觸及下限者不夾
            assert.deepStrictEqual(await events(), [['resizing-change', true], ['resize', 320, 190], ['resizing-change', false]])
            assert.deepStrictEqual(errs, [])
        })
    }

    it('E2E-P2 八個把手以右鍵、中鍵拖曳: 尺寸不變、不發事件; 右鍵選單事件照常發出', async function() {
        await open()
        let got = {}
        let want = {}
        await mount()
        for (let dir of DIRS) {
            for (let button of ['right', 'middle']) {
                let k = `${dir} ${button}`
                let c = await center(dir)
                await ev(() => {
                    window.__ev.length = 0
                    window.__menus.length = 0
                })
                await page.mouse.move(...c)
                await page.mouse.down({ button })
                await moveBy(POINTERS.mouse.move, c, OUT[dir].map((v) => v * 20))
                let during = await size()
                await page.mouse.move(...c) //回到把手上放開: 右鍵選單於放開時發出
                await page.mouse.up({ button })
                got[k] = { during, after: await size(), events: await events(), menus: await ev(() => window.__menus) }
                want[k] = { during: [320, 220], after: [320, 220], events: [], menus: button === 'right' ? [[`rpf-handle ${dir}`, false]] : [] } //J-rs
            }
        }
        assert.deepStrictEqual(got, want)
        assert.deepStrictEqual(errs, [])
    })

    it('E2E-P3 八個把手於拖曳途中漏收放開: 下一次移動即結束並保留當下尺寸, 其後彈窗可翻轉', async function() {
        await open()
        let got = {}
        for (let dir of DIRS) {
            await mount()
            let c = await center(dir)
            await POINTERS.mouse.down(...c)
            await moveBy(POINTERS.mouse.move, c, OUT[dir].map((v) => v * 20))
            let held = await size()
            for (let d of [30, 40]) await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: c[0] + OUT[dir][0] * d, y: c[1] + OUT[dir][1] * d, button: 'none', buttons: 0 })
            let lost = await size()
            let resizing = await ev(() => window.__d.vm._popupResizing)
            let evs = await events()
            await page.mouse.up() //還原驅動端記錄之按鍵狀態
            //平移地圖(真滑鼠拖圖台左下空白處往上 180px), 使彈窗上方放不下
            await page.mouse.move(60, 560)
            await page.mouse.down()
            await moveBy(POINTERS.mouse.move, [60, 560], [0, -180])
            await page.mouse.up()
            let flipped = await waitUntilExist(page, `${dir}: 彈窗翻轉到點之下方`, () => !!document.querySelector('#e2eHost .maplibregl-popup-anchor-top #e2eSlot'), { timeout: 5000 }).then(() => true, () => false)
            got[dir] = { held, lost, resizing, evs, flipped, after: await size() }
        }
        assert.deepStrictEqual(got, mapDirs((dir) => {
            let s = outSize(dir, 20)
            return { held: s, lost: s, resizing: false, evs: [['resizing-change', true], ['resize', ...s], ['resizing-change', false]], flipped: true, after: s } //J-free
        }))
        assert.deepStrictEqual(errs, [])
    })

    it('E2E-P4 八個把手於左鍵拖曳途中按放右鍵: 與未按者同尺寸', async function() {
        await open()
        let got = {}
        for (let dir of DIRS) {
            await mount()
            let at = (c, d) => [c[0] + OUT[dir][0] * d, c[1] + OUT[dir][1] * d]
            let c = await center(dir)
            await POINTERS.mouse.down(...c)
            await page.mouse.move(...at(c, 10))
            await page.mouse.move(...at(c, 20))
            let sizes = [await size()]
            await page.mouse.down({ button: 'right' })
            await page.mouse.up({ button: 'right' })
            await page.mouse.move(...at(c, 22))
            sizes.push(await size())
            await page.mouse.move(...at(c, 40))
            sizes.push(await size())
            await page.mouse.up()
            sizes.push(await size())
            got[dir] = sizes
        }
        assert.deepStrictEqual(got, mapDirs((dir) => [20, 22, 40, 40].map((d) => outSize(dir, d)))) //J-rs、J-free
        assert.deepStrictEqual(errs, [])
    })

    //拖曳途中之重繪: 改使用端之設定, 等元件採用(各回該設定之採用值)
    let CHANGES = {
        面板文字: {
            set: () => {
                window.__d.parent.opt.panelLabels.title = 'T1'
            },
            done: () => window.__d.vm.panelLabels.title === 'T1',
        },
        折線資料: {
            set: () => {
                window.__d.parent.opt.polylineSets[0].title = 'L1'
            },
            done: () => window.__d.vm.polylineSets[0].title === 'L1',
        },
        minWidth: {
            set: () => {
                window.__d.parent.opt.popupResize.minWidth = 210
            },
            done: () => window.__d.vm.popupResizeCfg.minWidth === 210,
        },
    }

    it('E2E-P5 八個把手於按住不動時重繪(面板文字、折線資料、popupResize.minWidth): 仍為當下尺寸, 放開後亦同', async function() {
        await open()
        let ks = Object.keys(CHANGES)
        let cases = [...DIRS.map((dir, i) => [dir, ks[i % 3]]), ...ks.filter((k) => k !== ks[DIRS.indexOf('right') % 3]).map((k) => ['right', k])] //右把手三種皆做
        let got = {}
        let want = {}
        for (let [dir, k] of cases) {
            await mount()
            let c = await center(dir)
            await POINTERS.mouse.down(...c)
            await moveBy(POINTERS.mouse.move, c, OUT[dir].map((v) => v * 20))
            await settle()
            await ev(CHANGES[k].set)
            await waitUntilExist(page, `${k} 已採用`, CHANGES[k].done)
            let held = await size()
            await page.mouse.up()
            got[`${dir} ${k}`] = [held, await size()]
            want[`${dir} ${k}`] = [outSize(dir, 20), outSize(dir, 20)] //J-redraw
        }
        assert.strictEqual(Object.keys(got).length, 10, '前提: 八個把手各一種, 右把手另兩種')
        assert.deepStrictEqual(got, want)
        assert.deepStrictEqual(errs, [])
    })

    it('E2E-P6 resizable 於彈窗開啟中切換: 其後左鍵、觸控皆可拖; 為 false 時根元素無樣式、無把手', async function() {
        await open()
        let root = () => ev(() => {
            let el = document.querySelector('#e2eSlot').parentElement
            return { style: el.style.cssText, handles: el.querySelectorAll('.rpf-handle').length }
        })
        let turn = async (v) => {
            await ev((v2) => {
                window.__d.parent.opt.popupResize.resizable = v2
            }, v)
            await waitUntilExist(page, `resizable 為 ${v}`, (v2) => window.__d.vm.popupResizeCfg.resizable === v2, { arg: v })
            await settle()
        }
        for (let pointer of ['mouse', 'touch']) {
            //true → false → true
            await mount()
            assert.strictEqual((await root()).handles, 8, '前提: 初始有八個把手')
            await turn(false)
            assert.deepStrictEqual(await root(), { style: '', handles: 0 }, `${pointer}: true → false`) //J-switch
            await turn(true)
            assert.strictEqual((await root()).handles, 8)
            assert.deepStrictEqual(await drag('right', pointer, [40, 0]), [400, 220], `${pointer}: true → false → true`) //J-switch
            //false → true
            await mount({ resizable: false })
            assert.deepStrictEqual(await root(), { style: '', handles: 0 }, `${pointer}: 初始 false`)
            await turn(true)
            assert.deepStrictEqual(await size(), [320, 220])
            assert.deepStrictEqual(await drag('top-left', pointer, [-20, -20]), [360, 240], `${pointer}: false → true`)
        }
        assert.deepStrictEqual(errs, [])
    })

    it('E2E-P7 拖曳中第二指落下、移動與離開不影響本次拖曳; 彈窗內容可觸控捲動', async function() {
        await open()
        await mount()
        let c = await center('right')
        let slot = await ev(() => {
            let r = document.querySelector('#e2eSlot').getBoundingClientRect()
            return [Math.round(r.x + 60), Math.round(r.y + 180)]
        })
        let scrollTop = () => ev(() => document.querySelector('#e2eSlot').scrollTop)
        await touch('touchStart', [c])
        await moveBy((x, y) => touch('touchMove', [[x, y]]), c, [20, 0])
        assert.deepStrictEqual(await size(), [360, 220], '前提: 第一指已在拖曳')
        let c2 = [c[0] + 20, c[1]]
        await touch('touchStart', [c2, slot])
        assert.deepStrictEqual(await size(), [360, 220], '第二指落下') //J-touch
        await touch('touchMove', [c2, [slot[0] + 30, slot[1] - 30]])
        assert.deepStrictEqual(await size(), [360, 220], '第二指移動')
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [{ x: slot[0] + 30, y: slot[1] - 30, id: 1 }] })
        assert.deepStrictEqual(await size(), [360, 220], '第二指離開')
        await touch('touchMove', [[c[0] + 40, c[1]]])
        assert.deepStrictEqual(await size(), [400, 220], '第一指續拖')
        await touch('touchEnd', [])
        assert.deepStrictEqual(await size(), [400, 220])
        assert.deepStrictEqual(await events(), [['resizing-change', true], ['resize', 400, 220], ['resizing-change', false]])
        //內容捲動
        await mount()
        await center('right') //等彈窗靜止
        assert.strictEqual(await scrollTop(), 0)
        await touch('touchStart', [slot])
        await moveBy((x, y) => touch('touchMove', [[x, y]]), slot, [0, -120])
        await waitUntilExist(page, '彈窗內容已捲動', () => document.querySelector('#e2eSlot').scrollTop > 50) //J-touch
        await touch('touchEnd', [])
        assert.deepStrictEqual(await size(), [320, 220])
        assert.deepStrictEqual(await mapCenter(), [0, 0])
        assert.deepStrictEqual(errs, [])
    })

    it('E2E-P8 把手之顯示: 可停留之裝置未停留時不顯示、停留時顯示; 無法停留者常態顯示', async function() {
        let opacities = () => ev(() => [...new Set([...document.querySelectorAll('.maplibregl-popup .rpf-handle')].map((el) => getComputedStyle(el).opacity))])
        //可停留
        await open({})
        assert.strictEqual(await ev(() => matchMedia('(hover: hover)').matches), true, '前提: 可停留')
        await mount()
        let c = await center('right')
        await page.mouse.move(60, 560)
        await waitUntilExist(page, '未停留時不顯示', () => getComputedStyle(document.querySelector('.maplibregl-popup .rpf-handle.right')).opacity === '0')
        assert.deepStrictEqual(await opacities(), ['0']) //J-show
        await page.mouse.move(...c)
        await waitUntilExist(page, '停留時顯示', () => getComputedStyle(document.querySelector('.maplibregl-popup .rpf-handle.right')).opacity === '1')
        //無法停留
        await open({ hasTouch: true, isMobile: true })
        assert.strictEqual(await ev(() => matchMedia('(hover: none)').matches), true, '前提: 無法停留')
        await mount({}, true)
        await center('right')
        assert.deepStrictEqual(await opacities(), ['1']) //J-show
        assert.deepStrictEqual(errs, [])
    })

})
