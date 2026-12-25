// unit: 圖台移動狀態追蹤(根節點 state 屬性之來源 src/js/moveState.mjs, 規則帳本 R16)
//
// 以假 map + 假時鐘驗證(不需瀏覽器; 計時器一律注入, 以虛擬時間推進, 不用 sleep 後斷言):
//   J-init   state 初值為 'moving'(初次載入至首次 idle 前亦為移動中)
//   J-start  maplibre movestart 設為 'moving'; moveend 後仍為 'moving'(等圖磚載入與繪製完成), idle 事件才設為 'idle'
//   J-wheel  靜止時收到滾輪事件即轉 'moving'(搶在 movestart 之前); 未引起移動(層級已達上下限)則逾時落定
//   J-hold   待移動(滾輪已到而 movestart 未至; 靜止時, 或仍為 'moving' 而相機已停時到達之滾輪): 期間之 idle 事件與逾時後備到期不使狀態落定, 只記下;
//            movestart 到來即解除並清除已記下者; 最後一次滾輪後 wheelWaitMs 內無 movestart 亦解除, 已記下者隨即落定(地圖在移動中則續等), 未記下者照原本之等待繼續;
//            投影遷移使已記下者失效; 相機移動中(isMoving() 為 true)之滾輪不記為待移動
//   J-proj   投影遷移(maplibre projectiontransition, 無 movestart 亦然)期間為 'moving', idle 事件或逾時落定
//   J-back   逾時後備: idle 事件未觸發(圖磚逾時未載完、繪製被暫停)時, 相機停止 idleWaitMs 後仍落定為 'idle'; 逾時當下地圖仍在移動則續等
//   J-once   狀態有變才通知(onChange); dispose 後不再回應事件、不留計時器與監聽
import assert from 'assert'
import { createMoveState, MOVE_STATE_MOVING, MOVE_STATE_IDLE, MOVE_IDLE_WAIT_MS, MOVE_WHEEL_WAIT_MS } from '../src/js/moveState.mjs'

//假時鐘: setTimer/clearTimer 注入, advance 依到期序執行(含執行中新排入且到期者); 同時到期者依建立先後, lastFirst 為真則反序(驗結果與先後無關)
function fakeClock(lastFirst = false) {
    let now = 0
    let seq = 0
    let timers = new Map()
    return {
        get now() {
            return now
        },
        get pending() {
            return timers.size
        },
        setTimer(fn, ms) {
            let id = ++seq
            timers.set(id, { at: now + ms, fn })
            return id
        },
        clearTimer(id) {
            timers.delete(id)
        },
        advance(ms) {
            let end = now + ms
            for (;;) {
                let next = null
                for (let [id, t] of timers) {
                    if (t.at <= end && (next === null || t.at < next.t.at || (t.at === next.t.at && (id < next.id) !== lastFirst))) next = { id, t }
                }
                if (!next) break
                timers.delete(next.id)
                now = Math.max(now, next.t.at)
                next.t.fn()
            }
            now = end
        },
    }
}

//假 map: Evented 子集 + isMoving + getCanvasContainer(含 wheel 監聽)
function fakeMap(withContainer = true) {
    let hs = {}
    let wheelHs = []
    let map = {
        moving: false,
        on(k, f) {
            (hs[k] = hs[k] || []).push(f)
        },
        off(k, f) {
            hs[k] = (hs[k] || []).filter((x) => x !== f)
        },
        fire(k) {
            for (let f of (hs[k] || []).slice()) f()
        },
        count(k) {
            return (hs[k] || []).length
        },
        isMoving() {
            return map.moving
        },
        wheelCount: () => wheelHs.length,
        wheel() {
            for (let f of wheelHs.slice()) f()
        },
    }
    if (withContainer) {
        let el = {
            addEventListener(k, f, o) {
                assert.strictEqual(k, 'wheel')
                assert.strictEqual(o && o.passive, true, 'wheel 監聽須為 passive(不改變滾輪縮放行為)')
                wheelHs.push(f)
            },
            removeEventListener(k, f) {
                wheelHs = wheelHs.filter((x) => x !== f)
            },
        }
        map.getCanvasContainer = () => el
    }
    return map
}

