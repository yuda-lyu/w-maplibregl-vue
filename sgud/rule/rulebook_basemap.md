# 規則帳本(底圖與地形)

本檔為 `sgud/rule/rulebook.md` 之分檔(2026-11-06 依全域設定 sgud 過長整理):圖磚來源層級欄位、底圖/地形欄位與 JSDoc 對應、底圖欄位執行期變更之路徑、預設底圖、url 無效處理、內建清單之服務與來源標示(R22).節號與標題與拆分前一致,內容以搬移為主(同日另有修訂,標註 2026-11-06);索引與盤點指令說明見 `rulebook.md`.

本檔於 2026-12-30 續拆為 `rulebook_basemap.md`(本檔)、`rulebook_basemap_style.md`、`rulebook_overlay.md`(只搬移,標題與內容不變);各條所在之檔見 `rulebook.md` 之索引,或以條號 Grep 本資料夾.

## R6 圖磚來源之層級欄位(minzoom/maxzoom)單一正規化

- **要求**:`baseMaps[i]` 與 `terrainMap.terrainSource`/`hillshadeSource` 之 `minzoom`/`maxzoom` 只經 `src/js/basemapManager.mjs` 之 `assignSourceZoomRange(spec, cfg, label, useMin)` 寫入 maplibre source;正規化只在 `toTileZoom(v, kind)`:數字或數字字串;非有限數(含 `Infinity`)、負數、非數值視為未給而**不寫鍵**;maxzoom 無條件捨去、minzoom 無條件進位;minzoom>maxzoom 時只捨 minzoom 並 `console.warn`(maxzoom 為保護性欄位).未給或無效者 source 與未支援前**逐鍵相同**(opt-in).
- **why**:①raster(tileSize 256)請求層級＝round(zoom+1)(maplibre `covering_tiles.ts:172-178`),服務層級有上限時未給 maxzoom 即請求不存在之層級——無地形時初載與平移新區域空白、有地形時仍每畫面報錯(2026-10-16 審計實測);②maplibre 對 source 數值只驗型別,`NaN` 被拒收即整個 source 不存在、負數則錯畫(實測);③小數層級之效果等同進位(`covering_tiles.ts:367,373-374`),故捨 max、進 min 方保守;④`cdbl` 經 lodash toFinite 會把 `Infinity` 轉成 `Number.MAX_VALUE`,須先判有限.
- **站點全集與判準(2026-10-16)**:vector 分支(`map.addSource(srcId, assignSourceZoomRange({ type: 'vector', url: u }, …))`)、raster/wms 分支(`assignSourceZoomRange({ type: 'raster', tiles, tileSize: 256 }, …)`)= min+max 已套;terrain、hillshade(`useMin=false`)= 只 max(**刻意不開放 minzoom**:DEM 低於 minzoom 時地形變平而非不顯示,`terrain_tile_manager.ts:288-292`,語義不同);style 分支 = 刻意不套(source 由 style JSON 自帶).hillshade 與 terrain 同 url 時共用 `terrain-src`,hillshade 自身欄位不生效(另案 F7).
- **盤點**:`Grep "assignSourceZoomRange\(" src/js/basemapManager.mjs` → 定義 1 + 呼叫 4(vector、raster/wms、terrain、hillshade);`Grep "\.(minzoom|maxzoom)\s*=" src/js/basemapManager.mjs` → 只在 helper 內(2 筆);`Grep "parseInt\(" src/js/basemapManager.mjs` → 0 筆(舊 `isnum`+`parseInt` 寫法已收斂).2026-10-16 實跑皆符.
- **測試**:`test/unit-basemapManager.test.mjs` U1–U14;e2e `test/e2e-basemapzoom.test.mjs` E2E-A、E2E-B.

## R7 底圖/地形設定欄位與 JSDoc 一一對應

