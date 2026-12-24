// e2e: 預設底圖與來源標示(右下角常駐列出目前可見底圖、疊加層與啟用中地形之來源)
//
// 規格句(src/components/WMaplibreglVue.vue 之 @vue-prop 與規則帳本 R22, 以下代稱):
//   J-def   baseMaps: 「預設值詳見程式碼的defBaseMaps(免金鑰之公開服務, 預設顯示OpenFreeMap(淺灰))」
//   J-attr  baseMaps[i].attribution: 「以HTML顯示, 該底圖顯示時常駐列於地圖右下角」「不給…時raster與wms不列、vector沿用其TileJSON自帶者, type為'style'時不適用(沿用其來源TileJSON自帶者)」
//           「目前可見之底圖與啟用中之地形皆無來源標示時整行不出現」
//   J-tattr terrainMap.terrainSource.attribution: 「地形啟用時列於地圖右下角, 預設null(defTerrainMap給其來源連結)」
//   J-pos   R22: 來源標示不得收合、不得被面板遮住; 底部兩角之面板依該行實際高度上移(折行亦同), 該行不出現時面板距底 10px; 使用端自行 addControl 者維持隱藏
//
// 真實 user path(6 步):
//   1. 使用端掛載元件且不給 panelBaseMaps(或只給 terrainMap: {})
//   2. 看到淺灰底圖與右下角之來源文字及連結
//   3. 點底圖面板之 OpenStreetMap、OpenTopoMap、OpenFreeMap(深色)(真實點擊 radio), 看到底圖與來源文字隨之改變
//   4. 勾選與取消疊加層 OpenFreeMap Buildings(真實點擊 checkbox), 看到其來源加入與移除
//   5. 於窄圖台(寬 360)觀察來源文字折行, 底部兩角之面板上移而不重疊
//   6. 使用端以響應式 opt 改底圖之 attribution, 看到該行出現與消失、面板回到原位
//
// 按鈕全清單比對: 底圖面板之 radio 7 個(本檔真實點擊 3 個, 其餘為同一綁定)、疊加層 checkbox(有)、透明度滑桿(屬 e2e-opacity)、
//   縮放 +/- 與 3D 指北針(屬 e2e-zoomrange、既有)、來源連結(以可點性驗, 不點開: 會連外)。
//
// 底圖、地形請求一律由本機替身供應(test/tools/e2eBaseMapLocal.mjs), 每案斷言無其他外部請求。第二個元件實例以 Vue 父層持有響應式 opt 掛載(同使用端用法)。
// 標準圖政策: 無標準圖(語意斷言與當次像素取樣)。無 i18n, 單一變體。每個 it() 各自 new browser。
import assert from 'assert'
import launchE2eBrowser, { ensureE2eBrowser, PW_INSTALL_BUDGET_MS } from './tools/e2eLaunch.mjs'
import { closeE2eBrowser, assertE2eBrowsersClosed } from './tools/e2eNetGuard.mjs'
import { startServer, waitUntilExist } from './tools/e2e-setup.mjs'
import { routeCdnLocal } from './tools/e2eCdnLocal.mjs'
import { routeBaseMapLocal, waitColor as waitColorAt, STYLE_BACKGROUND, TILE_COLOR } from './tools/e2eBaseMapLocal.mjs'
import { mountHost, clickBaseMap as clickBaseMapOf } from './tools/e2eMount.mjs'

const TEXT_OFM = 'OpenFreeMap © OpenMapTiles Data from OpenStreetMap' //服務 TileJSON 自帶者
const TEXT_OSM = '© OpenStreetMap contributors'
const TEXT_TOPO = 'Kartendaten: © OpenStreetMap-Mitwirkende, SRTM | Kartendarstellung: © OpenTopoMap (CC-BY-SA)'
const URL_OSM_COPYRIGHT = 'https://www.openstreetmap.org/copyright'
const URL_TERRAIN = 'https://github.com/tilezen/joerd/blob/master/docs/attribution.md'
const GAP = 10 //四角面板與圖台邊緣之間距(樣式 .clsCorner-*)
//自給之底圖: 1x1 純色 data URI, 不經網路
const TILE_RED = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mO4o6HxHwAFPAIs0Zo91QAAAABJRU5ErkJggg=='

