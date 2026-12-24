// e2e 用之本機 HTTP 伺服器(127.0.0.1, 埠由系統指派): 供應頁面與樣式檔, 使瀏覽器之 HTTP 快取照常作用(掛 Playwright 之 route 者停用快取)
import fs from 'fs'
import http from 'http'

/**
 * 啟動伺服器; 其他網址回 404
 * @param {Object} files - 網址路徑 → [檔案路徑, content-type]
 * @param {String} style - 樣式檔內容(JSON 字串), 供 /style.json 與 /probe.json
 * @returns {Promise<Object>} mode 為 style 之回應方式(可改): 'ok'、'html'(200 而內容為網頁)、'stall'(本體一直未傳完), 後兩者只帶 Last-Modified, 瀏覽器自行估計有效期(約為距今之一成)並快取;
 *   assets 為其他內容(可改): 網址路徑 → [回應標頭, 內容]; 列於 hold(Set, 可改)之網址路徑扣住不回應, 至 release() 才全部回應, 給網址路徑者只回應該路徑;
 *   hits 為 style 與 assets 各網址路徑收到之請求數(未收到者除前二者外無此鍵); cuts 為未回應完即斷線之網址路徑, 依先後; stop() 斷開全部連線並關閉
 */
export async function startStyleServer(files, style) {
    let held = []
    let r = { mode: 'ok', assets: {}, hold: new Set(), hits: { '/style.json': 0, '/probe.json': 0 }, cuts: [] }
    let server = http.createServer((req, res) => {
        if (files[req.url]) {
            let [fp, type] = files[req.url]
            return res.writeHead(200, { 'content-type': type }).end(fs.readFileSync(fp))
        }
        let asset = r.assets[req.url]
        if (!asset && !['/style.json', '/probe.json'].includes(req.url)) return res.writeHead(404).end()
        r.hits[req.url] = (r.hits[req.url] || 0) + 1
        res.on('close', () => {
            if (!res.writableFinished) r.cuts.push(req.url)
        })
        if (asset) {
            let reply = () => res.writeHead(200, asset[0]).end(asset[1])
            return r.hold.has(req.url) ? held.push([req.url, reply]) : reply()
        }
        if (r.mode === 'ok') return res.writeHead(200, { 'content-type': 'application/json' }).end(style)
        res.writeHead(200, { 'content-type': 'text/html', 'last-modified': new Date(Date.now() - 30 * 86400000).toUTCString() })
        if (r.mode === 'html') return res.end('<!DOCTYPE html><title>maintenance</title>')
        res.write(style.slice(0, 20))
    })
    await new Promise((resolve) => server.listen({ port: 0, host: '127.0.0.1' }, resolve))
    r.origin = `http://127.0.0.1:${server.address().port}`
    r.release = (url = null) => {
        let vs = held
        held = []
        for (let v of vs) {
            if (url === null || v[0] === url) v[1]()
            else held.push(v)
        }
    }
    r.stop = async () => {
        server.closeAllConnections()
        await new Promise((resolve) => server.close(resolve))
    }
    return r
}