- **要求**:`basemapManager.mjs` 讀取之 `bm.*`、`tsrc.*`、`hsrc.*`、`tm.*` 欄位皆須有 `src/components/WMaplibreglVue.vue` 之 `@vue-prop`(`opt.panelBaseMaps.baseMaps[i].*`、`opt.panelBaseMaps.terrainMap.*`);url 之說明依 type 分述.
- **盤點**:`Grep -o "\b(bm|tsrc|hsrc|tm)\.[a-zA-Z]+" src/js/basemapManager.mjs` 去重,另加 helper 讀取之三欄(`assignSourceZoomRange` 之 `minzoom`、`maxzoom`,`assignSourceAttribution` 之 `attribution`)→ 逐一對 `Grep "@vue-prop.*panelBaseMaps\.(baseMaps\[i\]|terrainMap)" src/components/WMaplibreglVue.vue`(2026-12-24:baseMaps[i] 13 項、terrainMap 9 項〔含 `terrainMap` 本身〕,皆對上;`attribution` 為本次新增).
- **站點全集(2026-12-24)**:bm:name、url、type、colorShade、visible、opacity、layerType、layer、layers、colorFillExtrusion、maxzoom、minzoom、attribution;tsrc/hsrc:url、encoding、tileSize、maxzoom、attribution;tm:terrainSource、hillshadeSource、exaggeration、hillshadeExaggeration → 皆已有 JSDoc.`defTerrainMap.terrainSource.layerType` 無程式讀取,為保留欄位,刻意不列 JSDoc(預設檔已加註).

## R8 底圖欄位執行期變更之路徑

- **要求**:`processPanelBaseMaps` 依差異函式分三路——僅 paint 欄位(`colorFillExtrusion`、`opacity`)→ P1 `updateBaseMapPaint`;僅 `visible`/`name`/順序(+paint)→ P2 `updateBaseMapsIncremental`(`name` 自 2026-11-06 起,見下〈2026-11-06 修訂〉);其餘一切欄位(含 minzoom/maxzoom 等 source 欄位)→ P3 `applyBaseMaps` 完整重建.新增 source 欄位不需改差異函式;識別鍵(`baseMapKeys`,見下〈識別鍵〉)與 layer/source id 不含 source 選填欄位.
- **識別鍵(`baseMapKeys`;2026-12-29 ml1881 改定,晚於 1.0.153)**:底圖之圖層與來源 id 為 `basemap-layer-<鍵>`、`basemap-src-<鍵>`,同一清單內之鍵一律不重複,且不因清單次序而變(內容完全相同者之間除外).
  1. 內容＝`type`、`url`、`layer`、`layerType`、`colorShade`、`layers` 六欄;鍵＝六欄以 `|` 相接後,非英數字元改為 `_`.
  2. 內容不同而所得之鍵相同者(如只差中文圖層名),**該群全部條目**於鍵後加 `_<內容之 md5 前 8 碼>`:只加其中幾條者,鍵即取決於次序.
  3. 內容完全相同者,第二個起加 `__2`、`__3`…;已為他人所用者(名稱本就以 `__2` 結尾)續增.不加雜湊者先取鍵,他人避開.
  4. 沒有相撞者之鍵只由第 1 點決定(升版不改其 id).
  5. 一輪處理只算一次鍵並往下傳(`createLayerIdsFinder`、`createBaseMapFinder`、`updateBaseMapPaint` 之 `idx` 未給即全部);不得於逐條目之迴圈內呼叫 `baseMapKeys`:每次皆走訪整份清單,條目多時計算量為平方.
  - why:改前相撞者以出現次序加尾碼,鍵隨次序而變:只換次序即被視為結構變更而整組重抓圖磚;尾碼又可與他條目之鍵相同(圖層名本就以 `__2` 結尾),其一不會加入地圖,顯隱與透明度作用於別條.
  - 盤點:`git grep -nE --untracked "baseMapKeys\(" -- src/js/basemapManager.mjs` → 定義 1、呼叫 7 列(`isBaseMapsStructuralDiff` 一列 2 次),皆在迴圈之外.
  - 測試:`unit-basemapManager` U84～U88(U86 釘住沒有相撞者之字面值).
