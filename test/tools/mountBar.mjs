// 以真實 Vue 掛載 src/components/CmpAttributionBar.vue, 供 Node 單元測試觀察底部資訊列之內容、計時與監聽。
//
// 模板與程式皆以原始碼原樣執行; 只換掉瀏覽器:
//   - 畫面: 虛擬節點樹(vnodeTree.mjs); 帶 ref 之元素另給替身, 前後兩次皆在者為同一元素(同 Vue 之沿用)
//   - 文字寬: 去標籤後每字 6px, 換行(<br>)者每多一行多 16px 高
//   - ResizeObserver: 受觀察之圖台、資訊列與量測用元素, 其尺寸改變時自動觸發(同瀏覽器), 四角面板改變者由 resize 觸發
//   - IntersectionObserver、requestAnimationFrame: 由測試手動觸發(see、frame)
//   - 計時器: 由測試自備假時鐘
import { createRequire } from 'module'
import { computePanelAttribution } from '../../src/js/configProcessor.mjs'
import { useDomParser } from './domParserStub.mjs'
import { loadWithStubs, removeTmp } from './loadWithStubs.mjs'
import { compileTemplate, toTree, findAll } from './vnodeTree.mjs'

const Vue = createRequire(import.meta.url)('vue')
const FILE = 'src/components/CmpAttributionBar.vue'
export const CHAR = 6 //每字寬

class ObserverStub {

    constructor(cb, opt) {
        Object.assign(this, { cb, opt, els: new Set(), closed: false })
    }

    observe(el) {
        this.els.add(el)
    }

    unobserve(el) {
        this.els.delete(el)
    }

    disconnect() {
        this.els.clear()
        this.closed = true
    }

}

//帶 ref 之元素替身
class RefEl {

    get text() {
        return (this.node.html || '').replace(/<[^>]*>/g, '')
    }

    get offsetWidth() {
        return this.text.length * CHAR
    }

    get offsetHeight() {
        if (this.height > 0) return this.height
        return this.text === '' ? 0 : 16 * (1 + (this.node.html.match(/<br>/g) || []).length)
    }

}

//圖台根節點: 尺寸、四角容器(corners: { 類名: [左, 上, [面板...]] }, 面板為 { left, top, width, height, zoom }, 位置相對於該容器)與捕獲階段之點擊監聽
function createRoot() {
    let root = {
        clientWidth: 0,
        clientHeight: 0,
        corners: [],
        listeners: [],
        setCorners(mp) {
            root.corners = Object.entries(mp).map(([name, [offsetLeft, offsetTop, panels]]) => {
                let c = { className: `clsCorner ${name}`, offsetLeft, offsetTop }
                c.children = panels.map((p) => ({ offsetLeft: p.left, offsetTop: p.top, offsetWidth: p.width, offsetHeight: p.height, parentElement: c, querySelector: (s) => s === '.clsZoomBtn' && p.zoom ? {} : null }))
                return c
            })
        },
        querySelectorAll(sel) {
            if (sel === '.clsCorner') return root.corners
            if (sel === '.clsCorner > *') return root.corners.flatMap((c) => c.children)
            throw new Error(`unexpected selector: ${sel}`)
        },
        addEventListener: (...args) => root.listeners.push(args),
        removeEventListener: (...args) => {
            root.listeners = root.listeners.filter((v) => !v.every((x, i) => x === args[i]))
        },
        click: () => root.listeners.filter((v) => v[0] === 'click').forEach((v) => v[1]({})),
    }
    return root
}

/**
 * 載入元件並回傳掛載工具
 * @param {String} nameTmp - 暫存夾名稱(同測試檔名)
 * @returns {Promise<{ mount: Function, errors: Array, cleanup: Function }>}
 */
