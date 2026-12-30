# 規則帳本:位姿(縮放範圍與 `opt` 寫回)

本檔為 `sgud/rule/rulebook.md` 之分檔(2026-11-06 依全域設定 sgud 過長整理):縮放範圍單一擁有者、`opt`↔地圖寫回迴圈(含實作後站點表)、`opt` 輸入正規化、設定與圖徵資料分開監看(R23,2026-12-25 新增)、縮放範圍預設放寬之行為變更紀錄.節號與標題與拆分前一致,內容以搬移為主(同日另有修訂,標註 2026-11-06:R12 要求首行與實作後站點表、新增〈重評條件〉);索引與盤點指令說明見 `rulebook.md`.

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

## R12 opt↔地圖寫回迴圈不得吞值

- **要求**:元件把地圖狀態寫回 `opt` 之欄位(現為 3 條通道:①位姿 `zoom`、`center`〔6 處〕;②`syncBaseMapsToOpt` 之底圖 visible/opacity;③`setOptVisibleReactive` 之資料集 `visible`〔`opt.xxxSets[i].visible`,2026-11-06 登錄,見〈實作後站點表〉〕),與 `changeOpt` 對地圖之 `setZoom/jumpTo/panTo/applyZoomRange` 必須:
  1. zoom 與 center **同時**需變更時,單一 `map.jumpTo({ center, zoom })`(瞬移,與僅變更 zoom 之 `setZoom` 一致);僅 center 變更仍 `panTo`(動畫),僅 zoom 變更仍 `setZoom`.「zoom 需變更」以**範圍變更前**之現行層級與範圍變更後之現行層級**任一**與 `opt.zoom` 不同判定(`needZoom`):範圍變更可能把現行層級拉到恰等於父層明給之 zoom,若只以拉入後判斷則僅剩 center 走 `panTo`,globe 下 maplibre 會依緯度差調整層級而丟掉父層明給之 zoom(例:globe zoom 7,同 tick `maxZoom=5`、`zoom=5`、center 緯度 60° → 4.14).
  2. 範圍變更(`applyZoomRange`)期間 `holdWriteBack=true`:`zoomend/moveend` 不回寫 `opt`(maplibre 於範圍外之現行層級被拉入時**同步**觸發 zoomend/moveend,護欄使舊 center 不會於範圍變更期間被寫回 `opt.center`).**縱深防禦**:R12-1 之 `needZoom` 判定使範圍拉入時必走 `jumpTo`(其 moveend 於同一呼叫內寫入新 center),故停用護欄於 e2e 已無可觀察差異(變異檢驗 M2:Z9、Z9b、Z9c 皆仍綠);保留以免範圍變更連帶之 moveend 暫時把舊 center 寫進父層 `opt`.
  3. 呼叫地圖後**以地圖實際層級回寫** `opt.zoom`(maplibre 之 `jumpTo` 以夾後值判斷 `zoomChanged`,請求值被夾成同值時不觸發 zoomend,不補寫則 `opt.zoom` 與地圖脫節);比較前須判 `isnum(opt.zoom)`,不可對非數值強制轉型(`Number(Symbol)` 拋 TypeError、`Number(true)===1`).
  4. 比較用容差(`isPoseNear`,`1e-9`,定義於 `src/js/poseEcho.mjs`)而非 `!==`(浮點雜訊不視為變更).此容差只供分辨浮點雜訊,**不得放大來吸收父層之取位**:取位可差到半度以上,放大後真正不同之位姿亦被忽略(取位見第 10 點).
  5. (2026-12-28 起,要改 center 而地圖尚在移動中者,`changeOpt` 先以 `holdCenter` 護欄呼叫 `map.stop()`:其同步補發之 `moveend` 不寫中心,故不會蓋掉父層剛給之值;層級照常寫回.)元件發起之平移動畫(`panTo`,約 500 ms)未結束又要改 zoom 時,經 `panTarget` 一併落定(`jumpTo({ center: panTarget, zoom })`,且僅當 `map.isMoving()` 為真):`setZoom/jumpTo/panTo` 第一步 `stop()` 會**同步**結束進行中動畫並補發 `moveend`,否則動畫中途點被寫回 `opt.center`、新 center 永久遺失;使用者手勢造成之動畫不設 `panTarget`(避免把使用者拖曳拉回舊 center).**`panTarget` 須於 `panTo` 呼叫之後設**(`panTarget = map.isMoving() ? 目標 : null`):`panTo` 之 `stop()` 會同步補發被中斷動畫(如前一次 `opt.center` 變更之平移)之 moveend,其 handler 清除 `panTarget`,先設則被清掉而第二段動畫中改 zoom 走 `setZoom`,第二個 center 永久遺失(Z11b).
  6. 不經 `zoomend` 之層級/中心變更(切換投影 `setProjection` 帶約束遷移 transform 且不發 zoomend/moveend、容器 `resize()` 只發 resize/moveend)後以 `syncZoomFromMap()`/`syncCenterFromMap()` 重讀地圖層級與中心並同步 `currentZoom/currentCenter/opt.zoom/opt.center`(僅差 >1e-9 才寫,故不覆蓋父層尚未處理之賦值;中心同步於動畫進行中不做〔中途點非最終值,動畫結束之 moveend 會寫回〕):投影切換經 `projectiontransition` 事件(maplibre 於 `migrateProjection` 後同步發出,涵蓋 `load` 後之自動投影、`changeOpt` 之 `opt.projection`、使用端經 `getMapObject().setProjection`),resize 經 `moveend`.
  7. 建圖後若 `opt.zoom`(未給/非數值者為預設 6)與地圖實際層級不同(被地圖夾入範圍),回寫實際層級;與地圖一致者(含未給 `opt.zoom` 而預設 6 落在範圍內)**不回寫、不新增鍵**.不一致卻不回寫,日後第一次無關之 opt 變更會觸發 `setZoom(過期值) → jumpTo → stop()`,中斷使用者進行中之手勢/慣性(Z14c:`maxZoom:4` 且未宣告 `zoom` 鍵).
  8. **任何新增之「元件改寫 `opt`」欄位須先登錄於本規則,並附同 tick、跨 tick 多欄位賦值之測試.**
  9. **`changeOpt` 所引起之移動,面板之經緯度文字於地圖停下後等於地圖中心**(文字平時為滑鼠位置:`mousemove` 更新;`moveend` 不更新,故未宣告 `center` 者以鍵盤、滾輪或程式平移後文字不變,與 w-leaflet-vue 相同,屬既有行為):`changeOpt` 以 `panTarget` 為先,沒有才取 `opt.center`(`changeOpt` 之 `loc`).元件發起之平移未結束時,`opt.center` 可能是被中斷之動畫當下之位置(`panTo` 之 `stop()` 補發 moveend 所寫);未宣告 `center` 者,動畫結束後之寫回不觸發監看,只取 `opt.center` 時文字會停在該處.
  10. **父層取位後寫回者,地圖至多再移動一次即靜止**(2026-12-28,晚於 1.0.151;`src/js/poseEcho.mjs` 之 `createPoseEcho`,每個元件實例一個):
     - 父層監看位姿而把寫出之值取位(0～6 位;四捨五入、捨去、向下取整)、轉字串或換新陣列後寫回者,以「所給之值是否為元件寫出之值取位所得」辨認,**不以差距大小判斷**.父層所用之位數與取位方式由第一次寫回得知,其後須相符才視為寫回.
     - 第一次寫回者照常移動一次;其落點再被取位而寫回者接受、不移動、不改寫.故 `center`、`zoom` 各至多移動一次,終值為父層所給之值.
     - 地圖正因 `changeOpt` 以外之原因移動(拖曳、滾輪、公開方法之動畫)時,所給之值為 3 秒內寫出之值(或最近一次寫出之值)取位而來者不移動;停下時以地圖實際位姿寫回.
     - 恰在半位者(5.5 取整)只認四捨五入實際所得之一側(`Math.round`、`toFixed`、以字串移位三種算式之結果);另一側為真正不同之位姿.已接受而留在 `opt` 之值(`kept`),於其後之移動途中再判到者仍為接受,不當成新收到之舊值.紀錄以 3 秒淘汰(最近一筆除外),筆數上限 200 只防無限增加.
     - 所給之值小數位數逾 100(`toFixed` 之上限)者不是取位寫回,照一般位姿處置;移動小數點一律改寫指數(`splitExp`、`shift`),故以科學記號表示之極小或極大之數亦得有效數字,任何有限數皆不拋錯(2026-12-29 ml1881,晚於 1.0.153).
     - 其他位姿照常移動.範圍變更(`applyZoomRange`)後先前之辨認作廢(`forget`),再給者重新移動一次.
     - 寫出位姿一律經 `writePose`(與 `opt` 相同者不寫,仍記下供辨認);`zoom` 另經 `writeZoom`,與所給者只差浮點雜訊時以所給者為準.落點與所求中心只差浮點雜訊者,`moveend` 寫回所求之值(`24.000000000000014` → `24`):寫出雜訊會使取位之父層誤以為又移動了.
