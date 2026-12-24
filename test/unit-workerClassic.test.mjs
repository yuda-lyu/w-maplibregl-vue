// unit: file:// 與不透明來源(sandbox iframe)以 classic 版 worker 載入之純邏輯(src/js/maplibreWorker.mjs、toolg/gDistRollupWorkerFuncs.mjs, 規則帳本 R17)
//
// 不需瀏覽器; 真瀏覽器於 file:// 與 sandbox iframe 載入 worker 之結果由 test/e2e-fileprotocol.test.mjs 驗證。
// 規格句(以下代稱 J-xxx):
//   J-split  classic 前段之切分規則只在 findClassicLength 一處: 前段(0..classicLength)為合法 classic 腳本(vm.Script 可解析), 其後只剩末尾 `export { X as default };`;
//            內嵌產製物(maplibreWorkerInline.mjs 之 classicLength)與該規則同步; 規則對不合法輸入(殘留 export/import/import.meta/頂層 await/語法錯誤)拋錯而中止產製
//   J-cond   needClassicWorker: protocol 為 'file:' 或 Blob URL 之來源為不透明('null': file://、sandbox iframe 之 srcdoc 與 src)才走 classic; http(s) 與其他來源維持 module Blob;
//            不以 location.origin 判斷(sandbox iframe 以 src 載入時 location.origin 仍為該 URL 之來源)
//   J-url    buildClassicWorkerUrl: Blob URL 結尾加 '#.cjs'(maplibre 以「整串 URL 以 '.cjs' 結尾」判為 classic); Blob 內容 = classic 前段(不含末尾 export),
//            含非 ASCII 與 URL/模板特殊字元之原始碼原樣保存
//   J-maplibre  依賴之 maplibre 內部判斷(整串或去掉 ?、# 後以 '.cjs' 結尾為 classic; 跨來源且 classic 時 fetch 後建 Blob; 跨來源以 URL 來源與 globalThis.origin || location.origin 比對;
//            6.17.0 起(#8912)不透明來源之 module worker 改 fetch 後以 data: URL 建, 該分支只限 module——本套件之 classic Blob URL 不經此分支)未變;
//            此為第三方實作細節, maplibre-gl 升版若改了, 本案即紅, 須重新評估 maplibreWorker.mjs 之 classic Blob URL 作法並跑 e2e-fileprotocol
//   J-ensure ensureWorkerUrl(規則帳本 R3): 設定 worker URL 之唯一處, 可重複呼叫, 每個頁面只建一個 Blob URL 並只設定一次; 供他套件單獨匯入, 故 maplibreWorker.mjs 只匯入 maplibre-gl 與內嵌原始碼
import assert from 'assert'
import { resolveObjectURL } from 'buffer'
import fs from 'fs'
import vm from 'vm'
import workerSource, { classicLength } from '../src/js/maplibreWorkerInline.mjs'
import { needClassicWorker, buildClassicWorkerUrl } from '../src/js/maplibreWorker.mjs'
import { findClassicLength } from '../toolg/gDistRollupWorkerFuncs.mjs'
import { importsOf } from './tools/astWalk.mjs'

