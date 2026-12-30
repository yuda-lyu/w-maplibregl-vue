// unit: 比例尺之距離與色條寬(src/js/scaleBar.mjs; 規則帳本 R15)
//
// 規則(以下 J-xxx 代稱; 每條斷言註解標明對應):
//   J-true  文字為色條實寬對應之實際地面距離: 距離 / 每像素公尺 = 色條寬(512px 世界: mpp = 78271.51696 × cos(緯度) / 2^zoom)
//   J-nice  距離為色條上限寬(80px)內最大之整齊距離(1、2、3、5 × 10^n 公尺)
//   J-max   色條寬不超過 80px, 且大於 40px(相鄰整齊距離之比不超過 2)
//   J-lat   緯度 0 為有效值; 非有限數字或超出 ±90 才回退預設緯度 23.5
//   J-text  1000 m 以上以 km(必為 1 以上整數), 其餘以 m(必小於 1000); 小於 1 m 以固定小數位表示, 不出現科學記號
//   J-edge  極端輸入(緯度 ±90、層級極大極小、非數字)仍得有限之文字與 (40, 80] px 之色條寬
//   J-meas  給量測函數者, 色條兩端之實際地面距離即為文字所示(容差 1%); 量不到者以公式計算
//   J-comp  元件之比例尺以地圖實測為準, 於中心、層級更新與切換投影時重算; 地圖未就緒, 或仍在移動而未到達所設位姿者以公式計算
//
// 純函式與元件之計算屬性(假地圖); 畫面行為(色條實寬、box-sizing、與地圖實際距離之比值)見 e2e-zoomrange E2E-Z16/Z16b/Z16c/Z16d、e2e-runtime E2E-005。
import assert from 'assert'
import { computeScaleBar, measureRow, niceDistance } from '../src/js/scaleBar.mjs'
import { loadMountOpt } from './tools/mountOpt.mjs'
import { guardNet } from './tools/nodeNetGuard.mjs'

//獨立於被測碼之每像素公尺(J-true 之依據)
let mppOf = (lat, zoom) => 78271.51696 * Math.cos(lat * Math.PI / 180) / Math.pow(2, zoom)
let LATS = [0, 23.82, 24.7, 25, 60, -33]
let zoomsAll = () => {
    let a = []
    for (let z = 0; z <= 24; z += 0.25) a.push(z)
    return a
}
//距離之首位有效數字(字串, 免浮點): 0.3 → '3', 5000 → '5'
let headOf = (meters) => meters.toExponential().split('e')[0]