- **盤點**:`Grep "BASEMAP_PAINT_STATE|stripPaint" src/js/basemapManager.mjs`(paint 清單只在此二處).
- **測試**:U5、U14;E2E-B(執行期加 maxzoom 即生效).
- **2026-11-06 修訂(ma327)**:`BASEMAP_PAINT_STATE` 加入 `name`(F5):僅 `name` 變更(含與可見性、順序、paint 同改)走 P2 增量,不重建、不重抓圖磚,面板名稱照常更新;`name` 與 source 欄位(maxzoom/minzoom 等)同改仍走 P3.`name` 為純顯示欄位(圖層 id 由 `baseMapKeys` 衍生,不含 `name`).測試:`test/unit-diffpath.test.mjs` UD1~UD5、`test/e2e-diffpath.test.mjs` E2E-D1(正向)、E2E-D2(負向).
- **2026-12-26 修訂(at1664,R24 第 8 點)**:`BASEMAP_PAINT_STATE` 另加 `logo`、`attributionInline`、`attributionCollapsible`(只供底部資訊列顯示,處置同 `name`);`attribution` 不在其中,改它仍完整重建.測試:`test/unit-attributionBar.test.mjs` AC6b、`test/e2e-attributionbar.test.mjs` E2E-B7.
- **地形倍率就地路徑(F10,2026-11-06 修訂)**:僅 `terrainMap.exaggeration` 變更時,`computePanelBaseMaps` 回 `terrainExaggerationOnly: true`,元件呼叫 `basemapManager.updateTerrainExaggeration(map, terrainMap)` 以同來源 `map.setTerrain({ source: 'terrain-src', exaggeration })` 就地更新(不移除/重建 DEM 來源、不重抓 DEM、hillshade 不動);就地條件不成立(無 `terrain-src`、地形未啟用或非指向該來源、`setTerrain` 拋錯)回 `false`,改走 `applyTerrain` 整組重套.倍率解讀(數字字串、非數值預設 1.5)與 `applyTerrain` 共用 `getTerrainExaggeration`.**探測依據**(2026-11-06 一次性實測,腳本未入版控):整組重套 1 次 DEM 請求、2 次 `terrain-src` dataloading;同來源就地 `setTerrain` 0 次請求、0 次 dataloading,`getTerrain().exaggeration` 1.5→2→3 確實生效.測試:`unit-diffpath` UD6~UD12、`e2e-diffpath` E2E-D3(正向)、D4(負向)、D5(後備);`e2e-runtime` E2E-012 之範例頁按鈕 `tuneTerrain` 一併改 `hillshadeExaggeration`,使其仍走整組重套(否則僅改倍率走就地路徑,E2E-012 之「重套後 hillshade 疊序」變成空驗).
- **已知限制**:地形除 `exaggeration` 外之任一欄位變更(含 `hillshadeExaggeration`)仍整組重套(F10 只收倍率,未擴大);Vue2 以一般賦值新增鍵不觸發 deep watcher,須 `$set`.

## R9 預設底圖之層級須符合服務實況

- **要求**:`src/js/defBaseMaps.mjs` 中服務層級有上限之 raster 預設必帶 `maxzoom`.
- **修訂(2026-10-16,圖台上限放寬至 22 後)**:原「OpenStreetMap 19 級有實圖 = 不需」之前提是圖台被寫死 ≤18(256px 圖磚於地圖層級 z 請求 round(z+1) 級,地圖 ≤18.49 時圖磚 ≤19)——R11 把圖台預設上限放寬至 22 後該前提**失效**:OSM 於 z≥20 回 400(30 bytes `Bad Request`,無 CORS 標頭,不補則放大過 18.5 即空白並報 CORS 錯誤),故 OSM 須 `maxzoom: 19`.
- **站點全集(2026-10-16 以 curl 抽驗;2026-12-24 清單改版後)**:OpenTopoMap = `maxzoom: 17`(18 級起回固定佔位圖「max zoom layer = 17」且無 CORS 標頭,未帶時每畫面 24 則 CORS 錯誤);OpenStreetMap = `maxzoom: 19`(z16~19 實圖、z≥20 回 400);style 型別 = 不適用(自帶);vector(OpenFreeMap Buildings)= TileJSON 自帶(`maxzoom:14`,放大靠 overzoom);地形 DEM = 沿用 13(保守,不動).
- **盤點**:對每個未註解之 raster 預設以 `curl -s -o /dev/null -w "%{http_code} %{size_download}"` 抽驗 18~23 級是否為實圖(不同座標大小相同且 md5 相同即佔位圖;HTTP 400 即服務無該級);另 `Grep "maxzoom" src/js/defBaseMaps.mjs` 須見 OSM 19、OpenTopoMap 17.
- **使用端自訂底圖**:本套件不替自訂 raster/wms 補 `maxzoom`;服務層級有限者放大過其層級後空白並報錯,須自行加 `baseMaps[i].maxzoom` 或以 `opt.maxZoom` 限制圖台(見〈圖台縮放範圍預設放寬〉).
- **測試**:U15、U27、`unit-defBaseMaps` DB3.

