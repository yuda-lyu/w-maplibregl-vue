# 規則帳本:設定之檢測、複製與寫回

收錄節:R21、R25、R35.索引見 `rulebook.md`.

## R21 設定之檢測(單一判定來源 `src/js/numOpts.mjs`)、複製與寫回(`src/js/copyOpt.mjs`)

- **要求**(依自有套件〈輸入參數之檢測機制〉):
  1. 選填數值以 wsemi `isenum`(整數以 `iseint`,配 `use`)判定,經 `getOptReader` 讀取(只讀自有屬性、每鍵每次呼叫只讀一次、讀取拋錯視為未給);有效之數字字串照收並轉為數字;`NaN`、`±Infinity`、`'Infinity'`、`'0x10'`、`'12abc'`、`''`、布林、`null`、陣列、物件與超出各鍵範圍者一律視為未給,取現行預設.預設值不變.
  2. 同一鍵在多處判定者收斂為同一支函數(元件正規化、`layerRenderers.mjs`、彈窗共用 `numOpts.mjs` 之讀取函數),不留兩份判準.點之外觀於正規化時判定一次並以 `keepPointDraws` 記下,繪製端以 `getPointDraws` 取用,不再讀點之各鍵(只有直接呼叫繪製函數而未經正規化者當場判定).
  3. 非一般物件(類別實例)之設定物件,其鍵視為未給(`getOptReader` 之語意).**點物件例外**:以 `{ ...pt }` 複本讀取(點為資料物件,且輸出本即該複本).故 `pointSets[i]` 為類別實例者 `size` 為 10,`terrainSource`、`hillshadeSource` 為類別實例者視為沒有 `url` 而不加入.六型集合為類別實例者,`getSetFields` 去除全部設定鍵(`SET_KEYS`),只留圖形資料(`points`、`latLngs`、`geojson`、`image`)與自訂欄位:不去除者攤平為一般物件後,其後之讀取又當成有給.**文件新增集合之設定鍵時,`SET_KEYS` 須一併增列.**
  4. 數值陣列與顏色陣列(尺寸、錨點、叢集各級)之任一元素無效或長度不符,**整個**視為未給,不逐元素補值:點之陣列無效即繼承點集合,點集合無效才取預設或自動計算.
  5. 同一次設定計算內,非數值之鍵(列舉、布林、文字、函數)亦經同一讀取器,不另以 `get`、`||` 讀取;列舉以 `rd.enum`,逐點讀取之 `type` 例外(每次呼叫重組說明文字,改以事先組好之文字經 `rd` 讀).
  6. 每點只建一個讀取器;圓點不讀圖標之鍵,圖標點不讀圓點之鍵(交給使用端之 `point` 仍帶四個圓點欄位:點有給其一者才判定,皆未給者直接取集合值).每個面板一次計算只建一個讀取器並往下傳,同一鍵不得經第二個讀取器再讀.
  7. **使用端之設定只經 `copyOpt` 進入元件**(Gitea #428 同輪,2026-12-27):結果同 lodash `cloneDeep`,惟讀取拋錯之鍵略去、陣列之該元素為 `undefined`,其餘照複製;不改寫原件.不得對使用端資料直接 `cloneDeep`、展開、`get`、以 `deep: true` 監看:任一存取器拋錯即使整份設定或該型資料失敗.監看以函數型監看加 `touchOpt`(走訪範圍同 Vue 之 `deep`,每次回傳新物件而使觸發時機相同).
  8. **寫回使用端設定只經 `writeOpt`**:寫不進者(凍結、只有 getter、setter 拋錯)回 `false` 而不拋錯,元件內部狀態照常更新.可寫回者只有位姿(`zoom`、`center`)、底圖之 `visible` 與 `opacity`、集合之 `visible`.
  9. **執行中由有效改為無效或刪去者,結果與一開始即未給相同**,不沿用前一值(含 `popupPosition`、`tooltipPosition`).
  10. **走訪使用端之圖徵資料一律記下已造訪之物件**(2026-12-29 ml1881,晚於 1.0.153):循環參照不拋錯,共用之物件只處理一次.現有四處:`copyOpt`、`touchOpt`、`isEqualOpt`(皆在 `copyOpt.mjs`)與元件之 `freezeCoordField`.不記者,循環參照使該型別全部不顯示;共用者逐處重算,每多一層共用耗時加倍(深度 20 逾 1 秒).
      - `isEqualOpt` 只用於比較圖徵資料之快照(`processSetsChange`、`pointSetsPrev`、`imageSetsPrev`、影像四至與網址);結果同 lodash `isEqual`,唯一不同為循環之圈數不同而逐層內容相同者可能視為相同.Map、Set 整個交回 `isEqual`(成員逐一試配,不能記為已比).
      - **刻意維持 `isEqual`**:各面板、底圖、地形之設定,`panelsOrder`、`center`、`iconSize`、多邊形之 `lls`(固定長度或至多四層之陣列),`CmpAttributionBar.vue` 自組之清單.皆非使用端可任意巢狀之圖徵資料.
  11. **`panelLabels.useItems` 只收 `LABEL_ITEMS`**(`lng`、`lat`、`zoom`;2026-12-29):其餘略過,順序與重複照所給;有略過者於 `opt.debug` 或 `panelLabels.debug` 時提示.以外來字串當鍵讀取設定物件者(`panelLabels[u]`)須先如此過濾.
- **範圍**:

| 鍵 | 範圍 | 無效時 |
|---|---|---|
| `opt.zoom` | 有效數字(不夾,超出範圍由地圖拉入,R11/R12) | 6 |
| `opt.minZoom`、`opt.maxZoom` | 有效數字,夾 0~24(R11,文件載明) | 預設 0／22 |
| `opt.clusterPointsRadius` | 大於 0 | 50 |
| `opt.clusterPointsMaxZoom` | 0~24(超出不夾) | 14 |
| `opt.clusterPointsLevelNum` | 整數 1~16(`CLUSTER_LEVEL_NUM_MAX`) | 3 |
| `opt.clusterPointsLevelValues` | 級數減 1 個有限數,嚴格遞增 | 整個取預設 `[10,100]`(級數多者逐級乘 10) |
| `opt.clusterPointsLevelRadius`、`clusterPointsLevelLineWidths`、`clusterPointsLevelTextSizes` | 級數個大於等於 0 之數 | 整個取預設 `[10,15,20]`(逐級加 5)、`[2,2,2]`、`[12,12,12]` |
| `opt.clusterPointsLevelFillColors`、`clusterPointsLevelLineColors`、`clusterPointsLevelTextColors` | 級數個有內容之字串(不檢測是否可解析,見下) | 整個取預設 |
| 面板 `width`、`maxWidth`、`height`、`maxHeight`;`popupResize` 四尺寸;羅盤 `size` | 大於等於 0 | 預設(面板尺寸無預設者不寫樣式) |
| `baseMaps[i].opacity`、`imageSets[i].opacity` | 有效數字,夾 0~1(文件載明) | 底圖依型別、影像 1 |
| `baseMaps[i].maxzoom`、`minzoom`、地形與陰影之 `maxzoom` | 大於等於 0(R6) | 不寫入 source |
| 地形與陰影之 `tileSize` | 大於等於 16(引擎於建立來源時對較小者拋錯) | 256 |
| 地形 `exaggeration` | 大於等於 0 | 1.5 |
| `hillshadeExaggeration` | 0~1 | 0.5 |
| `*Sets[i].order` | 任意有限數 | `null` |
| `*Sets[i].lineWidth`、`lineWidthHover` | 大於等於 0 | 點 1、線/面/geojson 3、等值線 1、hover 3 |
| `pointSets[i].size` | 大於等於 0 | 10 |
| `pointSets[i].points[j].size`、`lineWidth` | 大於 0 才覆蓋 | 繼承點集合(0 亦繼承,沿用既有) |
| `iconSize`(點集合與點) | 恰 2 個大於 0 之數;登錄時四捨五入為整數(至少 1),位移與彈窗位置以同一整數算 | 點繼承集合,集合 `[25,41]` |
| `iconAnchor`(點集合與點) | 恰 2 個有限數,可為負值與 0 | 點繼承集合,集合未給者顯示預設圖標(`[24,40]`) |
| `popupAnchor`、`tooltipAnchor`(點集合與點)、`createDirectionalPopup` 之 `anchorOffset` | 2 個以上之元素,前 2 個為有限數,可為負值與 0,只用前 2 個 | 點繼承集合,集合未給者依所繪圖形計算;`anchorOffset` 為 `[0,0]` |
| `contourSets[i].fillOpacity`、`fillOpacityHover` | 0~1(超出不夾) | 0.2／0.5 |
| `contourSets[i].legendNumDig` | 整數 0~100 | `null`(不取位) |
| `contourSets[i].gradient` | 各鍵為 0~1 之數字字串,各色可解析且涵蓋 0 與 1 兩端(非數字之鍵會被內插函數當成 0,使其餘各級之顏色改變) | 整組用預設色並 `console.warn` 一則 |
| `baseMaps[i].visible`、各集合之 `visible`、`popupResize.resizable` | 布林 | 底圖與 `resizable` 為 `false`,集合為該型之預設 |
| `baseMaps[i].colorFillExtrusion`、`terrainSource` 與 `hillshadeSource` 之 `url`、各集合之顏色 | 有內容之字串(只含空白者無效) | 圖磚之 `colour` 屬性、不加入、該型之預設 |
| `panelAttribution.showMs` | > 0 且 ≤ 2147483647(`TIMER_MAX`) | 5000 |
| `panelAttribution.height` | ≥ 16 | 28 |
| `panelAttribution.maxWidth`、`maxHeight` | > 0 | 300、240 |
| `baseMaps[i].logo.width`、`logo.height` | > 0,**必要值** | 該標誌不列 |
| 影像四至(`lngMin`、`lngMax`、`latMin`、`latMax`) | **必要值**,有效數字 | 略過該影像並 `console.warn` 固定詞彙(不含傳入值) |
| `setOverlayOpacity`／`previewOverlayOpacity` 之 `val` | 0~1(不夾) | 回 `false`、不改任何資料 |
| 圖徵 id 之索引尾段(`polylineSet-<n>`) | 非負整數 | 視為找不到 |

- **叢集級數上限 16 之依據**:①MapLibre `step` 表達式要求門檻嚴格遞增,預設門檻逐級乘 10(10、100…),16 級之末門檻 10^15 仍為可精確表示之整數(10^16 > 2^53);②符號分級超過約 9~12 級即難以目視分辨.16 級時 `computeClusterOpts` 於 50 ms 內回傳(`test/unit-numOpts.test.mjs` 之 levelNum 案).
- **顏色只檢測是否為有內容之字串**:引擎未公開其顏色判定,wsemi 之顏色解析與引擎接受範圍不同(`#ffff`、`rgb(1 2 3 / 50%)`、`hsl(120deg 50% 50%)` 只有引擎收;`#ab`、`rgb 255 0 0` 只有 wsemi 收),以之判定會擋掉有效顏色.不可解析者由引擎處置:叢集之顏色使該叢集圖層不加入,圖徵之顏色繪為黑色,兩者皆於 console 有引擎之警告(README、JSDoc 已載).等值線之 `gradient` 由 wsemi 內插,故以 wsemi 判定.
- **圖片之識別鍵**:點自給圖片者 `point-icon-pt-<kid>-<kpt>`,用集合之圖片與尺寸者 `point-icon-ps-<kid>`,用集合之圖片而自給尺寸者 `point-icon-psz-<寬>x<高>-<kid>`;同一鍵每輪只登錄一次.同一圖片之不同尺寸不得共用一鍵,否則後登錄者蓋掉前者.
- **圖片之回收**(`src/js/iconImages.mjs`):地圖上之圖標圖片只留現行有點使用者.
  1. 各集合所用之鍵記於 `store.pointIconKeys`(以 `kid` 分組);預設圖標之鍵為各組共用,**移除前一律先查其他組是否仍使用**(`releaseIcons`).
  2. 集合移除者立即移除;集合仍在而改用他鍵者,等地圖 `idle` 才移除:引擎於移除圖片時重新處理仍引用它之舊圖磚,立即移除會報找不到圖片且圖標閃失.
  3. 移除時一併清除「最新意圖」,載入中者完成後即不登錄;同鍵其後再登錄者重新載入.
  4. **刻意不移除**:隱藏中之集合保留其圖片,再顯示時不重新載入.
  5. **同一鍵只保留最新一筆等待中之載入**(`pend`;2026-12-29 ml1881,晚於 1.0.153):內容(來源與尺寸)相同者共用該筆之 Promise;不同者取代前一筆並中止其下載,前一筆之結果不登錄,其 Promise 於該次載入結束時照常完成.圖片連續更換時,等待中之筆數因此不增加.
- **更新次序**:繪製之序號 `store.pointSeq` 於整張圖台遞增,不因集合移除而重來;各組重來者,移除後以同一 `key` 加回時,移除前仍在載入之舊輪會被當成現行者而覆寫新內容.
- **盤點**(五條皆須跑;3～5 之範圍皆為 `-- src/components src/js ':!src/js/maplibreWorkerInline.mjs'`):
  1. `git grep -nE --untracked "isnum|cdbl\b|cint\b|isNumber\(|parseInt\(|parseFloat\(" -- src ':!src/js/maplibreWorkerInline.mjs' ':!src/App*'`.現有命中皆**刻意不套**,理由:
     - `WMaplibreglVue.vue`:`setKey` 之 `pointSets.<n>`(元件自產).
     - `layerRenderers.mjs`:`fastRingGroupToPolygons` 內之防線與 `tryBuildPolygonGeometryFast` 之層數判定(退回慢管線之判準,收到者已是 `readLatLngs` 之結果)、`renderPolylineSets` 對已轉換座標之層數判定、feature 屬性索引、`iconOffsets` 之鍵.
     - `layerVisibility.mjs` 之 `order`:讀自已正規化之集合.
     - `moveState.mjs`、`scaleBar.mjs`:內部值與測試注入(2026-12-22 審計判定不改).
  2. `git grep -nE --untracked "'size'|iconSize|iconAnchor|popupAnchor|tooltipAnchor|anchorOffset|tileSize|clusterPointsLevel" -- src/js src/components ':!src/js/maplibreWorkerInline.mjs'`.程式碼之命中:
     - **已套**(經 `numOpts.mjs` 之讀取函數):`configProcessor.mjs` 之叢集八鍵與羅盤 `size` 二處;`basemapManager.mjs` `getDemSourceSpec`(地形與陰影共用);`layerRenderers.mjs` `renderPointSets`(所用之 `iconSize`、`iconAnchor` 皆為 `readPointIcon` 之結果或內建預設圖標);`popupManager.mjs` `createDirectionalPopup` 入口(其後與 `_dirMeta` 皆為轉換後之值);`WMaplibreglVue.vue` 之 `getPointAnchor` 二處.
     - **刻意不套**:`basemapManager.mjs` `applyBaseMaps` 與 `defTerrainMap.mjs` 之 `tileSize: 256`(程式常數,底圖之 `tileSize` 不開放設定).
     - 其餘命中為 JSDoc 與註解.
  3. `git grep -nE --untracked "(copyOpt|touchOpt|listOpt|readOptItem|writeOpt)\("`:去除 `copyOpt.mjs` 自身後為 28 列(2026-12-29 實跑;`optSets.mjs` 1 列同時含 `readOptItem` 與 `listOpt`,故下列各項合計 29).
     - `copyOpt` 17 列:`WMaplibreglVue.vue` 5(`resizeModes`、`center` 之比對、`panelsOrder`、六型集合共用之 `processSetsChange`、`popupPoint` 所給之點)、`configProcessor.mjs` 11(底圖條目、底圖面板與其他七面板、內建地形、叢集各陣列)、`publicApi.mjs` 1(`needLatLng`:平移之座標與 `funLatLng` 之回傳值).
     - `touchOpt` 2(設定、圖徵資料各一);`listOpt` 4(底圖清單、`inlineKinds`、`optSets.mjs` 之集合清單 2);`readOptItem` 2(集合顯隱之寫回對象、`findOptSet`);`writeOpt` 4(位姿 1、底圖 `visible`、`opacity`、集合 `visible`).
     - `git grep -nE --untracked "isEqualOpt\("`:去除定義後 4 列(第 10 點).
  4. `git grep -nE --untracked "cloneDeep\(|deep: true|JSON\.parse\("`:16 列,**對使用端資料者 0**.`WMaplibreglVue.vue` 12(元件內各面板、底圖、地形之快照)、`basemapManager.mjs` 2(樣式檔之圖層、識別鍵自組之文字)、`layerVisibility.mjs` 1(元件自組之清單)、`copyOpt.mjs` 1(`Date`、`Map` 等交 lodash).
  5. `git grep -nE --untracked "(vo|this)\.opt\b" -- src/components`:每一列皆須為 `optReader(…)`、`writeOpt(…)`、`readClick(…)`,或把整個 `opt` 交給 `createMap`、`computeXxx`、`isOptBaseMapsChanged`(其內皆自建讀取器);唯一例外為設定監看之 `Object.keys(vo.opt || {})`(只列鍵名).
     - **刻意不套**:圖形資料(`points` 之座標、`latLngs`、`geojson`、`image`)於複製後以 `get` 讀取(已是元件自己之副本);公開方法之引數 `obj`、`opt` 本身由呼叫端當場給定,其存取器拋錯即拋給呼叫端.
- **回呼與插槽所得集合物件之 `order`、`lineWidth`**:六型皆為採用值(點集合之 `lineWidth` 自 1.0.149 之後);其餘鍵維持使用端所給者.
- **座標之有效性**(`latLng`、`latLngs`、`center`)見 R25.
- **未套之同類**(未改):`contourSets[i].thresholds` 之元素.
- **測試**:`test/unit-numOpts.test.mjs`、`test/unit-componentNums.test.mjs`(共用案集 `test/tools/numCases.mjs`;陣列鍵以 `badArrays` 對每一元素位置各放一次無效值)、`test/e2e-numopts.test.mjs` E2E-N1~N9(真地圖:影像略過、`setOverlayOpacity`、改 `opt`、圓點半徑、叢集半徑、地形 `tileSize`、彈窗位移、圖標尺寸;N5~N9 皆含「初始設定與其後改 `opt` 結果相同」;N10 圖片之回收;N11 設定內有讀取拋錯之鍵).複製、走訪、寫回與其於元件之效果見 `test/unit-copyOpt.test.mjs`(第 7～10 點,以真實掛載驗存取器拋錯、整份凍結、不改寫原件、類別實例、循環與共用;`isEqualOpt` 與 `isEqual` 逐對比對),第 11 點見 `unit-numOpts`,圖片之回收與更新次序見 `test/unit-pointIcons.test.mjs`(載入完成之先後由測試指定).

## R25 座標之單一判定(`numOpts.mjs` 之 `readLatLng`、`readLatLngs`)

- **要求**(2026-12-27,晚於 1.0.149):
  1. 全套件讀座標一律經此二函數,不另寫判準.`readLatLng(v)`:陣列之前 2 個元素皆為有效數字(`isenum`,數字字串照收並轉為數字)、緯度在 ±90 內、經度不限(跨換日線者合法);其後之元素忽略.有效者回兩個數字之新陣列,無效者回 `null`.先判定後轉換(`Number(null)`、`Number('')` 為 0,先轉換即畫在赤道).
  2. `readLatLngs(v, kind)`:2~4 層座標轉為數字之新陣列,**層數不變**.層數逐層取第一個有內容之陣列子元素判定,不以「第一個值是否為數字」判定(字串與 `null` 因此判錯層).
     - 無資料(未給、非陣列、只由空陣列構成)回 `[]`:不畫、不警告.
     - 無效回 `null`:層數不足 2 或超過 4、任一頂點無效、頂點層混入非陣列或空陣列、多邊形任一環不足 3 點(首尾同點者尾點不計).
     - 線、環以上各層之空陣列略去,其餘照繪.折線 4 層者只取第一個有內容之多折線,其餘不讀不判.
  3. **等值線之三個多邊形鍵須保留原層數**:3 層在此為多個獨立多邊形,補成 4 層會變成含洞之面.
  4. 轉換後之值只供繪製與計算,**不寫回 `opt` 與集合**:回呼與插槽收到者仍為使用端所給之內容.`opt.center` 於地圖移動後寫回數字(R12).
  5. 只略過無效之那一組(點為那一點),其餘照繪;由有效改為無效者,該組舊圖形與圖例同時消失.警告只含索引與鍵名,不含傳入值.
- **站點與無效之處置**:

| 站點 | 無效時 |
|---|---|
| `renderPointSets`(圓點、圖標、叢集同一處) | 略過該點,每組每次繪製合計警告一次;未給(`undefined`、`null`、`[]`)者靜默.只被略過之點使用之圖片不登錄 |
| `renderPolylineSets` | 略過該組並警告 |
| `renderPolygonSets`(`readPolygonGeometry`) | 同上;頂點皆有效而構不成面(重複點、折返、兩環相同)者由逐組之 `try/catch` 接住,亦同.幾何快取仍以使用端所給之 `latLngs` 為鍵,命中者不再判定 |
| `renderContourSets`(`buildContourSet`)之三鍵 | 略過該組、清空其 `legend` 並警告,且不列入 `store.contourBands`(每輪以本輪所繪之組重建,消失、隱藏、清空者即不留);`calcContours` 回 `{ err }`、其使用端函數之回傳無效與拋錯見 R35 |
| `computeBasicOpt` 之 `center`(另要求長度恰為 2) | 用預設,不警告 |
| `calcPanToCenter`、`getMapObject().panTo`(`needLatLng`) | 拋錯,拋錯前不移動地圖 |
| `popupPoint` | 回 `null`,不開彈窗、不改 `activePoint` |
| `calcPolylineCenter`、`calcPolygonCenter`(`popupFeatureById`) | 回 `null`,不開彈窗.頂點皆有效而構不成面者仍可能有中心(只求重心,不檢查能否成面) |

- **公開方法失敗之表達**(同一套件之同一層一致):

| 方法 | 失敗時 | 理由 |
|---|---|---|
| `panTo`、`centerTo`、`getMapObject().panTo` | 拋 `invalid latLng: must be an array of a latitude between -90 and 90 and a longitude` | 座標為位置參數之必要值而方法無回傳值,回 `null`、`false` 使用端無從得知;maplibre 同名方法本即拋錯 |
| `popupPoint`、`popupFeatureById` | 回 `null` | 以回傳值表示結果 |
| `setOverlayOpacity`、`previewOverlayOpacity` | 回 `false` | 同上 |

  - 順序:地圖未建立即返回(座標無效亦不拋錯)→ 檢查座標 → 讀比率、算偏移 → 偏移後之緯度夾至 ±90 → 呼叫 `funLatLng` → 檢查其回傳值 → 移動.只夾本套件自己算出之偏移;使用端所給與 `funLatLng` 回傳者超出 ±90 一律拋錯.
  - 姊妹套件 `w-leaflet-vue` 之錯誤訊息與判定相同,惟先檢查座標再看地圖是否已建立,只影響地圖建立前之呼叫;各沿原有順序.
- **盤點**:`git grep -nE --untracked "latLng|\[ll\[1\]|isNumber\(|polygons?(Clip|Contain)" -- src/js src/components ':!src/js/maplibreWorkerInline.mjs' ':!src/js/defBaseMaps.mjs'`,讀使用端座標者皆須經上表之站點;`git grep -nE --untracked "readLatLngs?\(" -- src` → 12 列:定義 2、`readLatLngs` 之內部呼叫 1、使用 9(`readLatLng` 4:點、`popupPoint`、`center`、`needLatLng`;`readLatLngs` 5:折線、多邊形、等值線、兩支中心).
  - **刻意不套**:`fastRingGroupToPolygons` 之 `isNumber`、`isFinite`(退回慢管線之判準);GeoJSON 之幾何(`[經度, 緯度]`,由 w-gis 與引擎處置);影像四至(R21);等值線之 `points`(`calcContours` 自行清除無效點);`calcContours` 之輸出、地圖事件之座標(引擎所給).
- **代價**:每個頂點多一次判定與一個小陣列.20 萬頂點之折線每次繪製約多 5 ms(3 → 8);30 萬頂點之多邊形首繪約多 4～7 ms(約 30 → 35),幾何快取命中之重繪不變;5 萬點無可辨之差異.
- **測試**:`unit-coords`(判定、四型繪製、平移、彈窗與中心)、`unit-optWatch`(字串 `center` 只平移一次)、`unit-zoomRange` U30、`unit-numOpts`;`e2e-numopts` E2E-N12~N14.

## R35 等值線之使用端函數

- **要求**(2027-01-02,晚於 1.0.159;同類套件 `w-leaflet-vue` 之規則相同):函數回傳無效或拋錯者,只有該函數所決定之那一項用預設,該組與其他組照繪.

| 函數 | 回傳無效 | 拋錯 |
|---|---|---|
| `getColor` | 不是字串,或為空字串、只含空白者:該色帶用由 `gradient` 所得之顏色,不警告 | 同左,並警告 |
| `legendTextFormater` | `low`、`up`、`delimiter` 不是字串或有限數者:該欄用原文字,不警告 | 三欄皆用原文字,並警告 |
| `legendTextExtra` | 不是字串或有限數者:空字串,不警告 | 空字串,並警告 |

  1. 有效之回傳原樣採用:顏色不去除頭尾空白,也不檢查引擎能否解析(R21).空白之判定只在 `numOpts.mjs` 之 `isText`,圖例文字之判定只在 `isLegendText`.
  2. **警告**:每組每函數一則 `contourSets[i].<函數> 拋錯, <所用之預設>`,並附該輪第一個錯誤.重繪時持續拋錯者不重複;其後不再拋錯又拋錯者再警告.記錄在 `getSetsStore(map).contourThrows`,各圖台各自計.
  3. 拋出之值不限 `Error`(含 `undefined`、`null`),以「有無拋出」判定,不以值之真假判定.
  4. 圖例兩函數以所屬之集合為 `this` 呼叫(`contourSet[key](…)`).
  5. 函數改動所收到之色帶而使其無從處理者(如清除 `range`),略過該組並警告,他組照繪.
- **why**:一個色帶之文字算不出來,不應使整組等值線從地圖上消失.
- **站點全集**:`layerRenderers.mjs` 之 `getContourColor`(1 處)、`buildContourLegend`(`callFun`,2 處)、`warnContourThrows`(警告).
- **盤點**:`git grep -nE --untracked "funGetColor\(|callFun\(|warnContourThrows\(" -- src/js/layerRenderers.mjs` → 5 列(`funGetColor` 1、`callFun` 2、`warnContourThrows` 之定義與呼叫各 1).
- **不在此限**:回傳 Promise 之函數視為回傳無效,其後之失敗由使用端處理;`modifyItemsVisible`、`funLatLng` 由使用端呼叫之方法執行,拋錯即拋給呼叫端.
- **測試**:`unit-contourFuns`(回傳值、拋錯、部分色帶拋錯、非 `Error` 之值、重繪時之警告、各組與各圖台各自計、`this`);示範頁之畫面見 `e2e-runtime`.
