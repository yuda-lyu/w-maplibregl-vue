/**
 * maplibreWorker.mjs
 * maplibre-gl 之 worker 供給(內嵌原始碼建 Blob URL); 本套件與 w-leaflet-vue 共用, 故只匯入 maplibre-gl 與內嵌原始碼, 不得匯入元件或其他模組
 */
import * as maplibregl from 'maplibre-gl' //maplibre-gl 6.x 起為 ESM-only 且移除 default export, 須以 namespace 方式匯入
import workerSource, { maplibreVersion, classicLength } from './maplibreWorkerInline.mjs'


/**
 * 本模組所匯入之 maplibre-gl 命名空間(即 ensureWorkerUrl 設定 worker 之同一份引擎)
 * 供 w-leaflet-vue 自本模組取得引擎, 不自行匯入 maplibre-gl: 相依樹有兩份 maplibre-gl 時, 另行匯入者可能是未設定 worker 之另一份
 */
export { maplibregl }


//maplibre-gl 6.x 起其 worker 為外部獨立檔案, 打包器無法代為處理:
//  umd(rollup)產物會以自身 script 之 URL 推導出 ./maplibre-gl-worker.mjs, 須該檔實際部署於產物旁;
//  webpack 則因 maplibre 內部以變數為基準無法靜態解析, 推導結果為空字串, new Worker('') 直接失敗。
//失敗時 maplibre 僅印一行 console error, 畫面只剩底色(圖磚無法解析), 極易被誤判為網路問題。
//故改以「內嵌 worker 原始碼 + 執行期建 Blob」供 setWorkerUrl, 使使用端無須部署任何 worker 檔案,
//亦無須自行設定, 於 umd script / webpack / vite / 下游 bundler 皆一致可用。
//(maplibre v6 僅提供 setWorkerUrl(string), 未提供可傳入 Worker 類別或工廠之入口, 故只能走此路)
//內嵌原始碼由 toolg/gDistRollupWorkerFuncs.mjs 產製; Blob 建立 worker 之做法沿用 w-package-tools 之 rollupWorkerCore
//
//file:// 頁面(於檔案總管直接開啟 html)與不透明來源(sandbox iframe 等)不可用 module Blob, 改供 classic 版之 Blob URL:
//  maplibre 之 workerFactory 只在 URL 以 '.cjs' 結尾時走 classic, 其餘一律 module。
//  Chrome 於上述環境以 module worker 載入 Blob 皆失敗(實測 153), 且建構子不丟錯、失敗於非同步 error 事件, maplibre 只印 'Worker failed to load',
//  點位等需 worker 之圖層與面板皆不顯示(使用端以 umd 產頁並雙擊開啟時只見底圖, 無任何提示)。
//  classic worker + Blob/data: URL 與 module worker + data: URL 於上述環境皆可(實測), 本處取 classic + Blob URL:
//  URL 結尾加 '#.cjs' 使 maplibre 走 classic(整串 URL 以 '.cjs' 結尾即判為 classic, 6.15.0 起; 擷取 Blob URL 時忽略 '#' 之後)。
//  取 Blob 而非 data: URL: 頁面自帶 CSP 時只需放行 worker-src blob:, 與 http(s) 相同(data: URL 於 6.22.0 起由 maplibre 直接 new Worker, 需 worker-src data:), 亦無 data: URL 之長度上限。
//  classic 版為內嵌原始碼去掉末尾 export 之前段, 其長度 classicLength 由 toolg/gDistRollupWorkerFuncs.mjs 以 vm.Script 驗證後寫入(切分規則只在該處)。
//判斷條件(needClassicWorker)取「protocol 為 'file:'」或「Blob URL 之來源為不透明('null')」, 不取下列兩者(皆有實測反例):
//  ①maplibre 判斷跨來源之準則(URL 之來源與頁面來源不同): 不透明來源下兩者皆 'null' 而漏掉, 但 module Blob 於該處仍失敗;
//  ②location.origin 為 'null': sandbox iframe(src)之 location.origin 仍為該 URL 之來源(window.origin 才為 'null'), 亦漏掉。
//  Blob URL 之來源為不透明正是 Chromium 無法以 module worker 載入之成因; 'file:' 則涵蓋 Blob 來源表示不同之瀏覽器(Firefox/Safari 未測, 取最保守之 classic)。
//  其餘環境維持 module Blob, 行為不變。
//依賴 maplibre 內部實作細節(isClassicWorkerUrl 認整串 '.cjs' 結尾、不透明來源之 data: URL 分支只限 module), 非其公開 API:
//  maplibre-gl 升版若改了判斷, 由 test/unit-workerClassic.test.mjs(檢查其原始碼之判斷式)與 test/e2e-fileprotocol.test.mjs(真瀏覽器於 file:// 與 sandbox iframe 載入, 含 CSP 頁)揭露。
//限制: 僅以 Chromium 實測, Firefox/Safari 於 file:// 之行為未測。
//classic 版之 Blob URL 交給 setWorkerUrl 後於頁面生命期內不得 revoke(maplibre 會以它重建 worker)。
let urlWorker = null


