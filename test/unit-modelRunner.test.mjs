// 三維模型之背景計算(R33): modelRunner.mjs 之排程與改用主執行緒, 及執行緒程式(modelWorkerInline.mjs)之輸出
//
// Worker 換成由測試觸發訊息與錯誤之替身; 真實執行緒於瀏覽器內之載入由 e2e-model 驗
// 規格句(以下代稱):
//   MR-one   一次一個模型, 各用一個執行緒而於結束時終止; 其 Blob 網址於載入後釋放
//   MR-down  執行緒不能用者(建構拋錯、載入失敗、逾時未載入), 該項與其後者改於主執行緒計算並略過簡化, 只說明一次
//   MR-late  已得完整之面後才失敗者, 只缺簡化而不重算
//   MR-stop  取消或釋放後不再回報, 不留執行緒與計時器
//   MR-data  資料有誤為該模型之錯誤, 不視為執行緒不能用
//   MR-work  執行緒之輸出與主執行緒同一函數之結果相同; 逾三角形數者另有簡化, 邊界不動
import assert from 'assert/strict'
import { mock } from 'node:test'
import { createModelRunner } from '../src/js/model/modelRunner.mjs'
import { findSkins } from '../src/js/model/findSkins.mjs'
import source from '../src/js/model/modelWorkerInline.mjs'

let tri = (x = 0) => ({ position: Float32Array.from([x, 0, 0, x + 1, 0, 0, x, 1, 0]), normal: Float32Array.from([0, 0, 1, 0, 0, 1, 0, 0, 1]), index: Uint32Array.from([0, 1, 2]) })
let bad = () => ({ ...tri(), index: Uint32Array.from([0, 1, 9]) })
let tick = () => new Promise((resolve) => setImmediate(resolve))

