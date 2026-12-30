# 規則帳本:縮放範圍

本檔由 `rulebook_pose.md` 於 2026-12-30 續拆(只搬移,標題與內容不變),索引見 `rulebook.md`.內文之「本檔」「上節」「下表」等為拆分前之說法.

## R11 圖台縮放範圍單一擁有者:地圖為唯一仲裁

- **要求**:
  1. `opt.minZoom`/`opt.maxZoom`(預設 0/22)只經 `configProcessor.computeZoomRange(opt)` 正規化:數字或數字字串依數值;非數值/非有限(`NaN`、`±Infinity`、`null`、布林、陣列、物件、空字串)視為未給用預設;夾在 0~24(maplibre `MapOptions` 合法上限,`toZoomLimit` 為唯一夾值處);`minZoom > maxZoom` 時忽略 `minZoom`(保留 `maxZoom`,與 R6 對圖磚 `minzoom>maxzoom` 之作法一致)並由呼叫端 `console.warn`(同一組輸入只警告一次,與有效範圍是否改變無關:例如只給 `minZoom:23` 而有效範圍仍為預設 0~22 亦警告;建圖時由 `createMap` 警告一次,執行期由 `changeOpt` 依輸入組合去重),警告文字須寫明有效 `maxZoom`(含預設).
  2. 範圍只經 `mapCore.createMap`(建構時傳入 `new maplibregl.Map`)與 `mapCore.applyZoomRange(map, next)`(執行期)寫入 maplibre;`applyZoomRange` 須依現行值先設不與另一端衝突者(maplibre 之 `setMinZoom` 於新 min 大於現行 max、`setMaxZoom` 於新 max 小於現行 min 時**拋錯**),並以 `try/catch` 保底(不外洩例外).
  3. **元件側不得對 `opt.zoom` 另夾範圍**:`computeBasicOpt` 之 `zoom` 僅轉數值(非數值→6),不 `Math.min/max`;超出範圍者交 `map.setZoom/jumpTo`,由地圖拉入範圍,元件以地圖實際層級回寫(R12).
  4. `mapCore.mjs` 不得有第二份 center/zoom 正規化(`createMap` 呼叫 `computeBasicOpt`).
