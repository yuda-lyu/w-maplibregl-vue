/**
 * modelRunner.mjs
 * 以背景執行緒檢查模型資料並找出各面, 一次一個, 各用一個執行緒而於結束時終止。
 * 執行緒不能用者(建構時拋錯、載入失敗、內容安全政策不允許), 該項與其後者皆改於主執行緒計算並略過簡化, 只說明一次
 */
import { readMeshs } from './readModel.mjs'
import { findSkins } from './findSkins.mjs'


//執行緒之程式須於此時間(ms)內載入; 只計載入, 不計計算, 故與資料量無關
const MS_READY = 15000


/**
 * @param {Object} opt
 * @param {String} opt.source - 執行緒之原始碼(classic, 使 file:// 與不透明來源之頁面亦可載入)
 * @param {Number} opt.numLite - 簡化後之三角形數, 未逾此數者不簡化
 * @param {Function} opt.onDown - 執行緒不能用時呼叫一次, 引數為原因
 * @returns {{ run: Function, dispose: Function, isDown: Function }}
 */
export function createModelRunner({ source, numLite, onDown }) {
    let jobs = [] //等候中
    let now = null //進行中
    let down = false

    let finish = (job) => {
        if (now !== job) return
        now = null
        next()
    }

    //於主執行緒計算; 延到目前之程式結束後, 使 run 一律先返回
    let compute = (job) => {
        Promise.resolve().then(() => {
            if (now !== job) return //已取消
            let r = null
            try {
                r = { type: 'full', skins: findSkins(readMeshs(job.meshs)).skins }
            }
            catch (err) {
                r = { type: 'error', msg: err.message }
            }
            job.meshs = null
            job.fun(r)
            finish(job)
        })
    }

    let start = (job) => {
        let worker = null
        let url = ''
        let timer = null
        let isFull = false
        let revoke = () => {
            clearTimeout(timer)
            if (url !== '') URL.revokeObjectURL(url)
            url = ''
        }
        job.free = () => {
            revoke()
            if (worker) {
                worker.onmessage = null; worker.onerror = null; worker.onmessageerror = null
                worker.terminate()
            }
            worker = null
        }
        let fail = (reason) => {
            if (now !== job) return
            job.free()
            down = true
            onDown(reason)
            isFull ? finish(job) : compute(job) //已得完整之面者只缺簡化
        }
        try {
            url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))
            worker = new Worker(url)
            worker.onmessage = ({ data }) => {
                if (data.type === 'ready') return revoke()
                isFull = true
                job.meshs = null //不再使用, 使用端之陣列可由其自行釋放
                let isEnd = data.type !== 'full' || data.isEnd
                if (isEnd) job.free()
                job.fun(data)
                if (isEnd) finish(job)
            }
            worker.onerror = (e) => {
                e.preventDefault() //由此處說明並改以主執行緒計算, 不成為頁面之未處理錯誤
                fail(e.message || 'worker error')
            }
            worker.onmessageerror = () => fail('worker message error')
            timer = setTimeout(() => fail('worker timeout'), MS_READY)
            worker.postMessage({ meshs: job.meshs, numLite })
        }
        catch (err) {
            fail(err.message)
        }
    }

    let next = () => {
        if (now !== null || jobs.length === 0) return
        now = jobs.shift()
        down ? compute(now) : start(now)
    }

    /**
     * @param {Array} meshs - readModel 之 meshs, 其內容複製後才送出, 不取走使用端之緩衝
     * @param {Function} fun - 接收 { type: 'full', skins }、{ type: 'lite', lites } 或 { type: 'error', msg }
     * @returns {Function} 取消, 其後不再呼叫 fun
     */
    let run = (meshs, fun) => {
        let job = { meshs, fun, free: () => {} }
        jobs.push(job)
        next()
        return () => {
            jobs = jobs.filter((v) => v !== job)
            if (now !== job) return
            job.free()
            finish(job)
        }
    }

    let dispose = () => {
        jobs = []
        if (now) now.free()
        now = null
    }

    return { run, dispose, isDown: () => down }
}