## R10 baseMaps 之 url 無效條目略過

- **要求**:`applyBaseMaps` 內 `bm.url` 非非空字串之條目一律略過並 `console.warn`,不拋例外、不影響其他條目(與地形/陰影之 `isestr(url)` 對稱).
  - **算不出識別鍵者同此**(2026-12-27 mn1482b,晚於 1.0.148):非物件之條目、有欄位無法轉為文字者(`Symbol`、無 `toString` 之物件),`baseMapKeys` 對其回 `null`,各使用處以 `null` 略過(`isBaseMapsStructuralDiff` 亦然:無圖層可重建者不列入比對,否則有兩個以上無效條目時,只改其他條目之顯隱也會整組重套;測試 U82).`applyBaseMaps` 於移除既有圖層**之前**先算完全部識別鍵:其後才拋錯者,既有底圖已移除而新的未加入,地圖成為空白.
- **why**:未檢查時 `u.startsWith`/`u.includes` 拋 TypeError,中斷 `applyBaseMaps`(此時舊 source 已全移除),初載時更中斷 load 處理器其後之地形、資料圖層與 idle 登記.
- **盤點**:`Grep "isestr\(bm\.url\)" src/js/basemapManager.mjs` → `addBaseMapLayer` 開頭 1 處;`git grep -nE --untracked "baseMapKeys\(|keys\[(k|idx)\] === null" -- src/js/basemapManager.mjs`.
- **測試**:U16、U78.

## R31 圖磚網址之組成

- **要求**(2026-12-29 ml1881,晚於 1.0.153):
  1. **由設定值組成之查詢參數一律編碼**.WMS 之 `layers` 經 `encodeWmsLayers`:以逗號分段,逐段 `encodeURIComponent` 後接回;已是百分號編碼者(可解碼且解碼後不同)保持原樣,不重複編碼.冒號與斜線於查詢字串內合法(如 `工作區:圖層`),保持原字,既有設定之網址因此不變.無法轉為文字者(如 `Symbol`)拋錯而略過該條目(R10).
  2. **`{s}` 全部代入**:同一圖磚網址內各處用同一子網域(`a`、`b`、`c` 各一個網址).
- **why**:未編碼者,名稱含 `#`、`&` 時其後之內容不屬該參數,服務收到之圖層名不同;`{s}` 只代入第一處者,其餘留在網址內而請求失敗.
- **站點全集**:以設定值組成查詢參數者只有 WMS 一處;其餘網址(樣式檔、TileJSON、DEM、圖示)照使用端所給,只補 `https:`.
- **盤點**:`git grep -nE --untracked "encodeURIComponent|[?&][A-Za-z]+=\\$\{" -- src/js src/components ':!src/js/maplibreWorkerInline.mjs'` → `basemapManager.mjs` 2 列(`encodeWmsLayers`、組成 WMS 網址處);`git grep -nF --untracked "{s}" -- src/js/basemapManager.mjs` → 1 列.
- **測試**:`unit-basemapManager` U89(各字元之編碼,且以 `URL` 解出者等於原名稱)、U90.

## R22 內建底圖清單之服務與來源標示

本節之 〈樣式檔之下載與恢復〉 已分冊,所在之檔見 `rulebook.md` 之索引.

