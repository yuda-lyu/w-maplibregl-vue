// e2e: runtime 同步行為(影像重排堆疊 / 面板顯隱寫回 opt / 底圖結構更換清除 / 面板分類 / 比例尺 / vector 初始 paint)
//
// 目的: 以紅燈重現測試凍結本輪審計確認之缺陷的「修復後預期行為」(spec), 修復後轉綠作為保護網。
//
// 真實 user path(6 步):
//   1. 開首頁(App.vue 範例選單)
//   2. 點 basic > runtimeSync 子選單(真實點擊選單項)
//   3. 看到地圖: 紅色 data-URI 底圖 + 兩張部分重疊影像(綠/藍) + 黃色多邊形 + 面板(底圖選擇/圖層顯隱/比例尺)
//   4. 點頁面按鈕(#btnSwapImages / #btnResetBasemaps)或面板 checkbox 觸發 runtime 變更
//   5. 觀察地圖區域像素、面板 DOM、父層 #pgVisLog 文字的變化
//   6. (補強)讀取 window.__getMapStyle() 之地圖 style 快照, 驗證圖層順序/paint 設定值
//
// 按鈕全清單比對: 範例頁可點元素 = [子選單項, #btnSwapImages, #btnResetBasemaps, #btnClearImageUrl,
//   #btnShiftPoints, #btnIconSlow, #btnIconFast, #btnTerrainTune, #btnReorderBasemaps,
//   panelItems 之各 checkbox, panelBaseMaps 之 radio/checkbox/opacity 滑桿, 縮放 +/- 按鈕, 地圖 canvas]。
//   covered: 子選單項(每 case; E2E-014 另以切換子選單卸載元件), #btnSwapImages(E2E-001),
//     #btnResetBasemaps(E2E-003, E2E-007), panelItems 之 polygon R checkbox(E2E-002),
//     #btnClearImageUrl(E2E-008), #btnIconSlow/#btnIconFast(E2E-009, E2E-014),
//     #btnShiftPoints 與 point A checkbox(E2E-010), 地圖 canvas 點擊圖徵(E2E-010, E2E-011),
//     #btnTerrainTune(E2E-012), #btnReorderBasemaps(E2E-013), #btnVFlipImages(E2E-015)。
//   uncovered(非本 spec 標的): panelBaseMaps 之 radio/checkbox/滑桿(底圖面板互動屬 AppPBM* 範例生態),
//     縮放按鈕與 canvas 拖曳(hover/displayorder 測試已涵蓋地圖互動)。
//
// act 全走 user-facing(真實點擊); assert 以使用者可觀察為主(區域像素變化, 面板 DOM 型別,
// 比例尺文字, 父層 span 文字), style 快照斷言僅作補強。
// E2E-006 例外: 測試環境無 vector 圖磚, 無 UI 終態可觀察, 僅能斷言 style 內 paint 設定值(合法 gap: 純設定值驗證)。
//
// 像素比對政策: 本頁底圖為 data-URI 色塊(畫面決定性), 仍沿用套件既有政策——僅做當次
// in-memory 前/後區域比對, 無跨 run 標準圖(與 e2e-hover 一致)。無 i18n 差異, 單一變體。每個 it() 各自 new browser。
//
// 重要流程(spec bullets):
//   - E2E-001 帶 key 影像 runtime 重排: 初始 [綠,藍] 重疊區為藍(後者)在上; 點 #btnSwapImages 反轉
//               陣列後, 重疊區改為綠在上(區域像素改變); style 圖層序 imgG 晚(高)於 imgB(補強)
//   - E2E-002 面板顯隱寫回 opt 響應性: polygon R 於 opt 未宣告 visible; 取消勾選 → 地圖上多邊形
//               即時隱藏(區域像素改變)且父層 #pgVisLog 由 'undefined' 變 'false'; 再勾選 →
//               多邊形恢復(區域像素還原)且 #pgVisLog 變 'true'
//   - E2E-003 底圖結構性更換清除舊圖層: 點 #btnResetBasemaps 整組換為單一透明 blank →
//               原紅色底圖不得殘留(取樣區像素改變為背景色); style 內 basemap layer/source 各僅剩 1(補強)
//   - E2E-004 colorShade 省略之面板分類: 'noshade overlay' 項(未給 colorShade, 文件預設 '')
//               應歸類疊加層 → 面板呈現 checkbox 而非 radio
//   - E2E-005 赤道比例尺: center 緯度 0(有效值)時比例尺依緯度 0 計算 → 文字為 '12 km'(zoom 10)
//   - E2E-006 vector line 底圖初始透明度: 初始 style 之 basemap line 圖層 paint line-opacity 應為 0.3
//   - E2E-007 底圖結構性更換後 hillshade 疊序: terrain-hillshade 須維持在底圖之上(不被新底圖蓋住)
//   - E2E-008 visible 影像 url 清空: 該影像圖層即時移除(重疊區露出下方影像), 不得殘留舊圖
//   - E2E-009 icon 同 key 換內容競態: 較舊圖(延遲載入)完成較晚時, 不得覆寫最新設定之圖示
//   - E2E-010 keyed pointSets 重排後自面板隱藏該組: 其既開之 popup 一併關閉(owner 依組身分, 不受索引位移影響)
//   - E2E-011 icon 點(預設 popupAnchor=-iconHeight)靠上緣點擊: 溢出判斷計入 anchorOffset → 翻轉至下側, popup 完整在容器內
//   - E2E-012 runtime 重套 terrain(調整地形參數): hillshade 應插回「全部資料圖層之下」(依實際疊序, 非追蹤陣列插入序)
//   - E2E-013 底圖增量重排(非結構性): hillshade 應維持在全部底圖/疊加層之上(疊加層不得被移到 hillshade 上方)
//   - E2E-014 icon 載入中卸載元件(切換子選單): 待載完成之回呼不得對已銷毀地圖操作(無未捕捉 TypeError)
//   - E2E-015 影像四至不依欄位命名定南北: 點 #btnVFlipImages 換為上綠下藍雙色影像兩張, 左張以合規慣例
//               (latMin 南 < latMax 北)、右張以像素慣例(latMin 北 > latMax 南)宣告 → 兩張皆須綠在北、
//               藍在南(北側取樣兩張相同、南側取樣兩張相同, 且北南不同色); style 之 image source
//               coordinates 首角(左上)緯度須大於末角(左下)(補強)
//   - E2E-016 點之巢狀自訂欄位: 點擊回呼所得之 point 唯讀(改寫即拋 TypeError), 彈窗插槽顯示原值;
//               改 opt 內之原資料後再點, 回呼與插槽皆得新值(另掛元件實例, 父層持有響應式 opt; 範例頁無此欄位)
//   - E2E-017 沒有插槽內容者: popupPoint、popupFeatureById 開文字彈窗, 標題與說明照原文顯示(粗體標題、換行、內距),
//               popupResize.resizable 為 true 時有八個把手而可拖曳; 點擊圖徵只觸發回呼, 不開彈窗(另掛元件實例, 無 resizable／resizable 各一輪)
//   - E2E-018 等值線圖例: title 照原文顯示; legendMsg 以 HTML 顯示(另掛元件實例)
//   - E2E-019 圖標圖片載入途中折線重繪, 載完後整組換底圖、套用地形: 圖標與他型圖層皆在底圖與山影之上,
//               疊序同以現行 opt 重新掛載者(displayOrderByType true、false 各一案)
//   - E2E-020 圖標圖片載入途中折線重繪, 載完後開啟 clusterPoints: 圖標型與圓點型皆成叢集, 圖層同重新掛載者
import assert from 'assert'
import launchE2eBrowser, { ensureE2eBrowser, PW_INSTALL_BUDGET_MS } from './tools/e2eLaunch.mjs'
import { closeE2eBrowser, assertE2eBrowsersClosed } from './tools/e2eNetGuard.mjs'
import { gotoApp, startServer, waitUntilExist } from './tools/e2e-setup.mjs'
import { routeCdnLocal } from './tools/e2eCdnLocal.mjs'
import { routeBaseMapLocal, waitBaseMapReady } from './tools/e2eBaseMapLocal.mjs'
import { mountHost } from './tools/e2eMount.mjs'

