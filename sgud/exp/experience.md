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

較早之章節於 2026-12-30 抽出至下列各檔(只搬移,標題與內容不變),需要時以項次或代號 Grep:

| 檔 | 內容 |
|---|---|
| `experience_test.md` | 〈測試與實測腳本〉、〈e2e 埠單元測試之 `noteOwn` 完成同步〉(R19) |
| `experience_upgrade.md` | 升 maplibre-gl 6.19.0 → 6.20.0、6.20.0 → 6.21.0、6.21.0 → 6.22.0、6.22.0 → 6.23.1(末者另含比例尺實測、經緯度面板橫排,R1、R15、R29、R32);更早各版在 `experience_20261125.md`、`experience_20261127.md` |
| `experience_opts.md` | 數值設定判定、點之尺寸與叢集陣列(R21)、收窄 `opt` 監看(R23)、使用端設定之安全複製與圖標圖片回收(R21、R22、R24)、座標之單一判定與 `load` 逐步隔離及彈窗縮放(R25～R27)、共用與循環結構及識別鍵(R8、R21、R27、R30、R31) |
| `experience_basemap.md` | 內建底圖改版與來源標示(R22)、滾輪落在 `moveend` 與 `idle` 之間(R16)、無底圖與載入階段之上限(R16、R22)、載入途中銷毀與同一輪換清單(R16、R22)、底部資訊列(R24)、顯隱操作與繪圖環境遺失(R12-10、R28、R29) |
| `experience_model.md` | 三維模型圖層 `opt.modelSets`(R33):座標換算、疊序與事件、執行緒、測試與工具(2026-12-31 新增,非抽出) |

分冊依主題:新增之節寫入所屬分冊,不屬任一分冊者寫入本檔.

## 建置流程(script.txt)

- **`gDistApp.mjs` 會清空 `docs/examples/`**(`rollupVueToHtml` 所致),116 個 `ex-*.html` 須由其後之 `gExtractHtml.mjs` + `gDocExams.mjs` 重建.**驗證時不可只挑部分步驟跑**,否則 docs 被刪(2026-10-01 曾發生,補跑兩步後恢復).只需驗 dist 時只跑 `gDistRollupComps.mjs`(僅寫 dist).
- **`gDistApp.mjs` 之產物亦含內嵌 worker**:`App.vue` → 各範例組件 → `WMaplibreglVue.vue` → `mapCore.mjs` → `maplibreWorker.mjs` → `maplibreWorkerInline.mjs`(重產後 app.umd.js 增約 500KB 可證).
- **以副本並指定 cwd 驗 toolg 腳本(2026-11-02 mlw267;作法依 dspec〈自有套件之發布與建置腳本〉規則 4)**:toolg 腳本取 `./src`、`./dist`、`./package.json`、`./node_modules/<套件>/…` 等 cwd 相對路徑,故測試把所需檔複製到 `test/_tmp/<名>/`(保持相對位置)後 `spawn(process.execPath, ['toolg/xxx.mjs'], { cwd })`(輔助 `test/tools/toolgCopy.mjs`).副本夾**不需 `node_modules` 目錄連結**:腳本之裸 import(`w-package-tools`、`rollup`)與被建置之 `src` 內裸 import 皆由 node 與 rollup 往上層解析到套件根 `node_modules`(實測 `gDistRollupComps` 於副本成功建置);腳本若直接讀 `./node_modules/<套件>/…`(如 worker 產製腳本)則只複製其所需的幾個檔到副本同一相對位置.`rollupFile` 之 banner 以 `getPks('./package.json')` 讀 cwd 之 package.json(缺檔即拋錯),副本須含.不為測試改寫 toolg.
- **vue-cli `devServer` 設定會與預設做物件合併**:傳陣列(如 `static: [...]`)會被併成 `{0:..,1:..}` 而 schema 驗證失敗;且 `static` 預設承載 `public/`(內有 e2e 用之 `e2e-dem.png`、`e2e-icon-init.png`).需加中介層時用 `setupMiddlewares`(`@vue/cli-service/lib/commands/serve.js:252-253` 會呼叫專案者並採其回傳值).
