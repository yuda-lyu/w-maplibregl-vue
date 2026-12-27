// e2e: 數值設定之檢測於真地圖上之行為(影像四至略過、setOverlayOpacity 拒收、改 opt 之無效值取預設)
//
// 規格句(src/components/WMaplibreglVue.vue 之 @vue-prop 與公開方法說明, 以下代稱):
//   J-bounds imageSets[i].image 之 lngMin、lngMax、latMin、latMax 為必要值: 任一缺漏或非有效數字即略過該影像並警告, 不影響其他影像
//   J-setop  setOverlayOpacity(idx, val): val 須為 0~1 之有效數字(數字或數字字串), 無效或超界不改動任何資料並回 false
//   J-zoom   opt.zoom 非有限數、'0x10' 等無效值視為未給(取預設 6); 初始設定與執行期變更一致
//   J-level  clusterPointsLevelNum 為 1~16 之整數, 否則取預設 3(極大值不卡頁面)
//   J-size   pointSets[i].size 為 0 以上之數字或數字字串(字串轉為數字), 無效取預設 10; 為圓點之半徑(px)
//   J-lvarr  clusterPointsLevelRadius 各元素為 0 以上之數字或數字字串, 長度等於級數; 任一元素無效者整個取預設 [10,15,20]
//   J-tile   terrainMap 之 terrainSource.tileSize 為 16 以上之數字或數字字串, 無效取預設 256
//   J-anchor pointSets[i].popupAnchor 為兩個有限數(可為數字字串), 彈窗位置由該點之座標位移 [x,y](正x右移, 正y下移)
//   J-icon   iconSize 兩元素皆大於 0、iconAnchor 兩元素皆為有限數(可為數字字串); iconAnchor 為圖片內對到該點座標之位置(由左上角起算);
//            點只給 iconSize 與 iconAnchor 而沿用集合之圖片者, 以點之尺寸繪製, 同集合其他點之尺寸不變
//   J-free   沒有任何點使用之圖標圖片自地圖移除, 集合移除時一併移除; 他集合仍使用者保留(sgud/rule/rulebook_opts.md 之 R21)
//   J-copy   設定內讀取拋錯之鍵視為未給, 其餘設定與資料照常生效(同上)
//   J-coord  點、折線、多邊形之座標與等值線之剔除、保留多邊形: 各頂點為 [緯度, 經度], 皆為有效數字(數字或數字字串)且緯度在 ±90 內;
//            無效者只略過該點或該組並警告, 其餘照繪, 載入階段照常結束(sgud/rule/rulebook_opts.md 之 R25)
//   J-pan    panTo(latLng, opt): 座標同上, 無效即拋錯而不移動地圖; 依比率偏移後之緯度限於 ±90(同上)
//   J-same   初始設定與執行期變更之結果一致(J-size、J-lvarr、J-tile、J-anchor、J-icon、J-coord 各案皆驗)
//
// 真實 user path(使用端): 使用端以響應式 opt 掛載元件、改 opt、呼叫公開方法 setOverlayOpacity; 觀察地圖來源與圖層、繪製屬性、回傳值與 console 警告;
//   圖徵以真滑鼠點擊, 觀察 pointSetsClick 所收之點與彈窗位置。
//   第二個元件實例以 Vue 父層持有響應式 opt 掛載(同使用端用法); 圖磚、影像與 DEM 以 route 回應(永不連外)。
//
// 標準圖政策: 無標準圖(語意斷言)。無 i18n, 單一變體。每個 it() 各自 new browser。
//
// 重要流程(spec bullets):
//   - E2E-N1 一張有效影像與一張四至無效影像: 有效者有來源與圖層, 無效者皆無, console 警告為固定詞彙(不含傳入值), 無 pageerror
//   - E2E-N2 setOverlayOpacity: 'abc'、2、'0.5abc'、NaN 回 false, 實繪與 opt、元件資料不變; '0.35' 回 true, 三處皆 0.35
//   - E2E-N3 opt.zoom: 初始給 '0x10' 為 6; 改 10 為 10; 改 '0x10' 回 6 並寫回 opt
//   - E2E-N4 clusterPointsLevelNum: 初始 Infinity 可掛載且為 3 級; 改 5 為 5 級; 改 Infinity 回 3 級
//   - E2E-N5 圓點 size '20': 距中心 15px 可點到、25px 點不到; 改 6 後 15px 點不到; 改回 '20' 同初始; 改 'abc' 為半徑 10
//   - E2E-N6 clusterPointsLevelRadius ['12',15,20]: 叢集圓與數量兩圖層皆存在、可命中叢集且半徑為 12; 改 ['18','20','24'] 為 18; 改 ['abc',15,20] 取預設 10; 改回同初始
//   - E2E-N7 terrainSource.tileSize '256': 地形來源存在、其 tileSize 為 256 且地形生效; 依序改 512、'abc'、'512'、15、'512'、'256' 皆有地形, tileSize 為 512、256、512、256、512、256
//   - E2E-N8 popupAnchor ['3','-7'] 與 [3,-7] 之彈窗位置差 1px 內, 與 [0,0] 者差 (3,-7); 執行期變更同初始
//   - E2E-N9 iconSize ['20','30']、iconAnchor ['10','30']: 圖標內可點到、圖標外點不到; 點自給 [40,60]/[20,60] 而沿用集合圖片者依其尺寸命中; 執行期變更同初始
//   - E2E-N10 點之 iconSize 依序 30、31、32: 地圖上只留現行尺寸之圖片; 兩集合共用預設圖標者移除其一, 另一仍點得到; 全部移除後沒有圖標圖片; 期間 console 無找不到圖片之警告
//   - E2E-N11 設定六處之鍵讀取拋錯: 圖台照常載入, 圓點可點到且彈窗為該點, 改中心照常生效, 無 pageerror
//   - E2E-N12 初始設定各型別皆含座標無效者: 載入階段結束、面板出現, 有效之點、折線、多邊形、GeoJSON、等值線皆可命中而影像圖層存在, 赤道處無圖形, 警告各指明其組
//   - E2E-N13 折線、多邊形之座標為數字字串者可命中; 執行期數字 → 無效 → 字串, 依序為有、無、有
//   - E2E-N14 panTo ['3','5'] 加比率與 [3,5] 者之中心差 1e-6 內; [null,1] 拋錯而地圖不動; [60,121.5] 加 ratioVertical 0.5 於層級 0 不拋錯
import assert from 'assert'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import launchE2eBrowser, { ensureE2eBrowser, PW_INSTALL_BUDGET_MS } from './tools/e2eLaunch.mjs'
import { closeE2eBrowser, assertE2eBrowsersClosed } from './tools/e2eNetGuard.mjs'
import { gotoApp, startServer, waitUntilExist } from './tools/e2e-setup.mjs'
import { routeCdnLocal } from './tools/e2eCdnLocal.mjs'

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAEBgIApD5fRAAAAABJRU5ErkJggg==', 'base64')
const DEM = fs.readFileSync(fileURLToPath(new URL('../public/e2e-dem.png', import.meta.url)))
const CORS = { 'access-control-allow-origin': '*', 'content-type': 'image/png' }

