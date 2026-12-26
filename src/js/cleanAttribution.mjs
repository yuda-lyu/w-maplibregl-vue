/**
 * cleanAttribution.mjs
 * 來源標示文字(HTML)之清除, 供底部資訊列以 v-html 顯示者一律先經此(規則帳本 R24)。
 * 文字可能來自第三方之 TileJSON 與樣式檔, 故只留文字、連結與少數行內標籤, 不留任何樣式、圖片與事件屬性;
 * 由瀏覽器解析(DOMParser, 其文件不執行程式亦不載入資源)後逐節點重組, 不以正規式改字串, 故畸形標籤、大小寫、實體編碼皆以解析後之結果判斷
 */
import isestr from 'wsemi/src/isestr.mjs'


const NS_HTML = 'http://www.w3.org/1999/xhtml'

//照留之標籤(不帶任何屬性), 另有 a(只留連結網址)
const TAGS_KEEP = ['b', 'strong', 'i', 'em', 'span', 'br', 'sup', 'sub']

//連內容一併去除之標籤: 內容不是給人看之文字; 不分命名空間(svg 內之 style、script 亦同)
const TAGS_DROP = ['script', 'style', 'template', 'iframe', 'object', 'embed', 'noscript', 'noembed', 'noframes']

const TYPE_ELEMENT = 1
const TYPE_TEXT = 3


/**
 * 取得可用之連結網址: 須為絕對網址(以 // 開頭者補 https:)且通訊協定在所列之內。回傳解析後之網址, 使所檢查者即所使用者
 * @param {String} href - 網址
 * @param {Array} [protocols=['http:', 'https:']] - 可用之通訊協定
 * @returns {String} 不可用者為空字串
 */
export function getSafeHref(href, protocols = ['http:', 'https:']) {
    if (!isestr(href)) return ''
    try {
        let u = new URL(href.trim().startsWith('//') ? `https:${href.trim()}` : href)
        return protocols.includes(u.protocol) ? u.href : ''
    }
    catch (err) {
        return '' //相對路徑或無法解析者
    }
}


//把 from 之子節點逐一重建於 to; inLink 為已在連結內(連結不得巢狀, 內層去殼)
function rebuild(doc, from, to, inLink) {
    from.childNodes.forEach((node) => {
        if (node.nodeType === TYPE_TEXT) {
            to.appendChild(doc.createTextNode(node.data))
            return
        }
        if (node.nodeType !== TYPE_ELEMENT) return //註解等
        let tag = node.localName.toLowerCase()
        if (TAGS_DROP.includes(tag)) return
        let isHtml = node.namespaceURI === NS_HTML
        let href = isHtml && tag === 'a' && !inLink ? getSafeHref(node.getAttribute('href'), ['http:', 'https:', 'mailto:']) : ''
        if (href !== '') {
            let el = doc.createElement('a')
            el.setAttribute('href', href)
            el.setAttribute('target', '_blank')
            el.setAttribute('rel', 'noopener')
            rebuild(doc, node, el, true)
            to.appendChild(el)
        }
        else if (isHtml && TAGS_KEEP.includes(tag)) {
            let el = doc.createElement(tag)
            rebuild(doc, node, el, inLink)
            to.appendChild(el)
        }
        else {
            rebuild(doc, node, to, inLink) //其餘標籤去殼留字
        }
    })
}


/**
 * 清除來源標示文字: 只留文字、a(只留 http、https、mailto 之 href, 一律於新分頁開啟)與 b、strong、i、em、span、br、sup、sub(不帶屬性);
 * 其餘標籤去殼留字, script、style、template 等連內容去除
 * @param {String} html - 來源標示文字
 * @returns {String} 可直接以 v-html 顯示之 HTML; 非有效字串或清除後沒有文字者為空字串
 */
export function cleanAttribution(html) {
    if (!isestr(html)) return ''
    //先給 body: 否則開頭之 title、style 等會落入 head 而遺漏其後之判斷
    let doc = new DOMParser().parseFromString(`<body>${html}`, 'text/html')
    let out = doc.createElement('div')
    rebuild(doc, doc.body, out, false)
    return out.textContent.trim() === '' ? '' : out.innerHTML
}
