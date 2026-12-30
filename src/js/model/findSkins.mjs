/**
 * findSkins.mjs
 * 將各自封閉之網格拆為「面」, 找出兩個部位共用之界面; 純計算, 可於背景執行緒執行。
 * 面: { inner, outer, position, normal, index }, 正面朝外之部位為 inner, 另一側之部位為 outer(沒有者為 -1)
 */


//雜湊: 座標多為等間距, 換為公厘後之低位元常全為 0(如間距 4096 公尺), 須把高位元混入低位元, 否則擠在少數幾格而慢數十倍
let mix = (h) => {
    h ^= h >>> 16
    h = Math.imul(h, 0x85ebca6b)
    h ^= h >>> 13
    h = Math.imul(h, 0xc2b2ae35)
    return h ^ (h >>> 16)
}
let hash3 = (a, b, c) => mix(mix(mix(a) ^ b) ^ c)


//依座標給頂點編號, 使不同部位之同位置頂點有相同編號
let genVertexIds = (meshs, heads, tol) => {
    let mask = heads.length - 1
    let nv = meshs.reduce((s, m) => s + m.position.length / 3, 0)
    let xs = new Int32Array(nv)
    let ys = new Int32Array(nv)
    let zs = new Int32Array(nv)
    let num = 0
    return meshs.map(({ position }) => {
        let ids = new Int32Array(position.length / 3)
        for (let i = 0; i < ids.length; i++) {
            let x = Math.round(position[i * 3] / tol)
            let y = Math.round(position[i * 3 + 1] / tol)
            let z = Math.round(position[i * 3 + 2] / tol)
            let h = hash3(x, y, z) & mask
            while (heads[h] >= 0 && (xs[heads[h]] !== x || ys[heads[h]] !== y || zs[heads[h]] !== z)) h = (h + 1) & mask
            if (heads[h] < 0) {
                xs[num] = x; ys[num] = y; zs[num] = z; heads[h] = num++
            }
            ids[i] = heads[h]
        }
        return ids
    })
}


/**
 * @param {Array} meshs - 各部位 { position: Float32Array, normal, index: Uint32Array }, 須先經 readMeshs 檢查
 * @param {Number} [tol=0.001] - 頂點座標先取到此倍數(公尺), 相同者視為同一點
 * @returns {{ skins: Array, numShared: Number }} numShared 為共用之三角形數(每個共用面計1次); 面積為 0 與同一部位內重複之三角形略去
 */
export function findSkins(meshs, tol = 0.001) {
    let nv = meshs.reduce((s, m) => s + m.position.length / 3, 0)
    let nt = meshs.reduce((s, m) => s + m.index.length / 3, 0)
    let heads = new Int32Array(2 ** Math.ceil(Math.log2(Math.max(nv, nt, 8) * 2))).fill(-1)
    let mask = heads.length - 1
    let ids = genVertexIds(meshs, heads, tol)

    //三個頂點編號相同而方向相反者為共用面。side: 另一側之部位, -1為沒有, -2為略去
    heads.fill(-1)
    let ta = new Int32Array(nt * 3) //各三角形之頂點編號, 最小者在前而保留方向
    let owner = new Int32Array(nt)
    let side = new Int32Array(nt).fill(-1)
    let t = 0
    let numShared = 0
    meshs.forEach(({ index }, k) => {
        let id = ids[k]
        for (let i = 0; i < index.length; i += 3, t++) {
            let a = id[index[i]]
            let b = id[index[i + 1]]
            let c = id[index[i + 2]]
            if (a === b || b === c || a === c) {
                side[t] = -2
                continue
            }
            while (a > b || a > c) [a, b, c] = [b, c, a]
            ta[t * 3] = a; ta[t * 3 + 1] = b; ta[t * 3 + 2] = c; owner[t] = k
            let h = hash3(a, Math.min(b, c), Math.max(b, c)) & mask
            while (heads[h] >= 0) {
                let q = heads[h]
                if (ta[q * 3] === a) {
                    let isSame = ta[q * 3 + 1] === b && ta[q * 3 + 2] === c
                    let isBack = ta[q * 3 + 1] === c && ta[q * 3 + 2] === b
                    if (isBack && side[q] === -1 && owner[q] !== k) {
                        side[q] = k
                        numShared++
                        side[t] = -2 //由q代表, 不另存
                        break
                    }
                    if ((isSame && owner[q] === k) || (isBack && side[q] === k)) {
                        side[t] = -2
                        break
                    }
                }
                h = (h + 1) & mask
            }
            if (side[t] !== -2) heads[h] = t
        }
    })

    //依(inner, outer)分組: 先計數再填入, 各組只留所用之頂點
    let skins = []
    let t0 = 0
    meshs.forEach(({ position, normal, index }, k) => {
        let n = index.length / 3
        let nums = new Map() //另一側之部位對三角形數
        for (let i = 0; i < n; i++) {
            let m = side[t0 + i]
            if (m !== -2) nums.set(m, (nums.get(m) || 0) + 1)
        }
        let news = new Uint32Array(position.length / 3) //原頂點對新頂點之編號加1, 0為未用
        nums.forEach((num, outer) => {
            let ix = new Uint32Array(num * 3)
            let olds = new Uint32Array(Math.min(num * 3, news.length))
            let numOld = 0
            let j = 0
            for (let i = 0; i < n; i++) {
                if (side[t0 + i] !== outer) continue
                for (let c = 0; c < 3; c++) {
                    let v = index[i * 3 + c]
                    if (news[v] === 0) {
                        olds[numOld++] = v
                        news[v] = numOld
                    }
                    ix[j++] = news[v] - 1
                }
            }
            let pick = (vs) => {
                let r = new vs.constructor(numOld * 3)
                for (let i = 0; i < numOld; i++) for (let c = 0; c < 3; c++) r[i * 3 + c] = vs[olds[i] * 3 + c]
                return r
            }
            skins.push({ inner: k, outer, position: pick(position), normal: pick(normal), index: ix })
            for (let i = 0; i < numOld; i++) news[olds[i]] = 0
        })
        t0 += n
    })
    return { skins, numShared }
}
