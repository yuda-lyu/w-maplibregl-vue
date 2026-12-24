// 以 acorn 解析 ESM 原始碼並逐節點走訪, 供掃描原始碼之守門測試使用(文字比對會漏多行、轉匯出與動態匯入, 並誤中註解與字串)
import { parse } from 'acorn'

//依原始碼先後走訪全部節點
export function walkAst(code, fn) {
    let go = (node) => {
        if (!node || typeof node !== 'object') return
        if (Array.isArray(node)) return node.forEach(go)
        if (typeof node.type === 'string') fn(node)
        for (let k of Object.keys(node)) go(node[k])
    }
    go(parse(code, { ecmaVersion: 'latest', sourceType: 'module' }))
}

//全部匯入來源: 靜態匯入、轉匯出(export … from)、動態匯入; 動態匯入之來源非字串字面值者記為 '(動態運算式)'
export function importsOf(code) {
    let r = []
    walkAst(code, (node) => {
        if (!/^(?:ImportDeclaration|ImportExpression|ExportNamedDeclaration|ExportAllDeclaration)$/.test(node.type) || !node.source) return
        r.push(typeof node.source.value === 'string' ? node.source.value : '(動態運算式)')
    })
    return r
}
