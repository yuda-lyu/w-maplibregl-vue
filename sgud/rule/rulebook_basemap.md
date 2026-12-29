# 規則帳本(底圖、地形與疊加層)

本檔為 `sgud/rule/rulebook.md` 之分檔(2026-11-06 依全域設定 sgud 過長整理):圖磚來源層級欄位、底圖/地形欄位與 JSDoc 對應、底圖欄位執行期變更之路徑、預設底圖、url 無效處理、疊加層 opacity、透明度預覽、內建清單之服務與來源標示(R22).節號與標題與拆分前一致,內容以搬移為主(同日另有修訂,標註 2026-11-06);索引與盤點指令說明見 `rulebook.md`.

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

## R14 疊加層 opacity 預設與值域單一擁有者

- **要求**:疊加層(`colorShade` 空字串)之預設透明度與值域只經 `basemapManager.getBaseMapOpacity(bm)`:`bm.opacity` 為數字或數字字串 → 夾在 0~1 之有限數(`0` 有效,不可視為未給);非數值/非有限(`NaN`、`±Infinity`、`'abc'`、`''`、布林、陣列)→ 依型別預設(vector **0.8**,raster/wms 及其餘 **1**);`type:'style'` 回 `null`(不支援:各層自帶 opacity,常為 zoom 表達式).渲染(vector/raster 建立與 paint 更新,共 4 個站點)與面板(經元件方法 `bmOpacity(bm)`)一律呼叫之;面板於 `type==='style'` 不渲染滑桿與百分比(互動指示符號兌現不了就移除).`getBaseMapOpacity` 不寫入使用者 `opt`(相較於 `computePanelBaseMaps` 補預設,後者會使 `syncBaseMapsToOpt` 首次顯隱切換時把 `opacity:0.8` 寫進父層 opt).
- **why**:HEAD 預設透明度有 5 個互不相知之擁有者:渲染端 4 處(vector 0.8、raster 1)符合 JSDoc 契約,面板 `:value`/百分比(`WMaplibreglVue.vue:98-99`)不分型別一律 1 → 未給 opacity 之 vector 疊加層面板顯示 100%、實繪 80%(X3);另 raster/wms 疊加層 `opacity` 為字串數字/超界/`NaN` 時,maplibre 驗證 paint 失敗(`raster-opacity: number expected, string found` 等)→ **整個圖層不被建立**,面板卻顯示 `50%`/`150%`/`NaN%`.對照 `imageSets[i].opacity` 已有夾限 0~1.
- **盤點**:`git grep -nE --untracked "bm\.opacity|\.opacity != null|get\(.*'opacity'" -- src/js/basemapManager.mjs src/components/WMaplibreglVue.vue` → 命中僅限:`getBaseMapOpacity` 內(`get(bm, 'opacity', null)` 為唯一讀取點,另其 JSDoc 一行)、`setOverlayOpacity` 之寫入(經 `readOverlayOpacity` 判定之數值,R21)與其 `setPaintProperty` 讀取(讀剛寫入之值)、`syncBaseMapsToOpt` 之 `Number.isFinite(bm.opacity)`,及 `imageSets[i].opacity` 之讀取(`numOpts.readImageOpacity`,屬影像集合,不屬本規則).HEAD:5 個獨立預設站點(`basemapManager.mjs:171,205,378,391`、`WMaplibreglVue.vue:98-99`)→ 改後 1.新增讀取 `bm.opacity` 之站點須改呼叫 `getBaseMapOpacity`,不得另寫 `get(bm,'opacity',…)`.
- **已知限制**:非疊加層(radio)之 vector 底圖亦以 0.8 繪製而面板無指示(L5);`setOverlayOpacity` 為寫入路徑,不經 `getBaseMapOpacity`,其值域由 R21 之 `readOverlayOpacity` 判定(無效或超界回 `false`、不寫入);`imageSets[i].opacity` 之夾限與非有限值處置見 R21.
- **範圍**:`getBaseMapOpacity` 適用所有 raster/wms/vector 條目之渲染(含底圖〔radio〕與疊加層),非僅疊加層:既有使用端若對底圖(radio)給字串數字/超界/`NaN` opacity,升版後同樣被夾限/視為未給(見〈圖台縮放範圍預設放寬〉C14);面板專屬變化(滑桿與百分比)僅疊加層.
- **測試**:U28(`getBaseMapOpacity` 各型別/值域)、U29(4 個渲染站點之 paint = `getBaseMapOpacity`)、E2E-O1–O4(面板滑桿 `value`、百分比文字與實繪 paint 三者一致,含 raster、wms、vector 三種 layerType;無效值圖層仍建立;style 型不顯示滑桿).連續調整(拖曳)期間之預覽見 R18.

