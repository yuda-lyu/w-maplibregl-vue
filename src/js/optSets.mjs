/**
 * optSets.mjs
 * 使用端六型圖徵清單(opt.xxxSets)之現況紀錄與比對(R28): 元件內部之各組與 opt 之各組以索引對應,
 * 而使用端更改清單後, 元件要到下一次處理(監看與防抖之後)才跟上; 其間之顯隱操作須先判斷清單是否已改, 並以物件本身(而非索引)找回所指之組
 */
import isestr from 'wsemi/src/isestr.mjs'
import { listOpt, readOptItem } from './copyOpt.mjs'
import { optReader } from './numOpts.mjs'


/** 六型圖徵清單之鍵, 依圖層面板之列序 */
export const SETS_KEYS = ['imageSets', 'pointSets', 'polylineSets', 'polygonSets', 'geojsonSets', 'contourSets']


//圖層面板之列與組之身分所依之欄位; 其餘(座標、樣式)與顯隱操作無關, 不比對, 故不因點數多寡而變慢
const FIELDS = ['title', 'msg', 'order', 'visible', 'key']


function readRow(owner) {
    let rd = optReader(owner)
    let row = { owner }
    FIELDS.forEach((k) => {
        row[k] = rd.read(k)
    })
    return row
}


/**
 * 記下清單之現況
 * @param {*} sets 使用端之清單(原參照)
 * @returns {Array} 各組一列: { owner: 使用端之該組物件, title, msg, order, visible, key }; 非陣列者為空陣列
 */
export function readSetRows(sets) {
    return (listOpt(sets) || []).map(readRow)
}


/**
 * 清單是否已與紀錄不同: 增、刪、換、調換順序, 或就地改了 FIELDS 所列之欄位
 * @param {*} sets 使用端之清單(原參照)
 * @param {Array} [rows=[]] 上次處理時之紀錄
 * @returns {Boolean}
 */
export function isSetRowsChanged(sets, rows = []) {
    let now = readSetRows(sets)
    return now.length !== rows.length || now.some((v, i) => v.owner !== rows[i].owner || FIELDS.some((k) => !Object.is(v[k], rows[i][k])))
}


/**
 * 找一組於使用端清單內之現行索引: 原索引仍為該組者即為原索引(同一物件於清單內可重複), 否則找該物件
 * @param {*} sets 使用端之清單(原參照)
 * @param {Number} k 原索引
 * @param {*} owner 使用端之該組物件
 * @returns {Number} 已不在清單者為 -1
 */
export function findOptSet(sets, k, owner) {
    return readOptItem(sets, k) === owner ? k : (listOpt(sets) || []).indexOf(owner)
}


/**
 * 同 findOptSet, 惟由紀錄內找
 * @param {Array} rows 清單之紀錄
 * @param {Number} k 原索引
 * @param {*} owner 使用端之該組物件
 * @returns {Number} 已不在清單者為 -1
 */
export function findSetRow(rows, k, owner) {
    return rows[k] && rows[k].owner === owner ? k : rows.findIndex((v) => v.owner === owner)
}


/**
 * 使用者於圖層面板所點者為更新前之清單, 找其於現行清單內之索引:
 * 該組仍在者即為該組; 不在而有給 key 者為同一 key 之組; 沒有 key 者, 其位置現為全新之組時視為該組換新(如以新物件重建整份清單)
 * @param {Array} olds 更新前之紀錄
 * @param {Array} rows 現行清單之紀錄
 * @param {Number} k 更新前之索引
 * @returns {Number} 已移除者為 -1
 */
export function findClickedRow(olds, rows, k) {
    let { owner, key } = olds[k]
    let n = findSetRow(rows, k, owner)
    if (n >= 0) return n
    if (isestr(key)) return rows.findIndex((v) => v.key === key)
    return rows[k] && !isestr(rows[k].key) && findSetRow(olds, k, rows[k].owner) < 0 ? k : -1
}
