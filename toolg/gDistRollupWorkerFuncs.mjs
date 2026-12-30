import fs from 'fs'
import path from 'path'
import vm from 'vm'
import { fileURLToPath } from 'url'
import { rollup } from 'rollup'
import rollupFile from 'w-package-tools/src/rollupFile.mjs'


//產製 src/js/maplibreWorkerInline.mjs: 把 maplibre-gl 之 worker 打包成「自足單檔」後內嵌為字串,
//供執行期以 Blob + setWorkerUrl 載入, 使本套件於任何環境(umd script / webpack / vite / 下游 bundler)
//皆無須外部 worker 檔案。
//
//why 先以 rollup 打包而非直接內嵌 maplibre-gl-worker.mjs 原檔:
//  Blob 內之相對 import 會以 blob: URL 為基準解析而必然失敗, 故內嵌前須確保 worker 無任何外部 import。
//  6.13.0 前 worker 會以相對路徑 import 同目錄之 maplibre-gl-shared.mjs(約 516KB), 須打包併入;
//  6.13.0 起 worker 已自足、shared 改為空檔(預定下一主版移除)。仍保留打包與自足性檢查,
//  使本腳本不依賴 maplibre 之內部檔案結構, 日後若再拆檔即由下方檢查明確報錯。
//  maplibre v6 僅提供 setWorkerUrl(string), 未提供可傳入 Worker 類別或工廠之入口, 故只能走此路。
//
//why 本套件對 maplibre-gl 之依賴須為固定版號(如 6.14.0, 不可用 ^ 或 ~):
//  內嵌 worker 係依「本套件開發端所安裝之版本」打包; 若依賴為範圍版號, 使用端可能安裝到較新版之
//  maplibre-gl 主程式(以 src 引用本套件時, 主程式取自使用端 node_modules), 與內嵌 worker 版本不一致。
//  maplibre 不保證主程式與 worker 跨版相容(其 6.13.0 即修正「stale cached worker crashing the map」)。
//  固定版號後, npm 保證本套件 src 所解析之 maplibre-gl 必為該版(使用端另依賴他版時會為本套件巢狀安裝),
//  故下方會檢查 package.json 之版號為固定且與實際安裝版相同, 不符即拋錯。
//
//why 以 JSON.stringify 內嵌而不轉 base64:
//  w-package-tools 之 rollupWorkerCore 係將程式碼內嵌於「模板字串」內再轉譯, 特殊符號(反引號、${}、$&)
//  會破壞模板, 故其自述「因有特殊符號轉譯困難, 故需先轉base64再使用」; 本腳本為直接產生檔案並以
//  JSON.stringify 輸出為字串字面值, 不經任何模板或字串替換, 故無該問題。
//  且 base64 會多出約 33% 體積與執行期解碼成本, 而 wsemi 之 b642u8arr 底層 crypto-js 亦自述
//  「沒有支援chunk或stream機制, 無法處理大量資料」, 不宜用於本處之資料量(約 500KB)。
//  沿用其做法之處為「Blob + createObjectURL 建立 worker」, 見 src/js/maplibreWorker.mjs。
//
//why 另匯出 classicLength(classic 版前段之長度):
//  內嵌原始碼為 ESM, 於 file:// 頁面(於檔案總管直接開啟 html)與不透明來源(sandbox iframe)下, Chrome 無法以 module worker
//  載入 Blob, 須改供 classic 版(去掉末尾 export 之前段)之 Blob URL, 結尾加 '#.cjs' 使 maplibre 以 classic worker 載入, 見 src/js/maplibreWorker.mjs。
//  「哪一段是合法 classic 腳本」之切分規則只寫在下方 findClassicLength 一處, 由本腳本以 vm.Script 解析驗證,
//  不合法(殘留 import/export、import.meta、語法錯誤)即中止產製; 使用端與測試皆只讀其結果(classicLength)。
//
//此檔之產出物須入版控: dev(webpack)與 build(rollup)兩種情境皆於編譯期讀取它。
//maplibre-gl 升版後須重跑本腳本; 發布流程見 script.txt, 須排於 gDistApp.mjs 與 gDistRollupComps.mjs 之前。
//用法: node toolg/gDistRollupWorkerFuncs.mjs
//
//本腳本另產製 src/js/model/modelWorkerInline.mjs(三維模型之背景計算), 作法不同之處:
//  入口為本套件自己之 src/js/model/modelWorker.mjs, 直接打包為 classic 腳本(iife), 故不需另取 classic 前段;
//  主執行緒與執行緒之間只傳本套件自定之資料, 不涉 three 之版本, 故 three 不需為固定版號。
//  改 modelWorker.mjs 或其所匯入之檔、three 升版後須重跑, 並入版控