## R18 疊加層透明度預覽 `previewOverlayOpacity`:只改地圖繪製,不回寫(Gitea #76)

- **要求**(使用端自帶圖層列表與滑桿,拖曳中地圖要即時跟著變、放開時才提交;使用端原本引用內部模組與元件私有欄位繞道):
  1. **公開方法與單一擁有者**:元件方法 `previewOverlayOpacity(name, val)` 為薄委派(`!this.map || !this.mapLoaded` 回 `false`),邏輯只在 `basemapManager.previewOverlayOpacity(map, baseMaps, name, val)`;使用端不得再引用 `basemapManager.mjs` 或 `panelBaseMaps`、`map` 私有欄位.
  2. **輕量**:一次預覽對地圖只呼叫 `getLayer` 與 `setPaintProperty` 各一次;**不寫** `baseMaps`(元件內部值)與 `opt`,不取 `getStyle`、不改 layout、不 `cloneDeep`、不 `baseMapsDataTemp`、不 `syncBaseMapsToOpt`、不 `$forceUpdate`,故不觸發 `opt` deep watcher(`changeOpt`).預覽前另比對一次底圖清單(R22 第 8 點);清單未改者不做其他事.
  3. **預覽是暫態,不改內部值**:預覽值不進 `baseMaps`,故底圖三條重套路徑(P1 `updateBaseMapPaint`、P2 `updateBaseMapsIncremental`、P3 `applyBaseMaps`)皆自 `getBaseMapOpacity(bm)` 設值,**未提交之預覽於重套時回到已提交值**;提交由使用端呼叫 `setOverlayOpacity(idx, val)` 或更新 `opt.panelBaseMaps.baseMaps[i].opacity`(走 P1).提案草案重用 `_setOverlayOpacity` 會改 `bm.opacity`:查證其後果(`tmp/wm76b/probe-draft.mjs` 以頁內暫代模擬該語意,非實跑草案碼;結果 `wm76-evidence/probe-draft.json`)——預覽期間內部值(0.3)≠ `opt`(未給),面板於下一次偶發重繪即顯示預覽值 `30%`(A1;違反「不重繪面板」);下一次無關之 `opt` 變更使 `changeOpt` 以 opt 為準把內部值覆蓋回已提交值,面板回 `80%`,而 `baseMapsDataTemp` 未同步 → 不重繪,地圖仍停在 0.3(A2:地圖與面板不一致).不改內部值時面板自始至終為已提交值 `80%`(B1、B2),且已滿足「放開時由 `setOverlayOpacity` 提交」「面板顯示已提交值」「重套圖層回已提交值」,故不改.另(讀碼推論,未實測):`opt` 未給 `baseMaps`(沿用執行期狀態)時,草案改的內部值會在下一次無關 `changeOpt` 被 `baseMapsChanged` 判為變更而 P1 套用,使未提交之預覽被靜默提交.
  4. **回傳 `true`/`false`,一律不拋錯、`false` 時不改繪製**:`map` 缺;`baseMaps` 非陣列(或含 `null`/`undefined` 元素);`name` 非非空字串;`val` 非有效數字(wsemi `isenum`:數字或十進位數字字串,去頭尾空白;不收 `NaN`、`±Infinity`、`'0x10'`、`'1e400'`、`''`、`'-'`、`null`、布林、陣列、包裝物件、BigInt、Symbol)或超出 0~1;名稱查無;**名稱對到多個條目**(同名疊加層、疊加層與底圖同名、內容完全相同之兩條目)——收嚴不擇一(process_principle 〇之一 原則 3);名稱對到底圖(`isestr(colorShade)`);`type:'style'`;圖層尚未加入(含 `url` 無效被 `applyBaseMaps` 略過者);地圖方法拋錯(style 未就緒).`colorShade` 未給者視為疊加層(與 `applyBaseMaps` 第二輪一致).
  5. **值域不夾限**:`val` 為「必須參數」,超出 0~1 回 `false`;與 R14 之 `bm.opacity`(opt 鍵,夾限)不同——依 dspec〈輸入參數之檢測機制〉K3(opt 鍵非預期改用預設/夾限;必須參數之非預期值〔含超出範圍〕為無效).檢測之值即使用之值:`isenum(val)` 後只用 `Number(val)`(K4),字串不直接交給 maplibre.
  6. **paint 屬性**:raster/wms → `raster-opacity`;vector 依 `layerType`:`fill-extrusion` → `fill-extrusion-opacity`、`line` → `line-opacity`、其餘(含未給)→ `fill-opacity`(與 `setOverlayOpacity`、`updateBaseMapPaint` 一致).
