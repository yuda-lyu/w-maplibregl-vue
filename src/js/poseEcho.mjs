/**
 * poseEcho.mjs
 * 位姿(center、zoom)於 opt 與地圖間往返之判定(規則帳本 R12): 父層把元件寫出之位姿取位、轉字串或換新陣列後寫回者, 地圖至多再移動一次。
 * 不以容差判斷是否相同: 取位可差到半度以上, 而是辨認所給之值是否為[元件寫出之值]取位所得。純邏輯模組, 時鐘可注入, 供單元測試
 */
import isarr from 'wsemi/src/isarr.mjs'


//浮點雜訊之上限(R12-4): 只用以分辨地圖是否已到達所求之位置(落點與所求者差約 1e-14~1e-12)
const NOISE = 1e-9


//移動中所收到者, 為多久以內(毫秒)寫出之值取位而來才視為寫回: 父層延後寫回時, 其間可能又已寫出較新者
const KEEP_MS = 3000


//每一項之紀錄逾 KEEP_MS 即淘汰(最近一筆除外), 筆數上限只防同步連續移動時無限增加
const KEEP_NUM = 200


//小數位數之上限(toFixed 所能接受者): 超過者不是取位所得
const DIGITS_MAX = 100


let toNums = (v) => (isarr(v) ? v : [v])


//數字之尾數與指數: String(1.5e-7) 為 '1.5e-7'
let splitExp = (x) => {
    let [m, e = '0'] = String(x).split('e')
    return [m, Number(e)]
}


//小數點右移 n 位(n 為負者左移): 改寫指數而不相乘, 不引入誤差
let shift = (x, n) => {
    let [m, e] = splitExp(x)
    return Number(`${m}e${e + n}`)
}


//d 為捨去之量: 須不足一個單位; 恰差一個單位者為真正不同之值(如層級由 13 改為 12), 不是捨去所得
let isCut = (d, unit) => d >= -NOISE && d < unit - NOISE


//x 是否為 w 以常見之捨去算式反覆套用所得: 8.87 * 100 為 886.9999999999999, 捨去後得 8.86, 恰差一個單位; 父層之監看會對自己所給者再捨去, 直到不變
function isCutLoop(x, w, fun, p) {
    for (let i = 0; i < 4; i++) {
        w = fun(w * p) / p
        if (w === x) return true
    }
    return false
}


//w 四捨五入至小數 n 位: 恰在半位者(如 5.5 取整)只有一側為其結果, 而 1.005 等以二進位存放者各算式之結果不一, 故三種常見算式皆認
let isRound = (x, w, unit, p, n) => {
    let d = Math.abs(x - w) - unit / 2
    if (Math.abs(d) > NOISE) return d < 0
    return [Math.round(w * p) / p, Number(w.toFixed(n)), shift(Math.round(shift(w, n)), -n)].includes(x)
}


//父層取位之方式: x 是否為 w 以該方式取位所得, unit 為最末位之單位, p 為其倒數, n 為小數位數
const MODES = {
    round: isRound,
    trunc: (x, w, unit, p) => isCut(w < 0 ? x - w : w - x, unit) || isCutLoop(x, w, Math.trunc, p),
    floor: (x, w, unit, p) => isCut(w - x, unit) || isCutLoop(x, w, Math.floor, p),
}
const ALL_MODES = Object.keys(MODES)


/**
 * 兩位姿之差是否僅為浮點雜訊
 * @param {Number|Array} a
 * @param {Number|Array} b
 * @returns {Boolean}
 */
export function isPoseNear(a, b) {
    let bs = toNums(b)
    return toNums(a).every((v, i) => Math.abs(v - bs[i]) <= NOISE)
}


//小數位數, 多個分量者取最多者(取位後末位為 0 者位數較少)
function countDigits(v) {
    return Math.max(...toNums(v).map((x) => {
        let [m, e] = splitExp(x)
        return Math.max((m.split('.')[1] || '').length - e, 0)
    }))
}


