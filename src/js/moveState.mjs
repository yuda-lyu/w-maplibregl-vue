/**
 * moveState.mjs
 * 圖台「移動中」狀態追蹤(元件根節點 state 屬性之來源, 規則帳本 R16)。
 * 比照 w-component-vue WDrawer 之 state 語彙: 過場中為進行式('moving'), 落定為終態('idle');
 * 落定以 maplibre 之 idle 事件(相機停止, 且圖磚載入與繪製完成)為主, 逾時後備為輔(事件未觸發亦須落定)。
 * 純邏輯模組(不依賴 Vue / DOM 全域), 計時器可注入, 供單元測試。
 */

export const MOVE_STATE_MOVING = 'moving'
export const MOVE_STATE_IDLE = 'idle'

/** 相機停止(moveend)或標記移動中後, 等 idle 事件之上限(ms), 逾時即落定, 為 idle 事件未觸發(圖磚逾時未載完、繪製被暫停等)之後備 */
export const MOVE_IDLE_WAIT_MS = 3000

/** 滾輪事件後, 等 maplibre 開始移動(movestart)之上限(ms), 自最後一次記為待移動之滾輪起算(maplibre 於滾動期間視為縮放中, isMoving() 為 true 時到達者不重新起算, 即相隔不足約 400ms 之連續滾動)。maplibre 滾輪縮放自首個 wheel 事件到 movestart 約 40~80ms(辨識滾輪類型之 40ms 計時加下一影格), 層級已達上下限之滾輪則根本不移動 */
export const MOVE_WHEEL_WAIT_MS = 600


/**
 * 建立圖台移動狀態追蹤
 *
 * 轉換時點:
 *   'moving' ← 初始(首次 idle 前, 含載入中)、movestart(panTo/easeTo/flyTo/zoomTo/jumpTo、滾輪、拖曳、縮放鈕、羅盤、resize 等任何相機移動)、
 *              靜止時之滾輪事件(搶在 movestart 之前, 見 MOVE_WHEEL_WAIT_MS)、projectiontransition(投影真正遷移:
 *              opt.projection 變更、自動投影跨層級 8、使用端 setProjection; 此類切換可無 movestart, 但其後重繪與圖磚重載至 idle 前畫面仍在變)
 *   'idle'   ← map 的 idle 事件、或逾時後備: 計時到時地圖不在移動中即落定(移動中則續等); 待移動中者延後, 見下
 * 逾時後備之計時於 load、movestart、moveend、projectiontransition 重設, 於落定與 dispose 清除。
 *
 * 待移動: 滾輪已到而 movestart 未至。靜止時, 或仍為 'moving' 而相機已停(等 idle 中)時到達之滾輪皆記為待移動;
 * 期間之 idle 事件與逾時後備到期不是本次移動之終點, 只記下而不落定(否則落定後數十毫秒又轉 'moving', 使用端在其間誤判為靜止):
 *   movestart 到來           → 解除, 清除已記下者, 照常重設計時
 *   投影遷移                 → 清除已記下者(其後圖磚重載, 先前之 idle 已不成立), 仍為待移動
 *   滾輪後 wheelWaitMs 內無 movestart(層級已達上下限等) → 解除; 已記下者隨即落定(地圖在移動中則續等), 未記下者照原本之等待繼續, 不縮短
 * 相機移動中(isMoving() 為 true)到達之滾輪不記為待移動: 多半續為同一次移動。
 *
 * @param {Object} map - MapLibre 地圖實例(須有 on/off/isMoving/getCanvasContainer)
 * @param {Function} onChange - 狀態改變時呼叫 (state, reason), reason 為 'movestart'|'wheel'|'projection' 進入原因, 或 'idle'(idle 事件當下)|'timeout'(計時到期, 含待移動解除時)落定原因
 * @param {Object} [opt] - { idleWaitMs, wheelWaitMs, setTimer, clearTimer }, 供測試注入; 預設 MOVE_IDLE_WAIT_MS、MOVE_WHEEL_WAIT_MS、setTimeout、clearTimeout
 * @returns {{ getState: Function, dispose: Function }}
 */