- **why**:`setOverlayOpacity` 回寫 `opt` 觸發 deep watcher → `changeOpt` 全流程,耗時隨 `opt` 大小、圖層數增長(實測見下),不適合逐幀呼叫.
- **效能實測(2026-11-04 wm76b,`tmp/wm76/measure.mjs`,headless Chromium;批次 100 次取平均、5 組取中位數;證據 `wm76-evidence/`)**:

| 情境 | `setOverlayOpacity` 同步段 | `setOverlayOpacity` 含 Vue 沖刷(nextTick) | 原生 `setPaintProperty` | `previewOverlayOpacity`(含沖刷) | 每 500 次 `changeOpt` 次數(`setOverlayOpacity`/預覽) |
| --- | --- | --- | --- | --- | --- |
| 範例頁原樣(11 層) | 0.061 ms | 0.85 ms(修後再量 0.66 ms) | 0.002 ms | 0.020 ms | 500 / 0 |
| 加大(71 層 + `opt` 內 2 萬筆無關資料) | 0.24 ms | 36.5 ms(修後再量 38.4 ms) | 0.003 ms | 0.062 ms | 500 / 0 |

  結論:差距屬實且隨 `opt` 與圖層數增長;提案引用之「70 ms/次」為其應用情境,範例頁原樣僅 0.85 ms,加大情境 37 ms 同量級.