/**
 * 此頁面是否須以 classic 版 worker 載入(Chromium 無法以 module worker 載入 Blob 之環境: file:// 與不透明來源)
 * @param {String} urlBlob - 以內嵌原始碼建立之 Blob URL(其來源為 'null' 即不透明來源)
 * @param {Object} [loc=globalThis.location] - location 或具 protocol 屬性之物件
 * @returns {Boolean}
 */
export function needClassicWorker(urlBlob, loc = globalThis.location) {
    if (loc && loc.protocol === 'file:') {
        return true
    }
    try {
        return new URL(urlBlob).origin === 'null'
    }
    catch (err) {
        return false
    }
}


/**
 * 以 classic 版 worker 原始碼建立 Blob URL, 供 maplibre 的 setWorkerUrl 使用
 * 結尾加 '#.cjs' 使 maplibre 判為 classic(整串 URL 以 '.cjs' 結尾), 擷取 Blob URL 時忽略 '#' 之後
 * @param {String} source - 內嵌 worker 原始碼(ESM)
 * @param {Number} length - classic 前段之長度(classicLength)
 * @param {Object} [URLc=URL] - 具 createObjectURL 之物件
 * @returns {String}
 */
export function buildClassicWorkerUrl(source, length, URLc = URL) {
    //Blob 以 UTF-8 編碼字串, 故內嵌原始碼之非 ASCII 字元無須另行處理
    return URLc.createObjectURL(new Blob([source.slice(0, length)], { type: 'text/javascript' })) + '#.cjs'
}


/**
 * 設定 maplibre-gl 之 worker URL; 須早於首次建立地圖(worker 於地圖初始化時即被取用)
 * 可重複呼叫: 每個頁面只建一個 Blob URL 並只設定一次, 多個地圖實例共用
 */
export function ensureWorkerUrl() {

    //僅需設定一次, 多個地圖實例共用同一 blob
    if (urlWorker) {
        return
    }

    //check, 內嵌 worker 與主程式須為同版, 不同版代表 maplibre-gl 升版後未重跑 toolg/gDistRollupWorkerFuncs.mjs
    let ver = maplibregl.getVersion()
    if (ver !== maplibreVersion) {
        console.warn(`[maplibreWorker] 內嵌 worker 版本[${maplibreVersion}]與 maplibre-gl[${ver}]不一致, 請重跑 node toolg/gDistRollupWorkerFuncs.mjs`)
    }

    //Blob 以 UTF-8 編碼字串, 故內嵌原始碼之非 ASCII 字元無須另行處理
    let blob = new Blob([workerSource], { type: 'text/javascript' })
    let URLc = window.URL || window.webkitURL
    let urlBlob = URLc.createObjectURL(blob)
    if (needClassicWorker(urlBlob)) {

        //file:// 與不透明來源不可用 module Blob, 見上方說明
        URLc.revokeObjectURL(urlBlob)
        urlWorker = buildClassicWorkerUrl(workerSource, classicLength, URLc)

    }
    else {
        urlWorker = urlBlob
    }
    maplibregl.setWorkerUrl(urlWorker)

}
