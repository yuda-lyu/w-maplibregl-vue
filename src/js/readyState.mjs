/**
 * readyState.mjs
 * 圖台首次載入完成之判定(元件根節點 loading 屬性與 loading 事件之來源, 規則帳本 R16)。
 * 以 maplibre 之首次 idle 事件(圖磚載入與繪製完成)為主; 圖磚逾時未載完或持續移動時該事件久未觸發, 故另有上限, 使面板仍會出現。
 * 純邏輯模組(不依賴 Vue / DOM 全域), 計時器可注入, 供單元測試。
 */
import { MOVE_STATE_IDLE, MOVE_IDLE_WAIT_MS } from './moveState.mjs'


/**
 * 建立首次載入完成之判定, 自 start() 起下列任一先到即通知一次, 其後不再通知:
 *   1. map 的 idle 事件
 *   2. 移動狀態轉為 'idle'(由 changeState 轉告): 使用端見 state 為 'idle' 時 loading 必已結束
 *   3. 滿 MOVE_IDLE_WAIT_MS: 地圖仍在移動亦通知, 此時移動狀態仍為 'moving'
 * start() 之前移動狀態已為 'idle' 者不算, 其後仍等 1 或 3(或再次轉為 'idle')。
 *
 * @param {Object} map - MapLibre 地圖實例(須有 on/off)
 * @param {Function} onReady - 載入完成時呼叫, 無參數
 * @param {Object} [opt] - { setTimer, clearTimer }, 供測試注入; 預設 setTimeout、clearTimeout
 * @returns {{ start: Function, changeState: Function, dispose: Function }} start 於地圖 load 時呼叫; dispose 後不再通知
 */
export function createReadyState(map, onReady, opt = {}) {
    let setTimer = typeof opt.setTimer === 'function' ? opt.setTimer : (fn, ms) => setTimeout(fn, ms)
    let clearTimer = typeof opt.clearTimer === 'function' ? opt.clearTimer : (h) => clearTimeout(h)

    let started = false
    let ended = false //已通知或已銷毀
    let timer = null

    let end = () => {
        ended = true
        clearTimer(timer)
        map.off('idle', settle)
    }
    let settle = () => {
        if (ended) return //同一次 idle 事件: 移動狀態先轉為 'idle' 而通知後, 地圖仍會呼叫本次已排定之監聽
        end()
        onReady()
    }

    return {
        start: () => {
            started = true
            map.on('idle', settle)
            timer = setTimer(settle, MOVE_IDLE_WAIT_MS)
        },
        changeState: (state) => {
            if (started && state === MOVE_STATE_IDLE) settle()
        },
        dispose: end,
    }
}
