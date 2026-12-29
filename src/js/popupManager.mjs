/**
 * popupManager.mjs
 * 方向性 Popup/Tooltip 建立、動態翻轉偵測; Icon 圖片註冊見 iconImages.mjs
 */
import get from 'lodash-es/get.js'
import some from 'lodash-es/some.js'
import * as maplibregl from 'maplibre-gl' //maplibre-gl 6.x 起為 ESM-only 且移除 default export, 須以 namespace 方式匯入
import { optReader, readAnchor, readPopupGap } from './numOpts.mjs'
import { registerIconImage } from './iconImages.mjs'


export { registerIconImage }


//方向 → maplibre Popup anchor/offset 對照(gap 為與錨點間距, [aoX,aoY] 為額外偏移, 正x=右移/正y=下移)。
//createDirectionalPopup 與 recheckSinglePopupDir 共用同一份規則, 避免翻轉邏輯雙份漂移
function buildPosMap(gap, [aoX, aoY]) {
    return {
        'top': { anchor: 'bottom', offset: [aoX, -gap + aoY] },
        'bottom': { anchor: 'top', offset: [aoX, gap + aoY] },
        'left': { anchor: 'right', offset: [-gap + aoX, aoY] },
        'right': { anchor: 'left', offset: [gap + aoX, aoY] },
    }
}
const flipMap = { 'top': 'bottom', 'bottom': 'top', 'left': 'right', 'right': 'left' }
//指定方向放置尺寸 elW×elH 的彈窗是否超出容器範圍。
//[aoX,aoY] 會實際位移彈窗(如 icon 點預設 popupAnchor 之 -iconHeight), 溢出判斷須一併計入,
//否則靠緣時判定未溢出不翻轉, 實際 DOM 已被位移出容器而遭裁切; 各方向公式與 buildPosMap 的實際擺放一致
function checkOverflow(dir, proj, cw, ch, elW, elH, gap, [aoX, aoY]) {
    if (dir === 'top') return proj.y - gap + aoY - elH < 0
    if (dir === 'bottom') return proj.y + gap + aoY + elH > ch
    if (dir === 'left') return proj.x - gap + aoX - elW < 0
    if (dir === 'right') return proj.x + gap + aoX + elW > cw
    return false
}


/**
 * 建立方向性彈窗（支援 top/bottom/left/right + 二階段自動翻轉）
 * @param {Object} map - MapLibre 地圖實例
 * @param {Array} lngLat - [lng, lat]
 * @param {HTMLElement} content - DOM 內容元素
 * @param {String} position - 'top'|'bottom'|'left'|'right'
 * @param {Number} gap - 與錨點的間距（px）
 * @param {Object} extraOpts - 其他 Popup 選項
 * @param {Array} [anchorOffset=[0,0]] - 額外偏移 [dx, dy]（正x=右移，正y=下移）, 只用前兩個元素, 任一非有效數字者為 [0,0]
 * @returns {maplibregl.Popup|null}
 */