let fpEntry = './node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs'
let fpTar = './src/js/maplibreWorkerInline.mjs'
let fpPkg = './node_modules/maplibre-gl/package.json'
let fpPkgSelf = './package.json'
let fdModel = './src/js/model/'
let fnModelEntry = 'modelWorker.mjs'
let fpModelTar = `${fdModel}modelWorkerInline.mjs`
let fpPkgThree = './node_modules/three/package.json'


/**
 * 取得 classic 版前段之長度(切分規則之單一擁有者)
 * 內嵌原始碼為 ESM, 唯一之 export 為末尾之 `export { X as default };`; 去掉它之前段須為合法 classic 腳本,
 * 以 vm.Script 解析(不執行)驗證: 殘留 export、靜態 import、import.meta、頂層 await 與其他語法錯誤皆會拋錯
 * @param {String} code - 打包後之 worker 原始碼(ESM)
 * @returns {Number} classic 前段之長度(= code.slice(0, 長度) 為 classic 腳本, 其後只剩末尾 export)
 */
export function findClassicLength(code) {
    let iExport = code.search(/\n*export\s*\{\s*[\w$]+\s+as\s+default\s*\};?\s*$/)
    if (iExport < 0) {
        throw new Error(`打包後末尾非 export { X as default }, 無法取得 classic 版之長度`)
    }
    try {
        new vm.Script(code.slice(0, iExport), { filename: 'maplibre-worker-classic' })
    }
    catch (err) {
        throw new Error(`去掉末尾 export 後非合法 classic 腳本, file:// 頁面之 worker 將載入失敗: ${err.message}`)
    }
    return iExport
}


async function genMaplibreWorker() {

    if (!fs.existsSync(fpEntry)) {
        throw new Error(`找不到 ${fpEntry}, maplibre-gl 之 worker 檔名或路徑可能已變更, 須同步修正本腳本`)
    }

    //maplibre-gl 版本: 內嵌供執行期比對, 避免內嵌 worker 與主程式版本不一致而靜默出錯
    let ver = JSON.parse(fs.readFileSync(fpPkg, 'utf8')).version

    //check, 本套件之 maplibre-gl 依賴須為固定版號, 且與實際安裝版相同(理由見檔首)
    let spec = String((JSON.parse(fs.readFileSync(fpPkgSelf, 'utf8')).dependencies || {})['maplibre-gl'] || '')
    if (!/^\d+\.\d+\.\d+$/.test(spec)) {
        throw new Error(`package.json 之 dependencies.maplibre-gl 須為固定版號(如 6.14.0), 現為[${spec}]; 用範圍版號時使用端可能安裝到與內嵌 worker 不同版之 maplibre-gl`)
    }
    if (spec !== ver) {
        throw new Error(`package.json 指定 maplibre-gl@${spec}, 但實際安裝為 ${ver}, 請先 npm i`)
    }

    //rollup: 入口為 worker, 若其有相對 import(如 6.13.0 前之 shared)會被併入; 其依賴無 bare module, 故無須任何 plugin
    let bundle = await rollup({
        input: fpEntry,
        onwarn: () => {}, //maplibre 產物之 circular/eval 類警告非本專案可處置, 不輸出以免淹沒
    })
    let { output } = await bundle.generate({ format: 'es' })
    await bundle.close()

    if (output.length !== 1) {
        throw new Error(`預期 worker 應打包為單一 chunk, 實得 ${output.length} 個, 內嵌後其相對 import 會失敗`)
    }
    let code = output[0].code

    //自足性檢查: 打包後不得殘留任何外部 import/export(殘留即代表 Blob 載入時會解析失敗)
    let mRest = code.match(/^\s*(import|export)\s+[^;]*from\s*['"][^'"]+['"]/m)
    if (mRest) {
        throw new Error(`打包後仍殘留外部 import: ${mRest[0].slice(0, 120)}`)
    }

    //classic 版前段之長度(file:// 與不透明來源之頁面以 classic worker 載入, 見 src/js/maplibreWorker.mjs), 不合法即中止
    let classicLength = findClassicLength(code)

    let c = ''
    c += `/**\n`
    c += ` * maplibreWorkerInline.mjs\n`
    c += ` * maplibre-gl 之 worker 自足打包內嵌字串(機器產製, 請勿手改)\n`
    c += ` *\n`
    c += ` * 來源: ${fpEntry}(已打包為無外部 import 之自足單檔)\n`
    c += ` * 產製: node toolg/gDistRollupWorkerFuncs.mjs\n`
    c += ` * maplibre-gl 版本: ${ver}\n`
    c += ` *\n`
    c += ` * why: maplibre 6.x 起 worker 為外部檔案, 打包器無法代為處理; 本套件改以 Blob 於執行期載入,\n`
    c += ` *      使使用端無須另行部署 worker 檔案或設定 setWorkerUrl; file:// 與不透明來源之頁面改供 classic 版(classicLength)之 Blob URL, 結尾加 '#.cjs' 使 maplibre 以 classic worker 載入。\n`
    c += ` *      詳見 toolg/gDistRollupWorkerFuncs.mjs、src/js/maplibreWorker.mjs\n`
    c += ` */\n`
    c += `\n`
    c += `export const maplibreVersion = ${JSON.stringify(ver)}\n`
    c += `\n`
    c += `//classic 版(去掉末尾 export 之前段)之長度, 供 file:// 與不透明來源之頁面以 classic worker 載入; 切分規則見 toolg/gDistRollupWorkerFuncs.mjs 之 findClassicLength\n`
    c += `export const classicLength = ${classicLength}\n`
    c += `\n`
    c += `export default ${JSON.stringify(code)}\n`

    fs.writeFileSync(fpTar, c, 'utf8')

    console.log(`generated: ${fpTar}`)
    console.log(`  maplibre-gl 版本: ${ver}`)
    console.log(`  worker 打包後: ${(code.length / 1024).toFixed(1)} KB(classic 前段 ${classicLength} / ${code.length} 字元)`)
    console.log(`  內嵌檔總計:   ${(c.length / 1024).toFixed(1)} KB`)

}


