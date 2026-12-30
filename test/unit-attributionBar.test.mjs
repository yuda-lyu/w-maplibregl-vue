// unit: 底部資訊列之設定、來源清單、文字清除與版面計算(規則帳本 R24)
//   src/js/configProcessor.mjs、attributionItems.mjs、cleanAttribution.mjs、attributionLayout.mjs、basemapManager.mjs、defBaseMaps.mjs
//
// 規格句(src/components/WMaplibreglVue.vue 之 @vue-prop, 以下代稱):
//   J-type  panelAttribution.type: 「可選'strip'…、'bar'…, 預設'strip'」
//   J-kinds inlineKinds: 「可選'baseMap'、'overlay'、'terrain'、'other'」「給空陣列則皆只列於面板, 無任何有效種類者用預設」
//   J-ms    showMs: 「須為大於0且不大於2147483647之有效數字, 無效視為未給, 預設5000」
//   J-size  height: 「須為大於等於16」, maxWidth、maxHeight: 「須為大於0」, 皆「無效視為未給」
//   J-text  「本區各顏色與文字非字串或為空白字串者用預設」「只給部分鍵者其餘用預設」; panelZoom 各色同
//   J-list  type: 「逐層列出來源」「圖層未隱藏者即列出(含目前縮放層級下不繪製者)」; 含服務 TileJSON 與樣式檔自帶者
//   J-inl   baseMaps[i].attributionInline: 「不給則依opt.panelAttribution.inlineKinds」
//   J-keep  baseMaps[i].attributionCollapsible: 「給false: 一律直接列出(不論attributionInline與inlineKinds)」; 「defBaseMaps之OpenStreetMap與OpenTopoMap給false」
//   J-logo  baseMaps[i].logo: 「該底圖顯示時列於底部資訊列, 同一圖檔只列一次, 未給有效之src、width、height者不列」「href只收http或https之絕對網址」
//   J-paint R24: 執行期只改 logo、attributionInline、attributionCollapsible 者不重建來源與圖層(同 name)
//   J-room  R24: 列內可放來源文字之寬 = 圖台寬扣除內距、比例尺、標誌、圖資來源鈕與各項間距
//   J-float R24: 浮動框避開其高度範圍內之面板; 剩餘寬不足以閱讀者只避開縮放按鈕
import assert from 'assert/strict'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import { listAttributionItems } from '../src/js/attributionItems.mjs'
import { calcFloatRange, calcTextRoom } from '../src/js/attributionLayout.mjs'
import { applyBaseMaps, createBaseMapFinder, isBaseMapsPaintOnlyDiff, isBaseMapsStructuralDiff, updateBaseMapsIncremental } from '../src/js/basemapManager.mjs'
import { cleanAttribution, getSafeHref } from '../src/js/cleanAttribution.mjs'
import { computePanelAttribution, computePanelZoom } from '../src/js/configProcessor.mjs'
import defBaseMaps from '../src/js/defBaseMaps.mjs'
import { CLEAN_CASES } from './tools/attributionCases.mjs'
import { useDomParser } from './tools/domParserStub.mjs'
import { createSourceMap, raster } from './tools/fakeSourceMap.mjs'
import { guardNet } from './tools/nodeNetGuard.mjs'
import { checkKey, merge, throwing } from './tools/numCases.mjs'

const DEF = {
    type: 'strip',
    inlineKinds: ['baseMap', 'overlay', 'terrain', 'other'],
    showMs: 5000,
    height: 28,
    maxWidth: 300,
    maxHeight: 240,
    backgroundColor: 'rgba(17,22,30,0.82)',
    lineColor: 'rgba(255,255,255,0.12)',
    textColor: 'rgba(255,255,255,0.88)',
    textColorSecondary: 'rgba(255,255,255,0.55)',
    iconColorActive: '#ff5c93',
    text: { title: '圖資來源', close: '關閉', baseMap: '底圖', overlay: '套圖', terrain: '地形', other: '其他' },
}
const DEF_ZOOM = {
    show: true,
    position: 'bottomleft',
    backgroundColor: 'rgba(255,255,255,0.95)',
    backgroundColorHover: 'rgba(230,230,230,1)',
    iconColor: '#000',
    iconColorHover: '#000',
    lineColor: '#ccc',
    text: { zoomIn: '放大', zoomOut: '縮小' },
}
//文字鍵之無效值: null、種類不合、超出範圍(沒有內容)
const BAD_TEXT = [undefined, null, 5, true, {}, ['#abc'], () => '#abc', '', '  ']

