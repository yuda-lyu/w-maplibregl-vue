/**
 * attributionLayout.mjs
 * 底部資訊列(opt.panelAttribution.type 為 'bar')之版面計算(規則帳本 R24), 皆為純函式; 尺寸單位為 px, 座標以圖台左上角為原點
 */


export const PAD = 10 //資訊列左右內距, 亦為浮動框與圖台邊緣、資訊列、其他面板之間距
export const GAP = 12 //資訊列各項之間距
const SCALE_WIDTH = 132 //比例尺所占之最大寬(色條上限 80 + 間距 6 + 文字); 以上限計, 移動地圖而文字長短改變時, 來源文字才不會時有時無
const SEP_WIDTH = 1 //標誌前之分隔線寬
const BTN_WIDTH = 16 //圖資來源鈕寬
export const NOTE_ZONE = 80 //浮動文字所占之高度(約四行), 供判斷會碰到哪些面板
const FLOAT_WIDTH_MIN = 180 //浮動框避開全部面板後至少須有之寬; 不足者只避開縮放按鈕, 疊在其餘面板之上


/**
 * 計算資訊列內可放來源文字之寬: 圖台寬扣除左右內距、比例尺、標誌、圖資來源鈕與各項間距
 * @param {Number} rootWidth - 圖台寬
 * @param {Boolean} hasScale - 是否顯示比例尺
 * @param {Array} logoWidths - 各標誌之寬
 * @returns {Number} 放不下時可為負值
 */
export function calcTextRoom(rootWidth, hasScale, logoWidths) {
    let lefts = [...(hasScale ? [SCALE_WIDTH] : []), ...logoWidths]
    let left = lefts.reduce((s, w) => s + w, 0)
    if (lefts.length > 0) left += (lefts.length - 1) * (GAP * 2 + SEP_WIDTH) + GAP //各項之間為 間距+分隔線+間距, 最後一項與文字之間為一個間距
    return rootWidth - PAD * 2 - left - GAP - BTN_WIDTH
}


/**
 * 計算浮動框(放不下之來源文字、圖資來源面板)可用之左右範圍。先避開其高度範圍內之全部面板; 剩餘寬不足以閱讀者(窄圖台又有寬圖例)改為只避開縮放按鈕,
 * 疊在其餘面板之上: 否則會被擠成數十 px 寬而無法閱讀
 * @param {Object} root - 圖台尺寸 { width, height }
 * @param {Array} panels - 四角各面板 { left, right, top, bottom, side, zoom }, side 為所在之側 'left'、'right', zoom 為是否縮放按鈕
 * @param {Object} cfg - { barHeight, height, width }: 資訊列高、浮動框之高度(未給者以約四行文字計)、浮動框所需之寬
 * @returns {{ left: Number, right: Number, width: Number }} left、right 為距圖台左緣與右緣之距離
 */
export function calcFloatRange(root, panels, { barHeight, height = NOTE_ZONE, width }) {
    let bottom = root.height - barHeight - PAD
    let hits = panels.filter((v) => v.bottom > bottom - height && v.top < bottom)
    let calc = (vs) => {
        let left = Math.max(PAD, ...vs.filter((v) => v.side === 'left').map((v) => v.right + PAD))
        let right = Math.max(PAD, ...vs.filter((v) => v.side === 'right').map((v) => root.width - v.left + PAD))
        return { left, right, width: Math.max(root.width - left - right, 0) }
    }
    let r = calc(hits)
    return r.width >= Math.min(width, FLOAT_WIDTH_MIN) ? r : calc(hits.filter((v) => v.zoom))
}
