// e2e 之底圖與地形請求一律由本機替身供應, 不連外網(規則帳本 R22)
//
// 未自給 baseMaps、terrainMap 之範例頁(含首頁預設範例 size)會請求 src/js/defBaseMaps.mjs 與 src/js/defTerrainMap.mjs 之服務:
//   五份 style JSON、其來源之 TileJSON 與向量圖磚、OpenStreetMap 與 OpenTopoMap 圖磚、地形 DEM。
// 本輔助以 context.route 攔下全部請求: 本機(127.0.0.1)與 data:、blob: 放行, 上列服務以替身回應, 其餘外部請求一律中止並記下網址。
//   - style JSON 只含背景(各樣式之底色不同, 可由畫面分辨目前底圖)與一個用到 TileJSON 來源之圖層(來源標示須該來源有可見圖層才列出)
//   - TileJSON 之 attribution 與服務實際回傳者相同(三個連結); 向量圖磚為空圖磚; raster 圖磚為 1x1 純色 PNG; DEM 用 public/e2e-dem.png
//
// 用法: let bm = await routeBaseMapLocal(ctx) 須早於 routeCdnLocal(ctx)(後註冊者優先, 首頁之外部 script 仍由其副本供應)
//   回傳 { served: 各替身之回應次數, blocked: 被中止之外部網址 }, 供需要之測試核對
import assert from 'assert'
import fs from 'fs'
import { PNG } from 'pngjs'

//各 style 之背景色(取自各樣式之底色)
export const STYLE_BACKGROUND = {
    positron: [242, 243, 240],
    bright: [248, 244, 240],
    liberty: [246, 240, 232],
    fiord: [69, 81, 110],
    dark: [12, 12, 12],
}
//raster 圖磚之純色(1x1 PNG 之解碼值)
export const TILE_COLOR = {
    osm: [220, 40, 40],
    topo: [40, 70, 230],
}
//服務 TileJSON 之來源標示(OpenFreeMap、OpenMapTiles、OpenStreetMap 三個連結)
export const ATTRIBUTION_OPENFREEMAP = '<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> <a href="https://www.openmaptiles.org/" target="_blank">&copy; OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>'

const URL_PLANET = 'https://tiles.openfreemap.org/planet'
const PNG_OSM = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mO4o6HxHwAFPAIs0Zo91QAAAABJRU5ErkJggg==', 'base64')
const PNG_TOPO = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mPQcHv2HwAEQgJU1FeLxgAAAABJRU5ErkJggg==', 'base64')
const CORS = { 'access-control-allow-origin': '*' }

function genStyle(id) {
    return {
        version: 8,
        name: `e2e ${id}`,
        sources: { openmaptiles: { type: 'vector', url: URL_PLANET } },
        layers: [
            { 'id': 'background', 'type': 'background', 'paint': { 'background-color': `rgb(${STYLE_BACKGROUND[id].join(',')})` } },
            { 'id': 'water', 'type': 'fill', 'source': 'openmaptiles', 'source-layer': 'water', 'paint': { 'fill-color': 'rgb(200,200,200)' } },
        ],
    }
}

function genTileJson() {
    return {
        tilejson: '3.0.0',
        tiles: [`${URL_PLANET}/e2e/{z}/{x}/{y}.pbf`],
        minzoom: 0,
        maxzoom: 14,
        attribution: ATTRIBUTION_OPENFREEMAP,
        vector_layers: [{ id: 'water', fields: {} }, { id: 'building', fields: {} }],
    }
}

//各服務之替身: [鍵, 網址樣式, 回應]
function genRules() {
    let dem = fs.readFileSync('./public/e2e-dem.png')
    let json = (v) => ({ contentType: 'application/json', body: JSON.stringify(v) })
    let png = (body) => ({ contentType: 'image/png', body })
    return [
        ['style', /^https:\/\/tiles\.openfreemap\.org\/styles\/([a-z]+)$/, (m) => STYLE_BACKGROUND[m[1]] ? json(genStyle(m[1])) : null],
        ['tilejson', /^https:\/\/tiles\.openfreemap\.org\/planet$/, () => json(genTileJson())],
        ['pbf', /^https:\/\/tiles\.openfreemap\.org\/planet\/e2e\/\d+\/\d+\/\d+\.pbf$/, () => ({ contentType: 'application/x-protobuf', body: Buffer.alloc(0) })],
        ['osm', /^https:\/\/tile\.openstreetmap\.org\/\d+\/\d+\/\d+\.png$/, () => png(PNG_OSM)],
        ['topo', /^https:\/\/[abc]\.tile\.opentopomap\.org\/\d+\/\d+\/\d+\.png$/, () => png(PNG_TOPO)],
        ['dem', /^https:\/\/s3\.amazonaws\.com\/elevation-tiles-prod\/terrarium\/\d+\/\d+\/\d+\.png$/, () => png(dem)],
    ]
}

export async function routeBaseMapLocal(ctx) {
    let rules = genRules()
    let r = { served: {}, blocked: [] }
    for (let [key] of rules) r.served[key] = 0
    await ctx.route('**/*', (route) => {
        let u = route.request().url()
        if (/^(http|ws):\/\/127\.0\.0\.1[:/]/.test(u) || u.startsWith('data:') || u.startsWith('blob:')) return route.continue()
        for (let [key, re, reply] of rules) {
            let m = re.exec(u)
            let res = m ? reply(m) : null
            if (res) {
                r.served[key]++
                return route.fulfill({ status: 200, headers: CORS, ...res })
            }
        }
        r.blocked.push(u)
        return route.abort()
    })
    return r
}

//地圖上一點之顏色(各通道差 ≤ 6 視為相符)
export async function waitColor(page, rgb, label, { x = 450, y = 420 } = {}) {
    let got = null
    for (let i = 0; i < 40; i++) {
        let png = PNG.sync.read(await page.screenshot({ clip: { x, y, width: 1, height: 1 } }))
        got = [...png.data.slice(0, 3)]
        if (got.every((v, k) => Math.abs(v - rgb[k]) <= 6)) return
        await page.waitForTimeout(250)
    }
    assert.fail(`${label}: 底圖顏色應為 ${rgb}, 實際 ${got}`)
}

//等目前可見之底圖(或疊加層)之圖層已加入地圖且圖台靜止。預設底圖為 style 型, 其圖層待 style JSON 載入後才加入, 可能晚於首次 idle 與 loading 結束;
//截圖比對、點擊前須等本條件, 不可只等地圖畫布出現。sel 為受測圖台畫布之選擇器(同頁有多個圖台時指定)
export async function waitBaseMapReady(page, { timeout = 30000, sel = '.maplibregl-canvas' } = {}) {
    try {
        await page.waitForFunction((sel2) => {
            let el = document.querySelector(sel2)
            while (el && !(el.__vue__ && el.__vue__.getMapObject)) el = el.parentElement
            if (!el) return false
            let vm = el.__vue__
            let map = vm.getMapObject()
            if (!map || !vm.mapLoaded || vm.state !== 'idle') return false
            return map.getStyle().layers.some((l) => l.id.indexOf('basemap-layer-') === 0 && (l.layout || {}).visibility !== 'none')
        }, sel, { timeout })
    }
    catch (err) {
        throw new Error(`waitBaseMapReady 超過 ${timeout}ms 底圖圖層仍未加入或圖台未靜止`)
    }
}
