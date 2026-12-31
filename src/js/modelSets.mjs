/**
 * modelSets.mjs
 * opt.modelSets(三維模型)之正規化(規則帳本 R33)。模型資料只以函數 getModel 給入, 不放在 opt 內:
 * 監看 opt 時會走訪其全部內容, 而網格之型別陣列動輒數百萬個元素。只讀下列各鍵, 其餘(如自訂欄位)不讀不複製
 */
import isbol from 'wsemi/src/isbol.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import isfun from 'wsemi/src/isfun.mjs'
import isPlainObj from 'wsemi/src/isPlainObj.mjs'
import { listOpt } from './copyOpt.mjs'
import { optReader, readLatLng, readSetBase, SPEC_POSITIVE, SPEC_RATIO } from './numOpts.mjs'


//各部位之樣式: 部位之 key 對 { visible, opacity }。以 Map 存放, 使 key 為 constructor、__proto__ 等者不讀到原型成員
function readParts(parts) {
    let r = new Map()
    if (!isPlainObj(parts)) return r
    let rd = optReader(parts)
    Object.keys(parts).forEach((key) => {
        let rp = optReader(rd.read(key))
        r.set(key, {
            visible: rp('visible', true, isbol, 'a boolean'),
            opacity: rp.num('opacity', 1, SPEC_RATIO, 'a number from 0 to 1'),
        })
    })
    return r
}


/**
 * @param {Object} opt - 元件之 opt prop
 * @param {Function} [warn] - 說明略過之組與重複之 key, 引數為文字; 未給者以 console.warn 印出
 * @returns {Array} 各組 { k, key, id, title, msg, visible, order, origin, scaleZ, lift, parts, getModel }: k 為於 opt.modelSets 之索引, id 不重複, 缺原點或 getModel 者略過
 */
export function readModelSets(opt, warn = (msg) => console.warn(msg)) {
    let ids = new Set()
    let r = []
    let list = listOpt(optReader(opt).read('modelSets')) || []
    list.forEach((v, k) => {
        let rd = optReader(v)
        let origin = readLatLng(rd.read('origin'))
        let getModel = rd('getModel', null, isfun, 'a function')
        if (origin === null || getModel === null) {
            warn(`[modelSets] modelSets[${k}] 缺少有效之 ${origin === null ? 'origin' : 'getModel'}, 略過`)
            return
        }
        let key = rd('key', '', isestr, 'a non-empty string')
        let id = key === '' ? `modelSet-${k}` : `modelSet-k-${key}`
        if (ids.has(id)) {
            warn(`[modelSets] modelSets[${k}].key 與前面之集合重複, 改以索引識別`)
            id = `modelSet-${k}`
        }
        ids.add(id)
        r.push({
            k,
            key,
            id,
            ...readSetBase(v, true),
            order: rd.num('order', null, undefined, 'a finite number'), //只作用於圖層面板之列序
            origin,
            scaleZ: rd.num('scaleZ', 1, SPEC_POSITIVE, 'a number greater than 0'),
            lift: rd.num('lift', 0, undefined, 'a finite number'),
            parts: readParts(rd.read('parts')),
            getModel,
        })
    })
    return r
}