//第二個實例之 opt; NaN、Infinity 經 page.evaluate 引數照傳
let optBase = () => ({
    zoom: '0x10',
    center: [0, 0],
    clusterPointsLevelNum: Infinity,
    panelBaseMaps: {
        baseMaps: [
            { name: 'base', url: 'http://tile.local/base/{z}/{x}/{y}.png', colorShade: 'x', visible: true },
            { name: 'ov', url: 'http://tile.local/ov/{z}/{x}/{y}.png', colorShade: '', visible: true, opacity: 0.6 },
        ],
    },
    imageSets: [
        { title: 'ok', visible: true, image: { url: 'http://tile.local/img/ok.png', lngMin: -10, lngMax: 10, latMin: -10, latMax: 10 } },
        { title: 'bad', visible: true, image: { url: 'http://tile.local/img/bad.png', lngMin: -10, lngMax: 10, latMin: -10, latMax: 'abc' } },
    ],
})

describe('e2e-numopts', function() {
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
    let errs = null
    let warns = null
    beforeEach(async function() {
        browser = await launchE2eBrowser({ headless: true })
        let ctx = await browser.newContext({ viewport: { width: 1000, height: 700 } })
        //先掛「非本機一律中止、tile.local 回 1x1 圖(DEM 回本機替身)」, 後掛 routeCdnLocal(後掛者優先), 首頁之外部 script 仍由本機副本供應
        await ctx.route('**/*', (route) => {
            let u = route.request().url()
            if (u.startsWith('http://tile.local/dem')) return route.fulfill({ body: DEM, headers: CORS })
            if (u.startsWith('http://tile.local/')) return route.fulfill({ body: PNG, headers: CORS })
            if (u.startsWith('http://127.0.0.1') || u.startsWith('data:') || u.startsWith('blob:')) return route.continue()
            return route.abort()
        })
        await routeCdnLocal(ctx)
        page = await ctx.newPage()
        errs = []
        warns = []
        page.on('pageerror', (e) => errs.push(String(e.message)))
        page.on('console', (m) => {
            if (m.type() === 'warning') warns.push(m.text())
        })
    })
    afterEach(async function() {
        if (browser) await closeE2eBrowser(browser)
        browser = null
        page = null
    })
    after(assertE2eBrowsersClosed)

    let ev = (fn, arg) => page.evaluate(fn, arg)

    //開首頁(取其元件建構子), 於頁內掛載第二個元件實例(父層持有響應式 opt), 等載入完成且靜止
    //有 pointSets 者於頁內補上 pointSetsClick(函數不可經 evaluate 之引數傳入), 所收之點依序記於 window.__hits; 另給插槽 point-popup, 其寬高固定
    //bombs 為讀取即拋錯之鍵, 如 'panelLabels.title'(存取器不可經 evaluate 之引數傳入)
    let mount = async (opt, bombs = []) => {
        await gotoApp(page)
        await waitUntilExist(page, 'map canvas', () => !!document.querySelector('.maplibregl-canvas'), { timeout: 60000 })
        await ev(([opt2, paths]) => {
            paths.forEach((path) => {
                let ks = path.split('.')
                let k = ks.pop()
                Object.defineProperty(ks.reduce((o, v) => o[v], opt2), k, {
                    enumerable: true,
                    configurable: true,
                    get() {
                        throw new Error('boom ' + path)
                    }
                })
            })
            let el = document.querySelector('.maplibregl-canvas')
            while (el && !(el.__vue__ && el.__vue__.getMapObject)) el = el.parentElement
            let Ctor = el.__vue__.constructor
            let Vue = Ctor.super
            let host = document.createElement('div')
            host.style.cssText = 'position:fixed;left:0;top:0;width:800px;height:500px;z-index:99999;background:#fff'
            document.body.appendChild(host)
            let holder = document.createElement('div')
            host.appendChild(holder)
            window.__hits = []
            window.__clicks = 0
            if (opt2.pointSets) opt2.pointSetsClick = (msg) => window.__hits.push(msg.point.title)
            let parent = new Vue({
                data: { opt: opt2 },
                render(h) {
                    let scopedSlots = opt2.pointSets ? { 'point-popup': ({ point }) => h('div', { style: 'width:60px;height:20px' }, [point.title]) } : {}
                    return h('div', { style: 'width:800px;height:500px' }, [h(Ctor, { props: { opt: this.opt }, style: { width: '800px', height: '500px' }, scopedSlots, ref: 'wm' })])
                },
            }).$mount(holder)
            window.__d = { parent, vm: parent.$refs.wm, host }
        }, [opt, bombs])
        await waitUntilExist(page, '第二個實例載入完成且靜止', () => window.__d.vm.mapLoaded === true && window.__d.vm.state === 'idle', { timeout: 60000 })
        let rect = await ev(() => {
            let { vm } = window.__d
            let map = vm.getMapObject()
            map.on('click', () => window.__clicks++)
            window.__idle = () => (vm.state === 'idle' && map.loaded() ? map : null)
            let r = map.getCanvas().getBoundingClientRect()
            return [r.x, r.y, r.width, r.height]
        })
        assert.deepStrictEqual(rect, [0, 0, 800, 500], '前提: 圖台佔滿頁面左上之 800x500(各案以頁面座標取樣)')
    }

    //圖徵各案之設定: 圖台 800x500、中心 [0,0]、固定平面投影, 故 [0,0] 之點在頁面座標 (400,250)
    let featOpt = (extra) => ({
        zoom: 6,
        center: [0, 0],
        projection: 'mercator',
        panelBaseMaps: { terrainMap: {}, baseMaps: [{ name: 'base', url: 'http://tile.local/base/{z}/{x}/{y}.png', colorShade: 'x', visible: true }] },
        ...extra,
    })
    //等條件成立; 各條件以 window.__idle(圖台靜止者回地圖, 否則回 null)起首, 使來源與圖磚皆已處理完才判定
    let ready = (label, fn, arg) => waitUntilExist(page, label, fn, { timeout: 30000, arg })
    //以真滑鼠點圖台中心旁 [dx,dy] 處, 回該次點擊由 pointSetsClick 收到之點(未點到者為空陣列; 地圖確有收到該次點擊)
    let click = async (dx, dy) => {
        let n = await ev(() => ({ clicks: window.__clicks, hits: window.__hits.length }))
        await page.mouse.click(400 + dx, 250 + dy)
        await waitUntilExist(page, `地圖收到點擊 [${dx},${dy}]`, (k) => window.__clicks > k, { timeout: 10000, arg: n.clicks })
        return ev((k) => window.__hits.slice(k), n.hits)
    }

    //以圖磚路徑找底圖之 raster 圖層, 回其繪製透明度
    let overlayPaint = () => ev(() => {
        let map = window.__d.vm.getMapObject()
        let st = map.getStyle()
        let l = st.layers.find((v) => v.type === 'raster' && (st.sources[v.source].tiles || [''])[0].includes('/ov/'))
        return map.getPaintProperty(l.id, 'raster-opacity')
    })
    let opacities = () => ev(() => ({
        vm: window.__d.vm.panelBaseMaps.baseMaps[1].opacity,
        opt: window.__d.parent.opt.panelBaseMaps.baseMaps[1].opacity,
    }))

    it('E2E-N1 一張有效影像與一張四至無效影像: 只略過無效者並以固定詞彙警告', async function() {
        await mount(optBase())
        await waitUntilExist(page, '有效影像之圖層', () => !!window.__d.vm.getMapObject().getLayer('image-layer-0'), { timeout: 30000 })
        let has = await ev(() => {
            let map = window.__d.vm.getMapObject()
            return {
                ok: [!!map.getSource('image-src-0'), !!map.getLayer('image-layer-0')],
                bad: [!!map.getSource('image-src-1'), !!map.getLayer('image-layer-1')],
            }
        })
        assert.deepStrictEqual(has, { ok: [true, true], bad: [false, false] }) //J-bounds
        let mine = warns.filter((s) => s.includes('[WMaplibreglVue] imageSets'))
        assert.ok(mine.length >= 1, `應有影像略過之警告, 實得 ${JSON.stringify(warns)}`)
        for (let s of mine) {
            assert.strictEqual(s, '[WMaplibreglVue] imageSets[1].image 之 lngMin、lngMax、latMin、latMax 須皆為有效數字, 略過該影像') //J-bounds 固定詞彙
        }
        assert.deepStrictEqual(errs, [])
    })

    it('E2E-N2 setOverlayOpacity: 無效或超界回 false 且不改任何資料, 有效回 true', async function() {
        await mount(optBase())
        assert.strictEqual(await overlayPaint(), 0.6)
        assert.deepStrictEqual(await opacities(), { vm: 0.6, opt: 0.6 })
        for (let bad of ['abc', 2, -0.1, '0.5abc', NaN, '', null]) {
            let r = await ev((v) => window.__d.vm.setOverlayOpacity(1, v), bad)
            assert.strictEqual(r, false, `輸入 ${String(bad)}`) //J-setop
            assert.strictEqual(await overlayPaint(), 0.6, `實繪 ${String(bad)}`)
            assert.deepStrictEqual(await opacities(), { vm: 0.6, opt: 0.6 }, `資料 ${String(bad)}`)
        }
        assert.strictEqual(await ev(() => window.__d.vm.setOverlayOpacity(1, '0.35')), true)
        assert.strictEqual(await overlayPaint(), 0.35)
        assert.deepStrictEqual(await opacities(), { vm: 0.35, opt: 0.35 })
        assert.deepStrictEqual(errs, [])
    })

    it('E2E-N3 opt.zoom 之無效值: 初始與執行期變更皆取預設 6', async function() {
        //固定平面投影: 層級跨越 8 時之自動投影切換會重新請求當時之圖磚, 下一幀又取消, 早於瀏覽器驅動攔截者會被連外守門計為未處置
        await mount({ ...optBase(), projection: 'mercator' })
        assert.strictEqual(await ev(() => window.__d.vm.getMapObject().getZoom()), 6) //J-zoom 初始
        await ev(() => {
            window.__d.parent.opt.zoom = 10
        })
        //另等圖台靜止才改下一次: 圖磚請求剛發出即因層級再變而被頁面取消者, 瀏覽器驅動不交給替身處置, 會被連外守門計為未處置
        await waitUntilExist(page, 'zoom 10 且靜止', () => window.__d.vm.getMapObject().getZoom() === 10 && window.__d.vm.state === 'idle', { timeout: 30000 })
        await ev(() => {
            window.__d.parent.opt.zoom = '0x10'
        })
        await waitUntilExist(page, 'zoom 回 6 並寫回', () => window.__d.vm.getMapObject().getZoom() === 6 && window.__d.parent.opt.zoom === 6, { timeout: 30000 }) //J-zoom 變更
        assert.deepStrictEqual(errs, [])
    })

    it('E2E-N4 clusterPointsLevelNum: 極大值取預設 3 級, 頁面不卡', async function() {
        await mount(optBase())
        let levels = () => ev(() => window.__d.vm.clusterOpts.levelRadius.length)
        assert.strictEqual(await levels(), 3) //J-level 初始
        await ev(() => {
            window.__d.parent.opt.clusterPointsLevelNum = 5
        })
        await waitUntilExist(page, '5 級', () => window.__d.vm.clusterOpts.levelRadius.length === 5, { timeout: 30000 })
        await ev(() => {
            window.__d.parent.opt.clusterPointsLevelNum = Infinity
        })
        await waitUntilExist(page, '回 3 級', () => window.__d.vm.clusterOpts.levelRadius.length === 3, { timeout: 30000 }) //J-level 變更
        assert.deepStrictEqual(errs, [])
    })

    it('E2E-N5 圓點 size 給數字字串者依其數值命中, 無效取預設 10, 初始與執行期變更一致', async function() {
        await mount(featOpt({ pointSets: [{ title: 's', type: 'circle', size: '20', points: [{ latLng: [0, 0], title: 'p' }] }] }))
        let drawn = (r) => ready(`半徑 ${r} 已繪出`, (a) => {
            let map = window.__idle()
            return !!map && map.queryRenderedFeatures({ layers: ['point-0-circle'] }).some((f) => f.properties._radius === a)
        }, r)
        let setSize = (v) => ev((v2) => {
            window.__d.parent.opt.pointSets[0].size = v2
        }, v)
        await drawn(20)
        assert.deepStrictEqual([await click(15, 0), await click(25, 0)], [['p'], []]) //J-size 初始
        await setSize(6)
        await drawn(6)
        assert.deepStrictEqual([await click(4, 0), await click(15, 0)], [['p'], []]) //J-size 有效數字
        await setSize('20')
        await drawn(20)
        assert.deepStrictEqual([await click(15, 0), await click(25, 0)], [['p'], []]) //J-same
        await setSize('abc')
        await drawn(10)
        assert.deepStrictEqual([await click(8, 0), await click(15, 0)], [['p'], []]) //J-size 無效取預設
        assert.deepStrictEqual(errs, [])
    })

    it('E2E-N6 clusterPointsLevelRadius 含數字字串者叢集兩圖層皆存在且可命中, 含無效元素者整個取預設', async function() {
        let d = 0.01 //四點對稱於 [0,0], 叢集之中心即圖台中心
        await mount(featOpt({
            clusterPoints: true,
            clusterPointsLevelRadius: ['12', 15, 20],
            pointSets: [{ title: 's', type: 'circle', size: 6, points: [[d, d], [d, -d], [-d, d], [-d, -d]].map((latLng, i) => ({ latLng, title: `p${i}` })) }],
        }))
        //叢集圓之外緣為半徑加線寬 2; 於圖台中心旁 dx 處查詢是否命中叢集
        let hits = (dxs) => ev((vs) => {
            let map = window.__d.vm.getMapObject()
            return {
                layers: ['point-0-cluster-circle', 'point-0-cluster-count'].map((id) => !!map.getLayer(id)),
                counts: vs.map((dx) => map.queryRenderedFeatures([400 + dx, 250], { layers: ['point-0-cluster-circle'] }).map((f) => f.properties.point_count)),
            }
        }, dxs)
        let drawn = (r) => ready(`叢集半徑 ${r} 已繪出`, (a) => {
            let map = window.__idle()
            return !!map && window.__d.vm.clusterOpts.levelRadius[0] === a && !!map.getLayer('point-0-cluster-circle') && map.queryRenderedFeatures([400, 250], { layers: ['point-0-cluster-circle'] }).length > 0
        }, r)
        let setRadius = (v) => ev((v2) => {
            window.__d.parent.opt.clusterPointsLevelRadius = v2
        }, v)
        await drawn(12)
        let r12 = { layers: [true, true], counts: [[4], []] }
        assert.deepStrictEqual(await hits([11, 17]), r12) //J-lvarr 初始
        await setRadius(['18', '20', '24'])
        await drawn(18)
        assert.deepStrictEqual(await hits([17, 23]), r12) //J-lvarr 執行期
        await setRadius(['abc', 15, 20])
        await drawn(10)
        assert.deepStrictEqual(await hits([9, 15]), r12) //J-lvarr 任一元素無效
        await setRadius(['12', 15, 20])
        await drawn(12)
        assert.deepStrictEqual(await hits([11, 17]), r12) //J-same
        //真滑鼠移入叢集, 游標改為可點
        await page.mouse.move(400, 400)
        await page.mouse.move(400, 250, { steps: 5 })
        await waitUntilExist(page, '移入叢集之游標', () => window.__d.vm.getMapObject().getCanvas().style.cursor === 'pointer', { timeout: 10000 })
        assert.deepStrictEqual(errs, [])
    })

    it('E2E-N7 terrainSource.tileSize 給數字字串或無效值者地形皆生效', async function() {
        let opt = featOpt({})
        opt.panelBaseMaps.terrainMap = {
            terrainSource: { url: 'http://tile.local/dem/{z}/{x}/{y}.png', encoding: 'terrarium', tileSize: '256', maxzoom: 0 },
            exaggeration: 1.5,
        }
        await mount(opt)
        let applied = (v) => ready(`地形來源之 tileSize 為 ${v}`, (a) => {
            let map = window.__idle()
            return !!map && !!map.getSource('terrain-src') && map.getSource('terrain-src').tileSize === a && !!map.getTerrain()
        }, v)
        await applied(256) //J-tile 初始
        assert.deepStrictEqual(await ev(() => window.__d.vm.getMapObject().getTerrain()), { source: 'terrain-src', exaggeration: 1.5 })
        //相鄰兩次之結果值不同, 每次等到新值即證明該次變更已套用
        for (let [v, exp] of [[512, 512], ['abc', 256], ['512', 512], [15, 256], ['512', 512], ['256', 256]]) {
            await ev((v2) => {
                window.__d.parent.opt.panelBaseMaps.terrainMap.terrainSource.tileSize = v2
            }, v)
            await applied(exp) //J-tile 執行期、J-same
        }
        assert.deepStrictEqual(errs, [])
    })

    it('E2E-N8 popupAnchor 給數字字串者彈窗位置同數字', async function() {
        await mount(featOpt({ pointSets: [{ title: 's', type: 'circle', size: 20, popupAnchor: ['3', '-7'], points: [{ latLng: [0, 0], title: 'p' }] }] }))
        //點圓點下半部(彈窗在上方, 不遮住點擊處), 回新開彈窗之左上角
        let popupPos = async (anchor) => {
            await ready(`popupAnchor ${JSON.stringify(anchor)} 已套用`, (a) => {
                let map = window.__idle()
                return !!map && JSON.stringify(window.__d.vm.pointSets[0].popupAnchor) === a && map.queryRenderedFeatures([400, 262], { layers: ['point-0-circle'] }).length > 0
            }, JSON.stringify(anchor))
            await ev(() => window.__d.host.querySelectorAll('.maplibregl-popup').forEach((el) => el.setAttribute('data-old', '')))
            assert.deepStrictEqual(await click(0, 12), ['p'])
            await waitUntilExist(page, '新開之彈窗', () => !!window.__d.host.querySelector('.maplibregl-popup:not([data-old])'), { timeout: 10000 })
            return ev(() => {
                let r = window.__d.host.querySelector('.maplibregl-popup:not([data-old])').getBoundingClientRect()
                return [r.x, r.y, r.width]
            })
        }
        let setAnchor = (v) => ev((v2) => {
            window.__d.parent.opt.pointSets[0].popupAnchor = v2
        }, v)
        let near = (a, b, label) => assert.ok(Math.abs(a[0] - b[0]) <= 1 && Math.abs(a[1] - b[1]) <= 1, `${label}: ${JSON.stringify([a, b])}`)
        let str = await popupPos(['3', '-7'])
        assert.ok(str[2] >= 60, `彈窗已有內容, 寬 ${str[2]}`)
        await setAnchor([0, 0])
        let zero = await popupPos([0, 0])
        await setAnchor([3, -7])
        let num = await popupPos([3, -7])
        await setAnchor(['3', '-7'])
        let str2 = await popupPos(['3', '-7'])
        near(str, num, '數字字串同數字') //J-anchor
        near(str, [zero[0] + 3, zero[1] - 7], '由 [0,0] 位移 (3,-7)') //J-anchor
        near(str2, str, '執行期變更同初始') //J-same
        assert.deepStrictEqual(errs, [])
    })

    it('E2E-N9 iconSize、iconAnchor 給數字字串者依其數值命中, 點自給尺寸而沿用集合圖片者依點之尺寸', async function() {
        let icon = `data:image/png;base64,${PNG.toString('base64')}`
        let x = 1.5 * 512 * 64 / 360 //層級 6 時經度 1.5 度之像素數
        await mount(featOpt({
            pointSets: [{
                title: 's',
                type: 'icon',
                iconSrc: icon,
                iconSize: ['20', '30'],
                iconAnchor: ['10', '30'],
                points: [
                    { latLng: [0, -1.5], title: 'a' },
                    { latLng: [0, 1.5], title: 'b', iconSize: ['40', '60'], iconAnchor: ['20', '60'] },
                ],
            }],
        }))
        //圖片換新後另等一次 idle 事件: 圖標之命中範圍於引擎下一次放置完成才換新, map.loaded() 不含放置是否完成
        let drawn = async (w) => {
            await ready(`集合圖片寬 ${w} 已繪出`, (a) => {
                let map = window.__idle()
                let img = map ? map.getImage('point-icon-ps-0') : null
                return !!img && img.data.width === a && map.queryRenderedFeatures({ layers: ['point-0-symbol'] }).length >= 2
            }, w)
            await ev(() => new Promise((resolve) => {
                let map = window.__d.vm.getMapObject()
                map.once('idle', () => resolve())
                map.triggerRepaint()
            }))
        }
        //先點空白處關閉前一輪之彈窗, 其後先點不到之處、再點得到之處(彈窗在圖標上方, 會遮住其後之點擊)
        let probe = async (cx, misses, hits) => {
            assert.deepStrictEqual(await click(0, 150), [])
            let r = { misses: [], hits: [] }
            for (let [dx, dy] of misses) r.misses.push(...await click(cx + dx, dy))
            for (let [dx, dy] of hits) {
                r.hits.push(...await click(cx + dx, dy))
                await click(0, 150)
            }
            return r
        }
        let small = [[[0, -50], [18, -15], [0, 8]], [[0, -25], [7, -4]]] //圖標佔座標左右各 10、其上 30
        let large = [[[0, -72], [27, -30], [0, 8]], [[0, -50], [17, -4]]] //圖標佔座標左右各 20、其上 60
        await drawn(20)
        assert.deepStrictEqual(await probe(-x, ...small), { misses: [], hits: ['a', 'a'] }) //J-icon 初始
        assert.deepStrictEqual(await probe(x, ...large), { misses: [], hits: ['b', 'b'] }) //J-icon 點自給尺寸
        await ev(() => {
            Object.assign(window.__d.parent.opt.pointSets[0], { iconSize: ['40', 60], iconAnchor: [20, '60'] })
        })
        await drawn(40)
        assert.deepStrictEqual(await probe(-x, ...large), { misses: [], hits: ['a', 'a'] }) //J-icon 執行期
        await ev(() => {
            Object.assign(window.__d.parent.opt.pointSets[0], { iconSize: ['20', '30'], iconAnchor: ['10', '30'] })
        })
        await drawn(20)
        assert.deepStrictEqual(await probe(-x, ...small), { misses: [], hits: ['a', 'a'] }) //J-same
        assert.deepStrictEqual(await probe(x, ...large), { misses: [], hits: ['b', 'b'] }) //J-same
        assert.deepStrictEqual(errs, [])
    })

    it('E2E-N10 圖標圖片之回收: 只留現行使用者, 共用者不受另一集合移除影響, 全部移除後為 0', async function() {
        let icon = `data:image/png;base64,${PNG.toString('base64')}`
        let sized = (w) => ({ key: 'sized', type: 'icon', iconSrc: icon, iconSize: [20, 20], iconAnchor: [10, 20], points: [{ latLng: [2, 0], title: 's', iconSize: [w, 20] }] })
        let def = (key, lng) => ({ key, type: 'icon', points: [{ latLng: [0, lng], title: key }] })
        let a = def('a', -1.5)
        let b = def('b', 1.5)
        await mount(featOpt({ pointSets: [sized(30), a, b] }))
        let set = (sets) => ev((v) => {
            window.__d.parent.opt.pointSets = v
        }, sets)
        //圖片鍵恰為 keys 且圖台靜止
        let waitKeys = (keys) => ready(`圖標圖片為 ${JSON.stringify(keys)}`, (ks) => {
            let map = window.__idle()
            return !!map && JSON.stringify(map.listImages().filter((k) => k.startsWith('point-icon-')).sort()) === JSON.stringify(ks)
        }, keys)
        let count = (kid) => ev((k) => {
            let map = window.__d.vm.getMapObject()
            return map.getLayer(`point-k-${k}-symbol`) ? map.queryRenderedFeatures({ layers: [`point-k-${k}-symbol`] }).length : 0
        }, kid)
        let waitCount = (kid, n) => ready(`集合 ${kid} 繪出 ${n} 點`, ([k, m]) => {
            let map = window.__idle()
            return !!map && !!map.getLayer(`point-k-${k}-symbol`) && map.queryRenderedFeatures({ layers: [`point-k-${k}-symbol`] }).length === m
        }, [kid, n])
        await waitKeys(['point-icon-default', 'point-icon-psz-30x20-k-sized'])
        for (let w of [31, 32]) {
            await set([sized(w), a, b])
            await waitKeys(['point-icon-default', `point-icon-psz-${w}x20-k-sized`]) //J-free
            await waitCount('sized', 1)
        }
        await set([b])
        await waitKeys(['point-icon-default']) //J-free
        await waitCount('b', 1)
        assert.deepStrictEqual([await count('a'), await count('sized')], [0, 0])
        let x = await ev(() => window.__d.vm.getMapObject().project([1.5, 0]).x - 400)
        assert.deepStrictEqual(await click(x, -15), ['b']) //J-free
        await set([])
        await waitKeys([]) //J-free
        assert.deepStrictEqual([errs, warns.filter((s) => /could not be loaded/.test(s))], [[], []])
    })

    it('E2E-N11 設定內有讀取拋錯之鍵: 圖台、其餘設定與資料照常', async function() {
        await mount(featOpt({
            panelLabels: { title: 'T' },
            panelItems: {},
            popupResize: { resizable: true },
            clusterPoints: false,
            pointSets: [{ title: 's', size: 20, points: [{ latLng: [0, 0], title: 'a' }, { latLng: [0, 1.5], title: 'b' }] }],
        }), ['panelLabels.title', 'panelItems.position', 'popupResize.width', 'popupPosition', 'pointSets.0.msg', 'pointSets.0.points.1.fillColor'])
        await ready('兩點已繪出', () => {
            let map = window.__idle()
            return !!map && !!map.getLayer('point-0-circle') && map.queryRenderedFeatures({ layers: ['point-0-circle'] }).length === 2
        })
        assert.deepStrictEqual(await click(0, 0), ['a']) //J-copy
        await waitUntilExist(page, '彈窗', () => /a/.test((document.querySelector('.maplibregl-popup') || {}).textContent || ''))
        await ev(() => {
            window.__d.parent.opt.center = [0, 1.5]
        })
        await ready('中心已改', () => {
            let map = window.__idle()
            return !!map && Math.abs(map.getCenter().lng - 1.5) < 1e-6
        })
        assert.deepStrictEqual(await click(0, 0), ['b']) //J-copy
        assert.deepStrictEqual(errs, [])
    })

    //[lat, lng] 所在處之圖層(由上而下, 不重複; 圖台中心 [0,0]、層級 6)
    let layersAt = (lat, lng) => ev((ll) => {
        let map = window.__d.vm.getMapObject()
        return [...new Set(map.queryRenderedFeatures(map.project(ll)).map((f) => f.layer.id))]
    }, [lng, lat])

    it('E2E-N12 初始設定含無效座標之點、折線、多邊形、等值線: 載入階段照常結束, 有效者皆繪出, 赤道處無圖形', async function() {
        let box = (lat, lng) => [[lat, lng], [lat, lng + 1], [lat + 0.8, lng + 1], [lat + 0.8, lng]]
        let grid = (lat, lng) => [...box(lat, lng), [lat + 0.4, lng + 0.5]].map((ll, i) => [...ll, [1, 2, 5, 3, 9][i]])
        let line = { visible: true, lineWidth: 6 }
        let contour = { visible: true, thresholds: [0, 2, 4, 6, 8, 10] }
        await mount(featOpt({
            clusterPoints: false,
            pointSets: [{ title: 'pts', size: 10, points: [{ title: 'bad', latLng: [null, 1.5] }, { title: 'ok', latLng: [2, -3] }] }],
            polylineSets: [
                { ...line, title: 'bad', latLngs: [[1, -1], [null, 0], [1, 1]] },
                { ...line, title: 'ok', latLngs: [[2, -2], [2, -1]] },
            ],
            polygonSets: [
                { visible: true, title: 'bad', latLngs: [[1, 2.5], [null, 3], [1, 3.5]] },
                { visible: true, title: 'flat', latLngs: [[1, 3], [1, 3.5], [1, 3], [1, 3.5]] },
                { visible: true, title: 'ok', latLngs: box(1.5, -0.5) },
            ],
            geojsonSets: [{ visible: true, title: 'ok', geojson: { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[1, 1.5], [2, 1.5], [2, 2.3], [1, 2.3], [1, 1.5]]] } } }],
            contourSets: [
                { ...contour, title: 'bad', points: grid(-0.4, 2.5), polygonClipOuter: [[-0.3, 2.6], [null, 3], [0.3, 3.4]] },
                { ...contour, title: 'ok', points: grid(-2.3, -3) },
            ],
            imageSets: [{ visible: true, title: 'ok', image: { url: 'http://tile.local/img/ok.png', lngMin: 1, lngMax: 2, latMin: -2.3, latMax: -1.5 } }],
        }))
        await waitUntilExist(page, '載入階段結束且面板出現', () => {
            let { vm, host } = window.__d
            return vm.loading === false && !vm.$el.hasAttribute('loading') && !!host.querySelector('.clsPanel')
        })
        await ready('有效之影像與等值線已加入', () => {
            let map = window.__idle()
            return !!map && !!map.getLayer('image-layer-0') && !!map.getLayer('contour-agg-fill') && map.queryRenderedFeatures({ layers: ['contour-agg-fill'] }).length > 0
        })
        assert.deepStrictEqual({
            point: await layersAt(2, -3),
            polyline: await layersAt(2, -1.5),
            polygon: await layersAt(1.9, 0),
            geojson: await layersAt(1.9, 1.5),
            contour: await layersAt(-1.9, -2.6),
            equator: await ev(() => {
                let map = window.__d.vm.getMapObject()
                return map.queryRenderedFeatures([[0, 225], [800, 275]]).map((f) => f.layer.id)
            }),
        }, {
            point: ['point-0-circle'],
            polyline: ['polyline-agg-line'],
            polygon: ['polygon-agg-fill'],
            geojson: ['geojson-agg-pgs-fill'],
            contour: ['contour-agg-fill'],
            equator: [],
        }) //J-coord
        //每一組無效者各有警告, 只指明所在而不含傳入值
        let mine = [...new Set(warns.filter((s) => s.startsWith('[WMaplibreglVue] ')))].map((s) => s.replace('[WMaplibreglVue] ', '').split(' ')[0]).sort()
        assert.deepStrictEqual(mine, ['contourSets[0].polygonClipOuter', 'pointSets[0]', 'polygonSets[0].latLngs', 'polygonSets[1].latLngs', 'polylineSets[0].latLngs']) //J-coord
        assert.deepStrictEqual(errs, [])
    })

    it('E2E-N13 折線、多邊形之座標為數字字串者可點到; 執行期數字 → 無效 → 字串, 依序為有、無、有', async function() {
        let str = (vs) => vs.map((ll) => ll.map(String))
        let line = [[1.5, -2], [1.5, 2]]
        let face = [[-2, -1], [-2, 1], [-1, 1], [-1, -1]]
        let set = (a, b) => ev(([a2, b2]) => {
            let { opt } = window.__d.parent
            opt.polylineSets[0].latLngs = a2
            opt.polygonSets[0].latLngs = b2
        }, [a, b])
        //兩者所在處之圖層皆如預期且圖台靜止
        let shown = (label, on) => ready(label, (on2) => {
            let map = window.__idle()
            if (!map) return false
            let at = (ll) => map.queryRenderedFeatures(map.project(ll)).map((f) => f.layer.id)
            return at([0.5, 1.5]).includes('polyline-agg-line') === on2 && at([0.5, -1.5]).includes('polygon-agg-fill') === on2
        }, on)
        await mount(featOpt({
            polylineSets: [{ visible: true, lineWidth: 6, latLngs: str(line) }],
            polygonSets: [{ visible: true, latLngs: str(face) }],
        }))
        await shown('字串座標之折線與多邊形已繪出', true) //J-coord
        await set(line, face)
        await shown('改為數字: 有', true)
        await set([[1.5, -2], ['', 2]], [[-2, -1], ['', 1], [-1, 1], [-1, -1]])
        await shown('改為無效: 無', false) //J-coord
        await set(str(line), str(face))
        await shown('改為字串: 有', true) //J-same
        assert.deepStrictEqual(errs, [])
    })

    it('E2E-N14 panTo: 數字字串加比率與數字相同; 偏移後之緯度逾 90 度者不拋錯; 無效者拋錯而地圖不動', async function() {
        await mount(featOpt({}))
        //呼叫 panTo 並等移動結束, 回中心 [lat, lng]
        let pan = async (latLng, opt) => {
            await ev(([ll, o]) => {
                window.__d.vm.panTo(ll, o)
            }, [latLng, opt])
            await ready('移動結束', () => !!window.__idle() && !window.__d.vm.getMapObject().isMoving())
            return ev(() => {
                let c = window.__d.vm.getMapObject().getCenter()
                return [c.lat, c.lng]
            })
        }
        let ratio = { ratioHorizontal: 0.25, ratioVertical: 0.2 }
        let num = await pan([3, 5], ratio)
        assert.ok(num[0] > 3.1 && num[1] < 4.9, `前提: 比率確有偏移, 實得 ${num}`)
        await pan([0, 0])
        let str = await pan(['3', '5'], ratio)
        assert.ok(Math.abs(str[0] - num[0]) < 1e-6 && Math.abs(str[1] - num[1]) < 1e-6, `字串 ${str}, 數字 ${num}`) //J-pan
        let bad = await ev(() => {
            try {
                window.__d.vm.panTo([null, 1])
                return ''
            }
            catch (err) {
                return err.message
            }
        })
        assert.strictEqual(bad, 'invalid latLng: must be an array of a latitude between -90 and 90 and a longitude') //J-pan
        assert.deepStrictEqual(await pan(str), str, '無效者未移動地圖') //J-pan
        await ev(() => {
            window.__d.parent.opt.zoom = 0
        })
        await ready('層級已為 0', () => !!window.__idle() && window.__d.vm.getMapObject().getZoom() < 1)
        let far = await pan([60, 121.5], { ratioVertical: 0.5 })
        assert.ok(far.every(Number.isFinite), `中心 ${far}`) //J-pan
        assert.deepStrictEqual(errs, [])
    })
})
