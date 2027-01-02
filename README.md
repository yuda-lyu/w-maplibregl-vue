# w-maplibregl-vue
A vue2 wrapper for maplibre-gl.

![language](https://img.shields.io/badge/language-JavaScript-orange.svg) 
[![language](https://img.shields.io/badge/vue-2.x-brightgreen.svg)](https://github.com/vuejs/vue) 
[![npm version](http://img.shields.io/npm/v/w-maplibregl-vue.svg?style=flat)](https://npmjs.org/package/w-maplibregl-vue) 
[![license](https://img.shields.io/npm/l/w-maplibregl-vue.svg?style=flat)](https://npmjs.org/package/w-maplibregl-vue) 
[![npm download](https://img.shields.io/npm/dt/w-maplibregl-vue.svg)](https://npmjs.org/package/w-maplibregl-vue) 
[![npm download](https://img.shields.io/npm/dm/w-maplibregl-vue.svg)](https://npmjs.org/package/w-maplibregl-vue) 
[![jsdelivr download](https://img.shields.io/jsdelivr/npm/hm/w-maplibregl-vue.svg)](https://www.jsdelivr.com/package/npm/w-maplibregl-vue)

## 定位

以Vue2封裝maplibre-gl之互動式網頁地圖元件套件

## 何時用 / 不適用

- 適用:以單一 `opt` 顯示底圖(raster、wms、vector、style)、點線面、GeoJSON、影像與等值線圖層,含各類面板
- 適用:把以公尺為單位的三維網格(地層、隧道、建物等)放在地圖上,見[三維模型](#三維模型optmodelsets)
- 適用:需要 3D 地形、地球投影、點聚合、底圖清單中疊加層之透明度即時預覽,或讓 e2e 以 `state` 屬性判斷圖台是否靜止
- 不適用:只要輕量 2D Leaflet 地圖者,請用 w-leaflet-vue
- 不適用:座標轉換、內插等地理計算請用 w-gis;不需要地圖的三維模型(STL、VTP)檢視請用 w-threejs-vue

## API 一覽

<!-- wpt:api:start files=components/WMaplibreglVue.vue -->

| 名稱 | 參數 | 說明 |
| --- | --- | --- |
| WMaplibreglVue | [opt], [opt.center], [opt.zoom], [opt.minZoom], [opt.maxZoom], [opt.panelBackgroundColor], [opt.projection], [opt.maxPitch], [opt.antialias], [opt.displayOrderByType], [opt.popupPosition], [opt.tooltipPosition], [opt.panelsOrder], [opt.popupResize], [opt.popupResize.resizable], [opt.popupResize.resizeModes], [opt.popupResize.minWidth], [opt.popupResize.minHeight], [opt.popupResize.width], [opt.popupResize.height], [opt.clusterPoints], [opt.clusterPointsRadius], [opt.clusterPointsMaxZoom], [opt.clusterPointsLevelNum], [opt.clusterPointsLevelValues], [opt.clusterPointsLevelRadius], [opt.clusterPointsLevelFillColors], [opt.clusterPointsLevelLineColors], [opt.clusterPointsLevelLineWidths], [opt.clusterPointsLevelTextSizes], [opt.clusterPointsLevelTextColors], [opt.panelBaseMaps.show], [opt.panelBaseMaps.baseMaps], [opt.panelBaseMaps.baseMaps[i].name], [opt.panelBaseMaps.baseMaps[i].url], [opt.panelBaseMaps.baseMaps[i].type], [opt.panelBaseMaps.baseMaps[i].colorShade], [opt.panelBaseMaps.baseMaps[i].visible], [opt.panelBaseMaps.baseMaps[i].opacity], [opt.panelBaseMaps.baseMaps[i].layerType], [opt.panelBaseMaps.baseMaps[i].layer], [opt.panelBaseMaps.baseMaps[i].layers], [opt.panelBaseMaps.baseMaps[i].maxzoom], [opt.panelBaseMaps.baseMaps[i].minzoom], [opt.panelBaseMaps.baseMaps[i].attribution], [opt.panelBaseMaps.baseMaps[i].attributionInline], [opt.panelBaseMaps.baseMaps[i].attributionCollapsible], [opt.panelBaseMaps.baseMaps[i].logo], [opt.panelBaseMaps.baseMaps[i].logo.src], [opt.panelBaseMaps.baseMaps[i].logo.width], [opt.panelBaseMaps.baseMaps[i].logo.height], [opt.panelBaseMaps.baseMaps[i].logo.href], [opt.panelBaseMaps.baseMaps[i].logo.title], [opt.panelBaseMaps.baseMaps[i].colorFillExtrusion], [opt.panelBaseMaps.position], [opt.panelBaseMaps.width], [opt.panelBaseMaps.maxWidth], [opt.panelBaseMaps.height], [opt.panelBaseMaps.maxHeight], [opt.panelBaseMaps.stopWheel], [opt.panelBaseMaps.terrainMap], [opt.panelBaseMaps.terrainMap.terrainSource.url], [opt.panelBaseMaps.terrainMap.terrainSource.encoding], [opt.panelBaseMaps.terrainMap.terrainSource.tileSize], [opt.panelBaseMaps.terrainMap.terrainSource.maxzoom], [opt.panelBaseMaps.terrainMap.terrainSource.attribution], [opt.panelBaseMaps.terrainMap.exaggeration], [opt.panelBaseMaps.terrainMap.hillshadeSource], [opt.panelBaseMaps.terrainMap.hillshadeExaggeration], [opt.panelLabels.show], [opt.panelLabels.position], [opt.panelLabels.type], [opt.panelLabels.backgroundColor], [opt.panelLabels.lineColor], [opt.panelLabels.textColor], [opt.panelLabels.textColorSecondary], [opt.panelLabels.title], [opt.panelLabels.lng], [opt.panelLabels.lat], [opt.panelLabels.zoom], [opt.panelLabels.zoomDigits], [opt.panelLabels.useItems], [opt.panelLabels.width], [opt.panelLabels.maxWidth], [opt.panelLabels.height], [opt.panelLabels.maxHeight], [opt.panelCompassRose.show], [opt.panelCompassRose.position], [opt.panelCompassRose.size], [opt.panelCompassRose.withPanel], [opt.panelCompassRose.iconSrcLight], [opt.panelCompassRose.iconSrcDark], [opt.panelCompassRose.iconSrc], [opt.panelCompass3d.show], [opt.panelCompass3d.position], [opt.panelCompass3d.size], [opt.panelCompass3d.text.faceNorth], [opt.panelCompass3d.text.reset2d], [opt.panelZoom.show], [opt.panelZoom.position], [opt.panelZoom.backgroundColor], [opt.panelZoom.backgroundColorHover], [opt.panelZoom.iconColor], [opt.panelZoom.iconColorHover], [opt.panelZoom.lineColor], [opt.panelZoom.text.zoomIn], [opt.panelZoom.text.zoomOut], [opt.panelScale.show], [opt.panelScale.position], [opt.panelAttribution.type], [opt.panelAttribution.inlineKinds], [opt.panelAttribution.showMs], [opt.panelAttribution.height], [opt.panelAttribution.maxWidth], [opt.panelAttribution.maxHeight], [opt.panelAttribution.backgroundColor], [opt.panelAttribution.lineColor], [opt.panelAttribution.textColor], [opt.panelAttribution.textColorSecondary], [opt.panelAttribution.iconColorActive], [opt.panelAttribution.text], [opt.panelItems.show], [opt.panelItems.position], [opt.panelItems.width], [opt.panelItems.maxWidth], [opt.panelItems.height], [opt.panelItems.maxHeight], [opt.panelItems.stopWheel], [opt.panelLegends.show], [opt.panelLegends.position], [opt.panelLegends.width], [opt.panelLegends.maxWidth], [opt.panelLegends.height], [opt.panelLegends.maxHeight], [opt.pointSets], [opt.pointSets[i].title], [opt.pointSets[i].msg], [opt.pointSets[i].key], [opt.pointSets[i].order], [opt.pointSets[i].visible], [opt.pointSets[i].type], [opt.pointSets[i].lineColor], [opt.pointSets[i].lineWidth], [opt.pointSets[i].fillColor], [opt.pointSets[i].size], [opt.pointSets[i].iconSrc], [opt.pointSets[i].iconSize], [opt.pointSets[i].iconAnchor], [opt.pointSets[i].popupAnchor], [opt.pointSets[i].tooltipAnchor], [opt.pointSets[i].points], [opt.pointSets[i].points[j].latLng], [opt.pointSets[i].points[j].title], [opt.pointSets[i].points[j].msg], [opt.pointSets[i].points[j].type], [opt.pointSets[i].points[j].lineColor], [opt.pointSets[i].points[j].lineWidth], [opt.pointSets[i].points[j].fillColor], [opt.pointSets[i].points[j].size], [opt.pointSets[i].points[j].iconSrc], [opt.pointSets[i].points[j].iconSize], [opt.pointSets[i].points[j].iconAnchor], [opt.pointSets[i].points[j].popupAnchor], [opt.pointSets[i].points[j].tooltipAnchor], [opt.pointSetsClick], [opt.polylineSets], [opt.polylineSets[i].title], [opt.polylineSets[i].msg], [opt.polylineSets[i].order], [opt.polylineSets[i].visible], [opt.polylineSets[i].lineColor], [opt.polylineSets[i].lineWidth], [opt.polylineSets[i].latLngs], [opt.polylineSetsClick], [opt.polygonSets], [opt.polygonSets[i].title], [opt.polygonSets[i].msg], [opt.polygonSets[i].order], [opt.polygonSets[i].visible], [opt.polygonSets[i].lineColor], [opt.polygonSets[i].lineWidth], [opt.polygonSets[i].fillColor], [opt.polygonSets[i].latLngs], [opt.polygonSetsClick], [opt.geojsonSets], [opt.geojsonSets[i].title], [opt.geojsonSets[i].msg], [opt.geojsonSets[i].order], [opt.geojsonSets[i].visible], [opt.geojsonSets[i].lineColor], [opt.geojsonSets[i].lineWidth], [opt.geojsonSets[i].fillColor], [opt.geojsonSets[i].geojson], [opt.geojsonSetsClick], [opt.contourSets], [opt.contourSets[i].title], [opt.contourSets[i].msg], [opt.contourSets[i].legendMsg], [opt.contourSets[i].order], [opt.contourSets[i].visible], [opt.contourSets[i].points], [opt.contourSets[i].thresholds], [opt.contourSets[i].gradient], [opt.contourSets[i].getColor], [opt.contourSets[i].lineColor], [opt.contourSets[i].lineWidth], [opt.contourSets[i].fillOpacity], [opt.contourSets[i].lineColorHover], [opt.contourSets[i].lineWidthHover], [opt.contourSets[i].fillOpacityHover], [opt.contourSets[i].changeStyleWhenHover], [opt.contourSets[i].legendNumDig], [opt.contourSets[i].legendTextFormater], [opt.contourSets[i].legendTextExtra], [opt.contourSets[i].polygonClipOuter], [opt.contourSets[i].polygonsClipInner], [opt.contourSets[i].polygonsContainInner], [opt.contourSetsClick], [opt.imageSets], [opt.imageSets[i].title], [opt.imageSets[i].msg], [opt.imageSets[i].key], [opt.imageSets[i].order], [opt.imageSets[i].visible], [opt.imageSets[i].image], [opt.imageSets[i].opacity], [opt.modelEngine], [opt.modelSets], [opt.modelSets[i].key], [opt.modelSets[i].title], [opt.modelSets[i].msg], [opt.modelSets[i].order], [opt.modelSets[i].visible], opt.modelSets[i].origin, opt.modelSets[i].getModel, [opt.modelSets[i].scaleZ], [opt.modelSets[i].lift], [opt.modelSets[i].parts], [opt.modelSetsClick] | WMaplibreglVue2 - 使用 MapLibre GL JS 重構的地圖組件（Vue 2） 事件:loading、attrib-height、attrib-note-height、map-error |

<!-- wpt:api:end -->

## Example
To view some examples for more understanding, visit examples:

> **all examples:** [web](https://yuda-lyu.github.io/w-maplibregl-vue/examples/app.html) [[source code](https://github.com/yuda-lyu/w-maplibregl-vue/blob/master/docs/examples/app.html)]

## 圖台移動狀態(根節點 `state` 屬性)

元件根節點提供唯讀屬性 `state`,供使用端與 e2e 偵測圖台是否仍在移動(平移、縮放、飛行、投影切換),比照 [w-component-vue](https://github.com/yuda-lyu/w-component-vue) WDrawer 的 `state` 語彙(進行式為過程、終態為落定)。只新增屬性,不改變既有外觀、行為與動畫時間。

| 值 | 意義 |
| --- | --- |
| `moving` | 移動中。初次載入完成前亦為此值;自 maplibre 的 `movestart` 起至 `idle` 止,涵蓋 `panTo`/`centerTo`、`easeTo`、`flyTo`、`jumpTo`、`zoomTo`、縮放按鈕、滾輪縮放、拖曳、羅盤、容器尺寸改變(resize)與投影切換(含自動投影於層級 8 的切換)。相機停止後仍等圖磚載入與繪製完成才轉 `idle`,故 `map.isMoving()` 為 false 時值仍可為 `moving`。 |
| `idle` | 靜止。maplibre 的 `idle` 事件(相機不在移動,且目前請求之圖磚皆已載入、繪製完成):此時 `map.isMoving()` 為 false、`map.loaded()` 為 true,中心、層級、投影不再改變。 |

轉換時點:

| 時點 | 轉換 |
| --- | --- |
| 元件掛載 | 初值 `moving` |
| 載入完成後的首次 `idle` | `moving` → `idle`(`loading` 屬性至遲於同一次重繪移除,見〈載入階段〉) |
| `movestart`(呼叫 `panTo`、`easeTo`、`flyTo`、滾輪、拖曳、縮放鈕、resize 等) | → `moving`,呼叫後下一個微任務即反映於 DOM |
| 靜止時收到滾輪事件 | → `moving`(搶在 `movestart` 之前:maplibre 滾輪縮放自首個 wheel 事件到 `movestart` 約 40~80ms) |
| 投影切換(`opt.projection` 變更、自動投影跨層級 8、使用端 `getMapObject().setProjection`;maplibre `projectiontransition`,可無相機移動) | → `moving` |
| 相機已停、仍在等 `idle` 時收到滾輪事件 | 維持 `moving`(與靜止時收到滾輪事件相同:等該滾輪的 `movestart`,最多 600ms) |
| maplibre `idle` 事件 | → `idle`(滾輪已到而 `movestart` 未至時的 `idle` 不採計,`state` 不會先轉 `idle` 再轉 `moving`) |
| 逾時後備 | 相機停止(`moveend`)3000ms 後仍未收到 `idle`(圖磚逾時未載完、繪製被暫停等)→ `idle`;滾輪事件後 600ms 內地圖未開始移動(如層級已達上下限)→ `idle`;其間再有滾輪到達者,相隔逾約 400ms 才重新起算 600ms,較密之連續滾動不重新起算,滾動停止後隨 maplibre 之 `idle` 落定,但滾輪到達時仍在等 `idle` 而其後也還沒收到者,照原本的等待繼續;逾時當下地圖仍在移動(長動畫、持續手勢)則續等 |

e2e 偵測用法(Playwright;建議替元件根節點加上自己的 class 以限定範圍,避免與其他帶 `state` 屬性的元件混淆;以 Playwright 啟動 Chromium 系瀏覽器之建議作法見〈Testing〉):

```js
// 操作後等圖台靜止再讀數值或截圖: 觸發操作(點擊、page.mouse.wheel、呼叫 panTo)當下,state 已轉為 moving,
// 故接著等 idle 不會讀到操作前的舊值
await page.locator('#btnPanTo').click()
await page.locator('.my-map[state="idle"]').waitFor()
// 此時 map.isMoving() 為 false 且 map.loaded() 為 true

// 使用端程式亦可直接讀取
let isIdle = wmaplibreglvue.$el.getAttribute('state') === 'idle'
```

連續滾輪時,某一次滾輪若恰在前一次移動的最後數十毫秒內到達(`map.isMoving()` 仍為 `true`),地圖會先停下、轉 `idle`,數十毫秒後才由該次滾輪再轉 `moving`。

注意:`state` 只反映相機移動與投影切換,不反映資料圖層(點、線、面)的增刪改;載入階段另有 `loading` 屬性,見下節。

容器尺寸改變(resize)由 maplibre 內建的尺寸追蹤(`trackResize`)單一來源處理,一次尺寸改變只發一組 `movestart`/`resize`/`moveend`(元件不另行偵測尺寸)。`state` 為 Vue 響應式屬性、於微任務更新:`moving` → `idle` 若於同一 JS 任務內完成(例如 resize 後同步重繪即達 `idle`),Vue 會合併更新,屬性不曾顯示 `moving`;此時地圖已靜止,維持 `idle` 即為真。使用端請等待 `idle`,不要等待 `moving` 出現。瀏覽器縮放等使 `devicePixelRatio` 改變、而容器 CSS 尺寸不變(固定像素容器)時,元件於視窗 `resize` 事件補一次 maplibre `resize()`,重算畫布解析度。另容器尺寸改變(例如父層改變元件之寬高)是由 `ResizeObserver` 於下一影格回呼才開始處理,改變容器之當下屬性仍為 `idle`;要等尺寸套用完成,請等畫布尺寸(`map.getCanvas().clientHeight` 等)或 maplibre 之 `resize` 事件,再等 `idle`。

## 載入階段(根節點 `loading` 屬性與 `loading` 事件)

元件掛載時根節點帶 `loading` 屬性(值為 `true`)並送出一次 `loading` 事件(`true`);載入結束時移除該屬性、送出一次事件(`false`),四角的面板於此時才出現。地圖 `load` 之後,下列任一先到即結束:

| 時點 | 說明 |
| --- | --- |
| maplibre 的首次 `idle` 事件 | 圖磚皆已載入、繪製完成 |
| `state` 轉為 `idle` | `state` 首次轉為 `idle` 的同一次重繪,`loading` 即已移除(`load` 之前就因逾時轉為 `idle` 者除外,仍等另外兩項) |
| 滿 3 秒 | 圖磚連線無回應,或使用者一直在移動地圖時亦然;此時 `state` 可能仍為 `moving` |

因此 `loading` 結束不代表圖磚已載完。要等圖磚載完才做的事(如截圖),請改用 maplibre 的 `idle` 事件:

```js
let map = wmaplibreglvue.getMapObject()
if (map.loaded()) shot()
else map.once('idle', shot)
```

`loading` 事件送出時,根節點的屬性與面板都還沒有重繪。處理函數要讀畫面(例如面板的尺寸)時,請等下一次更新:

```js
onLoading(loading) {
    if (!loading) this.$nextTick(() => this.readPanels()) // 此時 loading 屬性已移除、面板已出現
}
```

## WebGL 繪圖環境遺失

顯示卡重置、裝置休眠或同一頁的地圖太多時,瀏覽器會收回地圖的 WebGL 繪圖環境(`webglcontextlost`),地圖變成空白;通常隨後恢復(`webglcontextrestored`),地圖自行重建。元件已處理這段期間,使用端照常更改 `opt`、呼叫方法即可:

- **恢復後以當下的 `opt` 為準**。期間更改的底圖、資料圖層、顯隱、地形、投影、叢集設定,於恢復後補上;沒有更改者與遺失前相同,使用端先前自行加入的圖層也還在(`type` 為 `'custom'` 者除外,引擎不保存,請於 `style.load` 事件後加回)。[三維模型](#三維模型optmodelsets)由元件加回,不重新載入。
- 期間面板照常可操作。`opt.zoom`、`opt.center`、`opt.minZoom`、`opt.maxZoom` 照常生效與寫回,但平移等動畫到恢復後才進行。期間更改投影者,恢復前所給的位姿仍受原投影的範圍限制。
- 底圖的樣式檔、點的圖標在期間才下載完成者,恢復後顯示;期間下載失敗的樣式檔,恢復後立即重新下載。
- 期間不要直接對 `getMapObject()` 加入來源、圖層、圖片或更改投影:maplibre 會改用空白樣式,恢復後全部圖層消失。請等地圖的 `style.load` 事件(恢復後發出)再做。

| 項目 | 遺失期間 | 恢復後 |
| --- | --- | --- |
| `state` | 遺失本身不改變其值。期間移動地圖者照常轉為 `moving`;地圖停止繪製而沒有 `idle` 事件,故停下 3000ms 後才轉為 `idle`,動畫尚未走完者維持 `moving` | 地圖重設尺寸而轉為 `moving`,重建並繪製完成後轉為 `idle` |
| `loading` | 不重新出現。地圖載入完成前即遺失者維持 `loading` | 地圖載入完成前即遺失者,恢復並載入後才結束;其餘不變 |
| `previewOverlayOpacity` | 回傳 `false` | 照常 |

## 地圖建不起來(`map-error` 事件)

瀏覽器沒有 WebGL2(例如停用了硬體加速)等情形,地圖無法建立。元件依序送出 `loading` 的 `true`、`false` 與 `map-error`,並在圖台的位置顯示說明(晚於 1.0.156 的版本起;1.0.156 與更早的版本停在載入中而沒有說明)。

| `map-error` 的值 | 說明 |
| --- | --- |
| `reason` | `'webgl2'`:瀏覽器未提供 WebGL2;`'other'`:其他原因 |
| `message` | 原錯誤內容,供記錄用 |

預設的說明為英文,可用同名插槽改寫,插槽的引數同事件的值:

```vue
<w-maplibregl-vue :opt="opt" @map-error="onMapError">
    <template v-slot:map-error="{ reason }">
        {{ reason === 'webgl2' ? '此瀏覽器不支援 WebGL2,無法顯示地圖' : '地圖無法顯示,請洽系統管理者' }}
    </template>
</w-maplibregl-vue>
```

此時沒有地圖:`getMapObject()` 為 `null`,四角的面板不出現,更改 `opt` 與呼叫其他公開方法不拋錯也沒有作用。**`state` 屬性一直是 `moving`**,等待 `idle` 的程式(例如 e2e)請同時等 `map-error`。要再試一次,請重新掛載元件。

## 來源標示行之高度(`attrib-height` 事件)

圖台右下角的來源標示行(底圖與地形的資料來源;改用[底部資訊列](#底部資訊列optpanelattribution)時為該列)實際高度改變時,元件送出 `attrib-height` 事件,值為高度(單位 px):折行時為多行的高,該行不出現時為 `0`,初始即不出現者不送。元件自己的面板已自動讓出該行;疊在圖台上的自有面板可依此事件讓位,不必查詢元件內部的 DOM(層級見[自有面板的層級與讓位](#自有面板的層級與讓位))。例如把自有面板停在左下角的縮放鈕上方:

```vue
<template>
    <div style="position:relative; width:800px; height:500px;">
        <w-maplibregl-vue style="width:100%; height:100%;" :opt="opt" @attrib-height="attribHeight=$event"></w-maplibregl-vue>
        <!-- 79 = 四角面板與圖台邊緣的間距 10 + 縮放鈕的高 61 + 間隔 8 -->
        <div :style="{ position:'absolute', left:'10px', bottom:`${attribHeight+79}px`, zIndex:11 }">自有面板</div>
    </div>
</template>

<script>
import WMaplibreglVue from 'w-maplibregl-vue'

export default {
    components: { WMaplibreglVue },
    data: function() {
        return {
            opt: {},
            attribHeight: 0,
        }
    },
}
</script>
```

處理函數內可直接改變其他元素的位置與尺寸,不會引起瀏覽器的 `ResizeObserver loop` 錯誤。短時間內連續改變時只送最後的高度;元件銷毀後不再送出。處理函數若使該行的高度又改變(例如改變圖台的寬度而使文字折行),會在下一次重繪後再送出改變後的高度,每次重繪最多送一次。

## 底部資訊列(`opt.panelAttribution`)

來源標示有兩種顯示方式,以 `opt.panelAttribution.type` 選擇:

| `type` | 顯示方式 |
| --- | --- |
| `'strip'`(預設) | 右下角的來源標示行,全部常駐;比例尺為獨立面板 |
| `'bar'` | 圖台底部的一列:由左而右為比例尺、底圖服務的標誌、來源文字與「圖資來源」鈕;點該鈕開啟面板,逐層列出來源 |

```js
opt: {
    panelAttribution: {
        type: 'bar',
        inlineKinds: ['baseMap'], // 只有底圖的來源直接列出, 其餘列於面板; 不給則全部直接列出
    },
    panelBaseMaps: {
        baseMaps: [
            {
                name: '底圖甲',
                url: 'https://tile.example.com/{z}/{x}/{y}.png',
                colorShade: 'light',
                visible: true,
                attribution: '&copy; <a href="https://example.com/copyright">Example</a>',
                logo: { src: 'https://example.com/logo.png', width: 65, height: 20, href: 'https://example.com', title: 'Example' }, // 服務要求標誌者
            },
            {
                name: '底圖乙',
                url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
                colorShade: 'light',
                visible: false,
                maxzoom: 19,
                attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
                attributionCollapsible: false, // 服務條款不許收合者
            },
        ],
    },
}
```

- **放得下就列於列內,放不下時浮於列上**。浮動的文字顯示 `showMs`(預設 5000 毫秒,自文字真正出現在畫面上起算)後,或使用者一操作地圖,就收進「圖資來源」面板。換底圖等使來源文字改變時,重新顯示一次。
- **`attributionCollapsible: false` 的來源一直看得到**:一律直接列出,放不下時一直浮於列上並折行。內建清單的 `OpenStreetMap` 與 `OpenTopoMap` 已設定。自給底圖清單者請依服務條款自行給定。
- **面板列出所有未隱藏的圖層**,與底圖面板的勾選一致,包含目前縮放層級下不繪製者、服務或樣式檔自帶的來源、啟用中的地形,以及以 maplibre 方法自行加入的來源。下載失敗的樣式檔不列。
- **來源文字只保留**文字、連結(`http:`、`https:`、`mailto:`)與 `b`、`strong`、`i`、`em`、`span`、`br`、`sup`、`sub`;這些標籤的屬性與其他標籤一律去除,連結都開新分頁。此規則只用於資訊列,`'strip'` 仍由 maplibre 處理。
- 顏色、高度、面板尺寸與文字皆可設定,欄位見 [docs](https://yuda-lyu.github.io/w-maplibregl-vue/module-WMaplibreglVue.html)。縮放按鈕的顏色由 `opt.panelZoom` 的 `backgroundColor`、`backgroundColorHover`、`iconColor`、`iconColorHover`、`lineColor` 設定,可與資訊列配成同一色系;提示文字由 `opt.panelZoom.text` 的 `zoomIn`、`zoomOut` 設定。

### 自有面板的層級與讓位

元件的根節點不自成堆疊層,故疊在圖台上的自有面板與元件內的各項直接比較 `z-index`:

| 元件內的項目 | `z-index` |
| --- | --- |
| 四角面板(底圖、圖例、縮放按鈕等) | 10 |
| 右下角的來源標示行、底部資訊列 | 11 |
| 浮於資訊列上的來源文字、「圖資來源」面板 | 12 |

**自有面板請給 11 以下**。給 12 以上者會蓋住「圖資來源」面板,使用者可能點不到它的關閉鈕,也可能讀不到不可收合的來源。

不可收合的來源在窄圖台放不下時,會一直浮在資訊列上方。自有面板層級較低,下緣會被該文字蓋住,可依 `attrib-note-height` 事件讓位:值為該文字在資訊列上方所占的高度(單位 px,含與資訊列的間距 10),沒有這種文字時為 `0`,初始即沒有者不送。會自行收起的來源文字與「圖資來源」面板不計,自有面板才不會隨之上下移動;但與不可收合者併成一段顯示的文字,在收起之前會暫時計入,收起後再送出較小的值。送出的時機同 `attrib-height`。

```vue
<w-maplibregl-vue :opt="opt" @attrib-height="barHeight=$event" @attrib-note-height="noteHeight=$event"></w-maplibregl-vue>
<!-- 自上緣起排列的自有面板: 下緣止於資訊列與一直浮著的來源文字之上 -->
<div :style="{ position:'absolute', left:'10px', top:'10px', maxHeight:`calc(100% - ${barHeight+noteHeight+20}px)`, overflowY:'auto', zIndex:11 }">自有面板</div>
```

使用限制:

- `showMs` 小於 5000 者,可能不符 OpenStreetMap 基金會的來源標示指引。
- `opt.panelScale.position` 於 `'bar'` 無作用,比例尺固定在列的左側。
- 底部兩角的面板只讓出資訊列本身的高度,不隨浮動文字移動。浮動文字與「圖資來源」面板會避開縮放按鈕;圖台很窄而角落另有寬面板(如圖例)時,為了仍可閱讀,會疊在該面板之上。一直浮著的來源文字高過圖台時,於框內捲動。
- 圖台窄到放不下比例尺與標誌時,由右側裁去,「圖資來源」鈕留在列內。
- 右下角的來源標示行於 `'bar'` 時只是隱藏,仍由 maplibre 產生;來源文字含圖片者,該圖片仍會被下載。
- 來源要求的顯示方式依各服務條款為準,本元件不代為判斷。

## 圖層顯隱(圖層面板與 `modifyItemsVisible`)

圖層面板(`opt.panelItems.show` 為 `true`)列出六種圖徵清單(`pointSets`、`polylineSets` 等)與[三維模型](#三維模型optmodelsets)(`modelSets`)的每一組,使用者勾選時,元件改寫該組的 `visible`。要由程式一次決定全部組的顯隱,呼叫公開方法 `modifyItemsVisible(fun)`:

```js
// 只留點圖層, 其餘(含三維模型)皆隱藏
wmaplibreglvue.modifyItemsVisible((v) => v.updatePath.startsWith('pointSets.'))

// 只留點圖層, 三維模型維持原狀
wmaplibreglvue.modifyItemsVisible((v) => v.updatePath.startsWith('modelSets.') ? v.visible : v.updatePath.startsWith('pointSets.'))
```

| 項目 | 說明 |
| --- | --- |
| `fun(v, k)` | 逐組呼叫。`v` 為 `{ name, msg, order, visible, updatePath }`(標題、說明、排序、目前是否顯示、於 `opt` 的路徑如 `'pointSets.0.visible'`),`k` 為面板的列序 |
| `fun` 的回傳值 | `true` 為顯示,`false` 為隱藏。其他值(包括忘了寫 `return`)使該組維持原狀,並於主控台警告一次(每個元件一次) |
| 依據的清單 | 呼叫當下 `opt` 的清單:同一段程式先增刪、調換或換掉清單再呼叫者,以新清單為準 |

點面板的一列時亦以當下的清單為準:所點的組仍在清單內就切換它,已移除則不動作。整份清單以新物件重建者,有 `key` 的組以 `key` 認定,沒有 `key` 的組以位置認定。

三維模型的列:

- 一列為 `opt.modelSets` 的一組,沒有給 `order` 者列在各圖徵之後。各部位不分列,部位的開關仍由使用端改 `parts`。
- 缺少有效的 `origin` 或 `getModel` 的組不列;沒有給 `opt.modelEngine` 時全部不列,其後補上即列出;模型已顯示之後才移除 `opt.modelEngine` 者照列,因為模型仍在地圖上。`updatePath` 的數字為該組在 `opt.modelSets` 的位置,前面有不列的組時不等於列序。
- 切換只改變顯示,不重新載入模型。
- 面板沒有逐列隱藏的設定:已自備模型開關而不要這些列時,只能以 `opt.panelItems.show: false` 關閉整個面板。

## 連續調整疊加層透明度(`previewOverlayOpacity`)

使用端自帶圖層列表與透明度滑桿時,拖曳滑桿期間要地圖即時跟著變,放開時才提交完整狀態。元件的 `setOverlayOpacity(idx, val)` 會回寫 `opt`、同步內部 `baseMaps` 並重繪面板(`val` 須為 0~1 之有效數字,否則不改動任何資料並回 `false`),適合放開時提交,不適合逐幀呼叫(`opt` 愈大、圖層愈多,每次呼叫愈慢);拖曳中請改呼叫公開方法 `previewOverlayOpacity(name, val)`:只改地圖上該疊加層的繪製屬性,不回寫 `opt`、不改元件內部的 `baseMaps`、不重繪面板,可逐幀呼叫。

```js
// 拖曳中(input 事件): 以名稱定位, 即時預覽
slider.addEventListener('input', (e) => {
    wmaplibreglvue.previewOverlayOpacity('我的疊加層', e.target.value) // 回傳 true 表示已套用
})
// 放開時(change 事件): 提交 —— setOverlayOpacity 以索引定位(panelBaseMaps.baseMaps 的陣列索引)
slider.addEventListener('change', (e) => {
    wmaplibreglvue.setOverlayOpacity(idx, e.target.value)
    // 或直接更新 opt.panelBaseMaps.baseMaps[idx].opacity
})
```

| 項目 | 說明 |
| --- | --- |
| `name` | 疊加層名稱(`baseMaps[i].name`),須為非空字串,嚴格比對(不去空白、區分大小寫) |
| `val` | 透明度,須為 0~1 的有效數字(數字或數字字串,如 `0.3`、`'0.3'`);`NaN`、`Infinity`、`'abc'`、`''`、`null`、布林、`'0x10'` 等非有效數字,或超出 0~1(如 `1.5`、`-0.2`)一律回傳 `false`、不改繪製(不夾限) |
| 回傳 | `true`:已套用到地圖;`false`:未套用(不拋錯)。可由回傳值得知是否生效,逐幀呼叫不會洗版 console |
| 回傳 `false` 的情形 | 地圖尚未載入、[WebGL 繪圖環境遺失](#webgl-繪圖環境遺失)期間、查無名稱、名稱對到多個條目(同名疊加層,或疊加層與底圖同名,不擇一)、名稱對到底圖(`colorShade` 非空字串者)、`type` 為 `'style'`、圖層尚未加入(如 `url` 無效而被略過)、`val` 無效或超出 0~1 |
| 適用型別 | 疊加層(`colorShade` 空字串)的 raster、wms、vector(fill、line、fill-extrusion) |

預覽是暫態:

- 預覽只改地圖繪製,`opt` 與元件內部的 `baseMaps` 都不變,面板滑桿與百分比仍顯示已提交的值,直到呼叫 `setOverlayOpacity`(或更新 `opt`)提交。
- 若預覽後未提交,而底圖因 `opt` 變更被增量更新或重新套用(可見性、順序、`opacity`、`colorFillExtrusion` 或其他欄位變更),該圖層會回到已提交的值。
- 預覽不論該疊加層是否可見都會設定繪製屬性;之後切換為可見時,顯示的是最後一次預覽的值,因此預覽應以提交收尾。

## 三維模型(`opt.modelSets`)

把以公尺為單位的三維網格(地層、隧道、建物等)放在地圖上,可逐部位開關、調整透明度與點選。繪製引擎(three.js)為另一個檔案,由使用端以 `opt.modelEngine` 給入;沒有用到三維模型的頁面不必載入。

```vue
<template>
    <w-maplibregl-vue style="width:800px; height:500px;" :opt="opt"></w-maplibregl-vue>
</template>

<script>
import WMaplibreglVue from 'w-maplibregl-vue'
import modelEngine from 'w-maplibregl-vue/dist/w-maplibregl-vue-model.umd.js'

// 一個方塊: x 向東、y 向北、z 向上, 單位公尺, 由 origin 起算; 各面的頂點自外側看為逆時針
function genBox([x0, y0, z0], [x1, y1, z1]) {
    let faces = [
        { n: [0, 0, 1], vs: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]] }, // 上
        { n: [0, 0, -1], vs: [[x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]] }, // 下(與上面的切法相同)
        { n: [0, -1, 0], vs: [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]] }, // 南
        { n: [0, 1, 0], vs: [[x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1]] }, // 北
        { n: [1, 0, 0], vs: [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]] }, // 東
        { n: [-1, 0, 0], vs: [[x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1]] }, // 西
    ]
    return {
        position: Float32Array.from(faces.flatMap((f) => f.vs.flat())),
        normal: Float32Array.from(faces.flatMap((f) => f.vs.flatMap(() => f.n))),
        index: Uint32Array.from(faces.flatMap((f, i) => [0, 1, 2, 0, 2, 3].map((k) => i * 4 + k))),
    }
}

// 兩層地層: 表土厚 60 公尺, 其下為岩層; 兩者共用高程 -60 的界面
function getModel() {
    return {
        parts: [
            { key: 'soil', color: '#c99a5b' },
            { key: 'rock', color: '#6b7280' },
        ],
        meshs: [
            genBox([-500, -500, -60], [500, 500, 0]),
            genBox([-500, -500, -300], [500, 500, -60]),
        ],
    }
}

export default {
    components: { WMaplibreglVue },
    data: function() {
        return {
            opt: {
                center: [23.93, 120.92],
                zoom: 14,
                maxPitch: 85, // 可以更斜的角度觀看
                modelEngine,
                modelSets: [
                    {
                        key: 'strata',
                        title: '地層',
                        origin: [23.93, 120.92], // 模型座標 (0, 0) 所在的 [緯度, 經度]
                        getModel, // 給固定的函數, 不要在此寫成 () => {...} 後每次更新都換新的
                        visible: true,
                        parts: {
                            soil: { visible: true, opacity: 1 },
                            rock: { visible: true, opacity: 1 },
                        },
                    },
                ],
                modelSetsClick: ({ part, point }) => {
                    console.log(part, `高程 ${point[2]} 公尺`)
                },
            },
        }
    },
}
</script>
```

以按住滑鼠右鍵拖曳(或 `getMapObject().jumpTo({ pitch: 60 })`)傾斜地圖,即可看到側面。不以打包工具使用者,在 `w-maplibregl-vue.umd.js` 之外另載入 `w-maplibregl-vue-model.umd.js`,引擎為 `window['w-maplibregl-vue-model']`;沒有給 `modelEngine` 者模型不顯示,主控台有說明。

### 模型的設定

`opt.modelSets` 各元素:

| 鍵 | 說明 | 預設 |
| --- | --- | --- |
| `origin` | 必要。模型座標 `(0, 0)` 所在的 `[緯度, 經度]` | |
| `getModel` | 必要。回傳模型資料的函數,可為非同步。首次要顯示時才呼叫(`visible` 為 `false` 者不呼叫),其後只在換成另一個函數時重新載入 | |
| `key` | 識別名稱,須不重複。沒有給者以陣列的位置識別,調換次序時會重新載入 | |
| `title` | 標題,為[圖層面板](#圖層顯隱圖層面板與-modifyitemsvisible)該列的文字,點選時傳回 | `''` |
| `msg` | 說明,顯示在圖層面板該列標題之下 | `''` |
| `order` | 在圖層面板的排序用數字,與各圖徵的 `order` 一起由小到大排列。不影響模型之間的前後 | |
| `visible` | 是否顯示。圖層面板與 `modifyItemsVisible` 會改寫此值 | `true` |
| `scaleZ` | 垂直放大倍率,須大於 0 | `1` |
| `lift` | 整體抬升的公尺數,可為負值。先放大再抬升 | `0` |
| `parts` | 各部位的樣式,鍵為部位的 `key`,值為 `{ visible, opacity }`。沒有列出的部位為顯示、不透明 | |

`getModel` 回傳 `{ parts, meshs }`,兩者等長,同一位置為同一個部位:

| 鍵 | 說明 |
| --- | --- |
| `parts[i]` | `{ key, color }`。請由上而下排列,半透明時依此次序疊合。`color` 沒有給或無法解析者為 `#999999` |
| `meshs[i].position` | 各頂點的 `x, y, z`(東、北、上)依序排成一列,單位公尺,見[座標](#模型的座標) |
| `meshs[i].normal` | 各頂點的法向,長度同 `position`,只取方向。全為 0 者沒有明暗變化 |
| `meshs[i].index` | 各三角形的三個頂點編號,自外側看為**逆時針**。方向相反的三角形自外側看不到 |

- 資料以 `Float32Array`(`position`、`normal`)與 `Uint32Array`(`index`)最省時間與記憶體。其他數字的型別陣列與一般陣列也可以,會轉換一份;`normal` 給 `Int16Array` 者直接使用。`DataView` 與 `BigInt64Array` 不接受。
- 每個部位請給封閉的網格。相鄰部位的界面兩邊各給一份,頂點座標(差 1 公厘內)與三角形的切法皆相同、方向相反:元件只畫看得到的一面,關閉上面的部位即看到下面部位的表面。切法不同者(例如同一個四邊形,兩邊切在不同的對角線)畫面相同,但界面在看不到時也會畫,較慢。
- 資料有誤者(索引超出頂點數、座標不是有限數等),整個模型不顯示,主控台說明是第幾個部位的第幾個元素,例如 `modelSets[0].getModel: meshs[1].index[3] 超出頂點數 24`。不印出資料內容。
- 部位的 `key` 重複者共用同一組樣式,主控台有說明。
- 要換模型,換掉 `getModel`;只改 `parts`、`scaleZ`、`lift`、`origin`、`visible` 者不重新載入。資料不放進 `opt`,元件也不讀取其內容,故改其他設定時不因模型大小而變慢。

### 模型的座標

`x` 為真東、`y` 為真北、`z` 為海拔高,皆為公尺;`x`、`y` 自 `origin` 起算,依 WGS84 橢球換算到地圖。

**原點放在模型中央,座標給相對於原點的公尺,不要直接給大地座標**:顯示卡以單精度計算,在 270 萬公尺處只能分辨 0.25 公尺。絕對值超過 100 萬公尺者視為有誤而不顯示。

由平面投影座標相減者,方格北與真北有一個夾角,離中央經線愈遠愈大。以臺灣的二度分帶(中央經線 121 度,尺度 0.9999)為例,離中央經線 1 度、緯度 24 度處,夾角為 0.41 度,10 公里遠處差 71 公尺。請先轉正:

```js
let [lat0, lng0] = [23.93, 120.92] // origin
let [E0, N0] = [241856.3, 2647273.2] // origin 的平面投影座標
let g = (lng0 - 121) * Math.PI / 180 * Math.sin(lat0 * Math.PI / 180) // 夾角
let toLocal = (E, N) => {
    let [dx, dy] = [(E - E0) / 0.9999, (N - N0) / 0.9999]
    return [dx * Math.cos(g) + dy * Math.sin(g), dy * Math.cos(g) - dx * Math.sin(g)]
}
```

模型以原點處的平面近似地面,離原點愈遠,與真實位置差得愈多。下表為北緯 24 度、以原點為中心的正方形模型,各值為邊的中點/四角的最大差(公尺);範圍較大的模型請切成數塊,各給自己的原點:

| 半寬 | 平面投影時的水平差 | 地球投影時離開地面的高度 |
| --- | --- | --- |
| 1 公里 | 0.03 / 0.07 | 0.08 / 0.16 |
| 5 公里 | 0.9 / 1.8 | 2.0 / 3.9 |
| 10 公里 | 3.5 / 7.0 | 7.9 / 15.7 |
| 30 公里 | 31 / 63 | 71 / 141 |
| 60 公里 | 126 / 253 | 283 / 565 |

### 模型的前後與地形

- 模型畫在底圖、影像、地形與立體建物之上,在等值線、面、GeoJSON、線、點之下,**不與它們比遠近**:地下的模型不會被地面或地形遮住,在模型後方的點位也看得到。開啟或關閉地形,模型都完整顯示。
- 多個模型之間、同一模型的各部位之間,依遠近遮蔽。
- `opt.displayOrderByType` 為 `false` 時,影像依加入先後可能在點線面之上,這時也在模型之上。
- 高程為海拔公尺,不隨地形的 `exaggeration` 放大。地形有放大者,請把 `scaleZ` 設為相同倍率。

### 點選模型

點擊模型時呼叫 `opt.modelSetsClick`;同一點有點、線、面、GeoJSON 或等值線者,由該圖徵處理,不呼叫。看得到的部位才點得到,關閉與完全透明的部位點到其後方者。

| 引數的鍵 | 說明 |
| --- | --- |
| `part` | 部位的 `key` |
| `point` | 該處的模型座標 `[x, y, z]`,不含 `scaleZ` 與 `lift` |
| `modelSet`、`kmodelSet` | 所屬的 `{ key, title }`,與在 `opt.modelSets` 的位置 |
| `ev` | maplibre 的事件 |

公開方法 `pickModel({ x, y })` 取得圖台上一點(單位 px,左上角為原點)所見的部位,回傳上表除 `ev` 以外的各鍵,沒有模型者為 `null`。

### 觀看角度與平滑

- `opt.maxPitch`:地圖可傾斜的最大角度,0～90,預設 60。看地下的模型宜給 85。可隨時變更。
- `opt.antialias`:是否平滑邊緣,預設 `false`。只在建立地圖時讀取。沒有顯示卡的電腦開啟後會變慢。

### 速度與記憶體

實測(無頭 Chromium,沒有顯示卡,圖台 800×600,上下相鄰的兩個部位;記憶體為頁面的 JS 記憶體增加量,含使用端自己的一份資料,不含顯示用的記憶體;數值依機器而異):

| 三角形數 | 自給入設定至顯示 | 其間畫面最長停頓 | 平移時每格(簡化模型) | 靜止時畫一格(完整模型) | 記憶體增加 |
| --- | --- | --- | --- | --- | --- |
| 10 萬 | 0.4 秒 | 27 ms | 17 ms | 17 ms | 7 MB |
| 100 萬 | 0.7 秒 | 122 ms | 17 ms | 63 ms | 48 MB |
| 500 萬 | 1.9 秒 | 368 ms | 17 ms | 219 ms | 231 MB |

簡化模型於顯示後才在背景產生,備妥前(10 萬約 0.5 秒,100 萬約 5 秒,500 萬約 10 秒)移動時畫完整的模型。

- 移動地圖時,沒有顯示卡的電腦改畫簡化的模型(每個模型約 6 萬個三角形),停下後恢復完整;有顯示卡者只在畫面跟不上時才如此。`state` 轉為 `idle` 時畫面已是完整的模型。
- 模型在背景處理,載入期間地圖可以操作。`loading` 與 `state` 不包含模型的載入。

### 使用限制

- 頁面的內容安全政策(CSP)須允許 `worker-src blob:`。不允許者改在頁面的主執行緒處理,載入時畫面會停頓,移動中也不簡化,主控台有說明。
- `modelEngine` 於首次顯示模型時建立,其後更換不生效。
- 使用端以 `getMapObject()` 自行加入的三維圖層,與模型之間的遮蔽不保證正確。
- 平面投影(`mercator`)縮到很小而同時出現數份世界地圖時,模型只畫在離中心最近的一份;緯度超過 ±85.05 度處不顯示。

## `opt` 位姿契約(`opt.zoom`、`opt.center` 會被寫回)

`opt` 不只是輸入:元件會把地圖**目前**的層級與中心寫回傳入的 `opt` 物件。使用者拖曳、滾輪縮放等操作讓地圖停下時(元件於 maplibre 的 `zoomend`、`moveend` 等事件寫回),`opt.zoom` 被寫成實際層級,`opt.center` 被寫成 `[緯度, 經度]`。反過來,對 `opt.zoom`、`opt.center` 賦值,地圖就移到該位姿,且之後每次 `opt` 有變更,元件都以 `opt` 上的位姿值為準(父層把寫出的值取位後寫回者另見[下文](#父層取位後寫回))。下文標「實測」者,皆在本套件 1.0.71 以 Chromium 實測;其餘為程式碼行為的說明。

使用端須知:

- 要讓父層的 watcher 或畫面收到位姿寫回、並讓賦值能驅動地圖,`opt` 須**預先宣告** `zoom`、`center` 鍵(Vue 2 的響應式只涵蓋宣告時已存在的鍵;未宣告時位姿仍會寫進 `opt`,但不是響應式,見 T7)。
- 這個物件由元件寫入:**不可凍結**(T4),也不可由多個元件實例共用(T5)。
- 位姿主要由 `opt.zoom`、`opt.center` 決定;改面板文字、資料集等欄位不會移動地圖(實測:平移後改 `opt.panelLabels.title` 並整組換掉 `opt.pointSets`,位姿不變)。另外,`opt.minZoom`、`opt.maxZoom` 把現行層級拉入新範圍、`opt.projection` 切換時,層級或中心也可能被調整並寫回(見 `opt.zoom`、`opt.minZoom` 的 JSDoc 說明)。

| # | 情境 | 實際行為(實測) | 正確作法 |
| --- | --- | --- | --- |
| T1 | 使用者平移後,父層以**新物件**取代 `opt`,新 `opt` 帶有 `center`、`zoom` | 地圖跳到新 `opt` 的位姿(實測:自平移後的 24.5°N、122°E、z9 跳回 23.5°N、121.1°E、z7) | 要保留使用者視角:就地修改既有 `opt` 的欄位而不換物件(實測位姿不變);必須換整個物件時,新物件帶入目前的 `opt.center`、`opt.zoom`(實測位姿不變);要回到初始視角,就是這個行為 |
| T2 | 同 T1,但新 `opt` 不帶 `center`、`zoom` | 跳到預設位姿(實測:`center` 為 `[23.5, 121.1]`、`zoom` 為 6);未給的鍵用預設(見 `opt.center`、`opt.zoom` 的 JSDoc 說明) | 同 T1:帶入目前的 `opt.center`、`opt.zoom` |
| T3 | 父層 deep watch 整個 `opt` | 每次平移或縮放結束都觸發一次(實測:5 次 `jumpTo` 觸發 5 次;真滑鼠一次拖曳、一次滾輪各觸發 1 次) | 只 watch 需要的欄位(實測 watch `opt.panelLabels`,5 次平移觸發 0 次);要追蹤視角就 watch `opt.zoom`、`opt.center` |
| T4 | `opt` 被 `Object.freeze` | 位姿寫不回:`opt.center`、`opt.zoom` 停在舊值,地圖卻已移動(晚於 1.0.148 的版本起不拋錯;1.0.148 與更早的版本拋出 `Cannot assign to read only property 'center'`) | 不要凍結 `opt`;大資料只凍結資料集內的陣列(見下節) |
| T5 | 兩個元件實例共用同一個 `opt` | 平移其中一個,另一個跟著移動(寫回改了共用的 `opt`,另一個再依 `opt` 推地圖) | 每個實例各用自己的 `opt` |
| T6 | 把 `opt.center`、`opt.zoom` 當讀值,並賦值重設視角 | **可依賴的行為**:賦值後地圖移到該位姿,`opt` 同步為新值(實測:平移後同時賦回初始 `center`、`zoom`,地圖回到初始位姿);同一次賦值 `center` 與 `zoom` 兩者皆生效(`e2e-zoomrange` 的 E2E-Z8 保護就地賦值,E2E-Z8b 保護整個換新 `opt`);只賦 `center` 以平移動畫移動,只賦 `zoom` 不經動畫(實測賦值後 30 ms:前者仍在移動、後者已靜止) | 這是支援的用法,不需改 |
| T7 | `opt` 沒有預先宣告 `zoom`、`center` 鍵 | 位姿仍會寫進 `opt`,但不是響應式:父層 watcher 不觸發(實測 0 次),其後賦值 `opt.zoom = 12` 無效(地圖仍在 z9) | 在 `opt` 預先宣告 `zoom`、`center`(實測:宣告後平移會觸發 watcher,賦值 `opt.zoom = 12` 地圖到 z12) |
| T8 | 只改 `opt.center` 到高緯度 | 地球投影(`opt.projection` 為 `'globe'`,或未給且層級 ≤ 8 的自動投影)下,地圖依緯度調整層級,並把調整後的層級寫回 `opt.zoom`(實測:`zoom` 6、中心改 60°N,未給與 `'globe'` 皆由 6 變約 5.12);`'mercator'` 下不變(實測 6 仍為 6) | 以 `opt.zoom` 取得實際層級,不要假設它不變;要固定層級就用 `projection: 'mercator'` |

### 父層取位後寫回

父層監看 `opt.center`、`opt.zoom`,把值四捨五入或捨去到固定位數、轉成字串或換成新陣列再寫回者,元件認得它來自剛才寫出的位姿(晚於 1.0.151 的版本起;1.0.151 與更早的版本,地圖會不斷平移):

- **地圖至多為 `center`、`zoom` 各再移動一次即靜止**,`opt` 為父層所給的值(以字串給者,可能轉為相同的數字)。
- 使用者拖曳、縮放尚未停下時,父層才寫回先前的值者(例如延後儲存),地圖不會被拉回;停下後 `opt` 為停下的位姿。
- 所給的層級到不了時(例如墨卡托投影縮到最小為 0.23,父層取整為 `0`),地圖停在到得了的層級,`opt.zoom` 為所給的 `0`;只平移時不改寫,層級改變時才再寫成實際層級。要取得實際層級,請用 `getMapObject().getZoom()`。
- 其他位姿照常移動地圖。例外:使用者操作途中,父層給的新位姿恰好等於剛寫出的位姿取位後的值時,會被當成寫回而不移動。

地圖到達所給的中心而只差浮點誤差(`1e-9` 度以內)時,`opt.center` 維持所給的值,不改寫。

### 大資料:凍結 `points` 省走訪成本

平移、縮放,以及改**已宣告於 `opt`** 的設定(標題、面板、`opt.zoom` 等),不走訪圖徵資料,不需為此凍結(晚於 1.0.145 的版本起;1.0.145 與更早的版本每次都走訪全部圖徵)。以 `$set`、`$delete` 增刪 `opt` 的頂層鍵,或整個換新 `opt`,仍會走訪全部圖徵:要在執行中變更的設定請預先宣告於 `opt`。凍結 `points` 只省去 Vue 走訪的部分,元件其後仍會比對全部圖徵一次。**掛載與更改圖徵資料時,Vue 2 仍會走訪該型別的全部內容**以建立響應式,點越多越久。資料集的 `points` 陣列與各點不需要響應式時,以 `Object.freeze` 凍結陣列與各點,Vue 就會略過,可減少這一段時間與記憶體:

```js
let points = rows.map((r) => Object.freeze({ latLng: [r.lat, r.lng], title: r.name, msg: r.desc }))
opt.pointSets[0].points = Object.freeze(points) // 資料更新時整組換新
```

實測 50,000 個圓點(無頭 Chromium、沒有顯示卡、單一底圖;除記憶體外皆為主執行緒的 CPU 時間;未凍結執行 2 次、已凍結 1 次;「改一個點」「切換一組的顯示」另行量測,各 2 次,其中一次時全機 CPU 滿載,故範圍較寬、數值偏高,不宜與其他列相比;數值依機器而異):

| 動作 | 未凍結 | 已凍結 |
| --- | --- | --- |
| 載入 | 801～811 ms | 678 ms |
| 改一個點(已凍結者為整組換新) | 441～752 ms | 236～501 ms |
| 切換一組的顯示 | 355～586 ms | 246～409 ms |
| JS 記憶體 | 127～134 MB | 39 MB |
| 平移停下 | 8～11 ms | 10 ms |

平移停下後,地圖重新繪製全部圓點的時間不在上表內,也不因凍結而減少:同一環境下,停下後最長的一次停頓,未凍結為 136～175 ms,已凍結為 178 ms,20 萬點未凍結為 432～613 ms。有顯示卡的機器未量。另以 300 點實測:凍結後平移寫回與面板顯隱照常。限制:

- 資料須整組換新:把 `points` 換成新的凍結陣列可正常重繪(實測 300 筆換成 301 筆);就地 `push` 凍結陣列會拋 `TypeError`。
- **不可凍結資料集物件本身**(如 `Object.freeze(opt.pointSets[0])`):面板的顯隱勾選框會失效——勾選框的狀態會變,但圖層不隱藏、`visible` 也不寫入 `opt`(實測)。
- 以上以 `pointSets` 實測;其他資料集(線、面等)未實測。

## Installation

### Using npm(ES6 module):
```alias
npm i w-maplibregl-vue
```

### In a browser(UMD module):

Add script for vue.
```alias
<script src="https://cdn.jsdelivr.net/npm/vue@2.x/dist/vue.min.js"></script>
```

Add script for w-maplibregl-vue.
```alias
<script src="https://yuda-lyu.github.io/w-maplibregl-vue/dist/w-maplibregl-vue.umd.js"></script>
```

Add script for the model engine, only needed for `opt.modelSets`.
```alias
<script src="https://yuda-lyu.github.io/w-maplibregl-vue/dist/w-maplibregl-vue-model.umd.js"></script>
```

### 以 file:// 直接開啟 html 與 sandbox iframe

umd 搭配本機檔案(vue 與 `w-maplibregl-vue.umd.js` 以相對路徑載入)產生之離線 html,可直接在檔案總管雙擊開啟(`file://`),亦可放在 `sandbox="allow-scripts"` 的 iframe(不透明來源)內:地圖用的 worker 由本套件內嵌,不須另行部署檔案或設定。Chromium 在這兩種環境無法以 module worker 載入 Blob(症狀:只見底圖、點位與面板都不顯示,console 僅有一行 `Worker failed to load`),故本套件偵測到 `file:` 頁面或 Blob 來源為不透明(`null`)時,自動改供 classic 版 worker(同樣是 Blob URL);http(s)、webpack、vite 等其他環境維持原本的 module Blob,行為不變。

已知限制:

- 頁面若自帶 CSP(`Content-Security-Policy`):`file://`、sandbox iframe 與 http(s) 皆須允許 `worker-src blob:`(無 `worker-src` 時依序回退 `child-src`、`script-src`、`default-src`,由生效之指令放行 `blob:` 即可),worker 之載入不需在 `connect-src` 放行 `data:`。Chromium 實測:只放行 `worker-src data:` 時,點位與面板不顯示,console 有 CSP 違規訊息。一般離線 html 無 CSP。
- 僅以 Chromium 實測;Firefox、Safari 在 `file://` 的行為未測。
- 未給底圖與地形時會載入內建的遠端服務。離線頁與封閉網路不要底圖者,請給 `panelBaseMaps: { baseMaps: [], terrainMap: {} }`:只有地圖底色,不顯示底圖面板,不對外連線。只給 `baseMaps: []` 而未給 `terrainMap` 者,仍會載入內建的遠端地形。
- 底圖、圖磚與地形等資源仍須由頁面能取得的來源供應(離線頁請用 data URI 或內嵌資料),本套件不改變其載入方式;頁面自帶 CSP 而以 data URI 供底圖圖磚者,另須於 `connect-src` 放行 `data:`(圖磚以 `fetch` 取得)。

### 取得地圖引擎

元件之 `maplibregl` 屬性為元件所用的同一份 maplibre-gl,可用來註冊自訂協定供應圖磚等。頁面另外載入一份 maplibre-gl 時,在那一份註冊的協定對元件的地圖沒有作用。

```alias
<script>
    let maplibregl = window['w-maplibregl-vue'].maplibregl
    maplibregl.addProtocol('inpage', async (params) => {
        return { data: await getTile(params.url) } //須早於地圖建立, data為圖片檔內容之ArrayBuffer
    })
    //底圖網址: { name: 'inpage', url: 'inpage://t/{z}/{x}/{y}' }
</script>
```

以 npm 使用者為 `import WMaplibreglVue from 'w-maplibregl-vue'` 之 `WMaplibreglVue.maplibregl`。

## 用法

以 `opt.pointSets` 畫點圖層(取自 `src/AppPNTPointSets.vue`,只留一組;底圖圖磚須能連網)。以 webpack 5 打包時,須於打包設定加 `resolve.fallback: { url: false }`(本套件發布之 UMD 檔引用 Node 內建模組 `url`),否則可能建置失敗:

```vue
<template>
    <w-maplibregl-vue style="width:800px; height:500px;" :opt="opt"></w-maplibregl-vue>
</template>

<script>
import WMaplibreglVue from 'w-maplibregl-vue'

export default {
    components: { WMaplibreglVue },
    data: function() {
        return {
            opt: {
                pointSets: [
                    {
                        title: 'pointSet A',
                        msg: 'msg from pointSet A',
                        points: [
                            { title: 'point A-1', msg: 'msg from data A-1', latLng: [24.20, 121.27] },
                            { title: 'point A-2', msg: 'msg from data A-2', latLng: [23.90, 120.97] },
                        ],
                        visible: true,
                    },
                ],
            },
        }
    },
}
</script>
```

### 點擊圖徵與彈窗

- **有給彈窗插槽**(`point-popup`、`polyline-popup`、`polygon-popup`、`geojson-popup`、`contour-popup`)者,點擊該型圖徵即開啟彈窗,內容為插槽的內容。
- **沒有插槽內容**者,點擊只呼叫回呼(如 `opt.pointSetsClick`),不開彈窗。要由程式開啟時,呼叫公開方法 `popupPoint({ point })` 或 `popupFeatureById('polylineSet-0')`:彈窗顯示該圖徵的 `title` 與 `msg`。
- 兩種彈窗皆依 `opt.popupResize` 調整大小。
- `popupPoint` 的 `point.id` 與 `opt.pointSets` 內某點相同者,顯示該點的資料;其餘(含未給 `id` 或為空字串)顯示所給的點。

```js
opt.pointSetsClick = ({ point }) => {
    wmaplibreglvue.popupPoint({ point }) // 沒有給插槽 point-popup 時, 點擊後顯示標題與說明
}
```

### GeoJSON 圖層的樣式

`opt.geojsonSets` 的樣式以組為單位,寫在各組的 `lineColor`、`lineWidth`、`fillColor`,適用於該組 `geojson` 內的全部點、線、面。GeoJSON 各圖徵 `properties` 內的顏色、線寬不會用來繪製;要讓圖徵有不同樣式,請拆成多組。

| 鍵 | 線 | 面 | 點(半徑 5px 的圓) |
| --- | --- | --- | --- |
| `lineColor` | 線的顏色 | 框線顏色 | 外框顏色 |
| `lineWidth` | 線寬 | 框線寬度 | 不使用(外框固定 1px) |
| `fillColor` | 不使用 | 填充顏色 | 填充顏色 |

```js
opt.geojsonSets = [
    { title: '主要道路', geojson: roadsMain, lineColor: 'rgba(220,60,40,1)', lineWidth: 4 },
    { title: '行政區', geojson: districts, lineColor: 'rgba(0,150,255,1)', fillColor: 'rgba(0,150,255,0.25)' },
]
```

### 以 HTML 顯示的欄位

下列欄位以 HTML 顯示。內容含外來的文字(使用者輸入、其他系統的資料)時,請先跳脫再給:

| 欄位 | 顯示處 |
| --- | --- |
| `contourSets[i].legendMsg` | 等值線圖例的副標題 |
| `contourSets[i].legendTextFormater`、`legendTextExtra` 回傳的文字 | 等值線圖例的各色階 |
| `attribution`(底圖、地形) | 來源標示;資訊列只保留部分標籤,見[上文](#底部資訊列optpanelattribution) |

其餘文字欄位(如各組與各點的 `title`、`msg`)由本元件顯示時,一律照原文顯示。

### 樣式檔底圖(`type: 'style'`)的快取

樣式檔於首次顯示時下載,其後於同一頁面內依網址快取:多個圖台共用,反覆切換不重新下載。最多保留 64 份,超過時移除最久未使用者,之後需要時再下載。服務端更新樣式檔後,重新載入頁面或換一個網址(如加上版本參數)才會取得新的內容。

## Breaking changes

Versions later than 1.0.159 draw a contour set even when one of its functions throws an error, and choose the compass icon by the base map that lies on top. Options, events and methods keep their names.

Changes relative to 1.0.159:

| Item | Before | Now |
| --- | --- | --- |
| `contourSets[i].getColor`, `legendTextFormater`, `legendTextExtra` that throw an error | the set was skipped with a warning | the set is drawn, and only the part that the function decides uses its default: the color from `gradient`, the text without the function, or an empty text. There is one warning per set and function, with the error. It is not repeated while the function keeps throwing |
| `contourSets[i].getColor` that returns a text of spaces only | the text was used as the color | the color from `gradient` is used, as for an empty text |
| `contourSets[i].legendTextExtra` that returns something that is neither a string nor a finite number, for example `true` or an object | the value was shown as text in the legend | the text is empty. Return a string or a number |
| Compass icon when several base maps are visible at the same time (`panelCompassRose` without `iconSrc` and `withPanel`) | chosen by the first visible base map in the list that has a `colorShade` | chosen by the last one, which lies on top of the others |

Versions later than 1.0.157 list the three-dimensional models (`opt.modelSets`) in the panel of the layers. Without that option nothing changes.

Changes relative to 1.0.157:

| Item | Before | Now |
| --- | --- | --- |
| Panel of the layers (`opt.panelItems`) | listed the six kinds of feature sets only | also has one row for each set in `opt.modelSets`, below the other rows unless `order` is given. The panel now appears on a map that has models and no feature sets. If you already provide your own switch for the models, remove it or keep both: the panel and your switch change the same `visible`. Single rows cannot be left out of the panel; `opt.panelItems.show: false` hides the whole panel |
| `modifyItemsVisible(fun)` | `fun` was called for the feature sets only | `fun` is also called for the models, with an `updatePath` such as `'modelSets.0.visible'`. A function that keeps one kind of set, for example `(v) => v.updatePath.startsWith('pointSets.')`, now hides the models as well. To leave them unchanged, return `v.visible` for paths that start with `'modelSets.'` |
| `opt.modelSets[i].order`, `opt.modelSets[i].msg` | no meaning to the component | `order` sorts the row in the panel, `msg` is shown below its title |

Versions later than 1.0.156 can show three-dimensional models (`opt.modelSets`). Without that option the map looks and behaves as before, except for the rows below.

Changes relative to 1.0.156:

| Item | Before | Now |
| --- | --- | --- |
| `opt.antialias` | not an option of the component, had no effect | `true` turns on smooth edges for three-dimensional shapes. An application that already had `antialias: true` in `opt` now gets them, and drawing becomes slower on computers without a graphics card. Remove the key to keep the previous look |
| `opt.maxPitch` | not an option of the component, had no effect; the map could be tilted up to 60 degrees | sets the largest tilt from 0 to 90 degrees. An application that already had this key in `opt` now gets that limit |
| The map cannot be created, for example because the browser has no WebGL2 | the event `loading` was sent with `true` only, the error was thrown inside Vue, and the map stayed empty | the events `loading` (`false`) and `map-error` follow, and a text is shown (see [above](#地圖建不起來map-error-事件)). The error is logged with `console.error` |
| Installation | - | the package `three` is installed as a dependency (about 22 MB). It is not part of `w-maplibregl-vue.umd.js` |

Versions later than 1.0.154 measure the scale bar on the map instead of calculating it for the Mercator projection, and use maplibre-gl 6.23.1 (before: 6.22.0). Options, events and methods keep their names and meaning.

Changes relative to 1.0.154:

| Item | Before | Now |
| --- | --- | --- |
| Scale bar with the globe projection (used by default at low zoom levels) | the distance was calculated for the Mercator projection: at zoom 0 it was up to 6% shorter than the real distance, at zoom 1 up to 1.5%, at zoom 2 up to 0.5% | the distance between the two ends of the bar on the map, so the text and the length of the bar change at these levels |
| Scale bar at the other zoom levels | calculated | measured (still calculated while terrain is on at zoom 5 or above); the difference is at most 0.5%. Where the distance is at the limit between two steps, the text can change to the next step, for example from `50 m` to `30 m` |
| Terrain (maplibre-gl) | - | with the globe projection, some thin lines and small spots can look slightly different (at most 0.33% of the pixels in a 900×600 map). With the Mercator projection, the color of a few pixels can change by at most 4 of 255. Icons, circles and texts are drawn at the same places |

Versions later than 1.0.153 show the title and the message of a feature as plain text when no popup slot is given, encode the layer names of WMS base maps, and keep the order of the layers when base maps are replaced. Valid options are drawn as before, except for the rows below.

Changes relative to 1.0.153:

| Item | Before | Now |
| --- | --- | --- |
| `popupPoint(obj)`, `popupFeatureById(id)` without content in the popup slot | an empty popup was opened | the popup shows `title` and `msg` as given (HTML is not interpreted) and follows `opt.popupResize`. For formatted content, give the slot, for example `point-popup` |
| A click on a feature without content in the popup slot | an empty popup was opened | no popup is opened; the callback is called as before. To show the title and the message, call `popupPoint({ point })` in `opt.pointSetsClick` |
| `popupPoint(obj)` whose `point` has no `id`, or an empty one | could show another point without an `id` | shows the given point |
| `contourSets[i].title` in the legend | was not shown in the same way as in the panel of the layers | shown as given (HTML is not interpreted), as in the panel of the layers. For formatted content, use `legendMsg` |
| `opt.panelLabels.useItems` with values other than `'lng'`, `'lat'` and `'zoom'` | shown as rows without a value | ignored. With `opt.debug` a warning is logged |
| Entries of `baseMaps` that only differ in characters other than letters and digits, for example two vector layers with Chinese names | the ids of their map layers (`basemap-layer-…`) depended on the order of the list: a change of the order loaded their tiles again, and an entry whose layer name ends with `__2`, `__3` and so on could be missing on the map | the ids end with a short code and do not depend on the order, and no entry is missing; the ids of all other entries stay the same. Code that uses these ids should read them from `getMapObject().getStyle()` |
| `baseMaps[i].layers` of type `wms` | added to the URL without encoding, so that names with characters such as `#`, `&` or `+` did not reach the server | each name is encoded, commas still separate the names. Names that are already percent-encoded are kept. Give a space as a space (or `%20`), not as `+` |
| `{s}` that occurs more than once in `baseMaps[i].url` | only the first one was replaced | all are replaced, with the same subdomain within one URL |
| `baseMaps` replaced, or the terrain changed, while the map is shown | the order of the layers of one type could change, and icons that were loaded late could end up below the base map | the order stays as before the change |
| `opt.clusterPoints` turned on while the map is shown | point sets with icons that were loaded late were not clustered | all point sets are clustered |

Versions later than 1.0.151 use the current lists in `opt` when layers are shown or hidden, accept a position that the parent rounds and writes back, and keep changes made while the WebGL context is lost. Valid options are drawn as before.

Changes relative to 1.0.151:

| Item | Before | Now |
| --- | --- | --- |
| `modifyItemsVisible(fun)` when `fun` returns something other than a boolean, including a missing `return` | the value was written to `visible`; without a value the layer was hidden | the layer does not change, and one warning is logged per component. Return `true` or `false`, for example `!!value` |
| `modifyItemsVisible(fun)`, or a click in the panel of the layers, right after the list in `opt` was changed in the same task | the previous list was used: a removed set came back, or the wrong set was changed | the current list is used. A set that was removed is not changed and does not come back |
| `modifyItemsVisible(fun)` before the feature data is processed for the first time | nothing happened | works on the lists in `opt` |
| `opt.center` or `opt.zoom` that the parent rounds, cuts or converts to strings and writes back | the map kept moving, and could be pulled back while the user was dragging | the map moves at most once more for each of them, `opt` keeps the value given by the parent (see [`opt` 位姿契約](#父層取位後寫回)) |
| `opt.zoom` that the map cannot reach, given again after the component wrote the actual level | the actual level was written each time | the value given the second time stays in `opt.zoom` until the zoom level of the map changes. Use `getMapObject().getZoom()` for the actual level |
| `opt.center` after the map has moved to it | could be replaced by a value that differs by a floating-point error, for example `24.000000000000014` | stays as given |
| `opt` changed while the WebGL context is lost | after the context was restored, the map showed the state from before the loss, or no layers at all | the map shows the current `opt` (see [above](#webgl-繪圖環境遺失)) |

Versions later than 1.0.149 check every coordinate by one rule. A coordinate is an array whose first two elements are a latitude from -90 to 90 and a longitude, both finite numbers or numeric strings (`'24.5'`). The longitude is not limited, so a shape may cross the antimeridian. Feature data with an invalid coordinate is skipped with a warning; methods throw or return `null`. The result for valid numbers stays the same.

Changes relative to 1.0.149:

| Option / method | Before | Now |
| --- | --- | --- |
| `pointSets[i].points[j].latLng` | a `null` or `''` latitude was drawn on the equator | the point is skipped, one warning per set |
| `polylineSets[i].latLngs` | numeric strings drew nothing; a `null` or `''` latitude was drawn on the equator; a `null` vertex stopped all polylines | numeric strings are drawn; a set with an invalid vertex is skipped with a warning, other sets are drawn |
| `polygonSets[i].latLngs` | numeric strings, an invalid vertex or fewer than 3 points stopped all polygons and, at the start, the layers added after them; an extra ring with fewer than 3 points was ignored | numeric strings are drawn; a set with an invalid vertex, any ring of fewer than 3 points, or rings that form no polygon is skipped with a warning |
| Empty arrays inside `latLngs`, for example `[[], ring]` | stopped all polygons; a polyline set was not drawn | ignored, the rest of the set is drawn |
| `contourSets[i].polygonClipOuter`, `polygonsClipInner`, `polygonsContainInner` | with numeric strings or an invalid vertex the set was not drawn, without a message (up to 1.0.148 all contours stopped) | numeric strings are accepted; a set with an invalid polygon is skipped with a warning and its legend is cleared |
| `contourSets[i].getColor`, `legendTextFormater`, `legendTextExtra` that throw an error | stopped all contours | the set is skipped with a warning, other sets are drawn (versions later than 1.0.159 also draw the set itself) |
| `opt.center` | numeric strings were ignored and the default center was used | numeric strings are accepted |
| An error while the first layers are added | the layers after it were not added | the error is logged and the remaining layers are added |
| `panTo(latLng, opt)`, `centerTo(latLng)`, `getMapObject().panTo([lat, lng])` | invalid values moved to latitude 0, were ignored, or threw messages of maplibre | throws `invalid latLng: must be an array of a latitude between -90 and 90 and a longitude`; still does nothing before the map exists |
| `panTo` option `funLatLng` | the return value was not checked; returning nothing cancelled the move | the return value is checked in the same way; returning nothing throws |
| `panTo` ratios | an offset beyond a pole threw | the latitude is limited to ±90 |
| `popupPoint(obj)` | opened on the equator for a `null` latitude; returned the array as given | returns `null` and opens nothing; otherwise returns numbers |
| `popupFeatureById(id)` | threw for polygons with numeric strings or with a third value in a vertex; a `null` latitude was taken as 0 | returns the center as numbers, or `null` for invalid coordinates |
| `pointSet.lineWidth` in callbacks and slots | the value as given | the number in use (`1` when not given or invalid) |
| Popup resize handles | any mouse button resized; touch did nothing | primary button, touch and pen only; the handles stay visible on devices without hover |

Versions later than 1.0.148 apply the rule introduced after 1.0.143 (see below) to the remaining options: sizes, anchors, tile sizes, the arrays of the cluster levels, colors, texts and options with a fixed list of values. An invalid value is treated as not given: a point then uses the value of its point set, everything else uses the default. An array of numbers or colors is valid only when all of its elements are valid; otherwise the whole array is treated as not given. The settings are read from their own properties only, so the fields of class instances (a point set, `terrainSource`, `hillshadeSource`, a panel setting) are treated as not given. The result for valid values stays the same, except for the rows below the line "Changes for valid values".

Changes relative to 1.0.148:

| Item | Before | Now |
| --- | --- | --- |
| `pointSets[i].size`, `points[j].size` | numeric strings were drawn with radius 5 while the popup used the given number; `null`, `NaN`, negative values and other types gave a wrong radius or popup position | at least 0 (a point: greater than 0), numeric strings are converted, otherwise `10` (a point: the value of its set). `point.radius` in slots and callbacks is always a number |
| `pointSets[i].iconSize`, `points[j].iconSize` | arrays of 2 elements were used without a check, which could hide the icon or misplace it and its popup | exactly 2 numbers greater than 0, rounded to whole pixels (at least 1), otherwise `[25,41]` (a point: the value of its set) |
| `pointSets[i].iconAnchor`, `points[j].iconAnchor` | arrays of 2 elements were used without a check; an invalid array of a point replaced the one of its set | exactly 2 finite numbers, otherwise not given (a point: the value of its set). Without a valid `iconAnchor` the built-in icon is shown, as before |
| `popupAnchor`, `tooltipAnchor` of point sets and points | arrays with at least 2 elements were used without a check; an invalid value of a point hid the one of its set | the first 2 elements must be finite numbers, otherwise the value of the set is used, then the position computed from the point or icon |
| `terrainSource.tileSize`, `hillshadeSource.tileSize` | numeric strings, values below 16 and `Infinity` were passed to the map, which could reject the source, so that the terrain or the shading was missing | at least 16 (the minimum of MapLibre), numeric strings are converted, otherwise `256` |
| `clusterPointsLevelValues` | only the length was checked; an invalid element made MapLibre reject the cluster layers, so that no clusters were shown | finite numbers in strictly increasing order, otherwise the default |
| `clusterPointsLevelRadius`, `clusterPointsLevelLineWidths`, `clusterPointsLevelTextSizes` | same as above | numbers of at least 0, otherwise the default |
| `clusterPointsLevelFillColors`, `clusterPointsLevelLineColors`, `clusterPointsLevelTextColors` | same as above | non-empty strings, otherwise the default. The strings are not parsed: MapLibre still rejects the cluster layers when a string is not a color |
| `type` of point sets and points | a point with any other value was not drawn | `'circle'` or `'icon'` only, otherwise `'circle'` (a point: the value of its set) |
| `fillColor`, `lineColor` of point sets and points | values that are not strings were passed to the map | non-empty strings, otherwise the default (a point: the value of its set). A string that is not a color is drawn in black by MapLibre, as before |
| `show`, `position`, `title`, `useItems` and the other texts and switches of the panels | any value replaced the default, for example `position: null` hid the panel | `show` and the other switches: booleans; `position`: one of the four corners; texts: strings; otherwise the default |
| `baseMaps[i].layerType`, `terrainSource.encoding`, `hillshadeSource.encoding` | any other value was passed to the map, which rejected the layer or decoded wrong heights | only the documented values, otherwise `'fill'` and `'terrarium'` |
| `contourSets[i].gradient` that cannot be parsed, does not cover 0 to 1, or has a key that is not a number from 0 to 1 | an error stopped the drawing of all contour sets, or the bands had no color. A key that is not a number was taken as 0 and changed the other colors, a number outside 0 to 1 had no effect | the default colors are used for that set and a warning is logged |
| `contourSets[i].legendTextFormater` that returns no `low`, `up` or `delimiter`, or returns something that is neither a string nor a finite number | the legend showed an empty text | that part keeps the text it would have without the function |
| A base map entry that causes an error when it is added, for example `layers` as a `Symbol` | the entries after it were not added | the entry is skipped and a warning is logged; other entries are unaffected |
| `popupPosition`, `tooltipPosition` changed to an invalid value, or removed, while the map is shown | the previous value stayed in use | the default (`'top'`, `'left'`) is used, as when it is not given |
| `baseMaps[i].visible` | any truthy value was taken as `true` | only `true` |
| `baseMaps[i].colorFillExtrusion` | any truthy value was passed to the map | non-empty strings, otherwise the `colour` property of the tiles is used |
| Entries of `baseMaps`, `terrainSource`, `hillshadeSource` that are class instances | their `url` was used | the `url` is treated as not given, so the base map, the terrain or the shading is not added. Give plain objects |
| Elements of `*Sets` that are class instances | some of their settings still took effect, depending on the option | all settings are treated as not given; the feature data (`points`, `latLngs`, `geojson`, `image`) and your own fields are kept |
| An option whose getter throws an error when it is read | the settings of `opt` or the features of that type stopped being updated | that option is treated as not given; everything else takes effect |
| `opt` that is frozen as a whole | moving the map or switching a layer in a panel caused errors | works; the position and the visibility are kept inside the component and are not written back |
| **Changes for valid values** | | |
| Icon images | stayed in the map after no point used them any more | removed: with the point set at once, after a change of the icon at the next `idle` event of the map |
| A point set removed and added again with the same `key`, or its icon changed several times, while images are being loaded | the result of an earlier load could replace the latest one | the latest data is always shown |
| `iconSize` of a point that uses the `iconSrc` of its set | the image was registered in the size of the set, while the position was computed from the size of the point | the image is shown in the size of the point; other points of the set keep theirs |
| `iconSize` with decimals | the image was cut to whole pixels, while the position was computed from the decimals | both use the rounded size |
| Icons whose data URLs have the same length and only differ in the middle | the old image could stay after `iconSrc` was changed | the new image is shown |
| `opt.displayPopupOnlyone` | documented, but had no effect: only one popup was shown at any time | removed. Only one popup is shown at any time |
| Destroying the component while icons are being loaded | could cause an unhandled rejection | no error |

Versions later than 1.0.146 take an empty `opt.panelBaseMaps.baseMaps` array as "no base map" and end the loading phase no later than 3 seconds after the map `load` event.

Changes relative to 1.0.146:

| Item | Before | Now |
| --- | --- | --- |
| `opt.panelBaseMaps.baseMaps` is an empty array | same as not given: the built-in list was used at the start, and the current list was kept when the array became empty later | no base map: only the background color of the map is shown, without the base map panel and without requests for base maps. To get the built-in list, do not give `baseMaps`. The built-in terrain is still loaded unless `terrainMap` is `{}` |
| `opt.panelBaseMaps.baseMaps` is not an array | a non-empty string or an object with keys was used as the list | treated as not given: the built-in list at the start, the current list later. When the current list is empty, it stays empty |
| Elements of `opt.panelBaseMaps.baseMaps` that are not objects | `null` and `undefined` caused an error; other values were listed in the panel without a name | skipped. Methods that take an index count the remaining entries |
| `loading` attribute and `loading` event | ended with the first maplibre `idle` event, which could take a minute or more when a tile server accepted connections without answering, or while the user kept moving the map | ended by the first `idle` event, by `state` changing to `idle`, or 3 seconds after `load`, whichever comes first. When the tiles arrive within 3 seconds and the map is not kept moving, it ends at the same time as before. Code that takes the end of `loading` as "all tiles are loaded" (for example to take a screenshot) must use the maplibre `idle` event instead |

Versions later than 1.0.145 hand out the `point` object of a point set as read-only, including all nested objects and arrays. The content of a nested `Date`, `Map` or `Set` is not protected.

Changes relative to 1.0.145:

| Item | Before | Now |
| --- | --- | --- |
| `point` in the `pointSetsClick` callback and in the `point-popup` and `point-tooltip` slots | its first-level fields could not be changed, but fields inside nested custom data (such as `point.info.note`) could. The change went into a copy inside the component and was lost at the next data change | read-only as a whole, including nested objects and arrays. Assigning to a field throws a `TypeError` in strict mode (ES modules and classes) and has no effect otherwise. Change the source data in `opt` instead; the next click or hover then receives the new value. Keep values typed into a form inside a slot in your own data |
| root `state` attribute, when a wheel event arrives after the camera has stopped but before the map is idle | changed to `idle` with the next maplibre `idle` event and back to `moving` some 40 to 90 ms later, although the map had never been at rest | stays `moving` until the movement started by the wheel has ended. If the wheel does not move the map (for example at the zoom limit), `state` changes to `idle` 600 ms after the last wheel event, or later when the map is not idle by then |
| root `state` attribute, when wheel events more than about 400 ms apart arrive at the zoom limit | changed to `idle` 600 ms after the first one, then to `moving` again | stays `moving` until 600 ms after the last one (wheel events closer together behave as before) |
| root `state` attribute, when a wheel event at rest is followed by a projection change within 600 ms and the map does not move | changed to `idle` after about 3000 ms | changes to `idle` about 600 ms after the wheel event, once the map has sent `idle` |

Versions later than 1.0.144 change the built-in base maps, which are used when `opt.panelBaseMaps.baseMaps` is not given, and always show the source of the map data. When you give your own `baseMaps`, their order and the write-back to `opt` stay the same, and so do their layers and sources, except that a `style` entry is added to the map when it is first shown.

Changes relative to 1.0.144:

| Item | Before | Now |
| --- | --- | --- |
| Default base map | `Mapbox` satellite imagery | `OpenFreeMap(淺灰)`, a light grey vector map that needs no key |
| `Mapbox` entry | in the built-in list | removed. The built-in list only contains services that need no key or token. To keep using such a service, give your own `baseMaps` entry with a `url` that carries your own token |
| Order of the built-in list | `Mapbox`, `OpenStreetMap`, `OpenTopoMap`, then the `OpenFreeMap` styles | `OpenFreeMap(淺灰)`, `OpenFreeMap(明亮)`, `OpenFreeMap(自由)`, `OpenFreeMap(峽灣)`, `OpenFreeMap(深色)`, `OpenStreetMap`, `OpenTopoMap`, then the overlay `OpenFreeMap Buildings`. Check code that finds an entry by index |
| Source line at the bottom right | never shown | always shown for the visible base maps and overlays and for active terrain; it cannot be collapsed. Panels in the two bottom corners move up by the height of the line. The line is absent when no visible source has a text |
| `baseMaps[i].attribution`, `terrainMap.terrainSource.attribution`, `terrainMap.hillshadeSource.attribution` | not available | HTML string shown in the source line. `vector` entries use the text of their TileJSON when it is not given; `style` entries always use the text of their sources |
| Base maps and overlays of type `style` | every style file in the list was downloaded at start, and no `style` entry appeared until all of the downloads had finished | a style file is downloaded when its entry is first shown, so a hidden vector base map (all `OpenFreeMap` base maps in the built-in list) is downloaded on the first switch to it. A visible base map does not wait for the others. |
| Style file that cannot be downloaded or applied, or whose download takes more than 30 seconds | one console error per entry; tried again only when the whole list was rebuilt | one console warning; while the entry is still visible the download is repeated after 3, 10 and 30 seconds without using the browser cache. After that it is repeated when the user clicks the entry, shows it again, or entries are added, removed or given another `url` or `type`. Changes of name, order, opacity or of other entries do not repeat it. Data layers and panels keep working |
| `glyphs` and `sprite` of `style` entries | the values of the style added last were used for the whole map | switching back to a `style` entry also switches back to its own `glyphs` and `sprite` |

Versions later than 1.0.143 judge every numeric option by one rule. An optional number is accepted only when it is a finite number or a numeric string (`'12'`). `NaN`, `±Infinity`, `'Infinity'`, `'0x10'`, `'12abc'`, `''`, booleans, `null`, arrays, objects and values outside the documented range are treated as not given, and the default is used. Setting objects (the elements of `*Sets` and the panel settings) are read from their own properties only and must be plain objects (object literals or parsed JSON); the fields of class instances are treated as not given.

Changes relative to 1.0.143:

| Option / method | Before | Now |
| --- | --- | --- |
| `opt.zoom` | `±Infinity`, `'0x10'` were passed to the map | default `6` |
| `opt.clusterPointsLevelNum` | rounded and floored at 1; a huge value or `Infinity` allocated until the page hung | integers from 1 to 16 only, otherwise `3` |
| `opt.clusterPointsRadius`, `opt.clusterPointsMaxZoom` | any number | greater than 0 (else `50`); 0 to 24 (else `14`) |
| `*Sets[i].order`, `lineWidth`, `lineWidthHover`; `popupResize.*`; panel `width`, `height`, `maxWidth`, `maxHeight`; compass `size` | numeric strings ignored or passed through as strings; `NaN`, `Infinity`, negative sizes and widths were used | numeric strings are converted; sizes and widths must be at least 0 |
| `contourSets[i].fillOpacity`, `fillOpacityHover`; `panelBaseMaps.terrainMap.hillshadeExaggeration` | values outside 0 to 1 were passed to the map | 0 to 1 only, otherwise the default |
| `panelBaseMaps.terrainMap.exaggeration` | negative values and `'Infinity'` were passed on | at least 0, otherwise `1.5` |
| `contourSets[i].legendNumDig` | `NaN` and `1.5` were passed to the rounding | integers from 0 to 100 only, otherwise no rounding |
| `imageSets[i].image` (`lngMin`, `lngMax`, `latMin`, `latMax`) | a missing or non-numeric value silently became `0` | the image is skipped and a warning is logged; other images are unaffected |
| `setOverlayOpacity(idx, val)` | wrote `parseFloat(val)` into `baseMaps`, returned nothing | invalid values and values outside 0 to 1 change nothing and return `false`; otherwise returns `true` |
| pan-to-center ratios (`ratioHorizontal`, `ratioVertical`); popup/tooltip offset taken from the point size | `Infinity`, `NaN` produced non-finite positions | ignored (the offset falls back to `5`) |
| feature ids such as `polylineSet-1abc` | resolved to index 1 | not found |

## Changes

Versions later than 1.0.158 expose the map engine used by the component as `maplibregl` of the component, for example to register a custom protocol (see [above](#取得地圖引擎)).

Versions later than 1.0.157 list the three-dimensional models in the panel of the layers and in `modifyItemsVisible` (see [above](#圖層顯隱圖層面板與-modifyitemsvisible)). `opt.modelSets[i]` accepts `msg` and `order`. Showing or hiding a model does not load it again.

Versions later than 1.0.156 can place three-dimensional meshes in meters on the map, for example strata or tunnels (see [above](#三維模型optmodelsets)).

- `opt.modelSets` lists the models, `opt.modelEngine` takes the drawing engine, a separate file `dist/w-maplibregl-vue-model.umd.js` that contains three.js. Pages without models do not load it. Each part can be hidden, made transparent and clicked (`opt.modelSetsClick`, `pickModel(point)`).
- `opt.maxPitch` sets the largest tilt of the map, `opt.antialias` turns on smooth edges.
- The event `map-error` and the slot of the same name report that the map cannot be created (see [above](#地圖建不起來map-error-事件)). Behavior that can affect existing code is listed under [Breaking changes](#breaking-changes).

Versions later than 1.0.155 can show the zoom level with a fixed number of decimals, and the tooltips of the zoom buttons can be set. Without these options the map looks as before.

- `opt.panelLabels.zoomDigits` accepts an integer from 0 to 5. The zoom level is rounded to that number of decimals and trailing zeros are kept, for both values of `type`. With `type: 'bar'` the space reserved for the zoom level shrinks accordingly, so that the blank space on both sides of the row is similar and the width does not change while zooming. Without it, the zoom level has up to 5 decimals without trailing zeros.
- `opt.panelZoom.text` accepts `zoomIn` and `zoomOut`, the tooltips of the zoom buttons. The defaults are the texts used so far.

Versions later than 1.0.154 can show the longitude, latitude and zoom level in one dark row instead of a table. The default stays the table. The scale bar matches the ground distance at low zoom levels of the globe projection as well (see [Breaking changes](#breaking-changes)).

- `opt.panelLabels.type: 'bar'` shows the items in one row, separated by lines. Items that do not fit wrap to the next row. The colors are set by `backgroundColor`, `lineColor`, `textColor` and `textColorSecondary`, whose defaults equal those of the info bar (`opt.panelAttribution`). `opt.panelBackgroundColor` still applies to `type: 'table'` only. The row does not cover the panels in the other corner of the same side; in a narrow map it takes a line of its own.
- `opt.panelCompass3d.text` accepts `faceNorth` and `reset2d`, the tooltips of the 3D compass.
- When the WebGL context is lost and restored while terrain is on, the map is drawn as before the loss. In 1.0.154 large parts of the map were garbled. The browser console can still show `INVALID_OPERATION` warnings after the restore; they have no effect on the map.
- The style of GeoJSON layers is described [above](#geojson-圖層的樣式). The example pages no longer contain `keyStyle`, a key that has no effect.

Versions later than 1.0.153 accept feature data and settings with objects that are used several times or refer to each other, for example points whose custom data refers back to the point; each object is processed once. The style files of base maps are cached for at most 64 URLs per page (see [above](#樣式檔底圖type-style的快取)), and the work per change no longer grows with the square of the number of base maps. Behavior that can affect existing code is listed under [Breaking changes](#breaking-changes).

Versions later than 1.0.151 recover from a lost WebGL context with the current `opt` (see [above](#webgl-繪圖環境遺失)), no longer keep moving the map when the parent rounds `opt.center` or `opt.zoom` and writes it back (see [above](#父層取位後寫回)), and use the current lists when layers are shown or hidden (see [above](#圖層顯隱圖層面板與-modifyitemsvisible)). Behavior that can affect existing code is listed under [Breaking changes](#breaking-changes).

Versions later than 1.0.149 check every coordinate by one rule, so that one invalid point or shape no longer affects the others (see [Breaking changes](#breaking-changes)). The handles of a resizable popup (`opt.popupResize`) also work with touch and pen. The resizing ends when the button is released outside of the window, is not disturbed by the other mouse buttons, and keeps the current size when the page is updated during the drag.

Versions later than 1.0.148 add the event `attrib-note-height`, which reports the space taken above the info bar by a source text that may not be collapsed and does not fit in the bar (see [above](#自有面板的層級與讓位)). Invalid options are handled differently (see [Breaking changes](#breaking-changes)), an option whose getter throws no longer stops the rest of `opt` from taking effect, and icon images that no point uses any more are removed from the map.

Versions later than 1.0.147 add an info bar at the bottom of the map, which can replace the source line at the bottom right (see [above](#底部資訊列optpanelattribution)). It is off by default: without `opt.panelAttribution` the map looks and behaves as before.

- `opt.panelAttribution.type: 'bar'` shows the scale, the logos of the base map services, the source text and a button in one row. The button opens a panel that lists the source of every layer that is not hidden. Colors, sizes and texts can be set.
- `baseMaps[i]` accepts `logo`, `attributionInline` and `attributionCollapsible`. They only take effect with the info bar. Changing them at run time does not reload the tiles. The built-in entries `OpenStreetMap` and `OpenTopoMap` have `attributionCollapsible: false`, because their sources must stay visible.
- `opt.panelZoom` accepts `backgroundColor`, `backgroundColorHover`, `iconColor`, `iconColorHover` and `lineColor`.
- With the info bar, the event `attrib-height` reports the height of the bar.

Versions later than 1.0.146 add the event `attrib-height`, which reports the height of the source line at the bottom right whenever it changes (see [above](#來源標示行之高度attrib-height-事件)). The new meaning of an empty `baseMaps` array and the earlier end of `loading` are listed under [Breaking changes](#breaking-changes).

- The controls of the base map panel and the methods that take the index or the name of a base map (such as `setOverlayOpacity`) use the list that `opt.panelBaseMaps.baseMaps` holds at the time of the call, also when it was changed right before in the same task. In 1.0.146 they still used the previous list in that case, and could write its visibility and opacity into the new one.
- When the last visible base map of type `style` is hidden or removed while its sprite is still being downloaded, the download is stopped. It starts again when the entry is shown.
- The component can be destroyed while it is loading, for example inside a handler of the `loading` event. In 1.0.146 this caused an error.

Versions later than 1.0.145 watch the settings and the feature data in `opt` separately. Options, public methods and the rendered map stay the same. The read-only `point`, which can break existing code, and the changed timing of the root `state` attribute after wheel events are listed under [Breaking changes](#breaking-changes).

- Panning, zooming and changing settings that are already declared in `opt` no longer walk the feature data (`pointSets`, `polylineSets`, `polygonSets`, `geojsonSets`, `contourSets`, `imageSets`), so the time Vue needs after these actions no longer grows with the number of features. The map still needs time to redraw the features, so a pause can remain with a large number of them. Changing feature data still walks all data of that type.
- Adding or removing a top-level key of `opt` with `$set` or `$delete`, and replacing the whole `opt`, still walk all feature data. Declare the settings you will change at run time beforehand. Freezing `points` only removes the part done by Vue; the component still compares all features once afterwards.
- Memory use is lower, because the snapshots that the component compares feature data with are no longer put into reactive data. With 50,000 circle points in headless Chromium without a graphics card, the JS heap went from 186-196 MB to 127-134 MB. The reduction was measured with circle points; it is smaller for polygons, GeoJSON and contours.
- After `opt` is changed or replaced, the latitude and longitude shown in the labels panel are the map center once the map has stopped. In 1.0.145 they could stay at the position of an interrupted animation, when `opt` was replaced during that animation by one that declares `zoom` but not `center`. As before, they follow the mouse pointer while it moves over the map, and when `opt.center` is not declared they do not change when the map is moved with the keyboard or by calling a map method.
- The map object returned by `getMapObject()` is no longer observed by Vue. Use map events to follow its state.

## Testing

`npm test` 含單元測試與 e2e 測試。e2e 以 Playwright 驅動 Chromium 系瀏覽器載入範例頁(vue-cli dev server),**一律經自有套件 w-playwright 啟動**:`test/tools/e2eLaunch.mjs` 為唯一啟動點(`wpw.launchChromium`);本套件不直接依賴 `playwright`／`playwright-core`,`devDependencies` 為 `w-playwright`。

- **守門參數與原因**:Windows 上 Chromium 153 起,每啟動一個新的瀏覽器根行程,即以無效密碼替目前使用者呼叫一次 `LogonUser`(安全性紀錄 4625、錯誤密碼次數 +1;本機原則短時間內達門檻即鎖定帳號)。w-playwright 於每次啟動之命令列恰給一個 `--disable-features`(Playwright 預設清單＋`AutofillAiWalletPrivatePasses`＋呼叫端自給者),停用該功能即不再發生;不提供停用守門之選項。本套件 e2e 之啟動接線由 `unit-e2eLaunch`、`api-e2eLaunch` 驗證。
- **安裝即帶入 playwright-core**(版本由 w-playwright 以精確版本釘選)。不需、也不要另裝 `playwright` 或 `playwright-core`。
- **受管瀏覽器**:本套件 e2e 皆啟動無頭之 headless shell(不給 `channel`、`executablePath`;非真 Chrome／Edge／完整 Chromium)。要預先取得,在 Node 內執行 `import wpw from 'w-playwright'` 後 `await wpw.ensureChromium()`(完整 Chromium 為 `await wpw.ensureChromium({ kind: 'chromium' })`)。**不要用 `npx playwright install`**(依賴樹中他版被提升時,會下載到與 w-playwright 所釘之 playwright-core 不同版本之瀏覽器)。
- **網路需求(首次需下載瀏覽器)**:本機尚無該 Playwright 版本所需之 headless shell 時(首次跑 e2e、或 w-playwright／Playwright 升版後),測試會從 Playwright 之 CDN 下載約 130 MB(壓縮檔;解開後約 290 MB;另有數 MB 之 ffmpeg 與 winldd),跑完即存於 Playwright 之瀏覽器資料夾,之後各次不再下載。下載集中在**一處**進行:每個 e2e 檔(含 `api-e2eLaunch`)之第一個 `before` 呼叫 `test/tools/e2eLaunch.mjs` 之 `ensureE2eBrowser()`(同一 Node 行程只做一次),其逾時為 `PW_INSTALL_BUDGET_MS`(900000 ms＝15 分鐘,約可容忍 0.15 MB/s 以上之頻寬;該 `before` 之限時為預算加 60 秒);其後各案之啟動(`launchE2eBrowser`,`autoInstall: false`)只用已備妥之瀏覽器,缺檔即以 `E_BROWSER_MISSING` 立即失敗,不在案內隱性下載。頻寬低於此值、或需走內部鏡像者,可先以 `ensureChromium()` 預先取得,或設環境變數 `PLAYWRIGHT_DOWNLOAD_HOST` 指向鏡像(須於跑測試前設定;瀏覽器另有 `PLAYWRIGHT_CHROMIUM_DOWNLOAD_HOST`,已設者優先於前者)。取得失敗時,錯誤訊息附安裝輸出之末段(約 2000 字元)與原錯誤(`cause`)。新增 e2e 檔時,須於其第一個 `before` 加上相同之呼叫(`unit-e2eLaunch` EL-03e 檢查)。
- **離線**:於可連網之機器以同版 w-playwright 執行 `ensureChromium()`,把 Playwright 之瀏覽器資料夾(Windows 預設 `%LOCALAPPDATA%\ms-playwright`)複製至目標機,並在載入前以環境變數 `PLAYWRIGHT_BROWSERS_PATH` 指向該資料夾(Playwright 於模組載入時決定瀏覽器目錄,執行期改動不生效)。
- **用真 Chrome(`channel: 'chrome'`)或 Edge(`channel: 'msedge'`)者**,須自行安裝 Google Chrome／Microsoft Edge(w-playwright 之 `findSystemChrome()` 只以檔案存在判定其位置,不啟動);本套件現有 e2e 不使用。
- 不支援環境變數 `PWDEBUG`(inspector 模式值)與 `SELENIUM_REMOTE_URL`:會使守門失效,w-playwright 一律拒絕啟動。
- 使用端以 Playwright 偵測本元件(見〈e2e 偵測用法〉)時,同樣建議經 w-playwright 啟動,以取得上述守門。

## Documentation
To view documentation or get support, visit [docs](https://yuda-lyu.github.io/w-maplibregl-vue/module-WMaplibreglVue.html).
