/**
 * baseMapStyles.mjs
 * type 為 'style' 之底圖之樣式檔(style JSON)下載: 首次要顯示時才下載, 失敗(含逾時與內容無法套用)後自動再試, 過期之結果不套用
 * 樣式檔與圖示載入之狀態只存於本檔; 各狀態對各事件之處置見 sgud/rule/rulebook_basemap_style.md R22〈樣式檔之下載與恢復〉
 */
import each from 'lodash-es/each.js'
import find from 'lodash-es/find.js'
import get from 'lodash-es/get.js'
import isEqual from 'lodash-es/isEqual.js'
import isarr from 'wsemi/src/isarr.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import isfun from 'wsemi/src/isfun.mjs'
import isobj from 'wsemi/src/isobj.mjs'
import { isBaseMapShown } from './numOpts.mjs'


//下載失敗後自動再試之間隔(毫秒), 各自上一次失敗起算; 次數即陣列長度
const RETRY_DELAYS = [3000, 10000, 30000]


//單次下載(含本體)之時限(毫秒), 滿即中止並視為失敗
const DOWNLOAD_TIMEOUT = 30000


//已成功下載之樣式檔: 網址 → style JSON 物件, 依最近使用之先後排列; 全頁共用, 同頁多個圖台與反覆切換皆不重複下載。
//逾 STYLES_MAX 筆者移除最久未使用者: 已在地圖上之底圖不受影響, 其後需要時再下載
let kpStyle = new Map()
const STYLES_MAX = 64


//曾失敗而其後未再下載成功之網址, 全頁共用, 逾 FAILED_URLS_MAX 筆者移除最早者; 其下載須越過瀏覽器快取: 失敗之內容亦可能被快取(例: 只帶 Last-Modified 之 200 HTML), 照預設再試只會讀到同一份
let failedUrls = new Set()
const FAILED_URLS_MAX = 256


//Map 或 Set 逾 n 筆者移除排列最前(最早放入)者
function dropOldest(store, n) {
    if (store.size > n) store.delete(store.keys().next().value)
}


//各地圖最近一次由本檔起始之圖示載入: 地圖 → { url: 圖示來源網址, ctrl: 該次之中止控制器, end: 是否已結束, halted: 是否已由 haltBaseMapSprite 中止而圖示未換上 }
let kpSprite = new WeakMap()


/**
 * 取得已下載之樣式檔, 並記為最近使用
 * @param {String} url - 樣式檔網址
 * @returns {Object|null} style JSON 物件, 尚未下載成功或已自快取移除者為 null
 */
export function getBaseMapStyle(url) {
    let style = kpStyle.get(url)
    if (!style) return null
    kpStyle.delete(url)
    kpStyle.set(url, style)
    return style
}


/**
 * 條目是否須有樣式檔方能顯示: 可見、type 為 'style' 且 url 有效
 * @param {Object} bm - 底圖條目
 * @returns {Boolean}
 */
export function needBaseMapStyle(bm) {
    return isobj(bm) && bm.type === 'style' && isBaseMapShown(bm) && isestr(bm.url)
}


//引擎現行之圖示載入之中止控制器(內部欄位, 依 maplibre-gl 6.23.1 之 src/style/style.ts _loadSprite); 沒有進行中者或讀不到為 null
function getSpriteCtrl(map) {
    try {
        return map.style._spriteRequest
    }
    catch (err) {
        return null
    }
}


/**
 * 中止本檔起始而未完成之圖示載入; 其後才完成者亦不再重設。元件銷毀前呼叫
 * 使用端自行以 addSprite 等起始者不碰
 * @param {Object} map - MapLibre 地圖實例
 */
export function stopBaseMapSprite(map) {
    let job = kpSprite.get(map)
    kpSprite.delete(map)
    try {
        job.ctrl.abort()
    }
    catch (err) {} //沒有進行中者, 或形狀不符
}


/**
 * 已無可見之 style 型底圖時呼叫: 中止本檔起始而未完成之圖示載入, 不為看不到之底圖續下載
 * 不能中止者照常載入完成; 使用端自行以 addSprite 等起始者不碰
 * @param {Object} map - MapLibre 地圖實例
 */
export function haltBaseMapSprite(map) {
    let job = kpSprite.get(map)
    if (!job || job.end) return
    try {
        job.ctrl.abort()
        job.halted = true
    }
    catch (err) {} //沒有控制器, 或形狀不符
}


