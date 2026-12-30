// 三維模型之資料檢查與共用面(R33): readModel.mjs、findSkins.mjs。純計算, 不需瀏覽器
//
// 規格句(以下代稱):
//   MG-shape  getModel 之回傳值結構有誤者拋錯並說明是哪個部位
//   MG-value  逐元素檢查: 索引須為小於頂點數之非負整數, 座標與法向須為有限數, 座標絕對值不逾 1e6; 訊息說明哪個部位之第幾個元素, 不含資料內容
//   MG-type   數值型別陣列與一般陣列皆可, 轉為繪製所用之型別且不改寫傳入者; DataView、BigInt 陣列與其他拒絕
//   MG-part   顏色無法解析者用預設色, key 重複者共用樣式, 兩者皆說明而不影響顯示; key 非字串者視為沒有 key
//   MG-skin   共用之界面只留一份並記下兩側之部位; 其餘之面照留。面積為 0 與同一部位內重複者略去
import assert from 'assert/strict'
import fs from 'fs'
import { readModel, readMeshs, COLOR_DEF, COORD_MAX } from '../src/js/model/readModel.mjs'
import { findSkins } from '../src/js/model/findSkins.mjs'

//由方格標記產生各部位之封閉網格: labels 為 { 'x,y,z': 部位索引 }, 每格 1 單位; 頂點依面各自獨立
const FACES = [
    [[1, 0, 0], [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]]],
    [[-1, 0, 0], [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]]],
    [[0, 1, 0], [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]]],
    [[0, -1, 0], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]]],
    [[0, 0, 1], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]]],
    [[0, 0, -1], [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]]],
]
function genVoxels(labels, numPart, size = 1) {
    let ms = Array.from({ length: numPart }, () => ({ position: [], normal: [], index: [] }))
    let expect = {} //'inner,outer(較小者在前)' 對三角形數, 由標記直接數得
    for (let [s, k] of Object.entries(labels)) {
        let at = s.split(',').map(Number)
        for (let [nm, vs] of FACES) {
            let q = labels[at.map((v, i) => v + nm[i]).join(',')]
            if (q === k) continue
            let m = ms[k]
            let n0 = m.position.length / 3
            vs.forEach((v) => {
                m.position.push(...v.map((d, i) => (at[i] + d) * size)); m.normal.push(...nm)
            })
            //對角線由最小之角起, 使兩側之三角形相同
            let sums = vs.map((v) => v[0] + v[1] + v[2])
            let i0 = sums.indexOf(Math.min(...sums))
            let ix = [0, 1, 2, 3].map((i) => n0 + (i0 + i) % 4)
            m.index.push(ix[0], ix[1], ix[2], ix[0], ix[2], ix[3])
            let id = q === undefined ? `${k},-1` : `${Math.min(k, q)},${Math.max(k, q)}`
            expect[id] = (expect[id] || 0) + (q === undefined ? 2 : 1) //共用者兩側各數一次
        }
    }
    return { meshs: ms.map((m) => ({ position: Float32Array.from(m.position), normal: Float32Array.from(m.normal), index: Uint32Array.from(m.index) })), expect }
}

//各面之三角形, 以座標表示(最小之頂點在前而保留方向)
function listTriangles(skins) {
    return skins.flatMap(({ inner, outer, position, index }) => {
        let r = []
        for (let i = 0; i < index.length; i += 3) {
            let vs = [0, 1, 2].map((c) => [...position.slice(index[i + c] * 3, index[i + c] * 3 + 3)].join(' '))
            let k = vs.indexOf([...vs].sort()[0])
            r.push(`${inner}/${outer}:${[0, 1, 2].map((c) => vs[(k + c) % 3]).join('|')}`)
        }
        return r
    }).sort()
}

let tri = (o = {}) => ({ position: Float32Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0]), normal: Float32Array.from([0, 0, 1, 0, 0, 1, 0, 0, 1]), index: Uint32Array.from([0, 1, 2]), ...o })
let wrap = (m, part = { key: 'a', color: '#f00' }) => ({ parts: [part], meshs: [m] })