- **要求**:
  1. **清單**(`src/js/defBaseMaps.mjs`):只收免金鑰、免權杖且條款允許之服務;需權杖者由使用端自行申請並於 `opt.panelBaseMaps.baseMaps` 給網址.底圖之名稱與順序固定為 `OpenFreeMap(淺灰)`、`OpenFreeMap(明亮)`、`OpenFreeMap(自由)`、`OpenFreeMap(峽灣)`、`OpenFreeMap(深色)`、`OpenStreetMap`、`OpenTopoMap`,疊加層 `OpenFreeMap Buildings` 在其後;**恰一筆底圖可見**,為 `OpenFreeMap(淺灰)`.本套件與 `w-leaflet-vue` 皆依兩套件共同之清單規格,改名稱、順序或網址須先改該規格,再兩邊一併改.
  2. **網址**(底圖清單與內建地形)一律以 `https://` 開頭(`//` 於 `file://` 頁面變成 `file://…`).`OpenStreetMap` 只用 `https://tile.openstreetmap.org/{z}/{x}/{y}.png`,不用子網域.範例頁(`src/App*.vue`)自給之 OpenStreetMap、OpenTopoMap 亦須如此,並各帶 `maxzoom` 與 `attribution`.
  3. **來源標示**:raster 條目必帶 `attribution`(文字依該服務之條款);`style`、`vector` 沿用服務 TileJSON 自帶者,不重複給.內建地形(`defTerrainMap.mjs` 之 `terrainSource`)亦帶.欄位之讀取只在 `basemapManager.assignSourceAttribution(spec, cfg)`(非有效字串視為未給,不寫入 source).
  4. **顯示**:`mapCore.createMap` 給 `attributionControl: { compact: false }`(不收合);右下角只放行該控制項,使用端自行 `addControl` 者維持隱藏.目前可見之底圖、疊加層與啟用中之地形才列;皆無來源時整行不出現.
  5. **讓位**:底部兩角之面板容器以下緣外距讓出該行之**實際高度**(`attribHeight`,由 `watchAttribution` 以 `ResizeObserver` 取得;折行時為多行之高,不出現時為 0,面板距底仍為 10px).不得呼叫 `map.resize()`(R16-6).圖台過矮而上方面板延伸至底部時,該行疊在面板之上(`z-index: 11`).
     **事件 `attrib-height`**(2026-12-26,晚於 1.0.146):同一高度亦供使用端之自有面板讓位,改變時送出(px,折行為多行之高,不出現為 0;初始視為 0 而不送).`attribHeight` 於 `ResizeObserver` 回呼內立即更新;事件以 `setTimeout` 0 延後,送出當下才讀高度,與上次所送相同者不送,同一輪多次改變只送最後一次.延後之原因:處理函數改變其他受觀察元素之尺寸時,於回呼內同步送出(含微任務,仍在同一次尺寸通知之內)會使瀏覽器發出 `ResizeObserver loop …` 錯誤.**送出後再讀一次高度,與所送不同者於下一次重繪後再檢查**:瀏覽器只在尺寸與上次通知時不同才通知,處理函數使高度回到該值者(通知時 40、送出時 60、處理函數改回 40)沒有通知,使用端會停在 60;等重繪才檢查,每次都改變高度者每次重繪最多送一次.只在 `watchAttribution` 送出、`beforeDestroy` 取消(銷毀後不再送出),不另掛觀察者.
  6. **e2e 不連外網**:未自給 `baseMaps`、`terrainMap` 之頁面(含首頁預設範例)一律以 `test/tools/e2eBaseMapLocal.mjs` 之 `routeBaseMapLocal(ctx)` 供應五份 style JSON、TileJSON、向量與 raster 圖磚、DEM;須在 `routeCdnLocal(ctx)` **之前**呼叫(後註冊者優先).預設底圖為 `style` 型,其圖層可能晚於首次 `idle` 加入,故截圖或點擊前另等 `waitBaseMapReady(page)`.**行為守門**:`launchE2eBrowser` 所給之瀏覽器記錄每個外部請求(`test/tools/e2eNetGuard.mjs`):①未由替身回應(`fulfill`)也未中止(`abort`)者留在名單;②處理函數以 `route.fetch()` 向外取回者,不論取回成敗、其後即使 `fulfill` 仍留在名單;③以 `route.continue()`、`route.fallback()` 之選項把請求改送外部網址者列入;④任一頁面之 WebSocket(`ws:`、`wss:`,非本機)一律列入(不經 `route`,亦不發 `request` 事件).全部 e2e 檔於 `afterEach` 以 `closeE2eBrowser(browser)` 關閉並斷言名單為 0,於檔末以 `after(assertE2eBrowsersClosed)` 斷言沒有已啟動而未經上述關閉之瀏覽器;自掛攔截而不套用替身者(`e2e-diffpath`、`e2e-numopts`、`e2e-fileprotocol`)亦同.
  7. **`opt.panelBaseMaps.baseMaps` 之給法**(2026-12-26,晚於 1.0.146):

     | 給法 | 結果 |
     |---|---|
     | 非空陣列 | 照用 |
     | 空陣列(首次或執行期) | 明確之無底圖:只有地圖底色(`#f0f0f0`),無底圖圖層與來源,不顯示底圖面板,不請求任何底圖資源(含樣式檔;抓取中者中止,其結果不套用) |
     | 未給、非陣列 | 首次用內建清單,其後沿用現行清單(現行為空清單者維持無底圖) |
     | 陣列內非物件之元素 | 略過而不拋錯;索引(面板、公開方法、寫回 `opt`)以略過後之清單為準 |

     使用端之清單只由 `configProcessor.getOptBaseMaps` 取得(`panelBaseMaps` 之自有鍵 `baseMaps`、以 `isarr` 判陣列、以 `isobj` 篩選),不以 `get(opt, 'panelBaseMaps.baseMaps')` 取得(會讀到繼承之鍵);給法之判定只在 `computePanelBaseMaps`,「首次」以沒有上次套用之快照(`baseMapsDataTemp` 為 `null`)認定,不以現行清單之筆數認定;不改寫傳入之 `opt`.面板以清單有無內容決定是否顯示,只有疊加層者照常顯示.`baseMaps` 與 `terrainMap` 各自判定:給 `[]` 而未給 `terrainMap` 者仍載入內建之遠端地形,完全不對外連線須給 `panelBaseMaps: { baseMaps: [], terrainMap: {} }`.無底圖時底圖色調為空字串,羅盤用深色圖標.
  8. **操作以執行當下之清單為準**(2026-12-26,晚於 1.0.146):opt 之監看於下一個微任務才執行,使用端換清單後於同一輪內即操作者,元件內仍是舊清單.
     - 面板操作與以底圖之索引或名稱定位之方法,執行之第一步呼叫 `flushOptBaseMaps()`:清單已改者(換成另一份,內容相同亦算;增刪、調換、就地改內容)先走監看所用之 `processPanelBaseMaps` 再執行;其後監看到來時已無差異,不再動地圖.
     - 判斷只在 `configProcessor.isOptBaseMapsChanged`,只比對底圖清單(8 筆約 20 微秒,100 筆約 0.3 毫秒),不讀取資料圖層.
     - 索引以處理後之清單為準,超出範圍、型別不合者依各方法既有之無效處置.
     - 寫回只寫到現行清單所由來之那一份:`computePanelBaseMaps` 回傳 `optBaseMaps`(使用端之各條目,索引與現行清單一致),`syncBaseMapsToOpt` 只寫入它,不重新讀 `opt`;使用端未給清單者為 `null`,不寫回.顯隱相同者不寫.
