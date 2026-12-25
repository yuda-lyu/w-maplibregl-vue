// e2e 共用: 於首頁內另掛一個元件實例(父層持有響應式 opt, 同使用端用法), 及其底圖之操作與觀察
//
// 掛載於 #e2eHost(固定於頁面左上, 蓋住首頁內容); 頁內以 window.__d.parent.opt 變更設定, window.__d.vm 為元件實例
// 樣式檔於同一頁面內共用, 首頁範例所用之 OpenFreeMap(淺灰)已下載者, 本實例不再請求; 要由本實例請求者自給他處網址
import { gotoApp, waitUntilExist } from './e2e-setup.mjs'
import { waitBaseMapReady } from './e2eBaseMapLocal.mjs'

/**
 * 開首頁並掛載元件實例, 等底圖面板出現
 * @param {Object} page - Playwright Page
 * @param {Object} opt - 元件之 opt
 * @param {Object} [cfg={}] - width、height 為圖台尺寸; waitBaseMap 為 false 時不等底圖圖層(供底圖不出現之案), 只等地圖載入完成;
 *   pointPopup 為點之鍵路徑陣列(如 ['info', 'note']), 有給則以插槽 point-popup 顯示該值(元素 #e2ePointPopup)
 */
export async function mountHost(page, opt, { width = 900, height = 600, waitBaseMap = true, pointPopup = null } = {}) {
    await gotoApp(page)
    await waitUntilExist(page, 'map canvas', () => !!document.querySelector('.maplibregl-canvas'), { timeout: 60000 })
    await page.evaluate(({ opt: opt2, width: w, height: h2, pointPopup: ks }) => {
        let el = document.querySelector('.maplibregl-canvas')
        while (el && !(el.__vue__ && el.__vue__.getMapObject)) el = el.parentElement
        let Ctor = el.__vue__.constructor
        let Vue = Ctor.super
        let host = document.createElement('div')
        host.id = 'e2eHost'
        host.style.cssText = `position:fixed;left:0;top:0;width:${w}px;height:${h2}px;z-index:99999;background:#fff`
        document.body.appendChild(host)
        let holder = document.createElement('div')
        host.appendChild(holder)
        let parent = new Vue({
            data: { opt: opt2 },
            render(h) {
                let scopedSlots = ks ? { 'point-popup': ({ point }) => h('div', { attrs: { id: 'e2ePointPopup' } }, [String(ks.reduce((v, k) => (v || {})[k], point) || '')]) } : {}
                return h('div', [h(Ctor, { props: { opt: this.opt }, style: { width: `${w}px`, height: `${h2}px` }, scopedSlots, ref: 'wm' })])
            },
        }).$mount(holder)
        window.__d = { parent, vm: parent.$refs.wm }
    }, { opt, width, height, pointPopup })
    if (waitBaseMap) await waitBaseMapReady(page, { sel: '#e2eHost .maplibregl-canvas', timeout: 60000 })
    else await waitUntilExist(page, '地圖載入完成', () => window.__d.vm.mapLoaded, { timeout: 60000 })
    await waitUntilExist(page, '底圖面板', () => !!document.querySelector('#e2eHost .clsPanel'), { timeout: 30000 })
}

//以真實點擊選取底圖(radio)或切換疊加層(checkbox)
export function clickBaseMap(page, name) {
    return page.locator('#e2eHost label', { hasText: name }).locator('input').click()
}