// 範例頁 AppBSCRuntimeSync 之固定地圖參數(與該頁 opt 一致)
const MAP_CENTER = [0, 121.0] //[lat, lng]
const MAP_ZOOM = 10

// E2E-009 網路模擬用 1x1 純色 PNG(程式化產生並經解碼回驗之 base64, 與範例頁常數同源)
const PNG_RED_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mO4o6HxHwAFPAIs0Zo91QAAAABJRU5ErkJggg==' //[220,40,40]
const PNG_BLUE_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mPQcHv2HwAEQgJU1FeLxgAAAABJRU5ErkJggg==' //[40,70,230]

// web mercator: latLng → canvas 內像素座標(projection='mercator', 無旋轉/傾斜時為精確解)
function latLngToCanvasXY(lat, lng, canvasW, canvasH) {
    let worldSize = 512 * Math.pow(2, MAP_ZOOM)
    let px = (l) => (l + 180) / 360 * worldSize
    let py = (la) => {
        let r = la * Math.PI / 180
        return (1 - Math.log(Math.tan(Math.PI / 4 + r / 2)) / Math.PI) / 2 * worldSize
    }
    let x = canvasW / 2 + (px(lng) - px(MAP_CENTER[1]))
    let y = canvasH / 2 + (py(lat) - py(MAP_CENTER[0]))
    return { x, y }
}