- **R12-10 之成因**(改前):`changeOpt` 比較 `opt` 與地圖現況,不同就移動;地圖停下即把精確值寫回 `opt`,父層之監看再取位,`opt` 又與地圖不同,於是再移動.每一輪皆有真實差距,故與容差無關;`panTo` 每輪約 0.5 秒,持續不止.
- **why**:HEAD 實測 `opt.center=[23.5,120.9]; opt.zoom=14` 同 tick(三種賦值順序皆然,及整個換新 `opt` 物件)→ 地圖與 `opt.center` 皆回到舊 center:`changeOpt` 先 `setZoom` → maplibre 同步觸發 `moveend` → 把尚未平移之舊 center 寫回 `opt.center` → 第二輪 watcher 再 `panTo` 回舊值;平移動畫中改 zoom 同理(中途點);切換投影/resize 後 `opt.zoom` 與地圖失步(例 0.4 vs 1.2288).`maplibre-gl-dev.mjs:55005`、`:55431-55451`、`:55564-55576`(`stop()` 補發事件與 `_stopHandlers`)、`:47370-47373`(`setProjection` 不發事件).**公開 `Map` 沒有 `isEasing()`**(僅內部 `Camera` 類),平移動畫狀態須自維護(`panTarget`).
- **盤點**:`Grep "writeOpt\(" src/components`(元件改寫 `opt` 之全部出口:`writePose` 1、`syncBaseMapsToOpt` 2、`setOptVisibleReactive` 1,共 4 處);`Grep "(writePose|writeZoom)\(" src/components/WMaplibreglVue.vue`(位姿寫回之全部站點);`Grep "vo\.opt\.[a-zA-Z]+ *=[^=]" src/components/WMaplibreglVue.vue`(直接賦值,須為 0);`Grep "map\.(setZoom|jumpTo|panTo|easeTo|flyTo|zoomTo|stop)" src`(元件對地圖之相機呼叫全部站點).
- **站點全集(2026-10-16,實作後)**:見本規則末〈實作後站點表〉.
- **已知限制**:L6(見 R11);`holdWriteBack` 為全域護欄而非 eventData 標記——`setMinZoom/setMaxZoom` 不收 eventData,範圍變更路徑仍須護欄,故不採標記法;**L7** 經元件公開方法 `panTo/centerTo`(`WMaplibreglVue.vue` 的 `panTo` 方法)發起之平移動畫、叢集展開 `easeTo`、縮放按鈕、羅盤等**非 `changeOpt` 發起**之動畫進行中,父層同時改 `opt.zoom`/`opt.center` 者,以 maplibre `stop()` 語意中斷動畫並以當下點寫回 `opt.center`(父層賦值之值不被吞;但公開 `panTo` 之目標會被動畫中途點取代)——`panTarget` 只涵蓋 `changeOpt` 內 `panTo`,未納入公開方法(罕見且不屬 issue #3 範圍);2026-12-28 起,父層於此等動畫中寫回**先前之位姿取位後之值**者不中斷動畫(第 10 點),給其他位姿者照舊.
- **第 10 點之已知限制**:①使用者操作中,父層所給之新位姿恰等於剛寫出之值取位者,被當成寫回而不移動;②到不了之層級(墨卡托縮到底 0.23 而父層取整為 0)第一次由元件寫回實際值(R12-3),父層再給同值則接受,`opt.zoom` 保留所給之值至地圖之層級下次改變(只平移者不改寫);③`center`、`zoom` 分兩次寫回者各移動一次;④父層之捨去算式自身不穩定(`Math.trunc(8.87 * 100) / 100` 得 8.86)者,地圖與 `opt` 至多差一個末位單位;⑤向上取整(`Math.ceil`)不辨認,維持改前行為;⑥滾輪事件後約 40 毫秒內,引擎尚未回報移動中(`isMoving()` 為假),此時才收到延後寫回之舊值者,地圖移動一次(不逾一個取位單位,不循環).
- **R12-4(容差)無自動化測試**:`!==` 與 1e-9 容差之差異僅為多餘一次無實際位移之 `setZoom`(浮點雜訊),使用者可觀察結果相同;以盤點(`Grep "1e-9" src` 除 `maplibreWorkerInline.mjs`,只 `poseEcho.mjs` 1 處;`Grep "isPoseNear\(" src`)與變異檢驗(M7:改回 `!==` 時 E2E-Z1 仍綠)確認不可由 e2e 觀察,刻意不補測.
- **測試**:E2E-Z8(center+zoom 同 tick)、Z8b(整個換新 opt,含 opt 值)、Z9(範圍+center 同 tick)、Z9b(範圍+zoom+center 同 tick)、Z9c(globe 下範圍+zoom+較高緯度 center,R12-1 `needZoom` 判定之鑑別案例)、Z11(平移動畫中改 zoom,跨 tick;賦值當下是否仍在動畫中由範例頁記錄於 `window.__movingAtZoom` 並於測試斷言為前提,不靠測試端兩次點擊之間隔)、Z11b(連續兩次改 center 後第二段動畫中改 zoom,R12-5 `panTarget` 設定順序之鑑別案例)、Z12(切換投影,含 center)、Z12b(經公開 API `setProjection`)、Z13(resize)、Z14(初始超界回寫與不新增鍵)、Z14c(未宣告 `zoom` 鍵而預設 6 落在範圍外,R12-7;以範例頁包裝之 `Map.prototype.setZoom/jumpTo` 呼叫記錄斷言其後無關之 opt 變更不呼叫)、Z17/Z17b(center 非法值,執行期與建圖)、Z18–Z21(開啟地形);`unit-optWatch`〈面板之經緯度文字〉5 案(R12-9:改 center、使用者平移、縮放動畫中整個換新 `opt`〔未宣告 center、zoom;只宣告 zoom〕、平移動畫中再次賦值未宣告之 center).R12-9 另以真瀏覽器跑 4 種情境各 2 次,停下後之文字皆等於地圖中心;1.0.145 於「只宣告 zoom」者停在動畫中斷處.R12-10:`unit-poseEcho`(判定段;元件段以假地圖計相機呼叫次數)、`e2e-optsync` E2E-O1(真滑鼠拖曳加父層取位寫回:4 位、0 位、6 位字串)、E2E-O2(墨卡托縮到底而父層取整)、E2E-O3(拖曳中延後寫回舊值).
- **變異檢驗(2026-10-16,`tmp/probe-run02/mutate.mjs`、`mutate2.mjs`,逐一破壞單一機制後跑對應 e2e,結束必還原)**:第一輪:M1 停用 `panTarget` 分支 → Z11 紅;M3 停用 `syncZoomFromMap` → Z12、Z13 紅;M4 停用同 tick 單一 `jumpTo` → Z8、Z8b 紅;M5 停用 center 驗證 → Z17 紅;M6 停用建圖後回寫 → Z14 紅;M7 改回 `!==` → Z1 仍綠(見 R12-4).第二輪(外審後新增機制;紅燈訊息實測值):M8 `panTarget` 改為 `panTo` 之前設 → Z11b 紅(Z11 仍綠;中心 [24.506,121.379] 非目標 [24.5,121.5]);M9 `needZoom` 改回只看範圍拉入後 → Z9c 紅(zoom 4.1426 非父層明給之 5);M13 投影事件只同步 zoom 不同步 center → Z12、Z12b 紅(地圖中心緯度 4.21° 而 `opt.center` 仍 25.06);M10 建圖後回寫改回只處理已給數值 → Z14c 紅;M11 警告改回只在有效範圍改變時發 → Z6、Z6c 紅;M12 停用 `projectiontransition` 同步 → Z12、Z12b 紅;**M2 停用 `holdWriteBack` → Z9、Z9b、Z9c 皆仍綠**(見 R12-2 縱深防禦,護欄在 e2e 無可觀察差異;第一輪曾以 Z9b 鑑別,R12-1 修正後失效).

### R12 實作後站點表(2026-10-16;行號為 `WMaplibreglVue.vue`)

元件改寫 `opt` 之站點(2026-12-28 起位姿一律經 `writePose`〔`:1233`〕,`zoom` 另經 `writeZoom`〔`:1240`〕;`Grep "(writePose|writeZoom)\("`)與判準:

| 站點 | 欄位 | 判準 |
|---|---|---|
| `:1107` `initMap` 建圖後 | zoom | R12-7:`opt.zoom`(未給/非數值為預設 6)與地圖實際層級差 >1e-9 才回寫;一致者不寫、不新增鍵 → 已套(Z14、Z14c) |
| `:1126` `zoomend` | zoom | `holdWriteBack` 期間不寫(R12-2)→ 已套 |
| `:1136` `moveend` | center | `holdWriteBack` 期間整個 handler 略過;`holdCenter` 期間不寫中心(第 5 點);與所求中心只差浮點雜訊者寫所求之值(第 10 點)→ 已套 |
| `:1142` `moveend` | zoom | 只在移動中略過父層寫回之舊值後,以地圖實際值寫回(第 10 點)→ 已套(E2E-O3) |
| `:1251` `syncZoomFromMap` | zoom | R12-6:僅差 >1e-9 才寫;由 `zoomend`、`moveend`、`projectiontransition` 呼叫 → 已套(Z12、Z12b、Z13) |
| `:1262` `syncCenterFromMap` | center | R12-6:僅差 >1e-9 且地圖不在移動中才寫;由 `projectiontransition` 呼叫 → 已套(Z12、Z12b) |
| `:1477`、`:1478` `changeOpt` 呼叫地圖後 | zoom | R12-3:以地圖實際層級回寫,經 `optReader().num` 判定,不對非數值強制轉型;已到達所給者不改寫其型別,只記下供辨認 → 已套(Z5、Z7、Z14) |
| `:1333`、`:1334` `syncBaseMapsToOpt`(第 ② 通道) | 底圖 visible/opacity | `$set`,顯隱相同者不寫;只寫到現行清單所由來之使用端條目(`optBaseMaps`,R22 第 8 點);與 zoom/center 無耦合 → 不適用 R12-1~7 |
| `:2194` `setOptVisibleReactive`(第 ③ 通道,2026-11-06 登錄) | 資料集 `visible`(`opt.xxxSets[i].visible`) | `$set` 寫回(欄位可能原不存在,直接賦值不具響應性);呼叫端只有 `changeItemsVisible`(面板之 `toggleItemVisible` 與公開方法 `modifyItemsVisible` 皆經它,R28);與 zoom/center 無耦合 → 不適用 R12-1~7;同一輪先改清單再操作之案例見 `unit-itemsVisible`,E2E-002(`e2e-runtime`)驗面板勾選後父層可響應讀到;owner 須為可寫物件(`Object.freeze` 之資料集物件使寫回失敗,實測見 README〈`opt` 位姿契約〉) |

元件對地圖之相機呼叫(`git grep -nE "map\.(setZoom|jumpTo|panTo|easeTo|flyTo|zoomTo|zoomIn|zoomOut)\(" -- src`):`changeOpt` 內 `stop`(`:1442`,`holdCenter` 護欄內)、`jumpTo`(同 tick:`:1455`;`panTarget`:`:1460`)、`setZoom`(`:1463`)、`panTo`(`:1468`,於其後設 `panTarget`)= R12 管轄;`zoomIn/zoomOut`(縮放鈕,`:1381`、`:1384`)、`easeTo({pitch,bearing})`(羅盤,`:1588`)、公開 `panTo` 方法(`:2412`,`centerTo` 亦經此;座標經 `calcPanToCenter` 判定,無效即拋錯,R25)、`layerRenderers.mjs:825` 叢集展開 `easeTo`、`publicApi.mjs:41` 之 `getMapObject` 代理 `panTo`(陣列者同一判定,非陣列者原樣交引擎)= 使用者/使用端觸發,結果走 `zoomend/moveend` 寫回(L7).

(2026-12-29 核對:上表行號依 `WMaplibreglVue.vue` 現況逐項重取,行號隨編輯漂移,改動該檔後須重核;核對指令:`Grep -n "vo\.opt\.[a-zA-Z]+ *=[^=]|writeOpt\(|writePose\(|writeZoom\(|map\.(setZoom|jumpTo|panTo|easeTo|zoomIn|zoomOut|stop)\(|^        (syncZoomFromMap|syncCenterFromMap|changeOpt|syncBaseMapsToOpt|setOptVisibleReactive|panTo)\(|panTarget = " src/components/WMaplibreglVue.vue`.)

## R13 opt 輸入正規化為全函式

- **要求**:`computeBasicOpt`/`computeZoomRange` 對任何輸入(非數值、`NaN`、`±Infinity`、超界、數字字串、型別錯、`opt` 為 `null/undefined`)皆回合法值並**不拋錯**;不合法值之處置(預設/夾限/忽略)逐欄位寫於 `@vue-prop`:
  - `zoom`:有效數字(數字或數字字串);無效值(含 `NaN`、`±Infinity`、`'0x10'`)→6(2026-12-22 起依 R21,±Infinity 不再交地圖);**不夾範圍**(R11),超出範圍者由地圖拉入、R12 回寫實際層級.
  - `minZoom`/`maxZoom`:見 R11.
  - `center`:須恰為 2 個**有效數字**(經 `readLatLng`,R25)且緯度 |lat| ≤ 90(經度 |lng| 不限,maplibre 會 wrap),否則視為未給用預設 `[23.5, 121.1]`(`isNumber` 對 `NaN` 為 true,僅驗型別會使 `new Map` 拋 `Invalid LngLat latitude value`/`Invalid LngLat object: (NaN, NaN)` → 元件崩潰,執行中賦值則 `currentCenter` 被污染為非法值).數字字串 `['25','121']` 自 1.0.149 之後照收並轉為數字(主控 2026-12-24 裁定,與姊妹套件一致);不主動改寫 `opt.center`,地圖移動後之寫回為數字,是否平移以數字比較,故給字串只平移一次.
- **why**:center 驗證為 R12 合併 `jumpTo` 之**前置條件**:center 非法時 `jumpTo` 先套 zoom 後設 center 而拋錯(`maplibre-gl-dev.mjs:43509-43513`),無地形時活的 transform 被半改且不發事件、有地形時 zoom 停在舊值而 `opt.zoom` 已寫新值;HEAD 為 `setZoom` 先成功、`panTo` 才拋錯,故不驗證即上線比 HEAD 更糟.
- **盤點**:`computeBasicOpt` 內 zoom/minZoom/maxZoom/center 四欄皆有「非法→預設」分支;`Grep "isNumber\(center" src` 不得再有只驗型別之 center 檢查(HEAD 站點:`configProcessor.mjs:220`、`mapCore.mjs:57`)→ 改後 0.
- **測試**:U18–U22、U30(center)、U32(`computeBasicOpt`/`computeZoomRange` 對異常輸入集 fuzz 不拋錯、輸出合法)、E2E-Z17.

## R23 `opt` 之監看:設定與圖徵資料分開

- **要求**(`src/components/WMaplibreglVue.vue`):
  1. **資料鍵各自監看**:圖徵資料之鍵與其點擊函數之鍵(共 11 個,影像無點擊函數)列於 `dataWatchs`,`mounted` 依該表各掛一個深層監看.設定之監看(`created`)逐次列出資料鍵以外之各鍵,**資料鍵之值不得放進其回傳物件**:該監看為深層,放進去即被走訪,每次設定變更(含每次平移之位姿寫回,R12)都會走訪全部圖徵.`opt` 可能為 `null` 或 `undefined`,`|| {}` 不可省.
  2. **新增圖徵型別時,資料鍵與點擊函數鍵都要加進 `dataWatchs`**:漏加者會被當成設定,每次平移都走訪.
  3. **資料變更後,設定同一輪重算一次**:資料監看遞增 `dataTick`,`dataTick` 之監看再遞增 `optTick`,由設定之監看讀取.`dataTick` 之監看須建於各資料監看**之後**(同一輪內依建立順序執行),兩個計數不可合併:資料監看直接遞增 `optTick` 時,`$set` 一個新設定鍵會使 `changeOpt` 執行 12 次.少了這一段,Vue 觀察不到之設定變更(例:未宣告而直接賦值之 `opt.zoom`、`opt.panelZoom`,以索引改 `useItems`)就不再隨資料變更生效.
  4. **大型物件不進響應式資料**:各型別上次處理之快照存於 `vo._effSets`(與 `vo._effClickFns` 同一作法),不宣告於 `data()`.地圖物件於 `vo.map = map` **之前**標記 `__v_skip`;屬性描述之 `configurable`、`writable` 須為真,否則使用端對 `getMapObject()` 之結果呼叫 `markRaw` 會拋錯.
- **why**:改前以單一深層監看盯住整個 `opt`,而地圖每次停下都把中心與層級寫回 `opt`(R12),全部點位因此重新走訪一次,點越多越久,與地圖繪製無關;快照為全部點位之另一份副本,放在響應式資料內又走訪一次並逐欄加存取器;地圖物件被觀察時,拖曳每一幀新增之物件亦逐一走訪.
- **`changeOpt` 之執行次數**(`unit-optWatch` 釘住):掛載、平移停下、改設定、同一輪改六型別資料,各至多 1 次;`$set` 新設定鍵、`opt` 整個換新,各至多 2 次(改前 1 次).第二次之底圖無差異,不重建也不重新下載(R8、R22).
- **盤點**:`git grep -nE --untracked "deep: true|dataWatchs|dataTick|optTick|_effSets|__v_skip" -- src/components/WMaplibreglVue.vue`,現 14 行(2026-12-29):`dataWatchs` 4(`:456` 定義、`:939` 掛監看、`:991` 略過資料鍵、`:2226` 顯隱操作前之補處理〔R28〕取其方法名)、`dataTick` 3(`:837`、`:945`、`:953`)、`optTick` 3(`:838`、`:954`、`:993`)、`deep: true` 0(改以函數走訪,R21)、`__v_skip` 1(`:1077`)、`_effSets` 3(`:1796`、`:1800`、`:1808`).出現 `deep: true` 者,逐一確認其監看不含圖徵資料.
- **測試**:`unit-optWatch`(現 378 案;下列案數為 2026-12-25 之 367 案;掛載輔助 `test/tools/mountOpt.mjs`)、`e2e-runtime` E2E-016.改前(1.0.145)之元件恰 10 案紅:平移、縮放、改中心、改層級、改標題、換面板設定時座標之讀取次數為 0(6 案)、地圖物件不被觀察、響應式資料內沒有另一份圖徵資料、`point` 之巢狀欄位不可改寫、只宣告 `zoom` 之 `opt` 於縮放動畫中換新後之面板文字(R12-9);其餘 357 案為前後皆須通過之對照(50 種改法 × 6 型別之漏更新矩陣、11 個資料鍵各連續兩次變更皆帶動設定、隨機多步、位姿、面板文字、執行次數).逐一破壞 15 處機制,14 處轉紅;未轉紅者為「銷毀時不停止監看」,Vue 銷毀實例時本就停止其監看;另逐一破壞 11 個資料鍵各自之 `dataTick`、`optTick` 只遞增一次、面板文字之取法 3 種、點資料不凍結與只凍結第一層,皆轉紅.真瀏覽器逐步比對改前與現況共 55 步:資料相異 0、截圖相異 0(同版兩份之對照亦皆為 0).
- **量測**(2026-12-25;無頭 Chromium、沒有顯示卡、圓點、單一底圖;改前 → 現況,各次執行之範圍:5 萬點改前 4 次、現況 2 次,20 萬點各 2 次,凍結者各 1 次;每次執行對同一動作取數次之中位數.「改一個點」「切換一組顯示」兩列另行量測,各版各 2 次:圖徵資料之處理有 300 ms 防抖,其後還有面板清單更新與重繪,故靜止後至少再等 1 秒、確認該秒內沒有新增之主執行緒時間才讀數.第二次量測時全機 CPU 滿載,數值偏高,兩列之絕對值不宜與其他列相比,前後之比較取同一次執行內之比值,見表後):

| 動作 | 5 萬點 | 20 萬點 | 5 萬點且已凍結 |
| --- | --- | --- | --- |
| 平移停下,主執行緒 CPU | 143～166 ms → 8～11 ms | 679～718 ms → 8～11 ms | 14 ms → 10 ms |
| 平移停下,其中 Vue 更新 | 118～152 ms → 1～2 ms | 695～731 ms → 1～2 ms | 2 ms → 1 ms |
| 平移停下後最長之一次停頓 | 157～170 ms → 136～175 ms | 695～732 ms → 432～613 ms | 148 ms → 178 ms |
| 拖曳中,主執行緒 CPU | 372～450 ms → 195～212 ms | 382～463 ms → 247～265 ms | 347 ms → 191 ms |
| 拖曳放開,主執行緒 CPU | 127～191 ms → 9～10 ms | 909～1046 ms → 11～15 ms | 11 ms → 10 ms |
| 改標題,主執行緒 CPU | 102～166 ms → 5～6 ms | 776～847 ms → 5～6 ms | 5 ms → 6 ms |
| 改一個點,主執行緒 CPU | 765～1297 ms → 441～752 ms | 5321～5883 ms → 3158～3239 ms | 493～996 ms → 236～501 ms |
| 切換一組顯示,主執行緒 CPU | 544～912 ms → 355～586 ms | 3481～3680 ms → 2701～2774 ms | 225～445 ms → 246～409 ms |
| 載入,主執行緒 CPU | 1157～1383 ms → 801～811 ms | 4072～4581 ms → 2631～2726 ms | 728 ms → 678 ms |
| JS 記憶體 | 186～196 MB → 127～134 MB | 563～657 MB → 373 MB | 110 MB → 39 MB |

同一次執行內,現況與改前之比(兩次):改一個點,5 萬點 0.58、0.58,20 萬點 0.61、0.54,已凍結 0.48、0.50;切換一組顯示,5 萬點 0.65、0.64,20 萬點 0.78、0.75,已凍結 1.10、0.92(看不出差別).

- **沒有解決者**:平移停下後仍有一次停頓(上表第三列):20 萬點縮短,5 萬點看不出差別.此時 Vue 更新只占其中極小部分,推測為等待地圖重新繪製全部圓點;有顯示卡之機器未量.改圖徵資料時仍走訪該型別之全部內容.
  以 `$set`、`$delete` 增刪 `opt` 之頂層鍵,或整個換新 `opt`,仍走訪全部圖徵:`opt` 本身之變更會通知全部監看,含各資料鍵之深層監看.未凍結之 20 萬點,其 Vue 更新約 0.8 秒(`$set` 一個未宣告之設定鍵 766 ms、整個換新 799 ms;改前 1527、1535 ms),5 萬點 100～128 ms(改前 205～239 ms).要在執行中變更之設定預先宣告於 `opt` 即不受影響;凍結 `points` 只免去 Vue 更新之走訪(5 萬點該段約 2 ms),防抖後之整份比對仍走訪全部點(滿載時實測 5 萬點主執行緒約 200 ms).
- **已知差異**(改前 → 現況):
  - 執行中把 `opt` 換成 `null`(不在正常用法內;前後皆因位姿寫回於 `null` 而拋錯):全部設定由停在舊值變為預設值;層級原為 6 者前後相同.
  - 點擊回呼與插槽 `point-popup`、`point-tooltip` 所得之 `point`:由第一層欄位唯讀、巢狀自訂欄位可寫,變為整體唯讀,改寫即拋 `TypeError`(嚴格模式).改前巢狀欄位可寫是 Vue 掛存取器之順序所致,寫入的是元件內部之副本,下一次資料變更即消失,故不保留.作法:改 `opt` 內之原資料,或把輸入值存在使用端自己之資料(README〈Breaking changes〉).
- **不採之作法**:每一組圖徵各自監看、只處理有變之組.改一個點與切換一組可再快數倍,但以索引把組換成已觀察之物件、之後再改該物件時,畫面不更新(改前與現況皆會更新).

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

## 重評條件(`opt` 雙向同步與深層監看之結構調整)

- **使用者裁定(2026-11-05)**:本套件**不重構**,採結構審計(2026-11-05)之選項 A——維持逐案修,補 3 項小修(僅 `name` 變更、僅地形倍率變更不整組重建;移除只寫不讀之 `panelBaseMapsTemp`)、1 份契約文件(README〈`opt` 位姿契約〉)與下列重評條件;**`opt` 雙向同步(R12)與單一深層監看之結構不動**(2026-12-25:監看已依下表第 3 列之條件收窄為設定與圖徵資料分開監看〔R23〕,雙向同步之結構不動).2026-11-06 已完成(見 `rulebook_basemap.md` R8 之〈2026-11-06 修訂〉與 README).
- **審計之判讀(留作重評之基準)**:`opt.zoom`/`opt.center` 同時是輸入與輸出(位姿雙向同步),且任何 `opt` 變更皆走訪整個 `opt` 再全量重推(深層監看);此為真實之結構債,但近期多數問題與它無關(比對 2026-10-16 以來之行為修正提交:7 筆中 2 筆源自此結構,其餘為獨立之功能缺口與第三方包裝問題);R12 機制自 2026-10-16 起未再變動.**已知代價**:使用端陷阱 T1~T5、T7、T8 以文件告知而非消除(README〈`opt` 位姿契約〉);大資料時走訪成本以凍結 `points` 緩解(2026-12-25 起平移與改已宣告於 `opt` 之設定不再走訪圖徵資料,R23;改圖徵資料、增刪 `opt` 之頂層鍵、整個換新 `opt` 時仍走訪,凍結仍有益).
- **重評條件**(閾值為審計提案,成立即依右欄改走,不得因「已裁定不重構」而略過):

| 條件 | 成立時改走 |
| --- | --- |
| 出現新的位姿類**使用端回報**(README〈`opt` 位姿契約〉已寫明之行為不計;該文件完成前之回報一律計入) | 重開結構審計,評估單向資料流(停止寫回 `opt`,位姿改以事件與方法讀寫).2026-12-28 之父層取位寫回(R12-10)由套件自身之審查提出,不是使用端回報,未觸發本列 |
| 要新增任何位姿寫回欄位(R12-8;如 `opt.pitch`、`opt.bearing`,見 R11 L2) | 先改為單向資料流,再加欄位,不再擴大雙向同步 |
| 使用端實測 `moveend` 後 Vue 沖刷 ≥ 50 ms(約 5 萬點)且無法凍結資料 | 收窄監看.**已觸發並已執行(2026-12-25,R23)**:5 萬點、未凍結,平移停下之 Vue 更新 118～152 ms → 1～2 ms,20 萬點 695～731 ms → 1～2 ms(無頭 Chromium、沒有顯示卡).原定作法為 `watch.opt` 改監看「排除各資料鍵」之 computed,約 10 行;只這樣做會使未宣告而直接賦值之設定不再隨資料變更生效,故另加 `dataTick`、`optTick` 兩個計數 |
| 升 Vue 3,或姊妹元件 `w-leaflet-vue` 需同步重寫 | 併做單向資料流 |

- **反對理由(裁定時已知,留存)**:雙向同步已證為難做對之結構(2026-10-16 實作後外審抓到 4 個此機制內之功能缺陷,R12 有 8 條規則、19 項旗標與特例中 13 項屬它),`holdWriteBack` 已成冗餘之縱深防禦而保留,文件化不等於解決;且目前使用端少,為重構成本最低之時機.使用者全域原則「程式碼品質優先、破壞性變更由下游連帶修正」與「沒有已被觀察、後果具體之問題不主動做」之取捨由使用者裁量,2026-11-05 取後者.
- **未收進本輪、續留之項目**(另案,與本結構無關):底圖來源 `tileSize`/`scheme`/`bounds` 不可設(B7;`attribution` 於 2026-12-24 起可設,R22)、hillshade 與 terrain 同 url 時共用來源致陰影 DEM 精度較粗(F7)、terrain 缺時 hillshade 被靜默忽略(F8)、縮放鈕於邊界不顯示停用(D4,R11)、`opt.pitch`/`opt.bearing` 無輸入無寫回(L2,R11)、`e2e-movestate` E2E-M8 高負載偶發紅未查實.
