# 累積經驗

本檔為執行工作時特有之累積經驗,留給後續之嘗試、執行與判斷,由agent自行編列、擴充與維護.

> **2026-11-06 抽出舊經驗**:下列 4 節(2026-10-01~10-31)已抽出至 `sgud/exp/experience_20261106.md`,節號與標題不變,需要時再調閱:
> - maplibre-gl 6.x 之 worker(2026-10-01 升 5→6、2026-10-16 固定 6.14.0)
> - maplibre-gl 6.14.0 縮放範圍與相機事件語意(2026-10-16 issue #3 審計與實作)
> - 寫回迴圈之實作與測試經驗(2026-10-16 issue #3 實作)
> - 圖台移動狀態 `state` 屬性之實作與測試經驗(2026-10-31 map30,Gitea #30,規則帳本 R16)
>
> 本檔其餘各節(含〈測試與實測腳本〉內提及之〈圖台移動狀態〉等標題引用)請依標題至上列抽出檔查找;規則帳本同日已依類型拆檔,索引見 `sgud/rule/rulebook.md`(原引用之 R1 等節號照舊,依索引找分檔).

> **2026-11-07 抽出舊經驗**:下列 3 節(2026-11-02~11-04)已抽出至 `sgud/exp/experience_20261107.md`,節號與標題不變:
> - file:// 與不透明來源(sandbox iframe)之 worker(2026-11-02 mlfile)
> - 比例尺色條與文字之實作與測試經驗(2026-11-04 wm71)
> - 疊加層透明度預覽 `previewOverlayOpacity` 之實作與測試經驗(2026-11-04 wm76)

> **2026-11-19 抽出舊經驗**:下列 2 節(2026-11-06~11-07)已抽出至 `sgud/exp/experience_20261119.md`,節號與標題不變:
> - 差異路徑(僅 name、僅地形倍率)與 `opt` 位姿契約文件之實作與測試經驗(2026-11-06 ma327,規則帳本 R8、R12〈重評條件〉)
> - 高負載下只出現一次之 e2e 紅之查證經驗(2026-11-07 mv329,`e2e-movestate` E2E-M8,規則帳本 R16)

> **2026-11-25 抽出舊經驗**:下列 2 節(maplibre-gl 升版,2026-11-09~11-19)已抽出至 `sgud/exp/experience_20261125.md`,節號與標題不變(下次升 maplibre-gl 先讀此二節與本檔〈升 maplibre-gl 6.18.0 → 6.19.0 之經驗〉):
> - 升 maplibre-gl 6.14.0 → 6.16.0 之經驗(2026-11-09 ml01,規則帳本 R1、R17)
> - 升 maplibre-gl 6.16.0 → 6.18.0 之經驗(2026-11-19 wml550,規則帳本 R1、R17)

> **2026-11-27 抽出舊經驗**:下列 3 節(2026-11-19~11-25)已抽出至 `sgud/exp/experience_20261127.md`,節號與標題不變(2026-11-25 之抽出說明所稱「本檔〈升 maplibre-gl 6.18.0 → 6.19.0 之經驗〉」現亦在該檔):
> - e2e 進場載入條件改 domcontentloaded 之經驗(2026-11-19 wml550b,規則帳本 R5〈e2e 進場載入條件〉)
> - e2e 取得受管瀏覽器之經驗(2026-11-25 tml632,排程第 632 項,規則帳本 R20 要求 5、6)
> - 升 maplibre-gl 6.18.0 → 6.19.0 之經驗(2026-11-25 tml619,規則帳本 R1)

## 建置流程(script.txt)

- **`gDistApp.mjs` 會清空 `docs/examples/`**(`rollupVueToHtml` 所致),116 個 `ex-*.html` 須由其後之 `gExtractHtml.mjs` + `gDocExams.mjs` 重建.**驗證時不可只挑部分步驟跑**,否則 docs 被刪(2026-10-01 曾發生,補跑兩步後恢復).只需驗 dist 時只跑 `gDistRollupComps.mjs`(僅寫 dist).
- **`gDistApp.mjs` 之產物亦含內嵌 worker**:`App.vue` → 各範例組件 → `WMaplibreglVue.vue` → `mapCore.mjs` → `maplibreWorker.mjs` → `maplibreWorkerInline.mjs`(重產後 app.umd.js 增約 500KB 可證).
- **以副本並指定 cwd 驗 toolg 腳本(2026-11-02 mlw267;作法依 dspec〈自有套件之發布與建置腳本〉規則 4)**:toolg 腳本取 `./src`、`./dist`、`./package.json`、`./node_modules/<套件>/…` 等 cwd 相對路徑,故測試把所需檔複製到 `test/_tmp/<名>/`(保持相對位置)後 `spawn(process.execPath, ['toolg/xxx.mjs'], { cwd })`(輔助 `test/tools/toolgCopy.mjs`).副本夾**不需 `node_modules` 目錄連結**:腳本之裸 import(`w-package-tools`、`rollup`)與被建置之 `src` 內裸 import 皆由 node 與 rollup 往上層解析到套件根 `node_modules`(實測 `gDistRollupComps` 於副本成功建置);腳本若直接讀 `./node_modules/<套件>/…`(如 worker 產製腳本)則只複製其所需的幾個檔到副本同一相對位置.`rollupFile` 之 banner 以 `getPks('./package.json')` 讀 cwd 之 package.json(缺檔即拋錯),副本須含.不為測試改寫 toolg.
- **vue-cli `devServer` 設定會與預設做物件合併**:傳陣列(如 `static: [...]`)會被併成 `{0:..,1:..}` 而 schema 驗證失敗;且 `static` 預設承載 `public/`(內有 e2e 用之 `e2e-dem.png`、`e2e-icon-init.png`).需加中介層時用 `setupMiddlewares`(`@vue/cli-service/lib/commands/serve.js:252-253` 會呼叫專案者並採其回傳值).

## 測試與實測腳本

- **`spawn(..., {shell:true})` 之參數只拼接不跳脫**:`node -e "…(q,s)=>…"` 之括號被 cmd.exe 吃掉、`>` 變重導向,會在 cwd 建出 `s.end('x')).listen(…)` 之類空檔,且 server 根本沒起來(實測假陽性之成因).實測用之 server 一律寫成獨立 .mjs.
- **實測「殺不殺得掉」必附對照組**:另跑一組「完全不殺」並先自我驗證 server 確已 listen,否則分不出「被殺掉」與「從未起來」.
- **`process.on('exit')` 與 SIGINT handler 內之非同步 `spawn('taskkill')` 無效**(2026-09-12 實測 5 組):`process.exit()` 會放棄 event loop 內工作;同樣的非同步 spawn 於「自然退出」(mocha root after hook)路徑則有效.`test/tools/e2e-setup.mjs` 之 exit/SIGINT/SIGTERM 備援因此實際無效,改 `execSync` 即可修(未改,待使用者裁示).
- **e2e 埠:導入自動換埠後,「沿用本機常駐 dev server」須明設 `E2E_PORT_OFFSET=0`**(2026-11-05 wm309,規則帳本 R19):原 `e2e-setup` 以 HTTP 探測「埠通即沿用,不問身分」(上文變異檢驗所依之快速迴圈),被別的套件占用 8123 時會把 e2e 打到別人的服務——修前實測 `e2e-displayorder` 0 passing／2 failing,占用者被打到 3 次.現行:未設位移時基準埠被占用即整組位移(8223…)並自起 dev server,不沿用任何占用者;設 `E2E_PORT_OFFSET=0` 才可沿用常駐者,且須監聽者命令列同時含本專案根絕對路徑與 `vue-cli-service`(否則拒絕).**全綠不能證明沒打到別人**:驗收看占用者 PID 存活、仍回應、被測碼打到 0 次(`tmp/wm309/scenario.mjs` 樣式:自建真實 http 占用者,請求計數,探測帶標頭區分).
- **身分確認的探測不得送 HTTP**:埠上是否有人用 TCP 連線檢查(`net.connect` 連上即斷),不送請求,否則對他人之服務留下請求(占用者計數會非 0);命令列取自 PowerShell `Get-CimInstance Win32_Process`(`-EncodedCommand`、`[Console]::OutputEncoding=UTF8`、node 端比對,路徑含非 ASCII「開源」)。
- **`listenerPids`／PowerShell 在機器負載高時偶逾時回 `null`**(2026-11-05 實測 CPU 緊時單次 3～7 秒,連續 20 次約 15% 為 `null`):`null`＝查詢失敗,不得當成無人或當成自己人;`describeListeners` 重試 3 次、逾時放寬為 15 秒,仍失敗則預設拒絕.單元測試因此不得以固定短時限等身分確認(spawn 後確認之等待上限預設 90 秒,否定案例才縮短).
- **單元測試不得為取用基準埠常數而 `import` 有保留副作用之模組**:`import e2ePorts.mjs`／`e2e-setup.mjs` 會在 mocha 行程內實際呼叫 `reserveE2ePorts`(保留埠、改 `process.env.E2E_PORT_OFFSET`),使靜態盤點依賴環境.身分確認抽成無副作用之 `test/tools/devServerIdentity.mjs`,基準埠與 `OTHER_TEST_PORTS` 自 `e2ePorts.mjs` 原始碼文字取得(範本 w-web-perm 獨立審查指出之同類缺陷).
- **導入自動換埠後,殘留的 dev server 不再被重用,必須讓它不殘留**(2026-11-05 wm309):`process.exit`／SIGINT 路徑下非同步 `spawn('taskkill')` 實測無效(`tmp/wm309/exitpath.mjs` 以真實 `npx vue-cli-service` 重現:兩種路徑結束後 20 秒埠上仍有監聽者);原寫法下一輪「埠通即沿用」會把殘留者當常駐 dev server 重用而掩蓋此洩漏,改後每次殘留多占一組埠(位移上限 20 組,`E2E_PORT_EXHAUSTED`).改為同步 `spawnSync('taskkill …')`;單元測試用經 shell 啟動之替身(行程鏈 cmd.exe → node)重現,直接啟動之替身(無 shell 鏈)在非同步路徑下反而會被殺掉,不具鑑別力.**測試造的替身行程若紅燈時殘留,須自己收掉**(此次紅燈後以 `describeListeners` 確認命令列屬本輪替身再 `taskkill`).
- **A/B 對照組用 HEAD 版 `test/`(`git archive HEAD test | tar -x -C tmp/…/old`)時,HEAD 版 `e2e-setup` 之 120 秒計時器未清除,每次 mocha 要多等約 107 秒才退出**(單跑 E2E-M6 一次 120 秒 vs 新版 13 秒);對照組可加 mocha `--exit`,但 HEAD 版備援為非同步 taskkill,`--exit` 路徑會殘留 dev server(須事後收掉自己造成者).E2E-M6 失敗率(同一台負載高之機器、單跑):HEAD 版 0/8 與 1/14,新版 3/14,新版移除 `noteOwn` 1/10——差異在雜訊內,未證實與本輪改動有關,當時仍屬已知偶發(2026-11-05 wm313 已查出根因為元件之重複 `map.resize()` 來源並修正,見規則帳本 R16-6 與本檔〈圖台移動狀態〉).
- **`startServer` 內 120 秒逾時計時器要在就緒或失敗後清除**:原寫法不清除,使 spawn 過 dev server 之行程在就緒後仍要等計時器到期才能自然結束(單元測試之子行程因此久久不退,逾時假紅);改為 `clearTimeout`.
- **子行程印完即結束時,父行程寫其 stdin 會 EPIPE(競態)**:測試 harness 的 `child.stdin` 須掛 `error` 空處理.
- **以真元件探測「改版前後」而不動受追蹤檔**(2026-10-16 審計 maxzoom 時實作):`vue-cli-service serve tmp/probe/main.js --port 9082`(serve 可帶 entry)+ 環境變數 `VUE_CLI_SERVICE_CONFIG_PATH=<abs>/tmp/probe/vue.config.probe.js`(另一份 vue 設定,不碰 `vue.config.js`),其內 `new webpack.NormalModuleReplacementPlugin(/^\.\.\/js\/basemapManager\.mjs$/, '<abs>/tmp/probe/bmSwitch.mjs')` 只換元件內那一個 import;bmSwitch 依 `window.__PROBE_VARIANT` 轉呼叫 src 現行版或 tmp 內之 patch 副本(regex 綁 request 字串,bmSwitch 自身以 `../../src/js/...` 匯入現行版不會被換掉).一次編譯即可在同一頁比 head/A/B 三版.
- **元件根為 `display:inline-block`**(`WMaplibreglVue.vue:3`):掛元件須明給 width 與 height(範例頁皆 `style="width:800px; height:500px;"`),只給 height 則畫布寬 0,截圖整片白但面板照常顯示,極易誤判為「圖層沒畫」.
- **maplibre raster(tileSize 256)請求層級＝round(zoom+1)**(`covering_tiles.ts:172-178`,raster `roundZoom:true`):服務只到 N 級時,地圖 zoom ≥ N−0.5 即請求 N+1 級.圖磚失敗後 maplibre 要等**下一次 tile 更新(任何地圖移動)**才改請求父圖磚(`tile_manager.ts:699-719`),故症狀是「初載與平移進新區域時空白,再動一下才補上」;自低層級放大時已載父圖磚會暫留,看起來正常但錯誤照報.
- **`map.addSource` 驗證失敗不丟例外**(`style.ts` `shouldValidate && this._validate(...)) return`):只發 error 事件、source 不加,其後 addLayer 報 `source ... not found` 亦不丟例外 → 該底圖整個不存在而面板仍列項目.數字欄位一律先正規化成有限數字再交 maplibre(數字字串、NaN 都會被拒).
- **`parseInt` 與 `cdbl` 之數字陷阱**:`parseInt(Infinity)` 為 NaN、`parseInt('1e1')` 為 1;wsemi `cdbl` 經 lodash `toFinite`,`cdbl(Infinity)` 為 `Number.MAX_VALUE`(有限).要排除非有限數須先 `Number.isFinite(Number(v))` 再 cdbl.
- **審計中途 repo 可能被改動**:2026-10-16 審計期間(12:06–12:11)使用者本人把 maplibre-gl 鎖定 6.14.0 並重產 worker/dist、改寫本檔與 rulebook(主控事後告知).長任務中途以 `git status --short` 與檔案時間戳複查,實測與基準須註明各自所用之版本;非自己所改者先問主控歸屬,不還原.
- **e2e 執行中不可改 src**:e2e 經 vue-cli dev server(8123)即時編譯 src,跑測試期間改 `src/` 任一被匯入之檔(含 `App.vue`)會觸發重新編譯,進行中之案例可能失敗(2026-10-16 基準 2 之 E2E-010「point popup 開啟」逾時即與改 `App.vue` 同時,單跑與全量重跑皆過).改 src 前先等測試結束;只改 gitignore 之 md、`./tmp/` 不受影響.
- **e2e 之離線圖磚以頁內 `maplibregl.addProtocol` 供應**(`src/AppPBMMaxzoom.vue`):範例頁 `created` 註冊(早於子元件建圖)、`beforeDestroy` 移除;loadFn 回 `{ data: ArrayBuffer }`,拋錯即圖磚失敗(maplibre 照常報錯);可在頁上顯示請求計數供 e2e 以 DOM 觀察.比 `page.route` 好處是範例頁本身(含 docs)亦可離線運作.
- **「執行期補上 maxzoom 後顯示」之畫面不具鑑別力**:現行碼結構性重建後,maplibre 之父圖磚退回亦可能把畫面補上(E2E-B 於修前即轉藍);具鑑別力的是「之後不再請求不存在之層級」之計數.設計 e2e 時先以修前碼跑,確認每條斷言至少一條會紅.
- **以視窗座標硬算目標之 e2e:範例頁選單多換一行即可使目標出界**(2026-10-31 map30c,根因查證見 map30b):`e2e-hover` 以固定 1000×760 視窗,下排目標(緯度 23.92)視窗 y = canvas 頂 + 377,HEAD 時 canvas 頂 366 → y 743,僅距視窗底 17px;map30 於 `App.vue` 之 `basic` 子選單加 `'moveState'`,1000px 寬下第 9 項換到第二行,canvas 下移 33px → y 776 出界,滑鼠落在視窗外、地圖收不到 mousemove,症狀為 cursor 不變 pointer、tooltip 不出現、截圖 clip 越界(`Clipped area is either empty or outside the resulting image`)共 8 案紅.修法:視窗高改 1100(與 `e2e-zoomrange`、`e2e-movestate` 一致)+ `gotoExample` 前置斷言(目標出界即以明確訊息失敗).**症狀是三種不同的逾時/截圖錯誤,根因是同一個幾何越界**——遇「滑鼠互動全無反應」類紅燈先量目標之視窗座標是否在視窗內(`boundingBox` + 換算),再查依賴與圖磚.
- **對照組須連同範例頁與測試輔助一併換回**(2026-10-31 map30c;map30 誤判之成因):判斷既有 e2e 之紅燈是否由本輪改動造成,對照組要把整個 `src/`(範例頁、元件、輔助)與 `test/` 換回 HEAD(`git archive HEAD` 解到 `./tmp/` 另裝依賴),只換元件 `.vue` 時範例頁之改動(此例為選單多一項)仍留在對照組內,測不出真正的變因.map30 因此誤記「HEAD 元件同樣紅、與本輪無關」與「根因未診斷、疑環境或圖磚」,實際是本輪之 `App.vue` 間接造成.查證時用因子化對照(依賴 × 源碼 × 單一檔單一字串),找出「必要且充分」之最小變因,不以「換回一部分仍紅」推論無關.
- **Playwright 版本與瀏覽器 revision 不符**:如 playwright 1.61.1 需 chromium 1228 而本機僅有新版 revision,三檔全數於 `chromium.launch` 失敗.以 `node node_modules/playwright/cli.js install chromium` 補裝(不用 cd、確保用專案內版本).〔2026-11-13 起 e2e 經 w-playwright 啟動;2026-11-25 起(排程第 632 項)受管瀏覽器由各檔第一個 `before` 之 `ensureE2eBrowser()` 集中取得(`wpw.ensureChromium({ timeout })`,缺檔時下載安裝),`launchE2eBrowser` 為 `autoInstall: false`;要預先取得用 `wpw.ensureChromium()`,不用 `npx playwright install` 或上列 `cli.js`,見 R20 要求 5.〕

## e2e 埠單元測試之 `noteOwn` 完成同步(2026-11-27 m674、m674b,排程第 674 項,規則帳本 R19 要求 8)

- **經過**:m674 時 `w-package-tools-e2e` 1.0.59 之 `reservation.noteOwn` 回傳 `undefined`、無完成通知(派工所稱「實作在本庫」不成立,本庫只在 `e2e-setup.mjs:56` 呼叫;動工前先 `Grep` 函數所在套件),本庫借該套件未文件化之 `opt.tableAsync` 並在 `e2ePorts.mjs` 開測試專用注入點(`globalThis.__e2ePortsTableAsync`)取得事件;主控據此請套件補觀察點,m674b 起套件 1.0.60 之 `noteOwn` 回傳永不 reject 之 `Promise<{ ok, attempts, reason }>`、`opt.tableAsync` 為正式注入點、取樣失敗有界重試,本庫改用正式觀察點並**移除注入點、移除子行程自己之取樣與重試**.
- **以正式選項注入、不改 e2ePorts.mjs**:同一行程內第二次呼叫 `reserveE2ePorts`(基準埠相同、無新增埠)沿用第一次之保留(`extendActive` 回同一 handle),故測試子行程於匯入 `e2ePorts.mjs` **之前**先以 `{ avoid, tableAsync, noteTries… }` 呼叫一次,其後 `e2ePorts.mjs` 之呼叫即取得帶該選項之保留;`reservation.noteOwn` 以子行程內外包一層(只印 `NOTE-CALLED`／`NOTED`,不改行為)取得 `await` 之結果.
- **替身代替加壓**:以 `WM674_GATE`(標記檔閘門)＋正式選項 `opt.tableAsync` 之合成行程表(`WM674_TABLE=gated`)使 `noteOwn`「延遲完成」,同一替身、同一延遲(125 秒;須另設 `noteTimeoutMs` 大於延遲,否則單次取樣於 60 秒被套件判逾時而重試)只換等待寫法,修前寫法(輪詢＋120 秒時限)逾時、事件寫法綠,不需 CPU 壓力;重現訊息與 11-27 之滿載重現逐字相同.
- **延遲須落在被驗之等待期間**:初版 PR-012d 先 `sleep` 再放行閘門再等待,「等待改回 1000 ms 輪詢」變異存活;改為放行計時器與等待並行、放行當下記否定斷言證據後才被殺.變異存活先查「延遲有沒有落在等待期間」,不是補斷言.
- **「等事件」測試須另證防懸置上限有效**:閘門永不放行且把上限縮為 4000 ms,訊息須可辨為懸置(`逾 4000 ms 仍未見(懸置)`);上限 `NOTE_HANG_MS`＝182000＋120000 ms:套件預設最壞等待 `noteTries×noteTimeoutMs＋(noteTries-1)×noteRetryMs`＝3×60000＋2×1000,餘裕取 11-27 重現紀錄之逾時值 120000.m674 之 600000 ms 為無套件最壞值可依時之估計,已由此取代.
- **成因仍未證實,但已可辨**:滿載時 120 秒仍未見記錄,可能是取樣慢,也可能是取樣失敗(1.0.59 於行程表 `null` 時不寫不重試);同一輪 PR-007、PR-012a、PR-012c 等同樣依賴 PowerShell 查詢之案各約 7~15 秒完成,略偏向失敗,但無法在不自起加壓下證實.現由套件有界重試(3 次、間隔 1 秒、單次 60 秒),測試端不再重試;PR-012b 之判定輔助 `assertNoted` 於 `ok:false` 時訊息帶 `reason`(`table-failed`／`table-timeout`＝系統忙碌,其餘為邏輯錯誤),日後再紅即可分辨.
- **「`ok` 不檢」之變異須有只有它抓得到之案**:PR-012b／d 之 `ok` 斷言與「預約檔記有服務行程」斷言互為備援(`ok:true` 當且僅當已記入),拿掉 `ok` 斷言變異仍綠;須另設 PR-012e(`tableAsync` 立即 `cb(null)`＋`noteTries:1` 之確定性失敗:`ok:false`、`reason:'table-failed'`、`startServer` 不失敗、預約檔不記入,且 `A.throws(() => assertNoted(...))` 驗輔助對 `ok:false` 拋錯並帶 `reason`)才殺得掉.
- **`npm i <套件>@<版> -D` 之副作用**:會把 `package.json` 補上檔尾換行(原檔無)、並把 `package-lock.json` 頂層 `version` 與 `package.json` 同步;前者可事後以 Write 還原為無換行,後者為 npm 自動行為(不改)。
- 子行程碼以 template literal 內嵌於測試檔(`CHILD_CODE`):內不可有反引號與 `${`(除刻意內插之常數),行尾註解以 `//` 起而不併成同一行,Edit 後以 `node --check` 與跑單元測試驗(語法錯在子行程才現形,父行程等不到 `RESULT`).
- Git Bash 呼叫主控工具時,Windows 路徑參數一律正斜線(反斜線被殼層吃掉,`decision-log.mjs` 報任務資料夾不存在).

## 升 maplibre-gl 6.19.0 → 6.20.0 之經驗(2026-12-05 mg913;影響清單見 `rulebook_upgrade.md`)

- **舊 dist 對新 dist 之並排渲染是本套件「無跨次標準圖」下的渲染回歸法**:升版前先把入版控之 `dist/`(前次發布,內嵌舊 maplibre)與 `node_modules/maplibre-gl` 備份到 `./tmp/`,重建後以同一頁面、同一 opt、`context.route` 虛擬來源供應本地圖磚/DEM/style/TileJSON/MVT(對外請求一律中止並計數),各版各拍 2 次量版內雜訊(本輪 0)再比;比對器先以改一個像素驗其鑑別力.歸因另加變體場景(逐一拿掉某個屬性),才能把差異指到上游某一項.
- **探測頁等就緒**:`map.once('load', …)` 在地圖已發過 `load` 時永不回呼而吃滿 40 秒後援;改 `map.once('idle', …)` 後接 `map.triggerRepaint()`(已閒置者也會再發一次).
- **globe 投影下 `queryRenderedFeatures()` 不帶幾何引數在低層級可能只回部分圖層**(兩版同),不可拿它判定有無繪出,以畫面像素為準.
- **`GeolocateControl` 要安全來源**:`http://` 虛擬來源會得到權限錯誤;`context.route` 可直接以 `https://` 虛擬來源供應,免憑證.
- **套件內沒有上游 CHANGELOG** 時以兩版 `src/` 差異推得;打包相依(geojson-vt、style-spec、pbf)另以 `npm --prefix ./tmp/... i <名>@<舊版>` 取舊版比對;geojson-vt 跨主版(6 → 7)時以真叢集資料(含跨 ±180)並排,不能只看台灣範圍(完全相同).

## 升 maplibre-gl 6.20.0 → 6.21.0 之經驗(2026-12-12 mg1104;影響清單見 `rulebook_upgrade.md`)

- **並排比對之判準要用同量之配對**:地形＋天空於 pitch ≥ 60(及旋轉)時兩版版內重拍皆有細微差(單通道 ≤ 3/255、pixelmatch 0).「跨版最大差 ≤ 版內最大差」在配對數不同時偏嚴(4 次拍攝:版內 2×C(4,2)=12 對、跨版 4×4=16 對,取最大值天然偏高),2 次拍攝時更易誤判;作法:每版 ≥ 4 次(疑點加到 6 次),另分列舊舊、新新、舊新三組之逐對值(最大、平均、相異影像數),再以歸因變體(拿掉天空、拿掉山影、地形不誇張)確認差異不在特定屬性.
- **像素 0 差不等於行為相同**:圖磚 404 之視圖兩版像素逐點相同,但 6.20.0 於 `jumpTo` 後不發 `idle`、6.21.0 約 450 ms 即發(元件靠 R16 之 3000 ms 備援才轉 `idle`);另 `data` 事件 55 → 101.並排探測除像素外,須記事件序列、事件計數與 `idle` 可達時間(`jumpTo` 後於 0.5/1.5/3.5/6/10/20 s 取 `state`、`isMoving()`、`loaded()`).
- **Vue 2 探測頁改 `opt` 之新鍵無效**:`opt.projection` 這類尚未宣告之鍵,賦值不響應,「投影切換」場景因此整組無作用而假同;鍵須在 `opt` 初始物件預先宣告(空字串即可),並以位姿探針核對切換確有發生.
- **驗證「只搬移」時行尾要先正規化**:`git show HEAD:<檔>` 取出為 LF(工作樹為 CRLF),直接以 `\r\n` 切行只得 1~2 行而得出假結果;兩邊先以 `/\r?\n/` 切行,另單獨驗現行檔無裸 LF.
- **`GeolocateControl` 之純 maplibre 探測**:拒絕定位時按鈕停用,點擊會逾時,改以 `trigger()`;事件資料以 `https://` 虛擬來源＋假 `navigator.geolocation` 驗.
- **`quiet-run --lock` 之背景探測輸出到結束才一次吐出**:要判斷進度,看探測腳本之輸出夾(`png/` 張數、`summary.json` 之 `finishedAt`);`cpu-top` 須獨立執行、不接管線.
- **探測頁等就緒**:沿用上輪(`idle` 後接 `triggerRepaint()` 與兩個 `requestAnimationFrame`),上限 15 s;含 404 圖磚之舊版 `idle` 永不發,須以上限逾時後再取圖,並記 `idleTimeout`.

## 升 maplibre-gl 6.21.0 → 6.22.0 之經驗(2026-12-18 ml1337;影響清單見 `rulebook_upgrade.md`)

- **worker 相關改動要另查使用端之 CSP,不能只看「地圖有沒有出來」**:6.22.0 改 `isCrossOrigin`,file:// 下原供之 data: URL 照樣能載入(e2e F1–F4 全綠),但使用端所需 CSP 指令由 `worker-src blob:` 翻成 `worker-src data:`;改供 classic Blob URL 加 `#.cjs`(maplibre 認整串結尾)後只需 `worker-src blob:`.探測方式:file:// 與 sandbox 頁面各加 `<meta>` CSP,舊建置與新建置並排跑.
- **驗 CSP 測試要先證明 CSP 真的在擋**:測試先以被禁止之資源(`new Worker('data:…')`)觸發 `securitypolicyviolation`,否則 meta 沒生效時斷言仍綠.
- **預設值組合要納入並排探測**:本輪唯一看得出的相機行為改變在「globe＋地形」(本套件預設投影自動＋預設遠端 DEM),只測墨卡托或無地形看不出來;DEM 以 `context.route` 供全圖等高之 terrarium PNG 可讓偏移量固定可斷言.

## 數值設定判定之經驗(2026-12-22 ml1071;規則帳本 R21)

- **`k in def` 走原型鏈**:`mergePanel` 以 `in` 判「def 是否有此鍵」時,`Object.prototype` 被污染即把污染值當預設併入面板設定;該判斷本身多餘(結果物件已由 `def` 展開,無效值只要不覆蓋即可),改為不判斷.
- **機械變異找出的缺口多在「同一行上之其他欄位」與「警告訊息之描述」**:正規化函數整行改寫後,該行之 `visible`、`id`、顏色沿用也算改動行;讀取器之 `desc` 引數只影響 `debug: true` 之警告,須以開 `debug` 之警告案釘住(`getOptReader.resetWarned()` 逐案重置去重表).
- **繼承鍵案要比「自有鍵」**:函數回傳之 plain object,讀未寫入之鍵同樣繼承污染值,直接讀 `.x` 會假紅;測試只讀自有鍵.
- **wsemi `getOptReader` 只讀 plain object 之自有屬性**:class 實例整個視為未給、存取器拋錯視為未給、警告僅 `opt.debug===true`;使用端之點物件可能是 class 實例,讀前攤平 `{ ...pt }`.
- **改判準前先 Grep 測試內釘住舊行為者**:`unit-zoomRange` 曾斷言 `±Infinity` 原樣交地圖,改判準後須一併改.
- **e2e 紅測**:本套件 e2e 經 dev server 讀 `src/`(非 `dist/`),以改前 `src/` 暫換即得修前紅;跑完還原並比雜湊.

## 內建底圖改版與來源標示之經驗(2026-12-24;規則帳本 R22)

- **內建預設不可依賴屬於某帳號之權杖**:權杖一經重刷,已發布之每一版都整片空白,只能改版補救;需權杖之服務一律由使用端自給.
- **maplibre 之來源標示依文字長度排序**,與加入先後、底圖或地形無關;另會把被他項完全包含之文字略去.測試逐項比對內容,不比先後(初版以固定先後斷言,3 案逾時而紅).
- **wsemi `domDetect` 於元素尺寸歸 0(`display:none`)時不發事件**:來源標示行消失後,底部面板會停在上移後之位置;此處直接用 `ResizeObserver`,歸 0 時照樣回呼.
- **`style` 型底圖之圖層晚於首次 `idle`**:樣式檔載入後才加入圖層,`loading` 結束時底圖可能尚未出現;截圖前後比對、以畫面座標點擊之測試,除等 `idle` 外須另等底圖圖層已加入,否則前一張拍到空白底而誤判.
- **`context.route` 後註冊者優先**:全攔截之替身(`**/*`)要先註冊,針對個別網址者後註冊,順序顛倒時個別規則永不生效.
- **多份遠端檔不可一起等**:原以 `Promise.all` 等全部樣式檔下載完才加入任何底圖,一份不回應就使可見底圖永不出現;改為各份各自取得、各自加入,失敗與過期亦各自處理.
- **把建立時機延後時, 要找出以「圖層已存在」為就緒條件之測試與範例頁**:`e2e-opacity` 原以隱藏之 `style` 型疊加層之圖層出現為就緒條件,改為首次顯示才下載後 8 案全部逾時;改為見同步建立之圖層即就緒,需要該圖層之案先勾選一次再取消.
- **已選取之 radio 再點不發 `change`**:要讓「再點一次」有作用,須另綁 `click`;切換他筆時兩個事件都會發,處理函數須能重複呼叫而無副作用.
- **在 Node 掛載元件測監看器時要設 `Vue.config.errorHandler`**:監看器內拋錯會使 Vue 之排程停在「沖刷中」,其後所有更新都不執行,看似功能無效;收集錯誤並於每案後斷言為空.
- **假地圖之 `getStyle()` 須回傳副本**:回傳內部陣列時,被測碼邊走訪邊移除會漏掉項目,真實 maplibre 每次回傳新物件.
- **「測試不連外網」要以請求之處置判定,不以成敗判定**:離線時放行之請求同樣失敗,看成敗會漏報;記下每個外部請求,由替身回應或中止者除名,每案結束時名單須為空.
- **頁面以假時鐘測再試時**:`fastForward` 每次對同一計時器至多觸發一次,載入期間真實時間亦在走而可能已自行再試過;快轉取最長之間隔,並以請求次數與失敗訊息同步,不斷言快轉前之確切次數.
- **失敗之內容也會被瀏覽器快取**:服務暫時回 200 之網頁且只帶 `Last-Modified` 時,瀏覽器自行估計有效期並快取,其後照預設再試只讀到同一份,服務恢復亦不出現;曾失敗之網址改以 `cache: 'reload'` 下載.
- **Playwright 之 `route` 會停用該情境之 HTTP 快取**:掛替身之 e2e 測不到快取造成之問題(全綠);須由真 HTTP 伺服器供應且不掛任何 `route`,並先以同一網址連取兩次、伺服器只收到一次,證明該瀏覽器確會快取.
- **頁面之 WebSocket 不經 `route`,也不發 `request` 事件**(只有頁面之 `websocket` 事件):以 `request` 事件寫之替身與守門會互相印證而全綠;替身之事件形狀須另以真瀏覽器核對一次.
- **地圖物件上之設定值正確不等於畫面正確**:圖示來源之設定值是最後一份,而引擎各次圖示載入各自獨立、先設定者較晚完成時覆蓋後設定者;驗「可見底圖之圖示」須看地圖內實際之圖示(`listImages()`)與畫面像素,並以伺服器扣住圖示檔造出先後,不看 `getSprite()`.
- **借用引擎內部之中止控制器時, 先讀引擎何時清空它**:引擎於每一次圖示載入結束即清空 `_spriteRequest`,即使其時欄位已是後一份者;只讀欄位時,切換兩份看似正確,連續切換三份以上即中止不到中間者;須於設定後自行記下該次之控制器,也只中止自己記下者:欄位現有者可能是使用端以 `addSprite` 起始者,中止後其圖示永不出現而沒有任何錯誤事件.
- **中止請求不等於結果不會套用**:圖示檔已下載完而瀏覽器解碼中時,中止無效,時段隨檔案大小增加(4096 像素見方約 0.3 秒);要在完成時核對「自己是否仍為現行者」,不是則重設.測試以頁面內扣住 `createImageBitmap` 造出此時段,不靠延遲碰運氣.
- **同一份結果有兩處可能失敗(下載、套用)時,處置只寫一處**:原由套用端自行警告而下載端仍視為成功,每次重建都再套用、再警告一次;改為套用端只回報,由下載端統一排定再試與警告.

## 收窄 `opt` 監看之經驗(2026-12-25;規則帳本 R23)

- **多個監看於同一輪觸發而都要引起同一個後續動作時,中間加一個計數合併**:資料監看直接遞增設定監看所讀之計數時,Vue 每次都把設定監看重新排入,`$set` 一個新鍵(父物件之依賴通知全部監看)會使 `changeOpt` 執行 12 次;改為資料監看遞增 `dataTick`、建立順序在後之監看再遞增 `optTick`,即只重跑一次.
- **收窄監看會拿掉「順便生效」之行為**:原本改任何圖徵資料都會重算設定,未宣告而直接賦值之 `opt.zoom`、`opt.panelZoom` 因此生效.這種行為沒有寫在任何文件,也沒有測試;收窄前先列出「Vue 觀察不到之改法」逐一與改前對拍,不能只看既有測試是否全綠.
- **驗證有無走訪,數讀取次數而不量時間**:座標以帶存取器之物件供給,斷言平移後讀取次數為 0;時間受機器忙碌影響,同版兩份之差可達 2 倍.
- **量測之等待須長於防抖**:圖徵資料之處理有 300 ms 防抖,其後還有面板清單更新與重繪.只等到地圖首次靜止即讀數,會漏掉後段(已凍結之 5 萬點切換一組曾因此只量到約一半).動作後待靜止,至少再等 1 秒,並確認該秒內仍靜止、沒有新增之主執行緒時間,才讀數.
- **全機滿載時,主執行緒之 CPU 時間也會變大**:同一版、同一動作,兩次執行得 441 ms 與 752 ms,後者全機 CPU 滿載.前後兩版須於同一次執行內交錯量測,比較比值;不同時段所得之絕對值不可放在一起比較.
- **連外守門會把「剛發出就被頁面取消」之請求算成未處置**:瀏覽器驅動對尚未攔截即取消之請求只發 `request` 事件,不呼叫 `route`.連續改層級之 e2e 案,改下一次之前先等圖台靜止(`e2e-numopts` E2E-N3 之等待條件含 `state === 'idle'`);但層級跨越 8 而自動切換投影時,引擎會重新請求當時之全部圖磚(`Style._applyProjection` 逐一 `reload`),下一幀又因層級已變而取消,等靜止擋不到這一段,要完全避免須固定投影.查這類偶發紅,先於頁內包住 `fetch` 記錄每筆取消之時刻與先後,比連跑數十次更快看出來源.疑為本次改動所致之偶發紅,須以改前版交替重跑(各 10 次以上)再判定,第一輪各 10 次得改前 0 次、改後 2 次,再跑各 10 次即得改前 1 次、改後 0 次.

## 滾輪落在 `moveend` 與 `idle` 之間之經驗(2026-12-25;規則帳本 R16)

- **連續滾輪之 e2e 不得以「全部滾輪為同一手勢」為前提**:測試端送滾輪之間隔固定,頁面實收間隔仍隨負載拉長.maplibre 於最後一次滾輪約 400 ms 後(200 ms 緩動,再等 200 ms)才發 `moveend`,間隔逾此即中途真停.期望須由頁面記下之事件決定(`assertWheelSeq`),不由滾輪次數與間隔推定.
- **`moveend` 與 `idle` 通常在同一次重繪內**:圖磚皆已載入時,重繪開頭發 `moveend`,結尾即發 `idle`,相隔只有數毫秒;要讓滾輪落在兩者之間,只能在頁面之 `moveend` 處理器內派發,由測試端送滾輪無法保證落點.起始移動用小幅拖曳(圖磚不變)可每次命中;用縮放鈕或 `panTo` 者須載入新圖磚,`idle` 晚於滾輪所致之 `movestart`,驗不到該時點.
- **滾輪引起之 `movestart` 不一定帶 `originalEvent`**:與前次相隔逾 400 ms 之單次滾輪,maplibre 不記下該事件(只有接續之滾輪才記),頁面上第一次單次滾輪之 `movestart` 即無此欄.要辨識移動是否由滾輪引起,於 `movestart` 當下讀 `map.scrollZoom.isZooming()`.
- **修前版轉紅要看紅在哪一句**:新案第一次以修前版跑時兩案皆紅,但其一紅在前提(以 `originalEvent` 辨識滾輪),新版同樣紅.只看「修前紅」會把寫錯之前提當成已證明,修前版與新版須各跑一次,並比對失敗之訊息.

## 無底圖、載入階段之上限與來源標示高度事件之經驗(2026-12-26 bm1559n;規則帳本 R16 第 5 點、R22 第 5、7 點)

- **「首次」要用「尚未套用過」判定,不用筆數**:以現行清單 0 筆代表首次時,使用端給空陣列即被當成未給.上次套用之快照初值改為 `null`,空陣列與未給才分得開.
- **載入結束之判定要在 `load` 處理之開頭起算**:寫在處理之末段時,中途任何一步拋錯,載入階段即永不結束而面板不出現.
- **單元測試也會真的連外**:瀏覽器端之外連守門看不到 Node 內之請求.掛載真實元件而未給底圖清單之案,內建預設底圖會以全域 `fetch` 下載樣式檔,連得上或連不上測試皆綠,故 `unit-optWatch` 加入時(2026-12-25 之輪)沒有發現;以預載之攔截器(攔 `fetch`、`net`、`dns` 並拋未捕捉之錯誤)跑一次才看得到.只使該請求失敗不夠:下載器會吞掉錯誤而照綠.
- **`ResizeObserver` 回呼內同步送事件會引起 loop 錯誤**:使用端於事件內改變另一個受觀察元素之尺寸時,瀏覽器報 `ResizeObserver loop completed with undelivered notifications`;改以微任務送出仍在同一輪通知之內,須以 `setTimeout` 延後.
- **`state` 不反映底圖與資料之變更**:執行期換底圖後以 `state === 'idle'` 等請求,會立即成立而讀到 0 筆;要等請求就輪詢請求數.
- **假地圖於 `remove()` 後不會自動停發事件**:真地圖移除後不再發 `idle`;測試於銷毀後對假地圖補發事件,驗到的是不會發生之情形.驗「銷毀後不再改變」改以推進假時鐘.
- **模板上之條件以單元案求值**:掛載輔助以空節點取代模板,模板之 `v-if` 只剩 e2e 看得到,變異檢查全數存活.以 `vue-template-compiler` 取出該條件之原文,用 `vm` 逐格求值即可(`unit-noBaseMaps` NB6).

## 載入途中銷毀、同一輪換清單、圖示中止之經驗(2026-12-26;規則帳本 R16 第 5 點、R22 第 5、8 點)

- **引擎於 `remove()` 之後仍接受加來源與圖層**:會另建一份空樣式,來源留著,於主控台留錯誤而不拋錯.假地圖看不出來,須以真瀏覽器於地圖同步發出之事件(`dataloading`、`terrain`、`projectiontransition`)內銷毀,再查 `map.style` 是否仍在.
- **深層監看於建立當下即讀取整份 `opt`**:使用端之存取器在 `$watch` 之內就會執行,不是等到處理函數.
- **引擎於設定圖示來源之當下即記下網址**:中止後 `getSprite()` 仍回報該網址,只比對網址會誤判為已載入而不再下載;須自記「已中止而未換上」.
- **以 `ResizeObserver` 之通知為準會漏掉「改了又改回」**:瀏覽器只與上次通知時之尺寸比較.要在真瀏覽器做出來,須使改高度之計時器排在元件自己之計時器之前:於元件排計時之當下(暫時替換 `setTimeout`)先排一個.
- **面板之滑桿於換清單後是否為同一個元素**,依清單之組成:筆數或類別改變者滑桿被換掉而拖曳中斷,組成相同者沿用同一元素而繼續拖曳.要驗「拖曳中換清單」須用後者,並斷言滑桿仍跟著滑鼠.
- **存取器回傳固定值之案驗不到「資料已變」之路徑**:處理函數比對後判定未變即提早返回;使存取器每次回傳相異值才走得到後段.
- **計對外請求者,首頁圖台須已載完**:`waitBaseMapReady` 於圖層加入且 `state` 為 `idle` 即放行;樣式檔晚到時 `state` 早已為 `idle`,圖層一加入就放行,其圖磚請求在後而被計入受測實例(E2E-R9 於負載高時紅;把首頁樣式檔延後 4 秒即 E2E-R4、R9 皆必紅).`mountHost` 之 `onHome` 另等首頁地圖 `loaded()`,計請求之案一律給 `onHome`.

## 底部資訊列之經驗(2026-12-26 at1664;規則帳本 R24)

- **單次滾輪之 `movestart` 不帶事件**:判斷「使用者操作地圖」只看 `originalEvent` 者,漏掉與前次相隔較久之單次滾輪;於 `movestart` 當下以 `map.scrollZoom.isZooming()`(公開方法)補判.單元測試之假地圖測不出,由真滑鼠滾輪之 e2e 案查得.
- **平移期間地圖不發 `styledata`**,只有改繪製屬性、圖層或來源時才發.量測「隨地圖事件重算」之代價,只拖曳會得到 0 次而看似沒有負擔;須另以拖曳中連續調整透明度之情形量測.
- **無頭瀏覽器以軟體繪圖,畫布大而圖層多時每次重繪近 1 秒**:5 秒只得 7 次重繪,數字沒有意義.改小畫布,並以「每次重繪」為單位比較.
- **尺寸觀察看不到「只移動而尺寸不變」之元素**:資訊列之高改變時,底部兩角之面板上移而尺寸不變,已量得之位置即過時;改為一併觀察資訊列本身.
- **以 `offsetParent` 推算位置者,圖台放在 `display: none` 之容器內即拋錯**(其值為 `null`);該期間寬亦為 0,若照樣計時,使用者打開頁籤時文字已收起.計時以 `IntersectionObserver` 回報出現在畫面上為起點.
- **來源重建後,地圖須待下一次重繪才取得其標示**:只讀地圖之值,期間清單會短少一筆而使浮動文字閃動;設定明給標示者改取設定值.
- **隱藏之來源標示行仍會載入圖檔**:`display: none` 只是不顯示,maplibre 照常產生其內容.查「資訊列是否載入圖檔」時須分辨請求出自何處.
- **真實瀏覽器與 Node 端之 HTML 解析共用同一份案例表**:清除函數以 `DOMParser` 解析,單元測試以 parse5 替身;35 案兩端須得同一結果,替身與瀏覽器不同時由 e2e 查得.
- **解析器替身之屬性名不含前綴**:parse5(經 cheerio)把 `xlink:href` 記為 `href`,與同元素之 `href` 相混,使「不分命名空間」之改壞於單元測試存活;替身改為保留前綴,並補一筆只帶 `href` 之 `svg` 連結.逐點改回之存活者先查替身,再判等價.
- **變異檢查須以 `--files` 指明隨套件發布之檔**:範例頁(`src/App*.vue`)亦在 `src/`,候選數約佔兩成而單元測試不載入,抽到者(300 項中 59 項)全數存活;範例頁改以真瀏覽器逐頁開啟驗證.
- **範例頁主選單加一項,也會使以視窗座標取樣之 e2e 出界**:`e2e-runtime` E2E-002 之取樣區因選單多換一行而落在 760 高之視窗外(同 2026-10-31 `e2e-hover` 之情形);E2E-009 則早已只露出一部分,截圖照樣成功而取樣變小.視窗高改 1100,取樣函數加「須完整位於視窗內」之前置斷言.加選單項者先單跑經由選單進入之各支 e2e,不等全套才發現.
- **各案共用之重繪佇列於每次掛載時清空**:前一案未執行之重繪留在佇列,使「同一次重繪只列一次」之計數變成 2.
