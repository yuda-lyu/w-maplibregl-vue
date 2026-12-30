# 規則帳本:位姿(`opt` 寫回與輸入正規化)

本檔為 `sgud/rule/rulebook.md` 之分檔(2026-11-06 依全域設定 sgud 過長整理):`opt`↔地圖寫回迴圈(含實作後站點表)、`opt` 輸入正規化.節號與標題與拆分前一致,內容以搬移為主(同日另有修訂,標註 2026-11-06:R12 要求首行與實作後站點表、新增〈重評條件〉);索引與盤點指令說明見 `rulebook.md`.

本檔於 2026-12-30 續拆為 `rulebook_pose.md`(本檔)、`rulebook_zoom.md`、`rulebook_optwatch.md`(只搬移,標題與內容不變);各條所在之檔見 `rulebook.md` 之索引,或以條號 Grep 本資料夾.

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