- **已知限制**:①預覽為暫態:未提交且沒有重套時,地圖停留在預覽值(`opt` 變更但 `baseMaps` 無差異者,如地圖移動寫回 `center`,不重套 paint),使用端應以提交收尾;②預覽不論圖層可見與否皆設 paint,之後切為可見時顯示最後一次預覽值;③`type:'style'` 不支援(同 `setOverlayOpacity`);④同名一律 `false`(使用端應確保疊加層名稱唯一,或改用 `setOverlayOpacity` 以索引定位);⑤`setOverlayOpacity` 之值域判定與本方法同一函數(R21;索引定位、回寫 opt),其餘不納入本規則;⑥`basemapManager.mjs` 內 opacity→paint 屬性之對照另見 `setOverlayOpacity`、`updateBaseMapPaint`、`applyBaseMaps` 各一份(本函式為第四份,未收斂:依指示不動既有函式).
- **盤點**:`git grep -nE --untracked "previewOverlayOpacity" -- src` → `basemapManager.mjs`(定義 1)、`WMaplibreglVue.vue`(import 1、方法 1、檔頭說明 1);`git grep -nE --untracked "setPaintProperty\(id, prop" -- src` → 僅 `previewOverlayOpacity` 內 1 處.
- **測試**:`test/unit-previewOpacity.test.mjs` U62–U72(11 案:各型別 paint 屬性、輕量〔呼叫序列〕、值域與數字字串、無效值〔33 種加未給〕、名稱、同名、底圖與 style、地圖/圖層狀態、重複呼叫、預覽後提交、預覽後重套);`test/e2e-opacity.test.mjs` E2E-O5(實繪改變、`syncBaseMapsToOpt`/`$forceUpdate`/`changeOpt`/`applyBaseMaps` 皆 0 次、`opt` 與內部 `baseMaps` 序列化不變、面板仍為已提交值、無效輸入回 `false`)、O6(預覽後經 `setOverlayOpacity` 或 `opt` 提交)、O7(預覽後不提交,經 paint-only、增量、完整重建三路徑皆回已提交值)、O8(第二個元件實例:未載入回 `false`、底圖與同名回 `false`、一般疊加層逐幀預覽).
- **變異證明(2026-11-04,`tmp/wm76b/mutate.mjs`,逐一破壞後跑 `unit-previewOpacity`〔元件層跑 `e2e-opacity` O5–O8〕,結束必還原並以雜湊回驗)**:M1a `isenum`→`isnum`、M1b 移除有效數字檢測、M2 超界改夾限(提案原寫法)、M3 用原字串、M4 同名取最後一個、M5a 不擋底圖、M5b 不擋 style、M6 不查圖層存在、M7 catch 改外拋、M8 回寫 `bm.opacity`(提案草案語意)、M9a/b/c 錯誤 paint 屬性、M10 名稱比對放寬、M11 多取 style、M12 圖層 id 用錯索引、M13 不檢 `name`、M14 不檢 `baseMaps` 為陣列 → 皆被偵測(紅燈案例見證據);M15(略過非物件元素之守門)存活——等價變異:`null`/`undefined` 元素於 `baseMapKeys` 同樣使函式回 `false`,結果相同,保留為防禦性寫法.元件層變異見證據 `wm76-evidence/mutate-e2e.json`.

## R22 內建底圖清單之服務與來源標示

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

### 樣式檔之下載與恢復(`type` 為 `style` 者)