//逐一以「只含該鍵之設定」檢查文字鍵: 無效與讀取拋錯者用預設, 有效者照用; 其餘鍵不受影響
function checkTexts(run, def, keys) {
    for (let key of keys) {
        it(`${key}: 有內容之字串照用, 其餘(未給、null、種類不合、空白、讀取拋錯)用預設`, function() {
            assert.deepEqual(run({ [key]: ' x ' }), { ...def, [key]: ' x ' }) //J-text
            for (let v of BAD_TEXT) assert.deepEqual(run({ [key]: v }), def, `${key}=${String(v)}`) //J-text
            assert.deepEqual(run(throwing(key)), def)
        })
    }
}

//debug 為 true 時, 各鍵無效者之警告須指出鍵名與可用之值
function checkWarns(fn, wants) {
    let msgs = []
    let warn0 = console.warn
    console.warn = (...args) => msgs.push(args.join(' '))
    try {
        getOptReader.resetWarned() //同一鍵每個行程只警告一次
        fn()
    }
    finally {
        console.warn = warn0
    }
    for (let [k, desc] of Object.entries(wants)) assert.ok(msgs.some((m) => m.includes(`opt.${k}:`) && m.includes(`must be ${desc},`)), `${k}: ${JSON.stringify(msgs)}`)
}