export async function loadBar(nameTmp) {
    let C = (await loadWithStubs(FILE, {}, nameTmp)).default
    Object.assign(C, compileTemplate(FILE))
    let Comp = Vue.extend(C)

    //以虛擬節點樹代替 DOM: 記下畫面, 並依 ref 登記元素
    Comp.prototype.__patch__ = function(old, vnode) {
        if (!vnode) return null
        this.tree = toTree(vnode)
        let refs = findAll(this.tree, (v) => v.ref)
        for (let k of Object.keys(this.$refs)) {
            if (!refs.some((v) => v.ref === k)) delete this.$refs[k]
        }
        for (let v of refs) {
            this.$refs[v.ref] = this.$refs[v.ref] || new RefEl()
            this.$refs[v.ref].node = v
            this.$refs[v.ref].height = v.cls.includes('clsBar') ? parseFloat(this.tree.style['--wmb-h']) : 0
        }
        return {}
    }

    let errors = []
    let errorHandler = Vue.config.errorHandler
    Vue.config.errorHandler = (err) => errors.push(err.stack)

    let keys = ['ResizeObserver', 'IntersectionObserver', 'requestAnimationFrame', 'cancelAnimationFrame', 'document']
    let g0 = Object.fromEntries(keys.map((k) => [k, globalThis[k]]))
    let frames = new Map()
    let nFrame = 0
    globalThis.ResizeObserver = class extends ObserverStub {}
    globalThis.IntersectionObserver = class extends ObserverStub {}
    globalThis.requestAnimationFrame = (f) => {
        nFrame += 1
        frames.set(nFrame, f)
        return nFrame
    }
    globalThis.cancelAnimationFrame = (id) => frames.delete(id)
    let doc = { hidden: false, listeners: [] } //頁籤之顯示狀態與其監聽
    doc.addEventListener = (...args) => doc.listeners.push(args)
    doc.removeEventListener = (...args) => {
        doc.listeners = doc.listeners.filter((v) => !v.every((x, i) => x === args[i]))
    }
    globalThis.document = doc
    let undoParser = useDomParser()

    /**
     * 掛載
     * @param {Object} cfg - map(createSourceMap 之結果)、baseMaps、scale、panel(opt.panelAttribution, 省略 type)、width、height、corners
     * @returns {Promise<Object>} { vm, doc, root, map, set, resize, see, setHidden, frame, countFrames, settle, read, find, click }
     */
    async function mount({ map, baseMaps = [], scale = null, panel = {}, width = 900, height = 600, corners = {} }) {
        let genCfg = (p) => computePanelAttribution({ panelAttribution: { type: 'bar', ...p } })
        frames.clear() //前案未執行之重繪
        Object.assign(doc, { hidden: false, listeners: [] })
        let root = createRoot()
        Object.assign(root, { clientWidth: width, clientHeight: height })
        root.setCorners(corners)
        let parent = new Vue({ data: { baseMaps, scale, cfg: genCfg(panel) } })
        let vm = new Comp({ propsData: { map, baseMaps, scale, cfg: parent.cfg, getRoot: () => root } })
        //等重繪完成; 受觀察元素之尺寸有變者發出通知, 直到不再改變
        let sizes = ''
        let settle = async () => {
            for (let i = 0; i < 5; i++) {
                await Vue.nextTick()
                let v = [...vm.sizeObserver.els].map((el) => [el.clientWidth, el.clientHeight, el.offsetWidth, el.offsetHeight]).join('/')
                if (v === sizes || vm.sizeObserver.closed) return
                sizes = v
                vm.sizeObserver.cb([])
            }
            throw new Error('版面來回改變, 未能穩定')
        }
        vm.$mount()
        await settle()
        let h = {
            vm,
            doc,
            root,
            map,
            //改變 baseMaps、scale 或 panel
            async set(k, v) {
                let warn = console.error //逕自改 prop 之提示, 非受測行為
                console.error = () => {}
                try {
                    if (k === 'panel') vm.cfg = genCfg(v)
                    else vm[k] = v
                    await settle()
                }
                finally {
                    console.error = warn
                }
            },
            //圖台、面板或文字之尺寸改變: 可給新尺寸
            async resize(w = root.clientWidth, h2 = root.clientHeight) {
                Object.assign(root, { clientWidth: w, clientHeight: h2 })
                vm.sizeObserver.cb([])
                await settle()
            },
            //浮動文字之尺寸改變(折行等)
            resizeNote() {
                vm.noteSizer.cb([])
            },
            //浮動文字之可見比例改變
            async see(ratio, target = vm.$refs.note) {
                vm.noteObserver.cb([{ target, intersectionRatio: ratio }])
                await settle()
            },
            //切到其他頁籤或切回
            async setHidden(b) {
                doc.hidden = b
                doc.listeners.filter((v) => v[0] === 'visibilitychange').forEach((v) => v[1]({}))
                await settle()
            },
            //下一次畫面重繪
            async frame() {
                let fs = [...frames.values()]
                frames.clear()
                fs.forEach((f) => f())
                await settle()
            },
            countFrames: () => frames.size,
            settle,
            find: (sel) => findAll(vm.tree, sel),
            async click(node) {
                node.on.click({})
                await settle()
            },
            //畫面內容: 列內文字、浮動文字、圖資來源鈕是否出現、面板各列 [名稱, 內容](未開啟為 null)
            read() {
                let one = (sel) => findAll(vm.tree, sel)[0]
                let list = one('clsBarList')
                let html = (sel) => (one(sel) ? one(sel).html || '(空元素)' : '') //元素在而沒有內容者, 不等於未出現
                return {
                    bar: html('clsBarText'),
                    note: html('clsBarNote'),
                    btn: findAll(one('clsBar'), 'clsBarBtn').length,
                    rows: list ? findAll(list, 'clsBarListItem').map((v) => [v.children[0].text, v.children[1].html]) : null,
                }
            },
        }
        return h
    }

    function cleanup() {
        removeTmp(nameTmp)
        undoParser()
        Vue.config.errorHandler = errorHandler
        for (let [k, v] of Object.entries(g0)) {
            if (v === undefined) delete globalThis[k]
            else globalThis[k] = v
        }
    }

    return { mount, errors, cleanup }
}
