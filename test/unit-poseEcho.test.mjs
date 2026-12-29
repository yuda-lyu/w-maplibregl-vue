// 父層把元件寫出之位姿取位後寫回(R12-10): 地圖至多再移動一次即靜止, 終值為父層所給者; 使用者操作中寫回之舊值不拉回地圖; 真正不同之位姿照舊移動。
// 相機呼叫以假地圖計數, 不以時間判斷; 真引擎與真滑鼠由 e2e-optsync 驗
import assert from 'assert/strict'
import { createPoseEcho, isPoseNear } from '../src/js/poseEcho.mjs'
import { loadMountOpt } from './tools/mountOpt.mjs'

const NAME = 'poseEcho'
const DIGITS = [0, 1, 2, 3, 4, 5, 6]

//父層取位之方式: (值, 位數) => 所給之值
const CUTS = {
    '四捨五入': (v, n) => Number(v.toFixed(n)),
    '四捨五入(乘除)': (v, n) => Math.round(v * 10 ** n) / 10 ** n,
    '捨去(朝 0)': (v, n) => Math.trunc(v * 10 ** n) / 10 ** n,
    '捨去(朝負)': (v, n) => Math.floor(v * 10 ** n) / 10 ** n,
    '轉字串': (v, n) => v.toFixed(n),
}

//固定種子之亂數
let genRnd = (seed) => () => {
    seed = (seed * 1103515245 + 12345) % 2147483648
    return seed / 2147483648
}

