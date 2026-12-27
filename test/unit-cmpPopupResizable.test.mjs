// unit: 彈窗縮放外框 src/components/CmpPopupResizable.vue 之把手、尺寸與事件(規則帳本〈彈窗縮放〉)
//
// 規格句(以下代稱):
//   J-root  單一根元素; resizable 為 false 時無樣式、無把手; 把手限固定八向中 resizeModes 所列者, 不因重複或未知之值增減
//   J-gain  尺寸隨指標位移改變; 被置中之軸(錨定於上、下者之寬, 錨定於左、右者之高)增益為 2; 不小於 minWidth、minHeight, 可為 0
//   J-frame 拖曳中每幀至多寫一次畫面; 結束時取消未執行之該幀並同步寫入最後尺寸
//   J-now   拖曳途中重繪, 畫面仍為當下尺寸
//   J-ev    起手發 resizing-change true; 結束(放開、被系統中斷、漏收放開、被接手、途中關閉縮放)依序發 resize、resizing-change false
//   J-off   拖曳中銷毀者補發 resizing-change false, 不留監聽與待執行之幀; 途中關閉縮放者其後之移動與放開皆無作用
//   J-press 只有本元件自身之把手可起手; 不取消彈窗內容之觸控捲動
//
// 模板與程式皆以原始碼原樣執行; 指標監聽(domDragPointer)、畫面與影格為替身。真指標由 test/e2e-popupresize.test.mjs 驗證。
import assert from 'assert/strict'
import { createRequire } from 'module'
import { loadWithStubs, removeTmp } from './tools/loadWithStubs.mjs'
import { compileTemplate, findAll, toTree } from './tools/vnodeTree.mjs'

const Vue = createRequire(import.meta.url)('vue')
const FILE = 'src/components/CmpPopupResizable.vue'
const DIRS = ['top', 'bottom', 'left', 'right', 'top-left', 'top-right', 'bottom-left', 'bottom-right']