describe('e2e-attribution', function() {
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
    let net = null //{ served, blocked }
    let errs = null
    beforeEach(async function() {
        browser = await launchE2eBrowser({ headless: true })
        let ctx = await browser.newContext({ viewport: { width: 1000, height: 760 } })
        net = await routeBaseMapLocal(ctx) //底圖與地形請求由本機替身供應, 其餘外部請求一律中止(須早於 routeCdnLocal)
        await routeCdnLocal(ctx)
        page = await ctx.newPage()
        errs = []
        page.on('pageerror', (e) => errs.push(String(e.message)))
    })
    afterEach(async function() {
        if (browser) await closeE2eBrowser(browser)
        browser = null
        page = null
    })
    after(assertE2eBrowsersClosed)

    let ev = (fn, arg) => page.evaluate(fn, arg)

    let mount = (opt, size) => mountHost(page, opt, size)
    let waitColor = (rgb, label) => waitColorAt(page, rgb, label)
    let clickBaseMap = (name) => clickBaseMapOf(page, name)

    //來源標示之可觀察狀態: 顯示中之行數(使用端自加者若露出亦計入)、文字、連結網址、外框、是否收合成按鈕、自身與祖先中不透明度非 1 者
    let readAttrib = () => ev(() => {
        let shown = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility === 'visible'
        let els = [...document.querySelectorAll('#e2eHost .maplibregl-ctrl-attrib')].filter(shown)
        if (els.length === 0) return { shown: false }
        let el = els[0]
        let r = el.getBoundingClientRect()
        let faded = []
        for (let e = el; e; e = e.parentElement) if (getComputedStyle(e).opacity !== '1') faded.push(`${e.tagName}.${e.className}`)
        return {
            shown: true,
            n: els.length,
            faded,
            text: el.innerText.trim(),
            links: [...el.querySelectorAll('a')].map((a) => a.getAttribute('href')),
            rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom, height: r.height },
            button: shown(el.querySelector('summary')),
        }
    })
    //多個來源以 ' | ' 分隔, 先後由 maplibre 依長度定(規格未定), 故逐項比對而不比先後
    let waitText = (text) => waitUntilExist(page, `來源標示恰為「${text}」各項`, (t) => {
        let els = [...document.querySelectorAll('#e2eHost .maplibregl-ctrl-bottom-right .maplibregl-ctrl-attrib')].filter((e) => e.getClientRects().length > 0)
        let split = (s) => s.trim().split(' | ').sort().join('\n')
        return els.length === 1 && split(els[0].innerText) === split(t)
    }, { arg: text })
    //四角各面板之外框(有尺寸者)
    let readPanels = () => ev(() => [...document.querySelectorAll('#e2eHost .clsCorner')].flatMap((c) => {
        let corner = [...c.classList].find((v) => v.indexOf('clsCorner-') === 0).slice('clsCorner-'.length)
        return [...c.children].map((e) => {
            let r = e.getBoundingClientRect()
            return { corner, left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height }
        }).filter((v) => v.w > 0 && v.h > 0)
    }))
    let lowest = (panels, corner) => Math.max(...panels.filter((v) => v.corner === corner).map((v) => v.bottom))
    let cross = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
    let endCheck = () => {
        assert.deepStrictEqual(net.blocked, [], '底圖與地形以外之外部請求應為 0')
        assert.deepStrictEqual(errs, [], '不應有頁面錯誤')
    }

    it('E2E-T1 未給底圖: 顯示淺灰底圖與其來源; 點選其他底圖、勾選疊加層後來源隨之改變', async function() {
        await mount({ panelBaseMaps: { terrainMap: {} } })

        //J-def: 預設顯示 OpenFreeMap(淺灰)
        let names = await ev(() => [...document.querySelectorAll('#e2eHost .clsPanel label')].map((l) => ({ name: l.innerText.trim(), checked: l.querySelector('input').checked })))
        assert.deepStrictEqual(names.filter((v) => v.checked).map((v) => v.name), ['OpenFreeMap(淺灰)'])
        await waitColor(STYLE_BACKGROUND.positron, '預設底圖')

        //J-attr: type為'style'時沿用其來源TileJSON自帶者, 含三個連結; J-pos: 不收合成按鈕
        await waitText(TEXT_OFM)
        let a = await readAttrib()
        assert.deepStrictEqual(a.links, ['https://openfreemap.org', 'https://www.openmaptiles.org/', URL_OSM_COPYRIGHT])
        assert.strictEqual(a.button, false, '不得顯示收合按鈕')
        assert.deepStrictEqual(a.faded, [], '來源標示與其祖先之不透明度皆須為 1') //J-pos: 常駐可讀, 不得淡化

        //J-attr: 切換底圖後列新底圖之來源, 不再列舊底圖
        await clickBaseMap('OpenStreetMap')
        await waitText(TEXT_OSM)
        assert.deepStrictEqual((await readAttrib()).links, [URL_OSM_COPYRIGHT])
        await waitColor(TILE_COLOR.osm, 'OpenStreetMap')

        //J-attr: 疊加層(vector, 未給 attribution)顯示時列其 TileJSON 自帶者, 取消後不列
        await clickBaseMap('OpenFreeMap Buildings')
        await waitUntilExist(page, '疊加層之來源加入', () => {
            let t = document.querySelector('#e2eHost .maplibregl-ctrl-attrib').innerText
            return t.includes('OpenStreetMap contributors') && t.includes('OpenMapTiles')
        })
        await clickBaseMap('OpenFreeMap Buildings')
        await waitText(TEXT_OSM)

        await clickBaseMap('OpenTopoMap')
        await waitText(TEXT_TOPO)
        assert.deepStrictEqual((await readAttrib()).links, [URL_OSM_COPYRIGHT, 'https://opentopomap.org', 'https://creativecommons.org/licenses/by-sa/3.0/'])
        await waitColor(TILE_COLOR.topo, 'OpenTopoMap')

        await clickBaseMap('OpenFreeMap(深色)')
        await waitText(TEXT_OFM)
        await waitColor(STYLE_BACKGROUND.dark, 'OpenFreeMap(深色)')

        assert.ok(net.served.osm > 0 && net.served.topo > 0 && net.served.tilejson > 0, `前提: 替身確有供應 ${JSON.stringify(net.served)}`)
        endCheck()
    })

    it('E2E-T2 未給底圖亦未給地形: 底圖與地形之來源並列, 各有連結', async function() {
        await mount({})
        await waitText(`${TEXT_OFM} | Terrain: Tilezen Joerd`) //J-attr、J-tattr
        let a = await readAttrib()
        assert.deepStrictEqual([...a.links].sort(), ['https://openfreemap.org', 'https://www.openmaptiles.org/', URL_OSM_COPYRIGHT, URL_TERRAIN].sort())
        assert.ok(net.served.dem > 0, '前提: 內建地形已啟用(有 DEM 請求)')
        endCheck()
    })

    for (let [width, height] of [[900, 600], [360, 640]]) {
        it(`E2E-T3 圖台 ${width}x${height}: 來源標示完整位於圖台內且不與四角任一面板相交, 底部兩角之面板隨其高度上移且不與他角相交`, async function() {
            await mount({}, { width, height })
            let heights = []
            for (let [name, text] of [['OpenTopoMap', TEXT_TOPO], ['OpenStreetMap', TEXT_OSM]]) {
                await clickBaseMap(name)
                await waitText(`${text} | Terrain: Tilezen Joerd`)
                //J-pos: 面板依該行實際高度上移(底部兩角容器之下緣與該行上緣之間距為 10px)
                await waitUntilExist(page, `${name}: 底部面板已讓位`, (gap) => {
                    let top = document.querySelector('#e2eHost .maplibregl-ctrl-attrib').getBoundingClientRect().top
                    return ['bottomleft', 'bottomright'].every((c) => Math.abs(top - document.querySelector(`#e2eHost .clsCorner-${c}`).getBoundingClientRect().bottom - gap) <= 1)
                }, { arg: GAP })
                let a = await readAttrib()
                let panels = await readPanels()
                heights.push(a.rect.height)
                assert.strictEqual(a.button, false, `${name}: 不得收合成按鈕`) //J-pos: 窄圖台亦不收合
                //J-pos: 完整位於圖台內
                assert.ok(a.rect.left >= 0 && a.rect.top >= 0 && a.rect.right <= width + 0.5 && a.rect.bottom <= height + 0.5, `${name}: 來源標示超出圖台 ${JSON.stringify(a.rect)}`)
                //J-pos: 與四角各面板之外框兩兩不相交; 底部兩角之面板上移後亦不與他角之面板相交
                //  寬 360 時左上(底圖)與右上(地圖資訊)兩面板並排超過圖台寬度而相交, 與來源標示無關(兩面板位置不受其影響), 不在本案範圍
                assert.deepStrictEqual([...new Set(panels.map((v) => v.corner))].sort(), ['bottomleft', 'bottomright', 'topleft', 'topright'], '前提: 四角皆有面板')
                let boxes = [{ corner: 'attribution', ...a.rect }, ...panels]
                let hits = []
                boxes.forEach((p, i) => boxes.slice(i + 1).forEach((q) => {
                    if (cross(p, q)) hits.push(`${p.corner} × ${q.corner}`)
                }))
                assert.deepStrictEqual(hits.filter((v) => width > 360 || v !== 'topleft × topright'), [], `${name}: 外框相交`)
            }
            //前提: 窄圖台之長文字已折行(高度多於較短者), 讓位確依實際高度而非固定值
            if (width === 360) assert.ok(heights[0] > heights[1], `長文字應折行: ${heights}`)
            endCheck()
        })
    }

    it('E2E-T4 底圖與地形皆無來源標示: 整行不出現, 面板距底 10px; 執行期給與移除 attribution 時該行出現與消失; 使用端自加之控制項維持隱藏', async function() {
        await mount({ panelBaseMaps: { terrainMap: {}, baseMaps: [{ name: 'base', url: TILE_RED, colorShade: 'light', visible: true }] } })
        let bottoms = async () => {
            let p = await readPanels()
            return [lowest(p, 'bottomleft'), lowest(p, 'bottomright')]
        }
        let ctrlRects = () => ev(() => [...document.querySelectorAll('#e2eHost .e2e-ctrl')].map((e) => e.getClientRects().length))
        //J-attr: 整行不出現; J-pos: 面板距底 10px
        assert.deepStrictEqual(await readAttrib(), { shown: false })
        assert.deepStrictEqual(await bottoms(), [600 - GAP, 600 - GAP])

        //J-pos: 使用端自行 addControl 者維持隱藏(四角各一個自訂控制項, 另加一個 maplibre 之 AttributionControl 於其預設位置右下角), 且不使面板位移
        await ev(() => {
            let map = window.__d.vm.getMapObject()
            for (let pos of ['top-left', 'top-right', 'bottom-left', 'bottom-right']) {
                map.addControl({
                    onAdd: () => {
                        let d = document.createElement('div')
                        d.className = 'maplibregl-ctrl e2e-ctrl'
                        d.style.cssText = 'width:80px;height:40px'
                        return d
                    },
                    onRemove: () => {},
                }, pos)
            }
            let AttributionControl = map._controls.find((c) => c._container && c._container.classList.contains('maplibregl-ctrl-attrib')).constructor
            let ctrl = new AttributionControl({ customAttribution: 'Own control' })
            let onAdd = ctrl.onAdd.bind(ctrl)
            ctrl.onAdd = (m) => {
                let d = onAdd(m)
                d.classList.add('e2e-ctrl')
                return d
            }
            map.addControl(ctrl)
        })
        assert.strictEqual(await ev(() => document.querySelector('#e2eHost .maplibregl-ctrl-bottom-right .maplibregl-ctrl-attrib.e2e-ctrl').textContent.includes('Own control')), true, '前提: 使用端自加之 AttributionControl 已在右下角且有內容')
        assert.deepStrictEqual(await ctrlRects(), [0, 0, 0, 0, 0])
        assert.deepStrictEqual(await readAttrib(), { shown: false })
        assert.deepStrictEqual(await bottoms(), [600 - GAP, 600 - GAP])

        //J-attr: 執行期給 attribution → 該行出現, 面板讓位; 使用端自加者仍隱藏
        await ev(() => window.__d.parent.$set(window.__d.parent.opt.panelBaseMaps.baseMaps[0], 'attribution', '&copy; <a href="https://a.example/">Provider</a>'))
        await waitText('© Provider')
        await waitUntilExist(page, '面板已讓位', (b) => document.querySelector('#e2eHost .clsCorner-bottomleft').getBoundingClientRect().bottom < b, { arg: 600 - GAP })
        let a = await readAttrib()
        assert.strictEqual(a.n, 1, '只有元件自身之來源標示顯示')
        assert.deepStrictEqual((await bottoms()).map((v) => Math.round(v)), [Math.round(a.rect.top - GAP), Math.round(a.rect.top - GAP)])
        assert.deepStrictEqual(await ctrlRects(), [0, 0, 0, 0, 0])

        //J-attr: 移除後整行消失, 面板回到距底 10px
        await ev(() => window.__d.parent.$delete(window.__d.parent.opt.panelBaseMaps.baseMaps[0], 'attribution'))
        await waitUntilExist(page, '面板回到原位', (b) => document.querySelector('#e2eHost .clsCorner-bottomleft').getBoundingClientRect().bottom === b, { arg: 600 - GAP })
        assert.deepStrictEqual(await readAttrib(), { shown: false })
        assert.deepStrictEqual(await bottoms(), [600 - GAP, 600 - GAP])
        endCheck()
    })

    it('E2E-T5 圖台過矮而左上面板延伸至底部: 來源標示不被面板蓋住, 連結可點', async function() {
        await mount({ panelBaseMaps: { terrainMap: {} } }, { width: 360, height: 150 })
        await waitText(TEXT_OFM)
        let r = await ev(() => {
            let attrib = document.querySelector('#e2eHost .maplibregl-ctrl-attrib')
            let ra = attrib.getBoundingClientRect()
            let rp = document.querySelector('#e2eHost .clsCorner-topleft > *').getBoundingClientRect()
            return {
                overlap: ra.left < rp.right && rp.left < ra.right && ra.top < rp.bottom && rp.top < ra.bottom,
                tops: [...attrib.querySelectorAll('a')].map((a) => {
                    let rl = a.getClientRects()[0]
                    return document.elementFromPoint(rl.left + rl.width / 2, rl.top + rl.height / 2) === a
                }),
            }
        })
        assert.strictEqual(r.overlap, true, '前提: 左上面板已延伸至來源標示處')
        assert.deepStrictEqual(r.tops, [true, true, true]) //J-pos: 不得被面板遮住
        endCheck()
    })

})
