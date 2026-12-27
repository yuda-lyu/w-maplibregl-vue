// 於 Node 內以真模板產生元件之畫面內容(虛擬節點樹), 供單元測試觀察[資料 → 畫面], 不需 DOM。
// 模板每次呼叫重讀原始檔並以 vue-template-compiler 編譯, 故改寫中之原始碼亦生效
import fs from 'fs'
import { compileToFunctions, parseComponent } from 'vue-template-compiler'

/**
 * 編譯 .vue 之模板
 * @param {String} rel - 相對套件根之 .vue 路徑
 * @returns {{ render: Function, staticRenderFns: Array }}
 */
export function compileTemplate(rel) {
    let code = fs.readFileSync(new URL(`../../${rel}`, import.meta.url), 'utf8')
    return compileToFunctions(parseComponent(code).template.content)
}

let toList = (v) => Array.isArray(v) ? v.flatMap(toList) : typeof v === 'string' ? v.split(/\s+/).filter((s) => s !== '') : Object.keys(v || {}).filter((k) => v[k])

/**
 * 虛擬節點轉為一般物件; 註解(v-if 不成立者)與空白文字不列
 * @param {Object} vnode - Vue 2 之 VNode
 * @returns {Object} { tag, key, ref, cls, attrs, props, style, html, on, text, children }: cls 為類名陣列, props 為 DOM 屬性(如 checked), html 為 v-html 之內容, text 為全部子文字
 */
export function toTree(vnode) {
    let d = vnode.data || {}
    let children = (vnode.children || []).filter((v) => !v.isComment && (v.tag || (v.text || '').trim() !== '')).map((v) => v.tag ? toTree(v) : { text: v.text, children: [], cls: [] })
    let opt = vnode.componentOptions || {}
    return {
        tag: opt.tag || vnode.tag,
        key: vnode.key,
        ref: d.ref,
        cls: [...toList(d.staticClass), ...toList(d.class)],
        attrs: { ...d.attrs, ...opt.propsData },
        props: d.domProps || {},
        style: Object.assign({}, d.staticStyle, ...[d.style].flat()),
        html: (d.domProps || {}).innerHTML,
        on: d.on || opt.listeners || {},
        text: children.map((v) => v.text).join('').trim(),
        children,
    }
}

/** 樹內(含自身)符合條件之節點, 依文件順序; sel 為類名或判斷函數 */
export function findAll(node, sel) {
    let hit = typeof sel === 'string' ? (v) => v.cls.includes(sel) : sel
    return [...(hit(node) ? [node] : []), ...node.children.flatMap((v) => findAll(v, sel))]
}
