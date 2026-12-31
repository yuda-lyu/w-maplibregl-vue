// e2e: 三維模型(opt.modelSets, 規則帳本 R33)之繪製位置、疊序、點選、生命週期與說明
//
// 真實 user path(E2E-MD1, 5 步):
//   1. 開首頁(App.vue 範例選單)
//   2. 點主選單 model(子選單 modelSets 隨之顯示)
//   3. 看到地圖中央之三層地層模型(不給 projection)
//   4. 點擊模型 → 上方顯示所點部位與高程
//   5. 取消勾選 top → 該部位消失, 同處改點到其下之部位
// 真實 user path(E2E-MD17): 於圖層面板點模型之列 → 模型消失而點仍在 → 點圖徵之列 → 點消失 → 各再點一次 → 皆恢復; 繪圖環境遺失期間點選, 恢復後相符
// 按鈕全清單比對: 範例頁可點元素 = [三個部位勾選, opacity 滑桿, scaleZ 滑桿, 圖層面板之列, 地圖]; 兩滑桿所改之設定由 MD6、MD8、MD10 直接改 opt 驗, 圖層面板之列由 MD17 驗。
//
// 其餘各案於同頁另掛元件實例(引擎取自範例頁, 即 src 匯入者; 頁內工具 fixtures/modelSets.js), 以改 opt 觸發, 斷言走畫面像素、事件與主控台訊息。
// 兩個 dist 檔以 file:// 使用者由 e2e-fileprotocol E2E-F18、E2E-F19 驗。
//
// 規格句(以下代稱):
//   MD-place  模型與同經緯度之標記於畫面上相差 1px 內, 點選亦對應; 含三種投影設定、傾斜, 與自動投影跨層級 8 之過程
//   MD-order  任一格中模型皆在底圖與影像之上、向量圖徵之下
//   MD-depth  模型恆畫在底圖、地形與立體建物之上, 地形開或關、模型在地面上或下皆看得到
//   MD-bad    資料有誤者不顯示並說明哪個部位之第幾個元素; 可轉換之型別照常
//   MD-down   執行緒不能用者仍顯示, 說明一次
//   MD-err    地圖建不起來者依序送出 loading true、loading false、map-error, 畫面有說明, 其後之操作不拋錯
//   MD-pick   點到的是看得到之部位; 同一點有向量圖徵者由圖徵處理
//   MD-life   遺失恢復、增刪、換模型、多張地圖、反覆掛載、於使用端函數內銷毀皆正常, 不留執行緒與繪圖物件
//   MD-idle   移動中可畫簡化模型, 地圖靜止(idle)時已為完整模型
//   MD-none   沒有給 modelSets 者不加圖層; 平滑預設關閉
//   MD-panel  圖層面板每組模型一列, 勾選即顯示或隱藏而不重新載入, 他列不受影響(R28); 沒有引擎者不列, 載入失敗者照列
import assert from 'assert/strict'
import path from 'path'
import { fileURLToPath } from 'url'
import launchE2eBrowser, { ensureE2eBrowser, PW_INSTALL_BUDGET_MS } from './tools/e2eLaunch.mjs'
import { closeE2eBrowser, assertE2eBrowsersClosed } from './tools/e2eNetGuard.mjs'
import { gotoApp, startServer, waitUntilExist } from './tools/e2e-setup.mjs'
import { routeCdnLocal } from './tools/e2eCdnLocal.mjs'
import { routeBaseMapLocal, waitBaseMapReady } from './tools/e2eBaseMapLocal.mjs'
import { assertPic } from './tools/e2ePics.mjs'

const FP_TOOLS = fileURLToPath(new URL('./fixtures/modelSets.js', import.meta.url))
const RED = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mO4o6HxHwAFPAIs0Zo91QAAAABJRU5ErkJggg==' //[220, 40, 40]
const WHITE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg=='

