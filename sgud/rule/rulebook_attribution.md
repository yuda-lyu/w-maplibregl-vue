# 規則帳本(底部資訊列)

本檔為 `sgud/rule/rulebook.md` 之分檔(2026-12-26 新增):`opt.panelAttribution.type` 為 `'bar'` 時之底部資訊列.右下角之來源標示行、`attribution` 之寫入與 `attrib-height` 之送出時機見 `rulebook_basemap.md` 之 R22;索引與盤點指令說明見 `rulebook.md`.

## R24 底部資訊列:來源由元件自地圖列出,一律經清除後才顯示;不可收合者一直看得到

- **要求**(Gitea #424):
  1. **預設不變**:`type` 預設 `'strip'`;此時不建立資訊列元件,沒有新增之監聽、觀察與計算,畫面、事件、設定皆同未提供此設定.
  2. **來源清單**(`attributionItems.mjs` 之 `listAttributionItems`):以地圖現有之圖層與來源為準,圖層未隱藏即列(含目前縮放層級下不繪製者),與底圖面板之勾選一致;已換掉之底圖、尚未載入或取不到之樣式檔不在地圖上,故不列.次序為底圖、疊加層(上層者在前)、地形、使用端自行加入之來源;同一底圖條目之多個來源併為一筆.底圖明給 `attribution` 者取設定值,其餘(樣式檔、未給之 vector、使用端來源)取來源自帶者.
  3. **文字清除**(`cleanAttribution.mjs`,單一擁有者):凡以 `v-html` 顯示之來源文字皆須經 `cleanAttribution`.以 `DOMParser` 解析後逐節點重建,不以正規式改字串;只留文字、`a`(只留 `href`,限 `http:`、`https:`、`mailto:`,一律 `target="_blank" rel="noopener"`)、`b`、`strong`、`i`、`em`、`span`、`br`、`sup`、`sub`(不帶屬性);其餘標籤去殼留字,`script`、`style`、`template`、`iframe`、`object`、`embed`、`noscript` 等連內容去除.標誌之連結經同檔之 `getSafeHref`(只收 `http:`、`https:`).
  4. **不可收合**(`attributionCollapsible: false`):不論 `attributionInline` 與 `inlineKinds` 一律直接列出;放得下列於列內,放不下時一直浮於列上並可折行,面板開啟時亦然;高於圖台者限於圖台之內而於框內捲動(與面板並存時各占一半),首行恆看得到.內建清單之 `OpenStreetMap`、`OpenTopoMap` 須帶此欄位(前者之圖磚使用政策不許收合;後者要求明顯可見).
  5. **可收合者之顯示時間**:浮動文字真正出現在畫面上(`IntersectionObserver` 比例 ≥ 0.5)才起算 `showMs`;圖台隱藏、移出畫面或切到其他頁籤(`visibilitychange`;其時可見比例不變)即停,再出現時重新起算.使用者操作地圖(事件帶 `originalEvent`;滾輪縮放中〔`map.scrollZoom.isZooming()`,單次滾輪之 `movestart` 不帶 `originalEvent`〕;或同一次點擊之同一輪內開始之移動〔縮放按鈕、指北針〕)即收起.來源文字改變、放得下後又變窄者,重新顯示一次.
  6. **`showMs` 須大於 0 且不大於 2147483647**(`numOpts.mjs` 之 `TIMER_MAX`;超過者瀏覽器立即觸發),無效用預設 5000.
  7. **顏色與文字**:`panelAttribution` 之各色與 `text` 各鍵、`panelZoom` 之五色與 `text` 各鍵、`panelLabels` 橫排時之四色、`panelCompass3d.text` 各鍵,經 `readTexts` 讀取:非字串、空白字串、讀取拋錯一律用預設(讀取拋錯者限於直接呼叫該函數時:元件以 Vue 深層監看 `opt`,可列舉而讀取即拋錯之屬性由 Vue 拋出,各區皆然).
  8. **執行期只改 `logo`、`attributionInline`、`attributionCollapsible`** 者不重建來源與圖層、不重抓圖磚(同 `name`,列於 `BASEMAP_PAINT_STATE`),亦不搬移圖層:增量套用時疊加層之次序已相符者不呼叫 `moveLayer`,使用端自行加於疊加層之上之圖層才不會被蓋住;改 `attribution` 者仍完整重建(R8).
  9. **重新列出至多每次畫面重繪一次**:`styledata`、`sourcedata`(只限 `metadata`、`visibility`)、`terrain` 與底圖清單、`inlineKinds` 之改變皆經 `schedule()` 併為一次;內容未變不改動響應式資料.
  10. **版面**(`attributionLayout.mjs`):列內可放文字之寬以比例尺之最大寬計,移動地圖不使文字時有時無;量測用之元素與顯示內容無關,不會來回切換.浮動框避開其高度範圍內之面板(尺寸觀察含資訊列本身:其高改變時,底部兩角之面板移動而尺寸不變;`panelsOrder` 改變者另行重量);面板與浮動文字並存時以兩者之總高計;剩餘寬不足以閱讀(小於 180px 與所需寬之較小者)時只避開縮放按鈕,疊在其餘面板之上.浮動框之高度不計入 `attrib-height`,底部兩角之面板只讓出資訊列.
      **事件 `attrib-note-height`**(Gitea #428,晚於 1.0.148):不可收合者於列內放不下而一直浮著時,送出該文字於資訊列上方所占之高度(浮動框之高加間距 10),供使用端之自有面板讓位;沒有者為 0(初始即沒有者不送).會自行收起者與「圖資來源」面板不計,自有面板才不會隨之上下移動;與不可收合者併為一段之文字,收起前暫計在內.高度取自 `CmpAttributionBar.vue` 之 `getNoteHeight`,延後送出、同值不送、送出後再讀一次皆同 `attrib-height`(R22 第 5 點之 `genCheck`),兩事件各自計時;執行期改回 `'strip'`、圖台隱藏、改為可收合或變寬而放得下者送 0.
      **層級**:四角面板 10,來源標示行與資訊列 11,浮動文字與「圖資來源」面板 12;根節點不自成堆疊層,自有面板須給 11 以下(README〈自有面板的層級與讓位〉).改任一層級者,README 之表與 E2E-B15 須一併改.
  11. **銷毀或改回 `'strip'`** 即解除全部地圖監聽、點擊與頁籤監聽、尺寸與可見觀察、待執行之重繪與計時.
- **why**:①部分服務要求「不需操作即可看到」來源,窄圖台又放不下多個來源之全文;收合與否由條款決定,故以欄位逐筆給定,不由版面決定.②自 TileJSON、樣式檔與使用端來源取得之文字不受本套件控制,以 `v-html` 顯示即可能執行程式.③maplibre 於圖層增刪、顯隱與每張圖磚載入都發事件,疊加層多時逐次重算會拖慢拖曳.
- **站點全集(2026-12-26)**:來源文字之 `v-html` 5 處,皆在 `CmpAttributionBar.vue`(列內 1、量測 2、面板 1、浮動 1),皆取自已清除之 `items`;`WMaplibreglVue.vue` 另有 5 處,為等值線圖例之 `legendMsg` 與格式化後之文字(使用端自給,文件載明以 HTML 顯示;圖例之 `title` 自 2026-12-29〔晚於 1.0.153〕起以文字顯示),不屬本條.`cleanAttribution` 之呼叫 1 處(`items`),`getSafeHref(` 之呼叫 2 處(標誌、清除內之連結),`readTexts(` 之呼叫 6 處(`computePanelZoom` 之顏色與 `text`、`computePanelAttribution` 之顏色與 `text`、`computePanelLabels` 之顏色、`computePanelCompass3d` 之 `text`),內建清單之 `attributionCollapsible: false,` 2 筆.
- **盤點**(於套件根執行,`grep -c` 之數須與上列相符):
  - `grep -c "v-html=" src/components/CmpAttributionBar.vue` → 5;`grep -c "v-html=" src/components/WMaplibreglVue.vue` → 5.增加者須確認其值已經清除.
  - `grep -rn "map(cleanAttribution)" src --include=*.vue --include=*.mjs` → 1 列;`grep -rnE "[^n] getSafeHref\(" src --include=*.mjs` → 2 列.
  - `grep -cE "[ .]readTexts\(" src/js/configProcessor.mjs` → 6 列(定義 1、呼叫 5 列,其中 `computePanelZoom` 一列 2 次).
  - `grep -c "attributionCollapsible: false," src/js/defBaseMaps.mjs` → 2.新增內建底圖時先查其條款是否許收合.
- **測試**:`unit-attributionBar`(AC0 連外守門、AC1 `panelAttribution` 逐鍵、AC2 `panelZoom` 五色、AC3 來源清單、AC4 標誌、AC5 清除案例表、AC6 差異判定與查找、AC7 版面計算);`unit-cmpAttributionBar`(CB1 列內內容、CB2 浮動文字與計時、CB3 面板、CB4 重新列出之次數與銷毀、CB5 圖台元件之接線〔CB5d 為 `attrib-note-height`〕、CB6 一直浮著之文字之高度與通知);`e2e-attributionbar` E2E-B1–B15(B14 `attrib-note-height`,B15 自有面板之層級).輔助:`test/tools/mountBar.mjs`(以真實 Vue 掛載資訊列)、`vnodeTree.mjs`(以真模板產生畫面內容)、`fakeSourceMap.mjs`、`domParserStub.mjs`(parse5)、`nodeNetGuard.mjs`(單元測試行程之連外守門)、`attributionCases.mjs`(清除案例表,單元與 e2e 共用,兩端須得同一結果).
- **已知限制**:①圖台窄到放不下比例尺與標誌時由右側裁去;②極窄圖台又有寬面板時,浮動文字與「圖資來源」面板疊在該面板之上(第 10 點);③預設之次要文字色(`textColorSecondary`)於純白底圖上之對比略低於 4.5:1,主要文字不受影響;④`'strip'` 之來源標示仍由 maplibre 處理,不經第 3 點之清除;`'bar'` 時該行只是隱藏,來源文字含圖檔者仍由 maplibre 於該行載入;⑤浮動文字之高度以約四行(80px)估計,更多行者可能疊到其上方之面板;⑥載入期間(`load` 後至多 3 秒)資訊列尚未出現,來源標示行已隱藏;⑦圖台以 `v-show` 隱藏者,`attrib-height` 於 `'bar'` 維持設定之高度而不送 `0`,再顯示時值即正確;⑧使用端以 `terrain-src`、`terrain-hillshade-src` 為來源 id 者列為地形(此二者為本套件所用之 id).

## R32 地圖資訊區橫排(`opt.panelLabels.type: 'bar'`)

- **要求**(2026-12-30 ml1903,晚於 1.0.154,Gitea #442):
  1. `type` 只收 `'table'`、`'bar'`,其餘與未給者皆為 `'table'`,外觀與行為同改前.四色(`backgroundColor`、`lineColor`、`textColor`、`textColorSecondary`)只供 `'bar'` 使用,預設與底部資訊列共用同一份常數 `DARK_COLORS`;`opt.panelBackgroundColor` 只供 `'table'`.
  2. **位置、顯隱、`order`、`title` 與尺寸各鍵**(`width`、`maxWidth`、`height`、`maxHeight`)與直排者同義:尺寸寫在內層 `.clsLabelsBarItems`,超出者於區塊內捲動;`title` 列為第一項.
  3. **不超出圖台、不蓋住同一列另一角之面板**:橫排者所在之列(上或下)之兩角同處彈性容器 `.clsFit`,另一角先占其寬,橫排區塊於剩餘之寬度內折行;剩餘寬度放不下一個項目者自成一列;換列後各角之面板仍貼齊所在之側(左右各距 10px).另一列之兩角與直排時之四角不套用此容器.容器與圖台同大,故本身不攔滑鼠;底部資訊列(`opt.panelAttribution.type: 'bar'`)同在容器內而不參與排列,按鈕照常可點,其餘各角之面板位置與直排時相同.
  4. **每列之首條分隔線不出現**:分隔線畫在各項目左側,內層左移 1px、外框 `overflow:hidden`,折行與捲動時亦然.
  5. **滑鼠移動與縮放時版面不跳動**:數字等寬(`tabular-nums`),數值以最長之字數留寬(經度 12、緯度 11、縮放 8 字),位數與正負號改變時不折行、不位移;元件重繪次數與 `'table'` 相同.
  6. 指北針之提示文字取自 `opt.panelCompass3d.text` 之 `faceNorth`、`reset2d`,預設為改前之英文;縮放按鈕之提示文字取自 `opt.panelZoom.text` 之 `zoomIn`、`zoomOut`,預設為改前之「放大」「縮小」(2026-12-30,晚於 1.0.155).
  7. **顯示層級之位數**(`opt.panelLabels.zoomDigits`;2026-12-30,晚於 1.0.155,Gitea #443):0 至 5 之整數,給予時以 `toFixed` 固定位數,直排與橫排皆然;橫排之保留寬改為整數二位、小數點與所給位數(給 0 者 2 字),經 CSS 變數 `--wml-zoomw` 傳入.未給或無效者維持至多 5 位、略去尾端之 0、保留 8 字,此時整數層級之右側留白較大(約 66px,左側 14px).只縮小保留寬而不固定位數者違反第 5 點.
- **why**:底部資訊列與縮放按鈕可改為深色,而地圖資訊區只有直排之表格且沒有文字色,使用端只能覆寫內部樣式.
- **盤點**:`git grep -nE --untracked "clsFit|labelsBarCorner" -- src/components`(彈性容器之全部站點);`git grep -nE --untracked "DARK_COLORS" -- src/js/configProcessor.mjs` → 3 列(定義 1、使用 2).
- **測試**:`unit-panelLabelsBar` LB1–LB9(LB8 位數、LB9 縮放按鈕之提示)、`unit-numOpts`(四色、`zoomDigits` 與 `text` 之判定);`e2e-labelsbar` E2E-L1(滑鼠移入後數值更新、指北針提示、標準圖)、L2(圖台寬 1100、340、230 × 瀏覽器縮放 100%、125% × 四角:不超出、不重疊、貼齊所在之側、沒有內部捲動、首條分隔線不出現)、L3(同一段滑鼠軌跡之重繪次數與區塊位置)、L4(範例頁切換)、L5(尺寸與標題 × 四角,捲動後首條分隔線仍不出現)、L6(與底部資訊列並用)、L7(層級 0.5、7、7.5、12.34567、22 之區塊同寬,給二位者左右留白相差不逾 15px).
- **已知限制**:文字放大至使項目寬於圖台者,區塊內出現水平捲軸.
