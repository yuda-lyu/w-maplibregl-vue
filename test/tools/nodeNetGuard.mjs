// 單元測試之連外守門: 測試行程自身(不經瀏覽器)對非本機位址之連線一律於送出前中斷並記下, 每案結束時應為 0。
// 只使該連線失敗不夠: 下載器會吞掉錯誤而測試照綠, 故另以 assertNone 使該案轉紅。瀏覽器端者見 e2eNetGuard.mjs。
//
// 用法: let g = guardNet(); afterEach(() => g.assertNone()); after(() => g.undo());
import assert from 'assert/strict'
import net from 'net'

const LOCALS = ['127.0.0.1', 'localhost', '::1']

/**
 * 開始攔截; 全域 fetch、http、https、tls 皆經 net.Socket 之 connect, 名稱解析亦在其後, 故皆不會送出
 * @returns {{ take: Function, assertNone: Function, undo: Function }} take 取出並清空已攔下者(各為 '主機:埠')
 */
export function guardNet() {
    let hits = []
    let connect0 = net.Socket.prototype.connect
    net.Socket.prototype.connect = function(...args) {
        let o = Array.isArray(args[0]) ? args[0][0] : args[0] //net.connect 內部以 [選項, 回呼] 傳入
        if (o === null || typeof o !== 'object') o = { port: args[0], host: typeof args[1] === 'string' ? args[1] : undefined }
        if (o.path || LOCALS.includes(o.host || 'localhost')) return connect0.apply(this, args) //具名管道、本機
        hits.push(`${o.host}:${o.port}`)
        process.nextTick(() => this.destroy(new Error(`blocked by nodeNetGuard: ${o.host}:${o.port}`)))
        return this
    }
    let take = () => hits.splice(0)
    return {
        take,
        assertNone: () => assert.deepEqual(take(), [], '不得連外'),
        undo: () => {
            net.Socket.prototype.connect = connect0
        },
    }
}
