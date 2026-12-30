# 規則帳本(maplibre-gl 升版之破壞性變更紀錄)

本檔為 `sgud/rule/rulebook.md` 之分檔(2026-11-25 tml619 依全域設定 sgud 過長整理:`rulebook_build.md` 增 6.19.0 升版紀錄後將逾 30 KB):收錄 maplibre-gl 各次升版之〈破壞性變更紀錄〉各節,自 `rulebook_build.md` **逐字搬移**(節標題不變;僅依使用者 2026-11-25 裁示把其中本機路徑字樣改為名稱),新節依升版先後接於末.R1(版本固定與三處一致)、R3(worker 設定)、R17(file:// 與不透明來源)等規則本文與盤點仍在 `rulebook_build.md`.2026-12-05 mg913 再整理:5.24.0 → 6.x、6.14.0 → 6.16.0、6.16.0 → 6.18.0 三節逐字搬至 `rulebook_upgrade_hist.md`;2026-12-12 mg1104 再整理:6.18.0 → 6.19.0 一節亦逐字搬至該檔,本檔留 6.19.0 → 6.20.0 起.

## 破壞性變更紀錄:maplibre-gl 6.19.0 → 6.20.0(2026-12-05 mg913)

升版依據:使用者 2026-12-05 裁示(6.20.0 於 2026-11-27 發布,滿 7 天;6.21.0 於 2026-12-04 發布,未滿冷卻期不採).作法依 R1:`npm i maplibre-gl@6.20.0 --save-exact` → `node toolg/gDistRollupWorkerFuncs.mjs`(只執行,toolg 未改;內嵌 `maplibreVersion` 6.20.0、`classicLength` 551727 → 557598、檔大小 556,168 → 562,085 位元組、classic data: URL 793,497 → 802,554 字元)→ `node toolg/gDistRollupComps.mjs`(`dist/` 重建)→ 全套 `npm test` 258 passing / 0 failing / 0 pending.`package-lock.json`:`@maplibre/geojson-vt` 6.3.3 → **7.0.1(跨主版)**、`@maplibre/maplibre-gl-style-spec` 26.8.0 → 26.11.0、`pbf` 5.1.2 → 5.2.1(其相依 `resolve-protobuf-schema` 移除,改直接相依 `protocol-buffers-schema`;本專案原始碼無直接引用此四者),皆打包進 maplibre-gl 之 `dist`.發布包不含 CHANGELOG(本輪不連外),下列變更由兩版 `src/`、`dist/maplibre-gl.d.ts` 比對與實測推得.

核對方法:①兩版 `src/` 非測試檔逐項比對(含打包相依);②`d.ts` 匯出名 235 → 235、無移除或新增,`Map`/`Popup`/`Marker`/`Camera` 類別成員名同;③**舊 dist(6.19.0,即前次發布之 `dist/`)對重建 dist(6.20.0)並排渲染**:Chromium headless shell、虛擬來源、本地圖磚與 DEM、對外請求 0;13 場景(globe 層級 2/3/6/8、mercator 高層級、線/面/GeoJSON/叢集/等值線/地形/style 型 3D 建物)各版各拍 2 次(版內差 0 px)後逐像素比對;另以本地 TileJSON+MVT 之向量 `fill-extrusion` 疊加層(含 `setOverlayOpacity`/`previewOverlayOpacity` 五階段)與歸因變體並排;④純 maplibre(不含本套件)並排驗叢集、TileJSON 字串層級、`GeolocateControl`.

| 變更 | 本專案用到 | 處置與依據 |
|---|---|---|
| TileJSON 數值驗證收嚴:`min/maxzoom` 須為有限數字、`tileSize` ≥ 16,否則來源報錯;選項覆寫 TileJSON 改以 `??`(null/undefined 回退) | 是:`vector` 與經 `url` 之 TileJSON 來源;地形/陰影之 `tileSize` | **使用端可見**:TileJSON 回字串層級(`"5"`)者,6.19.0 照收(`source.maxzoom` 為字串),6.20.0 報 `minzoom must be a finite number, got "0"` 且 `maxzoom` 回到 22(純 maplibre 實測).本套件明給之 `baseMaps[].minzoom/maxzoom`(R6 已正規化)仍優先於 TileJSON,可作遇此類服務之補救;`terrainMap` 之 `tileSize` < 16 者現報錯(讀碼) |
| 線之 `line-offset` 尖角位移改算法、虛線沿偏移線量距 | 自建圖層否(`src/` 無 `line-offset`、`line-dasharray`);`style` 型底圖(含預設之遠端 style JSON,其內容未離線核對)可能 | 渲染改變:僅 `line-offset` 時差 2,824 px、offset＋虛線 6,482～6,542 px(約 1%,只在線上);無 offset(含僅虛線)與 3D 建物 0 px |
| geojson-vt 7:叢集切片改寫,跨 ±180 之叢集分組不同 | 是:`clusterPoints` | 台灣範圍 400 點(層級 5/7/9)分組與中心全同;跨 ±180 之 120 點於層級 3 墨卡托 7 → 8 群、層級 5 40 → 41 群(兩版點數總和與不重複葉點數相同;純 maplibre 並排同樣差異);GeoJSON 含孔多邊形/MultiPolygon/overzoom 切片像素 0 差 |
| `fill-extrusion-opacity` 改 data-driven(uniform 改由 paint binder 供給) | 是:`vector`＋`fill-extrusion` 疊加層 | 初始 0.8、`setOverlayOpacity` 0/1、`previewOverlayOpacity` 0.3/0.8 五階段,mercator 與 globe 皆 0 px(各階段間差約 271,000 px,確認變更生效);`style` 型之常數 opacity 亦 0 px |
| globe 裁切 z、視錐矩陣改 float64 | 是(自動投影層級 ≤ 8 為 globe) | globe 場景(線/面/點/GeoJSON/等值線/地形/高緯/跨 ±180)0 px(叢集分組差見上) |
| **上游回歸**:`GeolocateControl` 之事件資料遺失(`Evented.fire` 改只複製自身可列舉屬性,推論) | 否(本套件不加此控制項) | 純 maplibre 實測(https 虛擬來源＋假定位):6.19.0 `geolocate` 事件有 `coords`/`timestamp`,6.20.0 兩者皆無;http 來源之 `error` 事件 6.19.0 有 `code`/`message`,6.20.0 無.使用端經 `getMapObject()` 自行加 `GeolocateControl` 並讀 `e.coords`/`e.code` 者受影響 |
| `touchmove` 僅在實際平移時 `preventDefault` | 是(預設手勢) | 讀碼;觸控裝置未實測 |
| feature-state 改每次產生新物件 | 是(等值線 hover 之 `setFeatureState`) | `e2e-hover` 17 案綠 |
| 其他:本地 CJK 字形之字型鏈改為「圖層 `text-font` → `localIdeographFontFamily` → sans-serif」、popup options 改展開、`getJSON` 不再改寫呼叫端 request、新增 blend 模式與屬性宣告、style-spec 26.11 之驗證加固(遠端舊式 style 之不合法 function 可能新報錯) | 否或讀碼無行為差 | 讀碼;CJK 字型鏈與遠端 style 未實測 |
| R17 內部判斷(`isClassicWorkerUrl`、`isCrossOrigin`、`workerFactory`、Trusted Types、`worker_pool`) | 是 | `util/web_worker.ts`、`trusted_types.ts`、`worker_pool.ts` 兩版相同;U52/U53 原檢查式綠、`e2e-fileprotocol` F1–F4 綠;R17 限制④之掃描(AST):classic 前段頂層 `this`/`arguments` 0(類別欄位、static 區塊與函式內者除外) |

**日後升版須重評**:①`GeolocateControl` 回歸是否修復(6.21.0 起,未查);②`map._delegatedListeners`(`layerVisibility.mjs:44`)於 6.20.0 仍同形,仍無自動化守門;③觸控 `preventDefault` 行為(觸控裝置未測);④R17 之 `needClassicWorker` 簡化議題照舊.

## 破壞性變更紀錄:maplibre-gl 6.20.0 → 6.21.0(2026-12-12 mg1104)

升版依據:使用者 2026-12-12 裁示「全部升級」(6.21.0 於 2026-12-04 發布,滿 7 天;連帶相依 `@maplibre/maplibre-gl-style-spec` ^26.11 → ^27.0.0〔**跨主版**,鎖檔解析為 27.1.0〕、`@maplibre/mlt` ^1.4、`pbf` ^5.2.1〔鎖檔原已 5.2.1,無變〕).作法依 R1:`npm i maplibre-gl@6.21.0 --save-exact` → `node toolg/gDistRollupWorkerFuncs.mjs`(只執行,toolg 未改;內嵌 `maplibreVersion` 6.21.0、`classicLength` 557598 → 525264、檔大小 562,085 → 529,557 位元組、classic data: URL 802,554 → 756,632 字元)→ `node toolg/gDistRollupComps.mjs`(`dist/` 重建)→ 全套 `npm test` 258 passing / 0 failing / 0 pending(12 分 10 秒;e2e 119、api 2、unit 137,與前輪同,pending 名單前後皆空;其中 `e2e-movestate` 26、`e2e-basemapzoom` 2、`e2e-fileprotocol` F1–F4、`unit-workerClassic` U47–U53、`unit-workerBuild` U54–U55 皆綠).`package-lock.json`:`maplibre-gl` 6.20.0 → 6.21.0、`@maplibre/maplibre-gl-style-spec` 26.11.0 → **27.1.0**、`@maplibre/mlt` 1.3.0 → 1.4.0,頂層 `version` 由 npm 與 `package.json` 同步(1.0.127 → 1.0.128;`package.json` 之 `version` 未改);三者皆打包進 maplibre-gl 之 `dist`,本專案原始碼無直接引用.發布包不含 CHANGELOG(本輪不連外),下列變更由兩版 `src/`、`dist/maplibre-gl.d.ts` 比對與實測推得.

核對方法:①兩版 `src/` 非測試檔逐項比對(含打包相依 style-spec 26.11.0/27.0.0/27.1.0 之 `src/reference/v8.json`、`types.g.ts`),67 項差異逐項判定;②`d.ts` 匯出名 235 → 235、無移除或新增,`Map`/`Popup`/`Marker`/`Camera` 等類別成員名比對同;③**舊 dist(6.20.0,即前次發布之 `dist/`)對重建 dist(6.21.0)並排渲染**:Chromium headless shell、虛擬來源、本地圖磚與 DEM、對外請求一律中止並計數(0)、比對器先以改動一像素自檢(同圖 0 px;一通道 +1 → 精確比對抓到 1 px、pixelmatch 0;反相 → 1/1;兩像素 −3 → 2/0)、各版各拍多次量版內雜訊;14 場景 63 姿態(globe 層級 2/3/6/8、mercator 高層級、線/面/GeoJSON/叢集/等值線、地形±天空、style 型 3D 建物、向量 `fill-extrusion` 疊加層、投影切換、404 圖磚);判讀:跨版差不超過版內差(像素數、單通道最大差、pixelmatch 三項)才算相同,超過者加拍並以歸因變體(拿掉天空、拿掉山影、地形不誇張)定位;④純 maplibre(不含本套件)並排:叢集分組、TileJSON 字串層級、`GeolocateControl`;⑤R17:classic data: URL 長度(U51)與 classic 前段 `this`/`arguments` 掃描重算.

| 變更 | 本專案用到 | 處置與依據 |
|---|---|---|
| 地形霧化自地形著色器移至獨立 `drawFog` 繪製階段(`webgl/draw/draw_fog.ts`、`fog.*.glsl`;`terrain.fragment` 移除霧);globe＋地形不再警告 `calculateFogMatrix is not supported on globe projection.` | 是:`terrainMap`(`applyTerrain`);天空(`setSky`)由使用端經 `getMapObject()` 設,本套件不設 | 並排共 13 姿態(地形無天空:pitch 0/30/60/70/75/80;地形＋天空:`sky-p0`、pitch 30/60/70/75/80、旋轉 50°):pitch 0 與 `sky-p0` 兩版逐像素相同(0 px);**pitch ≥ 60 與旋轉姿態兩版之版內重拍皆非決定性**(推測為軟體 GL 下地形圖磚/DEM 細化時機,成因未證實),單通道最大差 ≤ 4/255、pixelmatch 0.run1(各版 2 次拍攝)有 2 姿態(地形＋天空 pitch 60/70)被判差異,**加拍後判相同**:6 次拍攝(舊舊 15 對、新新 15 對、舊新 36 對)最大差 pitch 60 為 257/178/257 px、pitch 70 為 641/634/641 px、旋轉 50° 為 727/691/727 px(平均 133/100/105、272/263/230、242/230/198 px),單通道最大差 3、pixelmatch 0;每版 6 次拍攝得 2~6 種不同影像(舊 3/4/2、新 4/6/2 種),跨版最大差等於版內最大差,判為**版內雜訊,非 6.21.0 引入**;無天空之 pitch 60/70(4 次拍攝)跨版與版內最大差相同(178 px、204 px,最大單通道差 3).run1 之 `sky-b50` 曾出現一次較大之偶發差(990 px、最大單通道差 50、pixelmatch 83,該次新版自身重拍差即 990 px、舊版自身 435 px),其後 10 次拍攝(4 次＋6 次)未再現(最大單通道差 3).歸因變體(各版 4 次拍攝,pitch 0/30/60/70/75/80):只有天空無地形(`v-sky-only`)與地形＋天空但無 `hillshade`(`v-terrain-sky-nohs`)兩者 6 姿態兩版皆 0 px、每版僅 1 種影像;地形不誇張＋山影(`v-terrain-sky-ex1`)於 pitch 60/70 仍有版內雜訊(最大 173/388 px、單通道 4、pixelmatch 0,跨版不超過版內),pitch 0/30/75/80 為 0 px——雜訊出現於「地形＋山影層、pitch 60~70 或旋轉」之組合,與天空(霧)單獨無關,兩版皆有.**觀察**:新版於 pitch 60 之重拍變異略多於舊版(各組 3~4 種影像對舊版 1~3 種),幅度同量級,不足以判為退化,日後升版可複查 |
| 縮放層級變更時設定投影遷移狀態(`getTransitionStateForZoom`、`Map._updateProjectionTransition`) | 是:自動投影(層級 ≤ 8 為 globe)、`projectiontransition` 事件(`WMaplibreglVue.vue:931`)、`opt.projection` 寫回 | 並排 8 姿態(縮放過 7.5、`jumpTo` 8.6/7.2、`opt.projection` 墨卡托/globe/自動、`setProjection` 兩向)皆 0 px;事件序列(`zoomend`/`moveend`/`projectiontransition`)兩版逐項相同;位姿探針相同 |
| `Camera.applyTerrainChange` 改私有 `_applyTerrainChange`;`_raiseCameraByPitchAndZoom`、`vertical_perspective_camera_math`、`camera_state` 調整 | 是:地形＋globe 之位姿 | 並排 `terrain-globe` 2 姿態:層級 6 globe 跨版 4 px(最大單通道差 1、pixelmatch 0;舊版自身重拍亦 4 px)、層級 9＋pitch 45 墨卡托 0 px;位姿探針相同 |
| `tile_manager`:圖磚載入失敗(404)亦發 `data` 事件(新增 `tile:errored` 態)、保留父圖磚之調整 | 是:`raster`/`raster-dem`/`vector` 圖磚;R16 `moveState` 之 `idle` 判定;`e2e-basemapzoom`(圖磚不存在層級) | 並排 `tiles-404`(層級 6/7/9/10.5＋平移/回 7)5 姿態 0 px,請求集合相同(125 筆);`data` 事件 55 → 101(新增 46 筆 `tile:errored`,`tile:loaded` 同為 55).**行為差(6.21.0 較佳)**:6.20.0 於 `jumpTo` 至含 404 圖磚之視圖後 20 s 內不觸發 `idle`,元件 `moveState` 停在 `moving` 直到 R16 之 3000 ms 相機停止備援才轉 `idle`;6.21.0 約 449 ms 即 `idle`(500 ms 時已 `idle`).元件只依 `idle` 與該備援轉態,無依賴「404 時不 idle」之碼;`e2e-movestate`、`e2e-basemapzoom` 見全套結果 |
| `GeolocateControl` 事件資料遺失(6.20.0 回歸)已修:`geolocate` 事件帶 `coords`/`timestamp`、`error` 事件帶 `code`/`message`(`createPositionEvent`/`createErrorEvent`) | 否(本套件不加此控制項) | 純 maplibre 實測(https 虛擬來源＋假定位、拒絕定位):6.20.0 `geolocate` 事件僅 `target`/`type`、`error` 僅 `target`/`type`;6.21.0 分別為 `coords`(lat 24、lng 121)＋`timestamp`、`code`(1)＋`message`.使用端經 `getMapObject()` 自行加 `GeolocateControl` 並讀 `e.coords`/`e.code` 者於 6.21.0 恢復 |
| 純 maplibre 叢集(geojson-vt 7)與 TileJSON 字串層級 | 是:`clusterPoints`;`vector`/TileJSON 來源 | 叢集:`@maplibre/geojson-vt` 鎖檔仍為 7.0.1(未升),純 maplibre 層級 3/5/7 各群點數與單點數兩版逐項相同(上節記載之跨 ±180 分組差異來自 geojson-vt 7,本版無新差異);TileJSON 字串層級(`"5"`)兩版同樣報 `minzoom must be a finite number, got "0"`,**未變**(使用端須以 `baseMaps[].minzoom/maxzoom` 補救之結論仍有效) |
| style-spec 27.0.0 移除 `fill-extrusion-layer-opacity`(6.20.0 新增之屬性)、27.1.0 增 `roof-shape` 等 | 否(`src/` 無;本套件只用 `fill-extrusion-opacity`);27.1.0 之新屬性不在 maplibre-gl 6.21.0 之 `dist`(`dist` 內嵌 27.0.0 規格),執行期不影響 | 讀碼;使用端 `style` 型底圖若用 `fill-extrusion-layer-opacity` 將被拒(遠端 style 內容未離線核對) |
| `merge_lines` 多幾何、symbol placement、camera filter expression(pitch/bearing)、`fill-rounded-corner-distance` 新屬性 | 否(本套件自建圖層無 `symbol` 文字、不用相機過濾與圓角距);遠端 `style` 型底圖之標籤可能 | 新增能力或僅遠端標籤才有;離線不可測,**未實測** |
| zustand 相機 store 增 `style`、`terrain.demRevision`、`styleLostWithContext`;`Map._lostContextSnapshot`/`_takeStyleSnapshot` → `_createStyleSnapshot` | 否(私有欄位;`map._delegatedListeners` 仍同形,見日後重評) | `d.ts` 公開成員同;位姿探針(`getZoom`/`getCenter`/`getPitch`/`getBearing`/`getProjection`/`getTerrain`)全部場景兩版相同 |
| `NavigationControl` 訂閱 min/maxZoom、`FullscreenControl` 移除時退出全螢幕、`Light.setLight` 回傳 boolean、`const enum` → 字串聯集型別(`ResourceType`、`TextFit`)、glyph 解析錯誤訊息包裝、`geojson_source` 空座標幾何不計入 bounds | 否(本套件不用內建控制項、不呼叫 `setLight`、不設 `transformRequest`/`TextFit`、不判斷 glyph 錯誤字樣、不讀來源 bounds) | 讀碼,無行為影響 |
| R17 內部判斷(`isClassicWorkerUrl`、`isCrossOrigin`、`workerFactory`、Trusted Types、`worker_pool`) | 是 | `util/web_worker.ts`、`trusted_types.ts`、`web_worker_transfer.ts`、`worker_pool.ts`、`global_worker_pool.ts`、`source/worker.ts`、`geojson_worker_source.ts`、`vector_tile_worker_source.ts` 兩版逐檔相同;classic data: URL 756,632 字元(2 MiB 上限之 36.1%,6.20.0 為 802,554);classic 前段頂層 `this`/`arguments` 0(AST 掃描:7 處 `this` 皆在 class `static{}` 內、函式內 `this` 4283、`arguments` 0);U51–U55、`e2e-fileprotocol` F1–F4 見全套結果 |

**並排渲染總表**(舊 dist 6.20.0 對重建 dist 6.21.0):14 場景 63 姿態(`levels`、`sets-merc`、`contour`、`cluster`、`terrain-nosky`、`terrain-sky`、`terrain-globe`、`style-bld`、`style-bld-terrain`、`vec-ext-merc`、`vec-ext-globe`、`vec-ext-terrain-sky`、`proj-transition`、`tiles-404`)中,61 姿態判相同(0 px 者占絕大多數;有差者皆為地形姿態且為版內重拍雜訊量級,單通道最大差 ≤ 4/255、pixelmatch 0,run1 `sky-b50` 一次偶發 50/255 者見上表首列),2 姿態(地形＋天空之 pitch 60/70)依判讀加拍、歸因,結論見上表首列;`proj-transition` 與 `tiles-404` 於修正 `opt.projection` 之 Vue 2 響應式(新增鍵須先宣告)後重跑,13 姿態皆相同.向量 `fill-extrusion` 疊加層(`vec-ext-*` 13 姿態,含 `setOverlayOpacity`/`previewOverlayOpacity`)與 style 型 3D 建物(`style-bld*` 7 姿態)皆無跨版差異(最大 135 px,屬版內雜訊).

**日後升版須重評**:①`map._delegatedListeners`(`layerVisibility.mjs:44`)於 6.21.0 仍同形(`Record<type, DelegatedListener[]>`,新增、移除邏輯同),仍無自動化守門;②觸控 `touchmove` 之 `preventDefault`(6.20.0 起)觸控裝置仍未測;③R17 之 `needClassicWorker` 簡化議題照舊;④`GeolocateControl` 已於 6.21.0 恢復事件資料,下次升版只需確認未再退化;⑤style-spec 27.1.0 新增之 `roof-shape` 等屬性待 maplibre-gl 之 `dist` 採用後再評;⑥6.21.0 之 404 圖磚新行為(`tile:errored` 之 `data` 事件、`idle` 可達)若日後再改,須重跑 `e2e-movestate`、`e2e-basemapzoom` 並重測 R16 之 3000 ms 備援;⑦遠端 `style` 型底圖之實際內容(`symbol` 標籤、`merge_lines`、`fill-extrusion-layer-opacity` 已移除)離線未測.

## 破壞性變更紀錄:maplibre-gl 6.21.0 → 6.22.0(2026-12-18 ml1337)

升版依據:維護者「有新版且沒問題就升,破壞性更新得連動更新」之規則(前期調研判 6.22.0 可升).作法依 R1:`npm i maplibre-gl@6.22.0 --save-exact` → `node toolg/gDistRollupWorkerFuncs.mjs`(只執行,toolg 未改;內嵌 `maplibreVersion` 6.22.0、`classicLength` 525264 → 525576、檔大小 529,557 → 529,869 位元組).`package-lock.json`:只變 `maplibre-gl` 一套(6.21.0 → 6.22.0,執行期相依兩版相同),頂層 `version` 由 npm 與 `package.json` 同步(1.0.134 → 1.0.135;`package.json` 之 `version` 未改).發布包不含 CHANGELOG(本輪不連外),下列變更由兩版 `src/`、`dist/` 比對與實測推得;`d.ts` 匯出區塊 161 → 161 名,CSS 僅壓縮器差異.`dist/` 未重建(發布時自動產製).

核對方法:①兩版 `src/` 非測試檔比對;②舊建置(6.21.0,即前次發布之 `dist/`)對本輪建置並排操作:縮放、平移、叢集展開、featureState、投影切換、地形開關、pitch、exaggeration、min/max、`resize` 與滑鼠手勢,比事件序列、位姿快照與截圖(含同版對同版量版內雜訊);③`file://`、sandbox iframe 之 CSP 探測;④開地形時底圖可見性、透明度與點位 `setData` 之重繪新舊探測;⑤全套 `npm test`.

| 變更 | 本專案用到 | 處置與依據 |
|---|---|---|
| **worker 建立判斷**:`isCrossOrigin` 之頁面來源改為 `globalThis.origin \|\| location.origin`;新增 `createWorkerFromBlobUrl`(maplibre 自建之 Blob URL 於 worker 首則訊息或錯誤後撤銷) | 是:R17(file:// 與 sandbox iframe) | **破壞性(本套件已改)**:原供 data: URL 時,6.22.0 於 file:// 與 sandbox src 直接 `new Worker(data:)`,使用端所需 CSP 由 `worker-src blob:` 翻成 `worker-src data:`,已依文件設 CSP 之頁面點位與面板消失(探測實測;舊建置正常).改供 classic Blob URL 加 `#.cjs`,只需 `worker-src blob:`,不需 `connect-src data:`;e2e F5、F6 修前紅、修後綠;U52/U53 依 6.22.0 結構改寫 |
| **globe＋地形**:globe 投影(垂直透視相機)開始計入地形高程(舊版高程恆 0) | 是:預設投影自動(層級 ≤ 8 為 globe)＋預設遠端 DEM | **行為改變(上游改善,不改碼)**:舊版於高地形處 `opt.center` 不在畫面中心(探測:DEM 4000 m、層級 7、pitch 45 偏 7 px),新版在中心;手勢終態略異(縮放約 0.3%、中心約 0.01°).墨卡托與無地形之 globe 手勢與畫面無差.新增 e2e E2E-Z22 釘住(舊版實測中心偏離畫面中央、新版在中心;另驗拖曳後 `opt` 跟隨且不彈回) |
| 無地形時亦繪地面霧(ground fog) | 僅使用端經 `getMapObject()` 設 `sky` 且 `fog-ground-blend` < 1 者(本套件不設 sky;預設 `fog-ground-blend` 1 → 不透明度 0) | 讀碼;本套件畫面無差 |
| globe 之 `cameraForBounds`／`fitBounds` 改寫 | 否(本套件不呼叫) | 讀碼 |
| GeoJSON 來源 `shouldReloadTile` 把受影響範圍之緯度夾在世界範圍內 | 是:`setData` 更新點位 | 修正(極區資料之圖磚重載);讀碼 |
| color-relief 著色器改手動雙線性取樣;hillshade 暫存紋理處理;painter stencil 修正 | color-relief 否;hillshade 是(地形陰影) | 讀碼;並排畫面(含地形)之差異已歸於上列 globe＋地形 |
| 相機狀態移至 `src/store`、地形相機輔助移至 `camera_terrain_utils.ts`(內部重構) | 否(私有;`map._delegatedListeners` 仍同形) | 並排事件序列與位姿快照除 globe＋地形外相同 |
| 地形之貼地紋理(drape)重用／失效判定改為每個可繪圖層堆疊 | 是:開地形時面板切底圖可見性與透明度、點位 `setData` | 兩版並排探測(開地形,`raster-opacity` 設 `transition` 0 如本套件、`visibility`、`setData`)逐格相同且即時重繪;另:使用端自以 `setPaintProperty` 改帶預設過渡之 `raster-opacity`、`fill-opacity` 時,開地形下畫面慢一步,兩版皆然(本套件之圖層透明度一律設 `-transition` 時長 0,不受影響;日後新增可改透明度之圖層須照設) |
| globe 之射線交球、相機後方投影點與地形遮擋分開處理 | 是:`getBounds`(偏移平移)、`queryRenderedFeatures`(hover);傾斜球面邊緣之結果可能略異 | 讀碼(外審指出);邊緣情形未逐一實測 |
| popup、marker、控制項 | `popup.ts`、`marker.ts` 兩版相同;`NavigationControl` 僅內部訂閱型別改動(本套件不用內建控制項) | 讀碼 |

**日後升版須重評**:①R17 之 `isCrossOrigin`／`workerFactory`／`createWorkerFromBlobUrl`(U52 釘住前二者;`createWorkerFromBlobUrl` 只撤銷 maplibre 自建之 Blob URL,本套件交給 `setWorkerUrl` 之 URL 不在其內——若日後改為撤銷傳入之 URL,R3 之 `restart()` 與地圖移除後重建即失敗,E2E-F7 釘住後者);②globe＋地形之相機行為(E2E-Z22);③前次列之 `map._delegatedListeners`、觸控 `touchmove` 項照舊;④圖示載入之中止與重設所依之 `map.style._spriteRequest`、`map.style.setSprite` 之完成通知,及載入結束時之樣式 `data` 事件會觸發重繪(`style.ts` `_loadSprite`、`map.ts`,R22〈圖示載入之中止〉;E2E-F13 釘住前二者,E2E-F11、F14–F16 釘住結果).

## 破壞性變更紀錄:maplibre-gl 6.22.0 → 6.23.1(2026-12-30 ml1903)

升版依據:維護者「有新版且沒問題就升,破壞性更新得連動更新」之規則;6.23.0 於地球投影加地形、層級 9～11 使文字與圖標消失(上游已知),6.23.1 修正,故越過 6.23.0 直接採 6.23.1.作法依 R1:`package.json` 改確切版本並安裝 → `node toolg/gDistRollupWorkerFuncs.mjs`(只執行,toolg 未改;內嵌 `maplibreVersion` 6.23.1、`classicLength` 525576 → 508804、檔大小 529,932 → 513,234 位元組).執行期相依:style-spec ^27.0.0 → ^27.6.0、mlt ^1.4.0 → ^1.6.0、vt-pbf ^4.3.3 → ^4.3.5、earcut ^3.2.4 → ^3.2.5,移除 quickselect.發布包不含 CHANGELOG(本輪不連外),下列變更由兩版 `src/`、`dist/` 比對與實測推得.

核對方法:①兩版 `src/` 非測試檔逐檔比對;②`d.ts` 之宣告 716 → 701、匯出區塊 161 → 161 名;③**舊引擎(6.22.0)對新引擎(6.23.1)以同一份本套件原始碼各建一份 `dist` 並排渲染**(Chromium headless shell、本地圖磚與 DEM、對外請求 0、各版各拍 2 次,同版重拍差除 2 格外皆 0〔環境遺失後之 1 格為既有缺陷;切換樣式檔底圖之 1 格新版兩次重拍差 1,340 像素,其後兩版各再拍 14 次皆 0,未能重現〕):126 格,逐像素比對;④把有差異之格以「新引擎只改回某一處」之變體重拍,逐一歸因;⑤滾輪(快、慢、反向、縮放中平移)以真滑鼠滾輪各 20 次,比 `zoom` 序列、終值與 `opt.zoom` 之寫回;⑥繪圖環境遺失期間更改設定,比恢復後與重新掛載之畫面.

| 變更 | 本專案用到 | 處置與依據 |
|---|---|---|
| **地球投影之近平面**由固定 0.5 改為 `max(0.5, 相機高 / 50)` | 是:預設投影自動(層級 ≤ 8 為 globe)＋地形 | **使用端可見(細微,不改碼)**:地球投影加地形於層級 5～8、及明設 `projection: 'globe'` 加地形於層級 9～11,畫面有零散細線與小塊之像素改變(900×600 圖台內 11～1,774 像素;最大連通塊 148 像素,最大實心方塊 5×5);底圖內容、點、圖標、文字相同.變體只把近平面改回 0.5 即 0 差,成因確定.無地形者 0 差;墨卡托者不受此項影響(另見下列〈DEM 鄰磚清單〉) |
| **DEM 鄰磚清單**改於圖磚載入完成時設定(`raster_dem_tile_source.ts`) | 是:`terrainMap` | 地形於圖磚邊界之高程回填較完整;跨層級縮放之 2 格(層級 8.2、8.4,墨卡托投影)差 59、64 像素(每通道至多 4/255).變體改回舊時點即 0 差,成因確定 |
| **地球投影加地形之圖標與文字之遮擋判定**(`calculate_visibility` 改以 `projectTileFor3D`) | 是:`pointSets`(圖標、點、提示文字) | 預設投影層級 6～13、明設地球投影層級 9～13 逐級各拍,圖標、圓點、提示文字之像素數兩版相同,無一級消失(6.23.0 之缺陷不在 6.23.1) |
| 繪圖環境遺失與恢復(`_createStyleSnapshot`、`_contextLost`、`_contextRestored`) | 是:R29 | 三函數兩版逐字相同:遺失期間加入之圖層仍會遺失,本套件之補做(R29)仍須保留.另查得兩版皆有之缺陷:**地形開啟中遺失者,恢復後底圖、線、面畫在錯誤之圖磚或成空白**(引擎把舊環境之地形貼圖放入新環境之回收區);本套件於恢復後重建地形(`rebuildTerrain`,R29 第 4 點),24 格與重新掛載者 0 差.引擎於恢復時刪除舊環境之物件仍會印出 `INVALID_OPERATION` 警告(每次恢復約 13 則,未重建地形者 61～86 則),畫面不受影響 |
| 滾輪縮放(`scroll_zoom.ts`、`handler_inertia.ts`、`camera.ts`)改動 | 是 | 差異僅為新選項 `zoomSnapOffset` 之計算,未設 `zoomSnap` 者不變;實測結果見下方〈滾輪〉 |
| 新增 `MapOptions.zoomSnapOffset`、`Map#getZoomSnapOffset`、`setZoomSnapOffset` | 否 | 未開放;使用端可經 `getMapObject()` 設定 |
| `RequestTransformFunction` 之第二引數改必給 | 否(不設 `transformRequest`) | 只影響型別 |
| `d.ts`:Bucket 類別移出;Texture、Framebuffer、Context、Uniform、`TileManager`、`TileCache` 之內部成員改動 | 否(私有) | 讀碼 |
| 縮小時之替代圖磚改取覆蓋率最高之一代子圖磚(`tile_manager.ts`) | 是:全部圖磚來源 | 並排之縮小情境,靜止後之畫面差異已全部歸於上列近平面;載入途中之過渡畫面可能不同(讀碼) |
| 移除圖層、樣式時釋放 GPU 資源;`setFilter` 先編譯再設定;feature-state 改無原型物件;圓形之命中判定改用實際投影 | 是:面板切換、圖徵更新、hover 與點擊 | 讀碼;既有 e2e 之點擊、hover、執行期變更各案綠 |
| `fill-extrusion` 之屋頂與環境遮蔽、`light` 之陰影、大氣混合改 screen、霧於 globe 加地形亦繪 | 否(本套件不設 sky、light、屋頂) | 讀碼;僅 `style` 型底圖或使用端經 `getMapObject()` 自設者可見 |
| `LngLat#distanceTo` 仍為球面(同一半徑),算式由反餘弦改為反正切 | 是:比例尺之實測(R15) | 舊式於極短距離失去精度(反餘弦之引數貼近 1),新式無此問題;比例尺於高層級量數公尺以下之距離時受益 |
| 樣式表:來源標示收合鈕開啟後不再設 `visibility: visible`;其餘為選擇器合併 | `maplibregl-ctrl-attrib` 出現次數相同;本套件預設以自有版面顯示來源(R22、R24) | `e2e-attribution`、`e2e-attributionbar` 綠 |
| popup 關閉鈕之 `aria-label` 每次開啟皆設;marker 可以鍵盤觸發點擊;影片來源加 `playsInline`;`createImageBitmap` 改 `await` | popup 是,其餘否 | 讀碼;無版面影響 |
| R17、R22 所依之內部:`util/web_worker.ts`、`worker_pool.ts`、`trusted_types.ts`、`style/load_sprite.ts`、`render/image_manager.ts`、`attribution_control.ts`、`ui/events.ts`、`source/load_tilejson.ts` | 是 | 兩版逐檔相同;`style.ts` 之 `_loadSprite`、`setSprite`、`addSprite`、`removeSprite` 逐字相同,`_spriteRequest`、`_delegatedListeners`、`createWorkerFromBlobUrl`、`isCrossOrigin`、`workerFactory` 於 `dist` 之出現次數相同 |

**並排渲染總表**(6.22.0 對 6.23.1).34 格不同者,33 格以變體重拍得 0 差(近平面 31 格,DEM 鄰磚 2 格),另 1 格為環境遺失後兩版皆錯亂者:

| 段 | 內容 | 格數 | 不同 | 差異之範圍 |
|---|---|---|---|---|
| a | 地形加圖標、點、提示文字,層級 6～13 | 32 | 6 | 層級 6～8 之地球投影加地形(14～90 像素);9～13 全同 |
| b | 線、面、GeoJSON、等值線、圖標、圓點,傾斜 0～60,有無地形 | 40 | 10 | 層級 5、7 之地球投影加地形(26～111 像素) |
| c | 底圖與疊加層、叢集展開、影像、跨層級縮放(投影隨之切換)、縮小、`resize`、環境遺失 | 39 | 9 | 地形開啟者(14～74 像素);其中環境遺失後之 1 格為兩版皆有之缺陷(上表,已修) |
| d | 明設地球投影加地形,層級 9～13 | 15 | 9 | 層級 9～11(11～1,774 像素,零散細線與小塊);12、13 之圖標、圓點、提示文字兩版皆同 |

**滾輪**(真滑鼠滾輪;平面、地形各以快、慢、反向〔先放大 7 格再縮小 7 格〕、縮放中平移,每格各 20 次;比 `zoom` 序列有無往回跳、終值、`opt.zoom` 之寫回):

- 快、慢與縮放中平移:往回至多 0.0048 層級,兩版相近.平面之反向:終值偏離 0.1 以上者舊版 1 次、新版 0 次.停妥後 `opt.zoom` 與地圖層級之差:其後有記錄此值之 40 次皆在 1e-12 內(首輪 320 次中有 8 次差 0.1514～0.1516〔舊版 5、新版 3〕,恰為一格滾輪之縮放量,是紀錄在最後一格剛送達時即結束,不是寫回遺漏).
- 地形開啟之反向:首輪(兩版分別連跑,整機高負載)新版 20 次中有 7 次終值偏離(5.81～7.39,應為約 6.6),另 1 次終值正常而峰值偏高(8.06),舊版 0 次.其後兩版逐次交錯各 20 次,40 次終值全為 6.583.再以連發事件(不等待)交錯各 10 次,**兩版各偏離 1 次且同為 5.94,偏離者恰為引擎判為觸控板之那一次**;只把該頁 CPU 節流 6 倍(事件間隔 36 毫秒以上)者 20 次皆不偏離.
- 判定:引擎以事件間隔區分滑鼠滾輪與觸控板(兩者每格縮放量差 4.5 倍),事件擠在一起送達即可能誤判,**此種偏離兩版皆有**.首輪未記錄判定類型,故首輪之偏離屬同一成因為推定.

**日後升版須重評**:①R17 之 `isCrossOrigin`／`workerFactory`／`createWorkerFromBlobUrl` 照舊(前節①);②`rebuildTerrain`:上游修正恢復時之地形貼圖後即可移除,判法為拿掉該步驟而 `e2e-contextlost` E2E-C6 仍綠;③遺失期間加入之圖層是否改由引擎保留(R29);④`map._delegatedListeners`、觸控 `touchmove`、`map.style._spriteRequest` 與 `setSprite` 之完成通知照前節;⑤`zoomSnapOffset` 若開放為選項,須一併重測滾輪與 `opt.zoom` 之寫回.