/**
 * 該來源之圖示是否因 haltBaseMapSprite 中止而未換上: 引擎於設定當下即記下來源網址, 中止後仍回報為現行來源, 故再顯示時須以此判斷是否重新載入
 * @param {Object} map - MapLibre 地圖實例
 * @param {String} url - 圖示來源網址
 * @returns {Boolean}
 */
export function isBaseMapSpriteHalted(map, url) {
    let job = kpSprite.get(map)
    return !!job && job.halted && job.url === url
}


/**
 * 設定地圖之圖示(sprite)來源, 並先中止本檔前一次起始而未完成者
 * 引擎之各次載入各自獨立進行, 先設定者較晚完成時會覆蓋後設定者之圖示, 而引擎沒有公開之中止方法, 故於設定後取其內部欄位記下該次之控制器:
 * 引擎於每一次載入結束(含中止)時一律清空該欄位, 即使其時欄位已是後一份者, 於下次設定時才讀即中止不到; 欄位亦可能是使用端自行起始者, 不得中止。
 * 圖示檔已下載完而瀏覽器解碼中者中止不及, 仍會換上: 完成時已被取代而現行者已結束者, 以現行之來源重設(現行者未結束者, 其完成時自會蓋回)。
 * 只在現行者已結束時重設, 故重設不會使在途而被取代者增加, 不致接連重設。
 * 不重設者另有: 樣式已非設定當時者(繪圖內容遺失時引擎移除 map.style 而留快照, 此時重設會清掉快照, 恢復後全部圖層消失), 使用端已自行改設來源者, 現行者已由 haltBaseMapSprite 中止者(再顯示時才重新載入)。
 * 欄位或 map.style.setSprite 不存在、不能中止時照常設定; 引擎升版後是否仍可中止與通知完成由 test/e2e-fileprotocol.test.mjs E2E-F13 檢查
 * @param {Object} map - MapLibre 地圖實例
 * @param {String} url - 圖示來源網址
 */
export function setBaseMapSprite(map, url) {
    stopBaseMapSprite(map)
    let style = map.style
    let job = { url, ctrl: null, end: false, halted: false }
    kpSprite.set(map, job)

    //done, 完成時(同步或非同步)由引擎呼叫, 失敗與中止者給錯誤; 重繪由引擎於載入結束時自行觸發
    let done = (err) => {
        job.end = true
        if (!err) job.halted = false //中止不及而仍換上
        let now = kpSprite.get(map)
        if (err || !now || now === job || !now.end || now.halted) return
        if (map.style !== style || get(find(map.getSprite(), { id: 'default' }), 'url') !== now.url) return
        setBaseMapSprite(map, now.url)
    }

    if (isobj(map.style) && isfun(map.style.setSprite)) map.style.setSprite(url, {}, done)
    else map.setSprite(url)
    job.ctrl = getSpriteCtrl(map)
}


/**
 * 繪圖環境恢復後, 將引擎依樣式自行重新起始之圖示載入改由本檔起始(R29): 不接手者, 其後切換底圖時中止不到它, 較晚完成時會蓋掉後一份之圖示
 * 恢復前已由 haltBaseMapSprite 中止者維持中止。本檔未曾設定者, 使用端已改設來源或另加圖示者(引擎將全部來源合為一次載入, 重設會清掉使用端所加者)不動作
 * @param {Object} map - MapLibre 地圖實例
 */
export function resumeBaseMapSprite(map) {
    let job = kpSprite.get(map)
    let ctrl = getSpriteCtrl(map)
    if (!job || !ctrl || !isEqual(map.getSprite(), [{ id: 'default', url: job.url }])) return
    job.ctrl = ctrl
    if (job.halted) ctrl.abort()
    else setBaseMapSprite(map, job.url)
}


/**
 * 建立樣式檔下載器, 每個元件實例各一個
 * 只對目前可見而尚未取得者保有工作(jobs), 一個工作即一次顯示嘗試(首次下載與其後之自動再試); 切走、換清單、銷毀時丟棄工作並中止其請求與計時。
 * 每次下載各有一個中止控制器, 回應到達時已中止者(逾時、丟棄)視為過期而略過
 * @param {Function} apply - 將可見、已下載而未在地圖上者加入地圖之函數(無參數), 須回傳內容無法套用之網址陣列
 * @returns {{ sync: Function, dispose: Function }}
 */