describe('unit-scaleBar', function() {

    it('U56 6 個緯度 × 縮放 0~24 每 0.25 級: 文字恆與色條相符(J-true)、距離為整齊值(J-nice)、色條寬 (40, 80] px(J-max)', function() {
        let n = 0
        for (let lat of LATS) {
            for (let zoom of zoomsAll()) {
                let r = computeScaleBar(lat, zoom)
                let mpp = mppOf(lat, zoom)
                let tag = `lat ${lat}, zoom ${zoom}`
                //J-true: 色條寬 = 距離 / 每像素公尺
                assert.ok(Math.abs(r.meters / mpp - r.width) < 1e-6 * Math.max(1, r.width), `${tag} 色條寬與距離相符(寬 ${r.width}, 距離 ${r.meters}, mpp ${mpp})`)
                //J-max: 不超過上限, 且大於上限之 1/2
                assert.ok(r.width <= 80 + 1e-9, `${tag} 不超過 80 px(實得 ${r.width})`)
                assert.ok(r.width > 40 - 1e-9, `${tag} 大於 40 px(實得 ${r.width})`)
                //J-nice: 首位有效數字為 1、2、3、5 且僅一位有效數字
                assert.ok(['1', '2', '3', '5'].includes(headOf(r.meters)), `${tag} 整齊距離(實得 ${r.meters})`)
                //J-nice: 為上限內最大者, 即再大一級整齊距離必超過 80 px
                let nextOf = { 1: 2, 2: 3, 3: 5, 5: 10 }[headOf(r.meters)] * r.meters / Number(headOf(r.meters))
                assert.ok(nextOf / mpp > 80 - 1e-9, `${tag} 應為 80 px 內最大之整齊距離(次一級 ${nextOf} m 為 ${nextOf / mpp} px)`)
                n++
            }
        }
        assert.strictEqual(n, 6 * 97, '涵蓋 6 個緯度 × 97 個層級')
    })

    it('U57 文字與單位(J-text): 各整齊值之 km / m / 小於 1 m 表示, 且全網格不出現「0.5 km」「1000 m」「科學記號」', function() {
        //以手算期望值(80px 距離 → 整齊距離): 5 → 5、3 → 3、2 → 2、1 → 1 各至少一例
        assert.strictEqual(computeScaleBar(0, 10).text, '5 km') //80px 為 6114.9 m
        assert.strictEqual(computeScaleBar(0, 12).text, '1 km') //1528.7 m, 修前顯示 2 km
        assert.strictEqual(computeScaleBar(24.7, 12).text, '1 km') //1387 m, 修前顯示 1 km 而色條實為 1422 m
        assert.strictEqual(computeScaleBar(23.82, 7).text, '30 km') //44.8 km
        assert.strictEqual(computeScaleBar(24.7, 8).text, '20 km') //22.2 km
        assert.strictEqual(computeScaleBar(25, 16).text, '50 m') //86.6 m
        assert.strictEqual(computeScaleBar(60, 3).text, '300 km') //391 km
        assert.strictEqual(computeScaleBar(60, 22).text, '0.5 m') //0.7465 m
        assert.strictEqual(computeScaleBar(0, 0).text, '5000 km') //6262 km
        //恰為整齊值之邊界: 500 m 以 m、1000 m 以 km
        assert.strictEqual(niceDistance(500).meters, 500)
        assert.strictEqual(niceDistance(999.9).meters, 500)
        assert.strictEqual(niceDistance(1000).meters, 1000)

        for (let lat of [...LATS, 89.9, 0.001]) {
            for (let zoom of zoomsAll()) {
                let { text, meters } = computeScaleBar(lat, zoom)
                let tag = `lat ${lat}, zoom ${zoom} → 「${text}」`
                let m = text.match(/^(\d+(?:\.\d+)?) (km|m)$/)
                assert.ok(m, `${tag} 格式`)
                let v = Number(m[1])
                if (m[2] === 'km') {
                    assert.ok(Number.isInteger(v) && v >= 1, `${tag} km 須為 1 以上整數`)
                    assert.strictEqual(v * 1000, meters, `${tag} km 值與距離一致`)
                }
                else {
                    assert.ok(v < 1000, `${tag} m 須小於 1000`)
                    assert.strictEqual(v, meters, `${tag} m 值與距離一致`)
                    if (v < 1) assert.ok(/^0\.\d*[1-9]$/.test(m[1]), `${tag} 小於 1 m 以固定小數位表示, 且不以 0 結尾`)
                    else assert.ok(Number.isInteger(v), `${tag} 1 m 以上為整數`)
                }
                assert.ok(!/e/i.test(text), `${tag} 不得有科學記號`)
            }
        }
    })

    it('U58 緯度(J-lat): 緯度 0 為有效值, 非數字/非有限/超出 ±90 回退 23.5, ±90 內含邊界有效, 南北對稱', function() {
        //緯度 0 之色條寬 5000 / 76.44 = 65.41 px; 回退 23.5 度為 71.3 px, 兩者可鑑別
        let w0 = computeScaleBar(0, 10).width
        assert.ok(Math.abs(w0 - 65.41) < 0.01, `緯度 0 之色條寬(實得 ${w0})`)
        let wDef = computeScaleBar(23.5, 10).width
        assert.ok(Math.abs(wDef - 5000 / mppOf(23.5, 10)) < 1e-6, `緯度 23.5 之色條寬(實得 ${wDef})`)
        assert.ok(Math.abs(w0 - wDef) > 5, '緯度 0 與回退 23.5 之色條寬應可區分')
        for (let bad of [undefined, null, 'x', '24.7', NaN, Infinity, -Infinity, 90.0001, -91, 1e9, {}, []]) {
            let r = computeScaleBar(bad, 10)
            assert.strictEqual(r.width, wDef, `緯度 ${String(bad)} 應回退 23.5`)
            assert.strictEqual(r.text, '5 km')
        }
        assert.strictEqual(computeScaleBar(25, 14).width, computeScaleBar(-25, 14).width, '南北對稱')
        assert.ok(Number.isFinite(computeScaleBar(90, 10).width) && Number.isFinite(computeScaleBar(-90, 10).width), '±90 為有效緯度')
    })

    it('U59 恰為 10 的次方(Math.log10 浮點誤差): 上限恰為 10^k 時得 1 × 10^k, 略小於時得 5 × 10^(k-1), 2、3、5 × 10^k 邊界亦然', function() {
        for (let k = -12; k <= 9; k++) {
            let p = Number('1e' + k)
            let at = niceDistance(p)
            assert.strictEqual(at.meters, p, `上限恰為 1e${k} 應得 1e${k}(實得 ${at.meters})`)
            assert.strictEqual(at.exp, k)
            //略小於 10^k(減 1e-12 相對量): 首位 9.99.. → 5 × 10^(k-1)
            let below = niceDistance(p * (1 - 1e-12))
            assert.strictEqual(below.meters, Number('5e' + (k - 1)), `上限略小於 1e${k} 應得 5e${k - 1}(實得 ${below.meters})`)
            //略大於 10^k: 仍為 1 × 10^k
            assert.strictEqual(niceDistance(p * (1 + 1e-12)).meters, p, `上限略大於 1e${k} 應得 1e${k}`)
            //2、3、5 × 10^k 恰為邊界
            for (let h of [2, 3, 5]) {
                let v = Number(h + 'e' + k)
                assert.strictEqual(niceDistance(v).meters, v, `上限恰為 ${v} 應得 ${v}`)
                assert.ok(niceDistance(v * (1 - 1e-12)).meters < v, `上限略小於 ${v} 應降一級`)
            }
        }
        //小於 1 的 10 的次方(不依賴引擎之 Math.log10 是否精確)
        assert.strictEqual(niceDistance(0.001).meters, 0.001)
        assert.strictEqual(niceDistance(1e-7).meters, 1e-7)
    })

    it('U60 極端輸入(J-edge): 緯度 ±90、層級極大極小、非數字仍得有限之文字與 (40, 80] px 色條寬', function() {
        let cases = [
            [90, 24], [-90, 24], [89.9999, 40], [90, -10], [0, -10], [0, 40], [0, 1e6], [0, -1e6],
            [0, NaN], [0, Infinity], [0, -Infinity], [0, undefined], [0, null], [0, '7'], [NaN, NaN], [undefined, undefined],
        ]
        for (let [lat, zoom] of cases) {
            let r = computeScaleBar(lat, zoom)
            let tag = `lat ${lat}, zoom ${zoom} → 「${r.text}」`
            assert.ok(Number.isFinite(r.meters) && r.meters > 0, `${tag} 距離為有限正數`)
            assert.ok(Number.isFinite(r.width) && r.width > 40 - 1e-9 && r.width <= 80 + 1e-9, `${tag} 色條寬(實得 ${r.width})`)
            assert.ok(/^\d+(\.\d+)? (km|m)$/.test(r.text), `${tag} 格式`)
            assert.ok(!/e|NaN|Infinity/i.test(r.text), `${tag} 無科學記號/NaN/Infinity`)
        }
        //非有限層級回退預設層級 7(同元件 data 預設)
        assert.deepStrictEqual(computeScaleBar(25, NaN), computeScaleBar(25, 7))
        assert.deepStrictEqual(computeScaleBar(25, undefined), computeScaleBar(25, 7))
    })

    it('U93 給量測函數者以實際距離計(J-meas): 每像素距離隨寬度增長時文字與色條仍相符, 量不到者以公式計算', function() {
        let mpp = mppOf(0, 0)
        //離中心愈遠每像素距離愈長者(形如地球投影於低層級): 寬 w px 之距離 = mpp × w × (1 + k × (w / 80)^2); k 取 0.06(層級 0 之實際量級)
        for (let k of [0, 0.02, 0.06]) {
            for (let zoom of zoomsAll().filter((v) => v <= 5)) {
                let of = (w) => mppOf(0, zoom) * w * (1 + k * (w / 80) ** 2)
                let r = computeScaleBar(0, zoom, of)
                let tag = `k ${k}, zoom ${zoom}`
                assert.ok(Math.abs(of(r.width) / r.meters - 1) < 0.01, `${tag} 色條兩端之實際距離為文字所示(實得 ${of(r.width)} 對 ${r.meters})`) //J-meas(容差 1%)
                assert.ok(r.width > 40 - 1e-9 && r.width <= 80, `${tag} 色條寬(實得 ${r.width})`) //J-max
                assert.strictEqual(r.meters, niceDistance(of(80)).meters, `${tag} 為 80px 內最大之整齊距離`) //J-nice
            }
        }
        //先量 80px 定整齊距離, 再以所得之寬量一次(R15 第 1 點)
        let asked = []
        let far = (w) => {
            asked.push(w)
            return mpp * w * (1 + 0.06 * (w / 80) ** 2)
        }
        let r0 = computeScaleBar(0, 0, far)
        assert.strictEqual(asked.length, 2)
        assert.ok(asked[0] === 80 && Math.abs(asked[1] - 80 * r0.meters / far(80)) < 1e-9, `量測之寬(實得 ${asked})`)
        //與公式不同之結果須來自量測: 80px 之距離為公式之 1.2 倍者, 距離與色條寬皆依量測
        let r = computeScaleBar(0, 0, (w) => mpp * w * 1.2)
        assert.deepStrictEqual([r.meters, r.text], [5000e3, '5000 km'])
        assert.ok(Math.abs(r.width - 5000e3 / (mpp * 1.2)) < 1e-6, `色條寬(實得 ${r.width})`)
        //量不到者(回 null)同未給
        for (let zoom of [0, 7, 22]) assert.deepStrictEqual(computeScaleBar(24, zoom, () => null), computeScaleBar(24, zoom))
        //只有修正色條寬時量不到者, 該次以公式計: 仍為有限之寬度且不超過 80 px
        let n = 0
        let half = computeScaleBar(0, 0, (w) => (n++ === 0 ? mpp * w : null))
        assert.strictEqual(half.width, computeScaleBar(0, 0).width)
    })

    it('U94 修正後之色條寬不超過 80px(J-max): 80px 恰為整齊距離而第二次量得較短者', function() {
        let i = 0
        let r = computeScaleBar(0, 0, () => [1000, 900][i++])
        assert.deepStrictEqual([r.meters, r.width, i], [1000, 80, 2])
    })

    //假地圖: 畫面 x 每 px 對應 0.01 度、中心在經度 121; 地球只有 [x0, x1] 之範圍, 其外之 unproject 回邊緣之點(同引擎於地平線外之行為)
    let genMap = ({ w = 900, h = 600, x0 = -Infinity, x1 = Infinity, terrain = null, zoom = 3, k = 0 } = {}) => {
        let asked = []
        return {
            asked,
            getTerrain: () => terrain,
            getZoom: () => zoom,
            getContainer: () => ({ clientWidth: w, clientHeight: h }),
            unproject: ([x, y]) => {
                asked.push([x, y])
                let xx = Math.min(Math.max(x, x0), x1)
                return { x: xx, distanceTo: (p) => Math.abs(p.x - xx) * 1000 * (1 - k * Math.abs(p.x - xx)) }
            },
            project: (p) => ({ x: p.x, y: h / 2 }),
        }
    }

    it('U95 量測: 於畫面中心列以中心為中點取 5 點, 相鄰各段距離相加', function() {
        let map = genMap()
        assert.strictEqual(measureRow(map, 80), 80000) //measureRow 之函式說明: 4 小段相加
        assert.deepStrictEqual(map.asked, [[410, 300], [430, 300], [450, 300], [470, 300], [490, 300]])
        //兩端直接取距離者為 80 × 1000 × (1 - 0.001 × 80) = 73600; 4 段相加為 80 × 1000 × (1 - 0.001 × 20) = 78400
        assert.ok(Math.abs(measureRow(genMap({ k: 0.001 }), 80) - 78400) < 1e-6)
    })

    it('U96 量測不到者回 null: 端點在地球之外(任一側)、地形開啟而層級 5 以上、地圖未就緒、距離為 0 或非有限數', function() {
        assert.strictEqual(measureRow(genMap({ x0: 409.5, x1: 490.5 }), 80), 80000) //對照: 端點恰在地球上
        for (let range of [{ x1: 480 }, { x0: 420 }, { x0: 440, x1: 460 }, { x1: 489 }]) assert.strictEqual(measureRow(genMap(range), 80), null, JSON.stringify(range))
        //地形開啟: 層級 5 以上不量, 未滿者照量
        let terrain = { source: 't', exaggeration: 1 }
        assert.deepStrictEqual([4.99, 5, 12].map((zoom) => measureRow(genMap({ terrain, zoom }), 80)), [80000, null, null])
        assert.strictEqual(measureRow(genMap({ zoom: 12 }), 80), 80000) //對照: 未開啟地形者各層級皆量
        //未就緒: 沒有地圖、方法拋錯
        let unproject = () => {
            throw new Error('not ready')
        }
        for (let map of [null, undefined, {}, { ...genMap(), unproject }, { ...genMap(), project: () => null }]) assert.strictEqual(measureRow(map, 80), null)
        //距離無效
        for (let d of [0, NaN, Infinity]) assert.strictEqual(measureRow({ ...genMap(), unproject: ([x]) => ({ x, distanceTo: () => d }) }, 80), null, String(d))
        assert.strictEqual(measureRow({ ...genMap(), unproject: ([x]) => ({ x, distanceTo: () => 0.125 }) }, 80), 0.5) //對照: 不足 1 公尺者有效
    })

    it('U61 Math.log10 偏小(其他引擎可能): 以 Math.log(x) / Math.LN10 暫代(Math.log(1000) / Math.LN10 = 2.9999999999999996), 恰為 10 的次方仍得 1 × 10^k', function() {
        //V8 之 Math.log10 於 10 的次方皆精確(U59 於本機走不到修正分支), 故以會偏小的實作暫代以鑑別「比較修正」是否存在
        let orig = Math.log10
        Math.log10 = (x) => Math.log(x) / Math.LN10
        try {
            assert.ok(Math.floor(Math.log10(1000)) === 2, '前提: 暫代之 log10(1000) 偏小(floor 得 2)')
            let bad = 0
            for (let k = -12; k <= 9; k++) {
                let p = Number('1e' + k)
                if (Math.floor(Math.log10(p)) !== k) bad++
                assert.strictEqual(niceDistance(p).meters, p, `上限恰為 1e${k} 應得 1e${k}`)
                assert.strictEqual(niceDistance(p).exp, k, `上限恰為 1e${k} 之指數應為 ${k}`)
            }
            assert.ok(bad > 0, '前提: 暫代之 log10 於至少一個 10 的次方偏小')
        }
        finally {
            Math.log10 = orig
        }
    })

})

