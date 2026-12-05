# 規則帳本(maplibre-gl 升版之破壞性變更紀錄:較舊各版)

本檔為 `sgud/rule/rulebook.md` 之分檔(2026-12-05 mg913 依全域設定 sgud 過長整理:`rulebook_upgrade.md` 增 6.20.0 紀錄後將逾 30 KB):收錄 5.24.0 → 6.x、6.14.0 → 6.16.0、6.16.0 → 6.18.0 三節,自 `rulebook_upgrade.md` **逐字搬移**(節標題不變);6.18.0 → 6.19.0 起各節在 `rulebook_upgrade.md`.

## 破壞性變更紀錄:maplibre-gl 5.24.0 → 6.x

升版動機:5.24.0 帶 GHSA-jrc7-96c5-q579(Critical,XSS),修補版 6.4.1.2026-10-01 升 6.11.2,2026-10-16 固定 6.14.0(6.12～6.14 無 breaking 段落;6.13.0 起 worker 自足、shared 為空檔).

| v6 變更 | 本專案 | 處置 |
|---|---|---|
| ESM-only、移除 default export | 2 處 default import | 改 namespace(R2) |
| worker 改外部檔案 | 打包後 worker 失敗、地圖只剩底色 | 內嵌 Blob(R3) |
| WebGL2 強制 | headless chromium | 實測正常 |
| style-spec 25 拒 legacy expression | 全為現代語法,`['has','point_count']` 亦為現代 expression | 不影響 |
| GeoJSON 巢狀物件編 `__$json__` | 自塞 properties 全為 primitive | 專案碼不影響;使用者資料若含巢狀物件,popup/tooltip 收到之值會變 |
| `GeoJSONSource.setData` 移除第二參數與回傳值 | 6 處皆單參數、不取回傳值 | 不影響 |
| `zoomLevelsToOverscale` 預設改 4 | `queryRenderedFeatures` 多處 | e2e 34 案全過,命中未變 |
| icon scaling with offset 停用 | 有 `icon-offset`,`icon-size: 1` | e2e 全過 |
| 透明重疊線修正(line-opacity) | basemapManager 用 line-opacity | e2e 全過 |
| `map.transform` 移除、`MapLibreZoomEvent` 改名、`MapDataEvent` 移除、`styleimagemissing` 改 notify-only、Hash 改 URLSearchParams、`#pragma` 改名 | 皆未使用 | 不影響 |
| get/set Layout/PaintProperty 型別、TS target ES2022 | JS 專案經 babel | 不影響 |
| CSS 路徑 | `maplibre-gl/dist/maplibre-gl.css` | 不變 |

## 破壞性變更紀錄:maplibre-gl 6.14.0 → 6.16.0(2026-11-09 ml01)

升版依據:使用者原則「有新版且沒問題就升」(不跨主版號;6.17.0 未滿 7 天不採).作法依 R1:`npm i maplibre-gl@6.16.0 --save-exact` → `node toolg/gDistRollupWorkerFuncs.mjs`(只執行,toolg 未改;內嵌檔 `maplibreVersion` 6.14.0 → 6.16.0、`classicLength` 508994 → 520092、檔大小 513,335 → 524,437 位元組)→ 全套 `npm test` 223 passing / 0 failing.CHANGELOG 6.15.0、6.16.0 無 breaking 段落;兩版 `-dev.mjs` 以「依方法名抽本體逐字比對」(60 餘個方法)核對本套件用到之路徑:

