/**
 * iconImages.mjs
 * 點圖標之圖片: 載入並登錄到地圖、不再使用時移除。狀態存於地圖物件, 同頁多個圖台互不影響
 */
import isfun from 'wsemi/src/isfun.mjs'


const KEY_ICON_FP = '__wmlgvIconFp'
const KEY_ICON_PENDING = '__wmlgvIconPending'
const KEY_ICON_LATEST = '__wmlgvIconLatest'


/**
 * 將 base64/URL 圖片載入並以指定大小註冊到地圖 sprite atlas
 * @param {Object} map - MapLibre 地圖實例
 * @param {String} key - sprite key
 * @param {String} src - 圖片來源（URL 或 base64）
 * @param {Number} tw - 目標寬度
 * @param {Number} th - 目標高度
 * @returns {Promise}
 */
export function registerIconImage(map, key, src, tw, th) {
    if (!map) return Promise.resolve()
    let fps = map[KEY_ICON_FP]
    if (!fps) {
        fps = {}; map[KEY_ICON_FP] = fps
    }
    let pend = map[KEY_ICON_PENDING]
    if (!pend) {
        pend = {}; map[KEY_ICON_PENDING] = pend
    }
    let latest = map[KEY_ICON_LATEST]
    if (!latest) {
        latest = {}; map[KEY_ICON_LATEST] = latest
    }
    //內容 = 整個 src 字串 + 目標尺寸, 逐一以 === 比對(字串為參照, 不另占記憶體; 只取片段者會把等長而中段不同之圖當成同一份):
    //同 key 同內容直接沿用; 內容變更則載入後 removeImage 再 addImage 正確替換(免呼叫端先清光 icon 的 workaround)
    let want = { src, tw, th }
    let isWant = (v) => v !== undefined && v.src === src && v.tw === tw && v.th === th
    latest[key] = want //本次呼叫成為該 key 的最新內容意圖(載入完成時據此棄置較舊之並發載入)
    if (map.hasImage(key) && isWant(fps[key])) return Promise.resolve()
    //同 key 同內容「載入中」共用同一 Promise: 首次渲染多點同用一張圖(如預設 icon)時
    //免重複建立 Image/解碼/繪 canvas; 同 key 不同內容(更新場景)仍各自載入
    if (!pend[key]) pend[key] = []
    let hit = pend[key].find(isWant)
    if (hit) return hit.pm
    let pm = new Promise((resolve) => {
        let img = new Image()
        img.crossOrigin = 'anonymous' //跨域圖片須帶 CORS 載入, 否則 canvas 被污染後 getImageData 會 throw
        img.onload = () => {
            //已有更新的內容意圖, 或該 key 已不再使用: 棄置不得覆寫新圖或留在地圖上; 地圖已銷毀或繪圖環境遺失(引擎清空 style)者亦棄置, 恢復後重繪時重新載入(R29)
            if (!isWant(latest[key]) || !map.style) {
                resolve(); return
            }
            //所有 map 操作皆入 try: 元件卸載後 map.remove() 會清掉 style, 待載回呼再碰 map 必 throw,
            //不得成為未捕捉例外(且無論如何須 resolve, 使 pending 表可清)
            try {
                if (map.hasImage(key) && isWant(fps[key])) { //並發同內容載入: 先完成者已註冊
                    resolve(); return
                }
                let c = document.createElement('canvas'); c.width = tw; c.height = th
                let ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0, tw, th)
                let d = ctx.getImageData(0, 0, tw, th)
                if (map.hasImage(key)) map.removeImage(key) //同 key 內容變更: 移除舊圖再註冊
                map.addImage(key, { width: tw, height: th, data: new Uint8Array(d.data.buffer) })
                fps[key] = want
            }
            catch (e) {
                console.warn('[iconImages] registerIconImage error:', e) //單顆 icon 失敗不可卡住整組渲染
            }
            resolve()
        }
        img.onerror = () => resolve()
        img.src = src
    })
    let item = { ...want, pm }
    pend[key].push(item)
    pm.then(() => {
        pend[key] = pend[key].filter((v) => v !== item)
    })
    return pm
}


/**
 * 移除不再使用之圖片; 仍在載入者完成後不登錄。同 key 其後再登錄者重新載入
 * @param {Object} map - MapLibre 地圖實例
 * @param {String} key - sprite key
 */
export function dropIconImage(map, key) {
    if (map[KEY_ICON_LATEST]) delete map[KEY_ICON_LATEST][key]
    if (map[KEY_ICON_FP]) delete map[KEY_ICON_FP][key]
    if (!map.style || !isfun(map.hasImage)) return //地圖已銷毀(引擎移除時清空 style)
    if (map.hasImage(key)) map.removeImage(key)
}