function setup(opt = {}, lastFirst = false) {
    let clock = fakeClock(lastFirst)
    let map = fakeMap()
    let log = []
    let ms = createMoveState(map, (s, reason) => log.push([s, reason]), { setTimer: clock.setTimer, clearTimer: clock.clearTimer, ...opt })
    return { clock, map, log, ms }
}

//相機已停、等 idle 中: 載入完成並靜止後移動一次, 停在 moveend(此時 t=0, 逾時後備於 idleWaitMs 到期); log 自該次移動之 movestart 起記
function setupWaiting(opt = {}, lastFirst = false) {
    let r = setup(opt, lastFirst)
    r.map.fire('load'); r.map.fire('idle'); r.log.length = 0
    r.map.moving = true
    r.map.fire('movestart')
    r.map.moving = false
    r.map.fire('moveend')
    return r
}

describe('unit-moveState', function() {

    it('U33 J-init 初值為 moving; load 後仍 moving(等首次 idle); 首次 idle 才為 idle', function() {
        let { clock, map, log, ms } = setup()
        assert.strictEqual(ms.getState(), MOVE_STATE_MOVING)
        assert.strictEqual(MOVE_STATE_MOVING, 'moving')
        assert.strictEqual(MOVE_STATE_IDLE, 'idle')
        map.fire('load')
        assert.strictEqual(ms.getState(), MOVE_STATE_MOVING)
        assert.deepStrictEqual(log, [], '初值不通知; load 不改變狀態')
        clock.advance(100)
        map.fire('idle')
        assert.strictEqual(ms.getState(), MOVE_STATE_IDLE)
        assert.deepStrictEqual(log, [['idle', 'idle']])
        assert.strictEqual(clock.pending, 0, 'idle 落定後不留計時器')
    })

    it('U34 J-start movestart → moving; moveend 後仍 moving; idle → idle', function() {
        let { clock, map, log, ms } = setup()
        map.fire('load'); map.fire('idle'); log.length = 0
        map.moving = true
        map.fire('movestart')
        assert.strictEqual(ms.getState(), 'moving')
        clock.advance(500)
        map.moving = false
        map.fire('moveend')
        assert.strictEqual(ms.getState(), 'moving', '相機已停止仍須等圖磚載入與繪製完成(idle 事件)')
        clock.advance(200)
        assert.strictEqual(ms.getState(), 'moving')
        map.fire('idle')
        assert.strictEqual(ms.getState(), 'idle')
        assert.deepStrictEqual(log, [['moving', 'movestart'], ['idle', 'idle']])
    })

    it('U35 J-back 逾時後備: idle 事件未觸發, moveend 後 idleWaitMs 內仍 moving, 到時落定為 idle(reason=timeout)', function() {
        let { clock, map, log, ms } = setup()
        map.fire('load'); map.fire('idle'); log.length = 0
        map.moving = true
        map.fire('movestart')
        map.moving = false
        map.fire('moveend')
        clock.advance(MOVE_IDLE_WAIT_MS - 1)
        assert.strictEqual(ms.getState(), 'moving', `未到 ${MOVE_IDLE_WAIT_MS}ms 不得落定`)
        clock.advance(1)
        assert.strictEqual(ms.getState(), 'idle')
        assert.deepStrictEqual(log, [['moving', 'movestart'], ['idle', 'timeout']])
        assert.strictEqual(clock.pending, 0)
    })

    it('U36 J-back 逾時當下地圖仍在移動(長動畫/持續手勢)不落定, 續等; 停止後才落定', function() {
        let { clock, map, log, ms } = setup({ idleWaitMs: 1000 })
        map.fire('load'); map.fire('idle'); log.length = 0
        map.moving = true
        map.fire('movestart')
        clock.advance(1000) //計時到, 但仍在移動
        clock.advance(1000)
        clock.advance(500)
        assert.strictEqual(ms.getState(), 'moving', '長動畫期間(movestart 後 2500ms 無 moveend)不得落定')
        map.moving = false
        map.fire('moveend')
        clock.advance(999)
        assert.strictEqual(ms.getState(), 'moving')
        clock.advance(1)
        assert.deepStrictEqual(log, [['moving', 'movestart'], ['idle', 'timeout']])
    })

    it('U36b J-back 逾時當下地圖仍在移動而續等, 其後停止而無 moveend 與 idle 事件: 再滿一輪即落定', function() {
        let { clock, map, log, ms } = setup({ idleWaitMs: 1000 })
        map.fire('load'); map.fire('idle'); log.length = 0
        map.moving = true
        map.fire('movestart')
        clock.advance(1000) //計時到, 仍在移動, 續等一輪
        map.moving = false
        clock.advance(999)
        assert.strictEqual(ms.getState(), 'moving')
        clock.advance(1)
        assert.deepStrictEqual(log, [['moving', 'movestart'], ['idle', 'timeout']])
    })

    it('U37 J-back 新的 movestart 重設計時: 舊計時不得落定新一輪移動', function() {
        let { clock, map, log, ms } = setup({ idleWaitMs: 1000 })
        map.fire('load'); map.fire('idle'); log.length = 0
        map.moving = true
        map.fire('movestart')
        map.moving = false
        map.fire('moveend') //t=0 起算 1000
        clock.advance(600)
        map.moving = true
        map.fire('movestart') //t=600 重設 → 1600
        clock.advance(900) //t=1500 > 舊計時(1000)
        map.moving = false
        assert.strictEqual(ms.getState(), 'moving', '舊計時(t=1000)已被重設, 不得在 t=1000 落定')
        clock.advance(100) //t=1600 新計時到, 不在移動中 → 落定
        assert.strictEqual(ms.getState(), 'idle')
        assert.deepStrictEqual(log, [['moving', 'movestart'], ['idle', 'timeout']], '連續兩次 movestart 只通知一次 moving')
    })

    it('U38 J-once 狀態有變才通知: 重複 idle 只通知一次; 移動中重複 movestart/moveend 不重複通知', function() {
        let { map, log } = setup()
        map.fire('load')
        map.fire('idle'); map.fire('idle'); map.fire('idle')
        assert.deepStrictEqual(log, [['idle', 'idle']])
        log.length = 0
        map.moving = true
        map.fire('movestart'); map.fire('movestart'); map.fire('moveend'); map.fire('moveend')
        assert.deepStrictEqual(log, [['moving', 'movestart']])
    })

    it('U39 J-wheel 靜止時滾輪 → 立即 moving(搶在 movestart 前); movestart 前之 idle 事件不採計; movestart 後 idle 才落定', function() {
        let { clock, map, log, ms } = setup()
        map.fire('load'); map.fire('idle'); log.length = 0
        assert.strictEqual(ms.getState(), 'idle')
        map.wheel()
        assert.strictEqual(ms.getState(), 'moving')
        clock.advance(40)
        map.fire('idle') //與滾輪無關之 idle(如圖磚淡入結束)
        assert.strictEqual(ms.getState(), 'moving', '滾輪已到而 movestart 未至: 此 idle 非本次移動之終點')
        clock.advance(40)
        map.moving = true
        map.fire('movestart')
        clock.advance(300)
        map.moving = false
        map.fire('moveend')
        map.fire('idle')
        assert.strictEqual(ms.getState(), 'idle')
        assert.deepStrictEqual(log, [['moving', 'wheel'], ['idle', 'idle']])
    })

    it('U40 J-wheel 滾輪未引起移動(層級已達上下限): wheelWaitMs 後落定 idle(reason=timeout), 不等 idleWaitMs', function() {
        let { clock, map, log, ms } = setup()
        map.fire('load'); map.fire('idle'); log.length = 0
        map.wheel()
        clock.advance(MOVE_WHEEL_WAIT_MS - 1)
        assert.strictEqual(ms.getState(), 'moving')
        clock.advance(1)
        assert.strictEqual(ms.getState(), 'idle')
        assert.deepStrictEqual(log, [['moving', 'wheel'], ['idle', 'timeout']])
        assert.ok(MOVE_WHEEL_WAIT_MS < MOVE_IDLE_WAIT_MS)
    })

    it('U41 J-hold 相機已停、等 idle 中之滾輪: 不縮短原本之等待; 其後 movestart 前之 idle 事件不採計', function() {
        //未引起移動且 idle 事件未發: 滾輪後 600ms 解除待移動, 照原本之等待至 3000ms 才由逾時後備落定
        let a = setupWaiting()
        a.clock.advance(100)
        a.map.wheel()
        a.clock.advance(700)
        assert.strictEqual(a.ms.getState(), 'moving', '不得因滾輪縮短為 600ms')
        a.clock.advance(MOVE_IDLE_WAIT_MS - 800 - 1)
        assert.strictEqual(a.ms.getState(), 'moving')
        a.clock.advance(1)
        assert.deepStrictEqual(a.log, [['moving', 'movestart'], ['idle', 'timeout']])
        //解除後之 idle 事件照常採計
        let b = setupWaiting()
        b.clock.advance(100)
        b.map.wheel()
        b.clock.advance(MOVE_WHEEL_WAIT_MS)
        b.map.fire('idle')
        assert.deepStrictEqual(b.log, [['moving', 'movestart'], ['idle', 'idle']])
        //待移動中之 idle 事件不採計
        let c = setupWaiting()
        c.clock.advance(100)
        c.map.wheel()
        c.map.fire('idle')
        assert.strictEqual(c.ms.getState(), 'moving', '滾輪已到而 movestart 未至: 此 idle 非本次移動之終點')
        assert.deepStrictEqual(c.log, [['moving', 'movestart']])
    })

    it('U41b J-hold 待移動中 idle 先到再 movestart: 只有一段 moving → idle, 已記下之 idle 不使其後之移動提早落定', function() {
        for (let early of [false, true]) { //滾輪先於或後於追蹤器處理 moveend(同一次事件派發內, 監聽器先後不定)
            let { clock, map, log, ms } = setup()
            map.fire('load'); map.fire('idle'); log.length = 0
            map.moving = true
            map.fire('movestart')
            map.moving = false
            if (early) map.wheel()
            map.fire('moveend')
            if (!early) map.wheel()
            map.fire('idle')
            clock.advance(80)
            assert.strictEqual(ms.getState(), 'moving')
            map.moving = true
            map.fire('movestart')
            clock.advance(400)
            map.moving = false
            map.fire('moveend') //t=480
            clock.advance(MOVE_WHEEL_WAIT_MS) //t=1080: 逾滾輪後 600ms
            assert.strictEqual(ms.getState(), 'moving', '須等新的 idle 事件')
            map.wheel() //再次待移動而未引起移動: 解除時不得以前一次移動所記下之 idle 落定
            clock.advance(MOVE_WHEEL_WAIT_MS)
            assert.strictEqual(ms.getState(), 'moving', '已記下之 idle 屬前一次移動, movestart 到來即清除')
            map.fire('idle')
            assert.deepStrictEqual(log, [['moving', 'movestart'], ['idle', 'idle']], '恰一段')
            assert.strictEqual(clock.pending, 0, '落定後不留計時器')
        }
    })

    it('U41c J-hold 待移動中 idle 先到而不移動(層級已達上下限): 滾輪後 600ms 落定, 不等逾時後備, 只通知一次', function() {
        let { clock, map, log, ms } = setupWaiting()
        clock.advance(100)
        map.wheel()
        clock.advance(50)
        map.fire('idle')
        clock.advance(MOVE_WHEEL_WAIT_MS - 50 - 1)
        assert.strictEqual(ms.getState(), 'moving')
        clock.advance(1)
        assert.strictEqual(ms.getState(), 'idle')
        assert.strictEqual(clock.pending, 0, '落定後不留計時器(逾時後備一併清除)')
        clock.advance(MOVE_IDLE_WAIT_MS * 2)
        assert.deepStrictEqual(log, [['moving', 'movestart'], ['idle', 'timeout']])
    })

    it('U41d J-hold/J-proj 待移動中投影切換: 先前記下之 idle 失效(圖磚重載), 其後之 idle 事件才算; 仍為待移動', function() {
        //相機已停時之滾輪: idle 已記下 → 投影遷移 → 600ms 解除時不得落定 → 圖磚重載完成之 idle 才落定
        let a = setupWaiting()
        a.map.wheel()
        a.map.fire('idle')
        a.clock.advance(100)
        a.map.fire('projectiontransition')
        a.clock.advance(MOVE_WHEEL_WAIT_MS)
        assert.strictEqual(a.ms.getState(), 'moving', '投影遷移後圖磚重載中, 不得以遷移前之 idle 落定')
        a.map.fire('idle')
        assert.deepStrictEqual(a.log, [['moving', 'movestart'], ['idle', 'idle']])
        //遷移後之 idle 於待移動中到達: 仍不採計, 解除時落定
        let b = setupWaiting()
        b.map.wheel()
        b.clock.advance(100)
        b.map.fire('projectiontransition')
        b.clock.advance(100)
        b.map.fire('idle')
        assert.strictEqual(b.ms.getState(), 'moving', '投影遷移不解除待移動')
        b.clock.advance(MOVE_WHEEL_WAIT_MS - 200)
        assert.deepStrictEqual(b.log, [['moving', 'movestart'], ['idle', 'timeout']])
        //靜止時之滾輪亦同: 遷移後無 idle 事件者, 由投影遷移重設之逾時後備(3000ms)落定
        let c = setup()
        c.map.fire('load'); c.map.fire('idle'); c.log.length = 0
        c.map.wheel()
        c.clock.advance(100)
        c.map.fire('projectiontransition')
        c.clock.advance(MOVE_IDLE_WAIT_MS - 1)
        assert.strictEqual(c.ms.getState(), 'moving', '解除待移動時(滾輪後 600ms)不得落定: 投影遷移後尚未收到 idle')
        c.clock.advance(1)
        assert.deepStrictEqual(c.log, [['moving', 'wheel'], ['idle', 'timeout']])
    })

    it('U41e J-hold 連續滾輪以最後一次重新起算, 已記下之 idle 保留; 全程只有一段', function() {
        //相機已停時起: 滾輪 t=100、500、900, idle 事件於 t=150
        let a = setupWaiting()
        a.clock.advance(100)
        a.map.wheel()
        a.clock.advance(50)
        a.map.fire('idle')
        a.clock.advance(350)
        a.map.wheel()
        a.clock.advance(400)
        a.map.wheel()
        a.clock.advance(MOVE_WHEEL_WAIT_MS - 1)
        assert.strictEqual(a.ms.getState(), 'moving', '以最後一次滾輪(t=900)起算')
        a.clock.advance(1)
        assert.deepStrictEqual(a.log, [['moving', 'movestart'], ['idle', 'timeout']])
        assert.strictEqual(a.clock.pending, 0)
        //靜止時起
        let b = setup()
        b.map.fire('load'); b.map.fire('idle'); b.log.length = 0
        b.map.wheel()
        b.clock.advance(400)
        b.map.wheel()
        b.clock.advance(MOVE_WHEEL_WAIT_MS - 1)
        assert.strictEqual(b.ms.getState(), 'moving')
        b.clock.advance(1)
        assert.deepStrictEqual(b.log, [['moving', 'wheel'], ['idle', 'timeout']])
    })

    it('U41f J-hold 逾時後備與解除待移動: 待移動中後備到期不落定(隨即 movestart 者無閃爍); 同時到期者不論先後, 皆於該時點落定一次', function() {
        //後備於待移動中到期(t=3000), 其後 movestart: 恰一段
        let a = setupWaiting()
        a.clock.advance(MOVE_IDLE_WAIT_MS - 30)
        a.map.wheel()
        a.clock.advance(60)
        assert.strictEqual(a.ms.getState(), 'moving', '滾輪已到而 movestart 未至, 後備到期不得落定')
        a.map.moving = true
        a.map.fire('movestart')
        a.map.moving = false
        a.map.fire('moveend')
        a.map.fire('idle')
        assert.deepStrictEqual(a.log, [['moving', 'movestart'], ['idle', 'idle']])
        //後備於待移動中到期而不移動: 解除時落定
        let b = setupWaiting()
        b.clock.advance(MOVE_IDLE_WAIT_MS - 30)
        b.map.wheel()
        b.clock.advance(MOVE_WHEEL_WAIT_MS - 1)
        assert.strictEqual(b.ms.getState(), 'moving')
        b.clock.advance(1)
        assert.deepStrictEqual(b.log, [['moving', 'movestart'], ['idle', 'timeout']])
        //兩者同時到期(t=3000): 計時器先後 × 有無記下 idle
        for (let lastFirst of [false, true]) {
            for (let withIdle of [false, true]) {
                let label = `lastFirst=${lastFirst}, withIdle=${withIdle}`
                let r = setupWaiting({}, lastFirst)
                r.clock.advance(MOVE_IDLE_WAIT_MS - MOVE_WHEEL_WAIT_MS)
                r.map.wheel()
                if (withIdle) r.map.fire('idle')
                r.clock.advance(MOVE_WHEEL_WAIT_MS - 1)
                assert.strictEqual(r.ms.getState(), 'moving', label)
                r.clock.advance(1)
                assert.deepStrictEqual(r.log, [['moving', 'movestart'], ['idle', 'timeout']], label)
                assert.strictEqual(r.clock.pending, 0, label)
            }
        }
    })

    it('U41g J-hold 解除待移動當下地圖在移動中(未見 movestart): 不落定; 原本之後備仍在者照原時點, 已到期者另等一輪', function() {
        //後備仍在: 照 moveend 後 3000ms
        let a = setupWaiting()
        a.map.wheel()
        a.map.fire('idle')
        a.map.moving = true
        a.clock.advance(MOVE_WHEEL_WAIT_MS)
        assert.strictEqual(a.ms.getState(), 'moving', '地圖在移動中不得落定')
        a.map.moving = false
        a.map.wheel() //再次待移動而未引起移動: 先前記下之 idle 早於該段移動, 不得據以落定
        a.clock.advance(MOVE_WHEEL_WAIT_MS)
        assert.strictEqual(a.ms.getState(), 'moving', '先前記下之 idle 已失效')
        a.clock.advance(MOVE_IDLE_WAIT_MS - MOVE_WHEEL_WAIT_MS * 2 - 1)
        assert.strictEqual(a.ms.getState(), 'moving')
        a.clock.advance(1)
        assert.deepStrictEqual(a.log, [['moving', 'movestart'], ['idle', 'timeout']])
        //後備已於待移動中到期: 自解除時另等 3000ms, 不得永遠停在 moving
        let b = setupWaiting()
        b.clock.advance(MOVE_IDLE_WAIT_MS - 100)
        b.map.wheel()
        b.clock.advance(200)
        b.map.moving = true
        b.clock.advance(MOVE_WHEEL_WAIT_MS - 200)
        b.map.moving = false
        b.clock.advance(MOVE_IDLE_WAIT_MS - 1)
        assert.strictEqual(b.ms.getState(), 'moving')
        b.clock.advance(1)
        assert.deepStrictEqual(b.log, [['moving', 'movestart'], ['idle', 'timeout']])
    })

    it('U41h J-hold 相機移動中(isMoving() 為 true)之滾輪不記為待移動: 停止後之 idle 事件當下即落定', function() {
        let { clock, map, log } = setup()
        map.fire('load'); map.fire('idle'); log.length = 0
        map.moving = true
        map.fire('movestart')
        clock.advance(100)
        map.wheel()
        clock.advance(300)
        map.moving = false
        map.fire('moveend')
        map.fire('idle')
        assert.deepStrictEqual(log, [['moving', 'movestart'], ['idle', 'idle']])
        assert.strictEqual(clock.pending, 0)
    })

    it('U41j J-hold 待移動中而 isMoving() 為 true 時(層級上限之連續滾動)到達之滾輪: 不解除亦不重新起算, 自第一次滾輪起滿 600ms 落定', function() {
        let { clock, map, log, ms } = setup()
        map.fire('load'); map.fire('idle'); log.length = 0
        map.wheel()
        map.moving = true //maplibre 視為縮放中而未移動, 無 movestart
        clock.advance(300)
        map.wheel()
        map.moving = false
        clock.advance(MOVE_WHEEL_WAIT_MS - 301)
        assert.strictEqual(ms.getState(), 'moving')
        clock.advance(1)
        assert.deepStrictEqual(log, [['moving', 'wheel'], ['idle', 'timeout']])
        assert.strictEqual(clock.pending, 0)
    })

    it('U41i J-hold/J-init 載入完成前之滾輪未引起移動: 解除待移動時不得落定, 仍等載入後之首次 idle', function() {
        let { clock, map, log, ms } = setup()
        map.wheel()
        clock.advance(MOVE_WHEEL_WAIT_MS * 2)
        assert.strictEqual(ms.getState(), 'moving')
        map.fire('load')
        clock.advance(100)
        map.fire('idle')
        assert.deepStrictEqual(log, [['idle', 'idle']])
    })

    it('U42 J-proj 投影遷移(projectiontransition, 無 movestart): idle → moving(reason=projection); idle 事件落定; 無 idle 事件則逾時落定', function() {
        let { clock, map, log, ms } = setup()
        map.fire('load'); map.fire('idle'); log.length = 0
        map.fire('projectiontransition')
        assert.strictEqual(ms.getState(), 'moving')
        map.fire('idle')
        assert.strictEqual(ms.getState(), 'idle')
        map.fire('projectiontransition')
        clock.advance(MOVE_IDLE_WAIT_MS - 1)
        assert.strictEqual(ms.getState(), 'moving', '逾時前不得落定')
        clock.advance(1)
        assert.strictEqual(ms.getState(), 'idle')
        assert.deepStrictEqual(log, [['moving', 'projection'], ['idle', 'idle'], ['moving', 'projection'], ['idle', 'timeout']])
    })

    it('U42b J-proj 移動中發生投影遷移(自動投影於 zoomend 內切換): 仍 moving 不重複通知, 重設計時, 其後 idle 事件落定', function() {
        let { clock, map, log, ms } = setup({ idleWaitMs: 1000 })
        map.fire('load'); map.fire('idle'); log.length = 0
        map.moving = true
        map.fire('movestart')
        clock.advance(900)
        map.fire('projectiontransition') //重設 → t=1900
        map.moving = false
        map.fire('moveend') //重設 → t=1900
        clock.advance(999)
        assert.strictEqual(ms.getState(), 'moving')
        map.fire('idle')
        assert.strictEqual(ms.getState(), 'idle')
        assert.deepStrictEqual(log, [['moving', 'movestart'], ['idle', 'idle']])
    })

    it('U43 J-init 首次 idle 前載入逾時(load 後 idle 事件未觸發)亦落定 idle', function() {
        let { clock, map, log, ms } = setup()
        map.fire('load')
        clock.advance(MOVE_IDLE_WAIT_MS - 1)
        assert.strictEqual(ms.getState(), 'moving')
        clock.advance(1)
        assert.strictEqual(ms.getState(), 'idle')
        assert.deepStrictEqual(log, [['idle', 'timeout']])
    })

    it('U44 J-once dispose: 取消監聽與計時器, 其後事件與 markMoving 不改狀態', function() {
        let { clock, map, log, ms } = setup()
        map.fire('load'); map.fire('idle'); log.length = 0
        map.moving = true
        map.fire('movestart')
        assert.ok(clock.pending > 0)
        ms.dispose()
        assert.strictEqual(clock.pending, 0, 'dispose 須清除計時器')
        for (let k of ['load', 'movestart', 'moveend', 'projectiontransition', 'idle']) assert.strictEqual(map.count(k), 0, `dispose 須取消 ${k} 監聽`)
        assert.strictEqual(map.wheelCount(), 0, 'dispose 須取消 wheel 監聽')
        map.fire('idle'); map.wheel(); map.fire('projectiontransition'); map.fire('movestart')
        clock.advance(MOVE_IDLE_WAIT_MS * 2)
        assert.strictEqual(ms.getState(), 'moving', 'dispose 後狀態凍結')
        assert.deepStrictEqual(log, [['moving', 'movestart']])
    })

    it('U44b J-once/J-hold 待移動中 dispose: 逾時後備與待移動之計時器皆清除, 狀態凍結; 於 onChange 內 dispose 者其後亦不改狀態', function() {
        for (let withIdle of [false, true]) {
            let { clock, map, log, ms } = setupWaiting()
            map.wheel()
            if (withIdle) map.fire('idle')
            assert.strictEqual(clock.pending, 2, '前提: 兩個計時器皆在')
            ms.dispose()
            assert.strictEqual(clock.pending, 0, 'dispose 須清除一切計時器')
            clock.advance(MOVE_IDLE_WAIT_MS * 2)
            assert.deepStrictEqual(log, [['moving', 'movestart']])
        }
        //onChange 內 dispose: 通知返回後才起之計時器到期亦不得再通知
        for (let trigger of ['wheel', 'movestart']) {
            let clock = fakeClock()
            let map = fakeMap()
            let log = []
            let ms = createMoveState(map, (s, reason) => {
                log.push([s, reason])
                if (s === 'moving') ms.dispose()
            }, { setTimer: clock.setTimer, clearTimer: clock.clearTimer })
            map.fire('load'); map.fire('idle'); log.length = 0
            if (trigger === 'wheel') map.wheel()
            else map.fire(trigger)
            clock.advance(MOVE_IDLE_WAIT_MS * 2)
            assert.deepStrictEqual(log, [['moving', trigger]], trigger)
            assert.strictEqual(ms.getState(), 'moving', trigger)
        }
    })

    it('U45 opt 非法值(NaN/負數/字串/null)用預設; 合法 0 有效; map 無 getCanvasContainer 不拋錯', function() {
        for (let bad of [NaN, -1, '500', null, undefined, Infinity]) {
            let { clock, map, ms } = setup({ idleWaitMs: bad, wheelWaitMs: bad })
            map.fire('load'); map.fire('idle')
            map.wheel()
            clock.advance(MOVE_WHEEL_WAIT_MS)
            assert.strictEqual(ms.getState(), 'idle', `wheelWaitMs=${String(bad)} 應用預設 ${MOVE_WHEEL_WAIT_MS}`)
            map.moving = true; map.fire('movestart'); map.moving = false; map.fire('moveend')
            clock.advance(MOVE_IDLE_WAIT_MS - 1)
            assert.strictEqual(ms.getState(), 'moving', `idleWaitMs=${String(bad)} 應用預設 ${MOVE_IDLE_WAIT_MS}`)
            clock.advance(1)
            assert.strictEqual(ms.getState(), 'idle')
        }
        let z = setup({ idleWaitMs: 0 }) //0 為有效值(不可視為未給)
        z.map.fire('load')
        z.clock.advance(0)
        assert.strictEqual(z.ms.getState(), 'idle', 'idleWaitMs=0 有效')
        let clock = fakeClock()
        let map = fakeMap(false)
        let ms = createMoveState(map, () => {}, { setTimer: clock.setTimer, clearTimer: clock.clearTimer })
        map.fire('load'); map.fire('idle')
        assert.strictEqual(ms.getState(), 'idle')
        ms.dispose()
    })

    it('U46 預設計時器為真實 setTimeout/clearTimeout(未注入時可用); 以狀態通知事件同步, 非固定等待', async function() {
        let map = fakeMap()
        let ms = null
        let got = await new Promise((resolve) => {
            ms = createMoveState(map, (s, r) => resolve([s, r]), { idleWaitMs: 20 })
            map.fire('load')
        })
        assert.deepStrictEqual(got, ['idle', 'timeout'])
        ms.dispose()
    })

})
