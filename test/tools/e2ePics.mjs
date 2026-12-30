// e2e 標準圖: 截圖並與 test/pics/<flow>/<name>.png 比對(規則帳本〈e2e 映射〉標準圖列)
//
// 產圖: 給環境變數 E2E_BASELINE_OUT_DIR(資料夾)者, 把當次截圖寫到該夾而不比對; 圖經審後才放入 test/pics
// 尚未採用: 列於 PENDING 而 test/pics 沒有其圖者不比對, 只印一則提示; 採用後即比對, 並自 PENDING 移除該名(留著者, 圖被刪除時不會失敗)
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import assertBaselineMatch from 'w-package-tools-e2e/src/assertBaselineMatch.mjs'
import captureStable from 'w-package-tools-e2e/src/captureStable.mjs'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))

//已寫好案例而圖待審者
export const PENDING = []

/**
 * 截取頁面左上之圖台並與標準圖比對; 不一致者拋錯, 證據存於 testPending
 *
 * @param {Object} page Playwright Page
 * @param {String} flow 流程名(test/pics 下之資料夾)
 * @param {String} name 圖名, 不含副檔名
 * @param {Object} size { width, height } 圖台尺寸
 */
export async function assertPic(page, flow, name, { width, height }) {
    let buf = await captureStable(page, { initialWaitMs: 500, strict: true, shotOpts: { fullPage: false, clip: { x: 0, y: 0, width, height } } })
    let out = process.env.E2E_BASELINE_OUT_DIR
    if (out) {
        fs.mkdirSync(out, { recursive: true })
        fs.writeFileSync(path.join(out, `${name}.png`), buf)
        return
    }
    let file = path.join(ROOT, 'test', 'pics', flow, `${name}.png`)
    if (!fs.existsSync(file) && PENDING.includes(name)) {
        console.log(`      標準圖 ${flow}/${name}.png 尚未採用, 未比對`)
        return
    }
    assertBaselineMatch(buf, file, name, { pendingDir: path.join(ROOT, 'testPending') })
}