describe('unit-attributionBar', function() {

    let undo = null
    let guard = null
    before(function() {
        undo = useDomParser()
        guard = guardNet()
    })
    afterEach(function() {
        guard.assertNone()
    })
    after(function() {
        undo()
        guard.undo()
    })

    it('AC0 連外守門有效: 走全域 fetch 之外部請求於送出前中斷並記下, 清空前使該案轉紅', async function() {
        await assert.rejects(fetch('https://guard.invalid/x'), (err) => /blocked by nodeNetGuard: guard\.invalid:443/.test(err.cause.message))
        assert.throws(() => guard.assertNone(), /guard\.invalid:443/)
        assert.deepEqual(guard.take(), [])
    })

    describe('AC1 panelAttribution 之各鍵', function() {
        let run = (p) => computePanelAttribution({ panelAttribution: p })
        for (let key of ['showMs', 'height', 'maxWidth', 'maxHeight']) {
            let range = { showMs: [[1, 1], [0.5, 0.5], [2147483647, 2147483647], ['3000', 3000]], height: [[16, 16], ['40', 40]] }[key] || [[1, 1], ['200', 200]]
            let bad = { showMs: [0, '0', -1, 2147483648], height: [0, -1, 15.9] }[key] || [0, -1]
            checkKey({ key, run: (p) => run(p)[key], def: DEF[key], ok: range, bad }) //J-ms、J-size
        }
        checkTexts(run, DEF, Object.keys(DEF).filter((k) => /Color/.test(k)))

        it('type: 只收 strip 與 bar, 其餘用預設 strip', function() {
            for (let v of ['strip', 'bar']) assert.deepEqual(run({ type: v }), { ...DEF, type: v }) //J-type
            for (let v of [undefined, null, 1, true, {}, ['bar'], '', 'BAR', 'x']) assert.deepEqual(run({ type: v }), DEF, String(v)) //J-type
            assert.deepEqual(run(throwing('type')), DEF)
        })
        it('inlineKinds: 略去無效之種類並依固定次序, 空陣列為全不列, 全數無效者用預設', function() {
            assert.deepEqual(run({ inlineKinds: ['other', 1, 'baseMap', 'x', 'other'] }), { ...DEF, inlineKinds: ['baseMap', 'other'] }) //J-kinds
            assert.deepEqual(run({ inlineKinds: [] }), { ...DEF, inlineKinds: [] }) //J-kinds
            for (let v of [undefined, null, 5, 'baseMap', {}, ['x'], [null]]) assert.deepEqual(run({ inlineKinds: v }), DEF, String(v)) //J-kinds
            assert.deepEqual(run(throwing('inlineKinds')), DEF)
        })
        it('整組與 text: 非物件或讀取拋錯者各鍵皆用預設; 不改動傳入之 opt, 結果不與其共用', function() {
            for (let v of [undefined, null, 1, 'bar', [], {}]) {
                assert.deepEqual(run(v), DEF, String(v))
                assert.deepEqual(run({ text: v }), DEF, String(v)) //J-text
            }
            for (let v of [undefined, null, 1, {}, throwing('panelAttribution')]) assert.deepEqual(computePanelAttribution(v), DEF)
            assert.deepEqual(run(throwing('text')), DEF)
            let p = { type: 'bar', inlineKinds: ['baseMap'], text: { title: 'Sources' } }
            let p0 = structuredClone(p)
            let r = run(p)
            assert.deepEqual(r, { ...DEF, type: 'bar', inlineKinds: ['baseMap'], text: { ...DEF.text, title: 'Sources' } })
            assert.notEqual(r.inlineKinds, p.inlineKinds)
            assert.deepEqual(p, p0)
            assert.notEqual(run().inlineKinds, run().inlineKinds, '各次結果不共用預設陣列')
        })
        checkTexts((text) => run({ text }).text, DEF.text, Object.keys(DEF.text))
        it('無效者之警告指出鍵名與可用之值', function() {
            checkWarns(() => run({ debug: true, showMs: 0, height: 1, maxWidth: 0, maxHeight: 0, textColor: 5 }), {
                showMs: 'a number greater than 0 and at most 2147483647',
                height: 'a number greater than or equal to 16',
                maxWidth: 'a number greater than 0',
                maxHeight: 'a number greater than 0',
                textColor: 'a non-empty string',
            }) //J-ms、J-size、J-text
        })
    })

    describe('AC2 panelZoom 之各色', function() {
        let run = (p) => computePanelZoom({ panelZoom: p })
        checkTexts(run, DEF_ZOOM, Object.keys(DEF_ZOOM).filter((k) => /Color/.test(k)))
        it('未給、非物件者用預設; 其餘鍵照舊', function() {
            for (let v of [undefined, null, 1, 'x', []]) assert.deepEqual(run(v), DEF_ZOOM, String(v))
            assert.deepEqual(run({ show: false, position: 'topright', iconColor: null, other: 1 }), { ...DEF_ZOOM, show: false, position: 'topright', other: 1 }) //J-text
        })
    })

    describe('AC3 來源清單', function() {

        it('AC3a 依底圖、疊加層(上層者在前)、地形、使用端來源之先後列出; 隱藏者與無標示者不列, 縮放範圍外者照列', function() {
            let map = createSourceMap()
            let bms = [
                raster('b1', 'B1'),
                raster('b2', 'B2', { visible: false }),
                raster('o1', 'O1', { colorShade: '', attributionInline: true }), //指定直接列出者不依種類
                raster('o2', '<a href="https://o2">O2</a>', { colorShade: '', attributionCollapsible: false }), //不可收合者一律直接列出
                raster('o3', undefined, { colorShade: '' }),
                raster('o4', 'O4', { colorShade: '' }),
            ]
            applyBaseMaps(map, bms)
            map.addSource('terrain-src', { attribution: 'T' })
            map.setTerrain({ source: 'terrain-src' })
            map.addSource('mine', { attribution: 'M' })
            map.addLayer({ id: 'mine-1', type: 'line', source: 'mine', minzoom: 20 }) //目前層級下不繪製
            map.addLayer({ id: 'bg', type: 'background' }) //無來源
            map.addSource('idle', { attribution: 'X' }) //沒有圖層
            assert.deepEqual(listAttributionItems(map, bms, ['baseMap', 'terrain']).items, [
                { kind: 'baseMap', name: 'b1', htmls: ['B1'], inline: true, collapsible: true },
                { kind: 'overlay', name: 'o4', htmls: ['O4'], inline: false, collapsible: true },
                { kind: 'overlay', name: 'o2', htmls: ['<a href="https://o2">O2</a>'], inline: true, collapsible: false },
                { kind: 'overlay', name: 'o1', htmls: ['O1'], inline: true, collapsible: true },
                { kind: 'terrain', name: '', htmls: ['T'], inline: true, collapsible: true },
                { kind: 'other', name: '', htmls: ['M'], inline: false, collapsible: true },
            ]) //J-list、J-kinds、J-inl、J-keep

            //顯隱改變後隨之改變; 地形停用後不列
            map.setLayoutProperty(map.layers[0].id, 'visibility', 'none')
            map.setTerrain(null)
            assert.deepEqual(listAttributionItems(map, bms, []).items.map((v) => v.htmls[0]), ['O4', '<a href="https://o2">O2</a>', 'O1', 'M']) //J-list
        })

        it('AC3b vector 與樣式檔沿用來源自帶者(取得前不列); 同一底圖有多個來源者併為一筆, 重複者只列一次', function() {
            let map = createSourceMap()
            let v = { name: 'v', type: 'vector', url: 'https://v/tj.json', layer: 'x', colorShade: '', visible: true }
            let s = { name: 's', type: 'style', url: 'https://s/style.json', colorShade: 'light', visible: true, attribution: '不適用' }
            applyBaseMaps(map, [v])
            assert.deepEqual(listAttributionItems(map, [v, s], []).items, [], '前提: TileJSON 取得之前無標示')
            Object.values(map.sources)[0].attribution = 'TJ'
            //樣式檔之各來源: id 為底圖之鍵加來源名
            let key = 'style_https___s_style_json___light_'
            for (let [k, a] of [['p', 'S1'], ['q', 'S2'], ['r-x', 'S1']]) {
                map.addSource(`basemap-src-${key}-${k}`, { attribution: a })
                map.addLayer({ id: `basemap-layer-${key}-${k}`, type: 'fill', source: `basemap-src-${key}-${k}` })
            }
            assert.deepEqual(listAttributionItems(map, [v, s], ['overlay']).items, [
                { kind: 'baseMap', name: 's', htmls: ['S1', 'S2'], inline: false, collapsible: true },
                { kind: 'overlay', name: 'v', htmls: ['TJ'], inline: true, collapsible: true },
            ]) //J-list
            //明給標示者以設定值為準
            assert.deepEqual(listAttributionItems(map, [{ ...v, attribution: 'V' }], []).items[0].htmls, ['V']) //J-list
        })

        it('AC3c 已不在清單之底圖不冠底圖名稱; 陰影來源屬地形, 名稱相近之使用端來源不屬; 標示相同之使用端來源只列一次', function() {
            let map = createSourceMap()
            let add = (id, attribution) => {
                map.addSource(id, { attribution })
                map.addLayer({ id: `l-${id}`, type: 'line', source: id })
            }
            add('terrain-hillshade-src', 'H')
            add('terrain-mine', 'M')
            add('m2', 'M')
            add('m3', 'M3')
            add('basemap-src-gone', 'G')
            add('my-basemap-src-x', '')
            map.addSource('dem', { attribution: 'D' }) //使用端自行啟用之地形
            map.setTerrain({ source: 'dem' })
            assert.deepEqual(listAttributionItems(map, [], []).items.map((v) => [v.kind, v.name, v.htmls]), [
                ['terrain', '', ['H', 'D']],
                ['other', '', ['G']],
                ['other', '', ['M3']],
                ['other', '', ['M']],
            ]) //J-list
        })

        it('AC3d 沒有任何圖層: 清單為空', function() {
            assert.deepEqual(listAttributionItems(createSourceMap(), [], []), { items: [], logos: [] }) //J-list
        })

        it('AC3e 底圖條目三鍵之逐值: attributionInline 只認布林, attributionCollapsible 只認 false', function() {
            let read = (ext, kinds) => {
                let map = createSourceMap()
                let bms = [raster('o', 'O', { colorShade: '', ...ext })]
                applyBaseMaps(map, bms)
                let { inline, collapsible } = listAttributionItems(map, bms, kinds).items[0]
                return [inline, collapsible]
            }
            for (let v of [undefined, null, 1, 0, 'false', '', {}, []]) {
                assert.deepEqual([read({ attributionInline: v }, []), read({ attributionInline: v }, ['overlay'])], [[false, true], [true, true]], String(v)) //J-inl
                assert.deepEqual(read({ attributionCollapsible: v }, []), [false, true], String(v)) //J-keep
            }
            assert.deepEqual([read({ attributionInline: true }, []), read({ attributionInline: false }, ['overlay'])], [[true, true], [false, true]]) //J-inl
            assert.deepEqual([read({ attributionCollapsible: true }, []), read({ attributionCollapsible: false, attributionInline: false }, [])], [[false, true], [true, false]]) //J-keep
            for (let v of [undefined, null, 5]) {
                let map = createSourceMap()
                let bms = [raster('o', 'O', { name: v })]
                applyBaseMaps(map, bms)
                assert.equal(listAttributionItems(map, bms, []).items[0].name, '')
            }
        })
    })

    describe('AC4 標誌', function() {
        let logo = { src: 'data:x', width: 65, height: '20', href: 'https://a.example/x', title: 'A' }
        let want = { src: 'data:x', width: 65, height: 20, href: 'https://a.example/x', title: 'A' }
        let read = (logos, ext) => {
            let map = createSourceMap()
            let bms = logos.map((v, i) => raster(`o${i}`, undefined, { colorShade: '', logo: v, ...ext }))
            applyBaseMaps(map, bms)
            return listAttributionItems(map, bms, []).logos
        }
        it('AC4a 只列顯示中者, 無來源標示者亦列; 同一圖檔只列一次, 上層者在前', function() {
            assert.deepEqual(read([logo, { ...logo, src: 'data:y' }, { ...logo, title: '後者不取' }]), [{ ...want, title: '後者不取' }, { ...want, src: 'data:y' }]) //J-logo
            assert.deepEqual(read([logo], { visible: false }), []) //J-logo
        })
        it('AC4b 各鍵: src、width、height 無效者整個不列; href、title 無效者視為未給; 讀取拋錯同', function() {
            for (let v of [undefined, null, 5, 'data:x', [logo], {}]) assert.deepEqual(read([v]), [], String(v)) //J-logo
            for (let v of [undefined, null, 5, {}, '', '  ']) assert.deepEqual(read([{ ...logo, src: v }]), [], String(v)) //J-logo
            for (let k of ['width', 'height']) {
                for (let v of [undefined, null, 'x', {}, true, 0, -1, NaN, Infinity]) assert.deepEqual(read([{ ...logo, [k]: v }]), [], `${k}=${String(v)}`) //J-logo
                assert.deepEqual(read([{ ...logo, [k]: '7.5' }]), [{ ...want, [k]: 7.5 }])
            }
            for (let v of [undefined, null, 5, {}, '', '/x', 'javascript:alert(1)', 'mailto:a@a.example']) assert.deepEqual(read([{ ...logo, href: v }]), [{ ...want, href: '' }], String(v)) //J-logo
            assert.deepEqual(read([{ ...logo, href: '//a.example/x' }]), [want]) //J-logo
            for (let v of [undefined, null, 5, {}]) assert.deepEqual(read([{ ...logo, title: v }]), [{ ...want, title: '' }], String(v))
            //底圖條目於設定處理時已複製, 其存取器不會到達此處; 直接以清單呼叫
            let map = createSourceMap()
            let bms = [raster('o', undefined)]
            applyBaseMaps(map, bms)
            let call = (k) => listAttributionItems(map, [{ ...bms[0], logo: merge(logo, throwing(k)) }], []).logos
            assert.deepEqual(['src', 'width', 'height'].map(call), [[], [], []])
            assert.deepEqual([call('href'), call('title')], [[{ ...want, href: '' }], [{ ...want, title: '' }]])
        })
        it('AC4c 尺寸無效者之警告指出鍵名與可用之值', function() {
            checkWarns(() => read([{ ...logo, debug: true, width: 'x', height: 0 }]), { width: 'a number greater than 0', height: 'a number greater than 0' }) //J-logo
        })
    })

    describe('AC5 來源標示文字之清除', function() {
        for (let [name, html, want] of CLEAN_CASES) {
            it(`AC5 ${name}`, function() {
                assert.equal(cleanAttribution(html), want)
            })
        }
        it('AC5b getSafeHref: 只收指定協定之絕對網址', function() {
            assert.deepEqual(['https://a.example', ' //a.example/x', 'http://a.example/', 'mailto:a@a.example', 'javascript:alert(1)', '/x', '', null, 5].map((v) => getSafeHref(v)), ['https://a.example/', 'https://a.example/x', 'http://a.example/', '', '', '', '', '', ''])
            assert.equal(getSafeHref('mailto:a@a.example', ['mailto:']), 'mailto:a@a.example')
            for (let v of [undefined, null, 5, {}]) assert.equal(cleanAttribution(v), '', String(v))
        })
    })

    describe('AC6 底圖條目之查找與差異判定', function() {
        it('AC6a createBaseMapFinder: 由來源 id 得原條目, 樣式檔之各來源亦然; 非底圖與已不在清單者為 null', function() {
            let bms = [raster('a', 'A'), { name: 's', type: 'style', url: 'https://s/style.json', colorShade: 'light', visible: true }, raster('a', 'A2')] //首尾兩筆同網址
            let map = createSourceMap()
            applyBaseMaps(map, bms)
            let find = createBaseMapFinder(bms)
            assert.deepEqual(Object.keys(map.sources).map((id) => bms.indexOf(find(id))), [0, 2])
            let key = 'style_https___s_style_json___light_'
            assert.equal(find(`basemap-src-${key}-a-b`), bms[1])
            for (let id of [`x-basemap-src-${key}`, 'terrain-src', 'basemap-src-x', '']) assert.equal(find(id), null, id)
        })
        it('AC6b 只改標誌與列法之三鍵者不屬結構變更(不重建來源), 改標示文字者仍屬', function() {
            let a = [raster('a', 'A'), raster('b', 'B')]
            for (let ext of [{ logo: { src: 'data:x' } }, { attributionInline: true }, { attributionCollapsible: false }]) {
                assert.equal(isBaseMapsStructuralDiff(a, [{ ...a[0], ...ext }, a[1]]), false, JSON.stringify(ext)) //J-paint
                assert.equal(isBaseMapsStructuralDiff([{ ...a[0], ...ext }, a[1]], a), false, JSON.stringify(ext)) //J-paint
                assert.equal(isBaseMapsPaintOnlyDiff(a, [{ ...a[0], ...ext }, a[1]]), false, '須經增量套用')
            }
            assert.equal(isBaseMapsStructuralDiff(a, [{ ...a[0], attribution: 'A2' }, a[1]]), true)
        })
        it('AC6d 增量套用: 疊加層之次序已相符者不搬移, 使用端加於其上之圖層維持在上; 次序改變者才搬移', function() {
            let a = [raster('a', 'A'), raster('o1', 'O1', { colorShade: '' }), raster('o2', 'O2', { colorShade: '' })]
            let map = createSourceMap()
            let moves = 0
            map.setPaintProperty = () => {}
            map.moveLayer = (id, before) => {
                moves += 1
                let [l] = map.layers.splice(map.layers.findIndex((v) => v.id === id), 1)
                map.layers.splice(before === undefined ? map.layers.length : map.layers.findIndex((v) => v.id === before), 0, l)
            }
            applyBaseMaps(map, a)
            let [ia, i1, i2] = map.getLayersOrder()
            map.addLayer({ id: 'app-labels', type: 'symbol', source: 's' })
            for (let ext of [{ logo: { src: 'data:x' } }, { attributionInline: true }, { name: '新名' }, { visible: false }]) {
                updateBaseMapsIncremental(map, [a[0], { ...a[1], ...ext }, a[2]])
                assert.deepEqual([moves, map.getLayersOrder()], [0, [ia, i1, i2, 'app-labels']], JSON.stringify(ext)) //J-paint
            }
            updateBaseMapsIncremental(map, [a[0], a[2], a[1]])
            assert.deepEqual([moves, map.getLayersOrder()], [2, [ia, 'app-labels', i2, i1]])
            //疊加層位於資料圖層之上、底圖之下者亦搬移
            map.addLayer({ id: 'polygon-1', type: 'fill', source: 's' })
            updateBaseMapsIncremental(map, [a[0], a[2], a[1]])
            assert.equal(moves, 2, '資料圖層已在最上')
            map.moveLayer(i1)
            moves = 0
            updateBaseMapsIncremental(map, [a[0], a[2], a[1]])
            assert.deepEqual([moves, map.getLayersOrder()], [2, [ia, 'app-labels', i2, i1, 'polygon-1']])
            map.moveLayer(ia)
            moves = 0
            updateBaseMapsIncremental(map, [a[0], a[2], a[1]])
            assert.equal(moves, 2, '底圖不在最下')
        })
        it('AC6c 內建清單: OpenStreetMap 與 OpenTopoMap 不可收合, 其餘不帶此鍵', function() {
            assert.deepEqual(defBaseMaps.filter((v) => 'attributionCollapsible' in v).map((v) => [v.name, v.attributionCollapsible]), [['OpenStreetMap', false], ['OpenTopoMap', false]]) //J-keep
        })
    })

    describe('AC7 版面計算', function() {
        it('AC7a calcTextRoom: 扣除內距、比例尺、標誌、圖資來源鈕與各項間距', function() {
            //圖台 360: 左右內距 20、鈕 16、文字與鈕之間距 12
            assert.equal(calcTextRoom(360, false, []), 312) //J-room
            //比例尺 132 與其後之間距 12
            assert.equal(calcTextRoom(360, true, []), 168) //J-room
            //標誌: 首個無分隔線; 其後每個另有 間距 12、分隔線 1、間距 12
            assert.equal(calcTextRoom(360, false, [65]), 235) //J-room
            assert.equal(calcTextRoom(360, true, [65]), 78) //J-room
            assert.equal(calcTextRoom(360, false, [65, 30]), 180) //J-room
            assert.equal(calcTextRoom(100, true, []), -92)
        })

        let root = { width: 600, height: 400 }
        let p = (side, left, width, top, height, zoom = false) => ({ side, left, right: left + width, top, bottom: top + height, zoom })
        //資訊列高 28: 浮動框下緣在 362, 未給高度者上緣在 282
        let calc = (panels, ext) => calcFloatRange(root, panels, { barHeight: 28, width: 300, ...ext })
        it('AC7b calcFloatRange: 避開其高度範圍內之左右面板, 範圍外者不理會', function() {
            assert.deepEqual(calc([]), { left: 10, right: 10, width: 580 }) //J-float
            let zoom = p('left', 10, 30, 301, 61, true)
            let legend = p('right', 440, 150, 262, 100)
            assert.deepEqual(calc([zoom]), { left: 50, right: 10, width: 540 }) //J-float
            assert.deepEqual(calc([zoom, legend]), { left: 50, right: 170, width: 380 }) //J-float
            assert.deepEqual(calc([legend, p('right', 500, 90, 300, 20), zoom, p('left', 10, 20, 290, 5)]), { left: 50, right: 170, width: 380 }, '同側取伸出最多者') //J-float
            //上方之面板: 下緣碰到 282 者才避開; 給較大之高度則碰得到
            assert.deepEqual(calc([p('left', 10, 90, 182, 100)]), { left: 10, right: 10, width: 580 })
            assert.deepEqual(calc([p('left', 10, 90, 183, 100)]), { left: 110, right: 10, width: 480 })
            assert.deepEqual(calc([p('left', 10, 90, 100, 100)], { height: 240 }), { left: 110, right: 10, width: 480 })
            //下方: 上緣低於 362 者不理會
            assert.deepEqual(calc([p('left', 10, 90, 362, 10)]), { left: 10, right: 10, width: 580 })
            assert.deepEqual(calc([p('left', 10, 90, 361, 10)]), { left: 110, right: 10, width: 480 })
        })
        it('AC7c calcFloatRange: 避開後不足以閱讀(180 與所需寬之較小者)時, 只避開縮放按鈕', function() {
            let zoom = p('left', 10, 30, 301, 61, true)
            let wide = (w) => p('right', 590 - w, w, 262, 100)
            assert.deepEqual(calc([zoom, wide(350)]), { left: 50, right: 370, width: 180 }) //J-float
            assert.deepEqual(calc([zoom, wide(351)]), { left: 50, right: 10, width: 540 }) //J-float
            assert.deepEqual(calc([zoom, wide(351)], { width: 179 }), { left: 50, right: 371, width: 179 }, '文字較短者, 放得下即可') //J-float
            assert.deepEqual(calc([zoom, wide(352)], { width: 179 }), { left: 50, right: 10, width: 540 })
            //窄圖台、圖例寬 300、右下角之縮放按鈕
            let r = calcFloatRange({ width: 320, height: 400 }, [p('right', 10, 300, 200, 90), p('right', 280, 30, 301, 61, true)], { barHeight: 28, width: 500 })
            assert.deepEqual(r, { left: 10, right: 50, width: 260 }) //J-float
        })
        it('AC7d calcFloatRange: 圖台過窄者寬為 0, 不為負值', function() {
            assert.deepEqual(calcFloatRange({ width: 15, height: 400 }, [], { barHeight: 28, width: 300 }), { left: 10, right: 10, width: 0 })
        })
    })

})