describe('三維模型之背景計算(R33)', function() {
    let g0 = {}
    let ws = [] //替身
    let urls = new Set() //未釋放之 Blob 網址
    let isThrow = false
    let downs = []
    let runner = null
    let gen = () => {
        runner = createModelRunner({ source: '/* worker */', numLite: 10, onDown: (s) => downs.push(s) })
        return runner
    }
    //送出一項並記錄所回報者
    let run = (meshs = [tri()]) => {
        let r = { got: [] }
        r.cancel = runner.run(meshs, (d) => r.got.push(d.type === 'error' ? `error:${d.msg}` : d.type))
        return r
    }

    beforeEach(function() {
        ws = []; downs = []; isThrow = false
        urls.clear()
        g0 = { Worker: globalThis.Worker, createObjectURL: URL.createObjectURL, revokeObjectURL: URL.revokeObjectURL }
        URL.createObjectURL = (blob) => {
            assert.deepEqual([blob.type, blob.size], ['text/javascript', '/* worker */'.length])
            let url = `blob:x/${ws.length}-${urls.size}`
            urls.add(url)
            return url
        }
        URL.revokeObjectURL = (url) => urls.delete(url)
        globalThis.Worker = class {
            constructor(url) {
                if (isThrow) throw new Error('blocked')
                assert.ok(urls.has(url))
                this.sent = []
                this.alive = true
                ws.push(this)
            }

            postMessage(d) {
                this.sent.push(d)
            }

            terminate() {
                this.alive = false
            }

            send(data) {
                if (this.alive && this.onmessage) this.onmessage({ data })
            }

            fail(message) {
                let e = {
                    message,
                    isHandled: false,
                    preventDefault: () => {
                        e.isHandled = true
                    }
                }
                if (this.onerror) this.onerror(e)
                return e.isHandled
            }
        }
    })
    afterEach(function() {
        if (runner) runner.dispose()
        mock.timers.reset()
        globalThis.Worker = g0.Worker
        URL.createObjectURL = g0.createObjectURL
        URL.revokeObjectURL = g0.revokeObjectURL
    })

    it('MR1 一次一個, 依序執行; 載入後釋放網址, 結束即終止執行緒', function() {
        gen()
        let meshs = [tri()]
        let a = run(meshs)
        let b = run()
        assert.deepEqual([ws.length, urls.size, ws[0].sent.length, ws[0].sent[0].numLite], [1, 1, 1, 10]) // MR-one
        assert.ok(ws[0].sent[0].meshs === meshs)
        ws[0].send({ type: 'ready' })
        assert.equal(urls.size, 0)
        ws[0].send({ type: 'full', isEnd: false })
        assert.deepEqual([a.got, ws.length, ws[0].alive], [['full'], 1, true])
        ws[0].send({ type: 'lite' })
        assert.deepEqual([a.got, ws.length, ws[0].alive], [['full', 'lite'], 2, false])
        ws[1].send({ type: 'ready' })
        ws[1].send({ type: 'full', isEnd: true })
        assert.deepEqual([b.got, ws[1].alive, urls.size, downs], [['full'], false, 0, []])
    })

    it('MR2 建構時拋錯者, 該項與其後者皆於主執行緒計算, 不再嘗試執行緒, 只說明一次; run 先返回才回報', async function() {
        gen()
        isThrow = true
        let a = run()
        let b = run()
        assert.deepEqual([a.got, b.got], [[], []])
        await tick()
        assert.deepEqual([a.got, b.got, downs, runner.isDown(), urls.size], [['full'], ['full'], ['blocked'], true, 0]) // MR-down
        isThrow = false
        let c = run([bad()])
        await tick()
        assert.deepEqual([c.got, ws.length, downs.length], [['error:meshs[0].index[2] 超出頂點數 3'], 0, 1])
    })

    it('MR3 載入失敗(error 事件)者改於主執行緒計算, 且不成為頁面之未處理錯誤; 沒有訊息者亦有說明', async function() {
        for (let [msg, reason] of [['no script', 'no script'], [undefined, 'worker error']]) {
            downs = []; ws = []
            gen()
            let a = run()
            let b = run()
            assert.equal(ws[0].fail(msg), true)
            await tick()
            assert.deepEqual([a.got, b.got, downs, ws.length, ws[0].alive, urls.size], [['full'], ['full'], [reason], 1, false, 0]) // MR-down
        }
    })

    it('MR4 15 秒未載入者改於主執行緒計算; 已載入者不論計算多久皆等候', async function() {
        mock.timers.enable({ apis: ['setTimeout'] })
        gen()
        let a = run()
        ws[0].send({ type: 'ready' })
        mock.timers.tick(3600000)
        await tick()
        assert.deepEqual([a.got, downs], [[], []]) // MR-down
        ws[0].send({ type: 'full', isEnd: true })
        let b = run()
        mock.timers.tick(14999)
        assert.deepEqual(downs, [])
        mock.timers.tick(1)
        await tick()
        assert.deepEqual([a.got, b.got, downs, ws[1].alive], [['full'], ['full'], ['worker timeout'], false])
    })

    it('MR5 已得完整之面後才失敗者(如簡化時記憶體不足)不重算, 其後者於主執行緒計算', async function() {
        gen()
        let a = run()
        let b = run()
        ws[0].send({ type: 'ready' })
        ws[0].send({ type: 'full', isEnd: false })
        ws[0].fail('out of memory')
        await tick()
        assert.deepEqual([a.got, b.got, downs], [['full'], ['full'], ['out of memory']]) // MR-late
    })

    it('MR6 訊息不能還原者(messageerror)亦改於主執行緒計算', async function() {
        gen()
        let a = run()
        ws[0].onmessageerror()
        await tick()
        assert.deepEqual([a.got, downs], [['full'], ['worker message error']]) // MR-down
    })

    it('MR7 資料有誤只影響該模型, 其後者照常用執行緒', function() {
        gen()
        let a = run([bad()])
        let b = run()
        ws[0].send({ type: 'ready' })
        ws[0].send({ type: 'error', msg: 'x' })
        ws[1].send({ type: 'full', isEnd: true })
        assert.deepEqual([a.got, b.got, downs, ws.map((w) => w.alive)], [['error:x'], ['full'], [], [false, false]]) // MR-data
    })

    it('MR8 取消: 等候中者不執行, 進行中者終止並換下一個, 於主執行緒者不回報; 重複取消無作用', async function() {
        gen()
        let a = run()
        let b = run()
        let c = run()
        b.cancel()
        a.cancel(); a.cancel()
        assert.deepEqual([ws.length, ws[0].alive, urls.size], [2, false, 1]) // MR-stop
        ws[0].send({ type: 'full', isEnd: true })
        ws[1].send({ type: 'full', isEnd: true })
        assert.deepEqual([a.got, b.got, c.got], [[], [], ['full']])
        isThrow = true
        let d = run()
        let e = run()
        d.cancel()
        await tick()
        assert.deepEqual([d.got, e.got], [[], ['full']])
        //已改於主執行緒之後才送出者
        let f = run()
        let g = run()
        f.cancel()
        await tick()
        assert.deepEqual([f.got, g.got], [[], ['full']])
    })

    it('MR9 釋放: 進行中者終止, 等候中者不執行, 不留計時器與網址', async function() {
        mock.timers.enable({ apis: ['setTimeout'] })
        gen()
        let a = run()
        let b = run()
        runner.dispose()
        ws[0].send({ type: 'full', isEnd: true })
        mock.timers.tick(20000)
        await tick()
        assert.deepEqual([a.got, b.got, ws.length, ws[0].alive, urls.size, downs], [[], [], 1, false, 0, []]) // MR-stop
        isThrow = true
        gen()
        let c = run()
        runner.dispose()
        await tick()
        assert.deepEqual(c.got, [])
    })

    it('MR10 回報之函數內再送出或取消者, 次序不變', async function() {
        gen()
        let got = []
        runner.run([tri()], () => {
            got.push('a')
            runner.run([tri()], () => got.push('c'))
        })
        runner.run([tri()], () => got.push('b'))
        for (let i = 0; i < 3; i++) ws[i].send({ type: 'full', isEnd: true })
        assert.deepEqual(got, ['a', 'b', 'c']) // MR-one
    })

    describe('執行緒之程式', function() {
        //以執行緒之原始碼(入版控之內嵌檔)原樣執行, self 換成收集訊息者
        let work = async(meshs, numLite) => {
            let got = []
            let isEnd = null
            let end = new Promise((resolve) => {
                isEnd = resolve
            })
            let self = {
                postMessage: (d, trans = []) => {
                    got.push({ ...d, trans })
                    if (d.type === 'error' || d.type === 'lite' || d.isEnd) isEnd()
                }
            }
            // eslint-disable-next-line no-new-func
            new Function('self', source)(self)
            assert.equal(got[0].type, 'ready')
            self.onmessage({ data: { meshs, numLite } })
            await end
            return got.slice(1)
        }
        //n*n 格之波浪面
        let wave = (n) => {
            let position = []
            let index = []
            for (let j = 0; j <= n; j++) {
                for (let i = 0; i <= n; i++) position.push(i, j, Math.sin(i / 9) * Math.cos(j / 9) * 3)
            }
            for (let j = 0; j < n; j++) {
                for (let i = 0; i < n; i++) {
                    let k = j * (n + 1) + i
                    index.push(k, k + 1, k + n + 2, k, k + n + 2, k + n + 1)
                }
            }
            return { position: Float32Array.from(position), normal: Float32Array.from(position, (v, i) => (i % 3 === 2 ? 1 : 0)), index: Uint32Array.from(index) }
        }
        let same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i])

        it('MR11 未逾三角形數者只送完整之面, 與主執行緒之結果相同, 緩衝以移交方式送出', async function() {
            let meshs = [wave(20), tri(5)]
            let got = await work(meshs, 1000)
            assert.deepEqual(got.map((v) => [v.type, v.isEnd, v.trans.length]), [['full', true, 6]]) // MR-work
            let { skins } = findSkins(meshs)
            assert.ok(skins.every((s, i) => ['position', 'normal', 'index'].every((k) => same(s[k], got[0].skins[i][k])) && s.inner === got[0].skins[i].inner && s.outer === got[0].skins[i].outer))
        })

        it('MR12 逾三角形數者另送簡化後之索引: 數量下降, 只指向原頂點, 邊界之頂點全數保留', async function() {
            let n = 60
            let [full, lite] = await work([wave(n)], 1500)
            assert.deepEqual([full.type, full.isEnd, full.trans.length, lite.type, lite.lites.length], ['full', false, 0, 'lite', 1]) // MR-work
            let { position, index } = full.skins[0]
            let ix = lite.lites[0]
            assert.ok(ix.length < index.length / 2, `簡化後 ${ix.length / 3} 個三角形`)
            assert.ok(ix.length % 3 === 0 && ix.every((v) => v < position.length / 3))
            let isEdge = (v) => [0, n].includes(position[v * 3]) || [0, n].includes(position[v * 3 + 1])
            assert.equal(new Set([...ix].filter(isEdge)).size, n * 4)
        })

        it('MR13 資料有誤者送出 error, 不送面', async function() {
            let got = await work([tri(), bad()], 1000)
            assert.deepEqual(got.map((v) => [v.type, v.msg]), [['error', 'meshs[1].index[2] 超出頂點數 3']]) // MR-data
        })
    })
})