describe('unit-cmpPopupResizable', function() {
    let Comp = null
    let window0 = globalThis.window
    let frames = new Map()
    let box = globalThis.__cmpPopupResizable = { dps: [] }

    before(async function() {
        let C = (await loadWithStubs(FILE, {
            'wsemi/src/domDragPointer.mjs': `export default (ele, opt) => {
                let hs = {}
                let dp = { ele, opt, hs, on: (k, f) => { hs[k] = f }, clear: () => { dp.hs = {}; dp.cleared = true } }
                globalThis.__cmpPopupResizable.dps.push(dp)
                return dp
            }`,
        }, 'unit-cmpPopupResizable')).default
        Object.assign(C, compileTemplate(FILE))
        Comp = Vue.extend(C)

        //以替身元素代替 DOM: 每次重繪皆寫入全部樣式鍵(同 Vue 2.7 之 updateStyle, 不與前次比較), 故程式直接寫入之樣式會被重繪蓋回
        Comp.prototype.__patch__ = function(old, vnode) {
            if (!vnode) return null
            let el = this.elFake || (this.elFake = { style: {}, writes: 0, closest: (s) => (s === '.maplibregl-popup' ? this.popup : null) })
            this.tree = toTree({ ...vnode, data: { ...vnode.data, style: undefined } })
            let now = Object.fromEntries(String((vnode.data || {}).style || '').split(';').filter((s) => s.includes(':')).map((s) => s.split(':').map((v) => v.trim())))
            let pre = this.stylePre || {}
            for (let k of Object.keys(pre)) if (!(k in now)) delete el.style[k]
            Object.assign(el.style, now)
            this.stylePre = now
            let nodes = findAll(this.tree, (v) => v.ref === 'handles')
            this.$refs.handles = nodes.length ? nodes.map((v) => ({ dir: v.attrs['data-dir'], getAttribute: (k) => v.attrs[k] })) : undefined
            return el
        }
        globalThis.window = {
            requestAnimationFrame: (f) => {
                let id = Math.max(0, ...frames.keys()) + 1
                frames.set(id, f)
                return id
            },
            cancelAnimationFrame: (id) => frames.delete(id),
        }
    })

    beforeEach(function() {
        frames.clear()
        box.dps = []
    })

    after(function() {
        if (window0 === undefined) delete globalThis.window
        else globalThis.window = window0
        delete globalThis.__cmpPopupResizable
        removeTmp('unit-cmpPopupResizable')
    })

    let frame = () => {
        let fs = [...frames.values()]
        frames.clear()
        fs.forEach((f) => f())
    }

    //掛載 320×220 之外框; anchor 為彈窗之錨定方向, 空字串為不在彈窗內
    function mount(props = {}, anchor = 'bottom') {
        let log = []
        let vm = new Comp({ propsData: { resizable: true, width: 320, height: 220, ...props } })
        vm.popup = anchor === '' ? null : { className: `maplibregl-popup maplibregl-popup-anchor-${anchor} abc` }
        vm.$slots.default = [vm.$createElement('p', 'slot')]
        for (let k of ['resize', 'resizing-change']) vm.$on(k, (v) => log.push([k, v]))
        vm.$mount()
        let dp = box.dps[box.dps.length - 1]
        let ev = (x, y) => ({ clientX: x, clientY: y, pointerType: 'mouse' })
        let error0 = console.error
        return {
            vm,
            log,
            dp,
            handles: () => findAll(vm.tree, (v) => v.ref === 'handles'),
            size: () => [vm.$el.style.width, vm.$el.style.height],
            press: (dir) => {
                let e = { target: vm.$refs.handles.find((h) => h.dir === dir) }
                assert.equal(!!dp.opt.canPress(e), true, dir)
                dp.hs.press({ ...ev(500, 300), event: e })
            },
            drag: (dx, dy) => dp.hs.drag(ev(500 + dx, 300 + dy)),
            free: (reason = 'up') => dp.hs.free({ pointerType: 'mouse', reason, event: {} }),
            async set(o) {
                console.error = () => {} //逕自改 prop 之提示, 非受測行為
                try {
                    Object.assign(vm, o)
                    await Vue.nextTick()
                }
                finally {
                    console.error = error0
                }
            },
        }
    }

    it('CR1 畫面: resizable 為 false 時無樣式、無把手; 為 true 時依固定次序列出 resizeModes 所列之把手', async function() {
        let h = mount({ resizable: false })
        assert.deepEqual([h.vm.$el.style, h.handles(), h.vm.tree.tag, h.vm.tree.text], [{}, [], 'div', 'slot']) //J-root
        await h.set({ resizable: true })
        assert.deepEqual(h.vm.$el.style, { 'position': 'relative', 'width': '320px', 'height': '220px', 'box-sizing': 'border-box' })
        assert.deepEqual(h.handles().map((v) => [v.cls, v.attrs['data-dir']]), DIRS.map((d) => [['rpf-handle', d], d])) //J-root
        assert.deepEqual([h.vm.tree.tag, h.vm.tree.text], ['div', 'slot'])
        await h.set({ resizable: false })
        assert.deepEqual([h.vm.$el.style, h.handles(), h.log], [{}, [], []]) //J-root
        let modes = (resizeModes) => mount({ resizeModes }).handles().map((v) => v.attrs['data-dir'])
        assert.deepEqual([modes(['right', 'top', 'right', 'abc', '']), modes([])], [['top', 'right'], []]) //J-root
    })

    it('CR2 把手之 mousedown 不外傳且取消預設動作(避免選取文字)', function() {
        for (let v of mount().handles()) {
            let calls = []
            v.on.mousedown({ preventDefault: () => calls.push('prevent'), stopPropagation: () => calls.push('stop') })
            assert.deepEqual(calls, ['prevent', 'stop'], v.attrs['data-dir'])
        }
    })

    it('CR3 只有自身之把手可起手; 監聽綁在根元素且只綁一次, 不取消觸控捲動', async function() {
        let h = mount({ resizable: false })
        await h.set({ resizable: true })
        assert.deepEqual([box.dps.length, h.dp.ele === h.vm.$el, h.dp.opt.cancelTouchMove], [1, true, false]) //J-press
        for (let target of [h.vm.$el, null, undefined, { getAttribute: () => 'top', dir: 'top' }, mount().vm.$refs.handles[0]]) assert.equal(!!h.dp.opt.canPress({ target }), false) //J-press
        await h.set({ resizable: false })
        assert.equal(!!h.dp.opt.canPress({ target: h.vm.$el }), false) //J-press
    })

    it('CR4 八個把手 × 各錨定方向之尺寸', function() {
        for (let [anchor, gx, gy] of [['bottom', 2, 1], ['top', 2, 1], ['left', 1, 2], ['right', 1, 2], ['top-left', 1, 1], ['bottom-right', 1, 1], ['', 1, 1]]) {
            for (let dir of DIRS) {
                let h = mount({}, anchor)
                h.press(dir)
                h.drag(20, -10)
                h.free()
                let w = 320 + gx * (dir.includes('right') ? 20 : dir.includes('left') ? -20 : 0)
                let ht = 220 + gy * (dir.includes('top') ? 10 : dir.includes('bottom') ? -10 : 0)
                assert.deepEqual(h.size(), [`${w}px`, `${Math.max(ht, 200)}px`], `${anchor} ${dir}`) //J-gain
                assert.deepEqual(h.log, [['resizing-change', true], ['resize', { width: w, height: Math.max(ht, 200) }], ['resizing-change', false]], `${anchor} ${dir}`) //J-ev
            }
        }
    })

    it('CR5 每幀至多寫一次畫面; 放開時最後一幀尚未執行, 尺寸仍為最後者(含回到與起點相同)', async function() {
        let h = mount()
        h.press('right')
        h.drag(5, 0)
        h.drag(10, 0)
        assert.deepEqual([h.size(), frames.size], [['320px', '220px'], 1]) //J-frame
        frame()
        assert.deepEqual([h.size(), frames.size], [['340px', '220px'], 0]) //J-frame
        h.drag(40, 0)
        assert.deepEqual([h.size(), frames.size], [['340px', '220px'], 1])
        frame()
        h.drag(0, 0) //回到起點, 尚未寫入即放開: 提交之值與畫面上次所用者相同, 不會引起重繪
        h.free()
        assert.deepEqual([h.size(), frames.size], [['320px', '220px'], 0]) //J-frame
        await Vue.nextTick()
        assert.deepEqual(h.size(), ['320px', '220px'])
    })

    it('CR6 四種結束原因之處置相同', function() {
        for (let reason of ['up', 'cancel', 'buttonsLost', 'takeover']) {
            let h = mount()
            h.press('bottom-right')
            h.drag(30, 40)
            h.free(reason)
            assert.deepEqual([h.size(), h.log, frames.size], [['380px', '260px'], [['resizing-change', true], ['resize', { width: 380, height: 260 }], ['resizing-change', false]], 0], reason) //J-ev
            h.drag(90, 90) //結束後之移動無作用
            frame()
            assert.deepEqual([h.size(), h.log.length], [['380px', '260px'], 3], reason)
        }
    })

    it('CR7 尺寸可為 0(最小值為 0 時)而不退回初始值; 起點為前次之結果', async function() {
        let h = mount({ minWidth: 0, minHeight: 0 }, '')
        h.press('bottom-right')
        h.drag(-400, -400)
        h.free()
        await Vue.nextTick()
        assert.deepEqual([h.size(), h.log[1]], [['0px', '0px'], ['resize', { width: 0, height: 0 }]]) //J-gain
        h.press('right')
        h.drag(50, 0)
        h.free()
        assert.deepEqual(h.size(), ['50px', '0px']) //J-gain
        await h.set({ width: 999, height: 999 }) //已調整者不隨初始值改變
        assert.deepEqual(h.size(), ['50px', '0px'])
    })

    it('CR8 拖曳途中重繪, 畫面為當下尺寸; 放開後再重繪亦然; 途中改變之最小值隨即生效', async function() {
        for (let dir of DIRS) {
            let h = mount()
            let sg = [dir.includes('left') ? -1 : dir.includes('right') ? 1 : 0, dir.includes('top') ? -1 : dir.includes('bottom') ? 1 : 0]
            let size = (d) => [`${320 + 2 * d * Math.abs(sg[0])}px`, `${220 + d * Math.abs(sg[1])}px`]
            h.press(dir)
            h.drag(50 * sg[0], 50 * sg[1])
            frame()
            h.vm.$forceUpdate()
            await Vue.nextTick()
            assert.deepEqual(h.size(), size(50), dir) //J-now
            h.drag(60 * sg[0], 60 * sg[1])
            await h.set({ minWidth: 201 })
            h.vm.$forceUpdate() //該幀尚未執行
            await Vue.nextTick()
            assert.deepEqual([h.size(), frames.size], [size(60), 1], dir) //J-now
            h.free()
            await Vue.nextTick()
            h.vm.$forceUpdate()
            await Vue.nextTick()
            assert.deepEqual([h.size(), h.log.length], [size(60), 3], dir) //J-now
        }
        let h = mount()
        h.press('right')
        await h.set({ minWidth: 500 })
        h.drag(10, 0)
        h.free()
        assert.deepEqual(h.size(), ['500px', '220px'])
    })

    it('CR9 拖曳中銷毀: 移除監聽、取消該幀、補發結束一次; 未在拖曳者與未掛載者不發', function() {
        let h = mount()
        h.press('right')
        h.drag(10, 0)
        h.vm.$destroy()
        assert.deepEqual([h.log, frames.size, h.dp.cleared], [[['resizing-change', true], ['resizing-change', false]], 0, true]) //J-off
        let h2 = mount()
        h2.press('right')
        h2.free()
        h2.vm.$destroy()
        assert.deepEqual([h2.log.length, h2.dp.cleared], [3, true]) //J-off
        let vm = new Comp({ propsData: { resizable: true } })
        assert.doesNotThrow(() => vm.$destroy())
    })

    it('CR10 拖曳途中關閉縮放: 提交尺寸並發出結束, 其後之影格、移動、放開無作用; 再開啟後尺寸保留且可拖', async function() {
        let h = mount()
        h.press('right')
        h.drag(30, 0)
        let left = [...frames.values()]
        await h.set({ resizable: false })
        assert.deepEqual([h.log, h.vm.$el.style, frames.size, !!h.dp.cleared], [[['resizing-change', true], ['resize', { width: 380, height: 220 }], ['resizing-change', false]], {}, 0, false]) //J-ev、J-off
        left.forEach((f) => f()) //已排入而仍被執行者
        h.drag(90, 0)
        frame()
        h.free()
        assert.deepEqual([h.log.length, h.vm.$el.style], [3, {}]) //J-off
        await h.set({ resizable: true })
        assert.deepEqual(h.size(), ['380px', '220px'])
        h.press('right')
        h.drag(10, 0)
        h.free()
        assert.deepEqual([h.size(), h.log.length], [['400px', '220px'], 6]) //J-off
        await h.set({ resizable: false }) //未在拖曳時關閉者不發事件
        assert.equal(h.log.length, 6)
    })

    it('CR12 resizeModes 須為陣列, 給字串者由 Vue 提示', function() {
        let warnsOf = (resizeModes) => {
            let msgs = []
            let warn0 = Vue.config.warnHandler
            Vue.config.warnHandler = (msg) => msgs.push(msg)
            try {
                mount({ resizeModes })
            }
            finally {
                Vue.config.warnHandler = warn0
            }
            return msgs
        }
        assert.deepEqual(warnsOf(['top', 'left']), [])
        let msgs = warnsOf('top-left')
        assert.equal(msgs.length, 1)
        assert.match(msgs[0], /Invalid prop: type check failed for prop "resizeModes"\. Expected Array/)
    })

    it('CR11 拖曳後不蓋掉 Vue 之內建渲染函數', function() {
        let h = mount()
        h.press('top-left')
        h.drag(1, 1)
        frame()
        h.free()
        assert.deepEqual(['_s', '_n', '_l', '_t', '_e', '_v', '_b', '_o', '_q', '_i', '_m', '_f', '_k', '_u', '_g', '_d', '_p'].filter((k) => Object.prototype.hasOwnProperty.call(h.vm, k)), [])
    })

})
