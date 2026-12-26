/**
 * attributionItems.mjs
 * 目前顯示中各圖層之來源標示與標誌清單, 供底部資訊列(opt.panelAttribution.type 為 'bar')逐層列出(規則帳本 R24)
 */
import each from 'lodash-es/each.js'
import isestr from 'wsemi/src/isestr.mjs'
import isobj from 'wsemi/src/isobj.mjs'
import isbol from 'wsemi/src/isbol.mjs'
import { createBaseMapFinder } from './basemapManager.mjs'
import { getSafeHref } from './cleanAttribution.mjs'
import { optReader, SPEC_POSITIVE } from './numOpts.mjs'


//清單之先後: 底圖、疊加層(上層者在前)、地形、使用端自行加入之來源
export const ATTRIBUTION_KINDS = ['baseMap', 'overlay', 'terrain', 'other']


//底圖條目之標誌; 無圖檔或尺寸無效者為 null
function getLogo(bm) {
    let rd = optReader(bm.logo)
    let src = rd.read('src')
    let width = rd.num('width', null, SPEC_POSITIVE, 'a number greater than 0')
    let height = rd.num('height', null, SPEC_POSITIVE, 'a number greater than 0')
    let title = rd.read('title')
    if (!isestr(src) || src.trim() === '' || width === null || height === null) return null
    return { src, width, height, href: getSafeHref(rd.read('href')), title: isestr(title) ? title : '' }
}


//顯示中各圖層之來源 id, 由上層而下層。只看圖層是否隱藏(與底圖面板之勾選一致), 故目前縮放層級下不繪製者仍在內
function listShownSources(map) {
    let ids = new Set()
    each([...map.getLayersOrder()].reverse(), (id) => {
        let source = (map.getLayer(id) || {}).source
        if (isestr(source) && map.getLayoutProperty(id, 'visibility') !== 'none') ids.add(source)
    })
    return ids
}


/**
 * 取得顯示中各來源之標示與底圖服務之標誌。以地圖現有之圖層為準(只用 maplibre 之公開方法), 故服務自帶之標示(TileJSON)、樣式檔內之來源、使用端自行加入之來源皆在內,
 * 已換掉之底圖與樣式檔尚未載入者則不在內; 圖層隱藏者不列, 沒有標示者不列, 同一底圖條目有多個來源者併為一筆
 * @param {Object} map - MapLibre 地圖實例
 * @param {Array} baseMaps - 底圖配置陣列
 * @param {Array} inlineKinds - 直接列於資訊列之種類; 底圖條目另給 attributionInline 者以其為準, 不可收合者一律直接列
 * @returns {{ items: Array, logos: Array }} items 各筆為 { kind, name, htmls, inline, collapsible }, htmls 為未清除之標示文字(相同者只列一次); logos 各筆為 { src, width, height, href, title }, 同一圖檔只列一次
 */
export function listAttributionItems(map, baseMaps, inlineKinds) {
    let find = createBaseMapFinder(baseMaps)
    let srcTerrain = (map.getTerrain() || {}).source
    let srcIds = listShownSources(map)
    if (isestr(srcTerrain)) srcIds.add(srcTerrain)

    let items = []
    let logos = []
    each([...srcIds], (srcId) => {
        let bm = find(srcId)
        let kind = 'other'
        if (bm) kind = isestr(bm.colorShade) ? 'baseMap' : 'overlay'
        else if ([srcTerrain, 'terrain-src', 'terrain-hillshade-src'].includes(srcId)) kind = 'terrain' //後二者為本套件之地形與陰影(basemapManager.mjs 之 applyTerrain)

        let logo = bm && isobj(bm.logo) ? getLogo(bm) : null
        if (logo && !logos.some((v) => v.src === logo.src)) logos.push(logo)

        //底圖明給標示者取設定值: 來源重建後, 地圖須待下一次重繪才有其標示, 期間清單不得缺該筆
        let html = bm && bm.type !== 'style' && isestr(bm.attribution) ? bm.attribution : (map.getSource(srcId) || {}).attribution
        if (!isestr(html)) return
        //同一底圖條目、地形者各併為一筆; 使用端自行加入之來源無名稱可分辨, 標示相同者併為一筆
        let item = items.find((v) => bm ? v.bm === bm : (v.kind === kind && (kind === 'terrain' || v.htmls.includes(html))))
        if (!item) {
            item = { bm: bm || {}, kind, htmls: [] }
            items.push(item)
        }
        if (!item.htmls.includes(html)) item.htmls.push(html)
    })

    return {
        items: ATTRIBUTION_KINDS.flatMap((kind) => items.filter((v) => v.kind === kind)).map(({ bm, kind, htmls }) => {
            let collapsible = bm.attributionCollapsible !== false
            return {
                kind,
                name: isestr(bm.name) ? bm.name : '',
                htmls,
                inline: !collapsible || (isbol(bm.attributionInline) ? bm.attributionInline : inlineKinds.includes(kind)),
                collapsible,
            }
        }),
        logos,
    }
}