//maplibre 判斷 classic 之規則(maplibre-gl 之 isClassicWorkerUrl 的複本, 由 U52 釘住其與 maplibre 同步)
//6.15.0 起(#8769)於「去掉 ?、# 後以 .cjs 結尾」之前加「整串 URL 以 .cjs 結尾」; 本套件之 Blob URL 結尾加 '#.cjs', 只靠整串比對成立
let isClassicWorkerUrl = (url) => url.endsWith('.cjs') || url.split(/[?#]/)[0].endsWith('.cjs')

//讀回 Blob URL 之內容(Node 之 resolveObjectURL; '#' 之後為片段, 不屬 Blob 之識別)
let readBlobUrl = async (url) => {
    let blob = resolveObjectURL(url.split('#')[0])
    assert.ok(blob, `須可解析之 Blob URL: ${url}`)
    assert.strictEqual(blob.type, 'text/javascript', 'Blob 型別')
    return await blob.text()
}

let EXPORT_TAIL = /^\n*export\s*\{\s*[\w$]+\s+as\s+default\s*\};?\s*$/

//檢查 maplibre-gl 主程式(production build, 識別字被壓縮故以 [\w$]+ 代之: 6.16.0 起壓縮器產生含 $ 之識別字如 $c, 純 \w 比對不到)內 worker 建立之判斷是否仍如 maplibreWorker.mjs 所依賴; 回傳未通過之檢查名稱
function checkMaplibreWorkerFactory(s) {
    let failed = []
    let checks = [
        // isClassicWorkerUrl(6.15.0 起): 整串 URL 以 .cjs 結尾, 或去掉 ? 與 # 之後以 .cjs 結尾
        ['isClassicWorkerUrl', /function [\w$]+\(([\w$])\)\{return \1\.endsWith\(`\.cjs`\)\|\|\1\.split\(\/\[\?#\]\/\)\[0\]\.endsWith\(`\.cjs`\)\}/],
        // isCrossOrigin(6.22.0 起): new URL(url, location.href).origin !== (globalThis.origin || location.origin)
        ['isCrossOrigin', /function [\w$]+\(([\w$])\)\{if\(!\1\)return!1;let ([\w$])=globalThis\.location;if\(!\2\)return!1;let ([\w$])=globalThis\.origin\|\|\2\.origin;try\{return new URL\(\1,\2\.href\)\.origin!==\3\}catch\{return!1\}\}/],
        // workerFactory: asModule = !isClassic(url); 6.17.0 起(#8912)不透明來源(globalThis.origin === 'null')且為 module → fetch 後以 data: URL 建(classic 不經此分支, 本套件之 #.cjs Blob URL 為 classic);
        //   跨來源則建包裝用之 Blob(module 包 import; classic fetch 後建 Blob)再由 createWorkerFromBlobUrl 建 worker, 同來源直接 createWorker(6.22.0 起之三元式)
        ['workerFactory', /async function [\w$]+\(\)\{let ([\w$])=[\w$.]+\.WORKER_URL\|\|[\w$]+\(\),([\w$])=!([\w$]+)\(\1\);return \2&&([\w$]+)\(\)\?([\w$]+)\(await ([\w$]+)\(\1\),\2\):([\w$]+)\(\1\)\?([\w$]+)\(\2\?([\w$]+)\(\1\):await ([\w$]+)\(\1\),\2\):\5\(\1,\2\)\}/],
        // 不透明來源之判斷與 data: URL 輔助(#8912)
        ['不透明來源判斷', /function [\w$]+\(\)\{return globalThis\.origin===`null`\}/],
        ['module 於不透明來源之 data: URL 輔助', /async function [\w$]+\(([\w$])\)\{return`data:text\/javascript;charset=utf-8,\$\{encodeURIComponent\(await [\w$]+\(\1\)\)\}`\}/],
        // fetch 輔助: fetch 後須檢查 response.ok 再建 Blob
        ['fetch 輔助', /async function [\w$]+\(([\w$])\)\{let ([\w$])=await fetch\(\1\);if\(!\2\.ok\)throw Error\(`Failed to fetch worker script/],
    ]
    for (let [name, re] of checks) {
        if (!re.test(s)) failed.push(name)
    }
    return failed
}

describe('unit-workerClassic', function() {

    // ---- J-split ----
    it('U47 內嵌產製物: classicLength 與切分規則同步, 前段為合法 classic 腳本且其後只剩末尾 export', function() {
        // J-split: 產製物之 classicLength = findClassicLength(內嵌原始碼)(重跑產製腳本後兩者一致)
        assert.strictEqual(findClassicLength(workerSource), classicLength)
        assert.ok(Number.isInteger(classicLength) && classicLength > 0 && classicLength < workerSource.length)

        // J-split: 前段可由 vm.Script 解析為 classic 腳本(只解析不執行)
        let front = workerSource.slice(0, classicLength)
        assert.doesNotThrow(() => new vm.Script(front), '前段須為合法 classic 腳本')

        // J-split: 其後只剩末尾 export { X as default };
        assert.ok(EXPORT_TAIL.test(workerSource.slice(classicLength)), `前段之後須只剩末尾 export, 實為[${JSON.stringify(workerSource.slice(classicLength))}]`)

        // J-split: 整份(含 export)不是合法 classic 腳本, 證明切分確有必要(前段與整份之差即在此)
        assert.throws(() => new vm.Script(workerSource), /export/)
    })

    it('U48 findClassicLength: 合法輸入回傳切點; 不合法輸入拋錯(中止產製)', function() {
        // J-split: 合法(含動態 import(), classic 腳本允許)→ 切點為 export 前
        let okCode = 'const a = 1;\nself.onmessage = () => { import("x") };'
        let withExport = okCode + '\n\nexport { a as default };\n'
        assert.strictEqual(findClassicLength(withExport), okCode.length)
        assert.strictEqual(findClassicLength(okCode + '\nexport { a as default }'), okCode.length) //無分號亦可
        assert.ok(EXPORT_TAIL.test(withExport.slice(findClassicLength(withExport))))

        // J-split: 不合法輸入一律拋錯
        let bads = [
            ['無末尾 export', 'const a = 1;', /末尾非 export/],
            ['空字串', '', /末尾非 export/],
            ['export 非 default 形式', 'const a = 1;\nexport { a };', /末尾非 export/],
            ['export 之後仍有程式碼', 'const a = 1;\nexport { a as default };\nconst b = 2;', /末尾非 export/],
            ['前段殘留另一個 export', 'export const x = 1;\nconst a = 1;\nexport { a as default };', /非合法 classic 腳本/],
            ['前段殘留靜態 import', 'import x from "y";\nconst a = x;\nexport { a as default };', /非合法 classic 腳本/],
            ['前段含 import.meta', 'const a = import.meta.url;\nexport { a as default };', /非合法 classic 腳本/],
            ['前段含頂層 await', 'const a = await 1;\nexport { a as default };', /非合法 classic 腳本/],
            ['前段語法錯誤', 'const = ;\nexport { a as default };', /非合法 classic 腳本/],
        ]
        for (let [name, code, re] of bads) {
            assert.throws(() => findClassicLength(code), re, name)
        }
    })

    // ---- J-cond ----
    it('U49 needClassicWorker: file:// 與 Blob 來源不透明者走 classic, 其餘環境維持 module Blob', function() {
        // J-cond: 判斷表(Blob URL 之來源 = 建立它之環境的安全來源; 不透明者為字串 'null')
        let table = [
            ['Chrome 之 file://(Blob 來源 null)', 'blob:null/6f1c1c9e-0000-4000-8000-000000000001', { protocol: 'file:', origin: 'file://' }, true],
            ['protocol 為 file: 即走 classic, 不論 Blob 來源如何表示(Firefox/Safari 未測, 取最保守之 classic; 以假想之可辨識來源單獨釘住此條款)', 'blob:http://127.0.0.1:8080/6f1c1c9e-0000-4000-8000-000000000001', { protocol: 'file:' }, true],
            ['sandbox iframe(srcdoc): location.origin 與 Blob 來源皆 null', 'blob:null/6f1c1c9e-0000-4000-8000-000000000001', { protocol: 'about:', origin: 'null' }, true],
            ['sandbox iframe(src 為 http 頁): location.origin 仍為該 URL 之來源, 僅 Blob 來源為 null', 'blob:null/6f1c1c9e-0000-4000-8000-000000000001', { protocol: 'http:', origin: 'http://127.0.0.1:8195' }, true],
            ['http', 'blob:http://127.0.0.1:8080/6f1c1c9e-0000-4000-8000-000000000001', { protocol: 'http:', origin: 'http://127.0.0.1:8080' }, false],
            ['https', 'blob:https://example.com/6f1c1c9e-0000-4000-8000-000000000001', { protocol: 'https:', origin: 'https://example.com' }, false],
            ['https(含埠)', 'blob:https://example.com:8443/6f1c1c9e-0000-4000-8000-000000000001', { protocol: 'https:', origin: 'https://example.com:8443' }, false],
        ]
        for (let [name, urlBlob, loc, expected] of table) {
            assert.strictEqual(needClassicWorker(urlBlob, loc), expected, name)
        }

        // J-cond: 無 location(Node、SSR)而 Blob 來源可辨者依 Blob 來源判斷; 省略 loc 取 globalThis.location(Node 下無)
        assert.strictEqual(needClassicWorker('blob:null/x', null), true)
        assert.strictEqual(needClassicWorker('blob:http://a.example/x', null), false)
        assert.strictEqual(needClassicWorker('blob:http://a.example/x'), false)

        // J-cond: Blob URL 不可解析(缺值、非 URL)不走 classic, 且不拋錯
        for (let bad of [undefined, null, '', 'not a url', 123]) {
            assert.strictEqual(needClassicWorker(bad, { protocol: 'http:' }), false, `不可解析之 Blob URL[${String(bad)}]`)
        }
    })

    // ---- J-url ----
    it('U50 buildClassicWorkerUrl: Blob URL 結尾加 #.cjs 判為 classic, 內容為 classic 前段, 特殊字元原樣保存', async function() {
        // J-url: 原始碼含非 ASCII、#、?、%、反引號、${}、換行、引號與末尾 export
        let front = 'var a = "中文 #hash ?q=1 %41 `tpl` ${x} \'s\' \\"d\\"";\nself.x = a;' //eslint-disable-line no-template-curly-in-string
        let src = front + '\n\nexport { a as default };\n'
        let len = findClassicLength(src)
        let url = buildClassicWorkerUrl(src, len)

        assert.ok(url.startsWith('blob:'), '須為 Blob URL(頁面 CSP 只需 worker-src blob:)')
        assert.ok(url.endsWith('#.cjs'), '須以 #.cjs 結尾')
        let body = await readBlobUrl(url)
        assert.strictEqual(body, front, 'Blob 內容 = classic 前段')
        assert.ok(!/export/.test(body), '不含末尾 export')
        assert.doesNotThrow(() => new vm.Script(body), '仍為合法 classic 腳本')

        // J-url: maplibre 以「整串 URL 以 .cjs 結尾」判為 classic; 去掉片段後之 Blob URL 為 module(對照)
        assert.ok(isClassicWorkerUrl(url), 'maplibre 之判斷須視為 classic')
        assert.ok(!isClassicWorkerUrl(url.split('#')[0]), '對照: 不加 #.cjs 結尾則為 module')
    })

    it('U51 內嵌 worker 之 classic Blob URL: 內容為 classic 前段, 由呼叫端給之 URL 介面建立', async function() {
        // J-url: 以現行內嵌原始碼建立
        let url = buildClassicWorkerUrl(workerSource, classicLength)
        assert.ok(isClassicWorkerUrl(url))
        assert.strictEqual(await readBlobUrl(url), workerSource.slice(0, classicLength))

        // J-url: 瀏覽器端以 window.URL || window.webkitURL 呼叫, 須用傳入之介面建立
        let got = []
        let createObjectURL = (blob) => {
            got.push(blob.size)
            return 'blob:fake/1'
        }
        let fake = { createObjectURL }
        assert.strictEqual(buildClassicWorkerUrl('var a=1;', 8, fake), 'blob:fake/1#.cjs')
        assert.deepStrictEqual(got, [8])
    })

    // ---- J-cond + J-url 接線 ----
    it('U73 createMap 於 file: 頁面: 交給 maplibre 之 worker URL 為 classic Blob URL, 內容為內嵌原始碼之 classic 前段', async function() {
        // J-cond + J-url: 以 maplibregl.getWorkerUrl() 觀察本套件交付之 URL(maplibreWorker.mjs 之 worker URL 每行程只設一次, 本案須為此行程首次呼叫 createMap 者)
        let { createMap } = await import('../src/js/mapCore.mjs')
        let maplibregl = await import('maplibre-gl')
        assert.strictEqual(maplibregl.getWorkerUrl(), '', '前置: 尚未設定 worker URL')
        let keep = { window: globalThis.window, location: globalThis.location }
        globalThis.window = { URL }
        globalThis.location = { protocol: 'file:' }
        try {
            //Node 無 DOM, 地圖建構必拋錯; worker URL 於建構之前已交給 maplibre
            assert.throws(() => createMap(null, {}))
        }
        finally {
            globalThis.window = keep.window
            globalThis.location = keep.location
        }
        let url = maplibregl.getWorkerUrl()
        assert.ok(url.startsWith('blob:') && url.endsWith('#.cjs'), `須為 classic Blob URL, 實際 ${url.slice(0, 40)}`)
        assert.strictEqual(await readBlobUrl(url), workerSource.slice(0, classicLength), 'Blob 內容 = 內嵌原始碼之 classic 前段')
    })

    // ---- J-ensure ----
    it('U74 ensureWorkerUrl 可重複呼叫: 只建一個 Blob URL、只設定一次, 可辨識來源之頁面為 module Blob 且不釋放', async function() {
        let maplibregl = await import('maplibre-gl')
        //以查詢字串取得未曾設定過之模組實例(該檔之 urlWorker 為模組層變數)
        let { ensureWorkerUrl } = await import('../src/js/maplibreWorker.mjs?u74')
        let url0 = maplibregl.getWorkerUrl()
        let blobs = []
        let revoked = []
        let keep = { window: globalThis.window, location: globalThis.location }
        globalThis.window = {
            URL: {
                createObjectURL: (blob) => `blob:http://a.example/${blobs.push(blob)}`,
                revokeObjectURL: (u) => revoked.push(u),
            },
        }
        globalThis.location = { protocol: 'http:' }
        try {
            for (let i = 0; i < 3; i++) {
                ensureWorkerUrl()
                assert.strictEqual(maplibregl.getWorkerUrl(), 'blob:http://a.example/1') // J-ensure: 多張地圖共用同一 URL
            }
        }
        finally {
            globalThis.window = keep.window
            globalThis.location = keep.location
            maplibregl.setWorkerUrl(url0)
        }
        assert.strictEqual(blobs.length, 1) // J-ensure: 只建一個
        assert.strictEqual(await blobs[0].text(), workerSource)
        assert.deepStrictEqual(revoked, [], '交給 maplibre 之 Blob URL 不得釋放')
    })

    it('U75 worker 供給只在 maplibreWorker.mjs 一處, 且該檔只匯入 maplibre-gl 與內嵌原始碼', function() {
        let fd = new URL('../src/', import.meta.url)
        let files = fs.readdirSync(fd, { recursive: true }).map((f) => f.replaceAll('\\', '/')).filter((f) => /\.(mjs|vue)$/.test(f) && f !== 'js/maplibreWorkerInline.mjs')
        assert.ok(files.length > 100, `前提: 盤點到 src 之檔案, 實際 ${files.length}`)
        let rd = (f) => fs.readFileSync(new URL(f, fd), 'utf8')
        let where = (re) => files.filter((f) => re.test(rd(f)))
        assert.deepStrictEqual(where(/setWorkerUrl\(/), ['js/maplibreWorker.mjs']) // J-ensure: 唯一設定處
        assert.deepStrictEqual(where(/function (?:ensureWorkerUrl|needClassicWorker|buildClassicWorkerUrl)\b/), ['js/maplibreWorker.mjs']) // J-ensure: 不留重複定義
        assert.deepStrictEqual(where(/maplibreWorkerInline\.mjs'/), ['js/maplibreWorker.mjs'])
        assert.deepStrictEqual(importsOf(rd('js/maplibreWorker.mjs')), ['maplibre-gl', './maplibreWorkerInline.mjs']) // J-ensure: 不得匯入元件或其他模組
    })

    it('U76 U75 之匯入來源收集本身有鑑別力: 靜態、多行、無繫結、轉匯出、動態(含非字串來源)皆收集, 註解與字串內者不收集', function() {
        let cases = [
            ['import a from \'x\'', ['x']],
            ['import "x"', ['x']],
            ['import {\n    a,\n    b,\n} from \'x\'', ['x']],
            ['import a, * as b\n    from "x"', ['x']],
            ['export { a } from \'x\'', ['x']],
            ['export * from \'x\'', ['x']],
            ['export * as a from \'x\'', ['x']],
            ['let f = async () => { if (a) { return (await import(\'x\')).default } }', ['x']],
            ['let a = \'x\'; import(a)', ['(動態運算式)']],
            ['import(`x`)', ['(動態運算式)']],
            ['//import a from \'x\'\nlet s = "import a from \'x\'"\nexport { s }', []],
        ]
        for (let [code, want] of cases) assert.deepStrictEqual(importsOf(code), want, code)
    })

    it('U77 maplibreWorker.mjs 另匯出 maplibregl: 即其所匯入(ensureWorkerUrl 設定 worker)之同一份 maplibre-gl', async function() {
        let m = await import('../src/js/maplibreWorker.mjs')
        assert.strictEqual(m.maplibregl, await import('maplibre-gl')) // J-ensure: 供 w-leaflet-vue 使用同一份引擎與 worker
        for (let k of ['Map', 'setWorkerUrl', 'getWorkerUrl', 'getVersion']) assert.strictEqual(typeof m.maplibregl[k], 'function', k)
    })

    // ---- J-maplibre ----
    it('U52 maplibre 內部判斷未變: 僅認 .cjs 結尾為 classic、跨來源且 classic 時 fetch 後建 Blob、以 URL 來源與頁面來源判跨來源、不透明來源之 data: URL 分支只限 module', function() {
        // J-maplibre: 讀實際被打包之 maplibre-gl 主程式(production build)
        let s = fs.readFileSync(new URL('../node_modules/maplibre-gl/dist/maplibre-gl.mjs', import.meta.url), 'utf8')
        assert.deepStrictEqual(checkMaplibreWorkerFactory(s), [], 'maplibre-gl 之 workerFactory 判斷已變, 須重新評估 src/js/maplibreWorker.mjs 之 classic Blob URL(#.cjs 結尾)作法, 並跑 test/e2e-fileprotocol.test.mjs')
    })

    it('U53 U52 之檢查本身有鑑別力: 對 maplibre 原始碼的各種改動皆被偵測', function() {
        // J-maplibre: 以實際原始碼為底做單點改動, 逐一須被偵測(防檢查式寫鬆而永遠通過)
        let s = fs.readFileSync(new URL('../node_modules/maplibre-gl/dist/maplibre-gl.mjs', import.meta.url), 'utf8')
        assert.deepStrictEqual(checkMaplibreWorkerFactory(s), [], '前提: 未改動者通過')
        let mutations = [
            ['classic 之判斷由 .cjs 改為 .cjs2', (t) => t.replaceAll('endsWith(`.cjs`)', 'endsWith(`.cjs2`)'), 'isClassicWorkerUrl'],
            ['classic 之判斷不再整串比對結尾(6.15.0 前之舊式)', (t) => t.replace(/(function [\w$]+\([\w$]\)\{return )[\w$]\.endsWith\(`\.cjs`\)\|\|/, '$1'), 'isClassicWorkerUrl'],
            ['classic 之判斷不再去掉 ? 與 #', (t) => t.replace(/(function [\w$]+\(([\w$])\)\{return \2\.endsWith\(`\.cjs`\))\|\|\2\.split\(\/\[\?#\]\/\)\[0\]\.endsWith\(`\.cjs`\)/, '$1'), 'isClassicWorkerUrl'],
            ['跨來源改為同來源才成立', (t) => t.replace(/(new URL\([\w$],[\w$]\.href\)\.origin)!==/, '$1==='), 'isCrossOrigin'],
            ['跨來源不再比對頁面來源', (t) => t.replace(/(new URL\([\w$],[\w$]\.href\)\.origin!==)[\w$]/, '$1""'), 'isCrossOrigin'],
            ['頁面來源改回只取 location.origin(6.22.0 前)', (t) => t.replace(/globalThis\.origin\|\|([\w$])\.origin;/, '$1.origin;'), 'isCrossOrigin'],
            ['跨來源且 classic 不再 fetch', (t) => t.replace(/:await [\w$]+\(([\w$])\),([\w$])\):/, ':$1,$2):'), 'workerFactory'],
            ['同來源不再直接建 worker', (t) => t.replace(/(:await [\w$]+\([\w$]\),[\w$]\):)[\w$]+\([\w$],[\w$]\)\}/, '$1null}'), 'workerFactory'],
            ['不透明來源之 data: URL 分支不再限 module(classic 亦走該分支, 6.17.0 起新增之 #8912 分支)', (t) => t.replace(/(\.WORKER_URL\|\|[\w$]+\(\),[\w$]=![\w$]+\([\w$]\);return )[\w$]+&&/, '$1'), 'workerFactory'],
            ['不透明來源之 data: URL 分支被移除', (t) => t.replace(/(\.WORKER_URL\|\|[\w$]+\(\),[\w$]=![\w$]+\([\w$]\);return )[\w$]+&&[\w$]+\(\)\?[\w$]+\(await [\w$]+\([\w$]\),[\w$]\):/, '$1'), 'workerFactory'],
            ['不透明來源判斷由 globalThis.origin 改為其他', (t) => t.replace('return globalThis.origin===`null`', 'return globalThis.origin===`nul1`'), '不透明來源判斷'],
            ['data: URL 輔助不再編碼', (t) => t.replace(/(return`data:text\/javascript;charset=utf-8,\$\{)encodeURIComponent\((await [\w$]+\([\w$]\))\)\}/, '$1$2}'), 'module 於不透明來源之 data: URL 輔助'],
            ['fetch 輔助不再檢查 response.ok', (t) => t.replace(/if\(!([\w$])\.ok\)throw Error\(`Failed to fetch worker script/, 'if(!1)throw Error(`Failed to fetch worker script'), 'fetch 輔助'],
        ]
        for (let [name, mutate, expected] of mutations) {
            let t = mutate(s)
            assert.notStrictEqual(t, s, `變異未生效: ${name}`)
            assert.ok(checkMaplibreWorkerFactory(t).includes(expected), `改動應被偵測為[${expected}]: ${name}`)
        }
    })

})
