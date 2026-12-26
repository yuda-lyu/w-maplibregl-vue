// unit: 預設底圖清單之規則與權杖守門(src/js/defBaseMaps.mjs、src/AppPBMBaseMaps.vue、全部原始碼與文件; 規則帳本 R9、R22)
//
// 緣起: 預設底圖曾用需存取權杖之服務, 權杖失效後使用端之圖台只剩底色而無任何提示。
// 規格句:
//   B1 預設顯示 OpenFreeMap(淺灰)(type 為 style), 清單內恰一筆底圖 visible 為 true
//   B2 清單不得有需金鑰、權杖或條款不允許之服務
//   B3 底圖之名稱、順序與網址固定(與同類套件一致); 疊加層(colorShade 為空字串)排在底圖之後
//   B4 網址一律以 https:// 開頭(協定相對之 // 於 file:// 頁面無法載入), 內建地形亦同; OpenStreetMap 只用官方網址, 不用子網域
//   B5 服務層級有上限之 raster 帶 maxzoom: OpenStreetMap 19、OpenTopoMap 17; raster 皆帶 attribution
//      (本檔之斷言不比對網址之查詢字串內容, 免失敗訊息印出權杖)
//   B6 src、test、sgud、README.md 與編輯器產生之 debug.log 不得有存取權杖(兩種樣式: 兩段式權杖字串、網址參數帶非佔位之值);
//      除已知二進位副檔名外全部掃描; 命中只印檔名與行號, 不印內容
//   B7 範例頁(src/App*.vue)自給之 OpenStreetMap、OpenTopoMap 底圖, 其網址、maxzoom 與來源標示皆與預設清單同名者相同;
//      自給之內建服務網址以 https:// 開頭; 頁內任何字串(不論是否寫在底圖物件內: 變數、函數引數、模板字串)含內建服務之主機名者, 不得以 // 或 http:// 開頭
import assert from 'assert'
import fs from 'fs'
import path from 'path'
import defBaseMaps from '../src/js/defBaseMaps.mjs'
import defTerrainMap from '../src/js/defTerrainMap.mjs'
import { loadWithStubs, removeTmp } from './tools/loadWithStubs.mjs'
import { walkAst } from './tools/astWalk.mjs'

const FD_TMP = path.resolve('./test/_tmp/unit-defBaseMaps')