- **why**:2026-12-24 前預設底圖為需權杖之衛星影像服務,權杖一經重刷,已發布之版本即整片空白;各服務條款要求顯示來源,而原本隱藏四角全部控制項.
- **why(7,2026-12-26,Gitea #406)**:空陣列原視為未給而載入內建清單,使用端沒有「不要底圖」之給法,只能以佔位圖冒充底圖;封閉網路中則變成對內建服務連線並等到逾時.
- **why(8,2026-12-26)**:原以舊清單執行操作,再把舊清單之顯隱與透明度依索引寫進新清單:新清單原為可見之底圖被改為隱藏,面板與地圖皆錯.
- **服務條款(取用 2026-12-24)**:OpenFreeMap `https://openfreemap.org/`(不用金鑰、可商用、須標示來源、不保證可用);OpenStreetMap `https://operations.osmfoundation.org/policies/tiles/`(限用上列網址、須標示來源且不得藏於介面之下、網站不得關閉 `Referer`);OpenTopoMap `https://opentopomap.org/about`(標示文字固定);內建地形 `https://github.com/tilezen/joerd/blob/master/docs/attribution.md`.
- **站點全集(2026-12-24)**:`assignSourceAttribution` 之呼叫 4 處(`applyBaseMaps` 之 vector、raster/wms,`applyTerrain` 之地形、陰影);`addStyleGroup` 之呼叫 2 處(`applyBaseMaps`、`addBaseMapStyles`);`showBaseMapStyles` 之呼叫 5 處(見下〈樣式檔之下載與恢復〉);`flushOptBaseMaps` 之呼叫 5 處——`switchBaseMap`(radio 改選)、`reloadBaseMapStyle`(radio 點選)、`toggleOverlayVisible`(勾選框)、`setOverlayOpacity`(滑桿)、`previewOverlayOpacity`,刻意不套:由監看或載入呼叫之 `applyBaseMaps`、`showBaseMapStyles`、`syncBaseMapsToOpt`(已是處理之一部分)與只讀之 `bmOpacity`、`baseMapColorShade`;`routeBaseMapLocal` 套用 13 檔(`e2e-attribution`、`e2e-attributionbar`(2026-12-26)、`e2e-basemapstyle`、`e2e-basemapzoom`、`e2e-contextlost`(2026-12-28)、`e2e-displayorder`、`e2e-hover`、`e2e-movestate`、`e2e-opacity`、`e2e-optsync`(2026-12-28)、`e2e-ready`〔2026-12-26;不回應之圖磚與樣式檔由該檔自掛之替身扣住〕、`e2e-runtime`、`e2e-zoomrange`);刻意不套:`e2e-diffpath`、`e2e-numopts`(自掛 `**/*` 中止全部外部請求)、`e2e-fileprotocol`(測試頁自給 data URI 底圖,F8–F17 另由本機 HTTP 伺服器供應樣式檔與圖示檔).
- **盤點**:`git grep -n --untracked "assignSourceAttribution(" -- src`(定義 1、呼叫 4);`git grep -n --untracked "routeBaseMapLocal(ctx)" -- test`;`git grep -n --untracked "attributionControl:" -- src`(1 處);`git grep -n --untracked "closeE2eBrowser(browser)" -- "test/e2e-*.mjs"`與`git grep -n --untracked "after(assertE2eBrowsersClosed)" -- "test/e2e-*.mjs"`(皆每檔 1 處);`git grep -nE --untracked "(showBaseMapStyles|styleLoader\.(sync|dispose))\(" -- src/components`;(第 5 點之事件)`git grep -nE --untracked "genCheck\(|attribJobs" -- src/components`(5 行:兩事件 `attrib-height`、`attrib-note-height` 各 1;待執行之計時與重繪之登記 2,皆在 `watchAttribution`;`beforeDestroy` 全部取消 1);(第 7、8 點)`git grep -nE --untracked "getOptBaseMaps\(|isOptBaseMapsChanged\(" -- src`(定義各 1;前者收底圖面板之讀取器,呼叫 2,後者呼叫 1)、`git grep -n --untracked "flushOptBaseMaps()" -- src/components`(定義 1、呼叫 5)、`git grep -nE --untracked "opt, 'panelBaseMaps" -- src`(2 處:`isOptBaseMapsChanged` 與 `computePanelBaseMaps`,各只建一個讀取器並交給 `getOptBaseMaps`;他處不得自 `opt` 取底圖清單)、`git grep -n --untracked "baseMapsDataTemp: null" -- src`(1).
- **測試(第 5 點之事件、第 7、8 點)**:`unit-attribution` AT9–AT13(依序送出、同一輪只送最後一次、銷毀後不送、處理函數改變高度者於重繪後補送且每次重繪一次、處理函數內銷毀);`unit-baseMapStyles` SP1–SP8(第 8 點:五個方法 × 換清單、內容相同之另一份、就地改動、無效索引與不再給、拖曳滑桿期間換清單、繼承者與空陣列、未改者不重跑且不讀資料圖層、操作途中又換);`e2e-ready` E2E-R8(處理函數使高度回到上次通知時之值)、E2E-R10(同一輪換清單後操作、以滑鼠拖曳滑桿途中換清單);`unit-noBaseMaps` NB1–NB7(各種給法 × 首次、已有現行清單、現行為空清單逐格,元件接線,寫回同一筆,面板之出現條件,未給欄位之預設);`e2e-ready` E2E-R3–R5(執行期清空與恢復、對外請求 0 筆與未給 `terrainMap` 之對照、樣式檔抓回前清空)、E2E-R6–R7(高度與折行,自有面板依事件移動而無 `ResizeObserver` 錯誤,銷毀).
- **測試**:`unit-defBaseMaps` DB1–DB7(名稱與順序、唯一可見、網址、`maxzoom`、來源標示、範例頁自給之底圖與頁內全部字串〔DB4b 掃描全部 `src/App*.vue`,DB4c 其反向自測〕、套件內容之權杖樣式掃描與其反向自測、內建地形網址);`unit-attribution` AT1–AT8(欄位寫入各型 source、地圖選項);`unit-e2eGoto` G4(e2e 各檔皆先掛本替身,並經守門關閉與檔末斷言)、G5(守門之判定)、G6(未經關閉斷言之瀏覽器);`api-e2eLaunch` EL-07(以真瀏覽器核對 G5 替身之事件形狀);`e2e-attribution` E2E-T1–T5(預設底圖與切換、地形並列、900x600 與 360x640 之來源標示不與任一面板相交且不變淡、無來源時不出現與執行期增減、使用端自加之控制項維持隱藏、過矮圖台不被遮住);樣式檔之下載與恢復見下節.
- **已知限制**:①底圖服務連不上時,畫面不另顯示提示,只有 console 之一則警告(見下節);瀏覽器與 maplibre 自己之訊息不處理;②陰影 DEM 與地形同網址時共用地形來源,標示以 `terrainSource.attribution` 為準(F7);③底部面板依來源標示之高度上移後,於矮圖台(例:500×400 且有圖例)可能與上方面板相交;已裁定接受,不改版面;④(第 8 點)使用端把整個 `opt` 換成另一個物件者,父層重繪後元件才收到,同一輪內操作者仍以舊 `opt` 為準;⑤第 8 點只及於底圖清單;資料圖層之顯隱(圖層面板、`modifyItemsVisible`)另依 R28(2026-12-28).

- **底部資訊列(2026-12-26)**:`opt.panelAttribution.type` 為 `'bar'` 者,右下角容器隱藏,來源改列於底部資訊列,`attribHeight` 與 `attrib-height` 取該列之高度;見 `rulebook_attribution.md` 之 R24.本節之「來源標示不得收合」於該顯示方式由 `attributionCollapsible` 逐筆決定.

## R34 羅盤圖標之深淺

- **要求**(2027-01-02,晚於 1.0.159;同類套件 `w-leaflet-vue` 之規則相同):
  1. `panelCompassRose.iconSrc` 有給者用它;`withPanel` 為 `true` 者用 `iconSrcDark`;其餘依底圖之色調,`'dark'` 用 `iconSrcLight`,否則用 `iconSrcDark`.
  2. 底圖之色調＝清單中可見且 `colorShade` 為非空字串之**最後一張**:清單後者疊於前者之上,羅盤背後看得到的是它.疊加層(`colorShade` 為空字串)不計;皆無者為 `''`.
- **why**:同時顯示數張底圖時,取第一張者依的是被蓋住之底圖,深色底圖上出現深色圖標而看不清.
- **站點全集**:`WMaplibreglVue.vue` 之 `baseMapColorShade`(色調)、`useIconCompassRose`(選圖標)各 1 處.
- **盤點**:`git grep -nE --untracked "\.colorShade" -- src/components` → 3 列:模板以 `colorShade` 分底圖與疊加層 1,選項說明 1,`baseMapColorShade` 1.
- **測試**:`unit-contourFuns`〈羅盤圖標之深淺〉(兩張與三張、後者或前者隱藏、疊加層、皆無;面板改選後隨之改變;`iconSrc` 與 `withPanel`)、`unit-noBaseMaps`(沒有底圖).
