/**
 * mapError.mjs
 * 地圖建立失敗(如瀏覽器未提供 WebGL2)之處理(規則帳本 R33)
 */


/**
 * 取得失敗之原因, 並清除建到一半而留在容器內者(容器之類別、控制項與畫布)
 * @param {HTMLElement} container - 地圖容器 DOM 元素
 * @param {*} err - 建立地圖時所拋出者
 * @returns {{ message: String, reason: String }} message 為原錯誤內容, reason 為 'webgl2'(瀏覽器未提供 WebGL2) 或 'other'
 */
export function readMapError(container, err) {
    container.querySelectorAll('canvas').forEach((cv) => {
        let gl = cv.getContext('webgl2')
        let ext = gl ? gl.getExtension('WEBGL_lose_context') : null
        if (ext) ext.loseContext() //同時可用之繪圖環境有限, 不等瀏覽器自行回收
    })
    container.replaceChildren()
    container.removeAttribute('class')
    return {
        message: String((err && err.message) || err),
        reason: err && err.name === 'GPUInitializationError' ? 'webgl2' : 'other',
    }
}