//B3: 名稱、順序、網址
const LIST = [
    ['OpenFreeMap(淺灰)', 'https://tiles.openfreemap.org/styles/positron'],
    ['OpenFreeMap(明亮)', 'https://tiles.openfreemap.org/styles/bright'],
    ['OpenFreeMap(自由)', 'https://tiles.openfreemap.org/styles/liberty'],
    ['OpenFreeMap(峽灣)', 'https://tiles.openfreemap.org/styles/fiord'],
    ['OpenFreeMap(深色)', 'https://tiles.openfreemap.org/styles/dark'],
    ['OpenStreetMap', 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
    ['OpenTopoMap', 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png'],
    ['OpenFreeMap Buildings', 'https://tiles.openfreemap.org/planet'],
]

//權杖樣式(B6), 以字串拼接, 使本檔不自我命中
const RE_TOKEN = new RegExp('(?:^|[^\\w.])(?:p|s)' + 'k\\.[\\w-]{20,}\\.[\\w-]{10,}')
//參數名以 token 或 key 結尾(含 access_token、accessToken、api-key、subscription-key 等)或為 ak、tk; 不分大小寫
const RE_PARAM = new RegExp('[?&](?:[\\w-]*(?:' + 'token|key)|ak|tk)' + '=([^\\s&\'"`<>()]+)', 'gi')
const RE_PLACEHOLDER = /^(?:YOUR|\{|\$\{|\[|\*|x+$|\.\.\.)/i //佔位: YOUR_TOKEN、{token}、${token}、[token]、***、xxx、...
//不掃描之二進位副檔名; 其餘(含點開頭與無副檔名者)一律掃描
const RE_BINARY = /\.(?:png|jpe?g|gif|webp|avif|ico|bmp|tiff?|pdf|zip|gz|tgz|7z|rar|woff2?|ttf|otf|eot|mp[34]|webm|ogg|wav|wasm|pbf|mvt|docx|xlsx|pptx|sqlite|db)$/i

//還原網址於 HTML 與百分號編碼內之寫法
let decode = (line) => line.replace(/&amp;/gi, '&').replace(/%3F/gi, '?').replace(/%26/g, '&').replace(/%3D/gi, '=').replace(/%7B/gi, '{')

//一列文字是否含權杖
function hasToken(line) {
    let s = decode(line)
    if (RE_TOKEN.test(s)) return true
    return [...s.matchAll(RE_PARAM)].some((m) => !RE_PLACEHOLDER.test(m[1]))
}

//掃描檔案或資料夾內之檔, 回傳掃描檔數與命中處(只有檔名與行號)
function scan(targets) {
    let r = { n: 0, hits: [] }
    let one = (fp) => {
        if (RE_BINARY.test(fp)) return
        r.n++
        fs.readFileSync(fp, 'utf8').split(/\r?\n/).forEach((line, i) => {
            if (hasToken(line)) r.hits.push(`${path.relative('.', fp).split(path.sep).join('/')}:${i + 1}`)
        })
    }
    let walk = (fp) => {
        if (!fs.statSync(fp).isDirectory()) return one(fp)
        for (let e of fs.readdirSync(fp)) {
            if (e === '_tmp') continue
            walk(path.join(fp, e))
        }
    }
    targets.forEach(walk)
    return r
}

//範例頁之 <script> 內全部字串字面值, 與「帶 url 欄位之物件字面值」之各欄位字面值
function readPage(file) {
    let code = /<script>([\s\S]*?)<\/script>/.exec(fs.readFileSync(`src/${file}`, 'utf8'))
    let r = { strs: [], objs: [] }
    if (!code) return r
    let val = (node) => node.type === 'TemplateLiteral' ? node.quasis.map((q) => q.value.cooked).join('') : node.value
    walkAst(code[1], (node) => {
        if (node.type === 'Literal' && typeof node.value === 'string') r.strs.push(node.value)
        if (node.type === 'TemplateLiteral') r.strs.push(val(node))
        if (node.type !== 'ObjectExpression') return
        let o = Object.fromEntries(node.properties.filter((p) => p.type === 'Property').map((p) => [p.key.name || p.key.value, val(p.value)]))
        if (typeof o.url === 'string') r.objs.push(o)
    })
    return r
}

//B7: 含內建服務之主機名而以協定相對或 http 開頭之字串
const RE_SERVICE = /openstreetmap|opentopomap|openfreemap|elevation-tiles-prod/i
let isBadServiceUrl = (s) => /^(?:http:)?\/\//i.test(s) && RE_SERVICE.test(s)

describe('unit-defBaseMaps', function() {

    after(function() {
        removeTmp('unit-defBaseMaps')
    })

    it('DB1 B1 預設顯示 OpenFreeMap(淺灰), 恰一筆可見', function() {
        let vs = defBaseMaps.filter((bm) => bm.visible === true)
        assert.deepStrictEqual(vs.map((bm) => [bm.name, bm.type]), [['OpenFreeMap(淺灰)', 'style']])
        assert.ok(vs[0].colorShade !== '', '預設可見者須為底圖(colorShade 非空), 不得為疊加層')
        assert.deepStrictEqual(defBaseMaps.filter((bm) => typeof bm.visible !== 'boolean').map((bm) => bm.name), [], '每筆皆明給 visible')
    })

    it('DB2 B2/B3/B4 清單之名稱、順序與網址固定, 皆為免權杖之 https 網址; 疊加層排在底圖之後', function() {
        assert.deepStrictEqual(defBaseMaps.map((bm) => [bm.name, bm.url.split('?')[0]]), LIST)
        assert.deepStrictEqual(defBaseMaps.filter((bm) => bm.url.includes('?')).map((bm) => bm.name), [], '網址不得帶查詢參數(權杖、金鑰)')
        assert.deepStrictEqual(defBaseMaps.filter((bm) => !bm.url.startsWith('https://')).map((bm) => bm.name), [])
        let firstOverlay = defBaseMaps.findIndex((bm) => bm.colorShade === '')
        assert.deepStrictEqual(defBaseMaps.slice(firstOverlay).map((bm) => bm.name), ['OpenFreeMap Buildings'])
    })

    it('DB3 B5 raster 皆帶 maxzoom 與 attribution(含服務要求之文字與連結)', function() {
        let raster = defBaseMaps.filter((bm) => bm.type === undefined)
        assert.deepStrictEqual(raster.map((bm) => [bm.name, bm.maxzoom]), [['OpenStreetMap', 19], ['OpenTopoMap', 17]])
        assert.deepStrictEqual(raster.filter((bm) => typeof bm.attribution !== 'string' || bm.attribution === '').map((bm) => bm.name), [], 'raster 皆須有來源標示')
        let text = (bm) => bm.attribution.replace(/<[^>]*>/g, '').replaceAll('&copy;', '©')
        assert.strictEqual(text(raster[0]), '© OpenStreetMap contributors')
        assert.strictEqual(text(raster[1]), 'Kartendaten: © OpenStreetMap-Mitwirkende, SRTM | Kartendarstellung: © OpenTopoMap (CC-BY-SA)')
        for (let bm of raster) assert.ok(bm.attribution.includes('href="https://www.openstreetmap.org/copyright"'), `${bm.name} 須連至 OpenStreetMap 之版權頁`)
        assert.ok(raster[1].attribution.includes('href="https://opentopomap.org"'))
    })

    it('DB4 範例頁 AppPBMBaseMaps 之底圖: 以 OpenStreetMap 為可見, 各欄位與預設清單同名者相同', async function() {
        let C = (await loadWithStubs('src/AppPBMBaseMaps.vue', {
            './components/WMaplibreglVue.vue': 'export default {}',
            'w-jsonview-tree': 'export default function() {}',
        }, 'unit-defBaseMaps')).default
        let bms = C.data().opt.panelBaseMaps.baseMaps
        assert.deepStrictEqual(bms.map((bm) => [bm.name, bm.visible]), [['OpenStreetMap', true], ['OpenTopoMap', false]])
        for (let bm of bms) {
            let def = defBaseMaps.find((v) => v.name === bm.name)
            for (let k of ['url', 'colorShade', 'maxzoom', 'attribution']) assert.ok(bm[k] === def[k], `${bm.name}.${k} 與預設清單不同`)
        }
    })

    it('DB4b B7 全部範例頁自給之 OpenStreetMap、OpenTopoMap 底圖與預設清單同名者相同; 頁內任何字串之內建服務網址皆不以 // 或 http:// 開頭', function() {
        let files = fs.readdirSync('src').filter((f) => /^App.*\.vue$/.test(f))
        assert.ok(files.length > 100, `前提: 盤點到範例頁, 實際 ${files.length}`)
        let hosts = { 'tile.openstreetmap.org': 'OpenStreetMap', 'tile.opentopomap.org': 'OpenTopoMap' }
        let sites = []
        let bad = []
        for (let f of files) {
            let { strs, objs } = readPage(f)
            for (let [host, name] of Object.entries(hosts)) {
                let def = defBaseMaps.find((bm) => bm.name === name)
                let found = objs.filter((o) => o.url.includes(host))
                found.forEach((o) => {
                    sites.push(`${f}: ${name}`)
                    for (let k of ['url', 'maxzoom', 'attribution']) if (o[k] !== def[k]) bad.push(`${f}: ${name}.${k}`)
                })
                //網址寫在底圖物件以外(變數、拼接)者無從比對, 一律不收
                if (strs.filter((s) => s.includes(host)).length !== found.length) bad.push(`${f}: ${name} 之網址須直接寫在底圖物件之 url`)
            }
            for (let o of objs) if (RE_SERVICE.test(o.url) && !o.url.startsWith('https://')) bad.push(`${f}: ${o.name} 之網址須以 https:// 開頭`)
            if (strs.some(isBadServiceUrl)) bad.push(`${f}: 內建服務之網址不得以 // 或 http:// 開頭`)
        }
        assert.deepStrictEqual(bad, [])
        assert.deepStrictEqual(sites.sort(), ['AppPBMAttribution.vue: OpenStreetMap', 'AppPBMBaseMaps.vue: OpenStreetMap', 'AppPBMBaseMaps.vue: OpenTopoMap', 'AppPBMColorFillExtrusion.vue: OpenStreetMap'], '站點全集(新增範例頁者同步更新)')
    })

    it('DB4c B7 掃描本身有鑑別力: 變數、函數引數、模板字串內之協定相對與 http 網址皆命中; https、說明文字與他家服務不命中', function() {
        fs.mkdirSync(FD_TMP, { recursive: true })
        let check = (line) => {
            let fp = path.join(FD_TMP, 'App.vue')
            fs.writeFileSync(fp, `<template><div/></template>\n<script>\n${line}\nexport default {}\n</script>\n`)
            return readPage(path.relative('src', fp)).strs.filter(isBadServiceUrl).length
        }
        let bad = [
            `let u = '//tile.openstreetmap.org/{z}/{x}/{y}.png'`,
            `f('http://a.tile.opentopomap.org/{z}/{x}/{y}.png')`,
            'let u = `//tiles.openfreemap.org/styles/$' + '{name}`',
            `let o = { terrainSource: { tiles: ['HTTP://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'] } }`,
            `let o = { url: '//tiles.openfreemap.org/planet' }`,
        ]
        assert.deepStrictEqual(bad.map(check), bad.map(() => 1))
        let ok = [
            `let u = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'`,
            `let s = '資料來源 openstreetmap.org, 見 //'`,
            `let s = '<a href="http://www.openstreetmap.org/copyright">OpenStreetMap</a>'`,
            `let u = '//a.example/{z}/{x}/{y}.png'`,
            `//let u = '//tile.openstreetmap.org/{z}/{x}/{y}.png'`,
        ]
        assert.deepStrictEqual(ok.map(check), ok.map(() => 0))
    })

    it('DB7 B4 內建地形之網址以 https:// 開頭; 該檔(含註解內之陰影範例)無協定相對網址', function() {
        assert.strictEqual(defTerrainMap.terrainSource.url, 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png')
        let lines = fs.readFileSync('src/js/defTerrainMap.mjs', 'utf8').split(/\r?\n/)
        assert.deepStrictEqual(lines.filter((s) => /['"`]\/\//.test(s)), [])
    })

    it('DB5 B6 src、test、sgud、README.md、debug.log 無存取權杖', function() {
        let r = scan(['src', 'test', 'sgud', 'README.md', 'debug.log'].filter((f) => fs.existsSync(f)))
        assert.ok(r.n > 100, `前提: 確有掃描檔案, 實際 ${r.n}`)
        assert.deepStrictEqual(r.hits, [], '命中處(檔名:行號); 內容不印出')
    })

    it('DB6 B6 掃描本身有鑑別力: 執行期拼接之假權杖各式皆命中, 佔位值與一般程式不命中, 且結果不含權杖內容', function() {
        fs.mkdirSync(FD_TMP, { recursive: true })
        let seg = (n) => 'aZ09_-'.repeat(20).slice(0, n)
        let bad = {
            public: `let t = '${'p' + 'k.'}${seg(60)}.${seg(22)}'`,
            secret: `let t = '${'s' + 'k.'}${seg(60)}.${seg(22)}'`,
            urlToken: `url: 'https://a.example/{z}/{x}/{y}.png?access_${'token'}=${seg(12)}'`,
            urlKey: `url: 'https://a.example/{z}/{x}/{y}.png?a=1&${'key'}=${seg(12)}'`,
            urlBoth: `url: 'https://a.example/?${'api_key'}=YOUR_TOKEN&${'token'}=${seg(12)}'`,
            camel: `https://a.example/?${'accessToken'}=${seg(12)}`,
            upper: `https://a.example/?${'API-KEY'}=${seg(12)}`,
            hyphen: `https://a.example/?a=1&${'subscription-key'}=${seg(12)}`,
            short: `https://a.example/?${'ak'}=${seg(12)}`,
            html: `<img src="https://a.example/?a=1&amp;${'token'}=${seg(12)}">`,
            percent: `https://b.example/?u=https%3A%2F%2Fa.example%2F%3F${'token'}%3D${seg(12)}`,
            percent2: `https://b.example/?u=a%26${'key'}%3d${seg(12)}`,
        }
        let check = (name, line, label) => {
            let fp = path.join(FD_TMP, name)
            fs.writeFileSync(fp, `//first\n${line}\n`)
            assert.deepStrictEqual(scan([fp]), { n: 1, hits: [`test/_tmp/unit-defBaseMaps/${name}:2`] }, label)
        }
        for (let [k, line] of Object.entries(bad)) check(`${k}.mjs`, line, k)
        //除已知二進位副檔名外, 任何檔名皆掃描
        for (let name of ['a.log', 'a.ts', 'a.yml', 'a.svg', 'a.unknown', 'noext', '.env', '.npmrc']) check(name, bad.urlToken, name)
        for (let name of ['a.png', 'a.WOFF2', 'a.pbf']) {
            fs.writeFileSync(path.join(FD_TMP, name), bad.urlToken)
            assert.deepStrictEqual(scan([path.join(FD_TMP, name)]), { n: 0, hits: [] }, name)
        }
        let ok = [
            'url: https://a.example/{z}/{x}/{y}.png?access_token=YOUR_TOKEN',
            'url: https://a.example/?key={key}&token=' + '$' + '{token}',
            'https://a.example/?a=1&amp;accessToken={token}&api-key=YOUR_KEY&u=x%3Ftoken%3D%7Btoken%7D',
            'let key = a ? tokenOf(b) : c.key',
            'encoding: mapbox',
            'pk.prototype.toString.call(sk.a.b)',
        ]
        assert.deepStrictEqual(ok.filter(hasToken), [])
    })

})