describe('e2e-runtime', function() {
    this.timeout(180000)

    before(async function() {
        //首次取得受管瀏覽器(缺檔時於此下載安裝, 時限對齊安裝預算; 排程第 632 項); 其後各案之 launchE2eBrowser 只用已備妥者
        this.timeout(PW_INSTALL_BUDGET_MS + 60000)
        await ensureE2eBrowser()
    })

    before(async function() {
        this.timeout(150000)
        await startServer()
    })

    let browser = null
    let page = null
    let cbb = null //canvas boundingBox(viewport 座標)
    beforeEach(async function() {
        //launchE2eBrowser 經 w-playwright 啟動(守門參數, 規則帳本 R20); 只用已備妥之瀏覽器(上方第一個 before 之 ensureE2eBrowser 已取得, autoInstall: false)
        browser = await launchE2eBrowser({ headless: true })
        let ctx = await browser.newContext({ viewport: { width: 1000, height: 1100 } }) //以視窗座標取樣, 高度須含範例頁選單多換一行之餘裕(同 e2e-hover、e2e-zoomrange、e2e-movestate)
        await routeBaseMapLocal(ctx) //底圖與地形請求由本機替身供應, 其餘外部請求一律中止(test/tools/e2eBaseMapLocal.mjs; 須早於 routeCdnLocal)
        await routeCdnLocal(ctx) //首頁之外部 script 以本機同版副本回應, 進場不依賴外部 CDN(test/tools/e2eCdnLocal.mjs)
        page = await ctx.newPage()
    })
    afterEach(async function() {
        if (browser) await closeE2eBrowser(browser)
        browser = null
        page = null
        cbb = null
    })
    after(assertE2eBrowsersClosed)

    let gotoExample = async () => {
        await gotoApp(page)
        await page.locator('.clsSubMenu-basic', { hasText: 'runtimeSync' }).first().click()
        await waitUntilExist(page, 'map canvas', () => !!document.querySelector('.maplibregl-canvas'))
        await page.waitForTimeout(3000) //等圖層 render + idle 就位(data-URI 圖磚無網路等待)
        cbb = await page.locator('.maplibregl-canvas').boundingBox()
    }
    //以 latLng 為中心之 canvas 取樣區(w×h px)
    let clipAt = (lat, lng, w, h) => {
        let p = latLngToCanvasXY(lat, lng, cbb.width, cbb.height)
        let clip = { x: cbb.x + p.x - w / 2, y: cbb.y + p.y - h / 2, width: w, height: h }
        //前置斷言: 取樣區須完整位於視窗內; 只露出一部分者截圖照樣成功而取樣變小, 全部出界者只得到裁切錯誤
        let vh = page.viewportSize().height
        assert.ok(clip.y >= 0 && clip.y + h <= vh, `取樣區落在視窗外:範例頁版面改變(取樣區 y=${Math.round(clip.y)}~${Math.round(clip.y + h)}, 視窗高 ${vh}, canvas 頂 y=${Math.round(cbb.y)})`)
        return clip
    }
    //擷取指定區域截圖(連續兩張相同視為 settle)
    let captureRegionStable = async (clip) => {
        let prev = await page.screenshot({ clip })
        for (let i = 0; i < 10; i++) {
            await page.waitForTimeout(250)
            let curr = await page.screenshot({ clip })
            if (curr.equals(prev)) return curr
            prev = curr
        }
        return prev
    }
    //輪詢至區域畫面「不同於 before」(runtime 變更需經 debounce+render, 固定等待易搶拍);
    //超時仍未變則回傳最後一張, 交由呼叫端斷言失敗(紅燈訊息明確)
    let waitRegionChanged = async (clip, before, { rounds = 14, interval = 500 } = {}) => {
        let last = before
        for (let i = 0; i < rounds; i++) {
            await page.waitForTimeout(interval)
            last = await captureRegionStable(clip)
            if (!last.equals(before)) return last
        }
        return last
    }
    //輪詢至區域畫面「等於 target」(還原場景); 超時回最後一張交由呼叫端斷言
    let waitRegionEquals = async (clip, target, { rounds = 14, interval = 500 } = {}) => {
        let last = null
        for (let i = 0; i < rounds; i++) {
            await page.waitForTimeout(interval)
            last = await captureRegionStable(clip)
            if (last.equals(target)) return last
        }
        return last
    }
    //style 快照補強斷言用: 取 basemap / image 圖層 id 序列
    let getStyleLayerIds = async () => {
        return await page.evaluate(() => {
            let st = window.__getMapStyle ? window.__getMapStyle() : null
            if (!st || !st.layers) return null
            return st.layers.map((l) => l.id)
        })
    }

    it('E2E-001 帶 key 影像 runtime 重排: 交換陣列順序後重疊區改為新後者(綠)在上', async function() {
        await gotoExample()
        //取樣區: 兩影像重疊區(lng 121.05~121.08)之內部, 避開邊緣反鋸齒
        let clip = clipAt(0, 121.065, 24, 30)
        let shotBefore = await captureRegionStable(clip) //初始: 陣列 [綠,藍] → 藍(後者)在上

        await page.locator('#btnSwapImages').click()
        //spec: 交換順序後「陣列後者在上」語意須維持 → 重疊區由藍轉綠, 區域像素改變
        let shotAfter = await waitRegionChanged(clip, shotBefore)
        assert.ok(!shotAfter.equals(shotBefore), '交換 imageSets 順序後重疊區畫面應改變(綠在上), 但仍與交換前相同(堆疊未回歸)')

        //補強(spec: 圖層順序即堆疊): style 內 imgG 圖層應晚(高)於 imgB
        let ids = await getStyleLayerIds()
        assert.ok(ids, '應可取得 style 圖層清單')
        let idxG = ids.indexOf('image-layer-k-imgG')
        let idxB = ids.indexOf('image-layer-k-imgB')
        assert.ok(idxG >= 0 && idxB >= 0, '兩張影像圖層皆應存在')
        assert.ok(idxG > idxB, `交換後 imgG 應在 imgB 之上(style 序 ${idxB} vs ${idxG})`)
    })

    it('E2E-002 面板顯隱寫回 opt 響應性: 取消勾選後父層 span 即時顯示 false, 地圖隱藏該多邊形; 再勾選還原', async function() {
        await gotoExample()
        //取樣區: polygon R 內部(黃色實心, 避開框線)
        let clip = clipAt(-0.08, 121.07, 24, 24)
        let shotOn = await captureRegionStable(clip)

        //spec: 面板取消勾選 → 寫回 opt.polygonSets[0].visible=false 且父層可響應讀到
        await page.locator('label', { hasText: 'polygon R' }).locator('input[type=checkbox]').click()
        await waitUntilExist(page, '#pgVisLog 顯示 false(寫回 opt 具響應性)', () => {
            let el = document.querySelector('#pgVisLog')
            return !!el && el.innerText.trim() === 'false'
        })
        //spec: 地圖上多邊形即時隱藏(取樣區回到底圖紅色)
        let shotOff = await waitRegionChanged(clip, shotOn)
        assert.ok(!shotOff.equals(shotOn), '取消勾選後多邊形區域畫面應改變(隱藏)')

        //spec: 再勾選 → 寫回 true 且多邊形恢復, 畫面與初始一致
        await page.locator('label', { hasText: 'polygon R' }).locator('input[type=checkbox]').click()
        await waitUntilExist(page, '#pgVisLog 顯示 true', () => {
            let el = document.querySelector('#pgVisLog')
            return !!el && el.innerText.trim() === 'true'
        })
        let shotRestore = await waitRegionEquals(clip, shotOn)
        assert.ok(shotRestore && shotRestore.equals(shotOn), '再勾選後多邊形應恢復, 區域畫面應與初始一致')
    })

    it('E2E-003 底圖結構性更換: 舊底圖圖層不得殘留, 取樣區回到背景色', async function() {
        await gotoExample()
        //取樣區: 遠離影像/多邊形/面板之純底圖區(初始為紅色圖磚)
        let clip = clipAt(-0.04, 120.85, 20, 20)
        let shotRed = await captureRegionStable(clip)

        await page.locator('#btnResetBasemaps').click()
        //spec: 整組換為單一透明 blank → 原紅色底圖圖層被清除, 取樣區改變(透出背景色)
        let shotAfter = await waitRegionChanged(clip, shotRed)
        assert.ok(!shotAfter.equals(shotRed), '更換底圖清單後原紅色底圖不得殘留, 取樣區畫面應改變(目前仍為舊底圖)')

        //補強: style 內 basemap layer / source 各僅剩 1(無舊條目殘留)
        let ids = await getStyleLayerIds()
        assert.ok(ids, '應可取得 style 圖層清單')
        let bmLayers = ids.filter((id) => String(id).indexOf('basemap-layer-') === 0)
        assert.strictEqual(bmLayers.length, 1, `basemap 圖層應僅剩 1 層, 實際 ${bmLayers.length}(${bmLayers.join(', ')})`)
        let bmSrcCount = await page.evaluate(() => {
            let st = window.__getMapStyle ? window.__getMapStyle() : null
            if (!st || !st.sources) return null
            return Object.keys(st.sources).filter((id) => id.indexOf('basemap-src-') === 0).length
        })
        assert.strictEqual(bmSrcCount, 1, `basemap source 應僅剩 1 個, 實際 ${bmSrcCount}`)
    })

    it('E2E-004 colorShade 省略之面板分類: noshade 項應為疊加層 checkbox 而非 radio', async function() {
        await gotoExample()
        //spec: colorShade 文件預設 '' = 疊加層 → 面板應呈現 checkbox(與渲染端 isestr 判斷一致)
        let inp = page.locator('label', { hasText: 'noshade overlay' }).locator('input')
        await inp.waitFor({ state: 'attached', timeout: 15000 })
        let t = await inp.getAttribute('type')
        assert.strictEqual(t, 'checkbox', `colorShade 省略之項目應為 checkbox(疊加層), 實際為 ${t}`)
    })

    it('E2E-005 赤道比例尺: center 緯度 0 時比例尺依緯度 0 計算(zoom 10 → 5 km 色條 65.4 px, 放大兩級 zoom 12 → 1 km 色條 52.3 px)', async function() {
        await gotoExample()
        //spec: 比例尺依「當前中心緯度」計算; 緯度 0 為有效值不得回退預設緯度; 比例尺文字為色條實寬對應之實際地面距離, 色條依整齊距離換算(rulebook R15)
        //zoom 10 緯度 0: maplibre 世界為 512px → 78271.51696*cos(0)/2^10 = 76.44 m/px; 80px 內最大之整齊距離為 5 km(80px 為 6114.9 m), 色條 5000/76.44 = 65.4 px
        //(2026-10-16 前期望值為 '12 km', 係舊常數 156543.03392〔256px 世界, 2× 錯誤值〕所致之現狀指紋; 其後為取整之 '6 km', 與色條相差 4%, 2026-11-04 改為整齊距離)
        await waitUntilExist(page, '比例尺顯示 5 km', () => {
            let el = document.querySelector('.clsScale')
            return !!el && el.innerText.trim() === '5 km'
        })
        //緯度 0 與回退預設緯度 23.5 之鑑別: 兩者文字皆為 5 km, 以色條寬區分(緯度 0: 65.41 px; 回退 23.5 度: 71.3 px)
        let w10 = await page.evaluate(() => document.querySelector('.clsScale > div > div').getBoundingClientRect().width)
        assert.ok(Math.abs(w10 - 65.41) < 0.5, `緯度 0 zoom 10 之色條寬應約 65.4, 實際 ${w10}`)
        //放大兩級至 zoom 12: 緯度 0: 19.11 m/px, 80px 為 1528.7 m → '1 km' 色條 52.3 px; 回退 23.5 度: 17.5 m/px, 1 km 色條 57.1 px
        await page.locator('.clsZoomBtn').nth(0).click()
        //等動畫結束(層級為 11 且地圖已停止)再點下一次, 免第二次點擊吃到動畫中途之目標層級
        await waitUntilExist(page, '放大一級後層級 11 且地圖靜止', () => {
            let m = window.__getMap()
            return Math.abs(m.getZoom() - 11) < 1e-6 && !m.isMoving()
        })
        await page.locator('.clsZoomBtn').nth(0).click()
        await waitUntilExist(page, '放大兩級後層級 12 且地圖靜止', () => {
            let m = window.__getMap()
            return Math.abs(m.getZoom() - 12) < 1e-6 && !m.isMoving()
        })
        await waitUntilExist(page, '放大兩級後比例尺顯示 1 km', () => {
            let el = document.querySelector('.clsScale')
            return !!el && el.innerText.trim() === '1 km'
        })
        let w12 = await page.evaluate(() => document.querySelector('.clsScale > div > div').getBoundingClientRect().width)
        assert.ok(Math.abs(w12 - 52.33) < 0.5, `緯度 0 zoom 12 之色條寬應約 52.3, 實際 ${w12}`)
    })

    it('E2E-006 vector line 底圖初始透明度: style 之 line 圖層 paint line-opacity 應為 0.3', async function() {
        await gotoExample()
        //spec: opacity 設定於初始建層即生效(與後續更新路徑一致); 無 vector 圖磚故僅能驗 style 設定值(合法 gap)
        let r = await page.evaluate(() => {
            let st = window.__getMapStyle ? window.__getMapStyle() : null
            if (!st || !st.layers) return { found: false }
            let ly = st.layers.find((l) => l.type === 'line' && String(l.id).indexOf('basemap-layer-') === 0)
            if (!ly) return { found: false }
            return { found: true, lineOpacity: ly.paint ? ly.paint['line-opacity'] : undefined }
        })
        assert.ok(r.found, 'vector line 底圖圖層應存在於 style')
        assert.strictEqual(r.lineOpacity, 0.3, `line 底圖初始 line-opacity 應為 0.3, 實際為 ${r.lineOpacity}`)
    })

    it('E2E-007 底圖結構性更換後 hillshade 疊序: 應維持在底圖之上', async function() {
        await gotoExample()
        //前置: hillshade 圖層存在(頁面配置平坦本地 DEM)
        let ids0 = await getStyleLayerIds()
        assert.ok(ids0 && ids0.indexOf('terrain-hillshade') >= 0, 'hillshade 圖層應存在')
        await page.locator('#btnResetBasemaps').click()
        //等結構重建完成(basemap 僅剩 1 層)
        await waitUntilExist(page, 'basemap 重建完成(僅剩 1 層)', () => {
            let st = window.__getMapStyle ? window.__getMapStyle() : null
            if (!st || !st.layers) return false
            return st.layers.filter((l) => String(l.id).indexOf('basemap-layer-') === 0).length === 1
        })
        //spec: hillshade 疊序為「底圖上、資料下」, 底圖重建後不得被新底圖蓋住
        let ids = await getStyleLayerIds()
        let iH = ids.indexOf('terrain-hillshade')
        let iB = ids.findIndex((id) => String(id).indexOf('basemap-layer-') === 0)
        assert.ok(iH >= 0, 'hillshade 圖層應仍存在')
        assert.ok(iH > iB, `hillshade(序 ${iH}) 應在底圖(序 ${iB}) 之上`)
    })

    it('E2E-008 visible 影像 url 清空: 舊影像圖層即時移除不殘留', async function() {
        await gotoExample()
        //取樣區: 兩影像重疊區(初始為藍 B 在上)
        let clip = clipAt(0, 121.065, 24, 30)
        let shotBefore = await captureRegionStable(clip)
        await page.locator('#btnClearImageUrl').click()
        //spec: url 已無效 → 該影像移除, 重疊區露出下方綠 A(畫面改變)
        let shotAfter = await waitRegionChanged(clip, shotBefore)
        assert.ok(!shotAfter.equals(shotBefore), 'url 清空後舊影像不得殘留, 重疊區畫面應改變')
        //補強: imgB 圖層已自 style 移除
        let ids = await getStyleLayerIds()
        assert.ok(ids && ids.indexOf('image-layer-k-imgB') < 0, 'image-layer-k-imgB 應已移除')
    })

    it('E2E-009 icon 同 key 換內容競態: 較舊載入完成較晚不得覆寫最新圖示', async function() {
        //網路模擬: slow 圖延遲 3000ms 回應(紅), fast 圖即時回應(藍) — 迫使較舊請求較晚完成
        let slowSeenResolve = null
        let slowSeenPm = new Promise((resolve) => {
            slowSeenResolve = resolve
        })
        await page.route('**/e2e-icon-slow.png', async (route) => {
            slowSeenResolve()
            await new Promise((resolve) => setTimeout(resolve, 3000))
            await route.fulfill({ contentType: 'image/png', body: Buffer.from(PNG_RED_B64, 'base64') })
        })
        await page.route('**/e2e-icon-fast.png', async (route) => {
            await route.fulfill({ contentType: 'image/png', body: Buffer.from(PNG_BLUE_B64, 'base64') })
        })
        await gotoExample()
        let clip = clipAt(-0.05, 120.88, 16, 16) //p3 icon 中心區(iconAnchor 為圖示中心)
        let shotInit = await captureRegionStable(clip) //初始 icon(灰)
        await page.locator('#btnIconSlow').click()
        await slowSeenPm //slow 載入已開始(請求送出, 3 秒後才會完成)
        await page.locator('#btnIconFast').click()
        //spec: 最新設定為 fast(藍) → icon 呈現 fast 圖(此時 slow 尚未完成)
        let shotFast = await waitRegionChanged(clip, shotInit, { rounds: 10, interval: 400 })
        assert.ok(!shotFast.equals(shotInit), '換 fast 圖後 icon 應更新(藍)')
        //spec: slow(較舊設定)於 3 秒後完成載入, 不得覆寫最新的 fast 圖示
        await page.waitForTimeout(3500)
        let shotLate = await captureRegionStable(clip)
        assert.ok(shotLate.equals(shotFast), '較舊 slow 圖完成較晚, 不得覆寫最新 fast 圖示(icon 應維持不變)')
    })

    it('E2E-010 keyed pointSets 重排後自面板隱藏: 既開 popup 應一併關閉', async function() {
        await gotoExample()
        //真實滑鼠點擊 p1 circle 點 → 開 point popup
        let p = latLngToCanvasXY(0.02, 120.90, cbb.width, cbb.height)
        await page.mouse.click(cbb.x + p.x, cbb.y + p.y)
        await waitUntilExist(page, 'point popup 開啟', () => {
            let el = document.querySelector('.maplibregl-popup')
            return !!el && el.innerText.indexOf('[Point popup]') >= 0
        })
        //重排: 頭部插入一組(point A 索引 0→1, 其 key 身分不變)
        await page.locator('#btnShiftPoints').click()
        await page.waitForTimeout(1200) //等 debounce + 增量渲染
        //面板隱藏 point A
        await page.locator('label', { hasText: 'point A' }).locator('input[type=checkbox]').click()
        //spec: 隱藏集合時其既開 popup 一併關閉(owner 依組身分對應, 不受索引位移影響)
        await waitUntilExist(page, 'popup 已關閉', () => !document.querySelector('.maplibregl-popup'))
    })

    it('E2E-011 icon 點靠上緣點擊: 溢出判斷計入 anchorOffset, popup 翻轉不被裁切', async function() {
        await gotoExample()
        //p2 為預設 icon(錨點底部中央, 圖示繪於 latLng 上方) → 點擊位置取 latLng 上方 15px 圖示內
        let p = latLngToCanvasXY(0.0412, 120.95, cbb.width, cbb.height)
        await page.mouse.click(cbb.x + p.x, cbb.y + p.y - 15)
        await waitUntilExist(page, 'point popup 開啟', () => {
            let el = document.querySelector('.maplibregl-popup')
            return !!el && el.innerText.indexOf('[Point popup]') >= 0
        })
        await page.waitForTimeout(600) //等二階段實尺寸校正完成
        //spec: 預設 popupAnchor(-iconHeight)使實際位置更靠上, 溢出判斷須計入 → 靠上緣時翻轉至下側, popup 完整在容器內
        let rect = await page.locator('.maplibregl-popup').boundingBox()
        assert.ok(rect, '應取得 popup 外框')
        assert.ok(rect.y >= cbb.y - 2, `popup 不得超出地圖上緣(popup top=${Math.round(rect.y)}, canvas top=${Math.round(cbb.y)})`)
        assert.ok(rect.y + rect.height <= cbb.y + cbb.height + 2, 'popup 不得超出地圖下緣')
    })

    //style 疊序斷言用: 資料圖層前綴
    const DATA_PREFIXES = ['image-', 'contour-', 'polygon-', 'geojson-', 'polyline-', 'point-']

    it('E2E-012 runtime 重套 terrain: hillshade 應在全部資料圖層之下', async function() {
        await gotoExample()
        await page.locator('#btnTerrainTune').click()
        await page.waitForTimeout(1200) //等 terrainChanged → applyTerrain 重建完成
        //spec: hillshade 疊序為「底圖上、資料下」— 重套 terrain 後仍須插回全部資料圖層之下
        let ids = await getStyleLayerIds()
        assert.ok(ids, '應可取得 style 圖層清單')
        let iH = ids.indexOf('terrain-hillshade')
        assert.ok(iH >= 0, 'hillshade 圖層應存在')
        let above = ids.filter((id, i) => i < iH && DATA_PREFIXES.some((pfx) => String(id).indexOf(pfx) === 0))
        assert.strictEqual(above.length, 0, `hillshade(序 ${iH}) 應在全部資料圖層之下, 但這些資料圖層在其下: ${above.join(', ')}`)
    })

    it('E2E-013 底圖增量重排: hillshade 應維持在全部底圖圖層之上', async function() {
        await gotoExample()
        await page.locator('#btnReorderBasemaps').click()
        await page.waitForTimeout(1200) //等增量重排(moveLayer)完成
        //spec: hillshade 疊序為「底圖上、資料下」— 增量重排不得把疊加層移到 hillshade 之上
        let ids = await getStyleLayerIds()
        assert.ok(ids, '應可取得 style 圖層清單')
        let iH = ids.indexOf('terrain-hillshade')
        assert.ok(iH >= 0, 'hillshade 圖層應存在')
        let bmAbove = ids.filter((id, i) => i > iH && String(id).indexOf('basemap-layer-') === 0)
        assert.strictEqual(bmAbove.length, 0, `hillshade(序 ${iH}) 應在全部底圖圖層之上, 但這些在其上: ${bmAbove.map((s) => s.slice(0, 40)).join(', ')}`)
        //sanity: hillshade 仍在資料圖層之下
        let dataBelow = ids.filter((id, i) => i < iH && DATA_PREFIXES.some((pfx) => String(id).indexOf(pfx) === 0))
        assert.strictEqual(dataBelow.length, 0, 'hillshade 應仍在全部資料圖層之下')
    })

    it('E2E-014 icon 載入中卸載元件: 待載回呼不得對已銷毀地圖操作(無未捕捉 TypeError)', async function() {
        //網路模擬: slow 圖延遲 3000ms — 使載入完成時元件已卸載(地圖已 remove)
        let slowSeenResolve = null
        let slowSeenPm = new Promise((resolve) => {
            slowSeenResolve = resolve
        })
        await page.route('**/e2e-icon-slow.png', async (route) => {
            slowSeenResolve()
            await new Promise((resolve) => setTimeout(resolve, 3000))
            await route.fulfill({ contentType: 'image/png', body: Buffer.from(PNG_RED_B64, 'base64') })
        })
        //收集未捕捉例外(啟動期已知 WebGL shader 噪音非本 spec 對象, 僅認 TypeError 類)
        let typeErrors = []
        page.on('pageerror', (e) => {
            if (/TypeError|Cannot read|is not a function/i.test(String(e && e.message))) typeErrors.push(String(e.message))
        })
        await gotoExample()
        await page.locator('#btnIconSlow').click()
        await slowSeenPm //slow 載入已開始(3 秒後才會完成)
        //切換子選單 → 卸載本頁(元件 beforeDestroy 會 map.remove())
        await page.locator('.clsSubMenu-basic', { hasText: 'size' }).first().click()
        await waitBaseMapReady(page) //size 頁未自給底圖: 其預設底圖(style 型)之圖層已加入
        await page.waitForTimeout(4500) //等 slow 載入完成後之回呼執行
        //spec: 元件卸載後, 待載完成之 icon 回呼不得對已銷毀地圖操作而拋未捕捉例外
        assert.strictEqual(typeErrors.length, 0, `卸載後不得有未捕捉 TypeError, 實際: ${typeErrors.join(' | ')}`)
    })

    it('E2E-015 影像四至不依欄位命名定南北: 兩種慣例皆綠在北藍在南, 不上下顛倒', async function() {
        await gotoExample()
        await page.locator('#btnVFlipImages').click()

        //兩張 1x2 雙色影像(頂列綠/底列藍)之四至皆為 lat -0.02~0.02, 影像列中心落在 lat ±0.01;
        //取樣點取 lat ±0.015(在列中心之外側 → 線性取樣後為純色), 各自落在該張影像 lng 範圍中央
        const LNG_OK = 121.04 //左張: 合規慣例 latMin(-0.02)<latMax(0.02)
        const LNG_PIX = 121.09 //右張: 像素慣例 latMin(0.02)>latMax(-0.02)
        let clipNorthOk = clipAt(0.015, LNG_OK, 10, 10)
        let clipSouthOk = clipAt(-0.015, LNG_OK, 10, 10)
        let clipNorthPix = clipAt(0.015, LNG_PIX, 10, 10)
        let clipSouthPix = clipAt(-0.015, LNG_PIX, 10, 10)

        //等右張影像就位(換圖前該處為舊的綠色純色影像 img green, lng 121.02~121.08 不覆蓋 121.09,
        //故換圖後該區由底圖紅轉為影像色 → 以區域變化收斂等待)
        let northPixBefore = await captureRegionStable(clipNorthPix)
        await waitRegionChanged(clipNorthPix, northPixBefore)

        let northOk = await captureRegionStable(clipNorthOk)
        let southOk = await captureRegionStable(clipSouthOk)
        let northPix = await captureRegionStable(clipNorthPix)
        let southPix = await captureRegionStable(clipSouthPix)

        //spec 前提: 影像上下不同色(否則本 case 無鑑別力, 翻轉也看不出來)
        assert.ok(!northOk.equals(southOk), '雙色影像之北側與南側取樣應為不同色(前提不成立則本 case 無鑑別力)')

        //spec: 像素慣例(latMin 填北緯)之影像不得上下顛倒 → 與合規慣例影像同向
        assert.ok(northPix.equals(northOk), '像素慣例影像之北側應與合規慣例影像北側同色(綠); 不同色即代表該張影像上下顛倒')
        assert.ok(southPix.equals(southOk), '像素慣例影像之南側應與合規慣例影像南側同色(藍); 不同色即代表該張影像上下顛倒')

        //補強(spec: maplibre image source coordinates 為 [左上,右上,右下,左下], 左上即北):
        //兩張之首角緯度皆須大於末角緯度
        let coords = await page.evaluate(() => {
            let st = window.__getMapStyle ? window.__getMapStyle() : null
            if (!st || !st.sources) return null
            let pick = (id) => (st.sources[id] ? st.sources[id].coordinates : null)
            return { ok: pick('image-src-k-imgOK'), pix: pick('image-src-k-imgPix') }
        })
        assert.ok(coords && coords.ok && coords.pix, '兩張影像之 image source coordinates 皆應存在')
        assert.ok(coords.ok[0][1] > coords.ok[3][1], `合規慣例影像左上角緯度應大於左下角(實際 ${coords.ok[0][1]} vs ${coords.ok[3][1]})`)
        assert.ok(coords.pix[0][1] > coords.pix[3][1], `像素慣例影像左上角緯度應大於左下角(實際 ${coords.pix[0][1]} vs ${coords.pix[3][1]})`)
    })

    it('E2E-016 點之巢狀自訂欄位: 回呼所得之 point 唯讀, 改 opt 內之原資料後回呼與彈窗插槽得新值', async function() {
        const TILE_RED = `data:image/png;base64,${'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mO4o6HxHwAFPAIs0Zo91QAAAABJRU5ErkJggg=='}`
        await mountHost(page, {
            center: [23.5, 121.1],
            zoom: 10,
            projection: 'mercator',
            panelBaseMaps: { terrainMap: {}, baseMaps: [{ name: 'flat', url: TILE_RED, colorShade: 'light', visible: true }] },
            pointSets: [{ title: 's', type: 'circle', size: 20, points: [{ latLng: [23.5, 121.1], title: 'p', info: { note: 'n0' } }] }],
            pointSetsClick: null, //預先宣告, 函數不可經 evaluate 之引數傳入, 於頁內再給
        }, { waitBaseMap: false, pointPopup: ['info', 'note'] })
        await page.evaluate(() => {
            window.__clicks = []
            window.__d.parent.opt.pointSetsClick = function(msg) {
                'use strict'
                let point = msg.point
                let err = null
                try {
                    point.info.note = 'x'
                }
                catch (e) {
                    err = e.name
                }
                window.__clicks.push({ err, note: point.info.note })
            }
        })
        let ready = (note) => waitUntilExist(page, `點 ${note} 已繪出且靜止`, (n) => {
            let vm = window.__d.vm
            let ps = vm.pointSets[0]
            return !!ps && typeof ps.funSetsClick === 'function' && ps.points[0].info.note === n && vm.state === 'idle' && vm.getMapObject().queryRenderedFeatures([450, 300]).length > 0
        }, { timeout: 30000, arg: note })
        let click = async (n) => {
            await page.mouse.click(450, 300) //圖台 900x600 之中央, 即該點所在
            await waitUntilExist(page, `第 ${n} 次點擊之回呼`, (k) => window.__clicks.length >= k, { timeout: 10000, arg: n })
            return page.evaluate(() => window.__clicks)
        }

        await ready('n0')
        assert.deepStrictEqual(await click(1), [{ err: 'TypeError', note: 'n0' }]) //spec: 改寫即拋, 值不變
        await page.locator('#e2ePointPopup', { hasText: /^n0$/ }).waitFor({ state: 'visible', timeout: 10000 }) //spec: 插槽顯示原值

        //使用端改 opt 內之原資料
        await page.evaluate(() => {
            window.__d.parent.opt.pointSets[0].points[0].info.note = 'n1'
        })
        await ready('n1')
        assert.deepStrictEqual((await click(2))[1], { err: 'TypeError', note: 'n1' }) //spec: 回呼得新值
        await page.locator('#e2ePointPopup', { hasText: /^n1$/ }).waitFor({ state: 'visible', timeout: 10000 }) //spec: 插槽得新值
    })

    //以下各案另掛元件實例(父層持有響應式 opt)
    const genBase = (b64) => ({ terrainMap: {}, baseMaps: [{ name: 'flat', url: `data:image/png;base64,${b64}`, colorShade: 'light', visible: true }] })
    const RING = [[23, 120.5], [23, 121.8], [24.3, 121.8], [23, 120.5]]
    let waitIdle = (label) => waitUntilExist(page, label, () => window.__d.vm.state === 'idle' && window.__d.vm.map.loaded(), { timeout: 30000 })
    //地圖上之圖層 id, 底圖併為 basemap
    let readLayers = () => page.evaluate(() => window.__d.vm.map.getStyle().layers.map((l) => l.id.replace(/^basemap-layer-.*/, 'basemap')).filter((id) => id !== 'background'))

    it('E2E-017 沒有插槽內容: popupPoint、popupFeatureById 之彈窗照原文顯示標題與說明, 可調整大小; 點擊圖徵只觸發回呼', async function() {
        let read = () => page.evaluate(() => {
            let box = document.querySelector('#e2eHost .maplibregl-popup-content')
            if (!box) return null
            let title = box.querySelector('b')
            let body = title.parentElement
            let cs = getComputedStyle(body)
            return {
                text: body.innerText,
                tags: [...body.querySelectorAll('*')].map((el) => el.tagName),
                bold: Number(getComputedStyle(title).fontWeight) >= 700,
                pad: [cs.paddingTop, cs.paddingLeft],
                size: [body.offsetWidth, body.offsetHeight],
                handles: box.querySelectorAll('.rpf-handle').length,
            }
        })
        for (let resizable of [false, true]) {
            await mountHost(page, {
                center: [23.5, 121],
                zoom: 7,
                projection: 'mercator',
                panelBaseMaps: genBase(PNG_RED_B64),
                popupResize: { resizable, width: 320, height: 220 },
                pointSets: [{ title: 'S', size: 12, points: [{ id: 'p1', title: '點<b>1</b>', msg: '說明<hr>&amp;', latLng: [23.5, 121] }] }],
                polylineSets: [{ title: '線<b>1</b>', msg: '線說明<hr>', latLngs: [[23, 120], [23.2, 120.4], [24, 121]] }],
                polygonSets: [{ title: '面<b>1</b>', msg: '', latLngs: RING }],
                pointSetsClick: null,
            }, { waitBaseMap: false })
            await page.evaluate(() => {
                window.__clicks = []
                window.__d.parent.opt.pointSetsClick = (msg) => window.__clicks.push(msg.point.title)
            })
            await waitUntilExist(page, '點已繪出且回呼已接上', () => {
                let { vm } = window.__d
                return vm.state === 'idle' && typeof (vm.pointSets[0] || {}).funSetsClick === 'function' && vm.map.queryRenderedFeatures([450, 300]).length > 0
            }, { timeout: 30000 })
            await page.mouse.click(450, 300)
            await waitUntilExist(page, '點擊之回呼', () => window.__clicks.length === 1, { timeout: 10000 })
            await page.waitForTimeout(300) //否定斷言之觀察窗
            assert.strictEqual(await read(), null) //spec(R27): 沒有插槽內容者點擊不開彈窗

            for (let [method, arg, text] of [
                ['popupPoint', { point: { id: 'p1', latLng: [23.5, 121] } }, '點<b>1</b>\n說明<hr>&amp;'],
                ['popupPoint', { point: { latLng: [23.5, 121], title: '他處', msg: 5 } }, '他處\n'],
                ['popupFeatureById', 'polylineSet-0', '線<b>1</b>\n線說明<hr>'],
                ['popupFeatureById', 'polygonSet-0', '面<b>1</b>\n'],
            ]) {
                assert.ok(await page.evaluate(([k, v]) => window.__d.vm[k](v), [method, arg]))
                await page.locator('#e2eHost .maplibregl-popup-content b', { hasText: text.split('\n')[0] }).waitFor({ state: 'visible', timeout: 10000 })
                let r = await read()
                assert.deepStrictEqual([r.text.trimEnd(), r.tags, r.bold, r.pad], [text.trimEnd(), ['B', 'BR'], true, ['8px', '8px']], `${resizable} ${method}`) //spec(R27): 照原文顯示; 粗體標題、換行、內距
                assert.deepStrictEqual([r.handles, resizable ? r.size : null], resizable ? [8, [320, 220]] : [0, null], `${resizable} ${method}`) //spec(R27): popupResize 同樣有效
            }
            if (!resizable) continue
            //按住上緣把手往上拖 40: 高加 40
            let bb = await page.locator('#e2eHost .maplibregl-popup-content .rpf-handle.top').boundingBox()
            let [x, y] = [bb.x + bb.width / 2, bb.y + bb.height / 2]
            await page.mouse.move(x, y)
            await page.mouse.down()
            await page.mouse.move(x, y - 40, { steps: 5 })
            await page.mouse.up()
            assert.deepStrictEqual((await read()).size, [320, 260])
        }
    })

    it('E2E-018 等值線圖例: title 照原文顯示; legendMsg 與圖例文字之格式化結果以 HTML 顯示', async function() {
        await mountHost(page, {
            center: [23.5, 121],
            zoom: 7,
            panelBaseMaps: genBase(PNG_RED_B64),
            panelLegends: { show: true, position: 'topleft' },
            contourSets: [{ title: '雨量<b>1</b>', legendMsg: '單位<b>mm</b>', visible: true, points: [[23, 120.5, 1], [23, 121.5, 5], [24, 120.5, 9], [24, 121.5, 3]], thresholds: [0, 2, 4, 6, 8, 10], legendTextFormater: null }],
        }, { waitBaseMap: false })
        await page.evaluate(() => { //函數不能經由掛載之引數傳入頁面
            window.__d.parent.opt.contourSets[0].legendTextFormater = ({ low, up }) => ({ low: `<b>L${low}</b>`, up, delimiter: '~' })
        })
        //圖例面板: 以 legendMsg 之粗體辨認(圖層清單面板亦列出同一 title)
        let panel = page.locator('#e2eHost .clsPanel', { has: page.locator('b', { hasText: /^mm$/ }) }) //spec: legendMsg 以 HTML 顯示
        await panel.waitFor({ state: 'visible', timeout: 10000 })
        let rows = panel.locator('tr', { has: page.locator('b', { hasText: /^L\d+$/ }) })
        await rows.first().waitFor({ state: 'visible', timeout: 10000 })
        assert.deepStrictEqual((await panel.innerText()).split('\n').slice(0, 2), ['雨量<b>1</b>', '單位mm']) //spec: title 照原文顯示
        assert.deepStrictEqual((await rows.allInnerTexts()).map((s) => s.replace(/\s/g, '')), ['L8~10', 'L6~8', 'L4~6', 'L2~4', 'L0~2']) //spec: 圖例文字之格式化結果以 HTML 顯示, 由大到小
    })

    //圖標圖片待 release() 才回應
    const ICON_URL = 'https://tile.example/e2e-icon-hold.png'
    const ICON = { type: 'icon', iconSrc: ICON_URL, iconSize: [20, 20], iconAnchor: [10, 20] } //未給 iconAnchor 者用預設圖標, 不會請求此圖
    let holdIcon = async () => {
        let release = null
        let pmFree = new Promise((resolve) => (release = resolve))
        let pmSeen = page.waitForRequest(ICON_URL, { timeout: 90000 }) //含進場與掛載之時間
        pmSeen.catch(() => {}) //先於 await 之前失敗者, 由其後之 await 拋出
        await page.route(ICON_URL, async (route) => {
            await pmFree
            await route.fulfill({ contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: Buffer.from(PNG_BLUE_B64, 'base64') })
        })
        return { pmSeen, release }
    }
    let waitIconLayer = (key) => waitUntilExist(page, `圖標 ${key} 之圖層`, (id) => !!window.__d.vm.map.getLayer(id), { timeout: 30000, arg: `point-k-${key}-symbol` })

    for (let displayOrderByType of [true, false]) {
        it(`E2E-019 圖標載入途中折線重繪, 載完後換底圖、套用地形(displayOrderByType ${displayOrderByType}): 資料圖層皆在底圖與山影之上, 疊序同以現行 opt 重新掛載者`, async function() {
            const DEM = { url: 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png' }
            const TERRAIN = { terrainSource: DEM, hillshadeSource: DEM }
            const point = (key, more) => ({ key, title: key, points: [{ latLng: [23.5, 121] }], ...more })
            let genOpt = (b64, terrainMap) => ({
                zoom: 7,
                center: [23.5, 121],
                projection: 'mercator',
                displayOrderByType,
                panelBaseMaps: { ...genBase(b64), terrainMap },
                pointSets: [point('a'), point('i', ICON), point('b'), point('c')],
                polylineSets: [{ title: 'l0', latLngs: RING }, { title: 'l1', latLngs: RING }],
                polygonSets: [{ title: 'g0', latLngs: [RING] }],
            })
            let { pmSeen, release } = await holdIcon()
            await mountHost(page, genOpt(PNG_RED_B64, {}), { waitBaseMap: false })
            await pmSeen
            await page.evaluate(() => {
                window.__d.parent.opt.polylineSets[0].title = 'l0b'
            })
            await waitUntilExist(page, '折線已重繪', () => window.__d.vm.polylineSets[0].title === 'l0b')
            assert.strictEqual((await readLayers()).includes('point-k-i-symbol'), false, '前提: 圖標尚未載完')
            release()
            await waitIconLayer('i')
            await waitIdle('圖標載完後靜止')
            let ids0 = await readLayers()

            await page.evaluate((baseMaps) => {
                window.__d.parent.opt.panelBaseMaps.baseMaps = baseMaps
            }, genBase(PNG_BLUE_B64).baseMaps)
            await waitUntilExist(page, '底圖已更換', (b64) => Object.values(window.__d.vm.map.getStyle().sources).some((s) => (s.tiles || []).some((u) => u.includes(b64))), { arg: PNG_BLUE_B64 })
            await waitIdle('換底圖後靜止')
            assert.deepStrictEqual(await readLayers(), ids0) //spec(R30): 疊序與更換前相同, 底圖仍在最下

            await page.evaluate((terrainMap) => {
                window.__d.parent.opt.panelBaseMaps.terrainMap = terrainMap
            }, TERRAIN)
            await waitUntilExist(page, '山影已加入', () => !!window.__d.vm.map.getLayer('terrain-hillshade'))
            await waitIdle('套用地形後靜止')
            let ids = await readLayers()
            assert.deepStrictEqual(ids, ['basemap', 'terrain-hillshade', ...ids0.slice(1)]) //spec(R30): 山影在底圖之上、全部資料圖層之下

            await mountHost(page, genOpt(PNG_BLUE_B64, TERRAIN), { waitBaseMap: false })
            await waitIconLayer('i')
            await waitUntilExist(page, '山影已加入', () => !!window.__d.vm.map.getLayer('terrain-hillshade'))
            await waitIdle('重新掛載後靜止')
            assert.deepStrictEqual(ids, await readLayers()) //spec(R30): 同重新掛載者
        })
    }

    it('E2E-020 圖標載入途中折線重繪, 載完後開啟叢集: 圖標型與圓點型點集合皆成為叢集, 圖層同以現行 opt 重新掛載者', async function() {
        let genOpt = (clusterPoints) => ({
            zoom: 7,
            center: [23.5, 121],
            projection: 'mercator',
            clusterPoints,
            panelBaseMaps: genBase(PNG_RED_B64),
            pointSets: [['i', ICON, 120.5], ['c', {}, 121.5]].map(([key, more, lng]) => ({ key, title: key, points: [0, 1, 2].map((i) => ({ latLng: [23.5 + i / 100, lng] })), ...more })),
            polylineSets: [{ title: 'l0', latLngs: RING }],
        })
        //畫面上之叢集: [來源, 點數]
        let readClusters = () => page.evaluate(() => window.__d.vm.map.queryRenderedFeatures().filter((f) => f.properties.cluster).map((f) => `${f.source} ${f.properties.point_count}`).filter((v, i, a) => a.indexOf(v) === i).sort())
        let { pmSeen, release } = await holdIcon()
        await mountHost(page, genOpt(false), { waitBaseMap: false })
        await pmSeen
        await page.evaluate(() => {
            window.__d.parent.opt.polylineSets[0].title = 'l0b'
        })
        await waitUntilExist(page, '折線已重繪', () => window.__d.vm.polylineSets[0].title === 'l0b')
        release()
        await waitIconLayer('i')
        await waitIdle('圖標載完後靜止')
        assert.deepStrictEqual(await readClusters(), [])

        await page.evaluate(() => {
            window.__d.parent.opt.clusterPoints = true
        })
        await waitUntilExist(page, '圓點已成叢集', () => window.__d.vm.map.queryRenderedFeatures().some((f) => f.properties.cluster && f.source === 'point-k-c-src'), { timeout: 30000 })
        await waitIconLayer('i')
        await waitIdle('開啟叢集後靜止')
        assert.deepStrictEqual(await readClusters(), ['point-k-c-src 3', 'point-k-i-src 3']) //spec(R30): 兩型皆成叢集
        let ids = await readLayers()
        await mountHost(page, genOpt(true), { waitBaseMap: false })
        await waitIconLayer('i')
        await waitIdle('重新掛載後靜止')
        assert.deepStrictEqual([[...ids].sort(), ['point-k-c-src 3', 'point-k-i-src 3']], [[...await readLayers()].sort(), await readClusters()]) //spec(R30): 同重新掛載者
    })
})