- **why**:①HEAD 兩份寫死之 1~18 夾值(`configProcessor.mjs`、`mapCore.mjs`)與地圖真實範圍(maplibre 6.14.0 實作之 `minZoom` 預設 **-2**〔文件寫 0〕、`maxZoom` 22)分離,使用者縮放/縮放鈕/滾輪/`opt.zoom`/API 一超出 1~18 即被 `setZoom` 拉回(issue #3:自 17 連按放大鈕 4 次,第 2 次起 19→18 彈回);②「兩處夾值改夾同一組 minZoom~maxZoom」不足:地圖自身有條件性限制——globe 投影最小層級 = `minZoom + log2(cos 緯度)`(緯度 25° 縮到底 ≈ -0.143)、mercator 受容器高度限制(800×600 容器為 0.2288),元件側再夾一次必與地圖實際值不一致而振盪(實測 `[…,-0.143,0,-0.143,0…]`、`setZoom` 6 次/縮到底);③`minZoom>maxZoom` 傳入 `new Map` 拋錯使整個元件無法建立;④維持 minZoom 預設 -2 會使全球視圖縮得過小,0 對標 react-map-gl/vue-maplibre-gl 且 512px 世界於 z0 恰為一幅.
- **盤點**(皆排除 `src/js/maplibreWorkerInline.mjs`):
  - `git grep -nE --untracked "LIM_ZOOM|Math\.(min|max)\(.*[zZ]oom|[zZ]oom.*Math\.(min|max)" -- src ':!src/js/maplibreWorkerInline.mjs'` → 命中僅限:`configProcessor.mjs` 之 `LIM_ZOOM`(定義與 `toZoomLimit` 夾 0~24)、`computeZoomRange` 內 `Math.min(DEF_MIN_ZOOM, maxZoom)`,及 `WMaplibreglVue.vue` 資訊區 Zoom 純顯示用之 `Math.max(0, …currentZoom…)`(N2,不影響地圖;HEAD:另有 2 行夾 `opt.zoom` 於 1~18 → 改後 0 行);
  - `git grep -nE --untracked "setMinZoom|setMaxZoom" -- src ':!src/js/maplibreWorkerInline.mjs'` → 僅 `mapCore.mjs` 之 `applyZoomRange`(含其 JSDoc 一行);
  - `git grep -n --untracked -A14 "new maplibregl.Map" -- src/js/mapCore.mjs` 之物件須含 `minZoom`、`maxZoom`(實跑 2026-10-16 通過;`git grep` 之 `-A` 與 `--untracked` 可並用).
- **站點全集(2026-10-16)**:建圖點 1(`mapCore.createMap`)、執行期寫入點 1(`WMaplibreglVue.changeOpt` → `applyZoomRange`)、正規化點 1(`computeZoomRange`)→ 皆已套.新增建圖點或第二個寫入範圍處須先改本規則.
- **已知限制(文件化,不修)**:
  - L1 地圖實際可達最小層級受投影影響(見 why②),故 `opt.zoom` 寫回值可略低於或高於 `minZoom`;globe 下**僅改 `center`** 時 maplibre 亦會依緯度差調整層級並寫回(預設 zoom 6 即 globe:6→5.1426,`handleEaseTo` 加 `getZoomAdjustment`);面板 Zoom 顯示 `Math.max(0, …)` 不顯示負值;globe 下滾輪以游標為錨縮小時,偏離畫布中心的游標會使中心往高緯度漂移,下限隨 `log2(cos 中心緯度)` 放寬至遠低於 `minZoom`(實測游標偏離中心時縮至 -1.91、中心緯度 74.6°),亦屬 maplibre 自身行為,非彈回.
  - L2 `opt.pitch`/`opt.bearing` 無輸入也無寫回(只有唯讀鏡射 `currentPitch/currentBearing` 供羅盤),屬功能缺口,非本類別缺陷.
  - L3 Vue 2 響應式:欲於執行期變更或接收寫回之 `opt.zoom`、`opt.center`、`opt.minZoom`、`opt.maxZoom` 須於 `opt` 預先宣告該鍵,否則為非響應式(缺鍵時元件寫回之值不觸發父層,且下一次無關之 opt 變更會以舊值拉回);執行期把 `opt.zoom` 設非數值或刪鍵 → 視為未給,地圖跳到預設 6(與初始「未給→預設」一致).
  - L4 `clusterPointsMaxZoom` 須 < 18(GeoJSON source 預設 maxzoom 18,≥ 時 maplibre `warnOnce` 但仍叢集);仍設 ≥ 18 者,叢集點擊展開層級可 > 18(HEAD 彈回 18,現不彈回,最高至 `maxZoom`).
  - L5 `type:'style'`/`'vector'` 底圖放大靠 overzoom(TileJSON/style 自帶層級);`baseMaps[i].maxzoom` 為「圖磚層級」,地圖層級 z 約請求 z+1;非疊加層(radio)之 vector 底圖亦以 0.8 繪製而面板無指示.
  - L6 範圍變更期間(`holdWriteBack`)moveend 不更新 `currentCenter`;若範圍變更連帶移動中心(mercator 世界高度適配、globe 緯度夾值;極窄:高緯度且 `maxZoom` 極小),`currentCenter` 於下一次 moveend 才同步(自癒).修法會引入「護欄期間 `currentCenter` 與 `opt.center` 不一致 → 反向 panTo」之新風險,故不修.
  - D4 縮放 +/- 鈕於邊界不顯示停用狀態:另案(排程第 34 項).
- **測試**:`test/unit-zoomRange.test.mjs` U17–U26、U31(`applyZoomRange` 窮舉:所有「現行範圍 × 新範圍」轉換不拋錯且結果為新範圍);`test/e2e-zoomrange.test.mjs` E2E-Z1(預設上限 22 不彈回)、Z2(`opt.maxZoom:20` 停於 20)、Z3(`opt.minZoom:5` 停於 5 無振盪)、Z4(預設下限 0 不彈回 1)、Z5(執行期收縮/放寬)、Z6(`min>max` 忽略並警告;Z6b 建圖時同;Z6c 只給 `minZoom:23` 有效範圍不變亦警告)、Z7a/b/c(公開 API 不彈回)、Z10(`baseMaps[i].maxzoom` 與圖台上限分工,zoom 21)、Z15(叢集展開 > 18 不彈回)、Z18–Z21(開啟地形之代表案例,離線平坦 DEM).

## 破壞性/行為變更紀錄:圖台縮放範圍預設放寬(預期 1.0.55)

起因:issue #3(使用端:自 17 級連按放大鈕,第 2 次起 19→18 彈回,無法看更細).版號與發布由主控流程定;本節為使用端升版說明之依據.

| # | 變化(未給新設定時) | 影響 | 還原舊行為之配方 |
|---|---|---|---|
| C1 | **圖台上限 18 → 22**:使用者縮放、縮放鈕、滾輪、`opt.zoom`、公開 API(`zoomTo/easeTo/flyTo`)皆可至 22(原一律彈回 18) | 使用端自訂 raster/wms 底圖若服務層級有限,放大超過其層級後**空白並報錯**(實測服務只到 18 級、未設 maxzoom、zoom 20 → 請求 z21 皆 400、畫面 0% 覆蓋;設 `maxzoom:18` 後只請求 z18、100% 覆蓋、0 錯誤).內建底圖已同版處理:OSM 補 `maxzoom:19`(R9) | `opt.maxZoom: 18`;自訂底圖加 `baseMaps[i].maxzoom` |
| C2 | **圖台下限 1 → 0**(`opt.zoom` 0~1 不再被夾到 1;使用者可縮至 0,globe 下略低於 0) | 全球視圖多縮小約 1 級;mercator 下受容器高度限制(800×600 為 0.2288)故不致過度縮小 | `opt.minZoom: 1` |
| C3 | `opt.zoom` **寫回值可略低於 `minZoom`**(globe 緯度修正;HEAD 因夾 1 不會出現);globe 下僅改 `center` 時 `opt.zoom` 亦會被調整 | 使用端若假設 `opt.zoom ≥ 0` 或 `≥ minZoom`,或「只改 center 不會改 zoom」須知 | 文件化(`@vue-prop`,R11 L1) |
| C4 | 執行期 `opt.zoom` 賦值超過上限:HEAD 寫回 18;現寫回地圖實際值(≤ `maxZoom`) | 同 C1 | — |
| C5 | **center+zoom 同 tick 賦值**(含整個換新 `opt` 物件)兩者皆生效(HEAD 吞 center);同時變更為瞬移 `jumpTo`,無平移動畫 | 修正缺陷;僅「同時變更兩者」之情形不再有 center 之 `panTo` 動畫 | — |
| C6 | 浮點雜訊不再觸發多餘 `setZoom`/`zoomend` | 僅減少事件 | — |
| C7 | 非數值 `opt.zoom`(含執行中刪鍵/設 null)維持 → 預設 6(與 HEAD 同) | 無變化,文件化(R11 L3) | — |
| C8 | `computeBasicOpt` 回傳 `zoom` 不再夾值;新增 `minZoom/maxZoom/ignoredMin`;`center` 非法值(含 `NaN`、緯度超界)改為用預設 | `configProcessor.mjs` 非公開 API;若使用端 import 該檔須知;非法 center 原本使元件崩潰,現視為未給 | — |
| C9 | 新增 `opt.minZoom`/`opt.maxZoom`;`minZoom>maxZoom` 時 `console.warn` 一次並忽略 minZoom | 新功能 | — |
| C10 | 執行期變更 `opt.minZoom/maxZoom` 須於 opt 預先宣告該鍵(Vue 2) | 同既有 `opt.zoom/center` 限制 | 文件化(R11 L3) |
| C11 | 資料圖層(polygon)、地形(DEM `maxzoom:13`)於 zoom 21:polygon 100% 繪出、DEM 請求止於 z13、0 錯誤;vector/style 型底圖靠 overzoom(OpenFreeMap 明亮 zoom 21 → 99.2% 覆蓋、0 錯誤) | 無須處置 | — |
| C12 | 建圖後若 `opt.zoom` 已給且被夾入範圍,`opt.zoom` 於建圖後即被改為實際值(HEAD 維持原值至首次縮放);自動投影模式下地圖先以 mercator 建立、`load` 後才切 globe,故初始請求低於「建圖時 mercator 受限最小層級」(800×600 容器為 0.2288;容器越高越大)者,以建圖時夾後值回寫(例 `zoom:0` → 0.2288) | 父層若以 `opt.zoom` 做「初始值回顯」會看到夾後值;差距於 800×600 容器之例 <0.25 級,容器越高差距越大(mercator 建圖時最小層級 = `log2(容器高/512)`,例:高 1200px、`zoom:0` → 1.23);**未給 `opt.zoom` 而預設 6 落在範圍外**(例 `maxZoom:4`)者,亦於建圖後回寫地圖實際層級(此時新增 `zoom` 鍵,非響應式;預設 6 落在範圍內者不回寫、不新增鍵) | — |
| C13 | **比例尺**(R15):①(2026-10-16)文字由實際距離之 2 倍修正為實際值(例 zoom 10 緯度 0:`12 km` → `6 km`);②(2026-11-04,Gitea #71)**色條改依整齊距離換算、文字改為色條所示距離**:色條由固定實寬 82px(80px + 邊框)改為 (40, 80] px(`border-box`,外高仍 5px),文字由「80px 距離取整」改為 1、2、3、5 × 10^n 公尺(例 緯度 0 zoom 10:`6 km` + 82px → `5 km` + 65.4px;緯度 0 zoom 12:`2 km` + 82px → `1 km` + 52.3px;緯度 24.7 zoom 12:`1 km` + 82px → `1 km` + 57.6px;緯度 25 zoom 16:`87 m` + 82px → `50 m` + 46.2px);< 1 m 時以小數公尺(`0.5 m`);色條寬隨縮放變動,面板寬度隨之變動;③(2026-12-30 ml1903,晚於 1.0.154)**距離改以地圖實測**:地球投影低層級之文字與色條隨之改變(層級 0 至多約 6%、層級 1 約 1.5%),其餘差 0.5% 以內,恰在取捨邊界者文字可能差一級 | 畫面文字與色條長度變動(無 API 與 `opt` 變動);依賴舊文字/色條 82px 之使用端測試與標準圖須同步(使用端 以比值斷言,待此版後升級重產;使用端 `genHtmlLocs` 用預設面板無依賴);本套件 `test/pics` 無標準圖 | — |
| C14 | **opacity**(R14):①未給 opacity 之 vector 疊加層面板由 `100%` 改 `80%`(滑桿位置同步,實際繪製不變);②raster/wms/vector 底圖與疊加層 `opacity` 給數字字串(`'0.5'`)由「圖層消失」(maplibre 驗證 paint 失敗)變正常顯示,給 1.5/-0.2 夾至 1/0,給 `NaN`/非數值字串視為未給(vector 預設 0.8、其餘 1);**適用底圖(radio)與疊加層之渲染**,既有使用端若曾給此類無效值,升版後圖層由消失變顯示;③`type:'style'` 疊加層面板不再顯示無效滑桿 | 面板顯示更正;UI 減一個惰性元件 | — |
| C15 | 內建底圖 OSM 加 `maxzoom:19`(R9) | OSM 放大過 19 級改以 19 級圖磚放大顯示(不空白) | — |
| C16 | **跨 tick 賦值**:元件發起之平移動畫(`opt.center` 變更)進行中,父層再改 `opt.zoom`,現為瞬移 `jumpTo` 至平移目標(HEAD:動畫中途點被寫回 `opt.center`,新 center 永久遺失);平移動畫因此被截斷 | 修正缺陷;僅「動畫進行中再改 zoom」之情形不再有剩餘平移動畫 | — |
| C17 | **`opt.zoom`/`opt.center` 寫回時機增加**:容器 resize、切換投影(`opt.projection`、使用端經 `getMapObject().setProjection`、`load` 後自動投影)使層級/中心被約束改動時,現亦寫回 `opt.zoom`/`opt.center`(HEAD 失步);父層之 `opt` watcher 因而於此類時機被觸發 | 使用端若以 `opt.zoom`/`opt.center` 之變更觸發自身邏輯,會多收到此類通知(值為地圖實際值) | — |
| C18 | **非法 `opt.center`**(如 `[91,121]`)被視為未給後,地圖移至預設中心,`opt.center` 由 `moveend` 以地圖實際中心覆寫(HEAD:元件崩潰或狀態被污染);建圖時 `opt.center` 本身不被覆寫,至首次 moveend 才被地圖實際中心取代(建圖時不發 moveend 回寫;Z17b 只驗地圖中心為預設) | 父層讀 `opt.center` 回顯者會看到預設中心 | — |
| C19 | **`minZoom` 被忽略之警告**:`console.warn` 於 `minZoom>maxZoom` 時發出,同一組輸入只警告一次(建圖時一次;執行期輸入組合改變才再警告),與有效範圍是否改變無關;警告文字含有效 `maxZoom` | 新功能 | — |