- **要求**:
  1. 首次要顯示時才下載;未顯示者不下載.可見者取得後即加入地圖,不等其他底圖.
  2. **失敗**有四種:連線中斷或非 2xx;內容不是樣式檔(不是 JSON、不是物件、沒有 `layers` 陣列);單次下載滿 30 秒仍未完成(含本體,即中止該請求);內容是樣式檔而 maplibre 套用時拋錯(移除已加入之部分、還原字型來源,並自全頁共用之已下載表移除;圖示來源未曾改動).四種之處置相同:底圖仍為可見時,於失敗後 3、10、30 秒各自動重新下載一次(各自上一次失敗起算,共 3 次),其後停止.
  3. 每一次**顯示嘗試**(首次下載與其後之自動再試,不論各次是哪一種失敗)只給一則固定文字之 `console.warn`(含底圖名稱,不含網址與堆疊).名稱取失敗當下可見之條目:兩條目同網址而改選者,用改選後之名稱.
  4. 停止後,只有再次點選該底圖(含切走再切回)或底圖設定之結構變更才開始新的顯示嘗試;切換其他底圖或疊加層、改名稱、順序或透明度皆不下載也不警告.
  5. **曾失敗之網址**(全頁共用之紀錄,失敗即記,下載成功即清除)其後之下載一律 `cache: 'reload'`:失敗之內容亦可能被瀏覽器快取(例:只帶 `Last-Modified` 之 200 HTML),照預設再試只會讀到同一份.未曾失敗者照瀏覽器預設.
  6. 過期結果一律不套用:每次下載各有一個中止控制器,逾時、切走、換清單、重新嘗試、銷毀時即中止並取消計時;回應到達時已中止者略過.加入地圖時再以當下清單之可見條目為準.回應到達時同一網址已由同頁他圖台取得者,該次回應不論成敗與內容皆不採用,以既有內容加入地圖,不覆寫、不刪除:他圖台可能已顯示該份,覆寫成無法套用之內容再移除,會使他圖台重新下載並警告.
  7. 補加只動該底圖自己之來源與圖層,插在清單順序所定之位置(先於它之底圖與疊加層之上,其餘圖層之下);不重建其他底圖,不重抓圖磚,不必重排資料圖層.
  8. **字型與圖示來源**(`glyphs`、`sprite`)全圖台只有一份:樣式檔加入地圖時,及已在地圖上之 `style` 型底圖由隱藏轉為可見時,改為該份之設定;與現值相同者不動作(不重載).內建五份相同,不受影響.地圖內實際之圖示須屬最後設定者,不得為先設定而較晚載入完成者;各事件之處置見下〈字型與圖示來源之設定時點〉.
  9. **保留之筆數**(2026-12-29 ml1881,晚於 1.0.153):全頁共用之已下載樣式檔最多 64 份(`STYLES_MAX`),逾者移除最久未使用者(取用即改列最新);曾失敗之網址最多 256 筆(`FAILED_URLS_MAX`),逾者移除最早者.已在地圖上之底圖不受移除影響;切回時圖層立即顯示,並重新下載以取得字型與圖示來源之設定.README 載明樣式依網址快取.
- **狀態與事件**(每個元件實例、每個網址各一份狀態;`成功` 之樣式檔與「曾失敗之網址」全頁共用.狀態只存於 `src/js/baseMapStyles.mjs`):

| 事件 | 未抓 | 抓取中 | 成功 | 失敗待再試 | 失敗停止 |
|---|---|---|---|---|---|
| 顯示(首載、勾選、`visible` 改為 `true`) | 下載 | 維持,不重複下載 | 圖層已在地圖上者改為可見,並改用該份之字型與圖示來源;不在者加入;不下載 | 不發生(離開可見即回未抓) | 不發生(同左) |
| 再次點選已選取者,或點選同網址之另一條目 | 不發生 | 維持 | 不變(另一條目之圖層照上列) | 取消計時,立即開始新嘗試 | 開始新嘗試 |
| 切走(取消勾選、改選他筆) | 不變 | 中止請求與逾時計時,回未抓;不警告,不記為曾失敗 | 圖層隱藏,保留供切回 | 取消計時,回未抓 | 回未抓 |
| 換清單(結構變更,整組重建) | 新清單內可見者下載 | 仍需要者沿用同一請求與逾時計時,依新清單加入;否則中止 | 重建時一併加入可見者 | 取消計時;仍需要者立即開始新嘗試 | 仍需要者開始新嘗試;否則回未抓 |
| 以內容完全相同之新清單再次套用 | 不變 | 維持 | 不變 | 維持計時 | 維持停止,不下載 |
| 底圖設定之其他變更(透明度、順序、名稱、他筆之可見) | 不變 | 維持 | 不變 | 維持計時 | 維持停止,不下載、不警告 |
| 同 key 換網址 | 以網址辨識:舊網址視同切走,新網址視同首次顯示 | 舊請求中止,結果不套用;新網址下載 | 舊圖層隨重建移除,新網址下載 | 取消計時;新網址下載 | 新網址下載 |
| 元件銷毀 | 不變 | 中止請求與逾時計時,不套用、不警告 | 不變 | 取消計時 | 不變 |
| 再試計時到期 | 不發生(已取消) | 不發生 | 不發生 | 重新下載,同一次嘗試不再警告;第 3 次仍失敗即停止 | 不發生 |
| 下載逾時(單次滿 30 秒) | 不發生 | 中止請求,視同一次失敗:記為曾失敗,排定再試或停止;遲到之回應不套用.其時同一網址已由他圖台取得者亦同,於 3 秒後直接加入、不下載 | 不發生 | 不發生(計時只在抓取中) | 不發生 |
| 同一網址已由同頁他圖台取得,本圖台之回應其後才到 | 不發生 | 該次回應(成功、非 2xx、內容不符或連線中斷)不採用:以既有內容加入地圖,不覆寫、不警告、不記為曾失敗 | 不發生 | 不發生(到期時直接加入) | 不發生 |
| 套用失敗(加入地圖時引擎拋錯) | 不發生 | 剛下載完成即套用而失敗:移除已加入之部分與已下載之樣式檔,記為曾失敗,視同一次失敗而計入同一次嘗試 | 由同頁他圖台下載、本圖台首次加入時失敗:處置同左,自此開始一次嘗試(一則警告,3 秒後重新下載) | 他圖台取得後於本圖台套用失敗:計入同一次嘗試,不再警告 | 同左,維持停止 |
| 底圖以外之變更(中心、層級等) | 不變 | 不變 | 不變 | 不變 | 不變 |