describe('三維模型之資料檢查與共用面(R33)', function() {

    describe('readModel', function() {

        it('MG1 結構有誤者拋錯並說明是哪個部位', function() {
            for (let v of [undefined, null, 5, 'x', [], {}, { parts: [] }, { parts: [], meshs: [] }, { parts: [{}], meshs: [] }, { parts: {}, meshs: {} }]) {
                assert.throws(() => readModel(v), /須回傳 \{ parts, meshs \}/) // MG-shape
            }
            let two = (a, b) => ({ parts: [{ key: 'a' }, a], meshs: [tri(), b] })
            assert.throws(() => readModel(two(null, tri())), /^Error: parts\[1\] 須為物件/)
            assert.throws(() => readModel(two({}, null)), /^Error: meshs\[1\] 須為物件/)
            assert.throws(() => readModel(two({}, tri({ normal: undefined }))), /^Error: meshs\[1\]\.normal 為 Undefined/)
            assert.throws(() => readModel(two({}, tri({ index: Uint32Array.from([0, 1]) }))), /^Error: meshs\[1\]\.index 之長度須為 3 之倍數/)
            assert.throws(() => readModel(two({}, tri({ position: new Float32Array(4) }))), /^Error: meshs\[1\]\.position 之長度須為 3 之倍數/)
            assert.throws(() => readModel(two({}, tri({ normal: new Float32Array(6) }))), /^Error: meshs\[1\] 之 position 與 normal 長度須相同/)
            // eslint-disable-next-line no-sparse-arrays
            assert.throws(() => readModel({ parts: [, {}], meshs: [tri(), tri()] }), /^Error: parts\[0\] 須為物件/) //空位
        })

        it('MG2 DataView、BigInt 陣列、字串等不能轉換者拒絕, 訊息含其種類', function() {
            for (let [v, name] of [[new DataView(new ArrayBuffer(12)), 'DataView'], [new BigInt64Array(3), 'BigInt64Array'], [new ArrayBuffer(12), 'ArrayBuffer'], ['000', 'String'], [{ length: 3 }, 'Object'], [null, 'Null']]) {
                for (let k of ['position', 'normal', 'index']) assert.throws(() => readModel(wrap(tri({ [k]: v }))), new RegExp(`meshs\\[0\\]\\.${k} 為 ${name},`)) // MG-type
            }
        })

        it('MG3 顏色轉為 #rrggbb; 無法解析者用預設色並說明, 未給者用預設色而不說明', function() {
            let run = (color) => {
                let r = readModel(wrap(tri(), { key: 'a', color }))
                return [r.parts[0].color, r.warns.length]
            }
            assert.deepEqual(['#f00', '#00FF00', 'rgb(1,2,3)', 'red'].map(run), [['#ff0000', 0], ['#00ff00', 0], ['#010203', 0], ['#ff0000', 0]])
            assert.deepEqual(run(undefined), [COLOR_DEF, 0]) // MG-part
            for (let v of ['notacolor', '', null, 5, {}, Symbol('x')]) assert.deepEqual(run(v), [COLOR_DEF, 1], String(v))
            let r = readModel({ parts: [{ color: 'x' }, { color: '#fff' }, { color: 'y' }], meshs: [tri(), tri(), tri()] })
            assert.match(r.warns[0], /第 0、2 個/)
        })

        it('MG4 key: 非字串與空字串視為沒有 key, 原型成員之名稱照用; 重複者說明是哪幾個', function() {
            let run = (keys) => {
                let r = readModel({ parts: keys.map((key) => ({ key })), meshs: keys.map(() => tri()) })
                return [r.parts.map((v) => v.key), r.warns]
            }
            assert.deepEqual(run(['constructor', '__proto__', 'a b', 5, null, undefined, '', {}]), [['constructor', '__proto__', 'a b', '', '', '', '', ''], []]) // MG-part
            let [keys, warns] = run(['a', 'b', 'a', 'a'])
            assert.deepEqual(keys, ['a', 'b', 'a', 'a'])
            assert.equal(warns.length, 1)
            assert.match(warns[0], /第 2、3 個/)
            assert.match(run(['a', 'a'])[1].join(), /第 1 個/)
        })

        it('MG5 不讀取網格之元素, 故於主執行緒之耗時與資料量無關', function() {
            let num = 0
            let spy = (vs) => new Proxy(vs, {
                get(t, k) {
                    if (typeof k === 'string' && /^\d+$/.test(k)) num++
                    return t[k]
                },
            })
            readModel(wrap({ position: spy([0, 0, 0]), normal: spy([0, 0, 1]), index: spy([0, 0, 0]) }))
            assert.equal(num, 0)
        })
    })

    describe('readMeshs', function() {

        it('MG6 索引、座標、法向之無效元素皆拋錯, 訊息說明哪個部位之第幾個元素, 不含其值', function() {
            let run = (m) => readMeshs([tri(), m])
            let set = (k, i, v, T = Float64Array) => {
                let a = T.from(tri()[k])
                a[i] = v
                return tri({ [k]: a })
            }
            assert.throws(() => run(set('index', 2, 3)), /^Error: meshs\[1\]\.index\[2\] 超出頂點數 3$/) // MG-value
            assert.throws(() => run(set('index', 0, 4294967295, Uint32Array)), /^Error: meshs\[1\]\.index\[0\] 超出頂點數 3$/)
            for (let v of [-1, 1.5, NaN, Infinity]) assert.throws(() => run(set('index', 1, v)), /^Error: meshs\[1\]\.index\[1\] 不是非負整數$/)
            for (let k of ['position', 'normal']) {
                for (let v of [NaN, Infinity, -Infinity]) {
                    assert.throws(() => run(set(k, 7, v)), new RegExp(`^Error: meshs\\[1\\]\\.${k}\\[7\\] 不是有限數$`))
                    assert.throws(() => run(set(k, 7, v, Float32Array)), new RegExp(`^Error: meshs\\[1\\]\\.${k}\\[7\\] 不是有限數$`))
                }
            }
            for (let T of [Float32Array, Float64Array]) assert.throws(() => run(set('position', 0, NaN, T)), /position\[0\] 不是有限數/)
            for (let v of ['1', null, undefined, true, 1n]) {
                assert.throws(() => run(tri({ position: [0, 0, v] })), /position\[2\] 不是有限數/)
                assert.throws(() => run(tri({ index: [0, 1, v] })), /index\[2\] 不是非負整數/)
            }
            //座標上限: 恰在上限者可, 逾者(如直接給了大地座標)拒絕並說明須為相對座標
            assert.equal(run(set('position', 1, COORD_MAX)).length, 2)
            assert.equal(run(set('position', 1, -COORD_MAX)).length, 2)
            for (let v of [COORD_MAX * 1.01, -COORD_MAX * 1.01]) assert.throws(() => run(set('position', 1, v)), /position\[1\] 之絕對值逾 1000000 公尺, 座標須為相對於原點/)
            assert.equal(run(set('normal', 1, COORD_MAX * 10)).length, 2) //法向不論長度
            assert.throws(() => run(set('normal', 1, 1e300)), /normal\[1\]/) //轉為單精度後成為無限大者除外
        })

        it('MG7 各數值型別轉為繪製所用之型別且值不變, 已是者沿用, 傳入者不被改寫', function() {
            let P = [5, 0, 0, 10, 0, 0, 0, 10, 0]
            let N = [0, 0, 1, 0, 0, 1, 0, 0, 1]
            let I = [2, 1, 0]
            for (let T of [Float32Array, Float64Array, Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array, Int32Array, Uint32Array, Array]) {
                let src = { position: T.from(P), normal: T.from(N), index: T.from(I) }
                let [r] = readMeshs([src])
                assert.deepEqual([r.position.constructor, r.normal.constructor, r.index.constructor], [Float32Array, T === Int16Array ? Int16Array : Float32Array, Uint32Array], T.name) // MG-type
                assert.deepEqual([[...r.position], [...r.normal], [...r.index]], [P, N, I], T.name)
                assert.deepEqual([[...src.position], [...src.normal], [...src.index]], [P, N, I], T.name)
            }
            let m = tri()
            let [r] = readMeshs([m])
            assert.ok(r.position === m.position && r.normal === m.normal && r.index === m.index, '已是所用型別者不複製')
        })

        it('MG8 全部網格皆為空者拋錯; 只有部分為空者照常', function() {
            let none = { position: new Float32Array(0), normal: new Float32Array(0), index: new Uint32Array(0) }
            assert.throws(() => readMeshs([none, tri({ index: new Uint32Array(0) })]), /沒有任何三角形/)
            assert.equal(readMeshs([none, tri()]).length, 2)
        })
    })

    describe('findSkins', function() {

        it('MG9 隨機分區之方格: 各組三角形數與界面數同標記直接數得者, 合起來恰為原三角形去掉重複之一側', function() {
            let seed = 7
            let rnd = () => {
                seed = (seed * 1103515245 + 12345) % 2147483648
                return seed / 2147483648
            }
            for (let c = 0; c < 12; c++) {
                let labels = {}
                for (let i = 0; i < 64; i++) if (rnd() < 0.8) labels[[i % 4, (i >> 2) % 4, i >> 4].join(',')] = Math.floor(rnd() * 4)
                let size = [1, 0.25, 128, 4096][c % 4]
                let { meshs, expect } = genVoxels(labels, 4, size)
                let { skins, numShared } = findSkins(meshs)
                let got = {}
                skins.forEach(({ inner, outer, index }) => {
                    let id = outer < 0 ? `${inner},-1` : `${Math.min(inner, outer)},${Math.max(inner, outer)}`
                    got[id] = (got[id] || 0) + index.length / 3
                })
                assert.deepEqual(got, expect, `第 ${c} 組`) // MG-skin
                assert.equal(numShared, Object.entries(expect).reduce((s, [k, v]) => s + (k.endsWith('-1') ? 0 : v), 0))
                //每個留下之三角形皆為 inner 之原三角形
                let all = new Set(listTriangles(meshs.map((m, k) => ({ ...m, inner: k, outer: '' }))))
                let ts = listTriangles(skins).map((s) => s.replace(/\/-?\d+:/, '/:'))
                assert.ok(ts.every((s) => all.has(s)) && new Set(ts).size === ts.length)
                //只留所用之頂點, 且各索引皆在範圍內
                skins.forEach(({ position, normal, index }) => {
                    assert.equal(new Set(index).size, position.length / 3)
                    assert.equal(normal.length, position.length)
                    assert.ok(index.every((v) => v < position.length / 3))
                })
            }
        })

        it('MG10 容差: 頂點先取到 1 公厘再比對, 相差在同一公厘內者視為共用, 差 1 公分者不共用', function() {
            let run = (d) => {
                let { meshs } = genVoxels({ '0,0,0': 0, '1,0,0': 1 }, 2)
                meshs[1].position = meshs[1].position.map((v, i) => (i % 3 === 0 ? v + d : v))
                return findSkins(meshs).numShared
            }
            assert.deepEqual([0, 0.0004, 0.01].map(run), [2, 2, 0])
        })

        it('MG11 面積為 0 者、同一部位內重複者略去; 三個部位之同一面只有前兩者配成共用', function() {
            let a = tri({ index: Uint32Array.from([0, 1, 2, 0, 0, 1, 0, 1, 1, 1, 0, 1, 1, 2, 0, 2, 0, 1]) }) //第 2～4 個退化, 第 5、6 個與第 1 個相同
            let r = findSkins([a])
            assert.deepEqual([r.skins.length, r.skins[0].index.length, r.numShared], [1, 3, 0]) // MG-skin
            let back = tri({ index: Uint32Array.from([0, 2, 1]) })
            r = findSkins([tri(), back, back])
            assert.deepEqual([r.numShared, r.skins.map((v) => [v.inner, v.outer, v.index.length / 3])], [1, [[0, 1, 1], [2, -1, 1]]])
            r = findSkins([tri(), back, tri()]) //與界面同向之第三個部位自成一面
            assert.deepEqual([r.numShared, r.skins.map((v) => [v.inner, v.outer])], [1, [[0, 1], [2, -1]]])
            //同一部位之正反兩面不是共用面
            r = findSkins([tri({ index: Uint32Array.from([0, 1, 2, 0, 2, 1]) })])
            assert.deepEqual([r.numShared, r.skins[0].index.length], [0, 6])
        })

        it('MG13 README 之範例: 資料有效, 各三角形自外側看為逆時針, 兩層之界面確為共用', async function() {
            let s = fs.readFileSync(new URL('../README.md', import.meta.url), 'utf8').replace(/\r\n/g, '\n')
            let i = s.indexOf('function genBox(')
            let code = s.slice(i, s.indexOf('export default {', i))
            let { meshs } = readModel((await import(`data:text/javascript,${encodeURIComponent(`${code}; export default getModel()`)}`)).default)
            for (let { position, normal, index } of meshs) {
                for (let t = 0; t < index.length; t += 3) {
                    let [a, b, c] = [0, 1, 2].map((k) => [...position.slice(index[t + k] * 3, index[t + k] * 3 + 3)])
                    let [u, v] = [b, c].map((p) => p.map((w, k) => w - a[k]))
                    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
                    let len = Math.hypot(...n)
                    assert.deepEqual(n.map((w) => w / len + 0), [...normal.slice(index[t] * 3, index[t] * 3 + 3)].map((w) => w + 0))
                }
            }
            assert.equal(findSkins(readMeshs(meshs)).numShared, 2) // MG-skin
        })

        it('MG14 各部位之頂點皆不重複而只有最後兩個部位相接者, 仍找得到該共用面', function() {
            let at = (i, o) => tri({ position: tri().position.map((v, c) => (c % 3 === 0 ? v + i * 10 : v)), ...o })
            let meshs = Array.from({ length: 12 }, (v, i) => at(i))
            meshs.push(at(11, { index: Uint32Array.from([0, 2, 1]) }))
            let { skins, numShared } = findSkins(meshs)
            assert.equal(numShared, 1) // MG-skin
            assert.deepEqual(skins.map((v) => [v.inner, v.outer, v.position[0]]), meshs.slice(1).map((m, i) => [i, i === 11 ? 12 : -1, i * 10]))
        })

        it('MG16 不同位置之頂點不因雜湊落在同一格而視為同一點: 各種間距之三角形皆留下', function() {
            for (let i = 1; i <= 300; i++) {
                let { skins } = findSkins([tri({ position: Float32Array.from([0, 0, 0, i, 0, 0, 0, i, 0]) })])
                assert.deepEqual(skins.map((v) => [...v.position]), [[0, 0, 0, i, 0, 0, 0, i, 0]]) // MG-skin
            }
        })

        it('MG17 大量三角形共用頂點與邊、正反與重複混雜: 與逐筆比對所得者相同', function() {
            let seed = 11
            let rnd = (n) => {
                seed = (seed * 1103515245 + 12345) % 2147483648
                return Math.floor(seed / 2147483648 * n)
            }
            let position = Float32Array.from({ length: 36 }, (v, i) => (i % 3 === 0 ? i / 3 : (i * 7) % 5))
            for (let c = 0; c < 20; c++) {
                let meshs = Array.from({ length: 3 }, () => ({ position, normal: position, index: Uint32Array.from({ length: 450 }, () => rnd(12)) }))
                //直接作法: 相同三個頂點者依先後逐筆比對
                let kept = []
                let num = 0
                meshs.forEach(({ index }, k) => {
                    for (let i = 0; i < index.length; i += 3) {
                        let vs = [...index.slice(i, i + 3)]
                        if (new Set(vs).size < 3) continue
                        let id = [...vs].sort((a, b) => a - b).join()
                        let turn = [[0, 1, 2], [1, 2, 0], [2, 0, 1]].map((o) => o.map((j) => vs[j]).join()).includes(id) //頂點之次序是否為由小到大之輪轉
                        let q = kept.find((v) => v.id === id && ((v.turn !== turn && v.outer === -1 && v.inner !== k) || (v.turn === turn && v.inner === k) || (v.turn !== turn && v.outer === k)))
                        if (!q) kept.push({ id, turn, inner: k, outer: -1, position, index: vs })
                        else if (q.turn !== turn && q.outer === -1 && q.inner !== k) {
                            q.outer = k
                            num++
                        }
                    }
                })
                let { skins, numShared } = findSkins(meshs)
                assert.equal(numShared, num) // MG-skin
                assert.deepEqual(listTriangles(skins), listTriangles(kept))
            }
        })

        it('MG15 沿任一軸等間距之座標不使編號變慢: 8 萬個頂點 1 秒內完成', function() {
            //間距 0.256 公尺即 256 公厘, 低位元全同; 正確者約 0.05 秒, 只少算一個分量者亦逾 5 秒。取 3 次之最小, 不受其他程式短暫占用影響
            let n = 40000
            for (let axis = 0; axis < 3; axis++) {
                let position = new Float32Array(n * 6)
                let index = new Uint32Array((n - 1) * 6)
                for (let i = 0; i < n; i++) {
                    for (let s = 0; s < 2; s++) {
                        position[(i * 2 + s) * 3 + axis] = i * 0.256
                        position[(i * 2 + s) * 3 + (axis + 1) % 3] = s
                    }
                    if (i > 0) index.set([i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1], (i - 1) * 6)
                }
                let ms = Infinity
                for (let c = 0; c < 3 && ms >= 1000; c++) {
                    let t0 = performance.now()
                    let { skins } = findSkins([{ position, normal: new Float32Array(position.length), index }])
                    ms = Math.min(ms, performance.now() - t0)
                    assert.equal(skins[0].index.length, index.length)
                }
                assert.ok(ms < 1000, `第 ${axis} 軸 ${Math.round(ms)} ms`) // MG-skin
            }
        })

        it('MG12 不改寫傳入之網格; 法向之型別沿用', function() {
            let { meshs } = genVoxels({ '0,0,0': 0, '0,0,1': 1 }, 2)
            meshs[0].normal = Int16Array.from(meshs[0].normal, (v) => v * 32767)
            let keep = meshs.map((m) => [[...m.position], [...m.normal], [...m.index]])
            let { skins } = findSkins(meshs)
            assert.deepEqual(meshs.map((m) => [[...m.position], [...m.normal], [...m.index]]), keep)
            assert.deepEqual([...new Set(skins.map((v) => `${v.inner}${v.normal.constructor.name}`))].sort(), ['0Int16Array', '1Float32Array'])
        })
    })
})