async function genModelWorker() {

    let ver = JSON.parse(fs.readFileSync(fpPkgThree, 'utf8')).version

    //未給 fdTar 者回傳程式碼; 有無法解析之匯入者即拋錯
    let code = await rollupFile({
        fn: fnModelEntry,
        fdSrc: fdModel,
        format: 'iife',
        targets: 'new',
        bBanner: false,
        bLog: false,
    })

    //須為合法之 classic 腳本(只解析, 不執行), 否則 file:// 與不透明來源之頁面不能載入
    try {
        new vm.Script(code, { filename: 'model-worker-classic' })
    }
    catch (err) {
        throw new Error(`打包後非合法 classic 腳本, 三維模型之執行緒將載入失敗: ${err.message}`)
    }

    let c = ''
    c += `/**\n`
    c += ` * modelWorkerInline.mjs\n`
    c += ` * 三維模型背景計算之 worker 自足打包內嵌字串(機器產製, 請勿手改)\n`
    c += ` *\n`
    c += ` * 來源: ${fdModel}${fnModelEntry}(已打包為無外部 import 之 classic 腳本)\n`
    c += ` * 產製: node toolg/gDistRollupWorkerFuncs.mjs\n`
    c += ` * three 版本: ${ver}(只取其所附之網格簡化程式庫)\n`
    c += ` *\n`
    c += ` * why: 由 src/js/model/modelRunner.mjs 以 Blob URL 建立執行緒, 使用端無須另行部署檔案。\n`
    c += ` *      詳見 toolg/gDistRollupWorkerFuncs.mjs\n`
    c += ` */\n`
    c += `/* eslint-disable */\n`
    c += `\n`
    c += `export default ${JSON.stringify(code)}\n`

    fs.writeFileSync(fpModelTar, c, 'utf8')

    console.log(`generated: ${fpModelTar}`)
    console.log(`  three 版本: ${ver}`)
    console.log(`  worker 打包後: ${(code.length / 1024).toFixed(1)} KB`)

}


async function gDistRollupWorkerFuncs() {
    await genMaplibreWorker()
    await genModelWorker()
}


//直接執行時才跑(被 import 時不跑)
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
    gDistRollupWorkerFuncs()
}


export default gDistRollupWorkerFuncs
