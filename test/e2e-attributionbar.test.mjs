// e2e: 底部資訊列(opt.panelAttribution.type 為 'bar'; 規則帳本 R24)
//
// 規格句(src/components/WMaplibreglVue.vue 之 @vue-prop, 以下代稱):
//   J-bar    type: 「'bar'(圖台底部之資訊列, 由左而右為比例尺、底圖服務之標誌、來源文字與圖資來源鈕, 點該鈕開啟逐層列出來源之面板)」「沒有任何來源標示時不出現圖資來源鈕」
//   J-list   type: 「圖層未隱藏者即列出(含目前縮放層級下不繪製者)」
//   J-fit    inlineKinds: 「放得下即列於列內, 放不下時浮於列上, 經showMs或使用者操作地圖後收起」「未列入者只列於圖資來源面板」
//   J-ms     showMs: 「自文字真正顯示於畫面起算(圖台隱藏或捲出畫面者不計)」
//   J-keep   baseMaps[i].attributionCollapsible: 「給false: 一律直接列出, 放不下時一直浮於列上並可折行」
//   J-size   maxHeight: 「超出者於面板內捲動, 圖台較矮時隨之縮小」
//   J-height @vue-event attrib-height: 「type為'bar'時為底部資訊列」
//   J-note  @vue-event attrib-note-height: 「不可收合之來源於列內放不下而一直浮於列上時, 該文字於底部資訊列上方所占之高度(含與資訊列之間距10)」「沒有者為0(初始即沒有者不送)」「會自行收起之來源文字與圖資來源面板不計」
//   J-clean  R24: 來源文字只留文字、連結與少數不帶屬性之標籤, 列內、浮動文字、面板三處皆同
//   J-paint  R24: 執行期只改 logo、attributionInline、attributionCollapsible 者不重建來源、不重抓圖磚
//   J-float  R24: 浮動文字與面板不蓋住縮放按鈕; 窄圖台又有寬圖例者仍須可讀
//
// 真實 user path: 開啟圖台 → 看到底部資訊列 → 點圖資來源鈕看各層來源、於清單內捲動、按關閉 → 換底圖 → 拖曳或縮放地圖(窄圖台之文字收起)
// 底圖為自給之 data URI 或本機替身, 不連外網。標準圖政策: 無標準圖(語意與幾何斷言)。無 i18n, 單一變體。每個 it() 各自 new browser。
import assert from 'assert/strict'
import launchE2eBrowser, { ensureE2eBrowser, PW_INSTALL_BUDGET_MS } from './tools/e2eLaunch.mjs'
import { closeE2eBrowser, assertE2eBrowsersClosed } from './tools/e2eNetGuard.mjs'
import { startServer, waitUntilExist } from './tools/e2e-setup.mjs'
import { routeCdnLocal } from './tools/e2eCdnLocal.mjs'
import { routeBaseMapLocal } from './tools/e2eBaseMapLocal.mjs'
import { mountHost, clickBaseMap } from './tools/e2eMount.mjs'
import { CLEAN_CASES } from './tools/attributionCases.mjs'

const TILE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mO4o6HxHwAFPAIs0Zo91QAAAABJRU5ErkJggg=='
const LONG = '© <a href="https://a.example/about" onclick="alert(1)">Provider A</a> © <a href="https://b.example/copyright">Provider B contributors</a> <a href="https://a.example/feedback">Improve this map</a>'
const LONG_TEXT = '© Provider A © Provider B contributors Improve this map'
const LOGO = { src: TILE, width: 65, height: 20, href: 'https://a.example', title: 'Provider A' }
const URL_OSM = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png' //由本機替身回應並計次
const URL_TOPO = 'https://a.tile.opentopomap.org/{z}/{x}/{y}.png'

//底圖 2 筆(甲為長文字附標誌, 乙不可收合)與疊加層 n 筆
let genOpt = (n = 2, ext = {}, extOpt = {}) => ({
    center: [23.5, 121.1],
    zoom: 7,
    panelZoom: { position: 'bottomright' },
    panelAttribution: { type: 'bar', inlineKinds: ['baseMap'], ...ext },
    panelBaseMaps: {
        terrainMap: {},
        baseMaps: [
            { name: '甲', url: TILE, colorShade: 'light', visible: true, attribution: LONG, logo: LOGO },
            { name: '乙', url: `${TILE}#b`, colorShade: 'light', visible: false, attribution: LONG.replace('Provider A', 'Provider C'), attributionCollapsible: false },
            ...Array.from({ length: n }, (v, i) => ({ name: `套圖${i + 1}`, url: `${TILE}#o${i}`, colorShade: '', visible: true, attribution: `機關${i + 1}` })),
        ],
    },
    ...extOpt,
})