//v 為 w 以哪幾種方式取至小數 n 位而得, 各分量須同一種; 皆不是者(含位數超過上限者)為空陣列
function readModes(v, w, n, modes) {
    if (n > DIGITS_MAX) return []
    let p = 10 ** n
    let ws = toNums(w)
    return modes.filter((m) => toNums(v).every((x, i) => MODES[m](x, ws[i], 1 / p, p, n)))
}


/**
 * 建立位姿往返之判定, 每個元件實例各一個
 *
 * 對父層所給而與地圖現況不同之值, judge 回傳三種處置:
 *   'move'   照常移動地圖(真正不同之位姿, 或寫回之值第一次到達)
 *   'accept' 不移動也不改寫: 地圖已為前一次寫回之值移動過, 其落點因範圍限制、地形等而與所給者不同, 再移動只會落在同一處或反覆漂移
 *   'skip'   不移動: 使用者正在操作(或公開方法之動畫進行中), 所給者為先前寫出之值取位而來, 照做會把地圖拉回; 停下後由元件以地圖實際位姿寫回
 *
 * 父層取至幾位(n)與取位之方式(modes)由寫回之值得知, 其後須與之相符才視為寫回: 例如取四位者其後給 [23, 121], 不是由 [23.4567, 121.4321] 取四位而來, 為真正不同之位姿
 *
 * @param {Object} [opt] - { now }, 供測試注入時鐘; 預設 Date.now
 * @returns {{ sent: Function, judge: Function, end: Function, forget: Function }}
 */
export function createPoseEcho({ now = Date.now } = {}) {
    let genState = () => ({
        hist: [], //最近之地圖位姿: { v, t: 時刻, isEcho: 是否為寫回之值所引起之移動之落點 }
        n: 0, //父層所取之小數位數
        modes: ALL_MODES, //父層取位之方式(可能者)
        isEcho: false, //進行中之移動是否為寫回之值所引起
        kept: null, //最近一次接受之值: 留在 opt 而與地圖現況不同, 其他設定變更時會再判一次
    })
    let kp = { center: genState(), zoom: genState() }

    //地圖之位姿為 v(不論是否須寫進 opt)時呼叫
    let sent = (key, v) => {
        let { hist, isEcho } = kp[key]
        let last = hist[hist.length - 1]
        if (last && isPoseNear(last.v, v)) { //落在原處
            last.t = now()
            last.isEcho = last.isEcho || isEcho
            return
        }
        let t = now()
        hist.push({ v, t, isEcho })
        while (hist.length > KEEP_NUM || (hist.length > 1 && t - hist[0].t > KEEP_MS)) hist.shift()
    }

    //isBusy: 地圖正因 opt 變更以外之原因移動中
    let judge = (key, v, isBusy) => {
        let s = kp[key]
        s.isEcho = false
        let last = s.hist[s.hist.length - 1]
        if (!last) return 'move'
        let nv = countDigits(v)
        let n = Math.max(nv, s.n)
        if (isBusy) {
            if (last.isEcho && s.kept !== null && isPoseNear(v, s.kept)) return 'accept' //移動前即已接受者, 不是新收到之值
            let t = now()
            return s.hist.some((h) => (h === last || t - h.t <= KEEP_MS) && readModes(v, h.v, n, ALL_MODES).length > 0) ? 'skip' : 'move'
        }
        let same = readModes(v, last.v, n, s.modes) //與先前之位數及方式相符
        if (same.length > 0 && last.isEcho) {
            s.kept = v
            return 'accept'
        }
        let modes = same.length > 0 ? same : readModes(v, last.v, nv, ALL_MODES)
        if (modes.length > 0) {
            s.n = same.length > 0 ? n : nv
            s.modes = modes
            s.isEcho = true
        }
        return 'move'
    }

    //opt 變更所引起之移動已結束: 其後之移動非寫回之值所引起
    let end = () => {
        kp.center.isEcho = false
        kp.zoom.isEcho = false
    }

    //縮放範圍已變: 先前之落點不再代表所給者可到達之處, 再收到時重新移動一次
    let forget = () => {
        [kp.center, kp.zoom].forEach((s) => s.hist.forEach((h) => {
            h.isEcho = false
        }))
    }

    return { sent, judge, end, forget }
}