- **曾失敗之網址**之增減:上表凡「視同一次失敗」者(連線中斷、非 2xx、內容不符、逾時、套用失敗)即記入;下載成功即清除(其後套用失敗者再記入);切走、換清單、銷毀不增不減,故切走再切回之下載亦越過快取.
- **字型與圖示來源之設定時點**(「前一份」指地圖上尚未載入完成之圖示檔):

| 事件 | 字型來源 | 圖示來源 | 前一份未完成之圖示載入(只指本套件起始者;使用端以 `addSprite` 等自行起始者一律不碰) |
|---|---|---|---|
| 樣式檔加入地圖,全部來源與圖層皆成功 | 加入圖層之前設定(引擎於加入文字圖層時即檢查有無字型來源) | 全部加入成功之後才設定 | 設定前先中止 |
| 樣式檔加入地圖而引擎拋錯 | 還原為加入前之值;原無者還原為沒有字型來源 | 不碰 | 不碰(可見底圖之圖示照常載入完成) |
| 已在地圖上者由隱藏轉為可見 | 設定 | 設定 | 設定前先中止 |
| 該份之設定與現值相同,或該份未給(含陣列形式之 `sprite`) | 不動 | 不動 | 不碰 |
| 隱藏、改選非 `style` 型者、清單改為沒有 `style` 型者,而仍有其他可見之 `style` 型條目 | 不動 | 不動 | 不碰 |
| 同上,而已無任何可見之 `style` 型條目 | 不動 | 不動 | 中止,並記為未換上;不能中止者照常載入完成 |
| 其後再顯示,而該份之來源與現值相同但前次已中止 | 不動 | 重新設定(引擎於設定當下即記下來源網址,中止後仍回報為現行來源,只比對網址會誤判為已載入) | 已結束 |
| 前一份中止不及(已下載完、瀏覽器解碼中)而仍換上,現行者已結束 | 不動 | 以現行之來源重設 | 已結束 |
| 同上,而現行者未結束 | 不動 | 不重設(現行者完成時自會蓋回) | 已結束 |
| 同上,而樣式已非設定當時者(繪圖內容遺失後被引擎移除或換掉),或使用端已自行改設來源 | 不動 | 不重設 | 已結束 |
| 引擎之中止控制器或 `map.style.setSprite` 不存在、讀取拋錯或不能中止 | 照常設定 | 照常設定 | 不中止,不拋錯 |
| 元件銷毀 | 隨地圖銷毀 | 同左,其後不再重設 | 移除地圖之前先中止 |

