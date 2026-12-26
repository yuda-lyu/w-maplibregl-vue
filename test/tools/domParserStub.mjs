// Node 單元測試用之 DOMParser: 以符合 HTML 規格之解析器(parse5, 經 cheerio 取得, 由 w-package-tools 帶入)解析,
// 只提供 src/js/cleanAttribution.mjs 用到之介面。真瀏覽器之結果另由 e2e-attributionbar 以同一案例表驗證
import * as cheerio from 'cheerio'

const NS_HTML = 'http://www.w3.org/1999/xhtml'
const VOIDS = ['br', 'img', 'hr', 'input', 'wbr']

class Node {

    constructor(type, ext) {
        Object.assign(this, { nodeType: type, childNodes: [] }, ext)
    }

    getAttribute(k) {
        return Object.hasOwn(this.attrs, k) ? this.attrs[k] : null
    }

    setAttribute(k, v) {
        this.attrs[k] = String(v)
    }

    appendChild(node) {
        this.childNodes.push(node)
        return node
    }

    get textContent() {
        return this.nodeType === 3 ? this.data : this.childNodes.map((v) => v.textContent).join('')
    }

    get innerHTML() {
        return this.childNodes.map((v) => v.outerHTML).join('')
    }

    get outerHTML() {
        if (this.nodeType === 3) return this.data.replace(/&/g, '&amp;').replace(/\u00a0/g, '&nbsp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        let attrs = Object.entries(this.attrs).map(([k, v]) => ` ${k}="${v.replace(/&/g, '&amp;').replace(/\u00a0/g, '&nbsp;').replace(/"/g, '&quot;')}"`).join('')
        return `<${this.localName}${attrs}>${VOIDS.includes(this.localName) ? '' : `${this.innerHTML}</${this.localName}>`}`
    }

}

let genElement = (tag, attrs = {}, ns = NS_HTML) => new Node(1, { localName: tag, namespaceURI: ns, attrs })
let genText = (data) => new Node(3, { data })

//解析結果轉為上列節點
function convert(v) {
    if (v.type === 'text') return genText(v.data)
    if (!['tag', 'script', 'style'].includes(v.type)) return new Node(8) //註解、文件型別
    let prefix = v['x-attribsPrefix'] || {} //xlink:href 等之屬性名帶前綴, 與瀏覽器相同
    let attrs = Object.fromEntries(Object.entries(v.attribs).map(([k, x]) => [prefix[k] ? `${prefix[k]}:${k}` : k, x]))
    let el = genElement(v.name, attrs, v.namespace)
    v.children.forEach((c) => el.appendChild(convert(c)))
    return el
}

export class DOMParserStub {

    parseFromString(html, type) {
        if (type !== 'text/html') throw new Error(`invalid type: ${type}`)
        return { body: convert(cheerio.load(html, { scriptingEnabled: false })('body')[0]), createElement: genElement, createTextNode: genText }
    }

}

/** 掛上全域 DOMParser; 回傳還原函數 */
export function useDomParser() {
    let old = globalThis.DOMParser
    globalThis.DOMParser = DOMParserStub
    return () => {
        if (old === undefined) delete globalThis.DOMParser
        else globalThis.DOMParser = old
    }
}