describe('e2e-model', function() {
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
    beforeEach(async function() {
        browser = await launchE2eBrowser({ headless: true })
        let ctx = await browser.newContext({ viewport: { width: 1000, height: 760 } })
        await routeBaseMapLocal(ctx) //底圖與地形請求由本機替身供應, 其餘外部請求一律中止(須早於 routeCdnLocal)
        await routeCdnLocal(ctx)
        page = await ctx.newPage()
    })
    afterEach(async function() {
        if (browser) await closeE2eBrowser(browser)
        browser = null
        page = null
    })
    after(assertE2eBrowsersClosed)

    //開三維模型之範例頁
    let gotoExample = async () => {
        await gotoApp(page)
        await page.locator('.clsMainMenu-basic').getByText('model', { exact: true }).click()
        await waitUntilExist(page, '範例頁之模型已畫出', () => {
            let el = document.querySelector('.maplibregl-canvas')
            while (el && !(el.__vue__ && el.__vue__.getMapObject)) el = el.parentElement
            return !!el && !!el.__vue__.modelLayer && el.__vue__.modelLayer.getState().num > 0
        }, { timeout: 60000 })
    }
    //取範例頁之元件與引擎, 供另掛實例
    let gotoHost = async () => {
        await gotoExample()
        await page.addScriptTag({ path: path.resolve(FP_TOOLS) })
        await page.evaluate(() => {
            let el = document.querySelector('.maplibregl-canvas')
            while (el && !(el.__vue__ && el.__vue__.getMapObject)) el = el.parentElement
            let m = window.__m
            m.Cmp = el.__vue__.constructor
            m.Vue = m.Cmp.super
            m.Vue.config.errorHandler = (err, vm, info) => m.errs.push(`vue ${info} ${err.message}`)
            m.engine = el.__vue__.opt.modelEngine
        })
    }
    let run = (fun, arg) => page.evaluate(fun, arg)
    let assertNoErr = async (logs = []) => assert.deepEqual(await run(() => [window.__m.errs, window.__m.logs]), [[], logs])

    it('E2E-MD1 範例頁: 不給投影即看得到模型, 點擊顯示所點部位與高程, 關閉上層後點到其下之部位', async function() {
        await gotoExample()
        await waitBaseMapReady(page)
        let canvas = page.locator('.maplibregl-canvas')
        let box = await canvas.boundingBox()
        let click = async () => {
            await page.mouse.click(box.x + 300, box.y + 260)
            await waitUntilExist(page, '點選結果', () => document.querySelector('#modelmsg').innerText !== '')
            return page.locator('#modelmsg').innerText()
        }
        let first = await click()
        let m = /^top, z=(-?\d+)m$/.exec(first) // MD-pick
        assert.ok(m && Math.abs(Number(m[1])) <= 40, first) //上界面之高程為 -40～40
        await page.locator('input[data-part="top"]').click()
        await waitUntilExist(page, '改點到其下之部位', () => {
            let el = document.querySelector('.maplibregl-canvas')
            while (el && !(el.__vue__ && el.__vue__.getMapObject)) el = el.parentElement
            let r = el.__vue__.pickModel({ x: 300, y: 260 })
            return !!r && r.part === 'middle'
        })
        let before = await click()
        await page.waitForFunction((s) => document.querySelector('#modelmsg').innerText !== s, first)
        let second = await page.locator('#modelmsg').innerText()
        assert.match(second, /^middle, z=-?\d+m$/, `${before} → ${second}`)
        assert.ok(Number(/z=(-?\d+)m/.exec(second)[1]) < Number(m[1]))
    })

    for (let [name, projection, zooms] of [['預設(自動)', undefined, [3, 6, 7.5, 8, 8.5, 12]], ['globe', 'globe', [3, 6, 7.5, 8, 8.5, 11.5, 12]], ['mercator', 'mercator', [3, 6, 7.5, 8, 8.5, 12]]]) {
        it(`E2E-MD2 投影 ${name}: 各層級、傾斜 0 與 60, 模型與同經緯度之標記相差 1px 內, 點選位置亦同`, async function() {
            await gotoHost()
            await run(async (v) => {
                let m = window.__m
                let opt = m.genOpt({ modelSets: [], modelSetsClick: null })
                if (v === undefined) delete opt.projection
                else opt.projection = v
                m.mount(opt)
                await m.waitMap()
            }, projection)
            let types = new Set()
            for (let zoom of zooms) {
                for (let [pitch, bearing] of [[0, 0], [60, 25]]) {
                    //層級 3 傾斜 60 時, 畫面上方近地平線, 方塊扁於 1px
                    let r = await run((o) => window.__m.align(o), { zoom, pitch, bearing, ys: zoom === 3 && pitch ? [270, 380] : [170, 330] })
                    let at = `層級 ${zoom} 傾斜 ${pitch}: ${JSON.stringify(r)}`
                    assert.equal(r.n, 15, at) // MD-place
                    assert.ok(r.max <= 1, at)
                    assert.deepEqual([r.picks, r.dist <= 1], [0, true], at)
                    types.add(await run(() => window.__m.map().getProjection().type))
                }
            }
            assert.deepEqual([...types].sort(), projection === undefined ? ['globe', 'mercator'] : [projection], '前提: 所量之投影')
            await assertNoErr()
        })
    }

    it('E2E-MD3 自動投影跨層級 8 之動畫: 逐格皆看得到模型且位置不跳動', async function() {
        await gotoHost()
        let rows = await run(async () => {
            let m = window.__m
            let opt = m.genOpt({ center: [24, 121], zoom: 7.6, modelSets: [m.genSet({ origin: [24.3, 121.4], getModel: () => ({ parts: [{ key: 'A', color: '#f00' }], meshs: [m.box(-100, 0, 3000, { n: 1 })] }) })] })
            delete opt.projection
            m.mount(opt)
            await m.until(() => m.state().num > 0, '模型')
            let map = m.map()
            let gl = map.getCanvas().getContext('webgl2')
            let r = 14
            let rows = []
            map.on('render', () => {
                let q = map.project([121.4, 24.3])
                let [x0, y0] = [Math.round(q.x) - r, Math.round(q.y) - r]
                let w = 2 * r + 1
                let b = new Uint8Array(w * w * 4)
                gl.readPixels(x0, gl.canvas.height - y0 - w, w, w, gl.RGBA, gl.UNSIGNED_BYTE, b)
                let c = m.centroid({ w, h: w, b }, r, r, r, 'red')
                rows.push([map.getProjection().type, c ? Math.hypot(c.x + x0 - q.x, c.y + y0 - q.y) : null])
            })
            for (let [zoom, pitch] of [[8.4, 40], [7.6, 0]]) {
                let end = new Promise((resolve) => map.once('idle', resolve))
                map.easeTo({ zoom, pitch, duration: 1200 })
                await end
            }
            return rows
        })
        assert.ok(rows.length > 40 && new Set(rows.map((v) => v[0])).size === 2, `前提: 有跨過投影切換(${rows.length} 格)`)
        assert.equal(rows.filter((v) => v[1] === null).length, 0, '不見之格數') // MD-place
        assert.ok(Math.max(...rows.map((v) => v[1])) <= 1, `最大差 ${Math.max(...rows.map((v) => v[1]))}px`)
        await assertNoErr()
    })

    it('E2E-MD4 疊序: 加減底圖、影像、圖徵與調換次序之過程中, 每一格模型皆在底圖與影像之上、向量圖徵之下', async function() {
        await gotoHost()
        let r = await run(async ([RED, WHITE]) => {
            let m = window.__m
            m.mount(m.genOpt({ modelSets: [] }))
            await m.waitMap()
            let map = m.map()
            let { opt } = m.parent
            let kind = (id) => (/^(background|basemap|image|model|polygon|point|user)/.exec(id) || ['?'])[0]
            let bad = []
            let frames = 0
            let isTop = true //影像是否應在圖徵之下
            let drawn = [] //最近一格所畫之次序
            map.on('render', () => {
                let ks = drawn = map.getLayersOrder().map(kind)
                let i = ks.indexOf('model')
                if (i < 0) return
                frames++
                let isUnder = (k) => k === 'background' || k === 'basemap' || (k === 'image' && isTop)
                let isOver = (k) => k === 'polygon' || k === 'point'
                if (ks.slice(i).some(isUnder) || ks.slice(0, i).some(isOver)) bad.push(ks.join('<'))
            })
            let bm = (name, url, o = {}) => ({ name, url: `${url}#${name}`, colorShade: 'light', visible: true, opacity: 1, ...o })
            let img = (k) => ({ title: `i${k}`, visible: true, image: { url: RED, lngMin: 120.9, lngMax: 120.94, latMin: 23.92, latMax: 23.94 } })
            let ends = {}
            let has = (k) => map.getLayersOrder().filter((id) => kind(id) === k).length
            let getBases = () => String(map.getLayersOrder().filter((id) => kind(id) === 'basemap'))
            //改變後等應有之圖層數(型別對數目, 數目為 true 者至少一個)皆符且靜止, 記下所畫之次序與中央之顏色; 只調換底圖次序而不增減者以 null 等其次序改變。
            //不讀當下之 getLayersOrder: 元件於 idle 事件內重排圖徵, 模型於下一格繪製前才移回, 其間之次序不會畫出
            let step = async (name, want, fun) => {
                let ids = getBases()
                fun()
                await m.until(() => (want ? Object.entries(want).every(([k, n]) => (n === true ? has(k) > 0 : has(k) === n)) : getBases() !== ids), `${name} 之圖層`)
                await m.until(() => m.vm.state === 'idle', `${name} 後靜止`)
                let hue = m.hue(await m.color(300, 250)) //至少經過一格, 模型於該格繪製前移回
                ends[name] = [drawn.filter((v, i, a) => v !== a[i - 1]).join('<'), hue]
            }
            for (let b of [true, false]) {
                opt.displayOrderByType = isTop = b
                await step(`${b} 模型`, { model: 1 }, () => {
                    opt.modelSets = [m.genSet({ getModel: m.one('#0000ff') })]
                })
                await m.waitHue('blue')
                await step(`${b} 底圖`, { basemap: 1 }, () => {
                    opt.panelBaseMaps = { terrainMap: {}, baseMaps: [bm('a', RED)] }
                })
                await step(`${b} 圖徵`, { polygon: true, point: true }, () => {
                    opt.polygonSets = [{ title: 'g', latLngs: [[23.92, 120.9], [23.92, 120.94], [23.935, 120.94]] }]
                    opt.pointSets = [{ title: 'p', points: [{ latLng: [23.931, 120.925] }] }]
                })
                await step(`${b} 影像`, { image: 1 }, () => {
                    opt.imageSets = [img(0)]
                })
                await step(`${b} 換底圖並加疊加層`, { basemap: 2 }, () => {
                    opt.panelBaseMaps = { terrainMap: {}, baseMaps: [bm('c', WHITE), bm('d', RED, { colorShade: '' })] }
                })
                await step(`${b} 疊加層增為二`, { basemap: 3 }, () => {
                    opt.panelBaseMaps = { terrainMap: {}, baseMaps: [bm('c', WHITE), bm('d', RED, { colorShade: '' }), bm('e', WHITE, { colorShade: '' })] }
                })
                await step(`${b} 疊加層調換`, null, () => {
                    opt.panelBaseMaps = { terrainMap: {}, baseMaps: [bm('c', WHITE), bm('e', WHITE, { colorShade: '' }), bm('d', RED, { colorShade: '' })] }
                })
                await step(`${b} 疊加層減為一`, { basemap: 2 }, () => {
                    opt.panelBaseMaps = { terrainMap: {}, baseMaps: [bm('e', WHITE, { colorShade: '' }), bm('c', WHITE)] }
                })
                await step(`${b} 再加影像`, { image: 2 }, () => {
                    opt.imageSets = [img(0), img(1)]
                })
                await step(`${b} 使用端移走模型`, { model: 1 }, () => {
                    map.moveLayer('model-agg') //移到最上; 該格繪製前即移回
                })
                await step(`${b} 移除模型`, { model: 0 }, () => {
                    opt.modelSets = []
                })
                await step(`${b} 最後加模型`, { model: 1 }, () => {
                    opt.modelSets = [m.genSet({ getModel: m.one('#0000ff') })]
                })
                await step(`${b} 清空`, { model: 0, image: 0, polygon: 0, point: 0, basemap: 0 }, () => {
                    opt.modelSets = []; opt.imageSets = []; opt.pointSets = []; opt.polygonSets = []; opt.panelBaseMaps = { terrainMap: {}, baseMaps: [] }
                })
            }
            return { bad, frames, ends }
        }, [RED, WHITE])
        assert.deepEqual(r.bad, []) // MD-order
        assert.ok(r.frames > 30, `前提: 有逐格檢查(${r.frames} 格)`)
        let get = (k) => r.ends[k][0]
        assert.deepEqual(['true 模型', 'true 底圖', 'true 圖徵', 'true 影像', 'true 換底圖並加疊加層', 'true 疊加層增為二', 'true 疊加層調換', 'true 疊加層減為一', 'true 再加影像', 'true 使用端移走模型', 'true 最後加模型'].map(get), [
            'background<model', 'background<basemap<model', 'background<basemap<model<polygon<point',
            ...new Array(8).fill('background<basemap<image<model<polygon<point'),
        ])
        //不依型別排列者, 影像依加入先後在圖徵之上, 模型仍在圖徵之下
        assert.equal(get('false 最後加模型').replace(/polygon<point|point<polygon/, 'F'), 'background<basemap<model<F<image')
        assert.equal(r.ends['true 影像'][1], 'blue', '影像之上看得到模型')
        await assertNoErr()
    })

    it('E2E-MD5 地形開與關、模型在地面之上與之下: 四種組合於傾斜與正俯視皆看得到整個模型, 且點選得到; 立體建物亦不遮蔽模型', async function() {
        await gotoHost()
        await run(async () => {
            let m = window.__m
            m.mount(m.genOpt({ zoom: 13.5, modelSets: [], modelSetsClick: null }))
            await m.waitMap()
            //全為 500 公尺之地形圖磚: 高程 = -10000 + 0.1 * (65536 R + 256 G + B)
            let cv = document.createElement('canvas')
            cv.width = cv.height = 256
            let c = cv.getContext('2d')
            c.fillStyle = 'rgb(1, 154, 40)'
            c.fillRect(0, 0, 256, 256)
            m.dem = { terrainSource: { url: cv.toDataURL('image/png'), tileSize: 256, maxzoom: 12, encoding: 'mapbox' }, exaggeration: 1 }
        })
        let count = (o) => run(async ([RED, { projection, terrain, z, pitch, half = 500 }]) => {
            let m = window.__m
            let map = m.map()
            let { opt } = m.parent
            opt.projection = projection
            opt.panelBaseMaps = { terrainMap: terrain ? m.dem : {}, baseMaps: [{ name: 'red', url: RED, colorShade: 'light', visible: true, opacity: 1 }] }
            let key = `${projection}${terrain}${z}${pitch}${half}`
            opt.modelSets = [m.genSet({ key, getModel: () => ({ parts: [{ key: 'A', color: '#0f0' }], meshs: [m.box(z, z + 300, half)] }) })]
            map.jumpTo({ pitch })
            await m.until(() => !!map.getTerrain() === terrain && map.getLayersOrder().some((v) => v.indexOf('basemap-') === 0), '底圖與地形')
            //所畫之三角形數為上一格者, 故先重畫一格再讀: 換模型途中為 0, 新模型畫出後為 192
            await m.until(async () => m.isNow(key) && !!(await m.grab()) && m.state().num === 192 && m.vm.state === 'idle' && map.areTilesLoaded(), `${key} 靜止`)
            let g = await m.grab()
            let n = 0
            for (let i = 0; i < g.b.length; i += 4) if (m.hue([g.b[i], g.b[i + 1], g.b[i + 2]]) === 'green') n++
            let q = map.project([120.92, 23.93])
            return { n, high: Math.round(map.queryTerrainElevation([120.92, 23.93]) || 0), base: m.hue(m.at(g, 20, 480)), pick: [...Array(9).keys()].map((i) => m.vm.pickModel({ x: q.x, y: q.y - 160 + 40 * i })).filter((v) => v).length }
        }, [RED, o])
        //於畫面中央加一棟高 2000 公尺之立體建物(使用端自行加入, 在模型之下), 回傳隱藏模型時建物之像素數, 與顯示模型後模型之像素數
        let cover = () => run(async () => {
            let m = window.__m
            let map = m.map()
            let [w, e, s, n] = [120.91, 120.93, 23.92, 23.94]
            map.addLayer({
                id: 'user-tower',
                type: 'fill-extrusion',
                source: { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] } } },
                paint: { 'fill-extrusion-color': '#ffff00', 'fill-extrusion-height': 2000 },
            }, 'model-agg')
            let num = async (hue) => {
                let g = await m.grab()
                let n = 0
                for (let i = 0; i < g.b.length; i += 4) if (m.hue([g.b[i], g.b[i + 1], g.b[i + 2]]) === hue) n++
                return n
            }
            map.setLayoutProperty('model-agg', 'visibility', 'none')
            let yellow = await m.until(async () => {
                let n = await num('yellow')
                return n > 10000 && n
            }, '立體建物')
            map.setLayoutProperty('model-agg', 'visibility', 'visible')
            let green = await num('green')
            map.removeLayer('user-tower')
            map.removeSource('user-tower')
            return { yellow, green }
        })
        for (let projection of ['mercator', 'globe']) {
            //模型寬 12 公里, 自相機腳下延伸至建物之後
            let off = await count({ projection, terrain: false, z: 0, pitch: 60, half: 6000 })
            let r = await cover()
            assert.ok(off.n > 100000 && Math.abs(r.green / off.n - 1) < 0.01, `${projection} 立體建物: ${JSON.stringify([off, r])}`) // MD-depth
            for (let z of [700, -1500]) {
                for (let pitch of [50, 0]) {
                    let off = await count({ projection, terrain: false, z, pitch })
                    let on = await count({ projection, terrain: true, z, pitch })
                    let at = `${projection} 高程 ${z} 傾斜 ${pitch}: ${JSON.stringify([off, on])}`
                    assert.deepEqual([off.high, on.high], [0, 500], `前提: 地形之高程 ${at}`)
                    assert.deepEqual([off.base, on.base], ['red', 'red'], `前提: 底圖已畫出 ${at}`)
                    assert.ok(off.n > 3000 && Math.abs(on.n / off.n - 1) < 0.35 && off.pick > 0 && on.pick > 0, at) // MD-depth: 不被地形遮蔽; 開地形時相機隨地面高程抬升, 故大小略異
                }
            }
        }
        await assertNoErr()
    })

    it('E2E-MD6 模型資料有誤者不顯示並說明; 可轉換之型別與有瑕疵之樣式照常顯示', async function() {
        await gotoHost()
        let msgs = {
            '回傳 null': /getModel: 須回傳 \{ parts, meshs \}/,
            '拋錯': /getModel: 讀檔失敗$/,
            '拒絕': /getModel: 下載失敗$/,
            '索引越界': /meshs\[0\]\.index\[3\] 超出頂點數 150$/,
            '索引長度': /meshs\[0\]\.index 之長度/,
            '座標 NaN': /meshs\[0\]\.position\[7\] 不是有限數$/,
            '法向 Infinity': /meshs\[0\]\.normal\[2\] 不是有限數$/,
            '大地座標': /position\[1\] .*不可直接給大地座標/,
            '空網格': /沒有任何三角形/,
            'DataView': /position 為 DataView/,
            'BigInt 索引': /index 為 BigInt64Array/,
            'parts 含 null': /parts\[0\] 須為物件/,
            'meshs 含 null': /meshs\[0\] 須為物件/,
        }
        let rows = await run(async (bads) => {
            let m = window.__m
            m.mount(m.genOpt({ modelSets: [] }))
            await m.waitMap()
            //以一個方塊為底, 改其網格或部位
            let one = (f) => () => {
                let r = { parts: [{ key: 'A', color: '#f00' }], meshs: [m.box(-10, 0, 400)] }
                return f(r, r.meshs[0], r.parts[0]) || r
            }
            let cast = (k, T, f = (v) => v) => one((r, g) => {
                g[k] = T.from(g[k], f)
            })
            let cases = {
                '回傳 null': () => null,
                '拋錯': () => {
                    throw new Error('讀檔失敗')
                },
                '拒絕': () => Promise.reject(new Error('下載失敗')),
                '索引越界': one((r, g) => {
                    g.index[3] = 9999999
                }),
                '索引長度': one((r, g) => {
                    g.index = g.index.slice(0, 4)
                }),
                '座標 NaN': one((r, g) => {
                    g.position[7] = NaN
                }),
                '法向 Infinity': one((r, g) => {
                    g.normal[2] = Infinity
                }),
                '大地座標': one((r, g) => {
                    g.position = Float64Array.from(g.position, (v, i) => v + [250000, 2640000, 0][i % 3])
                }),
                '空網格': one((r, g) => {
                    g.index = new Uint32Array(0)
                }),
                'DataView': one((r, g) => {
                    g.position = new DataView(g.position.buffer)
                }),
                'BigInt 索引': one((r, g) => {
                    g.index = BigInt64Array.from(g.index, (v) => BigInt(v))
                }),
                'parts 含 null': one((r) => {
                    r.parts = [null]
                }),
                'meshs 含 null': one((r) => {
                    r.meshs = [null]
                }),
                '非同步': async () => m.two()(),
                'Float64 座標': cast('position', Float64Array),
                'Uint16 索引': cast('index', Uint16Array),
                'Uint8 索引': cast('index', Uint8Array),
                'Int16 法向': cast('normal', Int16Array, (v) => v * 32767),
                '一般陣列': one((r, g) => {
                    for (let k in g) g[k] = Array.from(g[k])
                }),
                'key 為 __proto__': one((r, g, p) => {
                    p.key = '__proto__'
                }),
                'key 為數字': one((r, g, p) => {
                    p.key = 5
                }),
                '無效顏色': one((r, g, p) => {
                    p.color = 'notacolor'
                }),
                '重複 key': () => {
                    let r = m.two()()
                    r.parts[1].key = 'A'
                    return r
                },
            }
            let rows = {}
            for (let [k, getModel] of Object.entries(cases)) {
                m.logs.length = 0
                m.parent.opt.modelSets = [m.genSet({ key: k, getModel })]
                //樣式有瑕疵者先說明而後顯示, 故不能以「有說明或已顯示」為準, 依該案應有之結果等
                await m.until(async () => {
                    if (!m.isNow(k)) return false
                    await m.grab()
                    return bads.includes(k) ? m.logs.length > 0 : m.state().num > 0
                }, k)
                let c = await m.color()
                let hit = m.vm.pickModel({ x: 400, y: 250 })
                rows[k] = [m.state().num > 0, c[0] === c[1] && c[1] === c[2] ? 'gray' : m.hue(c), hit ? hit.part : null, m.logs.slice()]
                m.parent.opt.modelSets = []
                await m.until(async () => {
                    await m.grab()
                    return m.state().num === 0
                }, `${k} 移除`)
            }
            return rows
        }, Object.keys(msgs))
        for (let [k, re] of Object.entries(msgs)) {
            assert.deepEqual(rows[k].slice(0, 3), [false, 'gray', null], k) // MD-bad
            assert.equal(rows[k][3].length, 1, k)
            assert.match(rows[k][3][0], re, k)
            assert.ok(rows[k][3][0].startsWith('[WMaplibreglVue] modelSets[0].getModel: '), k)
        }
        let okays = { '非同步': 'A', 'Float64 座標': 'A', 'Uint16 索引': 'A', 'Uint8 索引': 'A', 'Int16 法向': 'A', '一般陣列': 'A', 'key 為 __proto__': '__proto__', 'key 為數字': '' }
        for (let [k, part] of Object.entries(okays)) assert.deepEqual(rows[k], [true, 'red', part, []], k)
        assert.deepEqual(rows['無效顏色'].slice(0, 3), [true, 'gray', 'A'])
        assert.match(rows['無效顏色'][3].join(), /color 無法解析/)
        assert.deepEqual(rows['重複 key'].slice(0, 3), [true, 'red', 'A'])
        assert.match(rows['重複 key'][3].join(), /key 與前面之部位重複/)
        assert.equal(Object.keys(rows).length, Object.keys(msgs).length + Object.keys(okays).length + 2)
        assert.deepEqual(await run(() => window.__m.errs), [])
    })

    it('E2E-MD7 執行緒不能用(建立時拋錯、載入失敗): 兩個模型仍皆顯示, 說明一次, 不成為頁面錯誤', async function() {
        await gotoHost()
        for (let kind of ['throw', 'async']) {
            let r = await run(async (kind) => {
                let m = window.__m
                m.logs.length = 0
                let ws = m.countWorkers(() => {
                    if (kind === 'throw') throw new Error('blocked')
                    return 'blob:null/none'
                })
                let made = m.mount(m.genOpt({ modelSets: [m.genSet(), m.genSet({ key: 'h', origin: [23.945, 120.92], getModel: m.two(200) })] }))
                await m.until(() => m.state().num === 640, '兩個模型') //一個方塊 192 個三角形, 兩層共用之界面 32 個看不到而不畫, 故一個模型 320 個
                let r = [m.hue(await m.color()), m.state().isDown, m.logs.length, /背景執行緒不能使用/.test(m.logs[0]), ws.live, m.errs]
                made.parent.on = false
                ws.restore()
                return r
            }, kind)
            assert.deepEqual(r, ['red', true, 1, true, 0, []], kind) // MD-down
        }
    })

    it('E2E-MD8 地圖建不起來(沒有 WebGL2、其他原因): 事件依序送出並附原因, 畫面有說明或顯示插槽, 其後改設定、呼叫方法與銷毀皆不拋錯', async function() {
        await gotoHost()
        for (let reason of ['webgl2', 'other']) {
            for (let isSlot of [false, true]) {
                let r = await run(async ([reason, isSlot]) => {
                    let m = window.__m
                    m.ev.length = 0; m.logs.length = 0
                    let getContext = HTMLCanvasElement.prototype.getContext
                    let { ResizeObserver } = window
                    if (reason === 'webgl2') {
                        HTMLCanvasElement.prototype.getContext = function(t, ...a) {
                            return /webgl/.test(t) ? null : getContext.call(this, t, ...a)
                        }
                    }
                    else {
                        window.ResizeObserver = class {
                            constructor() {
                                throw new Error('observer blocked')
                            }
                        }
                    }
                    let made = m.mount(m.genOpt(), { slot: isSlot ? (h, v) => h('b', `S|${v.reason}|${v.message.slice(0, 16)}`) : null })
                    HTMLCanvasElement.prototype.getContext = getContext
                    window.ResizeObserver = ResizeObserver
                    let { vm, parent, host } = made
                    await vm.$nextTick()
                    let r = { ev: m.ev.slice(), text: vm.$el.innerText.trim(), loading: vm.$el.getAttribute('loading'), state: vm.$el.getAttribute('state'), kids: vm.$refs.panel.childElementCount, others: host.querySelectorAll('canvas, .clsPanel, .clsCorner').length }
                    Object.assign(parent.opt, { zoom: 10, center: [24, 121], projection: 'globe', maxPitch: 70, pointSets: [{ points: [{ latLng: [24, 121] }] }], modelSets: [m.genSet({ key: 'n' })] })
                    let calls = {
                        getMapObject: [], resize: [], resetTo2d: [], panTo: [[24, 121]], centerTo: [[24, 121]], pickModel: [{ x: 1, y: 1 }], modifyItemsVisible: [() => true], switchBaseMap: [0], setOverlayOpacity: [0, 0.5],
                    }
                    for (let [k, a] of Object.entries(calls)) vm[k](...a)
                    r.map = [vm.getMapObject(), vm.pickModel({ x: 1, y: 1 })]
                    window.dispatchEvent(new Event('resize'))
                    await m.until(() => m.isNow('n'), '其後之變更已處理')
                    parent.on = false
                    await vm.$nextTick()
                    host.remove()
                    r.logs = m.logs.filter((v) => /createMap error/.test(v)).length
                    r.errs = m.errs
                    return r
                }, [reason, isSlot])
                let at = `${reason} ${isSlot}`
                assert.deepEqual([r.ev.slice(0, 2), r.ev.length, r.ev[2].reason], [['loading:true', 'loading:false'], 3, reason], at) // MD-err
                assert.match(r.ev[2].message, reason === 'webgl2' ? /WebGL2/ : /^observer blocked$/)
                let text = reason === 'webgl2' ? 'WebGL2 is not available in this browser, so the map cannot be displayed.' : 'The map could not be created. See the browser console for details.'
                assert.equal(r.text, isSlot ? `S|${reason}|${r.ev[2].message.slice(0, 16)}` : text, at)
                assert.deepEqual([r.loading, r.state, r.kids, r.others, r.map, r.logs, r.errs], [null, 'moving', 0, 0, [null, null], 1, []], at)
            }
        }
    })

    it('E2E-MD9 點選: 以滑鼠點擊, 向量圖徵優先; 半透明者點得到, 關閉與全透明者點到其下; 相機在模型內者點到界面', async function() {
        await gotoHost()
        await run(async () => {
            let m = window.__m
            m.mount(m.genOpt({ polygonSetsClick: () => m.clicks.push('polygon'), polygonSets: [{ title: 'g', latLngs: [[23.931, 120.918], [23.931, 120.9195], [23.9325, 120.9195], [23.9325, 120.918]] }] }))
            await m.until(() => m.state().num > 0 && m.map().getLayersOrder().some((v) => v.indexOf('polygon-') === 0), '模型與多邊形')
            await m.until(() => m.vm.state === 'idle', '靜止')
        })
        let click = async (x, y) => {
            await run(() => {
                window.__m.clicks.length = 0
            })
            await page.mouse.click(x, y)
            await waitUntilExist(page, '點擊之處理', () => window.__m.clicks.length > 0)
            return run(() => window.__m.clicks)
        }
        let pt = await run(() => window.__m.map().project([120.91875, 23.93175]))
        assert.deepEqual(await click(pt.x, pt.y), ['polygon'], '圖徵優先') // MD-pick
        assert.deepEqual(await click(400, 250), ['A/0'])
        let r = await run(async () => {
            let m = window.__m
            let set = m.parent.opt.modelSets[0]
            let bg = await m.color(20, 480)
            let full = await m.color()
            let part = () => (m.vm.pickModel({ x: 400, y: 250 }) || {}).part
            let same = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 2)
            let r = { part: [part()] }
            set.parts.A.opacity = 0.5
            //半透明之 A 疊在 B 之上
            let blue = null
            await m.until(async () => (await m.color())[0] < full[0] - 20, '半透明')
            r.half = await m.color()
            r.part.push(part())
            set.parts.A.opacity = 0
            await m.waitHue('blue')
            blue = await m.color()
            r.isMixed = same(r.half, full.map((v, i) => 0.5 * v + 0.5 * blue[i]))
            r.part.push(part())
            set.parts.A.opacity = 1
            set.parts.A.visible = false
            await m.until(() => m.vm.modelSets[0].parts.get('A').visible === false, '關閉 A')
            r.hidden = same(await m.color(), blue)
            r.part.push(part())
            set.parts.B.visible = false
            await m.waitHue('')
            r.none = same(await m.color(), bg)
            r.part.push(part())
            set.parts.A.visible = set.parts.B.visible = true
            set.visible = false
            await m.until(() => !m.vm.modelSets[0].visible, '關閉模型')
            r.part.push(part())
            set.visible = true
            await m.waitHue('red')
            //抬升與垂直放大: 點選之高程為模型座標
            set.lift = 500; set.scaleZ = 4
            await m.until(() => m.vm.modelSets[0].lift === 500, '抬升')
            await m.grab()
            r.z = m.vm.pickModel({ x: 400, y: 250 }).point[2]
            //相機在模型內: 看到並點到兩部位之界面
            m.parent.opt.modelSets = [m.genSet({ key: 'big', getModel: () => ({ parts: [{ key: 'A', color: '#f00' }, { key: 'B', color: '#00f' }], meshs: [m.box(0, 9000, 5000), m.box(-200, 0, 5000)] }) })]
            await m.until(() => m.isNow('big'), '換模型')
            await m.waitHue('blue')
            r.part.push(part())
            //上下重疊之兩個模型: 不論給入次序, 看到並點到較近者
            r.both = []
            for (let k of [0, 1]) {
                let sets = [m.genSet({ key: `up${k}`, getModel: m.one('#ff0000') }), m.genSet({ key: `low${k}`, lift: -300, getModel: m.one('#0000ff') })]
                m.parent.opt.modelSets = k ? sets.reverse() : sets
                await m.until(async () => m.isNow(`${k ? 'low' : 'up'}${k}`) && !!(await m.grab()) && m.state().num === 384, '兩個模型')
                r.both.push(m.hue(await m.color()), part())
            }
            return r
        })
        assert.deepEqual(r.part, ['A', 'A', 'B', 'B', undefined, undefined, 'B'])
        assert.deepEqual(r.both, ['red', '#ff0000', 'red', '#ff0000'])
        assert.deepEqual([r.isMixed, r.hidden, r.none], [true, true, true], JSON.stringify(r))
        assert.ok(Math.abs(r.z) < 1e-6, String(r.z))
        await assertNoErr()
    })

    it('E2E-MD10 繪圖環境遺失與恢復: 模型再顯示而不重新載入, 期間之變更於恢復後生效, 不印警告', async function() {
        await gotoHost()
        let r = await run(async () => {
            let m = window.__m
            m.mount(m.genOpt())
            await m.waitHue('red')
            let map = m.map()
            let lose = async (change, hue) => {
                let ext = map.getCanvas().getContext('webgl2').getExtension('WEBGL_lose_context')
                let lost = new Promise((resolve) => map.once('webglcontextlost', resolve))
                ext.loseContext()
                await lost
                let pick = m.vm.pickModel({ x: 400, y: 250 })
                await change()
                await m.sleep(50) //遺失與恢復為兩個工作
                ext.restoreContext()
                await m.until(() => m.vm.mapLoaded && map.getStyle(), '恢復')
                await m.waitHue(hue)
                return [pick, m.state().num, m.calls]
            }
            let { opt } = m.parent
            let r = [await lose(() => {}, 'red'), await lose(() => {}, 'red')]
            r.push(await lose(async () => {
                opt.modelSets[0].parts.A.visible = false
                await m.until(() => !m.vm.modelSets[0].parts.get('A').visible, '遺失期間之變更')
            }, 'blue'))
            r.push(await lose(async () => {
                opt.modelSets = [m.genSet({ key: 'n', getModel: m.one('#00ff00') })]
                await m.until(() => m.isNow('n'), '遺失期間換模型')
            }, 'green'))
            r.push(await lose(async () => {
                opt.modelSets = []
                await m.until(() => m.vm.modelSets.length === 0, '遺失期間清空')
            }, ''))
            return { r, ids: map.getLayersOrder() }
        })
        assert.deepEqual(r, { r: [[null, 320, 1], [null, 320, 1], [null, 192, 1], [null, 192, 1], [null, 0, 1]], ids: ['background'] }) // MD-life
        await assertNoErr()
    })

    it('E2E-MD11 執行期增刪、調換與換模型: 只載入新給之模型, 載入途中移除或換掉者不顯示, 換模型與清空後再加入不累積繪圖物件', async function() {
        await gotoHost()
        let r = await run(async () => {
            let m = window.__m
            let live = m.countGl()
            let ws = m.countWorkers()
            let a = m.genSet({ key: 'a' })
            let b = m.genSet({ key: 'b', origin: [23.945, 120.92], getModel: m.two(200) })
            m.mount(m.genOpt({ modelSets: [a, b] }))
            let { opt } = m.parent
            let r = {}
            let num = async (n) => m.until(async () => {
                await m.grab()
                return m.state().num === n
            }, `三角形數 ${n}`)
            let idx = () => m.vm.pickModel({ x: 400, y: 250 }).kmodelSet
            await num(320 * 2)
            r.two = [m.calls, idx()]
            opt.modelSets = [b, a]
            await m.until(() => m.isNow('b'), '調換')
            r.swap = [m.calls, idx(), m.hue(await m.color())]
            opt.modelSets = [b]
            await m.waitHue('')
            r.del = [m.calls, m.state().num]
            opt.modelSets = [b, a]
            await m.waitHue('red')
            r.add = m.calls //移除後再加回者重新載入

            //載入途中移除、換掉: 各 getModel 由測試放行
            let gates = {}
            let slow = (k, color) => () => new Promise((resolve) => {
                gates[k] = () => resolve(m.one(color)())
            })
            opt.modelSets = [m.genSet({ key: 's', getModel: slow('gone', '#f00') })]
            await m.until(() => gates.gone, '開始載入')
            opt.modelSets = []
            await m.until(() => m.vm.modelSets.length === 0, '移除')
            //放行較晚才得之資料; 若仍被採用, 於下一個工作之前即已建立執行緒, 回傳所增加之執行緒數
            let release = async (k) => {
                let made = ws.made
                gates[k]()
                await m.sleep(20)
                await m.until(() => ws.live === 0, '執行緒結束')
                return ws.made - made
            }
            r.gone = await release('gone')
            opt.modelSets = [m.genSet({ key: 's', getModel: slow('old', '#f00') })]
            await m.until(() => gates.old, '開始載入')
            opt.modelSets[0].getModel = slow('new', '#0000ff')
            await m.until(() => gates.new, '換掉')
            gates.new()
            await m.waitHue('blue')
            r.late = [await release('old'), m.hue(await m.color())] //較晚才得之舊者

            //反覆換模型: 第二次起繪圖物件數不再增加
            let lives = []
            for (let i = 0; i < 8; i++) {
                let hue = i % 2 ? 'red' : 'green'
                opt.modelSets[0].getModel = m.one(i % 2 ? '#f00' : '#0f0')
                await m.waitHue(hue)
                lives.push(live())
            }
            r.lives = [new Set(lives.slice(2)).size === 1, lives]
            //反覆清空後再加入亦同
            let agains = []
            for (let i = 0; i < 5; i++) {
                opt.modelSets = []
                await m.waitHue('')
                opt.modelSets = [m.genSet({ key: 's', getModel: m.one('#0f0') })]
                await m.waitHue('green')
                agains.push(live())
            }
            r.agains = [new Set(agains.slice(1)).size === 1, agains]
            //換成有誤者: 不留下原模型
            opt.modelSets[0].getModel = () => {
                throw new Error('換成壞的')
            }
            await m.waitHue('')
            r.end = [m.state().num, ws.live]
            return r
        })
        assert.deepEqual([r.two, r.swap, r.del, r.add, r.gone, r.late, r.end], [[2, 0], [2, 1, 'red'], [2, 320], 3, 0, [0, 'blue'], [0, 0]]) // MD-life
        assert.ok(r.lives[0] && r.agains[0], `繪圖物件數 ${r.lives[1]}; 清空後再加入 ${r.agains[1]}`)
        await assertNoErr(['[WMaplibreglVue] modelSets[0].getModel: 換成壞的'])
    })

    it('E2E-MD12 同頁兩張地圖互不影響; 反覆掛載 20 次後不留執行緒、計時器與畫布', async function() {
        await gotoHost()
        let r = await run(async () => {
            let m = window.__m
            //未結束之計時器
            let timers = new Set()
            let { setTimeout: st, clearTimeout: ct } = window
            window.setTimeout = (f, ms, ...a) => {
                let id = st(() => {
                    timers.delete(id); f(...a)
                }, ms)
                timers.add(id)
                return id
            }
            window.clearTimeout = (id) => {
                timers.delete(id); ct(id)
            }
            let ws = m.countWorkers()
            let canvases = document.querySelectorAll('canvas').length
            let one = m.mount(m.genOpt())
            await m.waitHue('red')
            let two = m.mount(m.genOpt({ modelSets: [m.genSet({ getModel: m.one('#0000ff') })] }))
            await m.waitHue('blue')
            let r = {}
            two.parent.on = false
            await m.until(() => document.querySelectorAll('.e2eModelHost canvas').length === 1, '移除第二張')
            m.vm = one.vm; m.parent = one.parent
            r.first = m.hue(await m.color())
            r.busy = r.left = 0
            for (let i = 0; i < 20; i++) {
                if (ws.live > 0) r.busy++
                one.parent.on = false
                await one.parent.$nextTick()
                r.left += ws.live //載入途中移除者, 執行緒當下即終止, 不待其算完
                one.parent.on = true
                await one.parent.$nextTick()
                m.vm = one.parent.$refs.wm
                //一半於載入途中即移除, 其餘等模型畫出
                if (i % 2) await m.until(() => m.state().num > 0, `第 ${i} 次`)
                else await m.until(() => ws.live > 0 || m.state().num > 0, `第 ${i} 次開始載入`)
            }
            await m.waitHue('red')
            r.made = ws.made
            one.parent.on = false
            await one.parent.$nextTick()
            await m.until(() => ws.live === 0 && document.querySelectorAll('canvas').length === canvases, '執行緒與畫布')
            //元件之計時器: 銷毀當下即清除者, 其後不再增加; 範例頁之另一張地圖靜止而沒有計時器
            await m.until(() => [...timers].length <= 1, `計時器 ${timers.size}`, 5000)
            return r
        })
        assert.equal(r.first, 'red') // MD-life
        assert.ok(r.made >= 22 && r.busy > 0, `前提: 每次掛載皆有建立執行緒(${r.made}), 有於載入途中移除者(${r.busy})`)
        assert.equal(r.left, 0)
        await assertNoErr()
    })

    it('E2E-MD13 元件於使用端函數內被銷毀(getModel 同步與非同步、modelEngine): 不拋錯, 不留執行緒', async function() {
        await gotoHost()
        let r = await run(async () => {
            let m = window.__m
            let ws = m.countWorkers()
            let vm = null
            let num = 0
            let kill = () => {
                num++
                vm.$destroy()
            }
            let opts = {
                同步: m.genOpt({
                    modelSets: [m.genSet({
                        getModel: () => {
                            kill()
                            return m.two()()
                        }
                    })]
                }),
                非同步: m.genOpt({
                    modelSets: [m.genSet({
                        getModel: async () => {
                            await m.sleep(20)
                            kill()
                            return m.two()()
                        }
                    })]
                }),
                引擎: m.genOpt({
                    modelEngine: (...a) => {
                        let e = m.engine(...a)
                        kill()
                        return e
                    }
                }),
            }
            let calls = []
            for (let [k, opt] of Object.entries(opts)) {
                num = m.calls = 0
                let made = m.mount(opt)
                vm = made.vm
                await m.until(() => num === 1, k)
                await m.sleep(100) //其後之處理(若有)會於此期間拋錯
                made.host.remove()
                calls.push(m.calls)
            }
            return [num, ws.live, calls]
        })
        assert.deepEqual(r, [1, 0, [1, 1, 0]]) // MD-life: 建立引擎之途中即銷毀者, 不讀取模型
        await assertNoErr()
    })

    it('E2E-MD14 移動中畫簡化模型(軟體繪圖), 地圖發出 idle 時已為完整模型; 傾斜上限可至 90 度', async function() {
        await gotoHost()
        let r = await run(async () => {
            let m = window.__m
            let n = 130 //每面 33800 個三角形, 共 202800 個
            m.mount(m.genOpt({ maxPitch: 60, modelSets: [m.genSet({ getModel: () => ({ parts: [{ key: 'A', color: '#f00' }], meshs: [m.box(-100, 0, 400, { n })] }) })] }))
            await m.until(() => m.state().num === 12 * n * n, '完整模型')
            let map = m.map()
            let moving = []
            map.on('render', () => {
                if (map.isMoving()) moving.push([m.state().isLite, m.state().num])
            })
            //簡化於背景進行, 完成後之移動才用得到
            await m.until(async () => {
                let idle = new Promise((resolve) => map.once('idle', () => resolve(m.state())))
                map.easeTo({ center: [120.921 + Math.random() * 1e-3, 23.93], duration: 200 })
                let s = await idle
                if (s.isLite || s.num !== 12 * n * n) throw new Error(`idle 時 ${JSON.stringify(s)}`)
                return moving.at(-1)[1] < 12 * n * n
            }, '移動中為簡化模型', 30000)
            let r = { moving: moving.at(-1), soft: m.state().soft, hue: m.hue(await m.color()) }
            map.jumpTo({ pitch: 80 })
            r.pitch = [map.getPitch()]
            m.parent.opt.maxPitch = 85
            await m.until(() => map.getMaxPitch() === 85, '傾斜上限')
            map.jumpTo({ pitch: 80 })
            r.pitch.push(map.getPitch())
            await m.waitHue('red')
            //降低上限時傾斜角被拉回, 而父層之中心與層級不被改寫
            let { center, zoom } = m.parent.opt
            m.parent.opt.maxPitch = 40
            await m.until(() => map.getPitch() === 40, '拉回')
            r.pose = [m.parent.opt.center === center, m.parent.opt.zoom === zoom]
            return r
        })
        assert.equal(r.soft, true, '前提: 受測瀏覽器為軟體繪圖')
        assert.deepEqual([r.moving[0], r.moving[1] <= 70000, r.hue], [true, true, 'red'], JSON.stringify(r)) // MD-idle
        assert.deepEqual([r.pitch, r.pose], [[60, 80], [true, true]])
        await assertNoErr()
    })

    it('E2E-MD15 沒有給 modelSets 者不加圖層、不建立執行緒; antialias 只有 true 才開啟平滑', async function() {
        await gotoHost()
        let r = await run(async () => {
            let m = window.__m
            let ws = m.countWorkers()
            let r = []
            for (let antialias of [undefined, false, true]) {
                let opt = m.genOpt({ antialias })
                delete opt.modelSets
                let made = m.mount(opt)
                await m.waitMap()
                await m.until(() => m.vm.state === 'idle', '靜止')
                r.push([m.map().getCanvas().getContext('webgl2').getContextAttributes().antialias, m.map().getLayersOrder().join(), !!m.vm.modelLayer, ws.made])
                made.parent.on = false
                await made.parent.$nextTick()
            }
            return r
        })
        assert.deepEqual(r, [false, false, true].map((b) => [b, 'background', false, 0])) // MD-none
        await assertNoErr()
    })

    it('E2E-MD16 標準圖: 範例之地層模型(預設、半透明且關閉上層)', async function() {
        await gotoHost()
        await run(async () => {
            let m = window.__m
            let el = document.querySelector('.maplibregl-canvas')
            while (el && !(el.__vue__ && el.__vue__.getMapObject)) el = el.parentElement
            let { getModel } = el.__vue__.opt.modelSets[0]
            let parts = Object.fromEntries(['top', 'middle', 'base'].map((k) => [k, { visible: true, opacity: 1 }]))
            m.mount(m.genOpt({ zoom: 13.6, panelBaseMaps: { baseMaps: [], terrainMap: {} }, pointSets: [{ title: 'boreholes', points: [{ latLng: [23.931, 120.9215] }] }], modelSets: [m.genSet({ scaleZ: 2, parts, getModel })] }))
            await m.until(() => m.state().num > 0 && m.map().getLayersOrder().some((v) => v.indexOf('point-') === 0), '模型與點')
            m.map().jumpTo({ pitch: 60, bearing: -30 })
            await m.until(() => m.vm.state === 'idle', '靜止')
        })
        await assertPic(page, 'model', 'model-E2E-MD16-1-strata', { width: 800, height: 500 })
        await run(async () => {
            let m = window.__m
            let { parts } = m.parent.opt.modelSets[0]
            parts.top.visible = false
            parts.middle.opacity = 0.4
            await m.until(() => m.vm.modelSets[0].parts.get('middle').opacity === 0.4 && m.vm.state === 'idle', '樣式')
        })
        await assertPic(page, 'model', 'model-E2E-MD16-2-translucent', { width: 800, height: 500 })
        await assertNoErr()
    })

    //圖層面板之一列
    let getRow = (name) => page.locator('.e2eModelHost label', { hasText: name })
    let readRows = () => run(() => [...document.querySelectorAll('.e2eModelHost label')].map((el) => [el.querySelector('span > span').textContent, el.querySelector('input').checked]))
    //面板之更新較畫面晚(各有防抖), 先等列數相符再比對內容
    let waitRows = async (want) => {
        await waitUntilExist(page, `面板 ${want.length} 列`, (n) => document.querySelectorAll('.e2eModelHost label').length === n, { arg: want.length })
        assert.deepEqual(await readRows(), want)
    }

    it('E2E-MD17 圖層面板: 以滑鼠點模型之列即隱藏與恢復, 與點圖徵之列互不影響, 不重新載入; 繪圖環境遺失期間點選者, 恢復後相符', async function() {
        await gotoHost()
        await run(async () => {
            let m = window.__m
            m.mount(m.genOpt({
                pointSets: [{ title: 'boreholes', visible: true, type: 'circle', size: 12, fillColor: '#0000ff', lineWidth: 0, points: [{ latLng: m.toLatLng([23.93, 120.92], 600, 0) }] }],
                modelSets: [m.genSet({ key: 'x', title: '無效', origin: null }), m.genSet({ msg: '兩層地層' })], //無效者在前: 列序與 opt 之索引不同
            }))
            await m.waitHue('red')
            await m.waitHue('blue', 675, 250)
            await m.until(() => m.vm.state === 'idle', '靜止')
        })
        //畫面、點選、面板與 opt 四者
        let read = async () => {
            let r = await run(async () => {
                let m = window.__m
                let { opt } = m.parent
                let colors = [m.hue(await m.color()), m.hue(await m.color(675, 250))]
                let hit = m.vm.pickModel({ x: 400, y: 250 })
                return { colors, hit: hit && [hit.kmodelSet, hit.part], opt: [opt.modelSets[1].visible, opt.pointSets[0].visible], calls: m.calls }
            })
            return { ...r, rows: await readRows() }
        }
        let want = (isModel, isPoint) => ({
            colors: [isModel ? 'red' : '', isPoint ? 'blue' : ''],
            hit: isModel ? [1, 'A'] : null,
            opt: [isModel, isPoint],
            calls: 1, //切換皆不重新載入
            rows: [['boreholes', isPoint], ['模型', isModel]],
        })
        let waitHue = (hue, x = 400, y = 250) => run((a) => window.__m.waitHue(...a), [hue, x, y])
        await waitRows(want(true, true).rows)
        assert.deepEqual(await read(), want(true, true)) // MD-panel
        await assertPic(page, 'model', 'model-E2E-MD17-1-panel', { width: 800, height: 500 })

        await getRow('模型').locator('input').click()
        await waitHue('')
        assert.deepEqual(await read(), want(false, true))
        await assertPic(page, 'model', 'model-E2E-MD17-2-hidden', { width: 800, height: 500 })
        await getRow('boreholes').click()
        await waitHue('', 675)
        assert.deepEqual(await read(), want(false, false))
        await getRow('兩層地層').click() //點說明文字亦可
        await waitHue('red')
        assert.deepEqual(await read(), want(true, false))
        await getRow('boreholes').locator('input').click()
        await waitHue('blue', 675)
        assert.deepEqual(await read(), want(true, true))

        //遺失期間由顯示改為隱藏, 再於下一次遺失期間改為顯示
        for (let isModel of [false, true]) {
            await run(async () => {
                let map = window.__m.map()
                window.__ext = window.__ext || map.getCanvas().getContext('webgl2').getExtension('WEBGL_lose_context')
                let lost = new Promise((resolve) => map.once('webglcontextlost', resolve))
                window.__ext.loseContext()
                await lost
            })
            await getRow('模型').locator('input').click()
            await waitUntilExist(page, '遺失期間之勾選', (b) => window.__m.parent.opt.modelSets[1].visible === b, { arg: isModel })
            assert.deepEqual(await readRows(), want(isModel, true).rows)
            await run(async () => {
                let m = window.__m
                window.__ext.restoreContext()
                await m.until(() => m.vm.mapLoaded && m.map().getStyle(), '恢復')
            })
            await waitHue('blue', 675)
            await waitHue(isModel ? 'red' : '')
            assert.deepEqual(await read(), want(isModel, true), `遺失期間改為 ${isModel}`)
        }
        let logs = await run(() => window.__m.logs)
        assert.equal(logs.length, 1, logs.join()) //略過之組只說明一次
        assert.match(logs[0], /modelSets\[0\].*origin/)
        assert.deepEqual(await run(() => window.__m.errs), [])
    })

    it('E2E-MD18 圖層面板: 只有模型者亦出現; 沒有引擎者不列而補給後列出; 載入失敗者照列; 方法只留點者模型隨之隱藏', async function() {
        await gotoHost()
        await run(async () => {
            let m = window.__m
            let bad = () => {
                throw new Error('載入失敗')
            }
            m.mount(m.genOpt({ modelEngine: null, modelSets: [m.genSet({ title: '甲' }), m.genSet({ key: 'b', title: '乙', order: 1, getModel: bad })] }))
            await m.waitMap()
            await m.until(() => m.logs.length === 1, '沒有引擎之說明')
        })
        assert.deepEqual(await readRows(), []) // MD-panel
        await run(async () => {
            let m = window.__m
            m.parent.opt.modelEngine = m.engine
            await m.waitHue('red')
        })
        await waitRows([['乙', true], ['甲', true]])
        await run(async () => {
            let m = window.__m
            m.vm.modifyItemsVisible((v) => v.updatePath.startsWith('pointSets.'))
            await m.waitHue('')
        })
        assert.deepEqual(await readRows(), [['乙', false], ['甲', false]])
        await getRow('甲').locator('input').click()
        await run(() => window.__m.waitHue('red'))
        assert.deepEqual([await readRows(), await run(() => window.__m.calls)], [[['乙', false], ['甲', true]], 1])
        let logs = await run(() => window.__m.logs)
        assert.deepEqual([logs.length, /modelEngine/.test(logs[0]), logs[1]], [2, true, '[WMaplibreglVue] modelSets[1].getModel: 載入失敗'])
        assert.deepEqual(await run(() => window.__m.errs), [])
    })
})
