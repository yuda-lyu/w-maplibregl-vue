# 規則帳本

本檔為套件設計與開發階段之規則帳本,為要求程式碼須長成什麼樣,或由規格產出之測試(項目/說明/流程)有哪些,包含軸、單一擁有者、已知限制、破壞性變更紀錄,以及對應是哪些測試檔案或指令等,由agent自行編列、擴充與維護.

> 盤點指令皆於專案根執行.`src/js/maplibreWorkerInline.mjs` 為 500KB 機器產製檔,grep 時一律排除.

## 索引:哪類查哪檔

本檔原約 91 KB,逾全域設定 30 KB 之整理門檻,2026-11-06 起依類型拆為下列分檔;**節號與標題不變**,既有引用(「規則帳本 R12」、「R16-6」等)照舊,依下表找檔.`### R12 實作後站點表` 隨 R12 置於 `rulebook_pose.md`.

| 類型 | 檔 | 收錄節 | 何時查 |
| --- | --- | --- | --- |
| 依賴、建置與 worker 載入 | `rulebook_build.md` | R1、R2、R3、R4、R17 | 改 `package.json` 之 maplibre-gl 版號、`maplibreWorker.mjs`(worker 供給)、建置腳本或 `script.txt`、file:// 或 sandbox iframe 載入問題時查 |
| maplibre-gl 升版之破壞性變更紀錄 | `rulebook_upgrade.md` | 〈破壞性變更紀錄:maplibre-gl 6.19.0 → 6.20.0〉(2026-12-05 mg913)、〈6.20.0 → 6.21.0〉(2026-12-12 mg1104)、〈6.21.0 → 6.22.0〉(2026-12-18 ml1337)、〈6.22.0 → 6.23.1〉(2026-12-30 ml1903);6.18.0 → 6.19.0 與更舊各節在 `rulebook_upgrade_hist.md` | 升 maplibre-gl(任何版本)前後查:上次逐項核對之影響清單、並排探測作法與數據、日後升版須重評項 |
| 同上(較舊各版) | `rulebook_upgrade_hist.md` | 〈破壞性變更紀錄:maplibre-gl 5.24.0 → 6.x〉、〈6.14.0 → 6.16.0〉、〈6.16.0 → 6.18.0〉(2026-12-05 自 `rulebook_upgrade.md` 逐字搬移) | 追查較舊版本引入之行為時查 |
| 測試配置與 e2e | `rulebook_test.md` | R5(含〈e2e 外部 script 本機副本〉、〈e2e 進場載入條件〉)、〈e2e 映射(本套件之落地與偏離)〉 | 新增或改測試檔、跑測試、改 e2e 進場(首頁載入條件、`gotoApp`)、查 e2e 映射與偏離時查 |
| e2e 埠與啟動瀏覽器 | `rulebook_e2e.md` | R19、R20(2026-11-19 wml550b 自 `rulebook_test.md` 逐字搬移) | 改 e2e 啟動輔助(`e2e-setup.mjs` 之 `startServer`、`e2ePorts.mjs`)、基準埠或埠位移、啟動瀏覽器(經 w-playwright,R20)時查 |
| 底圖與地形、羅盤圖標之深淺 | `rulebook_basemap.md` | R6、R7、R8、R9、R10、R22、R31、R34 | 改 `baseMapColorShade`、`useIconCompassRose` 時查 R34;改圖磚網址之組成(`{s}`、WMS 之 `layers`)時查 R31,改底圖之識別鍵(`baseMapKeys`)時查 R8;改 `basemapManager.mjs`、`defBaseMaps.mjs`、`defTerrainMap.mjs`、底圖/地形/疊加層欄位或其執行期變更之差異判斷(含僅 `name`、僅地形倍率之就地路徑)、來源標示(`attribution`、右下角該行與底部面板之讓位、`attrib-height` 事件)、`baseMaps` 之給法(空陣列、未給)時查 |
| 樣式檔之下載與恢復(`type` 為 `style` 之底圖) | `rulebook_basemap_style.md` | R22〈樣式檔之下載與恢復〉 | 改 `src/js/baseMapStyles.mjs`,或樣式檔、圖示之下載、再試、中止與恢復時查 |
| 疊加層 | `rulebook_overlay.md` | R14、R18 | 改疊加層 `opacity` 之預設與值域、`previewOverlayOpacity` 時查 |
| 底部資訊列、橫排之地圖資訊區 | `rulebook_attribution.md` | R24、R32 | 改 `opt.panelLabels.type`、四角容器 `.clsFit`、`panelCompass3d.text` 時查 R32;改 `CmpAttributionBar.vue`、`attributionItems.mjs`、`attributionLayout.mjs`、`cleanAttribution.mjs`、`opt.panelAttribution`、`baseMaps[i]` 之 `logo`／`attributionInline`／`attributionCollapsible`、`panelZoom` 之顏色時查;右下角之來源標示行與 `attrib-height` 之送出時機見 R22 |
| 位姿(`opt` 寫回與輸入正規化) | `rulebook_pose.md` | R12(含〈R12 實作後站點表〉)、R13 | 改 `opt.zoom`/`opt.center`/`opt.minZoom`/`opt.maxZoom`、`changeOpt` 位姿段、寫回(`writePose`、`holdWriteBack`、`holdCenter`、`panTarget`、`syncZoomFromMap`、`poseEcho.mjs` 等)、`configProcessor.computeBasicOpt`/`computeZoomRange`,或要新增任何元件改寫 `opt` 之欄位時查 |
| 縮放範圍 | `rulebook_zoom.md` | R11、〈破壞性/行為變更紀錄:圖台縮放範圍預設放寬〉 | 改 `opt.minZoom`/`opt.maxZoom`、圖台上下限之預設、`configProcessor.computeZoomRange` 時查 |
| `opt` 之監看與結構調整之重評條件 | `rulebook_optwatch.md` | R23、〈重評條件〉 | 改元件對 `opt` 之監看(`dataWatchs`、`created`、`mounted`)、`processSetsChange` 之快照、新增圖徵型別,或評估是否調整 `opt` 雙向同步結構時查 |
| 比例尺、彈窗、顯隱操作、繪圖環境遺失、資料圖層之追蹤與疊序 | `rulebook_display.md` | R15、R27、R28、R29、R30 | 改 `scaleBar.mjs`、比例尺顯示、`CmpPopupResizable.vue` 時查;改圖層面板之點選、`modifyItemsVisible`、`optSets.mjs` 時查 R28;改任何對地圖增修來源、圖層、圖片、投影之路徑,或 `webglcontextlost`／`style.load` 之處理時查 R29;改彈窗內容(`readPopupText`、`getPopupContent`、`hasPopupSlot`)時查 R27 第 10、11 點;改 `trackedLayerIds`、`trackedSourceIds`、`getTracked` 或底圖重繪後資料圖層之移回時查 R30 |
| 移動狀態、載入步驟 | `rulebook_movestate.md` | R16、R26 | 改 `moveState.mjs`、根節點 `state` 屬性、`readyState.mjs`、`loading` 屬性與事件、`load` 處理器與 `runStep` 時查 |
| 三維模型、地圖建不起來時之處理 | `rulebook_model.md` | R33 | 改 `src/js/model/`、`src/js/modelSets.mjs`、`src/js/layerOrder.mjs`(圖徵型別之清單與模型之位置)、`src/js/mapError.mjs` 與 `map-error` 事件、`opt.modelSets`／`modelSetsClick`／`modelEngine`／`maxPitch`／`antialias`、元件之 `pickModel`、`toolg/gDistRollupComps.mjs` 之引擎產物時查 |
| 設定與座標之檢測、設定之複製與寫回、等值線之使用端函數 | `rulebook_opts.md` | R21、R25、R35 | 改 `getColor`、`legendTextFormater`、`legendTextExtra` 之呼叫或其回傳之處置時查 R35;改任何讀座標之處(`latLng`、`latLngs`、等值線之剔除多邊形、`opt.center`、`panTo`、`popupPoint`、`popupFeatureById`);改或新增任何選項(`opt`、各 `*Set`、面板、公開方法引數)、`src/js/numOpts.mjs`、`src/js/copyOpt.mjs`、`src/js/iconImages.mjs`、叢集級數時查 |

分檔各於檔頭說明收錄範圍;新增規則時依上表類型放入對應分檔,並更新本索引(單一檔逾約 30 KB 再依類型拆分).