describe('父層把位姿取位後寫回(R12-10)', function() {

    describe('判定(poseEcho)', function() {
        let t = 0
        let make = () => {
            t = 0
            return createPoseEcho({ now: () => t })
        }

        it('isPoseNear: 差在 1e-9 以內為同一位姿, 各分量皆須符合', function() {
            assert.equal(isPoseNear(1, 1 + 1e-9 / 2), true)
            assert.equal(isPoseNear(1, 1 + 2e-9), false)
            assert.equal(isPoseNear([23, 121], [23, 121 - 1e-12]), true)
            assert.equal(isPoseNear([23, 121], [23, 121.1]), false)
            assert.equal(isPoseNear([23, 121], [23.1, 121]), false)
        })

        it('尚未寫出任何位姿者, 所給皆照常移動', function() {
            let e = make()
            assert.equal(e.judge('center', [23, 121], false), 'move')
            assert.equal(e.judge('zoom', 5, true), 'move')
        })

        it('寫回之值第一次到達者移動一次; 其落點與所給不同而再收到同法取位者接受, 位數較多之同法取位亦然', function() {
            let e = make()
            e.sent('zoom', 0.2288)
            assert.equal(e.judge('zoom', 0, false), 'move')
            e.sent('zoom', 0.2288) //受限而落在原處
            e.end()
            assert.equal(e.judge('zoom', 0, false), 'accept')
            assert.equal(e.judge('zoom', 0, false), 'accept') //其他設定變更時再判一次
            let f = make()
            f.sent('center', [23.45678, 121.5])
            assert.equal(f.judge('center', [23.5, 121.5], false), 'move')
            f.sent('center', [23.4321, 121.5]) //落點漂移
            f.end()
            assert.equal(f.judge('center', [23.4, 121.5], false), 'accept')
        })

        it('真正不同之位姿照常移動: 層級加減一級、同位數之他值、與先前位數不符者、取位方式與先前不同者、各分量取位方式不一者', function() {
            for (let to of [12, 14, 13.5]) {
                let e = make()
                e.sent('zoom', 12.6)
                e.judge('zoom', 13, false) //四捨五入
                e.sent('zoom', 13)
                e.end()
                assert.equal(e.judge('zoom', to, false), 'move', String(to))
            }
            let e = make()
            e.sent('zoom', 5.4)
            e.judge('zoom', 5, false)
            e.sent('zoom', 5.4) //下限 5.4
            e.end()
            assert.equal(e.judge('zoom', 5, false), 'accept')
            assert.equal(e.judge('zoom', 6, false), 'move') //此父層係捨去或四捨五入, 6 皆不是由 5.4 而來
            let f = make()
            f.sent('zoom', 5.6)
            f.judge('zoom', 5, false) //捨去
            f.sent('zoom', 5.6)
            f.end()
            assert.equal(f.judge('zoom', 5, false), 'accept')
            assert.equal(f.judge('zoom', 6, false), 'move') //由 5.6 四捨五入可得 6, 而此父層係捨去
            let g = make()
            g.sent('center', [23.4567, 121.4321])
            g.judge('center', [23.457, 121.432], false)
            g.sent('center', [23.4569, 121.4319])
            g.end()
            assert.equal(g.judge('center', [23, 121], false), 'move') //取三位之父層不會由 23.4569 得 23
            let h = make()
            h.sent('center', [23.46, 121.46])
            h.judge('center', [23.5, 121.5], false)
            h.sent('center', [23.46, 121.46])
            h.end()
            assert.equal(h.judge('center', [23.5, 121.4], false), 'move')
        })

        it('捨去之算式因浮點誤差而再少一個單位者(8.87 → 8.86)仍認得; 使用端真正減一個單位而算式不符者不誤認', function() {
            assert.equal(Math.trunc(8.87 * 100) / 100, 8.86)
            let e = make()
            e.sent('zoom', 8.8765)
            e.judge('zoom', 8.87, false)
            e.sent('zoom', 8.87)
            e.end()
            assert.equal(e.judge('zoom', 8.86, false), 'accept')
            let f = make()
            f.sent('zoom', 8.5123)
            f.judge('zoom', 8.51, false)
            f.sent('zoom', 8.51)
            f.end()
            assert.equal(f.judge('zoom', 8.5, false), 'move')
        })

        it('捨去之算式反覆套用四次以內所得者認得(1.16 → 1.12), 第五次所得者照常移動', function() {
            let cut = (v, p, num) => {
                for (let i = 0; i < num; i++) v = Math.trunc(v * p) / p
                return v
            }
            assert.deepEqual([cut(1.16, 100, 4), cut(0.125018, 1e6, 4), cut(0.125018, 1e6, 5)], [1.12, 0.125014, 0.125013])
            let judge = (w, v) => {
                let e = make()
                e.sent('zoom', w)
                return e.judge('zoom', v, true)
            }
            assert.deepEqual([judge(1.16, 1.12), judge(0.125018, 0.125014), judge(0.125018, 0.125013)], ['skip', 'skip', 'move'])
        })

        it('以截取字串捨去者: 一分量恰已在末位而不變、另一分量捨去, 仍認得', function() {
            let e = make()
            e.sent('center', [8.87, 121.4567])
            assert.equal(e.judge('center', [8.87, 121.45], true), 'skip') //8.87 以乘除之算式捨去得 8.86, 截取字串者仍為 8.87
        })

        it('負值之捨去:朝 0 與朝負皆認得', function() {
            //差皆逾半個單位, 不是四捨五入所得
            for (let [w, to] of [[[-23.47, -70.58], [-23.4, -70.5]], [[-23.42, -70.53], [-23.5, -70.6]]]) {
                let e = make()
                e.sent('center', w)
                assert.equal(e.judge('center', to, false), 'move')
                e.sent('center', w)
                e.end()
                assert.equal(e.judge('center', to, false), 'accept', String(to))
            }
        })

        it('父層改變取位之位數或方式: 第一次照常移動, 其後依新之位數與方式認得', function() {
            let e = make()
            e.sent('center', [23.45678, 121.45678])
            e.judge('center', [23.4568, 121.4568], false) //四位
            e.sent('center', [23.4568, 121.4568])
            e.end()
            e.sent('center', [24.56789, 122.56789])
            assert.equal(e.judge('center', [24.6, 122.6], false), 'move') //改取一位
            e.sent('center', [24.5777, 122.5777]) //落點漂移
            e.end()
            assert.equal(e.judge('center', [24.6, 122.6], false), 'accept')
        })

        it('已知為捨去者, 給出末位為 0 之值後仍只認捨去: 四捨五入方能得到之值照常移動', function() {
            let e = make()
            e.sent('center', [-23.456, -70.456])
            e.judge('center', [-23.45, -70.45], false) //朝 0 捨去至兩位
            e.sent('center', [-23.45, -70.45])
            e.end()
            e.sent('center', [-24.5, -71.503])
            assert.equal(e.judge('center', [-24.5, -71.5], false), 'move')
            e.sent('center', [-24.508, -71.508]) //落點漂移
            e.end()
            assert.equal(e.judge('center', [-24.51, -71.51], false), 'move')
            //位數亦不因末位為 0 而減少
            let f = make()
            f.sent('center', [-23.456, -70.456])
            f.judge('center', [-23.45, -70.45], false)
            f.sent('center', [-23.45, -70.45])
            f.end()
            f.sent('center', [-24.5, -71.503])
            assert.equal(f.judge('center', [-24.5, -71.5], false), 'move')
            f.sent('center', [-24.56, -71.53])
            f.end()
            assert.equal(f.judge('center', [-24.5, -71.5], false), 'move')
            let g = make()
            g.sent('center', [23.45678, 121.45678])
            g.judge('center', [23.4568, 121.4568], false)
            g.sent('center', [24.50001, 122.50001])
            g.judge('center', [24.5, 122.5], false)
            t = 99999 //先前者皆已逾 3 秒
            g.sent('center', [24.53, 122.51])
            assert.equal(g.judge('center', [24.5, 122.5], true), 'move')
        })

        it('極接近 0 之位姿(經度、緯度、層級皆可能): 小數位數超過可取位之範圍(100 位)者視為真正不同之位姿, 照常移動', function() {
            for (let to of [1e-101, -1e-200, 5e-324, 1.5e-150]) {
                for (let busy of [false, true]) {
                    //由 0、由 0 附近、由一般位置移至該值
                    for (let w of [0, 1e-12, 0.2288]) {
                        let e = make()
                        e.sent('zoom', w)
                        assert.equal(e.judge('zoom', to, busy), 'move', `${w} ${to} ${busy}`) //R12: 不是取位所得
                        let f = make()
                        f.sent('center', [23.45678, w])
                        assert.equal(f.judge('center', [23.4568, to], busy), 'move', `${w} ${to} ${busy}`)
                    }
                }
            }
        })

        it('以科學記號表示之值(小於 1e-6)取位後寫回者, 各種四捨五入算式之結果皆認得', function() {
            let cases = [
                [1.234567e-7, 1.23e-7, 9],
                [2.675e-7, 2.67e-7, 9], //恰在半位: toFixed 所得
                [2.675e-7, 2.68e-7, 9], //恰在半位: 乘除所得
                [1.45e-7, 1.5e-7, 8], //恰在半位: 只有以字串移位者得此值
                [-1.5e-7, -2e-7, 7],
                [-1.5e-7, -1e-7, 7],
                [1.4e-100, 1e-100, 100], //位數恰為上限者仍認得
            ]
            for (let [w, to] of cases) {
                let e = make()
                e.sent('center', [w, 121.5])
                assert.equal(e.judge('center', [to, 121.5], true), 'skip', `${w} → ${to}`) //R12: 移動中收到寫回之值不拉回
            }
        })

        it('任意有限數 100,000 組(固定種子, 含極大、極小與其取位所得)判定皆不拋錯, 且只為三種處置之一', function() {
            let rnd = genRnd(1881)
            let buf = new DataView(new ArrayBuffer(8))
            //半數為任意位元組合(指數遍及全範圍), 半數為經緯度之大小
            let gen = () => {
                if (rnd() < 0.5) return (rnd() - 0.5) * 360
                for (;;) {
                    buf.setUint32(0, rnd() * 2 ** 32)
                    buf.setUint32(4, rnd() * 2 ** 32)
                    let v = buf.getFloat64(0)
                    if (Number.isFinite(v)) return v
                }
            }
            let nums = { move: 0, accept: 0, skip: 0 }
            let cuts = Object.values(CUTS)
            for (let i = 0; i < 100000; i++) {
                let w = gen()
                let v = i % 2 === 0 ? gen() : Number(cuts[i % cuts.length](w, i % 7))
                let e = make()
                e.sent('zoom', w)
                nums[e.judge('zoom', v, i % 4 < 2)]++
            }
            assert.deepEqual(Object.keys(nums), ['move', 'accept', 'skip'])
            assert.equal(nums.move + nums.accept + nums.skip, 100000)
            assert.ok(nums.move > 10000 && nums.skip > 10000, JSON.stringify(nums)) //兩類輸入皆走到
        })

        it('向上取整所得者不認; 已知為朝負捨去者, 朝 0 捨去方能得到之值照常移動', function() {
            let e = make()
            e.sent('zoom', 0.53)
            assert.equal(e.judge('zoom', 0.6, true), 'move')
            let f = make()
            f.sent('center', [-0.53, -0.53])
            f.judge('center', [-0.6, -0.6], false)
            f.sent('center', [-5.37, -5.37])
            f.end()
            assert.equal(f.judge('center', [-5.3, -5.3], false), 'move')
        })

        it('真正不同之位姿不改變已知之位數: 取四位者, 其後於地圖移動中給整數位姿仍照常移動', function() {
            let e = make()
            e.sent('center', [23.45678, 121.45678])
            e.judge('center', [23.4568, 121.4568], false)
            e.sent('center', [23.4568, 121.4568])
            e.end()
            assert.equal(e.judge('center', [25, 120], false), 'move')
            e.sent('center', [25.3, 120.2])
            e.end()
            assert.equal(e.judge('center', [25, 120], true), 'move')
        })

        it('負值之捨去算式因浮點誤差而多移一個單位者認得; 一分量恰已在末位而不變者亦然(兩種方向)', function() {
            assert.deepEqual([Math.trunc(-8.87 * 100) / 100, Math.floor(-0.07 * 100) / 100], [-8.86, -0.08])
            let cases = [
                ['zoom', -8.87, -8.86], //朝 0
                ['zoom', -0.07, -0.08], //朝負
                ['center', [-8.87, -121.4567], [-8.87, -121.45]],
                ['center', [-0.07, -121.4512], [-0.07, -121.46]],
            ]
            for (let [key, w, to] of cases) {
                let e = make()
                e.sent(key, w)
                assert.equal(e.judge(key, to, true), 'skip', String(to))
            }
        })

        it('地圖移動中: 3 秒內寫出之值取位而來者略過, 最後寫出者不論多久; 其餘照常移動', function() {
            let e = make()
            e.sent('center', [23.45678, 121.45678])
            t = 1000
            e.sent('center', [24.56789, 122.56789])
            t = 3000
            assert.equal(e.judge('center', [23.4568, 121.4568], true), 'skip') //延後寫回之較舊者
            t = 3001
            assert.equal(e.judge('center', [23.4568, 121.4568], true), 'move')
            t = 99999
            assert.equal(e.judge('center', [24.5679, 122.5679], true), 'skip')
            assert.equal(e.judge('center', [24.5679, 122.6], true), 'move')
        })

        it('3 秒內寫出者不論幾筆皆認得(上限 200 筆); 逾時者淘汰而最近一筆除外; 落在原處者不另記, 而更新其時刻', function() {
            let e = make()
            for (let i = 0; i < 200; i++) e.sent('center', [10.123, 0.123 + i / 2])
            assert.equal(e.judge('center', [10.12, 0.12], true), 'skip')
            e.sent('center', [11.123, 0.123])
            assert.equal(e.judge('center', [10.12, 0.12], true), 'move')
            assert.equal(e.judge('center', [10.12, 0.62], true), 'skip')
            let g = make()
            g.sent('zoom', 3.123)
            t = 3001
            g.sent('zoom', 9.123)
            t = 3000 //時鐘往回撥者, 已淘汰者不復活
            assert.deepEqual([g.judge('zoom', 3.12, true), g.judge('zoom', 9.12, true)], ['move', 'skip'])
            let f = make()
            f.sent('zoom', 5.123)
            for (let i = 0; i < 20; i++) f.sent('zoom', 6.123)
            assert.equal(f.judge('zoom', 5.12, true), 'skip')
        })

        it('移動結束(end)後之落點, 以及縮放範圍改變(forget)後之舊落點, 不視為寫回之值所引起', function() {
            let e = make()
            e.sent('zoom', 5.4)
            e.judge('zoom', 5, false)
            e.end() //未落定即結束
            e.sent('zoom', 5.4)
            assert.equal(e.judge('zoom', 5, false), 'move')
            e.sent('zoom', 5.4)
            e.end()
            assert.equal(e.judge('zoom', 5, false), 'accept')
            e.forget()
            assert.equal(e.judge('zoom', 5, false), 'move')
        })

        it('恰在半位者只認四捨五入實際所得之一側: 5.5 取整為 6, 其後給 5 為真正不同之層級; 二進位不能整除者, 常見三種算式之結果皆認', function() {
            for (let [w, n, yes, no] of [[5.5, 0, 6, 5], [23.25, 1, 23.3, 23.2], [0.5, 0, 1, 0]]) {
                let e = make()
                e.sent('zoom', w)
                assert.equal(e.judge('zoom', yes, false), 'move')
                e.sent('zoom', w) //受限而落在原處
                e.end()
                assert.equal(e.judge('zoom', yes, false), 'accept', String(w))
                assert.equal(e.judge('zoom', no, false), 'move', `${w} 取 ${n} 位`)
            }
            for (let x of [1, 1.01]) { //1.005 取兩位: toFixed 得 1.00, 以字串移位者得 1.01
                let e = make()
                e.sent('center', [1.005, 10.126])
                e.judge('center', [x, 10.13], false)
                e.sent('center', [1.0051, 10.1259])
                e.end()
                assert.equal(e.judge('center', [1.01, 10.13], false), 'accept', String(x))
            }
            //取一位而三種算式中只有一種得此值者: 第一次即認得, 故落點漂移後再收到取位者接受
            for (let [by, w, x] of [['乘除', 26.549999999999997, 26.6], ['toFixed', 1.45, 1.4], ['字串移位', 113.24999999999999, 113.3]]) {
                let e = make()
                e.sent('center', [23.26, w])
                assert.equal(e.judge('center', [23.3, x], false), 'move', by)
                e.sent('center', [23.27, w + 0.02])
                e.end()
                assert.equal(e.judge('center', [23.3, Number((w + 0.02).toFixed(1))], false), 'accept', by)
            }
        })

        it('指數表示之小數(1e-7)之位數: 視為七位', function() {
            let e = make()
            e.sent('zoom', 1.2e-7)
            e.judge('zoom', 1e-7, false)
            e.sent('zoom', 1.4e-7 + 3e-9)
            e.end()
            assert.equal(e.judge('zoom', 1e-7, false), 'accept')
            let f = make()
            f.sent('zoom', 0.3)
            assert.deepEqual([f.judge('zoom', 1e-7, true), f.judge('zoom', 0, true)], ['move', 'skip']) //七位者不是 0.3 取位所得, 取整之 0 則是
        })
    })

    describe('元件', function() {
        let T = null
        before(async function() {
            this.timeout(120000)
            T = await loadMountOpt(NAME)
        })
        after(function() {
            T.cleanup()
        })
        beforeEach(function() {
            T.errors.length = 0
        })
        afterEach(function() {
            assert.deepEqual(T.errors, [])
        })

        let mkOpt = (more = {}) => ({ zoom: 10, center: [23.5, 121], panelBaseMaps: { baseMaps: [], terrainMap: {} }, pointSets: [], ...more })

        //掛載並接上父層: 收到 opt.center、opt.zoom 即取位後寫回; delay 者先記下, 由 flush 寫回。
        //isFirst 為父層之監看是否先於元件建立(以 watch 選項監看者皆是; 於子元件掛載後才 $watch 者否), 兩者於同一輪之執行先後相反
        let open = async (more, { n, cut, delay = false, isFirst = true }) => {
            let opt = T.Vue.observable(mkOpt(more))
            let host = new T.Vue({ data: { opt } })
            let wait = []
            let put = (key, f) => host.$watch(() => host.opt[key], (v) => {
                let run = () => {
                    let r = f(v)
                    if (JSON.stringify(r) !== JSON.stringify(opt[key])) opt[key] = r
                }
                delay ? wait.push(run) : run()
            })
            let one = (v) => CUTS[cut](Number(v), n)
            let watch = () => {
                put('center', (c) => [one(c[0]), one(c[1])])
                put('zoom', one)
            }
            if (isFirst) watch()
            let vm = await T.mount(opt)
            if (!isFirst) watch()
            return { vm, P: { wait, flush: () => wait.splice(0).forEach((f) => f()) } }
        }
        //至多 12 回合: 沖刷監看與防抖, 平移動畫走完, 延後之寫回送達; 回傳是否已靜止
        let rest = async (vm, P) => {
            for (let i = 0; i < 12; i++) {
                await T.settle()
                P.flush()
                await T.settle()
                if (!vm.map.isMoving() && P.wait.length === 0) return true
                vm.map.endPan()
            }
            return false
        }
        //相機呼叫之目標數: 平移途中改層級者, 以同一中心落定而不另計(父層分兩次寫回中心與層級時各有一次呼叫)
        let count = (vm, key) => {
            let goals = vm.map.st.calls.map(([k, v]) => (key === 'zoom' ? (k === 'setZoom' ? v : v.zoom) : (k === 'panTo' ? v : v.center))).filter((v) => v !== undefined)
            return goals.filter((v, i) => i === 0 || JSON.stringify(v) !== JSON.stringify(goals[i - 1])).length
        }

        //地圖之落點: 所求者加浮點雜訊(真引擎之量級), 緯度受限(mercator 低層級), 地形漂移(每次移動皆偏離所求者)
        const LANDS = {
            準確: () => (c) => c,
            浮點雜訊: () => {
                let i = 0
                return (c) => c.map((v) => v + (i++ % 2 ? 7e-15 : -7e-15) * Math.abs(v))
            },
            緯度受限: () => (c) => [Math.min(c[0], 23.41237), c[1]],
            漂移: (rnd) => (c) => c.map((v) => v + (rnd() - 0.5) * 3e-3),
        }
        for (let land of Object.keys(LANDS)) {
            for (let [delay, isFirst] of [[false, true], [false, false], [true, true]]) {
                it(`落點${land}, ${delay ? '停下後才寫回' : `同一輪寫回(父層之監看${isFirst ? '先' : '後'}於元件)`}: 0～6 位 × 各種取位, 每次操作後地圖至多再移動一次即靜止, opt 終值為父層所給者`, async function() {
                    let rnd = genRnd(11)
                    for (let cut of Object.keys(CUTS)) {
                        for (let n of DIGITS) {
                            let { vm, P } = await open({}, { n, cut, delay, isFirst })
                            vm.map.st.land = LANDS[land](rnd)
                            for (let i = 0; i < 3; i++) {
                                vm.map.st.calls = []
                                vm.map.userMove([22 + rnd() * 3, 120 + rnd() * 2], 5 + rnd() * 9)
                                let isRest = await rest(vm, P)
                                let { lat, lng } = vm.map.getCenter()
                                let tag = `${cut} ${n} 位 第 ${i + 1} 次: ${JSON.stringify([vm.map.st.calls, vm.opt.center, vm.opt.zoom, lat, lng, vm.map.getZoom()])}`
                                assert.equal(isRest, true, tag)
                                //父層對自己所給者又取位而少一個單位者(捨去之算式不穩定), 於同一輪內改以後者為目標, 畫面上仍為一次移動
                                let isCut = cut.startsWith('捨去')
                                let max = isCut && !delay ? 2 : 1
                                assert.ok(count(vm, 'center') <= max && count(vm, 'zoom') <= max && vm.map.st.calls.length <= max * 2, tag)
                                //終值為父層所給: 位數相符且再取位一次而不變; 與地圖一致(受限、漂移者除外; 捨去之算式不穩定者至多差一個單位)
                                let vs = [...vm.opt.center, vm.opt.zoom]
                                assert.ok(vs.every((v) => (String(v).split('.')[1] || '').length <= n), tag)
                                if (!isCut) assert.ok(vs.every((v) => JSON.stringify(CUTS[cut](Number(v), n)) === JSON.stringify(v)), tag)
                                let tol = (isCut ? 10 ** -n : 0) + 1e-9
                                let isAt = (a, b) => Math.abs(Number(a) - b) <= tol
                                if (land !== '緯度受限' && land !== '漂移') assert.ok(isAt(vs[0], lat) && isAt(vs[1], lng), tag)
                                assert.ok(isAt(vs[2], vm.map.getZoom()), tag)
                            }
                            vm.$destroy()
                        }
                    }
                })
            }
        }

        it('對照: 父層不寫回者, 使用者操作後沒有任何相機呼叫', async function() {
            let vm = await T.mount(mkOpt())
            vm.map.userMove([23.123456, 121.123456], 8.7654)
            await T.settle()
            assert.deepEqual([vm.map.st.calls, vm.opt.center, vm.opt.zoom], [[], [23.123456, 121.123456], 8.7654])
            vm.$destroy()
        })

        it('層級受限於範圍: 父層取整所給者(minZoom 5.4 而給 5)保留於 opt, 至多移動一次; 其他設定變更不再移動; 範圍放寬後到達所給者', async function() {
            let { vm, P } = await open({ minZoom: 5.4, maxZoom: 20 }, { n: 0, cut: '四捨五入' })
            vm.map.userMove([23.5, 121], 5.4)
            assert.equal(await rest(vm, P), true)
            assert.deepEqual([count(vm, 'zoom'), vm.opt.zoom, vm.map.getZoom(), vm.currentZoom], [1, 5, 5.4, 5.4])
            T.Vue.set(vm.opt, 'panelScale', { show: true })
            assert.equal(await rest(vm, P), true)
            assert.deepEqual([count(vm, 'zoom'), vm.opt.zoom], [1, 5])
            vm.opt.minZoom = 0
            assert.equal(await rest(vm, P), true)
            assert.deepEqual([vm.opt.zoom, vm.map.getZoom()], [5, 5])
            vm.$destroy()
        })

        it('層級受限而父層收不到其後之寫回者(監看後於元件, 於同一輪內前後之值相同): 移動一次後 opt.zoom 為地圖實際層級(R12-3); 再給同值即保留', async function() {
            let { vm, P } = await open({ minZoom: 5.4, maxZoom: 20 }, { n: 0, cut: '四捨五入', isFirst: false })
            vm.map.userMove([23.5, 121], 5.4)
            assert.equal(await rest(vm, P), true)
            assert.deepEqual([count(vm, 'zoom'), vm.opt.zoom, vm.map.getZoom()], [1, 5.4, 5.4])
            vm.opt.zoom = 5
            assert.equal(await rest(vm, P), true)
            assert.deepEqual([count(vm, 'zoom'), vm.opt.zoom, vm.map.getZoom()], [1, 5, 5.4])
            vm.$destroy()
        })

        it('受限而接受所給者之後, 父層給真正不同之位姿仍移動, 再給回原值亦移動', async function() {
            let { vm, P } = await open({ minZoom: 5.4, maxZoom: 20 }, { n: 0, cut: '四捨五入' })
            vm.map.userMove([23.5, 121], 5.4)
            await rest(vm, P)
            for (let [to, at] of [[8, 8], [5, 5.4], [6, 6], [7, 7], [6, 6]]) {
                vm.opt.zoom = to
                await rest(vm, P)
                assert.deepEqual([vm.opt.zoom, vm.map.getZoom()], [to, at], String(to))
            }
            vm.$destroy()
        })

        //使用者操作中: 假地圖之 st.pan 有值即移動中, 元件未發起平移
        let busy = (vm, center, zoom) => {
            vm.map.st.pan = { center, zoom: zoom === undefined ? vm.map.getZoom() : zoom }
        }

        it('使用者又開始拖曳或縮放後, 前一次之位姿才被取位寫回: 不移動地圖, 停下後 opt 為停下之位姿, 其後至多移動一次', async function() {
            for (let cut of Object.keys(CUTS)) {
                for (let n of DIGITS) {
                    let { vm, P } = await open({}, { n, cut, delay: true })
                    vm.map.userMove([23.4567891, 121.5432198], 9.8765432)
                    await T.settle()
                    busy(vm, [24.1234567, 120.7654321], 7.6543219)
                    P.flush()
                    await T.settle()
                    let tag = `${cut} ${n} 位`
                    assert.deepEqual([vm.map.st.calls, vm.map.isMoving()], [[], true], tag)
                    vm.map.endPan()
                    assert.deepEqual([[...vm.opt.center], vm.opt.zoom], [[24.1234567, 120.7654321], 7.6543219], tag) //舊值不留在 opt
                    assert.equal(await rest(vm, P), true, tag)
                    assert.ok(count(vm, 'center') <= 1 && count(vm, 'zoom') <= 1, tag)
                    assert.ok(Math.abs(vm.map.getCenter().lat - 24.1234567) <= 10 ** -n, tag)
                    vm.$destroy()
                }
            }
        })

        it('使用者操作中父層給真正不同之位姿者照舊移動; 被中斷處之位姿不蓋掉父層所給者', async function() {
            let vm = await T.mount(mkOpt())
            vm.map.userMove([23.4567891, 121.5432198], 9.8765432)
            await T.settle()
            busy(vm, [24.1, 120.7])
            vm.opt.center = [22.25, 120.25]
            await T.settle()
            assert.deepEqual(vm.map.st.calls, [['panTo', [120.25, 22.25]]])
            assert.deepEqual([...vm.opt.center], [22.25, 120.25])
            vm.map.endPan()
            await T.settle()
            assert.deepEqual([[...vm.opt.center], vm.map.getCenter(), vm.opt.zoom], [[22.25, 120.25], { lat: 22.25, lng: 120.25 }, 9.8765432])
            busy(vm, [24.1, 120.7], 12)
            vm.opt.center = [22.5, 120.5]
            vm.opt.zoom = 6
            await T.settle()
            assert.deepEqual([[...vm.opt.center], vm.opt.zoom, vm.map.getCenter(), vm.map.getZoom()], [[22.5, 120.5], 6, { lat: 22.5, lng: 120.5 }, 6])
            vm.$destroy()
        })

        it('中斷進行中之移動時拋錯者, 其後之位姿照常寫回', async function() {
            let vm = await T.mount(mkOpt())
            busy(vm, [24.1, 120.7])
            let stop = vm.map.stop
            vm.map.stop = () => {
                throw new Error('boom')
            }
            vm.opt.center = [22.25, 120.25]
            await T.settle()
            assert.deepEqual(T.errors.splice(0), ['boom'])
            vm.map.stop = stop
            vm.map.userMove([23.1, 121.1])
            await T.settle()
            assert.deepEqual([...vm.opt.center], [23.1, 121.1])
            vm.$destroy()
        })

        it('只平移而層級不變, 連續數次: 每次停下後地圖皆移到父層取位所給之處, 各移動一次', async function() {
            let { vm, P } = await open({}, { n: 1, cut: '四捨五入' })
            for (let [at, want] of [[[23.4567, 121.5432], [23.5, 121.5]], [[24.1234, 120.7654], [24.1, 120.8]], [[22.3456, 121.2345], [22.3, 121.2]]]) {
                vm.map.st.calls = []
                vm.map.userMove(at)
                assert.equal(await rest(vm, P), true)
                assert.deepEqual([vm.map.st.calls, [...vm.opt.center], vm.map.getCenter()], [[['panTo', [want[1], want[0]]]], want, { lat: want[0], lng: want[1] }])
            }
            vm.$destroy()
        })

        it('層級不變之平移途中, 父層才寫回先前之層級: 不移動地圖, 停下後 opt.zoom 為地圖層級', async function() {
            let { vm, P } = await open({}, { n: 1, cut: '四捨五入', delay: true })
            vm.map.userMove([23.4567891, 121.5432198], 9.8765432)
            await T.settle()
            busy(vm, [24.1234567, 120.7654321])
            P.flush()
            await T.settle()
            assert.deepEqual([vm.map.st.calls, vm.opt.zoom], [[], 9.9])
            vm.map.endPan()
            assert.deepEqual([vm.map.st.calls, vm.opt.zoom], [[], 9.8765432])
            vm.$destroy()
        })

        it('到不了之層級保留於 opt 後: 使用者只平移者不改寫, 層級改變才寫回實際層級', async function() {
            let vm = await T.mount(mkOpt({ minZoom: 5.4, maxZoom: 20 }))
            vm.map.userMove([23.5, 121], 5.4)
            await T.settle()
            for (let i = 0; i < 2; i++) { //第一次由元件寫回實際層級(R12-3), 再給同值即保留
                vm.opt.zoom = 5
                await T.settle()
            }
            assert.equal(vm.opt.zoom, 5)
            vm.map.userMove([23.7, 121.3])
            await T.settle()
            assert.deepEqual([vm.opt.zoom, [...vm.opt.center]], [5, [23.7, 121.3]])
            vm.map.userMove([23.7, 121.3], 6.25)
            await T.settle()
            assert.equal(vm.opt.zoom, 6.25)
            vm.$destroy()
        })

        it('到不了之層級或中心保留於 opt 後: 移動途中改其他設定者, 停下後仍為所給者; 該次移動改變其值者寫回實際值', async function() {
            let vm = await T.mount(mkOpt({ minZoom: 5.4, maxZoom: 20, panelLabels: { title: 'A' } }))
            vm.map.userMove([23.5, 121], 5.4)
            await T.settle()
            for (let i = 0; i < 2; i++) { //第一次由元件寫回實際層級, 第二次接受
                vm.opt.zoom = 5
                await T.settle()
            }
            assert.deepEqual([vm.opt.zoom, vm.map.getZoom()], [5, 5.4])
            for (let title of ['B', 'C']) {
                vm.map.panTo([122, 24])
                vm.opt.panelLabels.title = title
                await T.settle()
                vm.map.endPan()
                await T.settle()
                assert.deepEqual([vm.opt.zoom, vm.map.getZoom()], [5, 5.4], title)
            }
            vm.map.zoomIn()
            vm.opt.panelLabels.title = 'D'
            await T.settle()
            vm.map.endPan()
            await T.settle()
            assert.deepEqual([vm.opt.zoom, vm.map.getZoom()], [6.4, 6.4])
            vm.$destroy()
        })

        it('層級之落點只差浮點雜訊者不改寫 opt.zoom; 未給 opt.zoom 而縮到 0 級者寫回 0', async function() {
            let vm = await T.mount(mkOpt())
            vm.map.getZoom = () => vm.map.st.zoom + (vm.map.st.zoom > 0 ? 4e-15 : 0)
            vm.opt.zoom = 8.3
            await T.settle()
            assert.notEqual(vm.map.getZoom(), 8.3)
            assert.equal(vm.opt.zoom, 8.3)
            vm.$destroy()
            let { zoom, ...rest0 } = mkOpt()
            vm = await T.mount(rest0)
            vm.map.userMove([23.5, 121], 0)
            await T.settle()
            assert.deepEqual([zoom, vm.opt.zoom], [10, 0])
            vm.$destroy()
        })

        it('切換投影而中心只差浮點雜訊者, 不改寫 opt.center; 中心確有改變者寫回', async function() {
            let vm = await T.mount(mkOpt())
            let c = vm.opt.center
            vm.map.st.center = [23.500000000000004, 121]
            vm.map.fire('projectiontransition')
            assert.equal(vm.opt.center, c)
            assert.deepEqual([...c], [23.5, 121])
            vm.map.st.center = [23.4, 121]
            vm.map.fire('projectiontransition')
            assert.deepEqual([...vm.opt.center], [23.4, 121])
            vm.$destroy()
        })

        it('縮放範圍之變更恰把層級拉到所給者時, 同時給之中心與層級以一次移動落定; 其後父層取位寫回者於操作途中仍認得', async function() {
            let vm = await T.mount(mkOpt({ zoom: 6 }))
            vm.map.st.calls = []
            vm.opt.minZoom = 8.25
            vm.opt.zoom = 8.25
            vm.opt.center = [24, 120]
            await T.settle()
            assert.deepEqual(vm.map.st.calls, [['jumpTo', { center: [120, 24], zoom: 8.25 }]])
            vm.map.st.calls = []
            busy(vm, [23, 121])
            vm.opt.zoom = 8.3
            await T.settle()
            assert.deepEqual([vm.map.st.calls, vm.map.isMoving()], [[], true])
            vm.$destroy()
        })

        it('寫入 opt 之中心為新陣列: 使用端就地更改其元素者, 地圖移到所改之處', async function() {
            let vm = await T.mount(mkOpt())
            vm.map.userMove([23.1, 121.1])
            await T.settle()
            T.Vue.set(vm.opt.center, 0, 24)
            await T.settle()
            vm.map.endPan()
            await T.settle()
            assert.deepEqual([vm.map.getCenter(), [...vm.opt.center]], [{ lat: 24, lng: 121.1 }, [24, 121.1]])
            vm.$destroy()
        })

        it('落點只差浮點雜訊者不改寫 opt.center: 父層所給之陣列維持原參照', async function() {
            let vm = await T.mount(mkOpt())
            vm.map.st.land = LANDS.浮點雜訊()
            let c = [23.4, 121.4]
            vm.opt.center = c
            await T.settle()
            let c1 = vm.opt.center
            vm.map.endPan()
            await T.settle()
            assert.equal(vm.opt.center, c1)
            assert.deepEqual([[...vm.opt.center], [...vm.currentCenter]], [[23.4, 121.4], [23.4, 121.4]])
            vm.$destroy()
        })
    })
})
