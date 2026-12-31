# 規則帳本(三維模型)

本檔為 `sgud/rule/rulebook.md` 之分檔,收錄三維模型圖層 `opt.modelSets`、建圖時之檢視設定與建圖失敗之處理.索引見 `rulebook.md`;用法、選項、限制之對外說明以 README〈三維模型〉〈地圖建不起來〉為準,本檔只記程式須長成什麼樣.

## R33 三維模型圖層 `opt.modelSets`

- **要求**(晚於 1.0.156):
  1. **元件本體不含引擎**:元件與其匯入者不得匯入 `three` 與 `src/js/model/`;引擎(`src/js/model/modelEngine.mjs`)為獨立產物 `dist/w-maplibregl-vue-model.umd.js`,由使用端以 `opt.modelEngine` 給入.元件只轉交設定(`renderModelSets`),與引擎之介面為 `(map, { onError, findPlace }) → { setSets, restore, pick, dispose }`.沒有給 `modelSets` 者不建立引擎、不加圖層、不建立執行緒、不說明任何事.引擎不能用(未給、拋錯、介面不符)者同一函數只試一次、只說明一次,其餘資料照常.
  2. **模型資料不進 `opt` 也不進響應式**:只以函數 `getModel` 給入.設定只由 `modelSets.mjs` 之 `readModelSets` 讀取,只讀所列各鍵(R21);`modelSets`、`modelEngineNow`(上次處理時之引擎函數)、`modelMsgs`(上次處理時之說明)、`modelLayer`、`modelEngineBad` 為元件之非響應式屬性.`readModelSets` 之第二個引數收取略過與重複之說明,未給者印於主控台.三個鍵 `modelSets`、`modelSetsClick`、`modelEngine` 皆在 `dataWatchs`(R23).
  3. **載入只由 `getModel` 之參照決定**:首次要顯示時載入,參照改變才重新載入;載入途中移除或換掉者,較晚到達之結果一律捨棄.換模型者,新者可顯示時才移除原者;新者有誤時不留下原者(與一開始即有誤者相同).
  4. **座標**:x 真東、y 真北、z 海拔高,公尺,相對於 `origin`.水平公尺以 WGS84 於該緯度之兩個曲率半徑換為經緯度(用球半徑者,北緯 24 度之南北向差 0.4%,10 公里差 39 公尺);垂直沿用 maplibre 之公尺,使與地形一致.矩陣以雙精度相乘後才轉單精度.
  5. **三種投影同一條路徑**:`modelMatrix.mjs` 之 `calc` 依 `projectionTransition` 混合墨卡托(`fallbackMatrix`)與球面(`mainMatrix`,原點之切平面)兩個矩陣,二者之 w 皆為像素深度.畫面位置與同經緯度之標記相差 1px 內,跨層級 8 之過程逐格成立.背面以 `clippingPlane` 判定,只在完全為球面時判.
  6. **疊序只有一份**:圖徵型別之清單與模型應在之位置只在 `layerOrder.mjs`(`FEATURE_TYPES`、`getFeatureRank`、`findModelPlace`),重排、點擊讓位、底圖之插入位置(`basemapManager`)與模型皆由此取得.引擎於 `styledata` 事件內移回,該格即以新次序繪製;元件不另呼叫.影像因 `displayOrderByType` 為 `false` 而在圖徵之上者,留在模型之上.
  7. **不與地圖比深度**:模型恆在其下各層(底圖、地形、立體建物、影像)之上.全部模型共用自己之近、遠裁切面(地圖者只顧及地面,沿用時地下之模型會被切掉).地形開啟或球面時先畫到離屏畫布再疊上,不清除地圖之深度(其後之圖層要用);其餘直接清除深度.
  8. **資料有誤者不畫**:`readModel` 於主執行緒只看結構,`readMeshs` 於執行緒內逐元素檢查(索引小於頂點數、有限數、絕對值不逾 `COORD_MAX`),皆在上傳前.有誤者整個模型不顯示,以 `onError` 說明一次是哪個部位之第幾個元素,**不含資料內容**.可轉換之型別轉換,不改寫也不取走使用端之陣列.部位之樣式以 `Map` 存放,只認自有鍵(`constructor`、`__proto__` 可作為部位之 key).
  9. **執行緒不能用者仍要顯示**:建構拋錯、非同步載入失敗、CSP 不允許者,進行中與其後之各件皆改於主執行緒執行同一組函數(`readMeshs`、`findSkins`)並略過簡化,說明一次.時限只計程式之載入(`ready`),不計計算,故不隨資料量誤判.一次一件、一件一個執行緒,做完即終止;Blob 網址於載入後即釋放.簡化程式庫於匯入時即啟動 WebAssembly,只可由執行緒之進入點匯入.
  10. **簡化只在移動中**:軟體繪圖者一律,其餘於連續數格過慢後啟用.停下後之第一格即為完整模型,地圖之 `idle` 不早於它;不另設補畫之計時器.
  11. **繪圖環境遺失(R29)**:引擎以捕獲階段之 `webglcontextlost` 先移除自己之圖層(引擎不保存 custom layer 並為其印警告),恢復後由元件之 `restoreModels` 加回並重新上傳,不重新呼叫 `getModel`.renderer 每次建立有數張貼圖不會釋放,故圖層移除後再加入者沿用同一個.
  12. **使用端函數內可能銷毀元件**:`getModel`、`modelEngine`、點擊回呼返回後先判是否已銷毀.
  13. **點選**:只有看得到之部位可點,一律以完整模型計算;同一點有向量圖徵者由圖徵處理.多個模型間以深度比較遠近.
  14. **內嵌之執行緒原始碼**:`modelWorkerInline.mjs` 由 `toolg/gDistRollupWorkerFuncs.mjs` 產製(與 `maplibreWorkerInline.mjs` 同一腳本),不手改.改 `readModel`、`findSkins`、`simplifySkin`、`modelWorker` 四檔之任一者,或升級 `wsemi`、`three` 者(其函數一併打包)須重新產製,`unit-workerBuild` WM1 比對.
  15. **共用界面**:兩部位之三角形三個頂點相同(座標先取到 1 公厘)而方向相反者只存一份,由相機看不到時不畫.切法不同(同一個四邊形切在不同之對角線)者不算共用,畫面相同而多畫.README 之範例、範例頁與 e2e 夾具之方塊皆須為共用者(MG13 驗 README 之範例),否則本條與[相機在模型內全部要畫]不會被測到.
  16. **圖層面板與 `modifyItemsVisible`**(晚於 1.0.157):一組一列,見 R28 第 7 點.