- **圖示載入之中止**:引擎各次圖示載入各自獨立進行,先設定者較晚完成時會覆蓋後設定者之圖示,而引擎沒有公開之中止方法,故取其內部欄位 `map.style._spriteRequest`(依 maplibre-gl 6.22.0 之 `src/style/style.ts` `_loadSprite`).引擎於每一次載入結束(含中止)時一律清空該欄位,即使其時欄位已是後一份者;於下次設定時才讀則連續切換三份以上時中止不到中間者,故設定後即把該次之控制器記於 `baseMapStyles.mjs`(每個地圖一個),只中止所記者;欄位現有者可能是使用端以 `addSprite` 起始者,中止即使其圖示永不出現且沒有錯誤事件.圖示檔已下載完而解碼中者中止無效,可發生之時段等於解碼時間(512 像素見方約 4 毫秒,4096 約 300 毫秒),故以引擎之 `map.style.setSprite(網址, {}, 完成時)` 設定,完成而已被取代、且現行者已結束者重設現行者;沒有該方法時退回公開之 `map.setSprite`.只於現行者已結束時重設:否則重設會中止現行者,而現行者若也中止不及,完成時又重設,接連不止.樣式已換者不重設:引擎於繪圖內容遺失時移除 `map.style` 而留快照,此時設定圖示會清掉快照,內容恢復後全部圖層(含使用端之資料圖層)消失.重繪由引擎於載入結束時發出之樣式 `data` 事件觸發.上述內部介面於升版後改變時由 E2E-F13 轉紅.
- **站點全集(2026-12-24)**:下載、計時、警告、兩份全頁共用之紀錄與各地圖之圖示載入控制器只在 `src/js/baseMapStyles.mjs`(`createBaseMapStyleLoader` 之 `run`〔下載與逾時〕、`fail`〔全部失敗之唯一處置:警告、排定再試〕、`put`〔加入地圖,收回套用失敗之網址〕;`setBaseMapSprite(map, url)` 為唯一設定圖示來源之處,只由 `basemapManager.useStyleAssets` 與其自身之重設呼叫;`stopBaseMapSprite(map)` 由其自身與元件之 `removeMap` 呼叫;`haltBaseMapSprite(map)` 只由 `basemapManager.addBaseMapStyles` 於沒有可見之 `style` 型條目時呼叫,凡底圖之可見性、清單改變後皆會經過該處);`useStyleAssets` 之呼叫 3 次(`applyBaseMapVisible` 1、`addStyleGroup` 2〔加入圖層前只給字型來源、全部成功後給整份〕);`basemapManager.addBaseMapStyles` 只回傳內容無法套用之網址,不警告、不記狀態;元件 `initMap` 建立、`beforeDestroy` 以 `dispose()` 收尾;`showBaseMapStyles(restart)` 之呼叫處 5 個——`applyBaseMaps`(首載與整組重建;`true`:先前失敗者皆開始新嘗試)、增量路徑、`toggleOverlayVisible`、`switchBaseMap` 與 `reloadBaseMapStyle(idx)`(後兩者給該底圖之網址:先前失敗者只該網址開始新嘗試;`reloadBaseMapStyle` 由 radio 之 `click` 呼叫,因已選取之 radio 不發 `change`);僅 paint 之路徑不改變可見者,不呼叫.新增會改變底圖可見與否之路徑須呼叫 `showBaseMapStyles`.顯隱之套用只經 `basemapManager.applyBaseMapVisible(map, baseMaps, idx)`(增量路徑、切換底圖、切換疊加層共 3 處).
- **盤點**:`git grep -nE --untracked "fetch\(|setTimeout\(|console\.warn" -- src/js/baseMapStyles.mjs`(`fetch` 1、`setTimeout` 2〔逾時、再試〕、`console.warn` 1);`git grep -nE --untracked "'visibility'" -- src/js/basemapManager.mjs`(只在 `applyBaseMapVisible`);`git grep -nE --untracked "\.set(Sprite|Glyphs)\(|_spriteRequest" -- src ':!src/js/maplibreWorkerInline.mjs'`(`setSprite` 2 處〔引擎內部者與退回公開者〕與 `_spriteRequest` 皆只在 `baseMapStyles.mjs`、`setGlyphs` 2 處皆在 `basemapManager.mjs`).
- **測試**:`unit-baseMapStyles` SL1–SL20(下載器:狀態表各格、間隔與逾時以假時鐘驗、快取選項、警告之名稱、他圖台已取得後才到之回應、保留之筆數)、SA1–SA11(補加之位置、內容無法套用者、字型與圖示來源之設定時點、只中止本套件起始者、引擎介面形狀不符者、多個地圖互不影響、中止不及者之重設與其次數上限、不得重設之情形、沒有可見者時之中止)、SC1–SC18(元件各入口之接線、兩個圖台、連續切換與銷毀時之圖示載入、下載途中已無可見者或尚有其他可見者、切回樣式檔已不保留之底圖、重新下載後只補切一次);`unit-basemapManager` U91(繪圖環境遺失期間操作樣式檔底圖不拋錯);`e2e-basemapstyle` E2E-BS1–BS9(首載只請求可見者、他份不回應／延遲／失敗時可見底圖照常、一則警告與自動恢復、用盡後再次點選、切走與連續切換、銷毀、內容無法套用、逾時、字型與圖示來源);`e2e-fileprotocol` E2E-F8–F17(真 HTTP 伺服器供應而不掛 `route`:失敗內容已被瀏覽器快取時,自動再試與切走再切回皆取得新內容;本體一直未傳完者逾時中止;圖示檔較慢之底圖切走後、或勾選內容無法套用之疊加層後,畫面上之圖示仍為可見底圖所有;引擎之圖示載入可由上述欄位中止並於完成時通知;使用端自行加入之圖示不受影響;解碼途中改選與載入途中銷毀;下載途中清空清單或關閉最後一份者中止而再顯示時重新載入.Playwright 之 `route` 會停用 HTTP 快取,故不得改在掛替身之檔驗).
- **同頁多個圖台**:樣式檔與「曾失敗之網址」共用而工作各自獨立;抓取中、等待再試或已停止時同一網址已由他圖台取得者,於本圖台之回應到達、再試計時到期、可見性、順序、名稱或清單變更時直接加入,不再下載.
- **取捨**:①停止後不因透明度、名稱、順序等變更而重試,是因使用端可能逐幀寫入設定,重試會連續下載並連續警告;②以內容完全相同之新清單再次套用者視為沒有變更,不重新下載;③樣式檔內個別圖層之屬性不合規範時 maplibre 只發錯誤事件而不拋錯,其餘圖層照常顯示,不視為套用失敗.
- **已知限制(字型與圖示來源)**:①同時可見兩份以上來源不同之 `style` 型條目(底圖加疊加層)時,以最後變為可見者為準,其後隱藏該份亦不改回;②`sprite` 只支援字串形式;③設定圖示來源即取代引擎記下之來源清單,故使用端以 `addSprite` 加入者於改選底圖後仍可使用,但不再出現於 `getSprite()`,亦不能再以 `removeSprite` 移除;④非本套件起始而未完成之預設圖示載入(使用端自行以 `map.setSprite` 設定者)於改選底圖時不中止,較晚完成時其圖示會蓋上改選後之底圖,再切換一次即恢復;(繪圖環境恢復後引擎自行重載者,2026-12-28 起由 `resumeBaseMapSprite` 於 `style.load` 接手,改選時照常中止,R29);⑤中止圖示載入(改選、隱藏、清空皆同)時,引擎對圖磚正在等候而地圖內沒有之圖示各警告一次(`Image "…" could not be loaded`,同一文字全頁只一次);為引擎於載入結束時之固定處置,非錯誤,沒有公開之方法可免.
