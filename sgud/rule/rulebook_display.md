# 規則帳本(比例尺、彈窗、顯隱操作、繪圖環境遺失、資料圖層之追蹤與疊序)

本檔為 `sgud/rule/rulebook.md` 之分檔(2026-11-06 依全域設定 sgud 過長整理):比例尺色條與文字.節號、標題與內容與拆分前一致,只搬移;索引與盤點指令說明見 `rulebook.md`.

本檔於 2026-12-30 續拆為 `rulebook_display.md`(本檔)、`rulebook_movestate.md`(只搬移,標題與內容不變);各條所在之檔見 `rulebook.md` 之索引,或以條號 Grep 本資料夾.

## R15 比例尺:色條依整齊距離換算、文字恆與色條相符,且距離對應 maplibre 512px 世界(獨立於 R11–R13)

- **要求**:
  1. **距離以實測為準**(2026-12-30 ml1903,晚於 1.0.154):`measureRow(map, width)` 於畫面中心列、以中心為中點取 `width` px,分 4 小段以 `map.unproject` 取經緯度、以引擎之 `distanceTo`(大圓距離)求長後相加.先量 80px 定整齊距離,再以所得之寬量一次修正色條.分段相加者,墨卡托於低層級高緯度時兩端直取大圓會比沿緯線者短(層級 1 緯度 59.5 之 80px 為 0.9925 倍).**回 `null` 而改用公式者**:端點落在地球之外(`unproject` 改回地平線上之點,再 `project` 不在原處)、地圖未就緒或拋錯、**地形開啟而層級 5 以上**(其時 `unproject` 取地形表面之點,傾斜 60 度時偏長達 7%;而該層級起,投影所生之差已小於 0.05%,其餘約 0.11% 出自地球半徑之取值).
     公式之**每像素公尺**須對應 maplibre 的 **512px 世界**(zoom 0 = 512px):`40075016.686 / 512 = 78271.51696`(m/px,赤道,zoom 0),`mpp = 78271.51696 × cos(緯度) / 2^zoom`.不得再用 256px 世界之 `156543.03392`(2026-10-16).
  2. **色條寬不固定**(2026-11-04,Gitea #71):取色條上限寬 80px 內**最大之整齊距離**(1、2、3、5 × 10^n 公尺,同 maplibre 內建 `ScaleControl` 之 `getRoundNum` 慣例),色條寬 = 距離 / mpp,恆落在 **(40, 80] px**(相鄰整齊距離之比 ≤ 2);文字即為色條所示之距離,不再以 `Math.round` 取整.
  3. **色條 `box-sizing:border-box`、外高維持 5px**:實寬(含 1px 邊框)即為算出之寬度(修前 content-box 實寬 82px,使文字與實際距離再差 2.5%;若 `border-box` 而 `height:3px` 則外高變 3px,屬樣式改變,故 `height:5px`).
  4. **文字格式**:≥1000 m 以 `N km`(N 必為 ≥1 之整數),其餘以 `N m`(N < 1000);< 1 m 以固定小數位表示(`0.5 m`),不出現科學記號;不得出現 `0.5 km`、`1000 m` 等不一致之表達.
  5. **輸入**:緯度 0 為有效值;非有限數字(含 `NaN`、`Infinity`、字串、`null`、`undefined`)或超出 ±90 回退預設 23.5(同 R12 對 `center` 之規則);`cos(緯度)` 夾下限 1e-6(≈ ±89.99994°,免緯度 ±90 時每像素公尺趨近 0);層級非有限回退 7(同元件 data 預設)、夾在 [-10, 40](免 `2^zoom` 溢位).
  6. **實作位置**:`src/js/scaleBar.mjs` 之 `computeScaleBar(lat, zoom, measure)`(回傳 `{ meters, width, text }`)、`measureRow(map, width)` 與 `niceDistance(max)`;元件以 computed `scaleBar` 取用.**更新時機**:沿用 `currentCenter`(移動停下、投影過場結束)與 `currentZoom`(縮放停下),另加 `projectionTick`(切換投影之次數,中心與層級不變時亦重算);不在每次 `move` 重算,故不增加 Vue 重繪.地圖仍在移動而尚未到達 `currentCenter`、`currentZoom` 所述之位姿者不量,用公式.`panelScale.show/position`、`getPanelOrder`、面板樣式、對外 `opt` 皆不變(不新增 `opt`).
- **決定(是否改用 maplibre 內建 `ScaleControl`,2026-11-04)**:不改用,維持自製面板.查證:內建控制項為 `map.addControl` 掛入 maplibre 自己的四角容器(`.maplibregl-ctrl-*`),不經本元件的 `panelScale.position` 與 `getPanelOrder` 排序,無法與其他面板同角依 `order` 排列;其樣式(`maplibre-gl.css`:白底 75%、`#333` 字與邊框)與本元件深色玻璃面板(`rgba(0,0,0,0.6)`、白字)不同;文字帶不斷行空白(`scale_control.ts:142` 之 ` `),使用端以 `^\d+ (km|m)$` 比對者會失配;`maxWidth` 以 `getRoundNum` 取整後色條寬可超過 `maxWidth`(`scale_control.ts:140-141` 之 `ratio = 距離/上限距離` 可 > 1,例 0.37 m → 0.4 m 使 80px 變 86px).以上讀碼與讀 CSS 所得,未實跑內建控制項.故不能同時滿足位置、排序與樣式,依任務指示採自製 `computeScaleBar`.內建控制項以 `map.unproject` 實測,故在 globe 低層級較準(2026-12-30 起本元件亦以實測為準,見〈要求〉第 1 點).
- **why**:①(2026-10-16)`156543.03392` 為 256px 世界之常數(Leaflet 慣例),本套件自 Leaflet 移植後未換算,比例尺文字為實際距離之 **2 倍**(實測 80px 之真實地面距離:zoom 10/緯度 0° 為 6111 m 而顯示 `12 km`;zoom 16/緯度 25° 為 86.3 m 而顯示 `173 m`;顯示/實際 = 1.96~2.17;以 `unproject` 兩點 `distanceTo` 量測).②(2026-11-04,Gitea #71)修常數後文字仍以 `Math.round` 取整、色條固定寬(含邊框實寬 82px),兩者不相符:1.0.66 實測(以 `unproject` 量色條實寬兩點之 `distanceTo`)緯度 0 zoom 12 顯示 `2 km` 而色條實為 1565.2 m(比值 1.278)、緯度 24.7 zoom 12 顯示 `1 km` 而實為 1422.0 m(0.703)、緯度 0 zoom 10 顯示 `6 km` 而實為 6260.8 m(0.958);比例尺是使用者量距離之工具,此差異畫面上無從察覺.①②皆為「畫面數字變動」(見 C13).
- **盤點**:`git grep -nE --untracked "156543|78271" -- src ':!src/js/maplibreWorkerInline.mjs'` → 命中 3 行皆在 `src/js/scaleBar.mjs`:運算用 `78271.51696` 1 處(`computeScaleBar`)、說明註解 2 處(提及 512px 世界之換算與舊常數 `156543.03392` 以記錄成因,非運算).`git grep -nE --untracked "scaleText|Math\.round\(d" -- src ':!src/js/maplibreWorkerInline.mjs'` → 應無命中(舊 `scaleText` computed 已移除).
- **限制**:
  - 地球投影層級 0 時,離中心愈遠每像素之距離愈長(緯度 0 之 80px 為中心處之 1.058 倍):文字為色條兩端之距離,色條之一半不等於距離之一半.
  - 地形開啟而層級 5 以上者為公式值,不計地形起伏與傾斜.
  - 公式取赤道周長換算而 `distanceTo` 取地球半徑 6371008.8 m,系統差約 0.11%;整齊距離恰在取捨邊界者,文字可能與公式時代差一級(例:原 `50 m` 而 80px 恰為 50 m 上下).
  - 色條寬隨縮放變動(40~80px 內),面板寬度隨之變動:面板貼右角時左緣移動、右緣錨點與高度(19px)不變.
  - 層級 ≥ 23 或緯度極高時文字為小數公尺(如 `0.5 m`、`0.0005 m`),緯度 ±90 內 `cos` 夾下限 1e-6 時文字為極小數字(僅為免溢位,實際地圖不會用到).
- **測試**:
  - `test/unit-scaleBar.test.mjs`:U56(6 緯度 × 層級 0~24 每 0.25 級共 582 組:色條寬 = 距離/mpp、(40, 80] px、整齊值、為 80px 內最大者)、U57(各整齊值之文字與單位、不出現 `0.5 km`/`1000 m`/科學記號)、U58(緯度 0 有效、非數字/超界回退 23.5、南北對稱)、U59(`niceDistance` 恰為 10^k 與 2、3、5 × 10^k 邊界)、U60(緯度 ±90、層級極大極小、非數字)、U61(`Math.log10` 偏小時仍正確,以 `Math.log(x)/Math.LN10` 暫代).
    2026-12-30 增 U93(量測函數:中心列、端點不在地球上、拋錯、地形開啟之各層級)、U94(第二次量得較短者色條仍不逾 80px)、U95(4 小段相加)、U96(量不到者與公式相同)、U97(元件:中心、層級更新與只切換投影時重算,移動中尚未到達所設位姿者用公式)、U98(元件:建立地圖前用公式).
  - `test/e2e-zoomrange.test.mjs`:**E2E-Z16d**(2026-12-30;層級 0～8 × 緯度 0、30、60、80 × 兩種投影共 72 格,與測試內獨立推導之大圓距離比對,容差 1%;只切換投影時亦更新)、E2E-Z16(緯度 0 zoom 10、緯度 25 zoom 16:文字/色條實寬對應之 `unproject` 實距比值 0.98~1.02、整齊值、(40, 80] px、`border-box`、外高 5px)、**E2E-Z16b**(取整邊界 4 組:緯度 0 zoom 12 → `1 km`、緯度 24.7 zoom 12 → `1 km`、緯度 0 zoom 10 → `5 km`、緯度 23.82 zoom 7 → `30 km`)、**E2E-Z16c**(墨卡托 3 緯度 × 6 層級網格,含 `0.5 m`、`300 km`、`50 m`、`20 km`).
  - `test/e2e-runtime.test.mjs` E2E-005:zoom 10 緯度 0 為 `5 km` 且色條 65.41px(回退 23.5 度為 71.3px 可鑑別)、放大兩級 zoom 12 為 `1 km` 且色條 52.33px.**舊期望值 `12 km`(2× 錯誤值)與 `6 km`(取整,與色條差 4%)皆為現狀指紋,隨修正更新**.
  - 變異(2026-11-04,wm71):取整改回(U56/U57/U58/U60 紅)、整齊距離表少 3(U56/U57/U59/U60 紅)、緯度 0 回退預設(U56/U58 紅)、拿掉 `border-box`(Z16 兩案紅,比值 0.972/0.960)、外高 3px(Z16 兩案紅)、拿掉 `Math.log10` 偏小之修正(僅 U61 紅;V8 之 `Math.log10` 於 10 的次方精確,故 U59 於本機走不到該分支)皆被偵測.

## R27 彈窗縮放(`CmpPopupResizable.vue`)

- **要求**(2026-12-27,晚於 1.0.149):
  1. **單一根元素**,`resizable` 為 `false` 時無樣式、無把手.指標監聽於 `mounted` 綁在根元素一次;寫成 `v-if`／`v-else` 兩個根元素者,切換後監聽落在已移除之元素.
  2. 拖曳一律經 wsemi `domDragPointer`(滑鼠左鍵、觸控、觸控筆),不自行監聽移動與放開(把手之 `@mousedown.prevent.stop` 只為避免選取文字).`canPress` 只收本元件之把手;`cancelTouchMove: false` 使彈窗內容可觸控捲動,把手自身以 `touch-action: none` 保住手勢.
  3. 把手為固定八向以 `resizeModes` 篩選,不直接走 `resizeModes`(未知或重複之值會多出把手).
  4. **根元素之樣式由函數 `rootStyle()` 產生,不用 computed**:Vue 2.7 每次重繪皆寫入全部樣式(不與前次比較),拖曳中之尺寸不是響應式,用 computed 會寫回起手時之尺寸.
  5. 拖曳中之暫存集中於非響應式之 `dragState`(`null` 為未在拖曳).不得以 `_s`、`_n`、`_l`、`_t`、`_e`、`_c`、`_v`、`_b` 等 Vue 內建名稱暫存,會蓋掉渲染輔助函數.
  6. 每幀至多寫一次 DOM;結束時(放開、被系統中斷、漏收放開、被接手、途中關閉縮放)取消未執行之幀、同步寫入最後尺寸、提交,依序發 `resize`、`resizing-change false`.
  7. 拖曳中銷毀者 `clear()` 不補發 `free`,須自行補發 `resizing-change false`,否則外層停在暫停翻轉.途中關閉縮放不可用 `clear()`:會永久移除監聽,再開啟即不能拖.
  8. 是否已調整以 `null` 判斷,寬高可為 0.
  9. 把手於滑鼠停留時顯示;無法停留之裝置(`@media (hover: none)`)常態顯示.
  10. **沒有插槽內容者之彈窗**(2026-12-29 ml1881,晚於 1.0.153):有無內容由 `popupManager.hasPopupSlot` 判定——插槽外恆有一層 `CmpPopupResizable`,故看其內有無元素或非空白文字,不以容器有無子元素判定.
      - 公開方法 `popupPoint`、`popupFeatureById`:改用元件內之文字彈窗(`refTextPopupInner`),以 `{{ }}` 寫入 `title` 與 `msg`,**照原文顯示、不解析 HTML**;粗體標題、換行、內距 8px,外層同為 `CmpPopupResizable`,故 `opt.popupResize` 同樣有效.
      - 點擊圖徵:不開彈窗,只觸發回呼.
  11. **使用端資料字串一律以文字寫入畫面**(`{{ }}` 或 `textContent`),不以 `v-html`、`innerHTML`.例外只有文件載明以 HTML 顯示者:等值線圖例之 `legendMsg`、`legendTextFormater` 與 `legendTextExtra` 之回傳(README〈以 HTML 顯示的欄位〉),及資訊列之來源標示(先經清除,R24).圖例之 `title` 與圖層面板一致,照原文顯示.
- **盤點(第 10、11 點)**:`git grep -nE --untracked "innerHTML|v-html=" -- src/components src/js ':!src/js/maplibreWorkerInline.mjs'` → `CmpAttributionBar.vue` 5(R24)、`WMaplibreglVue.vue` 之 `v-html` 5(圖例之 `legendMsg`、`low`、`delimiter`、`up`、`textExt`)與 `innerHTML` 6 列(三處提示框各 2 列:複製 Vue 已繪製之插槽節點,內容非字串資料,不改)、`cleanAttribution.mjs` 1(讀取)、`popupManager.mjs` 1(註解);`git grep -nE --untracked "hasPopupSlot\(" -- src/components` → 4(點擊 3、`getPopupContent` 1).
- **盤點**:`git grep -nE --untracked "domDragPointer\(|addEventListener|\.clear\(\)" -- src/components/CmpPopupResizable.vue` → 建立 1、`clear` 1、`addEventListener` 0.
- **測試**:`unit-cmpPopupResizable` CR1~CR12(指標監聽、DOM、影格為替身);`e2e-popupresize` E2E-P1~P8(真滑鼠與真觸控,八個把手逐一).第 10、11 點:`e2e-runtime` E2E-017(兩個方法 × 點、線、面 × `resizable` 開關;點擊只觸發回呼)、E2E-018(圖例),`unit-featurePopup`(以真模板產生虛擬節點:六種彈窗之尺寸設定相同、文字與樣式、圖例;四型圖徵之點擊、讓位、提示與兩個方法所用之內容),`unit-numOpts`(`hasPopupSlot`).

## R28 圖徵清單之顯隱操作以現行 `opt` 為準

- **要求**(2026-12-28,晚於 1.0.151;作法同底圖之 R22 第 8 點):
  1. 圖層面板之點選(`toggleItemVisible`)與公開方法 `modifyItemsVisible` 執行前一律呼叫 `flushOptSets()`:面板所列各型之清單(`optSets.mjs` 之 `SETS_KEYS`:六型圖徵與 `modelSets`)中,使用端已改而元件尚未處理者(監看未觸發,或防抖未到期),先以同一處理路徑(`changeXxxSets`)處理完.是否已改由 `src/js/optSets.mjs` 之 `isSetRowsChanged` 判定,只比對各組物件本身與面板所列之欄位(`title`、`msg`、`order`、`visible`、`key`;三維模型另比對原點是否有效與 `getModel` 之參照),不走訪圖徵資料;沒有改變者不重做.
  2. 寫回只經 `changeItemsVisible(rows, getVisible)`:逐組以**使用端之物件本身**(`owner`)於現行清單找出索引(`findOptSet`)後才寫,不以操作前之索引寫.找不到者(已移除)不寫,故不新增、不復活任何一組.`getVisible` 為使用端之函數,其內又改了清單者亦同.
  3. `getVisible` 回傳非布林者該組不變;`modifyItemsVisible` 於此時警告一次(每個元件實例一次,`isBadVisible`).
  4. 面板之一列為使用者所見之組:各組之處理、`items` 之更新、畫面之重繪依序而各有延遲,三者可能各為不同時點之清單.故樣板把該列之物件傳入 `toggleItemVisible`,並以該列產生時之清單紀錄(`itemRows`,WeakMap,不外露給 `modifyItemsVisible` 之函數)認定所點之組,不以列號對現行之 `items` 或 `_setRows`.再以 `findClickedRow` 認定其於現行清單之對應——同一物件;否則有 `key` 者依 `key`;否則整份以新物件重建且同位置者;皆無則不動作.
  5. 點選後核取方塊之勾選狀態須與 `items` 一致:瀏覽器已先切換該方塊,而 Vue 只在值有變時才寫入,故以事件之 `target` 於下一輪對齊.
  6. 重繪只及於顯隱有變之型別(`drawSets`),是否有變以元件內部之現值判斷(`getVisible` 內可能又以同一方法改過並已重繪);地圖未載入者由 `load` 處理,繪圖環境遺失期間者記下待補(R29).
  7. **三維模型**(2026-12-31,晚於 1.0.157):`opt.modelSets` 之一組為一列,走上列同一路徑,不另寫一套.與六型不同者只有:
     - 元件內部之 `vo.modelSets` 已略過無效之組(缺有效 `origin` 或 `getModel`),故以各組之 `k`(於 `opt.modelSets` 之索引)組成 `updatePath`,並以 `k` 找回內部之組;`_setRows.modelSets` 則含略過之組,與 `opt` 同索引.
     - 沒有引擎(尚未建立,且 `opt.modelEngine` 不是函數)者全部不列,勾選不會有作用;其後補給者列出.引擎已建立者,其後由設定移除仍照列(引擎不因設定改變而移除,模型仍顯示;主控 2027-01-01 裁定).引擎是函數而建立失敗、模型載入失敗者照列.引擎之讀取只經 `readModelEngine`.
     - `order` 只作用於面板之列序;未給者列於六型之後.
     - 切換只把清單再交給引擎一次(`setSets`),不呼叫 `getModel`.`changeModelSets` 於清單與引擎皆未變時不更新面板、不交給引擎;略過之說明內容相同者不重複印.
- **why**:原作法走訪元件內部之舊清單、以其索引寫到 `opt` 之新清單.刪除一組後 300 毫秒內(防抖未到期)操作,已刪之組仍在內部清單而被寫回;同一輪把兩組換成三組後全部隱藏,第三組不在舊清單而仍顯示.
- **同一物件於清單內放兩次**:`readSetRows` 逐列各計,`findOptSet`、`findSetRow` 先看原索引,故兩列各自切換.兩列共用一個 `visible`,切換其一時另一列隨之改變.點資料不在此限:點未給 `title`、`msg` 而同組放兩次者,自 1.0.149 起照常顯示(先取副本再補預設值).
- **盤點**:`git grep -nE --untracked "flushOptSets\(|changeItemsVisible\(|setOptVisibleReactive\(" -- src/components` → `flushOptSets` 定義 1、呼叫 3(`changeItemsVisible` 之末、`toggleItemVisible`、`modifyItemsVisible`),`changeItemsVisible` 定義 1、呼叫 2,`setOptVisibleReactive` 定義 1、呼叫 1.新增會改 `opt.xxxSets` 之操作者須走同一路徑.`git grep -nE --untracked "readModelEngine\(" -- src/components` → 定義 1、呼叫 3(`changeItems`、`changeModelSets`、`renderModelSets`);`git grep -nE --untracked "SETS_KEYS" -- src` → 定義 1、匯入 1、使用 1(`flushOptSets`).
- **測試**:`unit-itemsVisible`(操作序列 × 七型〔六型圖徵與三維模型〕× 面板或方法之全表,逐格核對 `opt`、面板與所繪三者,且組數與 `opt` 相同;非布林回傳;同一物件放兩次;操作途中又改清單;資料已處理而面板未更新、面板已更新而畫面未更新;函數內又以同一方法改顯隱;〈三維模型(R33)〉一節另驗無效之組、引擎未給與後補、列序、`getModel` 之呼叫次數)、`e2e-optsync` E2E-O4(真滑鼠點面板)、`e2e-runtime` E2E-002、`e2e-model` E2E-MD17、MD18(模型之列).

## R29 WebGL 繪圖環境遺失與恢復

- **引擎(maplibre-gl 6.23.1)已做者**:`webglcontextlost` 時中止影格、釋放繪圖資源、把當時之樣式存成一份後移除樣式;`webglcontextrestored` 時以該份重建樣式與繪圖資源、重設尺寸,並於下一影格載入樣式而發 `style.load`.**沒有做者**:①遺失期間對來源、圖層、投影之呼叫不併入該份;`addSource`、`addLayer`、`addImage`、`setProjection` 會改建一份空白樣式並丟棄該份,恢復後全部圖層消失;`hasImage`、`setTerrain`、`setPaintProperty`、`moveLayer` 等拋 `TypeError`;②圖示檔之載入中斷後不接續;③地形之繪圖資源不清除:恢復後仍開著地形者,舊環境之暫存貼圖被放入新繪圖器之回收區而再取用,畫面大片錯亂(console 有 `object does not belong to this context`;6.22.0、6.23.1 皆然).相機類方法照常可用,動畫於恢復後才前進.
- **要求**(2026-12-28,晚於 1.0.151):
  1. **遺失期間不增修地圖**:`onContextLost` 把 `mapLoaded` 設為 `false`,並記下當時之底圖清單、叢集設定與待補項目(`vo.lost`,非響應式).元件內部之資料、面板、`opt` 照常更新.凡對地圖增修來源、圖層、圖片、投影、地形之路徑,皆須先判 `mapLoaded`(或 `vo.lost`)並記下待補:`applyProjection` 記 `projection`、地形變更記 `terrain`、`drawSets` 記該型之鍵;樣式檔下載器於此時回傳空清單;非同步載入之圖標以 `isDrawable`(`layerRenderers.mjs`)與 `!map.style`(`iconImages.mjs`)擋下.
  2. **恢復後以現行 `opt` 補做**:只在 `style.load`(`onStyleLoad`)補做,次序為 投影 → 圖示檔接續與底圖差異、期間取得或下載失敗之樣式檔 → 地形 → 叢集設定或各型圖徵.以遺失當時之底圖清單與現行者比較,沒有變更者不動地圖(使用端自行加入之圖層,其疊序不變).
  3. **連續遺失**:恢復後之樣式尚未載完即再次遺失者,沿用第一次之紀錄.地圖載入前即遺失者,`load` 於恢復後才發出,屆時全部套用,`onStyleLoad` 不另補做.
  4. **恢復後先重建地形**(2026-12-30 ml1903,晚於 1.0.154):`onStyleLoad` 之第一步為 `basemapManager.rebuildTerrain`,`getTerrain()` 有值者以 `setTerrain(null)` 移除後再以同一設定加回,其後才補做其餘;沒有地形者不動.
  5. 補做之各步經 `runSteps`(R26),一步拋錯不影響其餘;期間銷毀元件者不拋錯、不留地圖.
  6. **`state`、`loading` 之值**:見 R16 第 5 點之〈繪圖環境遺失期間〉.
  7. **三維模型**:其圖層為 `type: 'custom'`,不在引擎所存之樣式內;遺失時由元件先行移除,`onStyleLoad` 以現行 `opt.modelSets` 加回(R33).
- **why**:原未處理此二事件.遺失期間任一次底圖、圖層或投影之變更,即使恢復後全部圖層消失,或停在遺失前之樣子;真瀏覽器 19 種情境中僅 3 種與重新掛載者相同.
- **已知限制**:①使用端於遺失期間自行對 `getMapObject()` 加入來源、圖層者,引擎仍會改用空白樣式,本套件無從攔阻(已寫入 README);②(2026-12-29 已修:執行中更換底圖之疊序、開啟 `clusterPoints` 之圖標型點集合,見 R30);③使用端先前加入之 `type: 'custom'` 圖層不在引擎所存之樣式內,恢復後須自行加回(已寫入 README);④遺失期間換投影者,恢復前所給之位姿仍受原投影之範圍限制(已寫入 README);⑤`displayOrderByType` 為 `false` 時,遺失期間先關後開之組,恢復後之疊序為關閉前者,未遺失時則移到最上;⑥遺失期間移除之 `style` 型底圖,下載中之樣式檔於恢復時才丟棄.
- **盤點**:`git grep -nE --untracked "vo\.lost|this\.lost" -- src/components`(讀寫 `lost` 之全部站點);`git grep -nE --untracked "mapLoaded" -- src/components`(每一處增修地圖者皆在其守門之後).
- **測試**:`unit-contextLost`(各種變更 × 遺失期間、連續遺失、銷毀、換掉整個 `opt`、載入前遺失、沒有變更者不動地圖)、`e2e-contextlost` E2E-C1～C6(以 `WEBGL_lose_context` 於真瀏覽器遺失與恢復;C6 為地形開啟中遺失,逐像素比對遺失前與重新掛載者)、`unit-basemapManager` U92(重建地形)、`unit-baseMapStyles` SA12、`unit-pointIcons`(遺失期間之圖標).

## R30 資料圖層之追蹤與疊序

- **要求**(2026-12-29 ml1881,晚於 1.0.153):
  1. **每一個資料圖層與來源皆在 `trackedLayerIds`、`trackedSourceIds` 內**,不論圖標何時載完、其間有無其他型別重繪.繪製函數經 `getTracked(vo)` 讀寫**元件當下之清單**(存取器),不得傳入清單之副本再於返回後寫回:圖標之圖層於圖片載完才加入,晚於繪製函數返回,寫入副本者即遺失.
  2. **重繪某型別只替換該型別自己之條目**(以該型之 id 濾除後加入),不得整份取代.
  3. **整組更換底圖後,資料圖層依更換前地圖上之疊序移回**(`redrawBaseMaps` 先讀 `getStyle().layers`),不依加入清單之先後:圖標之圖層較晚加入清單,兩者不同.陰影在全部底圖之上、全部資料圖層之下.三維模型之位置見 R33;圖徵型別之清單只在 `src/js/layerOrder.mjs`.
  4. 執行中更換底圖、套用地形、開關 `clusterPoints` 之結果(圖層、疊序、是否成為叢集)與以現行 `opt` 重新掛載者相同.
- **why**:改前以副本傳入.圖標載入途中有他型重繪者,圖標之圖層不在清單內,其後更換底圖即被底圖蓋住,套用地形時不作為陰影之插入位置,開啟叢集時不重建.
- **盤點**:`git grep -nE --untracked "getTracked\(" -- src/components` → 定義 1、呼叫 6(六型之繪製);`git grep -nE --untracked "vo\.tracked(Layer|Source)Ids = |this\.tracked(Layer|Source)Ids = " -- src/components` → `getTracked` 之 setter 2 列、`redrawPointSets` 1 列;`git grep -nE --untracked "tracked\.(layerIds|sourceIds) = " -- src/js/layerRenderers.mjs` → 每一列右側皆為 `.filter(`.
- **測試**:`unit-pointIcons`〈與他型重繪交錯〉、`unit-contextLost`(更換底圖後之移動次序)、`unit-featurePopup`(影像之圖層與來源)、`e2e-runtime` E2E-019(圖標載入途中折線重繪 → 換底圖 → 套用地形,逐步與重新掛載者比對,`displayOrderByType` 兩值)、E2E-020(開啟叢集).
