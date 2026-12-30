// unit: style 型底圖之樣式檔下載與恢復(src/js/baseMapStyles.mjs、basemapManager.addBaseMapStyles、元件之接線)
//
// 規格句(規則帳本 R22〈樣式檔之下載與恢復〉, 以下代稱):
//   S-lazy  首次要顯示時才下載; 未顯示者不下載。可見者取得後即加入地圖, 不等其他底圖
//   S-fail  失敗指連線中斷或非 2xx、內容不是樣式檔、單次下載滿 30 秒未完成(含本體)、內容無法套用; 處置相同: 仍為可見時於失敗後 3、10、30 秒各自動重新下載一次(共 3 次)
//   S-warn  每一次顯示嘗試(含其自動再試)只給一則 console.warn, 含目前可見條目之名稱, 不含網址與堆疊
//   S-stop  停止後只有再次點選或結構變更才開始新嘗試; 切換他筆、改名稱、順序、透明度皆不下載也不警告
//   S-cache 曾失敗之網址(全頁共用, 下載成功即清除)其後之下載一律 cache: 'reload'; 未曾失敗者照瀏覽器預設
//   S-keep  全頁共用之樣式檔最多 64 份(逾者移除最久未使用者), 曾失敗之網址最多 256 筆(逾者移除最早者); 已在地圖上之底圖不受影響, 移除者需要時再下載
//   S-stale 過期結果一律不套用
//   S-late  回應到達時同一網址已由同頁他圖台取得者, 該次回應不論成敗與內容皆不採用: 以既有內容加入地圖, 不覆寫、不刪除、不警告、不記為曾失敗
//   S-add   補加只動該底圖自己之來源與圖層, 插在清單順序所定之位置
//   S-asset 字型與圖示來源於 style 型底圖加入地圖時及由隱藏轉為可見時改為該份之設定, 相同者不動作; 字型於加入圖層前設定, 圖示於全部加入成功後才設定;
//           內容無法套用者不碰圖示來源, 字型來源還原(原無者還原為沒有); 設定圖示來源前先中止本套件前一次起始而未完成之圖示載入(使用端自行起始者不碰), 不能中止時照常設定;
//           中止不及而仍換上者, 完成時現行者已結束即以現行之來源重設(現行者未結束、樣式已換、使用端已改設來源者不重設); 元件銷毀時先中止, 其後不再重設;
//           已無可見之 style 型底圖(隱藏、改選他型、清單清空)時亦中止, 其後再顯示該來源者重新載入
//   S-tab   狀態與事件表(各格之處置)
//   S-op    (R22 第 8 點)底圖之操作(面板與公開方法)以執行當下之 opt 清單為準: 清單已改而監看尚未執行者, 先以監看之處理路徑處理完再操作; 其後監看到來時不重做;
//           寫回只寫到現行清單所由來之那一份; 每次操作只比對底圖清單, 不讀取資料圖層
//
// 時間以 node:test 之假時鐘推進(不真等); fetch 以替身扣住, 由測試決定何時回應。真瀏覽器之行為由 test/e2e-basemapstyle.test.mjs 驗證。
import assert from 'assert/strict'
import { mock } from 'node:test'
import Vue from 'vue'
import { createBaseMapStyleLoader, getBaseMapStyle, needBaseMapStyle, setBaseMapSprite, stopBaseMapSprite, isBaseMapSpriteHalted, resumeBaseMapSprite } from '../src/js/baseMapStyles.mjs'
import { applyBaseMaps, addBaseMapStyles } from '../src/js/basemapManager.mjs'
import { loadWithStubs, removeTmp } from './tools/loadWithStubs.mjs'

