// 將 src/ 下之模組(.mjs, 或 .vue 之 <script>)以指定之樁取代部分匯入後載入, 供 Node 單元測試使用。
//
// 用途: 元件之方法與 computed、或只缺瀏覽器環境之模組(如建立 maplibre Popup 者), 其原始碼原樣執行, 只換掉外部相依。
// 作法: 讀原始檔(每次呼叫重讀, 故改寫中之原始碼亦生效), 改寫匯入之 specifier 後寫到 test/_tmp/<案名>/ 再匯入。
//   - stubs: { specifier: 原始碼字串 }, 命中者改指向該樁; 值為 null 代表移除該匯入敘述(僅限無繫結之副作用匯入, 如 css)
//   - 子元件(.vue)未給樁者一律以空元件代之(Node 不能匯入 .vue)
//   - 其餘相對 specifier 改為原始檔所在夾之 file URL; 套件名之 specifier 由暫存夾向上解析到本套件之 node_modules
import fs from 'fs'
import path from 'path'
import { fileURLToPath, pathToFileURL } from 'url'

const ROOT = path.resolve(fileURLToPath(import.meta.url), '../../..')
let seq = 0

export async function loadWithStubs(rel, stubs, nameTmp) {
    let fileSrc = path.join(ROOT, rel)
    let code = fs.readFileSync(fileSrc, 'utf8')
    if (rel.endsWith('.vue')) {
        let m = code.match(/<script>([\s\S]*?)<\/script>/)
        if (!m) throw new Error(`找不到 <script>: ${rel}`)
        code = m[1]
    }
    let fdTmp = path.join(ROOT, 'test', '_tmp', nameTmp)
    fs.mkdirSync(fdTmp, { recursive: true })
    let n = 0
    let stubUrl = {}
    for (let [spec, body] of Object.entries(stubs)) {
        if (body === null) continue
        let fp = path.join(fdTmp, `stub-${process.pid}-${seq++}.mjs`)
        fs.writeFileSync(fp, body)
        stubUrl[spec] = pathToFileURL(fp).href
    }
    code = code.replace(/^(\s*import\s+(?:[^'"\n]*?\sfrom\s+)?)(['"])([^'"\n]+)\2(.*)$/gm, (all, head, q, spec, tail) => {
        n++
        if (Object.prototype.hasOwnProperty.call(stubs, spec)) {
            return stubs[spec] === null ? '' : `${head}'${stubUrl[spec]}'${tail}`
        }
        if (spec.endsWith('.vue')) return `${head}'data:text/javascript,export default {}'${tail}` //未給樁之子元件以空元件代之
        if (spec.startsWith('.')) return `${head}'${pathToFileURL(path.join(path.dirname(fileSrc), spec)).href}'${tail}`
        return all
    })
    if (n === 0) throw new Error(`未改寫任何匯入, 樣式不符: ${rel}`)
    let fpMod = path.join(fdTmp, `${path.basename(rel).replace(/\W/g, '_')}-${process.pid}-${seq++}.mjs`)
    fs.writeFileSync(fpMod, code)
    return await import(pathToFileURL(fpMod).href)
}

export function removeTmp(nameTmp) {
    fs.rmSync(path.join(ROOT, 'test', '_tmp', nameTmp), { recursive: true, force: true })
}
