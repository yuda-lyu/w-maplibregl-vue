import { readMeshs } from './readModel.mjs'
import { findSkins } from './findSkins.mjs'
import { simplifySkin } from './simplifySkin.mjs'


//背景執行緒之進入點, 產物為 modelWorkerInline.mjs(產製: node toolg/gDistRollupWorkerFuncs.mjs); 由 modelRunner.mjs 建立, 每個模型用一個執行緒。
//送出: ready(程式已載入) → full(全部之面, 其後沒有簡化者 isEnd 為 true) → lite(各面簡化後之索引); 資料有誤者為 error
let run = async(data) => {
    let { numLite } = data
    let { skins } = findSkins(readMeshs(data.meshs))
    data.meshs = null //其後不再使用, 使其可先釋放
    let num = skins.reduce((s, v) => s + v.index.length / 3, 0)
    let isEnd = num <= numLite
    self.postMessage({ type: 'full', skins, isEnd }, isEnd ? skins.flatMap((v) => [v.position.buffer, v.normal.buffer, v.index.buffer]) : [])
    if (isEnd) return
    let lites = []
    for (let v of skins) lites.push(await simplifySkin(v.position, v.index, Math.round(v.index.length / 3 / num * numLite)))
    self.postMessage({ type: 'lite', lites }, lites.filter((v) => v).map((v) => v.buffer))
}

self.onmessage = (e) => {
    run(e.data).catch((err) => self.postMessage({ type: 'error', msg: err.message }))
}
self.postMessage({ type: 'ready' })