| 6.15.0/6.16.0 變更 | 本專案 | 處置與依據 |
|---|---|---|
| `setWorkerUrl` 之 classic 判斷多「整串 URL 以 `.cjs` 結尾」條款(#8769) | R17 依賴 `isClassicWorkerUrl` | 本套件 data: URL 編碼後無 `?#` 且以 `//.cjs` 結尾,新舊兩式皆判 classic;`test/unit-workerClassic.test.mjs` 檢查式同步(U52/U53 修前紅 → 綠),`e2e-fileprotocol` F1–F4 綠 |
| 壓縮器產生含 `$` 之識別字(如 `$c`) | U52/U53 之正則以 `\w` 比對識別字 | 改 `[\w$]`;語意不變 |
| `WorkerPool.restart()`/`watchWorkers`:回前景 ping 失敗則以 `config.WORKER_URL` 重建 worker(#8461、#8491) | `ensureWorkerUrl` 之 URL 生命期 | module Blob URL 不 revoke(R3 已寫明);classic 為字串 data: URL;讀碼確認,未實測 iOS |
| `TileManager` 之 `error` 僅非 tile 層才標記 source 已載入,tile 失敗不再使 `load`/`idle` 提前為真(#8785) | R16 `moveState` 之 idle 判定、元件 `once('idle')` | `e2e-movestate` 26 案、`e2e-basemapzoom`(圖磚不存在層級)綠 |
| 地形:DEM 載入中 `jumpTo`/`_render` 不覆寫相機高程(#8549);DEM maxzoom 低於地形圖磚層級(#8765);低層級地形(#8772) | `applyTerrain`、`updateTerrainExaggeration` | `e2e-diffpath` D3/D4、`unit-diffpath` 綠;`setTerrain` 簽章不變 |
| popup 關閉鈕 `innerHTML="&#215;"` → `textContent="×"`(#8795) | 本套件以 class `maplibregl-popup-close-button` 設樣式 | 渲染同(U+00D7);popup 之 CSS 規則兩版逐條相同 |
| `Transform` 內部欄位收進 `_cameraState`(`setMinZoom`/`setMaxZoom`/`setZoom`/`resize` 等) | R11–R13、R16 | 方法本體僅欄位改名;Map 層 `setMinZoom`/`setMaxZoom` 驗證與訊息、`defaultMinZoom = -2`、`jumpTo`/`easeTo`/`panTo`/`stop`/`isMoving`/滾輪 `wheel`/`_start`/`renderFrame` 本體逐字相同 |
| MLT 之 accept 標頭依能力協商(#7483);過期向量圖磚 ETag(#8771);向量圖磚超過 maxzoom 切片(#8681) | 本套件支援 `vector`、`style` 底圖 | 讀碼層級;e2e 以離線 TileJSON 供應,未涵蓋真實向量圖磚伺服器之內容協商(**未實測**) |
| `dragRotate.around`、`addProjection`/`identity`、`setMaxBounds` 單軸、`transformStyle`、`font-faces`、`GeoJSONSource.updateData`/`getBounds`、`line-dasharray` 常數、`addImage` 跨 180°、`queryRenderedFeatures` 多邊形環 | 專案碼未使用(`git grep` 於 `src`)或僅為修正 | 不影響 |
| CSS | 僅控制項圖示/標誌之 data URI 與一條 `@media(forced-colors)` 包裝調整 | 本套件不用 maplibre 內建控制項圖示;popup 規則相同 |

**日後升版須重評(6.17.0,未採用)**:#8912(「map not loading from a file or in a sandboxed iframe」,與 R17 之 classic data: URL 作法直接相關,驗收為 `e2e-fileprotocol` F1–F4)、#8961(「camera movement bugs by using task scheduling」,相機事件時序,驗收為 `unit-moveState`、`e2e-movestate`).(2026-11-19 wml550 已隨 6.18.0 重評並採用,見下節.)

## 破壞性變更紀錄:maplibre-gl 6.16.0 → 6.18.0(2026-11-19 wml550)

升版依據:使用者 2026-11-19 裁示可升(不跨主版號;6.19.0 於 2026-11-17 發布,未滿 7 天不採).作法依 R1:`npm i maplibre-gl@6.18.0 --save-exact` → `node toolg/gDistRollupWorkerFuncs.mjs`(只執行,toolg 未改;內嵌檔 `maplibreVersion` 6.16.0 → 6.18.0、`classicLength` 521151 → 521333〔2026-11-09 升 6.16.0 當時記為 520092,HEAD 實為 521151:同為 6.16.0 而之後某次重產之打包輸出不同,原因未查〕、檔大小 525,496〔HEAD〕→ 525,702 位元組)→ 全套 `npm test`;`package-lock.json` 之傳遞依賴 `@maplibre/maplibre-gl-style-spec` 26.4.4 → 26.6.0(maplibre-gl 6.18.0 自身範圍所帶).發布說明 v6.17.0、v6.18.0 無 breaking 段落.核對方法:`npm pack maplibre-gl@6.16.0`/`@6.18.0` 解開,比對兩版 `src/`(122 項差異,含 `ui/camera_movement_scheduler.ts`、`geo/transform.ts` 新增、`geo/transform_helper.ts` 與 `shaders/glsl/layer_opacity.*` 移除),另以純 maplibre 頁面(不含本套件元件)於同一 Chromium 並排跑 6.16.0 與 6.18.0 之探測(建圖、事件、手勢);元件層再以範例頁 moveState 於 6.18.0 實測.

| 發布說明項目 | 本專案用到 | 處置與依據 |
|---|---|---|
| v6.17.0 #8961 相機移動改以任務排程(新 `CameraMovementScheduler`:事件先入佇列再依序送出、`isMoving()` = 有進行中片段、中斷者之結束事件先於新片段之開始事件) | 是:`moveState`(movestart/moveend/idle、`isMoving`)、元件 `moveend`/`zoomend` 寫回、`panTarget`(R12-5:被中斷動畫之 `moveend` 須於呼叫內同步補發) | 並排探測 S4(panTo 後 setZoom 中斷、easeTo 後 jumpTo 中斷):兩版事件與 `isMoving` 逐項相同;S5 滾輪至 `movestart` 兩版皆約 50~70ms(首筆 2~3ms)、`moveend` 約 416~419ms、`idle` 約 434ms,MOVE_WHEEL_WAIT_MS 前提不變;S6 一次容器尺寸改變兩版皆只一組 `movestart → move → resize → moveend`(R16-6);`e2e-movestate` 26 案、`unit-moveState` 綠 |
| v6.17.0 #8912 file:// 與 sandbox iframe 之 worker | 是:R17 | 上游新分支只限「不透明來源且為 module」,本套件 classic data: URL 不經此分支;U52/U53 檢查式更新(見 R17 要求 4);`e2e-fileprotocol` F1–F4 綠.**R17 可否簡化(探測,未改碼)**:副本之 `needClassicWorker` 恆回 false(一律交 module Blob),6.18.0 於 file://、http、sandbox iframe(src、srcdoc)四環境皆 worker 載入成功(file:///sandbox 為上游以 data: URL 建 module worker)、3 點位繪出(點色像素 271~276)、面板可見、無 worker 錯誤——Chromium 上 classic 路徑可廢;未測 Firefox/Safari;簡化涉 toolg、`classicLength`、U47–U51、F1–F4 期望,待裁示 |
| v6.17.0 #8919 addLayer 之圖層超出來源 maxzoom 不繪製 | 是:R6–R10(圖磚來源 minzoom/maxzoom) | `e2e-basemapzoom`、`e2e-diffpath`、`e2e-opacity` 綠 |
| v6.17.0 #8335 稀疏向量來源 `sparse`(實驗,預設關)、TileJSON 之 `sparse` 鍵 | 否 | 本套件不設;404 圖磚(預設 `sparse:false`)仍走原路徑;`e2e-basemapzoom` 之圖磚不存在層級綠 |
| v6.17.0 #8892 線上標籤偏移順序、#8840 iOS 15 ANGLE 著色器 | 否(`symbol-placement`、`text-offset` 無用;桌面 Chromium) | 不影響 |
| v6.18.0 #8998 `setMaxBounds` 於新界限改變鏡頭時發 `movestart/move/moveend`(層級變時另發 `zoom*`) | 否(元件無 `maxBounds`;僅使用端可能經 `getMapObject()` 呼叫) | 並排探測 S1:6.16.0 無事件、6.18.0 有一組事件,終值相同;界限已含鏡頭或移除界限皆無事件;元件探測(mercator,真點擊 `#btnMercator` 後):一組 `movestart`/`moveend`、`opt.center` 寫回 1 次、元件下相機指令 0 次(無重入、無多餘重繪)、`state` `moving → idle`;globe 投影層級 7 下界限不約束鏡頭、無事件 |
| v6.18.0 #8970 旋轉慣性與 maplibre-native 一致 | 否(元件未設定;使用者右鍵拖曳旋轉為預設手勢) | 並排探測 S2:同一手勢放開後滑行 6.16.0 8.6°/約 0.25s、6.18.0 約 96°/約 1.2s;沒有測試涵蓋拖曳旋轉;元件探測:`state` `moving → idle`、慣性結束後 `idle`、`resetTo2d`(羅盤重置)400ms 內 bearing/pitch 歸 0 且 `state` `moving → idle`;**行為變更屬上游,不須配合** |
| v6.18.0 #8964 跨(identity)投影拖曳/縮放地圖跳動 | 否(本套件只用 `mercator`/`globe`/自動) | 並排探測 S7:切 globe/mercator 兩版皆 `projectiontransition → idle`、位姿不變;globe 下滾輪縮放過轉換層級之位姿軌跡兩版逐點相同(±0.02 層級) |
| v6.18.0 #8926 globe 下 `queryRenderedFeatures` 命中 fill-extrusion 牆與屋頂 | 部分:`layerRenderers.mjs` 一律帶資料圖層 id 清單查詢;`WMaplibreglVue.vue` `shouldDeferFeatureClick` 之無清單查詢只以 `point-`/`polyline-`/`geojson-`/`polygon-`/`contour-` 前綴計優先權 | 底圖圖層 id 為 `basemap-layer-*`,不計入;`e2e-hover`、`e2e-displayorder` 綠 |
| v6.18.0 #8952 `icon-text-fit` 之圖示縮放 | 否(無 `icon-text-fit`;`icon-size` 恆為 1,`layerRenderers.mjs:671`) | 不影響;`symbol_icon`/`symbol_sdf` 頂點著色器有改,e2e 之點位顯示皆綠 |
| v6.18.0 #8986/#8073/#9006 `raster/line/fill-layer-blend`、`-layer-opacity` 之合成路徑(`layer_opacity` → `layer_composite`) | 否(本套件只用 `raster-opacity`/`fill-opacity`/`line-opacity`/`fill-extrusion-opacity`) | 預設值走原路徑;`e2e-opacity` O1–O8 綠 |
| v6.18.0 #8965 重複 feature id 圖磚載入加速、#9002 範例說明 | 否 | 不影響 |
| 發布說明未載之內部變更(讀碼):`Camera.jumpTo`/`easeTo`/`flyTo` 不再同時中止使用者手勢(僅 `Map.stop()` 會);`Map._requestRenderFrame` 另呼叫 `triggerRepaint()`,樣式載入中亦跑渲染影格 | 是(元件於 `changeOpt` 呼叫 `jumpTo`/`panTo`/`setZoom`) | 並排探測 S3:手勢中呼叫 `jumpTo`/`panTo` 時,6.16.0 手勢被中止、終值為呼叫目標,6.18.0 手勢續行、終值為目標加手勢位移;元件探測:兩種呼叫後 `state` 落定 `idle`、`opt` 與地圖終值一致、元件未額外下 `jumpTo`/`easeTo`/`flyTo`/`setZoom`/`setCenter`(`jumpTo` 例僅使用端自己那 1 次);情境為「使用者拖曳中父層同時改 `opt.center`」,罕見,不改碼;`e2e-zoomrange`(E2E-Z1–Z21)、`e2e-diffpath`、`e2e-movestate` 綠 |

**下游盤點(2026-11-19,Grep 工具;式樣 `maplibre-gl`)**:套件庫 `*/*/` 之 `package.json` 本庫外 0 筆、`src/` 本庫外 0 筆、`test/` 本庫外 0 筆;另以不分大小寫 `maplibre` 掃 `src/`、`test/`,本庫外僅 `w-gis/src/splitAndProcGeoJSON.mjs` 4 筆註解(「MapLibre GL JS」字樣,無匯入).
**日後升版須重評**:6.19.0(2026-11-17 發布,未採用)之發布說明;R17 之 `needClassicWorker` 是否隨上游 #8912 簡化(2026-11-19 探測 Chromium 上可行,見上表;待裁示,且須先測 Firefox/Safari 或明確放棄之).