let seq = 0
let genUrl = (tag = 's') => `https://style.example/${tag}${++seq}.json` //樣式檔全頁共用, 各案用不同網址
let genStyle = (color = '#fff') => ({ version: 8, sources: { v: { type: 'vector', url: 'https://style.example/tj.json' } }, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': color } }, { id: 'w', type: 'fill', source: 'v' }] })
let bmStyle = (name, url, ext) => ({ name, type: 'style', url, colorShade: 'light', visible: true, ...ext })
let bmRaster = (name, ext) => ({ name, url: `https://tile.example/${name}/{z}/{x}/{y}.png`, colorShade: 'light', visible: false, ...ext })
//微任務與已排入之回應皆處理完(setImmediate 不受假時鐘影響)
let each = (arr, fn) => (arr || []).slice().forEach(fn)
let flush = async () => {
    for (let i = 0; i < 3; i++) await new Promise((resolve) => setImmediate(resolve))
}
let tick = async (ms) => {
    mock.timers.tick(ms)
    await flush()
}

describe('unit-baseMapStyles', function() {

    let reqs = [] //已送出之請求: { url, signal, cache, ok(style)、bad(kind)、stall() }
    let warns = []
    let errors = []
    let keep = {}
    beforeEach(function() {
        reqs = []
        warns = []
        errors = []
        keep = { fetch: globalThis.fetch, warn: console.warn, error: console.error }
        //刻意不理會 signal: 過期之回應仍會到達, 須由身分比對擋下
        globalThis.fetch = (url, opt) => new Promise((resolve, reject) => {
            let reply = (r) => resolve({ ok: true, status: 200, json: async () => r })
            reqs.push({
                url,
                signal: opt.signal,
                cache: opt.cache,
                ok: async (st = genStyle()) => {
                    reply(st)
                    await flush()
                },
                //已回應而本體一直未傳完
                stall: async () => {
                    resolve({ ok: true, status: 200, json: () => new Promise(() => {}) })
                    await flush()
                },
                bad: async (kind = 'network') => {
                    if (kind === 'network') reject(new TypeError('Failed to fetch'))
                    if (kind === 'http') resolve({ ok: false, status: 503, json: async () => genStyle() })
                    if (kind === 'html') {
                        resolve({
                            ok: true,
                            status: 200,
                            json: async () => {
                                throw new SyntaxError('Unexpected token <')
                            },
                        })
                    }
                    if (kind === 'array') reply([])
                    if (kind === 'null') reply(null)
                    if (kind === 'nolayers') reply({ error: 'not found' })
                    await flush()
                },
            })
        })
        console.warn = (...a) => warns.push(a)
        console.error = (...a) => errors.push(a)
        mock.timers.enable({ apis: ['setTimeout'] })
    })
    afterEach(function() {
        mock.timers.reset()
        globalThis.fetch = keep.fetch
        console.warn = keep.warn
        console.error = keep.error
    })
    after(function() {
        removeTmp('unit-baseMapStyles')
    })

    //下載器及其圖台之替身: 可見、已下載而未在地圖上者加入地圖並計次(n); bad 內之網址為內容無法套用
    let genLoader = () => {
        let list = []
        let on = new Set()
        let r = { n: 0, bad: new Set() }
        let { sync, dispose } = createBaseMapStyleLoader(() => {
            let bads = []
            each(list, (bm) => {
                if (!needBaseMapStyle(bm) || !getBaseMapStyle(bm.url) || on.has(bm.url)) return
                if (r.bad.has(bm.url)) return bads.push(bm.url)
                on.add(bm.url)
                r.n++
            })
            return bads
        })
        r.loader = {
            dispose,
            sync: (v, restart) => {
                list = v
                sync(v, restart)
            },
        }
        return r
    }
    let urls = () => reqs.map((r) => r.url)
    let caches = () => reqs.map((r) => r.cache)
    let last = () => reqs[reqs.length - 1]

    describe('下載器', function() {

        it('SL1 只下載可見之 style 型底圖; 首次要顯示時才下載; 已取得者全頁不再下載', async function() {
            let [a, b, c] = [genUrl(), genUrl(), genUrl()]
            let t = genLoader()
            let list = [bmStyle('A', a), bmStyle('B', b, { visible: false }), bmStyle('C', c, { colorShade: '', visible: false }), bmRaster('R', { visible: true }), bmStyle('空', '', {}), bmStyle('缺', undefined, {})]
            t.loader.sync(list)
            assert.deepEqual(urls(), [a]) //S-lazy: 未顯示者、非 style 型、url 無效者不下載
            t.loader.sync(list)
            assert.deepEqual(urls(), [a]) //S-tab 抓取中×顯示: 不重複下載
            await reqs[0].ok()
            assert.equal(t.n, 1)
            assert.deepEqual(getBaseMapStyle(a), genStyle())
            list[0].visible = false
            list[1].visible = true
            t.loader.sync(list)
            assert.deepEqual(urls(), [a, b]) //S-lazy: 首次切換到時才下載
            await reqs[1].ok()
            list[0].visible = true
            t.loader.sync(list, true)
            genLoader().loader.sync(list)
            assert.deepEqual(urls(), [a, b]) //S-tab 成功×顯示: 不下載(另一個圖台亦同)
            assert.deepEqual(warns, [])
        })

        it('SL2 一份樣式檔不回應或失敗時, 另一份取得後即可使用', async function() {
            let [hang, bad, good] = [genUrl(), genUrl(), genUrl()]
            let t = genLoader()
            t.loader.sync([bmStyle('H', hang, { colorShade: '' }), bmStyle('B', bad, { colorShade: '' }), bmStyle('G', good)])
            assert.deepEqual(urls(), [hang, bad, good])
            await reqs[1].bad()
            assert.equal(t.n, 0)
            await reqs[2].ok()
            assert.equal(t.n, 1) //S-lazy: 不等其他底圖
            assert.ok(getBaseMapStyle(good) !== null && getBaseMapStyle(hang) === null)
            t.loader.dispose()
        })

        for (let kind of ['network', 'http', 'html', 'array', 'null', 'nolayers']) {
            it(`SL3 失敗(${kind}): 於失敗後 3、10、30 秒各再試一次, 共 3 次後停止; 全程只警告一則`, async function() {
                let u = genUrl()
                let t = genLoader()
                t.loader.sync([bmStyle('測試底圖', u)])
                await last().bad(kind)
                let n = 1
                for (let ms of [3000, 10000, 30000]) {
                    await tick(ms - 1)
                    assert.equal(reqs.length, n, `未滿 ${ms} ms 不得再試`) //S-fail
                    await tick(1)
                    n++
                    assert.equal(reqs.length, n, `滿 ${ms} ms 須再試`) //S-fail
                    await last().bad(kind)
                }
                await tick(600000)
                assert.equal(reqs.length, 4) //S-fail: 共 3 次
                assert.equal(t.n, 0)
                assert.equal(getBaseMapStyle(u), null) //失敗不記為已完成
                assert.equal(warns.length, 1) //S-warn
                assert.equal(warns[0].length, 1, '不附錯誤物件')
                assert.ok(warns[0][0].includes('測試底圖') && !/https?:|style\.example|\n/.test(warns[0][0]), warns[0][0]) //S-warn: 含名稱, 不含網址與堆疊
                assert.deepEqual(errors, [])
            })
        }

        it('SL4 再試成功即可使用, 其後不再下載', async function() {
            let u = genUrl()
            let t = genLoader()
            t.loader.sync([bmStyle('A', u)])
            await last().bad()
            await tick(3000)
            await last().bad('http')
            await tick(10000)
            await last().ok()
            assert.equal(t.n, 1)
            assert.ok(getBaseMapStyle(u) !== null)
            await tick(600000)
            assert.equal(reqs.length, 3)
            assert.equal(warns.length, 1) //S-warn
        })

        it('SL5 抓取中切走: 請求中止, 遲到之回應(成功或失敗)不套用、不警告、不再試; 切回後以新請求為準', async function() {
            let u = genUrl()
            let t = genLoader()
            let on = [bmStyle('A', u)]
            let off = [bmStyle('A', u, { visible: false })]
            t.loader.sync(on)
            t.loader.sync(off)
            assert.equal(reqs[0].signal.aborted, true) //S-tab 抓取中×切走
            t.loader.sync(on)
            assert.equal(reqs.length, 2)
            t.loader.sync(off)
            t.loader.sync(on)
            await reqs[0].ok(genStyle('#old')) //S-stale: 舊請求之成功不套用
            await reqs[1].bad() //S-stale: 舊請求之失敗不影響現行請求
            assert.equal(t.n, 0)
            assert.equal(getBaseMapStyle(u), null)
            assert.deepEqual(warns, [])
            await tick(29999) //現行請求之時限內
            assert.equal(reqs.length, 3)
            await reqs[2].ok(genStyle('#new'))
            assert.equal(t.n, 1)
            assert.deepEqual(getBaseMapStyle(u), genStyle('#new'))
        })

        it('SL6 等待再試或已停止時切走: 計時取消; 切回為新的顯示嘗試(可再警告一則, 間隔重新起算)', async function() {
            let u = genUrl()
            let t = genLoader()
            let on = [bmStyle('A', u)]
            t.loader.sync(on)
            await last().bad()
            await tick(3000)
            await last().bad() //其後應於 10 秒再試
            t.loader.sync([])
            await tick(600000)
            assert.equal(reqs.length, 2) //S-tab 待再試×切走
            t.loader.sync(on)
            assert.equal(reqs.length, 3)
            await last().bad()
            assert.equal(warns.length, 2) //S-warn: 每次顯示嘗試一則
            for (let ms of [3000, 10000, 30000]) {
                await tick(ms)
                await last().bad()
            }
            assert.equal(reqs.length, 6)
            assert.equal(warns.length, 2)
            t.loader.sync([])
            t.loader.sync(on)
            assert.equal(reqs.length, 7) //S-tab 失敗停止×切走後再顯示
            t.loader.dispose()
        })

        it('SL7 失敗後之重新嘗試: 等待再試與已停止者皆只在指定時(全部, 或只該網址)重啟; 抓取中與查無者不動作', async function() {
            let u = genUrl()
            let t = genLoader()
            let on = [bmStyle('A', u)]
            t.loader.sync([], u) //查無工作
            t.loader.sync([], undefined)
            assert.equal(reqs.length, 0)
            t.loader.sync(on)
            t.loader.sync(on, u) //抓取中
            t.loader.sync(on, true)
            assert.equal(reqs.length, 1)
            assert.equal(reqs[0].signal.aborted, false) //S-tab 抓取中×換清單: 沿用
            await last().bad()
            t.loader.sync(on)
            t.loader.sync(on, genUrl()) //指定他筆
            assert.equal(reqs.length, 1) //S-tab 待再試×其他變更: 維持計時
            await tick(3000)
            assert.equal(reqs.length, 2)
            await last().bad()
            t.loader.sync(on, true)
            assert.equal(reqs.length, 3) //S-tab 待再試×換清單: 立即開始新嘗試
            await last().bad()
            t.loader.sync(on, u)
            assert.equal(reqs.length, 4) //S-tab 待再試×再次點選
            await last().bad()
            assert.equal(warns.length, 3)
            await tick(3000)
            assert.equal(reqs.length, 5, '被取代之嘗試不得留下計時')
            await last().bad()
            for (let ms of [10000, 30000]) {
                await tick(ms)
                await last().bad()
            }
            assert.equal(reqs.length, 7)
            t.loader.sync(on)
            t.loader.sync(on, genUrl())
            await tick(600000)
            assert.equal(reqs.length, 7) //S-stop
            assert.equal(warns.length, 3) //S-stop
            t.loader.sync(on, true)
            assert.equal(reqs.length, 8) //S-tab 停止×換清單
            await last().bad()
            for (let ms of [3000, 10000, 30000]) {
                await tick(ms)
                await last().bad()
            }
            t.loader.sync(on, u)
            assert.equal(reqs.length, 12) //S-tab 停止×再次點選
            await last().ok()
            assert.equal(t.n, 1)
        })

        it('SL8 銷毀: 請求中止、計時取消, 其後不套用、不警告、不再試', async function() {
            let [a, b] = [genUrl(), genUrl()]
            let t = genLoader()
            t.loader.sync([bmStyle('A', a), bmStyle('B', b, { colorShade: '' })])
            await reqs[1].bad()
            assert.equal(warns.length, 1)
            t.loader.dispose()
            assert.equal(reqs[0].signal.aborted, true)
            await reqs[0].ok()
            await tick(600000)
            assert.equal(reqs.length, 2) //S-tab 銷毀
            assert.equal(t.n, 0)
            assert.equal(getBaseMapStyle(a), null)
            assert.equal(warns.length, 1)
        })

        it('SL9 換網址: 舊請求之結果不套用, 新網址下載; 等待再試期間已由同頁其他圖台取得者到期即可使用', async function() {
            let [a, b] = [genUrl(), genUrl()]
            let t = genLoader()
            t.loader.sync([bmStyle('A', a)])
            t.loader.sync([bmStyle('A', b)], true)
            assert.deepEqual(urls(), [a, b]) //S-tab 換網址
            await reqs[0].ok()
            assert.equal(t.n, 0)
            assert.equal(getBaseMapStyle(a), null)
            await reqs[1].bad()
            let t2 = genLoader()
            t2.loader.sync([bmStyle('A', b)])
            await reqs[2].ok()
            assert.equal(t2.n, 1)
            await tick(3000)
            assert.equal(reqs.length, 3)
            assert.equal(t.n, 1)
        })

        it('SL10 等待再試、抓取中或已停止, 同一網址已由同頁其他圖台取得: 底圖設定再次套用時即加入, 原請求與計時取消; 其後不重複加入', async function() {
            for (let state of ['waiting', 'loading', 'stopped']) {
                reqs = []
                warns = []
                let u = genUrl()
                let on = [bmStyle('A', u)]
                let t = genLoader()
                let t2 = genLoader()
                t.loader.sync(on)
                if (state !== 'loading') await last().bad()
                if (state === 'stopped') {
                    for (let ms of [3000, 10000, 30000]) {
                        await tick(ms)
                        await last().bad()
                    }
                }
                t2.loader.sync(on)
                let n = reqs.length
                await last().ok()
                assert.deepEqual([t.n, t2.n], [0, 1])
                t.loader.sync(on) //S-tab 其他變更: 不重啟計時, 但已取得者不等到期
                assert.equal(t.n, 1, state)
                if (state === 'loading') assert.equal(reqs[0].signal.aborted, true)
                t.loader.sync(on)
                await tick(600000)
                assert.equal(reqs.length, n)
                assert.equal(t.n, 1, state)
                assert.equal(warns.length, state === 'loading' ? 0 : 1, state)
            }
        })

        for (let kind of ['network', 'http', 'html', 'nolayers', '逾時', '無法套用']) {
            it(`SL11 曾失敗(${kind})之網址其後之下載一律越過瀏覽器快取: 自動再試、切走再切回、同頁其他圖台; 未曾失敗者照預設`, async function() {
                let [u, other] = [genUrl(), genUrl()]
                let t = genLoader()
                let on = [bmStyle('A', u)]
                t.loader.sync(on)
                t.loader.sync([])
                t.loader.sync(on)
                assert.deepEqual(caches(), ['default', 'default']) //S-cache: 切走而中止者不算失敗
                if (kind === '逾時') await tick(30000)
                else if (kind === '無法套用') {
                    t.bad.add(u)
                    await last().ok()
                }
                else await last().bad(kind)
                assert.equal(warns.length, 1, '前提: 已失敗')
                await tick(3000)
                assert.deepEqual(caches().slice(2), ['reload']) //S-cache: 自動再試
                t.loader.sync([])
                t.loader.sync(on)
                assert.deepEqual(caches().slice(3), ['reload']) //S-cache: 切走再切回
                let t2 = genLoader()
                t2.loader.sync([...on, bmStyle('B', other)])
                assert.deepEqual(reqs.slice(4).map((r) => [r.url, r.cache]), [[u, 'reload'], [other, 'default']]) //S-cache: 全頁共用; 只及於該網址
                t.loader.dispose()
                t2.loader.dispose()
            })
        }

        it('SL12 單次下載滿 30 秒(含本體)即中止並視為失敗, 依間隔再試, 全程一則警告; 遲到之回應不套用; 時限內完成者計時取消', async function() {
            let u = genUrl()
            let t = genLoader()
            let on = [bmStyle('A', u)]
            t.loader.sync(on)
            await tick(20000)
            t.loader.sync(on, true) //S-tab 抓取中×換清單: 沿用同一請求, 時限不重新起算
            await tick(9999)
            assert.deepEqual([reqs[0].signal.aborted, warns.length], [false, 0])
            await tick(1)
            assert.deepEqual([reqs[0].signal.aborted, warns.length, reqs.length], [true, 1, 1]) //S-fail
            await tick(2999)
            assert.equal(reqs.length, 1)
            await tick(1)
            assert.equal(reqs.length, 2) //S-fail: 失敗後 3 秒
            await reqs[0].ok() //S-stale
            assert.deepEqual([t.n, getBaseMapStyle(u)], [0, null])
            await reqs[1].stall() //已回應而本體未傳完
            await tick(29999)
            assert.equal(reqs[1].signal.aborted, false)
            await tick(1)
            assert.equal(reqs[1].signal.aborted, true) //S-fail: 含本體
            await tick(10000)
            assert.equal(reqs.length, 3)
            await tick(29999)
            await last().ok()
            assert.equal(t.n, 1)
            await tick(600000)
            assert.deepEqual([reqs.length, warns.length], [3, 1]) //時限內完成者不再計時
            //四次皆逾時: 停止
            reqs = []
            warns = []
            t.loader.sync([bmStyle('B', genUrl())])
            for (let ms of [3000, 10000, 30000]) {
                await tick(30000)
                await tick(ms)
            }
            await tick(600000)
            assert.deepEqual([reqs.length, reqs.filter((r) => r.signal.aborted).length, warns.length], [4, 4, 1])
        })

        it('SL13 切走或銷毀時逾時之計時一併取消: 不警告、不再試、不記為曾失敗; 切回後時限重新起算', async function() {
            for (let end of ['切走', '銷毀']) {
                reqs = []
                let u = genUrl()
                let t = genLoader()
                t.loader.sync([bmStyle('A', u)])
                await tick(29000)
                if (end === '切走') t.loader.sync([])
                else t.loader.dispose()
                await tick(600000)
                assert.deepEqual([reqs.length, warns.length], [1, 0], end) //S-tab
                t = genLoader()
                t.loader.sync([bmStyle('A', u)])
                await tick(29999)
                assert.deepEqual([caches(), warns.length], [['default', 'default'], 0], end) //S-cache
                await last().ok()
                assert.equal(t.n, 1)
            }
        })

        it('SL14 內容無法套用者視同下載失敗: 自已下載者移除, 併入同一次顯示嘗試(一則警告、依間隔重新下載、用盡即停); 停止後只有指定時才重新嘗試', async function() {
            let u = genUrl()
            let t = genLoader()
            let on = [bmStyle('測試底圖', u)]
            t.bad.add(u)
            t.loader.sync(on)
            await last().ok()
            assert.equal(getBaseMapStyle(u), null) //S-fail: 移除
            let n = 1
            for (let [ms, kind] of [[3000, '無法套用'], [10000, 'http'], [30000, '無法套用']]) { //同一次嘗試內各種失敗合計
                t.loader.sync(on)
                await tick(ms - 1)
                assert.equal(reqs.length, n)
                await tick(1)
                n++
                assert.equal(reqs.length, n) //S-fail
                if (kind === 'http') await last().bad(kind)
                else await last().ok()
            }
            t.loader.sync(on)
            await tick(600000)
            assert.deepEqual([reqs.length, warns.length, t.n], [4, 1, 0]) //S-stop、S-warn
            assert.ok(warns[0].length === 1 && warns[0][0].includes('測試底圖') && !/https?:|style\.example|\n/.test(warns[0][0]), warns[0][0]) //S-warn
            t.loader.sync(on, u)
            assert.equal(reqs.length, 5)
            t.bad.clear()
            await last().ok()
            assert.deepEqual([t.n, warns.length], [1, 1])
        })

        it('SL15 已由同頁其他圖台取得而於本圖台無法套用: 自此開始一次嘗試(一則警告, 3 秒後重新下載); 已停止者維持停止', async function() {
            let u = genUrl()
            let on = [bmStyle('A', u)]
            let t = genLoader()
            let t2 = genLoader()
            t2.loader.sync(on)
            await last().ok()
            t.bad.add(u)
            t.loader.sync(on, true) //S-tab 成功×套用失敗
            assert.deepEqual([reqs.length, warns.length], [1, 1])
            await tick(3000)
            assert.deepEqual(caches(), ['default', 'reload'])
            for (let ms of [10000, 30000]) {
                await last().bad()
                await tick(ms)
            }
            await last().bad()
            assert.equal(reqs.length, 4)
            let t3 = genLoader()
            t3.loader.sync(on)
            await last().ok()
            t.loader.sync(on) //S-tab 失敗停止×套用失敗
            await tick(600000)
            assert.deepEqual([reqs.length, warns.length, t.n], [5, 1, 0])
        })

        it('SL16 警告之名稱取失敗當下可見之條目: 兩條目同網址而改選者、抓取中改名者皆用新名稱', async function() {
            let u = genUrl()
            let t = genLoader()
            let list = (k) => [bmStyle('甲', u, { visible: k === 0 }), bmStyle('乙', u, { visible: k === 1 })]
            t.loader.sync(list(0))
            t.loader.sync(list(1))
            assert.equal(reqs.length, 1) //以網址辨識: 沿用同一請求
            await last().bad()
            t.loader.sync(list(0), u)
            await tick(30000)
            t.loader.sync([bmStyle('丙', u)], true)
            t.loader.sync([bmStyle('丁', u)])
            await last().bad()
            assert.deepEqual(warns.map(([s]) => /「(.*)」/.exec(s)[1]), ['乙', '甲', '丁']) //S-warn
            t.loader.dispose()
        })

        for (let kind of ['ok', 'network', 'http', 'html', 'nolayers']) {
            it(`SL17 抓取中而同一網址已由同頁其他圖台取得, 其後到之回應(${kind})不採用: 以既有內容加入, 不覆寫、不警告、不再試`, async function() {
                let u = genUrl()
                let on = [bmStyle('A', u)]
                let [t, t2] = [genLoader(), genLoader()]
                t.loader.sync(on)
                t2.loader.sync(on)
                await reqs[0].ok(genStyle('#first'))
                let first = getBaseMapStyle(u)
                if (kind === 'ok') await reqs[1].ok(genStyle('#late'))
                else await reqs[1].bad(kind)
                assert.equal(getBaseMapStyle(u), first) //S-late
                assert.deepEqual([t.n, t2.n, warns.length], [1, 1, 0]) //S-late
                await tick(600000)
                let t3 = genLoader()
                t3.loader.sync(on)
                assert.deepEqual([t3.n, reqs.length], [1, 2]) //S-late
            })
        }

        it('SL18 抓取中而同一網址已由同頁其他圖台取得, 本圖台之下載逾時: 視同一次失敗, 3 秒後直接加入而不下載', async function() {
            let u = genUrl()
            let on = [bmStyle('A', u)]
            let [t, t2] = [genLoader(), genLoader()]
            t.loader.sync(on)
            t2.loader.sync(on)
            await reqs[0].ok()
            await tick(30000)
            assert.deepEqual([reqs[1].signal.aborted, t2.n, warns.length], [true, 0, 1]) //S-tab 下載逾時
            await tick(3000)
            assert.deepEqual([t2.n, reqs.length, warns.length], [1, 2, 1])
        })
    })

    //假地圖: 記錄圖層之實際疊序與各方法之呼叫
    let genMap = () => {
        let layers = [{ id: 'background', type: 'background' }]
        let sources = {}
        let hs = {}
        let cam = { center: [121, 23.5], zoom: 6 }
        let m = {
            calls: [],
            layers,
            sources,
            getStyle: () => ({ sources: { ...sources }, layers: layers.map((l) => ({ ...l })) }), //同真地圖: 每次為新副本
            getSource: (id) => sources[id],
            getLayer: (id) => layers.find((l) => l.id === id),
            addSource: (id, spec) => {
                if (!spec || !spec.type) throw new Error('The type property must be defined')
                assert.ok(!sources[id], `來源重複 ${id}`)
                m.calls.push(['addSource', id])
                sources[id] = spec
            },
            addLayer: (spec, beforeId) => {
                assert.ok(!m.getLayer(spec.id), `圖層重複 ${spec.id}`)
                m.calls.push(['addLayer', spec.id])
                let i = beforeId === undefined ? layers.length : layers.findIndex((l) => l.id === beforeId)
                assert.ok(i >= 0, `beforeId 不存在 ${beforeId}`)
                layers.splice(i, 0, { ...spec })
            },
            removeLayer: (id) => {
                m.calls.push(['removeLayer', id])
                layers.splice(layers.findIndex((l) => l.id === id), 1)
            },
            removeSource: (id) => {
                m.calls.push(['removeSource', id])
                delete sources[id]
            },
            moveLayer: (id, beforeId) => {
                m.calls.push(['moveLayer', id])
                let [l] = layers.splice(layers.findIndex((v) => v.id === id), 1)
                layers.splice(beforeId === undefined ? layers.length : layers.findIndex((v) => v.id === beforeId), 0, l)
            },
            sets: [], //就地改變顯隱與繪製屬性之紀錄
            setLayoutProperty: (id, k, v) => {
                m.sets.push([id, k, v])
                let l = m.getLayer(id)
                l.layout = { ...l.layout, [k]: v }
            },
            getLayoutProperty: (id, k) => m.getLayer(id).layout[k],
            getGlyphs: () => m.glyphs || null,
            setGlyphs: (v) => {
                m.assets.push(v)
                m.glyphs = v
            },
            getSprite: () => m.sprite ? [{ id: 'default', url: m.sprite }] : [],
            setSprite: (v) => {
                m.assets.push(v)
                m.sprite = v
            },
            assets: [], //已設定之字型與圖示來源, 依先後
            setPaintProperty: (id, k, v) => m.sets.push([id, k, v]),
            setTerrain: () => {},
            getTerrain: () => null,
            on: (k, fn) => (hs[k] = [...(hs[k] || []), fn]),
            once: (k, fn) => m.on(k, fn),
            off: () => {},
            fire: (k, ev) => each(hs[k], (fn) => fn(ev || {})),
            getContainer: () => ({ querySelector: () => ({ offsetHeight: 0 }) }),
            getZoom: () => cam.zoom,
            getMinZoom: () => 0,
            getMaxZoom: () => 22,
            getCenter: () => ({ lat: cam.center[1], lng: cam.center[0] }),
            getPitch: () => 0,
            getBearing: () => 0,
            isMoving: () => false,
            jumpTo: (v) => Object.assign(cam, v),
            setZoom: (zoom) => m.jumpTo({ zoom }),
            panTo: (center) => m.jumpTo({ center }),
            setProjection: () => {},
            remove: () => {
                m.removed = true
            },
        }
        return m
    }
    //仿引擎之圖示載入(maplibre-gl 6.23.1 之 Style.setSprite、addSprite 與 _loadSprite; 真引擎由 e2e-fileprotocol E2E-F11、F13–F16 驗):
    //各次獨立, 完成即換上並通知; 中止者不換而通知錯誤, 但解碼中(late)才中止者仍會換上並通知成功; 結束時一律清空欄位
    let genSpriteMap = (m = {}) => {
        Object.assign(m, { icons: null, loads: [], sprites: [], style: { _spriteRequest: null } })
        let load = (url, completion) => {
            let ctrl = new AbortController()
            let style = m.style //其後換掉者, 引擎清空的仍是原樣式之欄位
            style._spriteRequest = ctrl
            m.loads.push({
                url,
                ctrl,
                end: ({ late = false, fail = false } = {}) => {
                    style._spriteRequest = null
                    if (fail || (ctrl.signal.aborted && !late)) return completion(new Error('x'))
                    m.icons = url
                    completion(undefined)
                },
            })
        }
        m.style.setSprite = (url, options, completion) => {
            m.sprites = [{ id: 'default', url }]
            load(url, completion)
        }
        m.setSprite = (url) => m.style.setSprite(url, {}, () => {})
        m.addSprite = (url) => {
            m.sprites.push({ id: url, url })
            load(url, () => {})
        }
        m.getSprite = () => m.sprites
        return m
    }
    let abortedOf = (m) => m.loads.map((l) => l.ctrl.signal.aborted)
    //地圖上之底圖條目(由下而上, 同條目合併)與可見者; 以圖層 id 內之網址片段辨識
    let order = (map) => map.layers.map((l) => (/^basemap-layer-/.test(l.id) ? /(?:style_example_|tile_example_)([a-zA-Z]+\d*)/.exec(l.id)[1] : l.id)).filter((v, i, a) => v !== a[i - 1])
    let shown = (map) => [...new Set(map.layers.filter((l) => /^basemap-layer-/.test(l.id) && l.layout.visibility === 'visible').map((l) => /(?:style_example_|tile_example_)([a-zA-Z]+\d*)/.exec(l.id)[1]))]
    let tagOf = (u) => /([a-zA-Z]+\d+)\.json$/.exec(u)[1]
    //使樣式檔成為已取得
    let seed = async (...us) => {
        for (let u of us) {
            let done = new Promise((resolve) => createBaseMapStyleLoader(resolve).sync([bmStyle('x', u)]))
            await last().ok()
            await done
        }
        reqs = []
    }

    describe('保留之筆數(S-keep)', function() {

        it('SL19 樣式檔最多保留 64 份, 逾者移除最久未使用者; 移除者其後需要時重新下載, 其餘不再下載', async function() {
            let us = Array.from({ length: 64 }, () => genUrl('k'))
            await seed(...us)
            assert.equal(us.filter((u) => getBaseMapStyle(u) !== null).length, 64)
            getBaseMapStyle(us[0]) //最久未使用者成為 us[1]
            let extra = genUrl('k')
            await seed(extra)
            let kept = [...us, extra].filter((u) => getBaseMapStyle(u) !== null)
            assert.deepEqual(kept, [us[0], ...us.slice(2), extra]) //S-keep
            let t = genLoader()
            t.loader.sync([bmStyle('A', us[0]), bmStyle('B', us[1], { colorShade: '' })])
            assert.deepEqual(urls(), [us[1]]) //S-keep: 只重新下載已移除者
            await last().ok()
            assert.equal(t.n, 2)
        })

        it('SL20 曾失敗之網址最多記 256 筆, 逾者移除最早者: 其下載回復瀏覽器預設, 其餘仍越過快取', async function() {
            let us = Array.from({ length: 257 }, () => genUrl('f'))
            let list = us.map((u) => bmStyle('F', u))
            let t = genLoader()
            t.loader.sync(list)
            for (let r of [...reqs]) await r.bad()
            t.loader.dispose()
            reqs = []
            let t2 = genLoader()
            t2.loader.sync(list)
            assert.deepEqual(reqs.map((r) => r.cache), ['default', ...us.slice(1).map(() => 'reload')]) //S-keep、S-cache
            t2.loader.dispose()
        })
    })

    describe('加入地圖之位置(addBaseMapStyles)', function() {

        it('SA1 依清單順序插入: 底圖在疊加層之下, 各依陣列序; 其上之陰影與資料圖層不動, 其他底圖不重建', async function() {
            let [b1, b2, o1, o2] = [genUrl('ba'), genUrl('bb'), genUrl('oa'), genUrl('ob')]
            let list = [
                bmStyle('b1', b1),
                bmRaster('r1'),
                bmStyle('b2', b2),
                bmStyle('o1', o1, { colorShade: '' }),
                bmRaster('v1', { colorShade: '' }),
                bmStyle('o2', o2, { colorShade: '' }),
            ]
            let map = genMap()
            applyBaseMaps(map, list)
            map.addLayer({ id: 'terrain-hillshade' })
            map.addLayer({ id: 'polygon-1' })
            map.addLayer({ id: 'point-1' })
            let top = ['terrain-hillshade', 'polygon-1', 'point-1']
            assert.deepEqual(order(map), ['background', 'r1', 'v1', ...top]) //S-lazy: 未取得者不加
            let want = { [tagOf(b1)]: 1, r1: 2, [tagOf(b2)]: 3, [tagOf(o1)]: 4, v1: 5, [tagOf(o2)]: 6 }
            //依任意先後取得, 每次加入後之疊序皆符合清單
            for (let u of [o1, b2, o2, b1]) {
                await seed(u)
                map.calls = []
                addBaseMapStyles(map, list)
                let o = order(map)
                assert.deepEqual(o.slice(-3), top)
                assert.equal(o[0], 'background')
                let ks = o.slice(1, -3).map((v) => want[v])
                assert.deepEqual(ks, [...ks].sort((p, q) => p - q), `加入 ${tagOf(u)} 後之疊序 ${o}`) //S-add
                assert.deepEqual([...new Set(map.calls.map((c) => c[0]))].sort(), ['addLayer', 'addSource']) //S-add: 不移除、不搬移他人
                assert.ok(map.calls.every((c) => c[1].includes(tagOf(u))), '只動該底圖自己之來源與圖層')
            }
            assert.equal(order(map).length, 1 + 6 + 3)
            map.calls = []
            addBaseMapStyles(map, list)
            assert.deepEqual(map.calls, []) //已在地圖上者不重複加入
            //整組重建之疊序與逐一補加相同
            let map2 = genMap()
            applyBaseMaps(map2, list)
            assert.deepEqual(order(map2), order(map).slice(0, -3))
        })

        it('SA2 隱藏者即使樣式檔已取得亦不加入; 整組圖層內部之先後不變且皆為可見', async function() {
            let u = genUrl()
            await seed(u)
            let map = genMap()
            applyBaseMaps(map, [bmStyle('A', u, { visible: false })])
            addBaseMapStyles(map, [bmStyle('A', u, { visible: false })])
            assert.deepEqual(order(map), ['background'])
            addBaseMapStyles(map, [bmStyle('A', u)])
            let ls = map.layers.slice(1)
            assert.deepEqual(ls.map((l) => l.id.split('-').slice(-2).join('-')), ['0-bg', '1-w'])
            assert.deepEqual(ls.map((l) => l.layout.visibility), ['visible', 'visible'])
            assert.equal(ls[1].source, Object.keys(map.sources)[0])
        })

        it('SA3 樣式檔內容有誤致地圖拋錯: 移除已加入之部分、還原字型來源(原無者還原為沒有)、不碰圖示來源, 並回傳其網址(不重複), 不外拋、不自行警告, 其他底圖照常加入', async function() {
            let v = { type: 'vector', url: 'x' }
            let bg = { id: 'bg', type: 'background' }
            //來源有誤(第一個來源已加入); 圖層有誤(來源與第一個圖層已加入)
            for (let st of [{ sources: { v, w: null }, layers: [bg] }, { sources: { v }, layers: [bg, null] }]) {
                let [bad, good] = [genUrl('bad'), genUrl('good')]
                let done = new Promise((resolve) => createBaseMapStyleLoader(resolve).sync([bmStyle('壞', bad)]))
                await last().ok({ version: 8, glyphs: 'gb', sprite: 'sb', ...st })
                await done
                await seed(good)
                warns.length = 0
                let list = [bmStyle('壞', bad), bmStyle('壞2', bad, { colorShade: '' }), bmStyle('好', good, { colorShade: '' })]
                for (let whole of [true, false]) { //整組重建、只補加
                    let map = genMap()
                    if (whole) applyBaseMaps(map, list)
                    assert.deepEqual(addBaseMapStyles(map, list), [bad])
                    assert.ok(map.calls.some(([k]) => k === 'removeSource'), '前提: 有誤者已加入一部分')
                    assert.deepEqual(order(map), ['background', tagOf(good)])
                    assert.equal(Object.keys(map.sources).length, 1)
                    assert.deepEqual(addBaseMapStyles(map, list.slice(2)), [])
                    //S-asset: 地圖原無字型來源者還原為沒有, 圖示來源未曾設定
                    assert.deepEqual([map.getGlyphs(), map.getSprite()], [null, []])
                    assert.deepEqual(map.assets, whole ? ['gb', null, 'gb', null, 'gb', null] : ['gb', null])
                    //S-asset: 可見之其他底圖之字型與圖示來源不受影響
                    Object.assign(map, { glyphs: 'g0', sprite: 's0', assets: [] })
                    assert.deepEqual([addBaseMapStyles(map, list), map.glyphs, map.sprite, map.assets], [[bad], 'g0', 's0', ['gb', 'g0']])
                }
                assert.deepEqual([...warns, ...errors], [])
            }
        })

        it('SA4 可套用者: 字型來源於加入圖層前設定, 圖示來源於全部來源與圖層加入後才設定(整組重建與補加皆同); 陣列形式之 sprite 與高解析度螢幕不拋錯', async function() {
            let [u, v] = [genUrl(), genUrl('arr')]
            let load = async (url, ext) => {
                let done = new Promise((resolve) => createBaseMapStyleLoader(resolve).sync([bmStyle('x', url)]))
                await last().ok({ ...genStyle(), ...ext })
                await done
            }
            await load(u, { glyphs: 'g1', sprite: 's1' })
            await load(v, { glyphs: 'g2', sprite: [{ id: 'default', url: 's2' }, { id: 'x', url: 's3' }] })
            for (let add of [applyBaseMaps, addBaseMapStyles]) {
                let map = genMap()
                map.getPixelRatio = () => 2
                for (let k of ['setGlyphs', 'setSprite']) {
                    let fun = map[k]
                    map[k] = (url) => {
                        map.calls.push([k, url])
                        fun(url)
                    }
                }
                add(map, [bmStyle('A', u)])
                assert.deepEqual(map.calls.map((c) => c[0]), ['setGlyphs', 'addSource', 'addLayer', 'addLayer', 'setSprite']) //S-asset
                //陣列形式不處理: 圖層照常加入, 圖示來源維持
                assert.deepEqual(addBaseMapStyles(map, [bmStyle('A', u), bmStyle('B', v)]), [])
                assert.deepEqual([shown(map), map.glyphs, map.sprite], [[tagOf(u), tagOf(v)], 'g2', 's1'])
            }
            assert.deepEqual([...warns, ...errors], [])
        })

        it('SA5 設定圖示來源前只中止本檔前一次起始而未完成者, 使用端自行起始者不得中止; 引擎之方法或欄位不存在、形狀不符、讀取或中止時拋錯者照常設定, 不拋錯', function() {
            let m = genSpriteMap()
            m.addSprite('own1') //使用端先起始, 欄位現有者即為其控制器
            setBaseMapSprite(m, 'a')
            m.addSprite('own2') //使用端於本檔之後起始, 欄位改為其控制器
            setBaseMapSprite(m, 'b')
            assert.deepEqual(m.loads.map((l) => l.url), ['own1', 'a', 'own2', 'b'])
            assert.deepEqual(abortedOf(m), [false, true, false, false]) //S-asset
            let thrower = () => {
                throw new Error('x')
            }
            let unreadable = Object.defineProperty({}, '_spriteRequest', { get: thrower })
            for (let style of [undefined, null, {}, { _spriteRequest: null }, { _spriteRequest: 1 }, { _spriteRequest: {} }, { _spriteRequest: { abort: 1 } }, { _spriteRequest: { abort: thrower } }, unreadable, { setSprite: 1 }]) {
                let got = []
                let m = { style, setSprite: (url) => got.push(url) }
                setBaseMapSprite(m, 'u1')
                setBaseMapSprite(m, 'u2')
                stopBaseMapSprite(m)
                stopBaseMapSprite(m)
                assert.deepEqual(got, ['u1', 'u2']) //S-asset
            }
        })

        it('SA6 同頁多個地圖之圖示載入各自獨立: 一方設定、中止皆不影響他方', function() {
            let [a, b] = [genSpriteMap(), genSpriteMap()]
            setBaseMapSprite(a, 'a1')
            setBaseMapSprite(b, 'b1')
            assert.deepEqual([abortedOf(a), abortedOf(b)], [[false], [false]]) //S-asset
            setBaseMapSprite(a, 'a2')
            assert.deepEqual([abortedOf(a), abortedOf(b)], [[true, false], [false]]) //S-asset
            stopBaseMapSprite(a)
            assert.deepEqual([abortedOf(a), abortedOf(b)], [[true, true], [false]]) //S-asset
            b.loads[0].end()
            a.loads[0].end({ late: true })
            assert.deepEqual([b.icons, a.loads.length, b.loads.length], ['b1', 2, 1]) //S-asset
        })

        it('SA7 已被取代而仍換上者(解碼中, 中止不及): 完成時現行者已結束即以現行之來源重設, 未結束者不重設; 現行者完成、中止或失敗者、已停止者皆不重設', function() {
            //被取代者較晚完成
            let m = genSpriteMap()
            setBaseMapSprite(m, 'b')
            setBaseMapSprite(m, 'a')
            m.loads[1].end()
            assert.deepEqual([m.icons, m.loads.length], ['a', 2], '現行者完成不重設') //S-asset
            m.loads[0].end({ late: true })
            assert.equal(m.icons, 'b', '前提: 已被蓋上')
            assert.deepEqual(m.loads.map((l) => l.url), ['b', 'a', 'a']) //S-asset
            m.loads[2].end()
            assert.deepEqual([m.icons, m.loads.length], ['a', 3]) //S-asset
            //被取代者先完成: 不重設, 現行者完成時自會蓋回
            m = genSpriteMap()
            for (let k of ['b', 'c', 'a']) setBaseMapSprite(m, k)
            m.loads[1].end({ late: true })
            assert.deepEqual([m.icons, abortedOf(m)], ['c', [true, true, false]]) //S-asset
            m.loads[0].end() //已中止
            m.loads[2].end()
            assert.deepEqual([m.icons, m.loads.length], ['a', 3]) //S-asset
            //被取代者已中止而於現行者完成後才結束: 圖示未換, 不重設
            m = genSpriteMap()
            setBaseMapSprite(m, 'b')
            setBaseMapSprite(m, 'a')
            m.loads[1].end()
            m.loads[0].end()
            assert.deepEqual([m.icons, m.loads.length], ['a', 2]) //S-asset
            //現行者失敗: 不重設; 其後被取代者仍換上者重設一次, 再失敗即止
            m = genSpriteMap()
            setBaseMapSprite(m, 'b')
            setBaseMapSprite(m, 'a')
            m.loads[1].end({ fail: true })
            assert.equal(m.loads.length, 2) //S-asset
            m.loads[0].end({ late: true })
            assert.deepEqual(m.loads.map((l) => l.url), ['b', 'a', 'a']) //S-asset
            m.loads[2].end({ fail: true })
            assert.equal(m.loads.length, 3) //S-asset
            //已停止(元件銷毀)
            m = genSpriteMap()
            setBaseMapSprite(m, 'b')
            setBaseMapSprite(m, 'a')
            stopBaseMapSprite(m)
            for (let l of m.loads.slice()) l.end({ late: true })
            assert.deepEqual([abortedOf(m), m.loads.length], [[true, true], 2]) //S-asset
        })

        it('SA8 四份全部中止不及而以任意次序完成: 最後之圖示恆為最後設定者, 重設次數不超過被取代者之數', function() {
            let perms = (vs) => vs.length < 2 ? [vs] : vs.flatMap((v, i) => perms(vs.filter((_, j) => j !== i)).map((r) => [v, ...r]))
            for (let bEarly of [true, false]) { //重設者立即完成, 或留到最後才完成
                for (let ks of perms([0, 1, 2, 3])) {
                    let m = genSpriteMap()
                    for (let k of ['a', 'b', 'c', 'd']) setBaseMapSprite(m, k)
                    let endResets = () => {
                        for (let i = 4; i < m.loads.length && i < 100; i++) {
                            if (!m.loads[i].bEnd) m.loads[i].end({ late: true })
                            m.loads[i].bEnd = true
                        }
                    }
                    for (let k of ks) {
                        m.loads[k].end({ late: true })
                        if (bEarly) endResets()
                    }
                    endResets()
                    assert.equal(m.icons, 'd', `${ks} ${bEarly}`) //S-asset
                    assert.ok(m.loads.length <= 4 + 3, `${ks} ${bEarly} 共 ${m.loads.length} 次`) //S-asset
                }
            }
        })

        it('SA9 完成時不得重設: 樣式已被移除或換掉(繪圖內容遺失), 使用端已自行改設來源', function() {
            for (let style of [null, undefined, {}]) {
                let m = genSpriteMap()
                setBaseMapSprite(m, 'b')
                setBaseMapSprite(m, 'a')
                m.loads[1].end()
                let calls = 0
                m.style = style && { setSprite: () => calls++ }
                m.setSprite = () => calls++
                m.loads[0].end({ late: true })
                assert.deepEqual([calls, m.loads.length], [0, 2]) //S-asset
            }
            for (let own of [(m) => m.setSprite('x'), (m) => (m.sprites = []), (m) => (m.sprites = undefined)]) {
                let m = genSpriteMap()
                setBaseMapSprite(m, 'b')
                setBaseMapSprite(m, 'a')
                m.loads[1].end()
                own(m)
                let n = m.loads.length
                m.loads[0].end({ late: true })
                assert.equal(m.loads.length, n) //S-asset
            }
        })

        it('SA10 引擎有完成通知而沒有控制器欄位: 照常重設, 停止後不再重設; 引擎設定時拋錯者外傳(供判定內容無法套用)', function() {
            for (let bStop of [false, true]) {
                let m = genSpriteMap()
                Object.defineProperty(m.style, '_spriteRequest', { get: () => undefined, set: () => {} })
                setBaseMapSprite(m, 'b')
                setBaseMapSprite(m, 'a')
                m.loads[1].end()
                if (bStop) stopBaseMapSprite(m)
                m.loads[0].end({ late: true })
                assert.equal(m.loads.length, bStop ? 2 : 3) //S-asset
            }
            let m = genSpriteMap()
            m.style.setSprite = () => {
                throw new Error('not done')
            }
            assert.throws(() => setBaseMapSprite(m, 'a'), /^Error: not done$/) //S-asset
        })

        it('SA12 繪圖環境恢復後接手引擎自行重新起始之圖示載入: 其後切換者中止得到; 先前因沒有可見者而中止者維持中止; 非本檔所設、使用端另加圖示或已改設、引擎沒有在載入者不碰', function() {
            //引擎恢復: 樣式換新, 全部來源合為一次載入
            let revive = (m) => {
                let { setSprite } = m.style
                m.style = { setSprite, _spriteRequest: null }
                let sprites = m.sprites
                m.sprites = []
                m.addSprite('engine')
                m.sprites = sprites
                m.loads[m.loads.length - 1].url = sprites.map((v) => v.url).join('+')
            }
            let start = (...us) => {
                let m = genSpriteMap()
                us.forEach((u) => setBaseMapSprite(m, u))
                return m
            }
            let urlsOf = (m) => m.loads.map((l) => l.url)
            let m = start('a')
            m.loads[0].end()
            revive(m)
            m.sprites = [{ id: 'default', url: 'a' }]
            resumeBaseMapSprite(m)
            assert.deepEqual([urlsOf(m), abortedOf(m)], [['a', 'a', 'a'], [false, true, false]]) //R29
            setBaseMapSprite(m, 'b') //恢復後隨即切換
            assert.deepEqual([urlsOf(m), abortedOf(m)], [['a', 'a', 'a', 'b'], [false, true, true, false]])
            m.loads[3].end()
            for (let i of [1, 2]) m.loads[i].end()
            assert.equal(m.icons, 'b')
            //先前已中止者
            m = genSpriteMap(genMap())
            setBaseMapSprite(m, 'a')
            addBaseMapStyles(m, [])
            revive(m)
            m.sprites = [{ id: 'default', url: 'a' }]
            resumeBaseMapSprite(m)
            assert.deepEqual([urlsOf(m), abortedOf(m), isBaseMapSpriteHalted(m, 'a')], [['a', 'a'], [true, true], true]) //R29
            //不碰者
            for (let [name, fun] of Object.entries({
                使用端另加圖示: (m) => {
                    m.sprites = [{ id: 'default', url: 'a' }, { id: 'own', url: 'own' }]
                },
                使用端已改設來源: (m) => {
                    m.sprites = [{ id: 'default', url: 'z' }]
                },
                引擎沒有在載入: (m) => {
                    m.sprites = [{ id: 'default', url: 'a' }]
                    m.style._spriteRequest = null
                },
            })) {
                let m = start('a')
                m.loads[0].end()
                revive(m)
                fun(m)
                resumeBaseMapSprite(m)
                assert.deepEqual([m.loads.length, abortedOf(m)], [2, [false, false]], name) //R29
            }
            m = genSpriteMap()
            m.setSprite('own')
            resumeBaseMapSprite(m)
            assert.deepEqual([m.loads.length, abortedOf(m)], [1, [false]]) //R29: 本檔未曾設定者
        })

        it('SA11 沒有可見之 style 型底圖時中止本檔起始而未完成者: 使用端起始者與已結束者不碰; 中止後之再顯示與較晚到達者之處置', function() {
            let [on, off] = [[bmStyle('A', genUrl())], [bmStyle('A', genUrl(), { visible: false }), bmRaster('ra', { visible: true })]]
            for (let list of [[], off, [bmStyle('無網址', '')]]) {
                let m = genSpriteMap(genMap())
                m.addSprite('own1')
                setBaseMapSprite(m, 'a')
                m.addSprite('own2')
                addBaseMapStyles(m, on)
                assert.deepEqual(abortedOf(m), [false, false, false], '有可見者不中止') //S-asset
                addBaseMapStyles(m, list)
                addBaseMapStyles(m, list)
                assert.deepEqual(abortedOf(m), [false, true, false]) //S-asset
                assert.equal(isBaseMapSpriteHalted(m, 'a'), true)
                assert.equal(isBaseMapSpriteHalted(m, 'b'), false)
            }
            //已結束者
            let m = genSpriteMap(genMap())
            setBaseMapSprite(m, 'a')
            m.loads[0].end()
            addBaseMapStyles(m, [])
            assert.deepEqual([abortedOf(m), isBaseMapSpriteHalted(m, 'a')], [[false], false]) //S-asset
            //中止不及(解碼中)而仍換上: 圖示已在, 不須重新載入
            m = genSpriteMap(genMap())
            setBaseMapSprite(m, 'a')
            addBaseMapStyles(m, [])
            m.loads[0].end({ late: true })
            assert.deepEqual([m.icons, isBaseMapSpriteHalted(m, 'a')], ['a', false]) //S-asset
            //更早被取代者較晚換上: 其時沒有可見者, 不重設; 仍須於再顯示時重新載入
            m = genSpriteMap(genMap())
            setBaseMapSprite(m, 'b')
            setBaseMapSprite(m, 'a')
            addBaseMapStyles(m, [])
            m.loads[1].end()
            m.loads[0].end({ late: true })
            assert.deepEqual([m.loads.length, isBaseMapSpriteHalted(m, 'a')], [2, true]) //S-asset
            //未曾設定者、引擎沒有控制器欄位或不能中止者: 不拋錯, 照常載入完成, 不須重新載入
            addBaseMapStyles(genSpriteMap(genMap()), [])
            let abort = () => {
                throw new Error('x')
            }
            for (let ctrl of [undefined, null, 1, { abort }]) {
                m = genSpriteMap(genMap())
                Object.defineProperty(m.style, '_spriteRequest', { get: () => ctrl, set: () => {} })
                setBaseMapSprite(m, 'a')
                addBaseMapStyles(m, [])
                assert.equal(isBaseMapSpriteHalted(m, 'a'), false) //S-asset
            }
        })
    })

    //元件原始碼原樣執行(不掛載畫面), 只以假地圖取代建圖
    describe('元件之接線', function() {
        let C = null
        let keepG = {}
        let errsVue = [] //元件之 watcher 所拋之錯誤(Node 內未設 errorHandler 者 Vue 會中斷其排程)
        let map = null
        before(async function() {
            C = (await loadWithStubs('src/components/WMaplibreglVue.vue', {
                './CmpPopupResizable.vue': 'export default {}',
                'maplibre-gl/dist/maplibre-gl.css': null,
                '../js/mapCore.mjs': 'export let createMap = () => globalThis.__fakeMap\nexport let applyProjection = () => {}\nexport let applyZoomRange = () => {}\n',
            }, 'unit-baseMapStyles')).default
        })
        beforeEach(function() {
            errsVue = []
            Vue.config.errorHandler = (err) => errsVue.push(err)
            keepG = { window: globalThis.window, ResizeObserver: globalThis.ResizeObserver }
            globalThis.window = { devicePixelRatio: 1, removeEventListener: () => {} }
            globalThis.ResizeObserver = class {
                observe() {}

                disconnect() {}
            }
        })
        afterEach(function() {
            for (let k of Object.keys(keepG)) {
                if (keepG[k] === undefined) delete globalThis[k]
                else globalThis[k] = keepG[k]
            }
            delete globalThis.__fakeMap
            Vue.config.errorHandler = undefined
            assert.deepEqual(errsVue, [], '元件執行中不得拋錯')
        })
        //建立元件並載入地圖(deco 為另加於假地圖之內容); 回傳父層持有之 opt 與元件
        let open = async (panelBaseMaps, deco = (m) => m) => {
            map = deco(genMap())
            globalThis.__fakeMap = map
            let opt = Vue.observable({ center: [23.5, 121], zoom: 6, ...(panelBaseMaps ? { panelBaseMaps: { terrainMap: {}, ...panelBaseMaps } } : {}) })
            let vm = new Vue({ ...C, render: () => null, mounted: () => {}, propsData: { opt } })
            vm.initMap()
            map.fire('load')
            await flush()
            return { vm, opt }
        }
        let setList = async (opt, list) => {
            opt.panelBaseMaps.baseMaps = list
            await flush()
        }
        let failOut = async () => {
            await last().bad()
            for (let ms of [3000, 10000, 30000]) {
                await tick(ms)
                await last().bad()
            }
        }

        it('SC1 未給底圖: 首載只請求淺灰之樣式檔; 取得後加在背景之上; 首次切換到他份時才請求該份', async function() {
            let { vm } = await open({})
            assert.deepEqual(urls(), ['https://tiles.openfreemap.org/styles/positron']) //S-lazy
            let n0 = map.layers.length
            await last().ok()
            assert.equal(map.layers.length, n0 + 2)
            assert.ok(/positron/.test(map.layers[1].id) && /positron/.test(map.layers[2].id))
            vm.switchBaseMap(4)
            await flush()
            assert.deepEqual(urls().slice(1), ['https://tiles.openfreemap.org/styles/dark']) //S-lazy: 首次切換
            await last().ok()
            let vis = map.layers.filter((l) => l.layout && l.layout.visibility === 'visible').map((l) => /styles_([a-z]+)/.exec(l.id)[1])
            assert.deepEqual(vis, ['dark', 'dark'])
            vm.$destroy()
        })

        for (let kind of ['不回應', '延遲', '失敗']) {
            it(`SC2 其他可見樣式${kind}時, 可見底圖照常出現; 補加不重建其他圖層`, async function() {
                let [base, ov] = [genUrl('base'), genUrl('ov')]
                let { vm } = await open({ baseMaps: [bmStyle('底', base), bmRaster('ra'), bmStyle('疊', ov, { colorShade: '' })] })
                map.addLayer({ id: 'point-1' })
                if (kind === '失敗') await reqs[1].bad()
                map.calls = []
                await reqs[0].ok()
                assert.deepEqual(order(map), ['background', tagOf(base), 'ra', 'point-1']) //S-lazy: 不等其他底圖
                assert.deepEqual(shown(map), [tagOf(base)])
                assert.ok(map.calls.every((c) => c[1].includes(tagOf(base))), JSON.stringify(map.calls)) //S-add
                if (kind === '延遲') {
                    await reqs[1].ok()
                    assert.deepEqual(order(map), ['background', tagOf(base), 'ra', tagOf(ov), 'point-1']) //S-add
                }
                vm.$destroy()
            })
        }

        it('SC3 抓回前切走與快速連續切換: 依任意先後到達之回應, 只有最後選取者出現在地圖上', async function() {
            let us = [genUrl('qa'), genUrl('qb'), genUrl('qc')]
            let { vm } = await open({ baseMaps: [...us.map((u, i) => bmStyle(`q${i}`, u, { visible: i === 0 })), bmRaster('ra')] })
            vm.switchBaseMap(1)
            vm.switchBaseMap(3)
            vm.switchBaseMap(2)
            vm.switchBaseMap(1)
            vm.switchBaseMap(2)
            assert.deepEqual(urls().map(tagOf), [us[0], us[1], us[2], us[1], us[2]].map(tagOf))
            for (let i of [3, 0, 2, 1]) await reqs[i].ok() //S-stale: 皆已過期
            assert.deepEqual(order(map), ['background', 'ra'])
            await reqs[4].ok()
            assert.deepEqual(order(map), ['background', tagOf(us[2]), 'ra'])
            assert.deepEqual(shown(map), [tagOf(us[2])])
            assert.deepEqual([...warns, ...errors], [])
            vm.$destroy()
        })

        it('SC4 抓回前銷毀元件: 請求中止, 遲到之回應不再動地圖; 等待再試者不再請求', async function() {
            let u = genUrl()
            let { vm } = await open({ baseMaps: [bmStyle('A', u)] })
            vm.$destroy()
            assert.equal(reqs[0].signal.aborted, true)
            map.calls = []
            await reqs[0].ok()
            assert.deepEqual(map.calls, []) //S-stale
            let r = await open({ baseMaps: [bmStyle('A', u)] })
            await last().bad()
            let n = reqs.length
            r.vm.$destroy()
            await tick(600000)
            assert.equal(reqs.length, n) //S-tab 待再試×銷毀
            r.vm.switchBaseMap(0) //銷毀後呼叫公開方法不拋錯、不請求
            assert.equal(reqs.length, n)
        })

        it('SC5 同 key 換網址(兩網址只差非英數字元): 舊網址之結果不套用, 已顯示者換為新網址之內容', async function() {
            let k = ++seq
            let [u1, u2, u3] = [`https://style.example/k-${k}.json`, `https://style.example/k_${k}.json`, `https://style.example/k.${k}.json`]
            let { vm, opt } = await open({ baseMaps: [bmStyle('A', u1)] })
            await setList(opt, [bmStyle('A', u2)])
            assert.deepEqual(urls(), [u1, u2]) //S-tab 換網址
            await reqs[0].ok(genStyle('#1'))
            assert.deepEqual(map.layers.length, 1)
            await reqs[1].ok(genStyle('#2'))
            let color = () => map.layers.filter((l) => l.id.endsWith('-bg')).map((l) => l.paint['background-color'])
            assert.deepEqual(color(), ['#2'])
            await setList(opt, [bmStyle('A', u3)])
            assert.deepEqual(color(), [], '舊圖層隨重建移除')
            await reqs[2].ok(genStyle('#3'))
            assert.deepEqual(color(), ['#3'])
            vm.$destroy()
        })

        it('SC6 失敗停止後: 再次點選同一底圖或清單結構變更時重新下載; 改透明度、名稱、順序、他筆之顯隱、中心與層級皆不下載也不警告', async function() {
            let u = genUrl()
            let list = () => [bmStyle('A', u), bmRaster('ra', { colorShade: '', visible: true, opacity: 1 }), bmRaster('rb', { colorShade: '', opacity: 1 })]
            let { vm, opt } = await open({ baseMaps: list() })
            await failOut()
            assert.equal(reqs.length, 4)
            assert.equal(warns.length, 1)
            opt.center = [24, 121.5]
            opt.zoom = 7
            await flush()
            assert.equal(reqs.length, 4) //S-tab 底圖以外之變更
            let idles = {
                '透明度': () => (opt.panelBaseMaps.baseMaps[1].opacity = 0.5),
                '名稱': () => (opt.panelBaseMaps.baseMaps[1].name = 'ra2'),
                '本身之名稱': () => (opt.panelBaseMaps.baseMaps[0].name = 'A2'),
                '順序': () => (opt.panelBaseMaps.baseMaps = [0, 2, 1].map((i) => opt.panelBaseMaps.baseMaps[i])),
                '他筆之顯隱(opt)': () => (opt.panelBaseMaps.baseMaps[1].visible = true),
                '他筆之顯隱(面板)': () => vm.toggleOverlayVisible(1),
            }
            for (let [name, act] of Object.entries(idles)) {
                let prev = JSON.stringify(vm.panelBaseMaps.baseMaps)
                act()
                await flush()
                assert.notEqual(JSON.stringify(vm.panelBaseMaps.baseMaps), prev, `前提: ${name} 已套用`)
                await tick(600000)
                assert.deepEqual([reqs.length, warns.length], [4, 1], name) //S-stop
            }
            let acts = {
                '再次點選(radio 之 click)': () => vm.reloadBaseMapStyle(0),
                '再次點選(switchBaseMap)': () => vm.switchBaseMap(0),
                '結構': () => opt.panelBaseMaps.baseMaps.push(bmRaster('rc')),
            }
            for (let [name, act] of Object.entries(acts)) {
                let [n, w] = [reqs.length, warns.length]
                act()
                await flush()
                assert.equal(reqs.length, n + 1, name)
                await failOut()
                assert.equal(warns.length, w + 1, `${name}: 新的顯示嘗試再警告一則`) //S-warn
            }
            vm.reloadBaseMapStyle(0)
            await last().ok()
            assert.deepEqual(shown(map), [tagOf(u), 'ra'])
            vm.$destroy()
        })

        it('SC7 等待再試時: 透明度等變更不重啟計時; 結構變更立即重新下載; 切走後不再試; 切換疊加層顯示開關亦適用', async function() {
            let [u, o] = [genUrl(), genUrl('ov')]
            let { vm, opt } = await open({ baseMaps: [bmStyle('A', u), bmRaster('ra', { colorShade: '', visible: true, opacity: 1 }), bmStyle('O', o, { colorShade: '', visible: false }), bmRaster('rb')] })
            await last().bad()
            await tick(2000)
            for (let v of [0.9, 0.8, 0.7]) {
                opt.panelBaseMaps.baseMaps[1].opacity = v
                await flush()
            }
            assert.equal(reqs.length, 1) //S-tab 待再試×其他變更
            await tick(1000)
            assert.equal(reqs.length, 2)
            await last().bad()
            await setList(opt, opt.panelBaseMaps.baseMaps.map((v, i) => ({ ...v, ...(i === 1 ? { maxzoom: 10 } : {}) })))
            assert.equal(reqs.length, 3) //S-tab 待再試×換清單
            await last().bad()
            vm.switchBaseMap(3)
            await tick(600000)
            assert.equal(reqs.length, 3) //S-tab 待再試×切走
            vm.toggleOverlayVisible(2)
            assert.equal(last().url, o)
            await last().bad()
            vm.toggleOverlayVisible(2)
            await tick(600000)
            assert.equal(reqs.length, 4)
            vm.toggleOverlayVisible(2)
            await last().ok()
            assert.deepEqual(shown(map), ['rb', 'ra', tagOf(o)])
            vm.$destroy()
        })

        it('SC8 抓取中換清單而仍可見: 沿用同一請求, 依新清單之位置加入; 不再可見者中止', async function() {
            let [a, b] = [genUrl('xa'), genUrl('xb')]
            let { vm, opt } = await open({ baseMaps: [bmStyle('A', a, { colorShade: '' }), bmStyle('B', b)] })
            await setList(opt, [bmStyle('A', a, { colorShade: '' }), bmRaster('ra', { colorShade: '', visible: true }), bmStyle('B', b, { visible: false }), bmRaster('rb', { visible: true })])
            assert.equal(reqs.length, 2)
            assert.deepEqual(reqs.map((r) => r.signal.aborted), [false, true])
            await reqs[1].ok()
            await reqs[0].ok()
            assert.deepEqual(order(map), ['background', 'rb', tagOf(a), 'ra']) //S-add
            assert.deepEqual(shown(map), ['rb', tagOf(a), 'ra'])
            vm.$destroy()
        })

        it('SC9 opt 改變底圖之可見性(增量路徑): 首次改為可見者下載並顯示; 使用端逐次寫回之 opt 不重複下載', async function() {
            let [a, b] = [genUrl('ya'), genUrl('yb')]
            let { vm, opt } = await open({ baseMaps: [bmStyle('A', a), bmStyle('B', b, { visible: false })] })
            await last().ok()
            opt.panelBaseMaps.baseMaps[0].visible = false
            opt.panelBaseMaps.baseMaps[1].visible = true
            await flush()
            assert.deepEqual(urls(), [a, b])
            await last().ok()
            assert.deepEqual(shown(map), [tagOf(b)])
            assert.deepEqual(order(map), ['background', tagOf(a), tagOf(b)])
            opt.panelBaseMaps.baseMaps[0].visible = true
            opt.panelBaseMaps.baseMaps[1].visible = false
            await flush()
            assert.deepEqual(shown(map), [tagOf(a)]) //S-tab 成功×顯示: 不下載
            assert.equal(reqs.length, 2)
            vm.$destroy()
        })

        it('SC10 內容無法套用: 首載、切換他筆、改名稱與順序皆只有一則警告, 地圖上無殘留; 停止後結構變更或再次點選才重新下載, 修正後出現', async function() {
            let u = genUrl()
            let badStyle = { version: 8, sources: { v: { type: 'vector', url: 'x' } }, layers: [{ id: 'bg', type: 'background' }, null] }
            let { vm, opt } = await open({ baseMaps: [bmStyle('壞', u, { colorShade: '' }), bmRaster('ra', { visible: true }), bmRaster('rb'), bmRaster('rc', { colorShade: '' })] })
            let clean = () => assert.deepEqual([order(map), Object.keys(map.sources).length], [['background', 'ra', 'rb', 'rc'], 3], '已加入之部分須移除')
            let others = async () => {
                vm.switchBaseMap(2)
                vm.toggleOverlayVisible(3)
                opt.panelBaseMaps.baseMaps[3].name += 'x'
                await flush()
                vm.switchBaseMap(1)
                vm.toggleOverlayVisible(3)
                await flush()
            }
            await last().ok(badStyle)
            clean()
            for (let ms of [3000, 10000, 30000]) {
                await others()
                await tick(ms)
                await last().ok(badStyle)
                clean()
            }
            await others()
            await tick(600000)
            assert.deepEqual([reqs.length, warns.length], [4, 1]) //S-warn、S-stop
            opt.panelBaseMaps.baseMaps.push(bmRaster('rd'))
            await flush()
            assert.equal(reqs.length, 5) //S-stop: 結構變更
            await last().ok(badStyle)
            assert.equal(warns.length, 2) //S-warn: 新的顯示嘗試
            for (let ms of [3000, 10000, 30000]) {
                await tick(ms)
                await last().ok(badStyle)
            }
            vm.reloadBaseMapStyle(0)
            assert.equal(reqs.length, 9) //S-stop: 再次點選
            await last().ok()
            assert.ok(shown(map).includes(tagOf(u)))
            assert.deepEqual([warns.length, errors.length], [2, 0])
            vm.$destroy()
        })

        it('SC11 字型與圖示來源隨可見者: 切回已在地圖上之底圖時改為該份之設定(面板、opt、疊加層三種入口); 與現值相同或未給者不動作', async function() {
            let [a, b, c, o] = [genUrl('ga'), genUrl('gb'), genUrl('gc'), genUrl('go')]
            let st = (k, n = 2) => ({ ...genStyle(), layers: genStyle().layers.slice(0, n), glyphs: `https://${k}.example/{fontstack}/{range}.pbf`, sprite: `https://${k}.example/sprite` })
            let { vm, opt } = await open({ baseMaps: [bmStyle('A', a), bmStyle('B', b, { visible: false }), bmStyle('C', c, { visible: false }), bmRaster('ra'), bmStyle('O', o, { colorShade: '', visible: false })] })
            let now = () => [/https:..(\w)/.exec(map.glyphs)[1], /https:..(\w)/.exec(map.sprite)[1]].join('')
            await last().ok(st('a', 1)) //只有一層之樣式檔亦同
            assert.equal(now(), 'aa')
            vm.switchBaseMap(1)
            await last().ok(st('b'))
            assert.equal(now(), 'bb')
            vm.switchBaseMap(0)
            assert.deepEqual([shown(map), now()], [[tagOf(a)], 'aa']) //S-asset: 面板
            opt.panelBaseMaps.baseMaps[0].visible = false
            opt.panelBaseMaps.baseMaps[1].visible = true
            await flush()
            assert.deepEqual([shown(map), now()], [[tagOf(b)], 'bb']) //S-asset: opt
            //疊加層: 首次加入、隱藏(不改回)、底圖重新可見、疊加層再顯示
            vm.toggleOverlayVisible(4)
            await last().ok(st('o'))
            assert.equal(now(), 'oo')
            vm.toggleOverlayVisible(4)
            assert.equal(now(), 'oo')
            vm.switchBaseMap(0)
            assert.equal(now(), 'aa')
            vm.toggleOverlayVisible(4)
            assert.equal(now(), 'oo') //S-asset: 疊加層
            //兩份同時可見: 與顯隱無關之變更不動作(不逐一重設)
            map.assets = []
            opt.panelBaseMaps.baseMaps[3].name = 'ra1'
            await flush()
            assert.deepEqual([map.assets, now()], [[], 'oo']) //S-asset
            vm.toggleOverlayVisible(4)
            vm.switchBaseMap(1)
            //相同者不動作: 切到 raster 再切回; 可見者不變之其他變更
            map.assets = []
            vm.switchBaseMap(3)
            vm.switchBaseMap(1)
            opt.panelBaseMaps.baseMaps[3].name = 'ra2'
            await flush()
            vm.switchBaseMap(1)
            assert.deepEqual(map.assets, []) //S-asset: 不重載
            //未給者: 沿用現值
            vm.switchBaseMap(2)
            await last().ok()
            vm.switchBaseMap(1)
            vm.switchBaseMap(2)
            assert.deepEqual([shown(map), map.assets], [[tagOf(c)], []])
            vm.$destroy()
        })

        it('SC17 已在地圖上而樣式檔已不保留之底圖: 切回時立即顯示, 重新下載後字型與圖示改為該份, 圖層不重建; 下載前又切走者不改', async function() {
            let [a, b] = [genUrl('ga'), genUrl('gb')]
            let st = (k) => ({ ...genStyle(), glyphs: `https://${k}.example/{fontstack}/{range}.pbf`, sprite: `https://${k}.example/sprite` })
            let { vm } = await open({ baseMaps: [bmStyle('A', a), bmStyle('B', b, { visible: false })] })
            let now = () => [/https:..(\w)/.exec(map.glyphs)[1], /https:..(\w)/.exec(map.sprite)[1]].join('')
            await last().ok(st('a'))
            vm.switchBaseMap(1)
            await last().ok(st('b'))
            let fill = async () => {
                await seed(...Array.from({ length: 64 }, () => genUrl('k')))
                assert.deepEqual([getBaseMapStyle(a), getBaseMapStyle(b)], [null, null])
                map.calls = []
            }
            await fill()
            vm.switchBaseMap(0)
            assert.deepEqual([shown(map), urls()], [[tagOf(a)], [a]]) //S-keep: 圖層仍在, 立即顯示並重新下載
            await last().ok(st('a'))
            assert.deepEqual([now(), map.calls], ['aa', []]) //S-asset: 改為該份; 圖層與來源不重建
            await fill()
            vm.switchBaseMap(1)
            vm.switchBaseMap(0)
            assert.deepEqual([shown(map), urls()], [[tagOf(a)], [b, a]])
            await reqs[0].ok(st('b'))
            assert.equal(now(), 'aa') //S-stale: 已切走者不改
            await reqs[1].ok(st('a'))
            assert.deepEqual([now(), map.calls, warns, errors], ['aa', [], [], []])
            vm.$destroy()
        })

        it('SC18 重新下載後字型與圖示只補切一次: 其後開啟清單在前之另一份疊加層者, 字型與圖示為後開啟者之設定', async function() {
            let [n, a] = [genUrl('gn'), genUrl('ga')]
            let st = (k) => ({ ...genStyle(), glyphs: `https://${k}.example/{fontstack}/{range}.pbf`, sprite: `https://${k}.example/sprite` })
            let { vm } = await open({ baseMaps: [bmStyle('N', n, { colorShade: '', visible: false }), bmStyle('A', a, { colorShade: '' })] })
            let now = () => [/https:..(\w)/.exec(map.glyphs)[1], /https:..(\w)/.exec(map.sprite)[1]].join('')
            await last().ok(st('a'))
            vm.toggleOverlayVisible(1)
            await seed(...Array.from({ length: 64 }, () => genUrl('k')))
            vm.toggleOverlayVisible(1)
            assert.deepEqual([shown(map), urls()], [[tagOf(a)], [a]]) //前提: 圖層仍在而樣式檔須重新下載
            await last().ok(st('a'))
            assert.equal(now(), 'aa')
            vm.toggleOverlayVisible(0)
            await last().ok(st('n'))
            assert.deepEqual([now(), shown(map)], ['nn', [tagOf(n), tagOf(a)]]) //S-asset: 後開啟者
            vm.$destroy()
        })

        it('SC12兩條目同網址: 失敗之警告用目前選取者之名稱; 以內容完全相同之新清單再次套用, 抓取中、等待再試、已停止皆不重新下載', async function() {
            let u = genUrl()
            let list = () => [bmStyle('甲', u), bmStyle('乙', u, { visible: false }), bmRaster('ra')]
            let { vm, opt } = await open({ baseMaps: list() })
            vm.switchBaseMap(1)
            assert.equal(reqs.length, 1)
            await last().bad()
            vm.switchBaseMap(0) //點選即重新嘗試
            assert.equal(reqs.length, 2)
            await last().bad()
            assert.deepEqual(warns.map(([s]) => /「(.*)」/.exec(s)[1]), ['乙', '甲']) //S-warn
            await setList(opt, list()) //等待再試
            assert.equal(reqs.length, 2)
            await tick(3000)
            assert.equal(reqs.length, 3)
            await setList(opt, list()) //抓取中
            assert.deepEqual([reqs.length, last().signal.aborted], [3, false])
            await last().bad()
            for (let ms of [10000, 30000]) {
                await tick(ms)
                await last().bad()
            }
            await setList(opt, list()) //已停止
            await tick(600000)
            assert.deepEqual([reqs.length, warns.length], [5, 2]) //S-tab
            vm.$destroy()
        })

        it('SC13 同頁兩個圖台同網址: 甲已顯示後, 乙才收到無法套用之內容或失敗; 乙以既有內容顯示, 甲其後之操作不重新下載也不警告', async function() {
            for (let kind of ['無法套用', 'http']) {
                reqs = []
                let u = genUrl()
                let a = await open({ baseMaps: [bmStyle('A', u), bmRaster('ra', { colorShade: '' })] })
                let mapA = map
                let b = await open({ baseMaps: [bmStyle('A', u)] })
                let mapB = map
                await reqs[0].ok()
                assert.deepEqual([shown(mapA), shown(mapB)], [[tagOf(u)], []], '前提: 甲已顯示而乙未回應')
                if (kind === '無法套用') await reqs[1].ok({ version: 8, sources: { v: null }, layers: [{ id: 'bg', type: 'background' }] })
                else await reqs[1].bad(kind)
                assert.deepEqual(shown(mapB), [tagOf(u)]) //S-late
                b.vm.$destroy()
                a.vm.toggleOverlayVisible(1)
                await flush()
                await tick(600000)
                assert.deepEqual([shown(mapA), reqs.length, warns.length], [[tagOf(u), 'ra'], 2, 0], kind) //S-late
                a.vm.$destroy()
            }
        })

        it('SC14 連續切換三份圖示來源不同之底圖再切回: 先前未完成之圖示載入皆已中止, 較晚到達者不蓋掉可見底圖之圖示; 載入途中銷毀者亦中止', async function() {
            let [a, b, c] = [genUrl(), genUrl(), genUrl()]
            let { vm } = await open({ baseMaps: [bmStyle('A', a), bmStyle('B', b, { visible: false }), bmStyle('C', c, { visible: false })] })
            //仿引擎之圖示載入(maplibre-gl 6.23.1 之 Style._loadSprite; 真引擎由 e2e-fileprotocol E2E-F11 驗): 各次獨立, 完成即換上; 中止者不換; 結束時一律清空欄位
            let loads = []
            let icons = null
            map.style = { _spriteRequest: null }
            map.setSprite = (v) => {
                map.sprite = v
                let ctrl = new AbortController()
                map.style._spriteRequest = ctrl
                ctrl.signal.addEventListener('abort', () => queueMicrotask(() => (map.style._spriteRequest = null)))
                loads.push({
                    v,
                    ctrl,
                    done: () => {
                        if (ctrl.signal.aborted) return
                        icons = v
                        map.style._spriteRequest = null
                    },
                })
            }
            await last().ok({ ...genStyle(), sprite: 'sa' })
            loads[0].done()
            assert.equal(icons, 'sa', '前提')
            vm.switchBaseMap(1)
            await last().ok({ ...genStyle(), sprite: 'sb' })
            vm.switchBaseMap(2)
            await last().ok({ ...genStyle(), sprite: 'sc' })
            vm.switchBaseMap(0)
            await flush()
            assert.deepEqual(loads.map((l) => l.v), ['sa', 'sb', 'sc', 'sa'])
            for (let i of [3, 2, 1]) loads[i].done() //A 先完成, C、B 較晚到達
            assert.equal(icons, 'sa') //S-asset
            assert.deepEqual(loads.slice(1).map((l) => l.ctrl.signal.aborted), [true, true, false]) //S-asset
            //載入途中銷毀: 欄位已被清空(引擎自己中止不到)者亦中止, 且先於地圖之移除
            vm.switchBaseMap(1)
            vm.switchBaseMap(2)
            await flush()
            assert.deepEqual([map.style._spriteRequest, loads.length], [null, 6], '前提: 欄位已因前一份中止而清空')
            let remove = map.remove
            let seen = null
            map.remove = () => {
                seen = loads.slice(4).map((l) => l.ctrl.signal.aborted)
                return remove()
            }
            vm.$destroy()
            assert.deepEqual(seen, [true, true]) //S-asset
        })

        const OFFS = {
            '切到 raster': [(vm) => vm.switchBaseMap(1), (vm) => vm.switchBaseMap(0)],
            '由 opt 隱藏': [(vm, opt) => (opt.panelBaseMaps.baseMaps[0].visible = false), (vm, opt) => (opt.panelBaseMaps.baseMaps[0].visible = true)],
            '清空清單': [(vm, opt) => (opt.panelBaseMaps.baseMaps = []), (vm, opt, list) => (opt.panelBaseMaps.baseMaps = list())],
            '換成沒有 style 型者': [(vm, opt) => (opt.panelBaseMaps.baseMaps = [bmRaster('rb', { visible: true })]), (vm, opt, list) => (opt.panelBaseMaps.baseMaps = list())],
        }
        for (let [label, [off, on]] of Object.entries(OFFS)) {
            it(`SC15 圖示檔下載途中${label}: 已無可見之 style 型底圖即中止, 使用端自行加入者不碰; 再顯示時重新載入, 已載入完成者不重新載入`, async function() {
                let u = genUrl()
                let list = () => [bmStyle('A', u), bmRaster('ra')]
                let { vm, opt } = await open({ baseMaps: list() }, genSpriteMap)
                await last().ok({ ...genStyle(), sprite: 'sa' })
                map.addSprite('own')
                assert.deepEqual([map.loads.map((l) => l.url), abortedOf(map)], [['sa', 'own'], [false, false]], '前提: 下載中')
                off(vm, opt, list)
                await flush()
                assert.deepEqual(abortedOf(map), [true, false]) //S-asset
                map.loads[0].end()
                map.loads[1].end()
                for (let i of [1, 2]) { //第 2 次之前已載入完成
                    on(vm, opt, list)
                    await flush()
                    assert.deepEqual([map.loads.map((l) => l.url), shown(map)], [['sa', 'own', 'sa'], [tagOf(u)]], `第 ${i} 次再顯示`) //S-asset
                    if (i === 1) map.loads[2].end()
                    assert.equal(map.icons, 'sa')
                    off(vm, opt, list)
                    await flush()
                }
                assert.deepEqual(abortedOf(map), [true, false, false]) //S-asset
                vm.$destroy()
            })
        }

        it('SC16 尚有其他可見之 style 型底圖(疊加層)者不中止; 該疊加層亦關閉時才中止', async function() {
            let [a, o] = [genUrl(), genUrl()]
            let { vm } = await open({ baseMaps: [bmStyle('A', a), bmRaster('ra'), bmStyle('O', o, { colorShade: '', visible: false })] }, genSpriteMap)
            await last().ok({ ...genStyle(), sprite: 'sa' })
            map.loads[0].end()
            vm.toggleOverlayVisible(2)
            await last().ok({ ...genStyle(), sprite: 'so' })
            vm.switchBaseMap(1)
            await flush()
            assert.deepEqual([map.loads.map((l) => l.url), abortedOf(map)[1]], [['sa', 'so'], false]) //S-asset
            vm.toggleOverlayVisible(2)
            assert.equal(abortedOf(map)[1], true) //S-asset
            vm.$destroy()
        })

        describe('操作時 opt 之底圖清單已改而監看尚未執行', function() {
            let ov = (name, ext) => bmRaster(name, { colorShade: '', visible: true, opacity: 0.8, ...ext })
            let lists = () => [
                [bmRaster('oa', { visible: true }), bmRaster('ob'), ov('oc'), ov('od', { visible: false })],
                [null, bmRaster('na'), ov('nb'), bmRaster('nc', { visible: true }), 'x', ov('nd', { visible: false })], //略過非物件者後之索引為 na 0、nb 1、nc 2、nd 3
            ]
            let snap = (list) => JSON.parse(JSON.stringify(list))
            let nameOf = (list) => list.filter((v) => v && v.name).map((v) => `${v.name}${v.visible ? '+' : '-'}${v.opacity ?? ''}`).join()
            //監看到來前後對地圖之動作數
            let nCall = () => map.calls.length + map.sets.length + map.assets.length
            let opened = async (list) => {
                let r = await open({ baseMaps: list })
                map.calls = []
                map.sets = []
                return r
            }

            const OPS = {
                switchBaseMap: [(vm) => vm.switchBaseMap(0), undefined, 'na+,nb+0.8,nc-,nd-0.8', ['na', 'nb']],
                toggleOverlayVisible: [(vm) => vm.toggleOverlayVisible(3), undefined, 'na-,nb+0.8,nc+,nd+0.8', ['nc', 'nb', 'nd']],
                setOverlayOpacity: [(vm) => vm.setOverlayOpacity(1, 0.35), true, 'na-,nb+0.35,nc+,nd-0.8', ['nc', 'nb']],
                previewOverlayOpacity: [(vm) => vm.previewOverlayOpacity('nb', 0.35), true, 'na-,nb+0.8,nc+,nd-0.8', ['nc', 'nb']],
                reloadBaseMapStyle: [(vm) => vm.reloadBaseMapStyle(0), undefined, 'na-,nb+0.8,nc+,nd-0.8', ['nc', 'nb']],
            }
            for (let [k, [run, want, names, onMap]] of Object.entries(OPS)) {
                it(`SP1 ${k}: 同一輪換清單後操作, 作用於新清單而舊清單不變; 監看到來時不再動地圖`, async function() {
                    let [a, b] = lists()
                    let { vm, opt } = await opened(a)
                    let a0 = snap(a)
                    opt.panelBaseMaps.baseMaps = b
                    assert.equal(run(vm), want)
                    assert.deepEqual([nameOf(b), nameOf(vm.panelBaseMaps.baseMaps)], [names, names]) //S-op
                    assert.deepEqual([snap(a), shown(map)], [a0, onMap]) //S-op: 舊清單不被改寫
                    let paint = map.sets.filter((v) => v[1] === 'raster-opacity').map((v) => v[2])
                    assert.deepEqual(paint, /Opacity/.test(k) ? [0.35] : []) //S-op
                    assert.equal(map.calls.filter((c) => c[0] === 'addSource').length, 4, '前提: 新清單已套用')
                    let n = nCall()
                    await flush()
                    assert.deepEqual([nCall() - n, nameOf(b), shown(map)], [0, names, onMap]) //S-op: 不重做
                    vm.$destroy()
                })
            }

            it('SP2 換成內容相同之另一份清單後操作: 寫回新的一份, 監看到來時不還原也不再動地圖', async function() {
                let { vm, opt } = await opened(lists()[0])
                let a = opt.panelBaseMaps.baseMaps
                let [a0, b] = [snap(a), snap(a)]
                opt.panelBaseMaps.baseMaps = b
                vm.switchBaseMap(1)
                vm.setOverlayOpacity(2, 0.4)
                let n = nCall()
                await flush()
                assert.deepEqual([nameOf(b), snap(a), shown(map)], ['oa-,ob+,oc+0.4,od-0.8', a0, ['ob', 'oc']]) //S-op
                assert.deepEqual([nCall() - n, map.calls], [0, []]) //S-op: 不重建
                vm.$destroy()
            })

            it('SP3 就地改動清單(改欄位、刪除、調換順序)後操作: 依改後之內容與索引', async function() {
                let { vm, opt } = await opened(lists()[0])
                let list = opt.panelBaseMaps.baseMaps
                vm.$set(list[3], 'visible', true)
                vm.toggleOverlayVisible(3)
                assert.equal(nameOf(list), 'oa+,ob-,oc+0.8,od-0.8') //S-op: 先改為可見, 再切換為隱藏
                list.splice(1, 1)
                vm.setOverlayOpacity(1, 0.3)
                assert.equal(nameOf(list), 'oa+,oc+0.3,od-0.8') //S-op
                list.reverse()
                vm.toggleOverlayVisible(0)
                assert.equal(nameOf(list), 'od+0.8,oc+0.3,oa+') //S-op
                let n = nCall()
                await flush()
                assert.deepEqual([nCall() - n, nameOf(vm.panelBaseMaps.baseMaps), shown(map)], [0, nameOf(list), ['oa', 'od', 'oc']]) //S-op
                vm.$destroy()
            })

            it('SP4 處理後索引超出範圍、型別不合、清單改為空或不再給: 依各方法既有之無效處置, 不拋錯; 不再給者沿用現行清單而不寫回', async function() {
                let { vm, opt } = await opened(lists()[0])
                opt.panelBaseMaps.baseMaps = [bmRaster('na', { visible: true }), bmStyle('樣式', genUrl(), { colorShade: '', visible: false })]
                let list = opt.panelBaseMaps.baseMaps
                let l0 = snap(list)
                assert.deepEqual([vm.setOverlayOpacity(3, 0.3), vm.setOverlayOpacity(1, 0.3), vm.toggleOverlayVisible(3)], [false, false, undefined])
                assert.deepEqual([snap(list), nameOf(vm.panelBaseMaps.baseMaps)], [l0, 'na+,樣式-']) //S-op
                vm.switchBaseMap(3)
                assert.equal(nameOf(list), 'na-,樣式-') //查無者全部底圖隱藏
                opt.panelBaseMaps.baseMaps = []
                assert.deepEqual([vm.setOverlayOpacity(0, 0.3), vm.toggleOverlayVisible(0), vm.switchBaseMap(0), vm.previewOverlayOpacity('na', 0.3)], [false, undefined, undefined, false])
                assert.deepEqual([vm.panelBaseMaps.baseMaps, shown(map)], [[], []])
                let b = [bmRaster('ba', { visible: true }), ov('bb')]
                opt.panelBaseMaps.baseMaps = b
                await flush()
                let b0 = snap(b)
                opt.panelBaseMaps = { terrainMap: {} }
                vm.toggleOverlayVisible(1)
                assert.deepEqual([nameOf(vm.panelBaseMaps.baseMaps), snap(b), opt.panelBaseMaps], ['ba+,bb-0.8', b0, { terrainMap: {} }]) //S-op
                let n = nCall()
                await flush()
                assert.deepEqual([nCall() - n, nameOf(vm.panelBaseMaps.baseMaps), shown(map)], [0, 'ba+,bb-0.8', ['ba']])
                vm.$destroy()
            })

            it('SP5 拖曳滑桿(預覽, 放開時提交)期間換清單: 圖層回到新清單之值, 其後之預覽與提交作用於新清單, 舊清單不變', async function() {
                for (let same of [true, false]) { //與提交同一輪, 或於兩次預覽之間
                    let [a, b] = [[bmRaster('oa', { visible: true }), ov('ob')], [ov('nx'), bmRaster('oa', { visible: true }), ov('ob', { opacity: 0.6 })]]
                    let { vm, opt } = await opened(a)
                    let a0 = snap(a)
                    let optsOf = () => map.sets.splice(0).map((v) => [/tile_example_(\w\w)/.exec(v[0])[1], v[2]])
                    assert.equal(vm.previewOverlayOpacity('ob', 0.5), true)
                    assert.deepEqual([optsOf(), snap(a)], [[['ob', 0.5]], a0], '前提: 只預覽')
                    opt.panelBaseMaps.baseMaps = b
                    if (!same) {
                        await flush()
                        assert.equal(map.layers.find((l) => /ob/.test(l.id)).paint['raster-opacity'], 0.6) //J-prev: 回到已提交值
                        assert.equal(vm.previewOverlayOpacity('ob', 0.4), true)
                        assert.deepEqual([optsOf(), nameOf(b)], [[['ob', 0.4]], 'nx+0.8,oa+,ob+0.6'])
                    }
                    assert.equal(vm.setOverlayOpacity(2, 0.3), true)
                    assert.deepEqual([optsOf(), nameOf(b), snap(a)], [[['ob', 0.3]], 'nx+0.8,oa+,ob+0.3', a0], `同一輪 ${same}`) //S-op
                    let n = nCall()
                    await flush()
                    assert.equal(nCall() - n, 0) //S-op
                    vm.$destroy()
                }
            })

            it('SP6 使用端清單之取得只認 panelBaseMaps 之自有鍵 baseMaps 且為陣列: 繼承者不採用也不寫回, 空陣列不寫回', async function() {
                let own = Object.create({ baseMaps: [bmRaster('px', { visible: true }), bmRaster('py')] })
                own.terrainMap = {}
                map = genMap()
                globalThis.__fakeMap = map
                let opt = { center: [23.5, 121], zoom: 6, panelBaseMaps: own }
                let vm = new Vue({ ...C, render: () => null, mounted: () => {}, propsData: { opt } })
                vm.initMap()
                map.fire('load')
                let p0 = snap(own.baseMaps)
                assert.ok(!nameOf(vm.panelBaseMaps.baseMaps).includes('px'), '前提: 內部為內建清單')
                vm.switchBaseMap(1)
                vm.toggleOverlayVisible(0)
                assert.deepEqual([snap(own.baseMaps), Object.keys(own)], [p0, ['terrainMap']]) //S-op
                vm.$destroy()
            })

            it('SP7 沒有待處理者: 操作不重跑清單之處理; 不論有無待處理皆不讀取資料圖層; 條目未給 visible 者不補寫該欄位', async function() {
                let list = [bmRaster('oa', { visible: true }), bmRaster('ob'), ov('oc', { visible: undefined }), ov('od')]
                delete list[2].visible
                let { vm, opt } = await opened(list)
                let nRead = 0
                vm.$set(opt, 'pointSets', [Object.defineProperty({ points: [] }, 'title', { enumerable: true, configurable: true, get: () => `${nRead++}` })])
                await flush()
                let n = 0
                let fun = vm.processPanelBaseMaps
                vm.processPanelBaseMaps = () => {
                    n++
                    fun()
                }
                let ops = () => {
                    vm.switchBaseMap(1)
                    vm.setOverlayOpacity(3, 0.3)
                    vm.previewOverlayOpacity('od', 0.4)
                    vm.toggleOverlayVisible(3)
                    vm.reloadBaseMapStyle(1)
                }
                nRead = 0
                ops()
                assert.deepEqual([n, nRead], [0, 0]) //S-op
                assert.ok(!('visible' in list[2]))
                let k = nCall()
                await flush()
                assert.equal(nCall() - k, 0) //S-op
                n = 0
                nRead = 0
                opt.panelBaseMaps.baseMaps = lists()[0]
                ops()
                assert.deepEqual([n, nRead], [1, 0]) //S-op: 只處理一次
                vm.$destroy()
            })

            it('SP8 操作途中(地圖同步發出之事件)使用端又換清單: 顯隱寫回操作所用之那一份, 新清單由其後之監看套用', async function() {
                let [a, b] = [[bmRaster('oa', { visible: true }), bmRaster('ob')], [bmRaster('na', { visible: true }), bmRaster('nb')]]
                let { vm, opt } = await opened(a)
                let fun = map.setLayoutProperty
                map.setLayoutProperty = (...args) => {
                    fun(...args)
                    opt.panelBaseMaps.baseMaps = b
                }
                vm.switchBaseMap(1)
                map.setLayoutProperty = fun
                assert.deepEqual([nameOf(a), nameOf(b)], ['oa-,ob+', 'na+,nb-']) //S-op
                await flush()
                assert.deepEqual([nameOf(b), shown(map)], ['na+,nb-', ['na']]) //S-op
                vm.$destroy()
            })
        })
    })
})