export function createMoveState(map, onChange, opt = {}) {
    let isPosNum = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0
    let idleWaitMs = isPosNum(opt.idleWaitMs) ? opt.idleWaitMs : MOVE_IDLE_WAIT_MS
    let wheelWaitMs = isPosNum(opt.wheelWaitMs) ? opt.wheelWaitMs : MOVE_WHEEL_WAIT_MS
    let setTimer = typeof opt.setTimer === 'function' ? opt.setTimer : (fn, ms) => setTimeout(fn, ms)
    let clearTimer = typeof opt.clearTimer === 'function' ? opt.clearTimer : (h) => clearTimeout(h)

    let state = MOVE_STATE_MOVING
    let timer = null //逾時後備之計時
    let wheelTimer = null //待移動之解除計時, 非 null 即待移動中
    let settleHeld = false //待移動中落定條件已成立(原已靜止、idle 事件已發、逾時後備已到期), 留待解除時處置
    let disposed = false

    let set = (s, reason) => {
        if (state === s) return
        state = s
        onChange(s, reason)
    }
    let disarm = () => {
        if (timer !== null) {
            clearTimer(timer); timer = null
        }
    }
    //逾時後備: 到時地圖仍在移動(長動畫、使用者持續手勢)則續等, 不在移動中才落定
    let arm = () => {
        disarm()
        timer = setTimer(() => {
            timer = null
            if (disposed) return
            if (map.isMoving()) {
                arm(); return
            }
            if (wheelTimer !== null) {
                settleHeld = true; return
            }
            set(MOVE_STATE_IDLE, 'timeout')
        }, idleWaitMs)
    }
    let disarmWheel = () => {
        if (wheelTimer !== null) {
            clearTimer(wheelTimer); wheelTimer = null
        }
    }
    //待移動, 或以最後一次滾輪重新起算(已記下之落定條件保留)
    let armWheel = () => {
        disarmWheel()
        wheelTimer = setTimer(() => {
            wheelTimer = null
            if (disposed || !settleHeld) return
            settleHeld = false
            if (map.isMoving()) {
                if (timer === null) arm()
                return
            }
            disarm()
            set(MOVE_STATE_IDLE, 'timeout')
        }, wheelWaitMs)
    }
    let toMoving = (reason) => {
        set(MOVE_STATE_MOVING, reason)
        arm()
    }

    let onLoad = () => {
        if (state === MOVE_STATE_MOVING) arm() //載入完成, 等首次 idle(繪製與圖磚載入完成)
    }
    let onMoveStart = () => {
        disarmWheel()
        settleHeld = false
        toMoving('movestart')
    }
    let onMoveEnd = () => {
        if (state === MOVE_STATE_MOVING) arm() //相機已停止, 等 idle
    }
    let onIdle = () => {
        if (wheelTimer !== null) {
            settleHeld = true; return
        }
        disarm()
        set(MOVE_STATE_IDLE, 'idle')
    }
    let onWheel = () => {
        if (state === MOVE_STATE_IDLE) settleHeld = true //原已靜止: 未引起移動則解除時即落定
        else if (map.isMoving()) return
        set(MOVE_STATE_MOVING, 'wheel')
        armWheel()
    }
    //maplibre 僅在投影真正遷移(migrateProjection)時發此事件, 同型別重設不發; 遷移後圖磚重載, idle 於重載完成後才發
    let onProjection = () => {
        settleHeld = false
        toMoving('projection')
    }

    let evs = { load: onLoad, movestart: onMoveStart, moveend: onMoveEnd, projectiontransition: onProjection, idle: onIdle }
    for (let k of Object.keys(evs)) map.on(k, evs[k])
    let elWheel = typeof map.getCanvasContainer === 'function' ? map.getCanvasContainer() : null
    if (elWheel) elWheel.addEventListener('wheel', onWheel, { passive: true })

    return {
        getState: () => state,
        dispose: () => {
            disposed = true
            disarm()
            disarmWheel()
            for (let k of Object.keys(evs)) map.off(k, evs[k])
            if (elWheel) elWheel.removeEventListener('wheel', onWheel)
        },
    }
}