export function createDirectionalPopup(map, lngLat, content, position, gap, extraOpts, anchorOffset) {
    if (!map) return null
    gap = readPopupGap(gap)
    anchorOffset = readAnchor(optReader({ anchorOffset }), 'anchorOffset') || [0, 0] //其後一律用轉換後之兩個數字
    let posMap = buildPosMap(gap, anchorOffset)

    // 第一階段：以預估尺寸決定初始方向
    let chosenPos = position
    try {
        let proj = map.project(lngLat)
        let ct = map.getContainer(); let cw = ct.clientWidth; let ch = ct.clientHeight
        let estW = 220; let estH = 160
        if (checkOverflow(position, proj, cw, ch, estW, estH, gap, anchorOffset)) {
            chosenPos = flipMap[position] || position
        }
    }
    catch (e) { /* 投影失敗時使用原始方向 */ }

    let pos = posMap[chosenPos] || posMap['top']
    let popup = new maplibregl.Popup({ ...extraOpts, anchor: pos.anchor, offset: pos.offset })
        .setLngLat(lngLat).setDOMContent(content).addTo(map)

    // 第二階段：渲染後以實際 DOM 尺寸做二次校正
    try {
        let popupEl = popup.getElement()
        if (popupEl) {
            let rect = popupEl.getBoundingClientRect()
            let realW = rect.width; let realH = rect.height
            let proj = map.project(lngLat)
            let ct = map.getContainer(); let cw = ct.clientWidth; let ch = ct.clientHeight
            if (checkOverflow(chosenPos, proj, cw, ch, realW, realH, gap, anchorOffset)) {
                let flipped = flipMap[chosenPos] || chosenPos
                if (!checkOverflow(flipped, proj, cw, ch, realW, realH, gap, anchorOffset)) {
                    chosenPos = flipped
                    let newPos = posMap[flipped]
                    popup.remove()
                    popup = new maplibregl.Popup({ ...extraOpts, anchor: newPos.anchor, offset: newPos.offset })
                        .setLngLat(lngLat).setDOMContent(content).addTo(map)
                }
            }
        }
    }
    catch (e) { /* 二次校正失敗時維持當前方向 */ }

    popup._dirMeta = {
        lngLat,
        position,
        chosenDir: chosenPos,
        gap,
        extraOpts,
        anchorOffset,
        contentEl: content, // 存「活的 DOM 元素參考」, 翻轉/recheck 時沿用同一元素(非靜態 innerHTML 複製)
    }
    return popup
}


/**
 * 彈窗之插槽是否有內容: 插槽外恆有一層可縮放外框(CmpPopupResizable), 故看外框之內;
 * 元素與非空白文字算, 外框之把手與 Vue 之佔位註解不算
 * @param {HTMLElement} el - 只含該外框之容器元素
 * @returns {Boolean}
 */
export function hasPopupSlot(el) {
    let nodes = get(el, 'firstElementChild.childNodes', [])
    return some(nodes, (node) => {
        if (node.nodeType === 1) return !node.classList.contains('rpf-handle')
        return node.nodeType === 3 && node.textContent.trim() !== ''
    })
}


/**
 * 偵測單一 popup/tooltip 的方向是否需要翻轉，若需要則重建
 * @param {Object} map - MapLibre 地圖實例
 * @param {maplibregl.Popup} popup - 目前的 popup 物件
 * @returns {maplibregl.Popup} - 原 popup 或翻轉後的新 popup
 */
export function recheckSinglePopupDir(map, popup) {
    if (!popup || !popup._dirMeta) return popup
    let meta = popup._dirMeta
    let { lngLat, position, chosenDir, gap, extraOpts, anchorOffset } = meta
    let posMap = buildPosMap(gap, anchorOffset)

    try {
        let popupEl = popup.getElement(); if (!popupEl) return popup
        let rect = popupEl.getBoundingClientRect()
        let elW = rect.width; let elH = rect.height
        let proj = map.project(lngLat)
        let ct = map.getContainer(); let cw = ct.clientWidth; let ch = ct.clientHeight
        let ovf = (dir) => checkOverflow(dir, proj, cw, ch, elW, elH, gap, anchorOffset)

        let overflow = ovf(chosenDir)
        let newDir = chosenDir
        if (overflow) {
            let flipped = flipMap[chosenDir]
            if (!ovf(flipped)) newDir = flipped
        }
        else if (chosenDir !== position) {
            if (!ovf(position)) newDir = position
        }

        if (newDir === chosenDir) return popup

        let newPos = posMap[newDir]
        let newContent = meta.contentEl // 沿用同一個活的 slot 元素, 不重建靜態複製(維持可互動)
        popup.remove()
        let newPopup = new maplibregl.Popup({ ...extraOpts, anchor: newPos.anchor, offset: newPos.offset })
            .setLngLat(lngLat).setDOMContent(newContent).addTo(map)
        newPopup._dirMeta = { ...meta, chosenDir: newDir }
        return newPopup
    }
    catch (e) {
        return popup
    }
}
