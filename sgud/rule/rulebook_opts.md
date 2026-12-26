# 規則帳本:數值設定之檢測

收錄節:R21.索引見 `rulebook.md`.

## R21 數值設定之檢測(單一判定來源 `src/js/numOpts.mjs`)

- **要求**(依自有套件〈輸入參數之檢測機制〉):
  1. 選填數值以 wsemi `isenum`(整數以 `iseint`,配 `use`)判定,經 `getOptReader` 讀取(只讀自有屬性、每鍵每次呼叫只讀一次、讀取拋錯視為未給);有效之數字字串照收並轉為數字;`NaN`、`±Infinity`、`'Infinity'`、`'0x10'`、`'12abc'`、`''`、布林、`null`、陣列、物件與超出各鍵範圍者一律視為未給,取現行預設.預設值不變.
  2. 同一鍵在多處判定者收斂為同一支函數(元件正規化與 `layerRenderers.mjs` 共用 `numOpts.mjs` 之讀取函數),不留兩份判準.
  3. 非一般物件(類別實例)之設定物件,其鍵視為未給(`getOptReader` 之語意).**點物件例外**:以 `{ ...pt }` 複本讀取(點為資料物件,且輸出本即該複本).
- **範圍**:

| 鍵 | 範圍 | 無效時 |
|---|---|---|
| `opt.zoom` | 有效數字(不夾,超出範圍由地圖拉入,R11/R12) | 6 |
| `opt.minZoom`、`opt.maxZoom` | 有效數字,夾 0~24(R11,文件載明) | 預設 0／22 |
| `opt.clusterPointsRadius` | 大於 0 | 50 |
| `opt.clusterPointsMaxZoom` | 0~24(超出不夾) | 14 |
| `opt.clusterPointsLevelNum` | 整數 1~16(`CLUSTER_LEVEL_NUM_MAX`) | 3 |
| 面板 `width`、`maxWidth`、`height`、`maxHeight`;`popupResize` 四尺寸;羅盤 `size` | 大於等於 0 | 預設(面板尺寸無預設者不寫樣式) |
| `baseMaps[i].opacity`、`imageSets[i].opacity` | 有效數字,夾 0~1(文件載明) | 底圖依型別、影像 1 |
| `baseMaps[i].maxzoom`、`minzoom`、地形與陰影之 `maxzoom` | 大於等於 0(R6) | 不寫入 source |
| 地形 `exaggeration` | 大於等於 0 | 1.5 |
| `hillshadeExaggeration` | 0~1 | 0.5 |
| `*Sets[i].order` | 任意有限數 | `null` |
| `*Sets[i].lineWidth`、`lineWidthHover` | 大於等於 0 | 點 1、線/面/geojson 3、等值線 1、hover 3 |
| `pointSets[i].points[j].lineWidth` | 大於 0 才覆蓋 | 繼承點集合(0 亦繼承,沿用既有) |
| `contourSets[i].fillOpacity`、`fillOpacityHover` | 0~1(超出不夾) | 0.2／0.5 |
| `contourSets[i].legendNumDig` | 整數 0~100 | `null`(不取位) |
| `panelAttribution.showMs` | > 0 且 ≤ 2147483647(`TIMER_MAX`) | 5000 |
| `panelAttribution.height` | ≥ 16 | 28 |
| `panelAttribution.maxWidth`、`maxHeight` | > 0 | 300、240 |
| `baseMaps[i].logo.width`、`logo.height` | > 0,**必要值** | 該標誌不列 |
| 影像四至(`lngMin`、`lngMax`、`latMin`、`latMax`) | **必要值**,有效數字 | 略過該影像並 `console.warn` 固定詞彙(不含傳入值) |
| `setOverlayOpacity`／`previewOverlayOpacity` 之 `val` | 0~1(不夾) | 回 `false`、不改任何資料 |
| 圖徵 id 之索引尾段(`polylineSet-<n>`) | 非負整數 | 視為找不到 |

- **叢集級數上限 16 之依據**:①MapLibre `step` 表達式要求門檻嚴格遞增,預設門檻逐級乘 10(10、100…),16 級之末門檻 10^15 仍為可精確表示之整數(10^16 > 2^53);②符號分級超過約 9~12 級即難以目視分辨.16 級時 `computeClusterOpts` 於 50 ms 內回傳(`test/unit-numOpts.test.mjs` 之 levelNum 案).
- **盤點**:`git grep -nE --untracked "isnum|cdbl\b|cint\b|isNumber\(|parseInt\(|parseFloat\(" -- src ':!src/js/maplibreWorkerInline.mjs' ':!src/App*'`.現有命中皆**刻意不套**,理由:
  - `WMaplibreglVue.vue`:`_defPopupAnchorY`／`_defTooltipAnchorY`(元件自寫之 feature 屬性)、`setKey` 之 `pointSets.<n>`(元件自產).
  - `configProcessor.mjs` `isValidCenter`(現行已要求有限數且緯度 ±90).
  - `layerRenderers.mjs`:座標陣列之結構判定與座標有效性(`isNumber && isFinite`)、feature 屬性索引、`iconOffsets` 之鍵.
  - `layerVisibility.mjs` 之 `order`:讀自已正規化之集合.
  - `moveState.mjs`、`scaleBar.mjs`:內部值與測試注入(2026-12-22 審計判定不改).
- **未套之同類**(2026-12-22 列入待裁示,未改):`pointSets[i].size`、點 `size`(圓半徑)、`iconSize`、`iconAnchor`、`popupAnchor`、`tooltipAnchor`、地形來源之 `tileSize`(`|| 256`)、叢集各級陣列之元素值.
- **測試**:`test/unit-numOpts.test.mjs`、`test/unit-componentNums.test.mjs`(共用案集 `test/tools/numCases.mjs`)、`test/e2e-numopts.test.mjs` E2E-N1~N4(真地圖:影像略過、`setOverlayOpacity`、改 `opt`).
