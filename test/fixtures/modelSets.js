// 三維模型 e2e 之頁內工具(瀏覽器端): 合成網格、掛載元件、讀取畫面。
// e2e-model 以 addScriptTag 載入於範例頁, modelSets.html(file://) 以 script 標籤載入; 函數集中於 window.__m
/* eslint-env browser */
(() => {
    const R = 6371008.8
    const RAD = Math.PI / 180
    let T = window.__m = { ev: [], errs: [], logs: [], clicks: [], calls: 0, vm: null, parent: null }

    window.addEventListener('error', (e) => T.errs.push(`error ${e.message}`))
    window.addEventListener('unhandledrejection', (e) => T.errs.push(`rejection ${(e.reason && e.reason.message) || e.reason}`))
    for (let k of ['warn', 'error']) {
        let f = console[k]
        console[k] = (...a) => {
            T.logs.push(a.map((v) => (v && v.message) || String(v)).join(' '))
            f.apply(console, a)
        }
    }

    T.sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
    //原點東 e、北 n 公尺處之 [緯度, 經度](WGS84 橢球, 一階)
    T.toLatLng = ([lat, lng], e, n) => {
        let e2 = 0.00669438
        let w = 1 - e2 * Math.sin(lat * RAD) ** 2
        return [lat + n * w ** 1.5 / (6378137 * (1 - e2)) / RAD, lng + e * Math.sqrt(w) / (6378137 * Math.cos(lat * RAD)) / RAD]
    }
    //等條件成立, 逾時即拋錯並附當下之值
    T.until = async (fun, label, ms = 10000) => {
        let t = performance.now()
        while (true) {
            let r = await fun()
            if (r) return r
            if (performance.now() - t > ms) throw new Error(`等不到: ${label}`)
            await T.sleep(20)
        }
    }

    //方塊: 中心在(cx, cy), 半寬 half, 高程 z0～z1; 各面 n*n 格, 各面自外側看為逆時針; 頂面與底面之切法相同, 上下相疊者為共用界面
    T.box = (z0, z1, half, { n = 4, cx = 0, cy = 0 } = {}) => {
        let position = []
        let normal = []
        let index = []
        let add = (o, a, b, nm) => {
            let s = position.length / 3
            for (let j = 0; j <= n; j++) {
                for (let i = 0; i <= n; i++) {
                    position.push(...o.map((v, c) => v + a[c] * i / n + b[c] * j / n)); normal.push(...nm)
                }
            }
            for (let j = 0; j < n; j++) {
                for (let i = 0; i < n; i++) {
                    let q = s + j * (n + 1) + i
                    index.push(q, q + 1, q + n + 2, q, q + n + 2, q + n + 1)
                }
            }
        }
        let [x0, x1, y0, y1] = [cx - half, cx + half, cy - half, cy + half]
        let w = 2 * half
        let h = z1 - z0
        add([x0, y0, z1], [w, 0, 0], [0, w, 0], [0, 0, 1])
        add([x0, y0, z0], [0, w, 0], [w, 0, 0], [0, 0, -1])
        add([x0, y0, z0], [w, 0, 0], [0, 0, h], [0, -1, 0])
        add([x1, y1, z0], [-w, 0, 0], [0, 0, h], [0, 1, 0])
        add([x1, y0, z0], [0, w, 0], [0, 0, h], [1, 0, 0])
        add([x0, y1, z0], [0, -w, 0], [0, 0, h], [-1, 0, 0])
        return { position: Float32Array.from(position), normal: Float32Array.from(normal), index: Uint32Array.from(index) }
    }
    //上紅(A, -100～0)下藍(B, -200～-100)之兩層, 共用界面
    T.two = (half = 400, n = 4) => () => {
        T.calls++
        return { parts: [{ key: 'A', color: '#ff0000' }, { key: 'B', color: '#0000ff' }], meshs: [T.box(-100, 0, half, { n }), T.box(-200, -100, half, { n })] }
    }
    T.one = (color, half = 400) => () => ({ parts: [{ key: color, color }], meshs: [T.box(-10, 0, half)] })
    T.genSet = (o = {}) => ({ key: 'g', title: '模型', visible: true, origin: [23.93, 120.92], scaleZ: 1, lift: 0, parts: { A: { visible: true, opacity: 1 }, B: { visible: true, opacity: 1 } }, getModel: T.two(), ...o })
    T.genOpt = (o = {}) => ({
        center: [23.93, 120.92],
        zoom: 15,
        projection: 'mercator',
        maxPitch: 85,
        antialias: false,
        displayOrderByType: true,
        panelBaseMaps: { baseMaps: [], terrainMap: {} },
        pointSets: [],
        polygonSets: [],
        imageSets: [],
        modelEngine: T.engine,
        modelSetsClick: ({ part, kmodelSet }) => T.clicks.push(`${part}/${kmodelSet}`),
        modelSets: [T.genSet()],
        ...o,
    })

    //掛載一個元件於頁面左上(蓋住其他內容); slot 為地圖建不起來時之插槽(h, 引數) => VNode
    T.mount = (opt, { slot = null, left = 0 } = {}) => {
        let host = document.createElement('div')
        host.className = 'e2eModelHost'
        host.style.cssText = `position:fixed;left:${left}px;top:0;width:800px;height:500px;z-index:${left ? 99998 : 99999};background:#fff`
        document.body.appendChild(host)
        let el = document.createElement('div')
        host.appendChild(el)
        let r = { host }
        r.parent = T.parent = new T.Vue({
            data: { opt, on: true },
            render(h) {
                let on = { 'loading': (v) => T.ev.push(`loading:${v}`), 'map-error': (v) => T.ev.push({ ...v }) }
                let scopedSlots = slot ? { 'map-error': (v) => slot(h, v) } : {}
                return h('div', this.on ? [h(T.Cmp, { ref: 'wm', props: { opt: this.opt }, style: { width: '800px', height: '500px' }, scopedSlots, on })] : [])
            },
        }).$mount(el)
        r.vm = T.vm = r.parent.$refs.wm
        return r
    }
    T.map = () => T.vm.getMapObject()
    T.state = () => (T.vm.modelLayer ? T.vm.modelLayer.getState() : { num: 0 })
    T.waitMap = () => T.until(() => T.vm.mapLoaded, '地圖載入')
    //元件已採用之首個模型是否為該 key(改 opt 後於防抖之後才採用)
    T.isNow = (key) => !!T.vm.modelSets && !!T.vm.modelSets[0] && T.vm.modelSets[0].key === key

    //重繪一次並讀取該格之全部像素
    T.grab = () => new Promise((resolve) => {
        let map = T.map()
        map.once('render', () => {
            let gl = map.getCanvas().getContext('webgl2')
            let { width: w, height: h } = gl.canvas
            let b = new Uint8Array(w * h * 4)
            gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, b)
            resolve({ w, h, b })
        })
        map.triggerRepaint()
    })
    T.at = (g, x, y) => {
        let i = ((g.h - 1 - Math.round(y)) * g.w + Math.round(x)) * 4
        return [g.b[i], g.b[i + 1], g.b[i + 2]]
    }
    T.color = async (x = 400, y = 250) => T.at(await T.grab(), x, y)
    //主色: 紅、綠、藍、黃, 其餘為空字串
    T.hue = ([r, g, b]) => (b > 100 && r < 90 && g < 90 ? 'blue' : b >= 90 ? '' : r > 100 && g < 90 ? 'red' : g > 100 && r < 90 ? 'green' : r > 100 && g > 100 ? 'yellow' : '')
    //等模型中央為某主色('' 為沒有模型)
    T.waitHue = (hue, x, y) => T.until(async () => T.hue(await T.color(x, y)) === hue, `(${x}, ${y}) 之顏色為 ${hue || '底色'}`)
    //(x, y) 附近 r 像素內某主色之像素重心
    T.centroid = (g, x, y, r, hue) => {
        let n = 0
        let sx = 0
        let sy = 0
        for (let j = Math.ceil(y - r); j <= y + r; j++) {
            for (let i = Math.ceil(x - r); i <= x + r; i++) {
                if (i < 0 || j < 0 || i >= g.w || j >= g.h || T.hue(T.at(g, i, j)) !== hue) continue
                n++; sx += i + 0.5; sy += j + 0.5
            }
        }
        return n === 0 ? null : { n, x: sx / n, y: sy / n }
    }

    /**
     * 模型與同經緯度之點標記之位置差: 畫面上五處各放一組三個方塊(原點, 向東、向北各 25px 之公尺數), 並以 pointSets 於其經緯度放標記
     * @returns {Object} { n, max, picks, dist }: 比對數、像素重心之最大差(px)、點選不符者、點選位置之最大差(px)
     */
    T.align = async ({ zoom, pitch, bearing = 0, ys = [170, 330] }) => {
        let map = T.map()
        map.jumpTo({ center: [121, 24], zoom, pitch, bearing })
        let mpp = 2 * Math.PI * R / 512 / 2 ** zoom
        let hues = ['red', 'green', 'yellow']
        let sets = []
        let pts = []
        for (let [x, y] of [[300, ys[0]], [500, ys[0]], [400, 250], [300, ys[1]], [500, ys[1]]]) {
            let { lat, lng } = map.unproject([x, y])
            let m = mpp * Math.cos(lat * RAD)
            let ds = [[0, 0], [25 * m, 0], [0, 25 * m]]
            sets.push({ key: `${zoom}-${pitch}-${sets.length}`, origin: [lat, lng], m, getModel: () => ({ parts: ds.map((v, i) => ({ key: hues[i], color: ['#f00', '#0f0', '#ff0'][i] })), meshs: ds.map(([cx, cy]) => T.box(-m * 0.01, 0, 5 * m, { n: 1, cx, cy })) }) })
            ds.forEach(([e, n]) => pts.push({ latLng: T.toLatLng([lat, lng], e, n) }))
        }
        let { opt } = T.parent
        opt.modelSets = sets
        opt.pointSets = [{ title: sets[0].key, type: 'circle', size: 3, fillColor: '#0000ff', lineWidth: 0, points: pts }]
        let lids = () => map.getLayersOrder().filter((v) => v.indexOf('point-') === 0)
        await T.until(async () => {
            if (!T.isNow(sets[0].key) || T.vm.pointSets[0].title !== sets[0].key || lids().length === 0) return false
            await T.grab()
            return T.state().num === 180 //五組各三個方塊, 每個 12 個三角形
        }, `層級 ${zoom} 之模型`)
        lids().forEach((v) => map.setLayoutProperty(v, 'visibility', 'visible')) //前一次結束時為隱藏, 隱藏者不載入新標記
        await new Promise((resolve) => {
            map.once('idle', resolve); map.triggerRepaint()
        })
        //標記在模型之上, 故分兩格各只顯示其一
        let show = (b) => {
            lids().forEach((v) => map.setLayoutProperty(v, 'visibility', b ? 'visible' : 'none'))
            map.setLayoutProperty('model-agg', 'visibility', b ? 'none' : 'visible')
        }
        show(true)
        let gp = await T.grab()
        show(false)
        let gm = await T.grab()
        let r = { n: 0, max: 0, picks: 0, dist: 0 }
        pts.forEach((v, i) => {
            let q = map.project([v.latLng[1], v.latLng[0]])
            let a = T.centroid(gp, q.x, q.y, 5, 'blue')
            let b = T.centroid(gm, q.x, q.y, 12, hues[i % 3])
            if (a && b) {
                r.n++
                r.max = Math.max(r.max, Math.hypot(a.x - b.x, a.y - b.y))
            }
            let k = Math.floor(i / 3)
            let hit = T.vm.pickModel(q)
            if (!hit || hit.part !== hues[i % 3] || hit.kmodelSet !== k) {
                r.picks++
                return
            }
            let [e, n] = [[0, 0], [25, 0], [0, 25]][i % 3]
            r.dist = Math.max(r.dist, Math.hypot(hit.point[0] / sets[k].m - e, hit.point[1] / sets[k].m - n))
        })
        return r
    }

    //計數現存之繪圖物件(建立減刪除)
    T.countGl = () => {
        let live = 0
        let p = WebGL2RenderingContext.prototype
        for (let k of ['Buffer', 'Texture', 'Program', 'Shader', 'VertexArray', 'Framebuffer', 'Renderbuffer']) {
            let [c, d] = [p[`create${k}`], p[`delete${k}`]]
            let own = new WeakSet()
            p[`create${k}`] = function(...a) {
                let r = c.apply(this, a)
                if (r) {
                    own.add(r); live++
                }
                return r
            }
            p[`delete${k}`] = function(o) {
                if (o && own.delete(o)) live--
                return d.call(this, o)
            }
        }
        return () => live
    }
    //計數現存之本套件執行緒(網址不帶 # 之 Blob); body 為建立當下之處置, 回傳非 undefined 者取代之
    T.countWorkers = (onMake = () => {}) => {
        let W = window.Worker
        let r = { made: 0, live: 0 }
        window.Worker = class extends W {
            constructor(url, ...a) {
                let own = String(url).indexOf('blob:') === 0 && String(url).indexOf('#') < 0 && a.length === 0
                super(own ? onMake() || url : url, ...a)
                this.own = own
                if (own) {
                    r.made++; r.live++
                }
            }

            terminate() {
                if (this.own) {
                    this.own = false; r.live--
                }
                super.terminate()
            }
        }
        r.restore = () => {
            window.Worker = W
        }
        return r
    }
})()