export function createBaseMapStyleLoader(apply) {
    let jobs = new Map() //網址 → { loading: 是否下載中, nFail: 已失敗次數, ctrl: 該次下載之中止控制器, timer: 逾時或再試之計時器 }
    let needs = new Map() //目前可見者: 網址 → 底圖名稱(同網址有多個可見條目時取第一個)

    //開始一次顯示嘗試
    let start = (url) => {
        let job = { loading: false, nFail: 0, ctrl: new AbortController(), timer: null }
        jobs.set(url, job)
        return job
    }

    //中止工作之請求與計時
    let halt = (job) => {
        clearTimeout(job.timer)
        job.ctrl.abort()
        job.loading = false
    }

    //丟棄工作
    let drop = (url) => {
        let job = jobs.get(url)
        if (!job) return
        jobs.delete(url)
        halt(job)
    }

    //失敗一次(下載失敗、逾時或內容無法套用): 每次顯示嘗試只於首次失敗時警告; 排定再試, 用盡即停止
    let fail = (url, job) => {
        halt(job)
        failedUrls.add(url)
        dropOldest(failedUrls, FAILED_URLS_MAX)
        if (job.nFail === 0) {
            console.warn(`[baseMapStyles] 底圖「${needs.get(url)}」之樣式檔無法取得或無法套用, 該底圖暫不顯示; 資料圖層與面板照常可用`)
        }
        if (job.nFail < RETRY_DELAYS.length) {
            job.timer = setTimeout(() => {
                run(url, job)
            }, RETRY_DELAYS[job.nFail])
        }
        job.nFail++
    }

    //將已下載之可見者加入地圖; 內容無法套用者自已下載者移除, 視同該次顯示嘗試失敗一次
    let put = () => {
        each(apply(), (url) => {
            kpStyle.delete(url)
            fail(url, jobs.get(url) || start(url))
        })
    }

    //下載一次並加入地圖
    let run = async (url, job) => {
        if (!getBaseMapStyle(url)) { //等待再試期間可能已由同頁其他圖台取得
            let ctrl = new AbortController()
            job.loading = true
            job.ctrl = ctrl
            job.timer = setTimeout(() => {
                fail(url, job)
            }, DOWNLOAD_TIMEOUT)
            let style = null
            try {
                let r = await fetch(url, { signal: ctrl.signal, cache: failedUrls.has(url) ? 'reload' : 'default' })
                if (r.ok) style = await r.json()
            }
            catch (err) {} //連線中斷、內容不是 JSON: 與非 2xx 同以 style 無效處理
            if (ctrl.signal.aborted) return //過期: 已逾時、切走、換清單、重新嘗試或銷毀
            if (!getBaseMapStyle(url)) { //下載期間已由同頁其他圖台取得者沿用, 本次之回應不論成敗皆不採用(他圖台可能已顯示該份)
                if (!isobj(style) || !isarr(style.layers)) {
                    fail(url, job)
                    return
                }
                kpStyle.set(url, style)
                dropOldest(kpStyle, STYLES_MAX)
                failedUrls.delete(url)
            }
        }
        put()
        if (getBaseMapStyle(url)) drop(url) //已取得且可套用: 本次顯示嘗試結束
    }

    /**
     * 使工作與底圖清單一致: 不再需要者丟棄, 已下載者加入地圖, 需要而沒有工作者開始下載
     * @param {Array} baseMaps - 目前之底圖清單
     * @param {Boolean|String} [restart=false] - 須立即重新嘗試之先前失敗者(等待再試或已停止): true 為全部, 給網址則只該網址(使用者點選之底圖)
     */
    let sync = (baseMaps, restart = false) => {
        needs.clear()
        each(baseMaps, (bm) => {
            if (needBaseMapStyle(bm) && !needs.has(bm.url)) needs.set(bm.url, isestr(bm.name) ? bm.name : '')
        })
        each([...jobs], ([url, job]) => {
            let again = !job.loading && (restart === true || restart === url)
            if (!needs.has(url) || again) drop(url)
        })
        put()
        each([...needs.keys()], (url) => {
            if (getBaseMapStyle(url)) drop(url) //工作期間已由同頁其他圖台取得, 上一步已加入地圖
            else if (!jobs.has(url)) run(url, start(url))
        })
    }

    /** 元件銷毀: 丟棄全部工作 */
    let dispose = () => {
        each([...jobs.keys()], drop)
    }

    return { sync, dispose }
}