describe('unit-scaleBar 元件', function() {

    let guard = null
    let t = null
    let vm = null
    before(async function() {
        guard = guardNet()
        t = await loadMountOpt('unit-scaleBar')
    })
    afterEach(function() {
        if (vm) vm.$destroy() //U97 之假地圖恆為移動中, 不銷毀者狀態追蹤之計時器會一直重排而使行程不結束
        vm = null
        guard.assertNone()
        assert.deepStrictEqual(t.errors, [])
    })
    after(function() {
        t.cleanup()
        guard.undo()
    })

    //使假地圖可量測: 每像素之地面距離為 mpp() 公尺
    let setMpp = (map, mpp) => {
        map.getContainer = () => ({ clientWidth: 900, clientHeight: 600 })
        map.unproject = ([x]) => ({ x, distanceTo: (p) => Math.abs(p.x - x) * mpp() })
        map.project = (p) => ({ x: p.x })
    }
    let baseMaps = [{ name: '甲', url: 'https://a.example/{z}/{x}/{y}.png', visible: true }]

    //兩者相同: 假地圖之距離由座標相減而得, 色條寬帶浮點尾數, 故以 1e-9 px 為限
    let assertBar = (bar, want, msg) => {
        assert.deepStrictEqual([bar.text, bar.meters], [want.text, want.meters], msg)
        assert.ok(Math.abs(bar.width - want.width) < 1e-9, `${msg || ''} 色條寬 ${bar.width} 應為 ${want.width}`)
    }

    it('U97 以地圖實測為準; 中心、層級更新與只切換投影時重算; 未到達所設位姿者以公式計算, 到達後再量', async function() {
        vm = await t.mount({ center: [0, 121], zoom: 6, panelBaseMaps: { baseMaps } })
        let { map } = vm
        assert.deepStrictEqual(vm.scaleBar, computeScaleBar(0, 6)) //J-comp: 無從量測(假地圖沒有 unproject)者為公式
        let mpp = 1000
        setMpp(map, () => mpp)
        let of = (v) => computeScaleBar(0, 6, (w) => w * v)

        //建立地圖後尚未切換過投影者, 中心更新即改為量測
        map.userMove([1, 121], 6)
        assertBar(vm.scaleBar, computeScaleBar(1, 6, (w) => w * 1000)) //J-comp
        mpp = 900
        map.userMove([0, 121], 6)
        assertBar(vm.scaleBar, of(900)) //J-comp

        //只切換投影(中心與層級不變)
        mpp = 1000
        map.fire('projectiontransition')
        assert.strictEqual(vm.scaleBar.text, '50 km')
        assertBar(vm.scaleBar, of(1000)) //J-comp
        mpp = 3000
        map.fire('projectiontransition')
        assert.strictEqual(vm.scaleBar.text, '200 km')
        assertBar(vm.scaleBar, of(3000)) //J-comp

        //層級、中心更新
        mpp = 700
        map.userMove([10, 121], 7)
        assertBar(vm.scaleBar, computeScaleBar(10, 7, (w) => w * 700)) //J-comp
        mpp = 400
        map.userMove([20, 121], 7)
        assertBar(vm.scaleBar, computeScaleBar(20, 7, (w) => w * 400)) //J-comp

        //移動中: 地圖不在 currentCenter、currentZoom 所述之處者為公式, 已在該處者量測
        map.isMoving = () => true
        let at = { zoom: 7, lat: 20, lng: 121 }
        map.getZoom = () => at.zoom
        map.getCenter = () => ({ lat: at.lat, lng: at.lng })
        for (let [k, v] of [['zoom', 6], ['lat', 25], ['lng', 100]]) {
            let v0 = at[k]
            at[k] = v
            vm.projectionTick++
            assert.deepStrictEqual(vm.scaleBar, computeScaleBar(20, 7), k) //J-comp
            at[k] = v0
            vm.projectionTick++
            assertBar(vm.scaleBar, computeScaleBar(20, 7, (w) => w * 400), k) //J-comp
        }
    })

    it('U98 建立地圖之前以公式計算, 不拋錯', async function() {
        vm = await t.mount({ center: [0, 121], zoom: 6, panelBaseMaps: { baseMaps } })
        vm.map = null
        vm.projectionTick++
        assert.deepStrictEqual(vm.scaleBar, computeScaleBar(0, 6)) //J-comp
    })
})