describe('e2e-attributionbar', function() {
    this.timeout(180000)

    before(async function() {
        this.timeout(PW_INSTALL_BUDGET_MS + 60000)
        await ensureE2eBrowser()
    })
    before(async function() {
        this.timeout(150000)
        await startServer()
    })

    let browser = null
    let page = null
    let net = null
    let errs = null
    beforeEach(async function() {
        browser = await launchE2eBrowser({ headless: true })
        let ctx = await browser.newContext({ viewport: { width: 1000, height: 760 } })
        net = await routeBaseMapLocal(ctx)
        await routeCdnLocal(ctx)
        page = await ctx.newPage()
        errs = []
        page.on('pageerror', (e) => errs.push(String(e.message)))
        page.on('dialog', (d) => {
            errs.push(`dialog: ${d.message()}`)
            d.dismiss()
        })
    })
    afterEach(async function() {
        if (browser) await closeE2eBrowser(browser)
        browser = null
    })
    after(assertE2eBrowsersClosed)

    let ev = (fn, arg) => page.evaluate(fn, arg)
    let mount = async (opt, size) => {
        await mountHost(page, opt, { ...size, waitBaseMap: false })
        await waitUntilExist(page, '資訊列', () => !!document.querySelector('#e2eHost .clsBar')).catch((err) => {
            throw new Error(`${err.message}; 頁面錯誤: ${errs.join(' / ') || '無'}`)
        })
    }
    //資訊列之可觀察狀態
    let read = () => ev(() => {
        let q = (s) => [...document.querySelectorAll(`#e2eHost ${s}`)].filter((e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility === 'visible')
        let rect = (e) => {
            if (!e) return null
            let r = e.getBoundingClientRect()
            return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }
        }
        let text = (e) => e ? e.innerText.trim() : null
        let note = q('.clsBarNote')[0]
        return {
            bar: rect(q('.clsBar')[0]),
            scale: rect(q('.clsBarScale')[0]),
            scaleText: text(q('.clsBarScale')[0]),
            logo: rect(q('.clsBarLogo')[0]),
            inline: text(q('.clsBarText')[0]),
            inlineRect: rect(q('.clsBarText')[0]),
            links: q('.clsBarText a, .clsBarNote a').map((a) => a.outerHTML.replace(/ data-v-\w+(="")?/g, '')),
            btn: rect(q('.clsBar .clsBarBtn')[0]),
            note: text(note),
            noteRect: rect(note),
            noteClipped: note ? note.scrollHeight > note.clientHeight || note.scrollWidth > note.clientWidth : false,
            list: rect(q('.clsBarList')[0]),
            rows: q('.clsBarListItem').map((e) => e.innerText.trim().split('\n')),
            zoom: q('.clsZoomBtn').length ? rect(q('.clsZoomBtn')[0].parentElement) : null,
            corners: q('.clsCorner > *').map((e) => Math.round(e.getBoundingClientRect().bottom)),
            strip: q('.maplibregl-ctrl-attrib').length,
            scalePanel: q('.clsScale').length,
            heights: window.__d.log.filter((v) => v.k === 'attrib-height').map((v) => v.v),
        }
    })
    let clickBtn = () => page.locator('#e2eHost .clsBar .clsBarBtn').click()
    let drag = async () => {
        await page.mouse.move(150, 300)
        await page.mouse.down()
        await page.mouse.move(180, 330, { steps: 4 })
        await page.mouse.up()
    }
    let waitNote = (text, label = '來源文字浮出') => waitUntilExist(page, label, (s) => {
        let e = document.querySelector('#e2eHost .clsBarNote')
        return !!e && e.offsetHeight > 0 && e.innerText.includes(s)
    }, { arg: text })
    let waitNoNote = (label) => waitUntilExist(page, label, () => !document.querySelector('#e2eHost .clsBarNote'))
    let cross = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
    let endCheck = (blocked = []) => {
        assert.deepEqual([...new Set(net.blocked)], blocked, '外部請求')
        assert.deepEqual(errs, [], '不應有頁面錯誤(含 ResizeObserver 之通知未完成)與對話框')
    }

    it('E2E-B1 寬圖台: 比例尺、標誌、來源文字、圖資來源鈕依序在同一列, 取代來源標示行與比例尺面板; 點開後逐層列出', async function() {
        await mount(genOpt(), { width: 900, height: 600 })
        await waitUntilExist(page, '來源文字', () => !!document.querySelector('#e2eHost .clsBarText a'))
        let v = await read()
        assert.deepEqual([v.strip, v.scalePanel], [0, 0], '來源標示行與比例尺面板不再出現') //J-bar
        assert.deepEqual([v.bar.left, v.bar.right, v.bar.bottom, v.bar.bottom - v.bar.top], [0, 900, 600, 28]) //J-bar
        assert.ok(/^\d+ k?m$/.test(v.scaleText), v.scaleText)
        assert.ok(v.scale.left < v.logo.left && v.logo.right < v.inlineRect.left && v.inlineRect.right < v.btn.left, '由左而右之次序') //J-bar
        assert.equal(v.inline, LONG_TEXT) //J-fit
        assert.deepEqual(v.links[0], '<a href="https://a.example/about" target="_blank" rel="noopener">Provider A</a>') //J-clean
        assert.equal(v.links.length, 3)
        assert.equal(v.note, null, '放得下者不浮出')
        assert.deepEqual(v.heights, [28]) //J-height
        assert.ok(Math.abs(v.bar.top - v.zoom.bottom - 10) <= 1, '縮放按鈕讓出資訊列')

        await clickBtn()
        v = await read()
        assert.deepEqual(v.rows, [['底圖：甲', LONG_TEXT], ['套圖：套圖2', '機關2'], ['套圖：套圖1', '機關1']]) //J-bar、J-fit(疊加層只列於面板)
        assert.ok(!cross(v.list, v.zoom) && !cross(v.list, v.bar), '面板不蓋住縮放按鈕與資訊列') //J-float
        await page.locator('#e2eHost .clsBarList .clsBarBtn').click()
        assert.equal((await read()).list, null)

        //隱藏疊加層後不再列出
        await clickBaseMap(page, '套圖2')
        await clickBtn()
        await waitUntilExist(page, '套圖2 移除', () => document.querySelectorAll('#e2eHost .clsBarListItem').length === 2) //J-list
        endCheck()
    })

    it('E2E-B2 窄圖台: 來源文字浮於列上, 逾時收起; 標誌、比例尺、圖資來源鈕不變', async function() {
        await mount(genOpt(2, { showMs: 1500 }), { width: 360, height: 600 })
        await waitNote(LONG_TEXT)
        let v = await read()
        assert.equal(v.note, LONG_TEXT) //J-fit
        assert.equal(v.inline, null)
        assert.ok(v.noteRect.left >= 0 && !cross(v.noteRect, v.zoom) && v.noteRect.bottom < v.bar.top) //J-float
        await waitNoNote('逾時收起')
        let w = await read()
        assert.deepEqual([w.inline, w.logo, w.btn, w.bar], [null, v.logo, v.btn, v.bar])
        await clickBtn()
        assert.equal((await read()).rows[0][1], LONG_TEXT, '收起後仍可由圖資來源鈕看到')
        endCheck()
    })

    it('E2E-B3 窄圖台: 使用者拖曳、滾輪或按縮放按鈕即收起, 程式移動者不收; 不可收合者不收; 換底圖重新顯示', async function() {
        await mount(genOpt(2, { showMs: 600000 }), { width: 360, height: 600 })
        await waitNote(LONG_TEXT)
        await ev(() => window.__d.vm.getMapObject().panBy([5, 5], { duration: 0 }))
        assert.equal((await read()).note, LONG_TEXT, '非使用者操作之移動不收起')
        await drag()
        await waitNoNote('拖曳後收起') //J-fit

        await clickBaseMap(page, '乙')
        await waitNote('Provider C', '新底圖之來源浮出')
        assert.equal((await read()).logo, null, '乙無標誌')
        await drag()
        await waitUntilExist(page, '平移已結束', () => window.__d.vm.state === 'idle')
        assert.ok((await read()).note.includes('Provider C'), '不可收合者留著') //J-keep

        for (let [label, act] of [['按縮放按鈕', () => page.locator('#e2eHost .clsZoomBtn').first().click()], ['滾輪', async () => {
            await page.mouse.move(150, 300)
            await page.mouse.wheel(0, 120)
        }]]) {
            await clickBaseMap(page, '甲')
            await waitNote('Provider A', '換回後重新浮出')
            await act()
            await waitNoNote(`${label}後收起`) //J-fit
            await clickBaseMap(page, '乙')
            await waitNote('Provider C')
        }
        endCheck()
    })

    it('E2E-B4 來源很多: 面板限高, 於面板內捲動而地圖不縮放; 圖台變矮時隨之縮小', async function() {
        await mount(genOpt(12), { width: 900, height: 600 })
        await waitUntilExist(page, '圖資來源鈕', () => !!document.querySelector('#e2eHost .clsBar .clsBarBtn'))
        await clickBtn()
        let v = await read()
        assert.equal(v.rows.length, 13)
        assert.equal(Math.round(v.list.bottom - v.list.top), 240) //J-size
        let st = () => ev(() => {
            let e = document.querySelector('#e2eHost .clsBarListBody')
            return { top: e.scrollTop, over: e.scrollHeight > e.clientHeight, zoom: window.__d.vm.getMapObject().getZoom() }
        })
        let a = await st()
        assert.deepEqual([a.top, a.over], [0, true])
        await page.mouse.move(v.list.left + 40, v.list.top + 100)
        await page.mouse.wheel(0, 120)
        await waitUntilExist(page, '清單已捲動', () => document.querySelector('#e2eHost .clsBarListBody').scrollTop > 0) //J-size
        assert.equal((await st()).zoom, a.zoom)
        await ev(() => {
            window.__d.vm.$el.style.maxHeight = '200px' //高度由父層給定, 重繪時會寫回, 故以上限改變
        })
        await waitUntilExist(page, '隨圖台縮小', () => {
            let r = document.querySelector('#e2eHost .clsBarList').getBoundingClientRect()
            return r.top >= 0 && r.height < 200
        }) //J-size
        endCheck()
    })

    it('E2E-B5 執行期於兩種顯示方式間切換: 各自出現與消失, 高度事件隨之', async function() {
        await mount(genOpt(), { width: 900, height: 600 })
        await waitUntilExist(page, '高度 28', () => window.__d.log.some((v) => v.k === 'attrib-height' && v.v === 28))
        await ev(() => {
            window.__d.parent.opt.panelAttribution.type = 'strip'
        })
        await waitUntilExist(page, '改回來源標示行', () => !document.querySelector('#e2eHost .clsBar') && document.querySelector('#e2eHost .maplibregl-ctrl-attrib').offsetHeight > 0)
        let v = await read()
        assert.deepEqual([v.strip, v.scalePanel], [1, 1])
        await ev(() => {
            window.__d.parent.opt.panelAttribution.type = 'bar'
        })
        await waitUntilExist(page, '再用資訊列', () => !!document.querySelector('#e2eHost .clsBar'))
        await waitUntilExist(page, '高度事件回到 28', () => window.__d.log.filter((x) => x.k === 'attrib-height').length === 3)
        let hs = (await read()).heights
        assert.ok(hs[0] === 28 && hs[1] > 0 && hs[1] !== 28 && hs[2] === 28, JSON.stringify(hs)) //J-height
        endCheck()
    })

    it('E2E-B6 來源文字之清除(真瀏覽器之解析器): 面板、列內、浮動文字三處皆只留允許者, 不執行程式、不發請求', async function() {
        //每案一個疊加層; 上層者在前, 故倒序加入
        let cases = [...CLEAN_CASES].reverse().map(([, html], i) => ({ name: `c${i}`, url: `${TILE}#c${i}`, colorShade: '', visible: true, attribution: html }))
        let opt = genOpt(0, { inlineKinds: ['overlay'], showMs: 600000 })
        opt.panelBaseMaps.baseMaps = cases
        opt.panelBaseMaps.show = false
        await mount(opt, { width: 900, height: 600 })
        await waitNote('A & B')
        //實際產生之元素與屬性
        let check = (sel) => ev((s) => {
            let els = [...document.querySelectorAll(`#e2eHost ${s} *`)]
            return {
                n: els.length,
                tags: [...new Set(els.map((e) => e.localName))].sort(),
                attrs: [...new Set(els.flatMap((e) => [...e.attributes].map((a) => `${e.localName}.${a.name}`)))].sort(),
                protocols: [...new Set(els.filter((e) => e.localName === 'a').map((e) => e.protocol))].sort(),
            }
        }, sel)
        let want = { tags: ['a', 'b', 'br', 'em', 'i', 'span', 'strong', 'sub', 'sup'], attrs: ['a.href', 'a.rel', 'a.target'], protocols: ['http:', 'https:', 'mailto:'] }
        let { n, ...got } = await check('.clsBarNote')
        assert.ok(n > 20)
        assert.deepEqual(got, want) //J-clean
        await clickBtn()
        let rows = await ev(() => [...document.querySelectorAll('#e2eHost .clsBarListItem')].map((e) => e.lastElementChild.innerHTML))
        assert.deepEqual(rows, CLEAN_CASES.map((v) => v[2]).filter((s) => s !== '')) //J-clean
        //列內: 只留一個放得下者
        await ev((list) => {
            window.__d.parent.opt.panelBaseMaps.baseMaps = list
        }, [{ ...cases[0], attribution: '<b onclick="alert(1)">B</b><img src="https://x.example/i.png" onerror="alert(1)"><a href="javascript:alert(1)">J</a>' }])
        await waitUntilExist(page, '列內文字', () => {
            let e = document.querySelector('#e2eHost .clsBarText')
            return !!e && e.innerHTML === '<b>B</b>J'
        }) //J-clean
        //該圖檔只由隱藏中之來源標示行載入(maplibre 依其自己之規則產生, 同 'strip'), 資訊列內沒有圖檔
        assert.deepEqual(await ev(() => ['.clsBar', '.clsBarFloats', '.maplibregl-ctrl-attrib'].map((s) => document.querySelectorAll(`#e2eHost ${s} img`).length)), [0, 0, 1]) //J-clean
        endCheck(['https://x.example/i.png'])
    })

    it('E2E-B7 執行期只改標誌與列法: 資訊列隨之改變, 不重建來源與圖層、不重抓圖磚; 對照: 改標示文字者重建', async function() {
        let opt = genOpt(0)
        opt.panelBaseMaps.baseMaps = [
            { name: '甲', url: URL_OSM, colorShade: 'light', visible: true, attribution: '甲文' },
            { name: '套', url: URL_TOPO, colorShade: '', visible: true, attribution: '套文' },
        ]
        await mount(opt, { width: 900, height: 600 })
        let waitLoaded = () => waitUntilExist(page, '圖磚載完', () => window.__d.vm.state === 'idle' && window.__d.vm.getMapObject().loaded())
        await waitUntilExist(page, '列內文字', () => (document.querySelector('#e2eHost .clsBarText') || {}).innerText === '甲文')
        await waitLoaded()
        let snap = () => ev(() => {
            let map = window.__d.vm.getMapObject()
            let ids = Object.keys(map.getStyle().sources).filter((id) => id.indexOf('basemap-src-') === 0)
            window.__src = window.__src || ids.map((id) => map.getSource(id))
            return { ids, layers: map.getLayersOrder(), same: ids.map((id, i) => map.getSource(id) === window.__src[i]) }
        })
        let a = { ...(await snap()), osm: net.served.osm, topo: net.served.topo }
        assert.ok(a.ids.length === 2 && a.osm > 0 && a.topo > 0, JSON.stringify(a))
        let set = (i, ext) => ev(({ i: k, ext: v }) => {
            let p = window.__d.parent
            Object.keys(v).forEach((key) => p.$set(p.opt.panelBaseMaps.baseMaps[k], key, v[key]))
        }, { i, ext })
        await set(0, { logo: LOGO, attributionCollapsible: false })
        await set(1, { attributionInline: true })
        await waitUntilExist(page, '標誌與疊加層文字', () => !!document.querySelector('#e2eHost .clsBarLogo') && document.querySelector('#e2eHost .clsBarText').innerText === '甲文 | 套文')
        await waitLoaded()
        assert.deepEqual({ ...(await snap()), osm: net.served.osm, topo: net.served.topo }, a) //J-paint
        //對照
        await set(0, { attribution: '甲文二' })
        await waitUntilExist(page, '新文字', () => document.querySelector('#e2eHost .clsBarText').innerText.indexOf('甲文二') === 0)
        assert.deepEqual((await snap()).same, [false, false])
        endCheck()
    })

    it('E2E-B8 計時自文字真正顯示於畫面起算: 圖台隱藏、移出畫面期間不計', async function() {
        await mount(genOpt(2, { showMs: 1500 }), { width: 360, height: 600 })
        await waitNoNote('首次逾時收起')
        for (let [label, hide] of [['隱藏', 'display:none'], ['移出畫面', 'left:-2000px']]) {
            await ev((css) => {
                let host = document.querySelector('#e2eHost')
                host.dataset.css = host.dataset.css || host.style.cssText
                host.style.cssText = `${host.dataset.css};${css}`
                let ps = window.__d.parent.opt
                ps.panelAttribution.type = 'strip'
            }, hide)
            await waitUntilExist(page, '資訊列移除', () => !document.querySelector('#e2eHost .clsBar'))
            await ev(() => {
                window.__d.parent.opt.panelAttribution.type = 'bar'
            })
            await waitUntilExist(page, '資訊列重建', () => !!document.querySelector('#e2eHost .clsBar'))
            await page.waitForTimeout(3000) //規格規定之時間(1500)之兩倍: 期間未顯示, 不得算作已看過
            let t0 = await ev(() => {
                let host = document.querySelector('#e2eHost')
                host.style.cssText = host.dataset.css
                return performance.now()
            })
            await waitNote(LONG_TEXT, `${label}後再顯示時浮出`) //J-ms
            await waitNoNote(`${label}: 顯示後逾時收起`)
            assert.ok(await ev(() => performance.now()) - t0 >= 1500, label) //J-ms
        }
        endCheck()
    })

    it('E2E-B9 清單以圖層未隱藏為準: 縮放範圍外者照列; 換底圖後舊者不留; 樣式檔取不到者不列, 取得者列其來源自帶之標示', async function() {
        let url = 'https://fail.example/style.json' //替身一律中止
        let opt = genOpt(0)
        opt.panelBaseMaps.baseMaps = [
            { name: '甲', url: TILE, colorShade: 'light', visible: true, attribution: '甲文' },
            { name: '失敗', type: 'style', url, colorShade: 'light', visible: false },
            { name: '樣式', type: 'style', url: 'https://tiles.openfreemap.org/styles/bright', colorShade: 'light', visible: false },
            { name: '建物', type: 'vector', url: 'https://tiles.openfreemap.org/planet', layer: 'building', layerType: 'fill-extrusion', minzoom: 13, colorShade: '', visible: true, attribution: '建物文' },
        ]
        await mount(opt, { width: 900, height: 600 })
        await waitUntilExist(page, '圖資來源鈕', () => !!document.querySelector('#e2eHost .clsBar .clsBarBtn'))
        await clickBtn()
        let waitRows = (label, names) => waitUntilExist(page, label, (s) => [...document.querySelectorAll('#e2eHost .clsBarListName')].map((e) => e.innerText).join() === s, { arg: names.join() })
        await waitRows('甲與建物', ['底圖：甲', '套圖：建物']) //J-list
        await clickBaseMap(page, '失敗')
        await waitRows('舊底圖移除, 取不到者不列', ['套圖：建物']) //J-list
        await clickBaseMap(page, '樣式')
        await waitRows('樣式底圖', ['底圖：樣式', '套圖：建物']) //J-list
        assert.equal((await read()).rows[0][1], 'OpenFreeMap © OpenMapTiles Data from OpenStreetMap')
        endCheck([url])
    })

    it('E2E-B10 圖台寬 320, 右下角有寬 300 之圖例與縮放按鈕: 浮動文字與面板仍可讀, 不蓋住縮放按鈕', async function() {
        let points = [[24.325, 120.786, 0], [23.944, 120.968, 0.15], [24.884, 121.234, 0.2], [24.579, 121.345, 0.62], [24.664, 121.761, 0.35], [23.803, 121.397, 0.3]]
        await mount(genOpt(2, { showMs: 600000 }, { panelLegends: { width: 300 }, contourSets: [{ title: '等值線', points, visible: true }] }), { width: 320, height: 600 })
        await waitNote(LONG_TEXT)
        let v = await read()
        let legend = await ev(() => Math.max(...[...document.querySelectorAll('#e2eHost .clsCorner-bottomright > *')].map((e) => e.offsetWidth)))
        assert.ok(legend >= 300, `前提: 圖例寬 ${legend}`)
        assert.ok(v.noteRect.right - v.noteRect.left >= 200, JSON.stringify(v.noteRect)) //J-float
        assert.ok(!cross(v.noteRect, v.zoom) && !v.noteClipped && v.noteRect.left >= 0) //J-float
        await clickBtn()
        v = await read()
        assert.ok(v.list.right - v.list.left >= 200 && !cross(v.list, v.zoom) && v.list.left >= 0, JSON.stringify(v.list)) //J-float
        assert.equal(v.rows[0][0], '底圖：甲')
        endCheck()
    })

    it('E2E-B11 不可收合者放不下: 一直顯示並折行, 四角面板不因此移動; 面板開啟時並存而不重疊, 底圖列於最前', async function() {
        let opt = genOpt(12, { showMs: 1000 })
        opt.panelBaseMaps.show = false
        opt.panelBaseMaps.baseMaps[0].visible = false
        opt.panelBaseMaps.baseMaps[1].visible = true
        await mount(opt, { width: 320, height: 400 })
        await waitNote('Provider C')
        let v = await read()
        await page.waitForTimeout(2000) //逾 showMs 之兩倍
        await drag()
        let w = await read()
        assert.deepEqual([w.note, w.noteRect], [v.note, v.noteRect]) //J-keep
        assert.ok(w.noteRect.bottom - w.noteRect.top > 32 && !w.noteClipped, '折行而未被裁去') //J-keep
        assert.ok(w.corners.length > 0 && w.corners.every((b) => b <= w.bar.top), '面板只讓出資訊列')
        assert.deepEqual(w.heights, [28], '浮動文字不計入高度') //J-height
        await clickBtn()
        let x = await read()
        assert.deepEqual([x.note, x.corners, x.rows[0][0]], [v.note, w.corners, '底圖：乙']) //J-keep
        assert.ok(!cross(x.list, x.noteRect) && x.list.top >= 0 && x.list.bottom - x.list.top >= 60, JSON.stringify([x.list, x.noteRect]))
        endCheck()
    })

    it('E2E-B13 不可收合之文字高於圖台: 限於圖台之內而於框內捲動, 首行看得到', async function() {
        let opt = genOpt(1, { showMs: 1000 })
        opt.panelBaseMaps.baseMaps[0].attribution = ['必須顯示', ...Array.from({ length: 15 }, (v, i) => `來源${i}`)].join('<br>')
        opt.panelBaseMaps.baseMaps[0].attributionCollapsible = false
        await mount(opt, { width: 320, height: 180 })
        await waitNote('必須顯示')
        let v = await read()
        let host = await ev(() => document.querySelector('#e2eHost').getBoundingClientRect().top)
        assert.ok(v.noteRect.top >= host && v.noteRect.bottom <= v.bar.top && v.noteClipped, JSON.stringify([host, v.noteRect, v.bar])) //J-keep
        let box = await ev(() => {
            let e = document.querySelector('#e2eHost .clsBarNote')
            e.scrollTop = 1e6
            return [getComputedStyle(e).overflowY, e.scrollTop > 0]
        })
        assert.deepEqual(box, ['auto', true])
        endCheck()
    })

    it('E2E-B14 不可收合者一直浮著: 送出其於資訊列上方所占之高度, 折行、放得下、換底圖皆隨之; 可收合者不送; 自有面板據以讓位', async function() {
        await mount(genOpt(2, { showMs: 600000 }), { width: 900, height: 600 })
        //自有面板: 高度上限依兩事件讓位
        await ev(() => {
            let own = document.createElement('div')
            own.id = 'own'
            own.style.cssText = 'position:absolute;left:10px;top:10px;width:60px;height:2000px;z-index:11;background:#fcc'
            document.querySelector('#e2eHost').appendChild(own)
            let hs = { 'attrib-height': 28, 'attrib-note-height': 0 }
            let fit = () => {
                own.style.maxHeight = `calc(100% - ${hs['attrib-height'] + hs['attrib-note-height'] + 20}px)`
            }
            fit()
            Object.keys(hs).forEach((k) => window.__d.vm.$on(k, (v) => {
                hs[k] = v
                fit()
            }))
        })
        let notes = () => ev(() => window.__d.log.filter((v) => v.k === 'attrib-note-height').map((v) => v.v))
        let own = () => ev(() => {
            let { left, top, right, bottom } = document.querySelector('#own').getBoundingClientRect()
            return { left, top, right, bottom }
        })
        let setWidth = (w) => ev((px) => {
            window.__d.vm.$el.style.maxWidth = `${px}px` //寬度由父層給定, 重繪時會寫回, 故以上限改變
        }, w)
        let waitLast = (label, n) => waitUntilExist(page, label, (k) => window.__d.log.filter((v) => v.k === 'attrib-note-height').length === k, { arg: n })
        await setWidth(360)
        await waitNote('Provider A')
        assert.deepEqual(await notes(), [], '可收合者不送') //J-note
        let show = (name) => ev((s) => {
            window.__d.parent.opt.panelBaseMaps.baseMaps.filter((v) => v.colorShade !== '').forEach((v) => {
                v.visible = v.name === s
            })
        }, name)
        await show('乙')
        await waitNote('Provider C')
        await waitLast('首次送出', 1)
        for (let [i, w] of [[0, 360], [1, 200]]) {
            if (i > 0) await setWidth(w)
            await waitLast(`寬 ${w}`, i + 1)
            let [v, o, hs] = [await read(), await own(), await notes()]
            assert.equal(hs[i], Math.round(v.bar.top - v.noteRect.top), `寬 ${w}`) //J-note
            assert.ok(o.bottom <= v.noteRect.top && !cross(o, v.noteRect), JSON.stringify([o, v.noteRect]))
        }
        let hs = await notes()
        assert.ok(hs[1] > hs[0], JSON.stringify(hs)) //J-note: 較窄者折行較多
        await clickBtn()
        await page.locator('#e2eHost .clsBarList .clsBarBtn').click()
        await setWidth(360)
        await waitLast('回到 360', 3)
        await setWidth(900)
        await waitLast('放得下', 4)
        await setWidth(360)
        await waitLast('再次放不下', 5)
        await show('甲')
        await waitLast('換成可收合者', 6)
        assert.deepEqual((await notes()).slice(2), [hs[0], 0, hs[0], 0]) //J-note
        assert.deepEqual((await read()).heights, [28], '浮動文字不計入 attrib-height') //J-height
        endCheck()
    })

    it('E2E-B15 自有面板之層級: 11 以下者不蓋「圖資來源」面板, 其關閉鈕點得到; 對照: 12 者蓋住', async function() {
        await mount(genOpt(), { width: 360, height: 600 })
        await waitUntilExist(page, '圖資來源鈕', () => !!document.querySelector('#e2eHost .clsBar .clsBarBtn'))
        await clickBtn()
        let hit = (z) => ev((zIndex) => {
            let own = document.querySelector('#own') || document.createElement('div')
            own.id = 'own'
            own.style.cssText = `position:absolute;left:0;top:0;width:360px;height:572px;z-index:${zIndex};background:#fcc`
            document.querySelector('#e2eHost').appendChild(own)
            let r = document.querySelector('#e2eHost .clsBarList .clsBarBtn').getBoundingClientRect()
            let e = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2)
            return e.id === 'own' ? 'own' : (e.closest('.clsBarList') ? 'list' : e.outerHTML.slice(0, 80))
        }, z)
        assert.deepEqual([await hit(10), await hit(11), await hit(12)], ['list', 'list', 'own']) //README〈自有面板的層級與讓位〉
        endCheck()
    })

    it('E2E-B12 沒有底圖亦無任何來源: 只有比例尺, 不出現圖資來源鈕', async function() {
        let opt = genOpt(0)
        opt.panelBaseMaps.baseMaps = []
        await mount(opt, { width: 360, height: 400 })
        let v = await read()
        assert.ok(/^\d+ k?m$/.test(v.scaleText), v.scaleText)
        assert.deepEqual([v.btn, v.inline, v.note, v.logo], [null, null, null, null]) //J-bar
        endCheck()
    })

})