- **建圖設定與建圖失敗**(晚於 1.0.156):
  1. `computeViewOpt` 為 `antialias`、`maxPitch` 之單一讀取處.`antialias` 只有 `true` 才開啟,只於建圖時讀取.`maxPitch` 為 0～90,可於執行期變更;小於現行傾斜角時由地圖拉回,其補發之 `moveend` 不回寫位姿(同 `minZoom`,R12).
  2. 凡以最大傾斜角為基準者依現行之 `maxPitch`,不寫死 60:3D 指北針圓盤之角度為 `min(傾斜角 × min(0.72, 52 / maxPitch), 52)`,`maxPitch` 不逾 72 時與原式逐值相同.
  3. 建圖拋錯者(`createMap`):清除容器內之半成品,依序送出 `loading` 之 `false` 與 `map-error`(`{ message, reason }`),以同名插槽或預設文字說明.其後 `vm.map` 為 `null`,各公開方法、設定變更與銷毀皆不拋錯;`state` 維持 `moving`,`readyState` 不建立.判定與清除在 `mapError.mjs`,不放在 `mapCore.mjs`(測試以替身取代該檔).

- **盤點**:
  - `git grep -nE --untracked "from 'three" -- src ':!src/js/model/modelWorkerInline.mjs'` → 3 列,皆在 `src/js/model/`(`modelEngine`、`modelScene`、`simplifySkin`);`git grep -nE --untracked "js/model/" -- src ':!src/js/model/modelWorkerInline.mjs'` → 只有範例頁 `AppMDLModelSets.vue`.
  - `git grep -nE --untracked "FEATURE_TYPES|getFeatureRank|findModelPlace" -- src/components src/js/basemapManager.mjs` → 匯入 2 列,使用 6 列:重排 2、點擊讓位 2(`shouldDeferFeatureClick`)、模型點擊 1、底圖插入位置 1;另 `findModelPlace` 給入引擎 1 列.`git grep -nE --untracked "'(image|contour|polygon|geojson|polyline)-'" -- src ':!src/js/maplibreWorkerInline.mjs'` → 應為空(第二份前綴清單).
  - `git grep -nE --untracked "maxPitch" -- src/js src/components ':!src/js/maplibreWorkerInline.mjs'` → 讀取 `configProcessor`(定義 2 列)、建圖 `mapCore`(1 列),其餘在元件.
  - `git grep -nE --untracked "simplifySkin" -- src/js ':!src/js/model/modelWorkerInline.mjs'` → 匯入只有 `modelWorker.mjs`.

- **測試**:`unit-modelGeometry` MG1～MG17(檢查、共用面並與逐筆比對者對照、README 之範例)、`unit-modelMatrix` MM1～MM13(換算、顯示範圍、深度、射線、平面近似之偏差)、`unit-modelRunner` MR1～MR13(執行緒與改於主執行緒、取消、內嵌原始碼之實跑)、`unit-modelSets` MS1～MS14(設定、圖層位置、建圖設定與失敗)、`unit-modelLayer` ML1～ML12(元件之接線、建圖失敗之流程、重排與點擊讓位)、`unit-itemsVisible`〈三維模型(R33)〉(面板與方法)、`unit-workerBuild` WM1;`e2e-model` E2E-MD1～MD18(MD17、MD18 為面板)、`e2e-fileprotocol` E2E-F18(兩個 dist 檔)、E2E-F19(CSP 不許執行緒).

- **已知限制**(README 已載者不重述):
  - 引擎所加圖層之 id 固定為 `model-agg`,同一張地圖只可有一個引擎.
  - 半透明之部位依 `parts` 之次序由遠到近畫,不逐三角形排序:部位互相包覆或次序與實際上下相反者,疊合之先後不正確.
