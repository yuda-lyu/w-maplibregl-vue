# 規則帳本(比例尺、移動狀態、載入步驟、彈窗、顯隱操作、繪圖環境遺失、資料圖層之追蹤與疊序)

本檔為 `sgud/rule/rulebook.md` 之分檔(2026-11-06 依全域設定 sgud 過長整理):比例尺色條與文字、圖台移動狀態(根節點 `state` 屬性).節號、標題與內容與拆分前一致,只搬移;索引與盤點指令說明見 `rulebook.md`.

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

## R16 圖台移動狀態(根節點 `state` 屬性)單一擁有者:`moveState.mjs`

- **要求**(Gitea #30,下游 提出;只新增可偵測之狀態屬性,既有外觀、行為、動畫時間不變):
  1. 元件根節點提供唯讀屬性 `state`,值域僅 `'moving'`(`MOVE_STATE_MOVING`)與 `'idle'`(`MOVE_STATE_IDLE`),比照 w-component-vue WDrawer 之 `state` 語彙(進行式為過程、終態為落定;落定以事件為主、逾時為後備).
  2. **單一擁有者**:狀態只經 `src/js/moveState.mjs` 之 `createMoveState(map, onChange, opt)` 追蹤;元件僅 ①`initMap` 建立一次並於回呼寫 `data.state`、②根節點 `:state="state"`、③`beforeDestroy` 呼叫 `dispose()`.元件他處不得寫 `state`,不得自行以計時器判定移動結束.追蹤器為非響應式實例屬性 `moveState`(不宣告於 `data`).
  3. **轉換時點**:初值 `moving`(初次載入至首次 idle);`movestart` → `moving`(`panTo`/`centerTo`/`easeTo`/`flyTo`/`jumpTo`/`zoomTo`、縮放鈕、滾輪、拖曳、羅盤、`resize`);**靜止時**收到畫布容器之 `wheel` 事件 → `moving`(搶在 `movestart` 前,maplibre 滾輪起始延遲 40~80ms);`projectiontransition` → `moving`(投影真正遷移:`opt.projection` 變更、自動投影跨層級 8、使用端 `getMapObject().setProjection`);`idle` 事件 → `idle`(待移動中者不採計).
     **待移動**(滾輪已到而 `movestart` 未至):靜止時,或 `state` 仍為 `moving` 而相機已停(`map.isMoving()` 為 false,等 `idle` 中)時到達之滾輪皆記為待移動;期間之 `idle` 事件與逾時後備到期只記下、不落定.`movestart` 到來 → 解除並清除已記下者,照常重設計時;投影遷移 → 清除已記下者(圖磚重載,先前之 `idle` 已不成立),仍為待移動;最後一次記為待移動之滾輪後 `MOVE_WHEEL_WAIT_MS` 內無 `movestart` → 解除,已記下者隨即落定(地圖在移動中則續等),未記下者照原本之等待繼續.相機移動中(`isMoving()` 為 true)到達之滾輪不記為待移動,已在待移動中者亦不重新起算;maplibre 自首個滾輪約 40ms 後至最後一次後約 400ms 皆視為縮放中(層級上限而地圖不動時亦然),故只有相隔逾約 400ms 之滾輪才重新起算,較密之連續滾動於停止後由 `idle` 事件落定.
  4. **逾時後備**(事件未觸發、高負載、圖磚逾時未載完、繪製被暫停):`load`、`movestart`、`moveend`、`projectiontransition` 重設 `MOVE_IDLE_WAIT_MS`(3000ms)之計時;到時 `map.isMoving()` 為真則續等一輪 3000ms,待移動中則記下、於解除時落定,否則落定 `idle`.待移動另有 `MOVE_WHEEL_WAIT_MS`(600ms)之計時,自最後一次記為待移動之滾輪起算,不縮短也不重設前者.落定與 `dispose()` 清除計時.
  5. **`moveState.mjs` 只管 `state`**:`wheel` 監聽為 `passive`、不 `preventDefault`;不送事件、不改任何 opt 寫回(R12).**`loading` 之結束另由 `src/js/readyState.mjs` 之 `createReadyState(map, onReady, opt)` 判定**(2026-12-26,晚於 1.0.146):
     - 地圖 `load` 之後,①maplibre 首次 `idle` 事件、②`state` 轉為 `idle`、③滿 `MOVE_IDLE_WAIT_MS`(取自 `moveState.mjs`,不另訂常數;地圖仍在移動亦然)任一先到即移除 `loading` 屬性並送一次 `loading` 事件(`false`);`true`、`false` 各恰一次.③ 到期時 `state` 可能仍為 `moving`.
     - **不變式**:`state` 於 `load` 之後轉為 `idle` 之當下,`loading` 屬性已移除(同一次重繪);反向不成立.唯一例外:`load` 之前 `state` 已因逾時轉為 `idle` 者不算,`load` 後仍等 ①、③,其間 `state` 為 `idle` 而 `loading` 仍在.
     - 接線:`initMap` 建立一次(早於 `createMoveState`,其回呼要轉告);`createMoveState` 之回呼寫 `state` 後呼叫 `changeState(s)`;`load` 處理器於**開頭**呼叫 `start()`,其後各步驟逐一隔離(R26);`beforeDestroy` 呼叫 `dispose()`,其後不改 `loading`、不送事件.元件他處不得寫 `loading`,不得另以計時器或 `once('idle')` 判定載入完成.
     - `load` 未觸發時 `loading` 停在 `true`(既有行為,不處理).
     - 事件於寫入 `loading` 後隨即送出,其時根節點屬性與面板尚未重繪(Vue 於下一個微任務才更新);要讀畫面之使用端等 `$nextTick`(已寫入 README/JSDoc),不改送出時機.
     - **載入階段中銷毀元件**(2026-12-26,晚於 1.0.146):自 `initMap` 起至 `load` 處理完,使用端之程式會在下表各處同步執行,其內可能銷毀元件.`beforeDestroy` 首先設 `destroyed`(非響應式),凡同步執行使用端程式之後皆須判斷,已銷毀者即停止;不拋錯,不留地圖、監聽、監看與計時.銷毀時一律取消各防抖(`data` 內 `dbc` 開頭者).

       | 執行使用端程式之處 | 銷毀後 |
       |---|---|
       | `loading` 事件(`true`)之處理函數 | 不建圖,`mounted` 其餘步驟不執行 |
       | 建圖時讀取 `opt`(使用端之存取器) | 剛建之地圖隨即移除,其餘不執行 |
       | 建圖後把層級寫回 `opt.zoom`(使用端之 `sync` 監看) | 地圖已隨銷毀移除,其餘不執行 |
       | `mounted` 建立資料鍵之深層監看、處理各資料鍵時讀取 `opt`(存取器) | 不再建立其後之監看;防抖到期後之資料處理途中銷毀者,不再排入面板清單之更新 |
       | 地圖事件之監聽與位姿寫回(`zoomend`、`moveend`、`projectiontransition` 等) | 同一次操作所發之其餘事件不處理(`initMap` 內之 `on` 統一判斷) |
       | `load` 處理之五個步驟(投影、底圖、地形、資料處理、資料圖層)途中:地圖事件之監聽、等值線之 `getColor` 等函數 | 該步執行完,其後各步不執行,然後才移除地圖;不開始下載樣式檔 |
       | `loading` 事件(`false`)、`attrib-height` 事件之處理函數 | 不再送事件 |

       `load` 處理途中不立即移除地圖:引擎於 `remove()` 之後仍接受 `addSource`、`addLayer`,會另建一份樣式並留下來源,於主控台留錯誤;故以 `applying` 標記,處理結束才移除.地圖之移除只在模組內之 `removeMap(vo)`.
     - 父層於 `loading` 處理函數內以 `v-if` 移除元件者,父層於下一個微任務才重繪,事件返回時元件仍在:地圖會先建立,於同一輪內隨元件移除,不留畫布與請求.只有直接呼叫 `$destroy` 者才不建圖.
     - **繪圖環境遺失期間**(R29,2026-12-28,晚於 1.0.151):`moveState.mjs`、`readyState.mjs` 不改,值由既有規則得出——遺失本身不改變 `state`;期間移動相機者照常轉 `moving`,因沒有 `idle` 事件而由 3000ms 之後備落定,動畫尚未走完(`isMoving()` 為 true)者維持 `moving` 至恢復後;恢復時引擎重設尺寸而發 `movestart`,轉 `moving`,其後由 `idle` 或後備落定,不會停在 `moving`.`loading` 已結束者不重新開始;載入完成前即遺失者維持 `true`,至恢復並發出 `load` 後才結束.
  6. **容器尺寸追蹤單一來源**(2026-11-05):容器尺寸改變只由 maplibre 內建 `trackResize`(`ResizeObserver`,回呼內即時 `resize()` 加 `redraw()`)處理,一次尺寸改變只發一組 `movestart`/`resize`/`moveend`;元件不得另行偵測尺寸並呼叫 `map.resize()`(不掛 `v-domresize`/`@domresize`,`createMap` 不設 `trackResize: false`).公開方法 `resize()` 保留(手動重算尺寸).**例外一處(devicePixelRatio 改變)**:瀏覽器縮放、跨不同像素比之螢幕而容器 CSS 尺寸不變(固定像素容器)時 `ResizeObserver` 不觸發、maplibre 6.14.0 亦無 `devicePixelRatio` 監聽(畫布解析度只在 `_resizeInternal` 重算),畫布會停在舊解析度而模糊(實測 1 → 1.25:畫布 800×500 像素,應為 1000×625;修前由 `v-domresize` 之視窗事件路徑「順帶」補上,移除後須自補);元件以視窗 `resize` 事件之處理器 `onWindowResize` 補一次 `map.resize()`,**只在 ①`devicePixelRatio` 與地圖上次 `resize` 時記下之值(`dprApplied`,於地圖 `resize` 事件更新)不同、②畫布 CSS 尺寸與容器相同(容器尺寸亦變者交 `trackResize`,其 `resize` 同樣以當下 `devicePixelRatio` 重算)時才呼叫**,故兩來源不重複.`state` 為 Vue 響應式屬性(微任務更新):`moving → idle` 於同一 JS task 內完成時(`ResizeObserver` 回呼內 `redraw()` 之 `_render` 末段即發 `idle`)被 Vue 合併,屬性不曾顯示 `moving`——此時地圖已靜止(`isMoving()` 為 false、`loaded()` 為 true),維持 `idle` 即為真,非缺陷,已寫入 README/JSDoc(使用端等 `idle`,不等 `moving` 出現).
- **why(6)**:修前元件另掛 `v-domresize`(w-component-vue,`wsemi` 之 `domDetect` 亦以 `ResizeObserver` 觀察,惟經 `setTimeout` 延後發出)→ `resize()` → `map.resize()`,同一次容器尺寸改變呼叫兩次 `map.resize()`:第一次在 maplibre 之 `ResizeObserver` 回呼內(實測點擊後約 +45ms),第二次由延後之計時器(探測 30 輪皆晚第一次約 19~23ms〔另有單輪 53ms〕;CPU 節流 6x 下第二次晚至點擊後約 +190~310ms),各發一組 `movestart`/`resize`/`moveend`(探測 30/30 輪皆兩組).第二組晚到而第一組之 `idle`(約 +100~150ms)已先發時,`state` 為 `moving → idle → moving → idle`(E2E-M6 之偶發紅;重現:CDP CPU 節流 6x 修前 3/10 輪,時序注入〔≤5ms 計時器延後 150ms〕修前 8/8 輪;第二組 `movestart` 之呼叫堆疊為 `VueComponent.resize ← createVnodeEmitter ← createDetectDirective(v-domresize)`).第二次呼叫時容器高度(400)與縮放層級(7)皆與第一次相同(探測已記錄者;中心與其他位姿未記錄),無尺寸變化,屬重複呼叫而非 maplibre 之合法行為,故修在來源(移除元件側重複來源),`moveState` 與斷言序列不動.
- **why**:建議書所述現況經真瀏覽器重現屬實(2026-10-31,證據見任務報告):①根節點屬性只有 `loading`(且 false 時被 Vue 移除),無移動狀態;②panTo 動畫 506ms 內中心逐影格變動(32 個相異位置)、moveend 後約 120ms 才 idle(圖磚載入),使用端只能輪詢數值;③滾輪 7 → 9 級:wheel 到 movestart 相隔 79ms,投影切換在 `zoomend` 處理器內、早於 `moveend` 與 `idle`.只依 `movestart` 設 moving 會在滾輪窗口與無相機移動之投影切換期間讀到舊 idle(e2e 之 flaky 成因),故加滾輪預標記與 `projectiontransition`.
- **why(待移動,2026-12-25)**:原只有靜止時之滾輪會使其後之 `idle` 不採計.滾輪於 `moveend` 與 `idle` 之間到達時不記,隨後之 `idle` 照常使狀態落定,約 40~90 毫秒後 `movestart` 又轉 `moving`;使用端以 `state` 判斷可否取圖或續動者,在其間誤判為靜止.逾時後備於待移動中到期亦同此理,故一併延到解除時.連續滾輪以最後一次起算:層級已達上下限而使用者仍在滾動時,逐次落定再轉 `moving` 只是閃爍.
- **why(5,`loading` 之後備,2026-12-26,Gitea #406)**:`loading` 原只等首次 `idle` 事件.圖磚服務連得上但不回應時(封閉網路之代理、防火牆默默丟棄封包),該事件要等瀏覽器放棄連線,約 60~100 秒以上,其間面板全部不出現,而 `state` 已於 3 秒後轉 `idle`,兩者互相矛盾;持續拖曳地圖時該事件亦不觸發.
- **盤點**(皆排除 `src/js/maplibreWorkerInline.mjs`):
  - (5)`git grep -nE --untracked "createReadyState\(" -- src` → 定義 1 + 元件呼叫 1(`initMap`);`git grep -nE --untracked "readyState\.(start|changeState|dispose)\(" -- src` → 各 1 處;`git grep -nE --untracked "vo\.loading\s*=[^=]" -- src/components` → 2 處(`initMap` 開頭設 `true`、`createReadyState` 回呼設 `false`);`git grep -nE --untracked "setTimeout|clearTimeout" -- src/js/readyState.mjs` → 說明 1 行、預設計時器注入點 2 行;(5,銷毀)`git grep -nE --untracked "\.destroyed|\.applying|removeMap\(" -- src/components`(`destroyed` 設 1 處、判斷 12 處;`applying` 設 2 處、判斷 1 處;`removeMap` 定義 1、呼叫 3)、`git grep -nE --untracked "vo\.map\.on\(" -- src/components`(2 處:`resize` 與 `on` 之定義;initMap 之其餘監聽一律經 `on`);
  - `git grep -nE --untracked "createMoveState\(" -- src` → 定義 1 + 元件呼叫 1(`initMap`);
  - `git grep -nE --untracked "vo\.state\s*=[^=]" -- src/components/WMaplibreglVue.vue` → 2 處(`initMap` 重置初值、`createMoveState` 回呼);
  - `git grep -nE --untracked ":state=" -- src/components/WMaplibreglVue.vue` → 根節點 1 處;
  - `git grep -nE --untracked "moveState\.dispose" -- src` → `beforeDestroy` 1 處;
  - `git grep -nE --untracked "setTimeout|clearTimeout" -- src/js/moveState.mjs` → 僅預設計時器注入點 2 行;
  - (6)`git grep -nE --untracked "domresize|domResize" -- src ':!src/js/maplibreWorkerInline.mjs'` → 0;`git grep -nE --untracked "trackResize\s*:" -- src ':!src/js/maplibreWorkerInline.mjs'` → 0;`git grep -nE --untracked "(this|vo)\.map\.resize\(" -- src ':!src/js/maplibreWorkerInline.mjs'` → 2(公開方法 `resize()`、`onWindowResize`);`git grep -nE --untracked "(add|remove)EventListener\('resize'" -- src ':!src/js/maplibreWorkerInline.mjs'` → 2(`mounted` 註冊、`beforeDestroy` 移除).
- **站點全集(2026-10-31)**:建立點 1、寫入點 2(初值、回呼)、根節點綁定 1、dispose 1 → 皆已套.(6)尺寸追蹤來源 1(maplibre 內建 `trackResize`),`map.resize()` 呼叫點 2(公開方法、`devicePixelRatio` 補償)→ 已套(2026-11-05 移除 `v-domresize` 重複來源,並補回其「順帶」之像素比重算).
- **已知限制**:慢網路下圖磚超過 3000ms 未載完時,`state` 於相機停止 3000ms 後先轉 `idle`(後備之代價,已寫入 README/JSDoc);同此,`loading` 於 `load` 後 3000ms 即結束,不代表圖磚已載完(要等圖磚者用 maplibre 之 `idle` 事件,已寫入 README/JSDoc);`state` 只反映相機移動與投影切換,不反映資料圖層增刪改(setData、底圖切換等造成之重繪/圖磚載入);滾輪於層級上限(不會移動)時 `moving` 維持至最後一次記為待移動之滾輪後 600ms,較密之連續滾動則至停止後之 `idle` 事件(最後一次後約 400ms);**相機移動之最後數十毫秒內到達之滾輪不處理**:其時 `isMoving()` 為 true 而不記為待移動,maplibre 若把它當成新的一次滾動(與前一次相隔逾 400ms),地圖先停下而轉 `idle`,數十毫秒後才由該滾輪之 `movestart` 再轉 `moving`(已寫入 README/JSDoc);`dispose()` 後狀態凍結.
- **測試(5,`loading`)**:`test/unit-readyState.test.mjs` RD1–RD18(RD1–RD5 模組:三個條件之先後、`load` 之前、只通知一次、銷毀、預設計時器與上限;RD6–RD11 元件接線:事件各恰一次、不變式、銷毀後不再觸發、`load` 處理中途拋錯;RD12–RD18 上表各處之銷毀與其對照);`test/e2e-ready.test.mjs` E2E-R1(圖磚永不回應:約 3 秒結束、不變式、其後加入之點仍繪出)、E2E-R2(持續拖曳:`loading` 結束而 `state` 仍為 `moving`)、E2E-R9(載入階段中銷毀:直接銷毀、父層 `v-if`、加底圖途中之地圖事件內).
- **測試**:`test/unit-moveState.test.mjs` U33–U46 含 U36b、U41b–U41j、U42b、U44b(共 26 案;假 map + 假時鐘,窮舉轉換、逾時、重設計時、待移動〔idle 先到再 `movestart`、idle 先到而不移動、投影切換、連續滾輪、與逾時後備同時到期之兩種先後、解除時地圖在移動中、移動中之滾輪、載入完成前之滾輪〕、投影遷移、dispose、非法 opt);`test/e2e-movestate.test.mjs` E2E-M1(載入 moving → idle,`loading` 同步移除)、M2a–f(`panTo`/`centerTo`/`easeTo`/`flyTo`/`zoomTo`/`jumpTo`:變化序列恰 moving → idle、idle 當下 `isMoving()=false`/`loaded()=true`、idle 後 40 影格位姿不變)、M3(滾輪 7 → 9 跨 8 級:wheel 預標記〔以第一段 moving 為準〕、投影切換在某段 moving 之內;序列以 `assertWheelSeq` 判定,見 M8)、M3b(小幅拖曳之 `moveend` 處理器內派發一個 `wheel` 事件,使其落在 `moveend` 與 `idle` 之間〔以事件定位〕:序列恰 `moving → idle`;修前確定紅)、M4(上限滾輪)、M4b(22 級,同 M3b 之時點:無 `movestart`,滾輪後 600ms 內不落定,其後落定而不超過逾時後備)、M5(`opt.projection` 切換,不經 movestart)、M6(resize;2026-11-05 起一次尺寸改變須只發 1 組 `movestart`/`resize`/`moveend`,畫布 500 → 400,並依「`movestart` 後是否已過微任務檢查點」決定確定之期望序列:已過 → 屬性序列恰 `moving → idle` 且 `idle` 事件當下屬性為 `moving`;未過〔`idle` 與 `movestart` 同一 task〕→ 屬性序列為空、`idle` 當下靜止、其後位姿與屬性不變;其他序列一律紅)、M6b(同 M6,其後建立之 ≤5ms 計時器延後 150ms,模擬計時器晚於繪製之確定性時序注入)、M6c(同 M6,CDP CPU 節流 6x,兩種時序皆可能出現,皆須符合期望;另於 `movestart`/`moveend`/`idle` 事件處理後讀元件 `data.state`〔追蹤器同步寫入,不受 Vue 批次合併影響〕須依序為 `moving`/`moving`/`idle`,使追蹤器錯誤在兩種時序下皆被抓到)、M6d(CDP `Emulation.setDeviceMetricsOverride` 模擬瀏覽器縮放 125%:固定 800×500 px 容器之 CSS 尺寸不變,畫布須由 800×500 重算為 1000×625 像素,且只發一組事件、序列符合期望;`devicePixelRatio` 不變之視窗再 resize 不得再呼叫 `map.resize()`)、M7(吞掉 `idle` 事件 → 逾時 3000ms 後落定,逾時前不得落定)、M8(CPU 節流 6x;滾輪段斷言恰 `moving → idle` 係以「14 次滾輪、間隔 `waitForTimeout(60)`」為一個連續手勢為前提,此前提未受控:頁面實收間隔實測 116~361ms,節流 6x 下最後一次滾輪至 `idle` 為 584~1601ms,間隔逾此時地圖真停而序列為 `moving → idle → moving → idle`〔中途 idle 為真〕,2026-11-07 mv329 以停頓注入 3/3 證明、自然 0/30.**2026-11-07 mv329b 依主控裁定改為依可觀察條件決定之確定期望(`assertWheelSeq`)**:地圖未中途真停 → 恰 `moving → idle`(同前之 `assertMoveSeq`);真停過 → moving/idle 交替並以 idle 結束,每筆 idle 記錄須本段 moving 之後有 `moveend` 及其後之 `idle` 事件、記錄緊隨該事件 ≤ 1000ms、當下 `isMoving()=false`、`loaded()=true`,中途 idle 至下一筆 moving 須有晚於該 idle 之 wheel、無 `movestart`、位姿不變且 state 皆 idle;非放寬:中途錯誤 idle 與無輸入之 moving 皆判紅;2026-12-25 起,「真停」為第一個 wheel 之後應採計之 `idle` 事件〔待移動中者不算,使狀態落定即判紅〕而其後仍有滾輪或滾輪所致之 `movestart`;中途 idle 之後由滾輪所致之 `movestart`〔其時 `map.scrollZoom.isZooming()` 為 true;不以 `originalEvent` 判定,單次滾輪之 `movestart` 可無此欄〕引起之 moving,只在該滾輪於移動中到達時接受,即〈已知限制〉之最後數十毫秒)、M8b(停頓注入:CPU 節流 6x,第 7、8 次滾輪間以事件同步等地圖靜止〔`state=idle` 後累計 40 影格〕再續滾;停頓處須有 idle 記錄、序列 ≥ 4 筆且通過 `assertWheelSeq`;舊斷言下確定紅)、M8c(負向:第 4 次滾輪後之下一個 `move` 事件當下經 `getMapObject()` 派發 `idle` 事件,`assertWheelSeq` 須就該筆 idle 以「應有 moveend」或「轉 idle 當下 `isMoving()` 應為 false」判紅,其他訊息不接受)、M8d(負向:停頓中未經滾輪呼叫 `easeTo`,`assertWheelSeq` 須就該筆 moving 以「應由晚於該 idle 之 wheel 引起」判紅)、M9(移動中再觸發)、M10(真滑鼠拖曳)、M11(縮放鈕)、M12a(`opt.center` 賦值〔changeOpt → panTo〕)、M12b(`opt.zoom` 賦值 7 → 22 跨 8 級)、M13(使用端經 `getMapObject().setProjection`,不經 movestart)、M14(5 秒長動畫長於逾時常數:逾時當下仍在移動不得落定);範例頁 `src/AppBSCMoveState.vue`(basic > moveState).
- **連續滾輪之 e2e(2026-12-25 盤點)**:以間隔固定之 `mouse.wheel` 連續滾動者,頁面實收間隔隨負載拉長,地圖可能中途真停,不得以「全部滾輪為同一手勢」為前提.盤點:`git grep -nE --untracked "mouse\.wheel\(" -- test`(2026-12-26:6 處;`e2e-ready` 之 E2E-R4 只滾一次,無此前提):`e2e-movestate` 之 `runWheelGesture`(M8b、M8c、M8d)、M3、M8 皆經 `assertWheelSeq`;M4 只滾一次,無此前提;`e2e-zoomrange` 之 `wheel()`(Z2、Z4b)只斷言最終層級與 `zoomend` 之單調,中途停下不影響,維持.
- **變異檢驗**:見任務報告〈變異〉(`tmp/map30/mutate.mjs` 逐一破壞 `moveState.mjs` 單一機制後跑 unit + e2e-movestate,結束必還原並以雜湊回驗).
- **變異(6,2026-11-05,手動單項變異後跑 `e2e-movestate` `--grep E2E-M6`〔M6/M6b/M6c/M6d 共 4 案〕,結束以 `git hash-object` 對備份回驗)**:A 重加 `v-domresize`+`@domresize="resize"`+import+`directives` → 4/4 紅(M6/M6b/M6c:`resize` 事件數 2 ≠ 1;M6d:`devicePixelRatio` 無變化之視窗 resize 仍多呼叫 `map.resize()`,累計 2);B `createMap` 加 `trackResize: false`(無 `ResizeObserver` 追蹤)→ M6/M6b/M6c 紅(20s 內無 `moveend` 後之 `idle`;`e2e-zoomrange` E2E-Z13 亦紅),M6d 綠(像素比路徑不經 `trackResize`,預期);C `moveState.onMoveStart` 不設 `moving` → 4/4 紅(`data.state` 於 `movestart` 處理後為 `idle`;此項於同 task 時序下亦確定紅——初版僅靠 DOM 序列時,M6c 走同 task 時序會誤綠,審查指出後補 `data.state` 逐事件斷言);D `onMoveEnd` 於 `moveend` 即轉 `idle`(早於 `idle` 事件)→ 4/4 紅;E 移除 `mounted` 之視窗 `resize` 監聽 → M6d 紅(畫布未重算,20s 內無事件);G 移除地圖 `resize` 事件對 `dprApplied` 之更新 → M6d 紅(`devicePixelRatio` 不變之視窗 resize 多呼叫一次 `map.resize()`).未被變異覆蓋者:`onWindowResize` 之「容器尺寸亦改變則不呼叫」守衛(百分比容器 + 瀏覽器縮放同時發生,測試頁容器為固定像素,無法確定性重現;守衛失效之後果為瀏覽器縮放時多一組事件〔視窗 `resize` 事件先於 `ResizeObserver`,兩者間可能夾一次繪製與 `idle`,使 `state` 閃爍一次〕,僅限容器為百分比尺寸者;未實測)。

## R26 `load` 處理逐步隔離

- **要求**(2026-12-27,晚於 1.0.149):地圖 `load` 之各步驟一律經元件之 `runStep(name)` 執行;拋錯者 `console.error('[WMaplibreglVue] <方法名> error:', err)`,其餘照做.元件已銷毀者不執行(R16 第 5 點).
- **步驟全集**:`applyProjection`、`applyBaseMaps`、`applyTerrain`、`ensureDataProcessed`(其內六型之 `changeXxxSets` 各一步)、`applyAllDataLayers`(其內六型之 `renderXxxSets` 各一步);另有未載入時登記於首次 `idle` 之點圖層繪製(`processSetsChange` 之 `stepOnIdle`):引擎依序呼叫同一事件之監聽者,前者拋錯則其後者皆不執行.
- **隔離單位為型別**:折線、多邊形、等值線之單組失敗另由 R25 處理.GeoJSON 不逐組包:w-gis 1.1.84 之拆分函數對異常資料不拋錯(609 種異常之 GeoJSON 各夾在兩組有效者之間實測,皆不拋錯,兩組皆照繪);日後若改為拋錯,該型會整個不繪,其他型不受影響.
- **執行期之更新不包**:各型為獨立之防抖工作,彼此本已隔離.例外(2026-12-28):顯隱操作前之補處理(`flushOptSets`,R28)與繪圖環境恢復後之補做(`onStyleLoad`,R29)一次涉及數型,故亦經 `runStep`.數步依序執行者一律經 `runSteps(steps)`,其間以 `applying` 標記,途中銷毀者待其結束才移除地圖.
- **why**:原依序直呼,一組無效之多邊形即使其後之 GeoJSON、等值線、影像全部不繪.
- **盤點**:`git grep -nE --untracked "runSteps?\(" -- src` → `runStep` 定義 1、呼叫 10 行(`runSteps` 1、`ensureDataProcessed` 6、`applyAllDataLayers` 1、`stepOnIdle` 1、`flushOptSets` 1);`runSteps` 定義 1、呼叫 2(`load` 處理器、`onStyleLoad`).
- **測試**:`unit-readyState` RD11、RD16、RD19(每一步各拋一次)、RD20;`e2e-numopts` E2E-N12.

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
  1. 圖層面板之點選(`toggleItemVisible`)與公開方法 `modifyItemsVisible` 執行前一律呼叫 `flushOptSets()`:六型清單中,使用端已改而元件尚未處理者(監看未觸發,或防抖未到期),先以同一處理路徑(`changeXxxSets`)處理完.是否已改由 `src/js/optSets.mjs` 之 `isSetRowsChanged` 判定,只比對各組物件本身與面板所列之欄位(`title`、`msg`、`order`、`visible`、`key`),不走訪圖徵資料;沒有改變者不重做.
  2. 寫回只經 `changeItemsVisible(rows, getVisible)`:逐組以**使用端之物件本身**(`owner`)於現行清單找出索引(`findOptSet`)後才寫,不以操作前之索引寫.找不到者(已移除)不寫,故不新增、不復活任何一組.`getVisible` 為使用端之函數,其內又改了清單者亦同.
  3. `getVisible` 回傳非布林者該組不變;`modifyItemsVisible` 於此時警告一次(每個元件實例一次,`isBadVisible`).
  4. 面板之一列為使用者所見之組:各組之處理、`items` 之更新、畫面之重繪依序而各有延遲,三者可能各為不同時點之清單.故樣板把該列之物件傳入 `toggleItemVisible`,並以該列產生時之清單紀錄(`itemRows`,WeakMap,不外露給 `modifyItemsVisible` 之函數)認定所點之組,不以列號對現行之 `items` 或 `_setRows`.再以 `findClickedRow` 認定其於現行清單之對應——同一物件;否則有 `key` 者依 `key`;否則整份以新物件重建且同位置者;皆無則不動作.
  5. 點選後核取方塊之勾選狀態須與 `items` 一致:瀏覽器已先切換該方塊,而 Vue 只在值有變時才寫入,故以事件之 `target` 於下一輪對齊.
  6. 重繪只及於顯隱有變之型別(`drawSets`),是否有變以元件內部之現值判斷(`getVisible` 內可能又以同一方法改過並已重繪);地圖未載入者由 `load` 處理,繪圖環境遺失期間者記下待補(R29).
- **why**:原作法走訪元件內部之舊清單、以其索引寫到 `opt` 之新清單.刪除一組後 300 毫秒內(防抖未到期)操作,已刪之組仍在內部清單而被寫回;同一輪把兩組換成三組後全部隱藏,第三組不在舊清單而仍顯示.
- **同一物件於清單內放兩次**:`readSetRows` 逐列各計,`findOptSet`、`findSetRow` 先看原索引,故兩列各自切換.兩列共用一個 `visible`,切換其一時另一列隨之改變.點資料不在此限:點未給 `title`、`msg` 而同組放兩次者,自 1.0.149 起照常顯示(先取副本再補預設值).
- **盤點**:`git grep -nE --untracked "flushOptSets\(|changeItemsVisible\(|setOptVisibleReactive\(" -- src/components` → `flushOptSets` 定義 1、呼叫 3(`changeItemsVisible` 之末、`toggleItemVisible`、`modifyItemsVisible`),`changeItemsVisible` 定義 1、呼叫 2,`setOptVisibleReactive` 定義 1、呼叫 1.新增會改 `opt.xxxSets` 之操作者須走同一路徑.
- **測試**:`unit-itemsVisible`(操作序列 × 六型 × 面板或方法之全表,逐格核對 `opt`、面板與所繪三者,且組數與 `opt` 相同;非布林回傳;同一物件放兩次;操作途中又改清單;資料已處理而面板未更新、面板已更新而畫面未更新;函數內又以同一方法改顯隱)、`e2e-optsync` E2E-O4(真滑鼠點面板)、`e2e-runtime` E2E-002.

## R29 WebGL 繪圖環境遺失與恢復

- **引擎(maplibre-gl 6.23.1)已做者**:`webglcontextlost` 時中止影格、釋放繪圖資源、把當時之樣式存成一份後移除樣式;`webglcontextrestored` 時以該份重建樣式與繪圖資源、重設尺寸,並於下一影格載入樣式而發 `style.load`.**沒有做者**:①遺失期間對來源、圖層、投影之呼叫不併入該份;`addSource`、`addLayer`、`addImage`、`setProjection` 會改建一份空白樣式並丟棄該份,恢復後全部圖層消失;`hasImage`、`setTerrain`、`setPaintProperty`、`moveLayer` 等拋 `TypeError`;②圖示檔之載入中斷後不接續;③地形之繪圖資源不清除:恢復後仍開著地形者,舊環境之暫存貼圖被放入新繪圖器之回收區而再取用,畫面大片錯亂(console 有 `object does not belong to this context`;6.22.0、6.23.1 皆然).相機類方法照常可用,動畫於恢復後才前進.
- **要求**(2026-12-28,晚於 1.0.151):
  1. **遺失期間不增修地圖**:`onContextLost` 把 `mapLoaded` 設為 `false`,並記下當時之底圖清單、叢集設定與待補項目(`vo.lost`,非響應式).元件內部之資料、面板、`opt` 照常更新.凡對地圖增修來源、圖層、圖片、投影、地形之路徑,皆須先判 `mapLoaded`(或 `vo.lost`)並記下待補:`applyProjection` 記 `projection`、地形變更記 `terrain`、`drawSets` 記該型之鍵;樣式檔下載器於此時回傳空清單;非同步載入之圖標以 `isDrawable`(`layerRenderers.mjs`)與 `!map.style`(`iconImages.mjs`)擋下.
  2. **恢復後以現行 `opt` 補做**:只在 `style.load`(`onStyleLoad`)補做,次序為 投影 → 圖示檔接續與底圖差異、期間取得或下載失敗之樣式檔 → 地形 → 叢集設定或各型圖徵.以遺失當時之底圖清單與現行者比較,沒有變更者不動地圖(使用端自行加入之圖層,其疊序不變).
  3. **連續遺失**:恢復後之樣式尚未載完即再次遺失者,沿用第一次之紀錄.地圖載入前即遺失者,`load` 於恢復後才發出,屆時全部套用,`onStyleLoad` 不另補做.
  4. **恢復後先重建地形**(2026-12-30 ml1903,晚於 1.0.154):`onStyleLoad` 之第一步為 `basemapManager.rebuildTerrain`,`getTerrain()` 有值者以 `setTerrain(null)` 移除後再以同一設定加回,其後才補做其餘;沒有地形者不動.
  5. 補做之各步經 `runSteps`(R26),一步拋錯不影響其餘;期間銷毀元件者不拋錯、不留地圖.
  6. **`state`、`loading` 之值**:見 R16 第 5 點之〈繪圖環境遺失期間〉.
- **why**:原未處理此二事件.遺失期間任一次底圖、圖層或投影之變更,即使恢復後全部圖層消失,或停在遺失前之樣子;真瀏覽器 19 種情境中僅 3 種與重新掛載者相同.
- **已知限制**:①使用端於遺失期間自行對 `getMapObject()` 加入來源、圖層者,引擎仍會改用空白樣式,本套件無從攔阻(已寫入 README);②(2026-12-29 已修:執行中更換底圖之疊序、開啟 `clusterPoints` 之圖標型點集合,見 R30);③使用端先前加入之 `type: 'custom'` 圖層不在引擎所存之樣式內,恢復後須自行加回(已寫入 README);④遺失期間換投影者,恢復前所給之位姿仍受原投影之範圍限制(已寫入 README);⑤`displayOrderByType` 為 `false` 時,遺失期間先關後開之組,恢復後之疊序為關閉前者,未遺失時則移到最上;⑥遺失期間移除之 `style` 型底圖,下載中之樣式檔於恢復時才丟棄.
- **盤點**:`git grep -nE --untracked "vo\.lost|this\.lost" -- src/components`(讀寫 `lost` 之全部站點);`git grep -nE --untracked "mapLoaded" -- src/components`(每一處增修地圖者皆在其守門之後).
- **測試**:`unit-contextLost`(各種變更 × 遺失期間、連續遺失、銷毀、換掉整個 `opt`、載入前遺失、沒有變更者不動地圖)、`e2e-contextlost` E2E-C1～C6(以 `WEBGL_lose_context` 於真瀏覽器遺失與恢復;C6 為地形開啟中遺失,逐像素比對遺失前與重新掛載者)、`unit-basemapManager` U92(重建地形)、`unit-baseMapStyles` SA12、`unit-pointIcons`(遺失期間之圖標).

## R30 資料圖層之追蹤與疊序

- **要求**(2026-12-29 ml1881,晚於 1.0.153):
  1. **每一個資料圖層與來源皆在 `trackedLayerIds`、`trackedSourceIds` 內**,不論圖標何時載完、其間有無其他型別重繪.繪製函數經 `getTracked(vo)` 讀寫**元件當下之清單**(存取器),不得傳入清單之副本再於返回後寫回:圖標之圖層於圖片載完才加入,晚於繪製函數返回,寫入副本者即遺失.
  2. **重繪某型別只替換該型別自己之條目**(以該型之 id 濾除後加入),不得整份取代.
  3. **整組更換底圖後,資料圖層依更換前地圖上之疊序移回**(`redrawBaseMaps` 先讀 `getStyle().layers`),不依加入清單之先後:圖標之圖層較晚加入清單,兩者不同.陰影在全部底圖之上、全部資料圖層之下.
  4. 執行中更換底圖、套用地形、開關 `clusterPoints` 之結果(圖層、疊序、是否成為叢集)與以現行 `opt` 重新掛載者相同.
- **why**:改前以副本傳入.圖標載入途中有他型重繪者,圖標之圖層不在清單內,其後更換底圖即被底圖蓋住,套用地形時不作為陰影之插入位置,開啟叢集時不重建.
- **盤點**:`git grep -nE --untracked "getTracked\(" -- src/components` → 定義 1、呼叫 6(六型之繪製);`git grep -nE --untracked "vo\.tracked(Layer|Source)Ids = |this\.tracked(Layer|Source)Ids = " -- src/components` → `getTracked` 之 setter 2 列、`redrawPointSets` 1 列;`git grep -nE --untracked "tracked\.(layerIds|sourceIds) = " -- src/js/layerRenderers.mjs` → 每一列右側皆為 `.filter(`.
- **測試**:`unit-pointIcons`〈與他型重繪交錯〉、`unit-contextLost`(更換底圖後之移動次序)、`unit-featurePopup`(影像之圖層與來源)、`e2e-runtime` E2E-019(圖標載入途中折線重繪 → 換底圖 → 套用地形,逐步與重新掛載者比對,`displayOrderByType` 兩值)、E2E-020(開啟叢集).
