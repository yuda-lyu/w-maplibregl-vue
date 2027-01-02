<template>
    <div
        :class="useBar ? 'clsUseBar' : null"
        style="position:relative; display:inline-block;"
        :loading="loading"
        :state="state"
    >

        <!-- 圖台區 -->
        <div
            ref="panel"
            style="width:100%; height:100%;"
        ></div>

        <!-- 地圖建立失敗之說明 -->
        <div
            class="clsMapError"
            v-if="mapError"
        >
            <slot name="map-error"
                :message="mapError.message"
                :reason="mapError.reason"
            >{{ mapError.reason === 'webgl2' ? 'WebGL2 is not available in this browser, so the map cannot be displayed.' : 'The map could not be created. See the browser console for details.' }}</slot>
        </div>

        <!-- 輔助區; 有橫排之地圖資訊者, 該列(上或下)左右兩角同處一彈性容器(見樣式 .clsFit) -->
        <div
            :class="labelsBarCorner === '' ? null : ['clsFit', 'clsFit-'+labelsBarCorner.replace(/left|right/, '')]"
            v-if="!loading && !mapError"
        >

            <!-- 底部資訊列(取代右下角之來源標示行與比例尺面板, R24) -->
            <CmpAttributionBar
                :map="map"
                :baseMaps="panelBaseMaps.baseMaps"
                :cfg="panelAttribution"
                :scale="panelScale.show ? scaleBar : null"
                :getRoot="getRootEl"
                :panelsOrder="panelsOrder"
                ref="attribBar"
                @note-size="onAttribNoteSize"
                v-if="useBar"
            ></CmpAttributionBar>

            <!-- 四角面板容器，面板依順序由上往下堆疊，不重疊 -->
            <div
                class="clsCorner"
                :class="['clsCorner-'+corner, { 'clsCorner-bar': corner===labelsBarCorner }]"
                :style="getCornerStyle(corner)"
                :key="corner"
                v-for="corner in corners"
            >

                <!-- 羅盤 -->
                <div
                    :style="{ order: getPanelOrder('panelCompassRose', corner), padding: panelCompassRose.withPanel ? '3px' : '0', background: panelCompassRose.withPanel ? panelBackgroundColor : 'transparent', borderRadius: '5px' }"
                    v-if="panelCompassRose.show && panelCompassRose.position===corner"
                >
                    <img
                        :style="{ width: panelCompassRose.size+'px', height: panelCompassRose.size+'px', display:'block' }"
                        :src="useIconCompassRose"
                    />
                </div>

                <!-- 3D 指北針（含視角傾斜效果，點擊恢復 2D 正北） -->
                <div
                    :style="{ order: getPanelOrder('panelCompass3d', corner), cursor:'pointer', display:'inline-block', lineHeight:'0' }"
                    :title="currentPitch > 0 ? panelCompass3d.text.reset2d : panelCompass3d.text.faceNorth"
                    @click="resetTo2d"
                    v-if="panelCompass3d.show && panelCompass3d.position===corner"
                >

                    <div :style="compass3dDiscStyle">
                        <svg :width="panelCompass3d.size" :height="panelCompass3d.size" viewBox="0 0 44 44" xmlns="http://www.w3.org/2000/svg">
                            <!-- 外圓背景 -->
                            <circle cx="22" cy="22" r="21" fill="rgba(20,20,20,0.78)" stroke="rgba(255,255,255,1)" stroke-width="1"/>
                            <!-- 旋轉群組：指針依 bearing 旋轉 -->
                            <g :transform="`rotate(${-currentBearing}, 22, 22)`">
                                <!-- 北方指針（紅色） -->
                                <polygon points="22,4 18.5,22 22,19.5 25.5,22" fill="#e84040"/>
                                <!-- 南方指針（灰色） -->
                                <polygon points="22,40 18.5,22 22,24.5 25.5,22" fill="#999999"/>
                                <!-- 東西刻度短線 -->
                                <line x1="4" y1="22" x2="7" y2="22" stroke="rgba(255,255,255,0.5)" stroke-width="1.2"/>
                                <line x1="37" y1="22" x2="40" y2="22" stroke="rgba(255,255,255,0.5)" stroke-width="1.2"/>
                            </g>
                            <!-- 中心圓點 -->
                            <circle cx="22" cy="22" r="2.2" fill="rgba(255,255,255,0.85)"/>
                        </svg>
                    </div>

                </div>

                <!-- 底圖選擇 -->
                <div
                    class="clsPanel"
                    :style="{ order: getPanelOrder('panelBaseMaps', corner), background: panelBackgroundColor }"
                    v-if="panelBaseMaps.show && panelBaseMaps.baseMaps.length>0 && panelBaseMaps.position===corner"
                >

                    <div
                        :style="{ overflow:'auto', ...panelBaseMaps.style }"
                        @wheel="handleWheel($event, panelBaseMaps)"
                    >
                        <div
                            :key="'bm:'+kbm"
                            style="padding:2px 0;"
                            v-for="(bm, kbm) in panelBaseMaps.baseMaps"
                        >

                            <!-- 底圖（colorShade 非空）：radio 單選 -->
                            <template v-if="bm.colorShade !== ''">
                                <label style="cursor:pointer; display:flex; align-items:center; gap:4px; font-size:0.8rem;">
                                    <input type="radio" :name="'bmr_'+_uid" :checked="bm.visible" @change="switchBaseMap(kbm)" @click="reloadBaseMapStyle(kbm)" />
                                    <span>{{ bm.name }}</span>
                                </label>
                            </template>

                            <!-- 疊加圖層（colorShade 空字串）：checkbox 多選 + opacity 滑桿 -->
                            <template v-else>
                                <label style="cursor:pointer; display:flex; align-items:center; gap:4px; font-size:0.8rem;">
                                    <input type="checkbox" :checked="bm.visible" @change="toggleOverlayVisible(kbm)" />
                                    <span>{{ bm.name }}</span>
                                </label>
                                <!-- type 為 style 不支援整組透明度(各層自帶 opacity), 不渲染滑桿; 預設值與值域統一由 getBaseMapOpacity 決定(R14) -->
                                <div v-if="bm.type !== 'style'" style="display:flex; align-items:center; gap:4px; padding-left:20px; padding-top:2px; font-size:0.75rem;">
                                    <input type="range" min="0" max="1" step="0.01" :value="bmOpacity(bm)" :disabled="!bm.visible" @input="setOverlayOpacity(kbm, $event.target.value)" style="width:70px;" />
                                    <span>{{ Math.round(bmOpacity(bm) * 100) }}%</span>
                                </div>
                            </template>

                        </div>
                    </div>

                </div>

                <!-- 圖層顯隱 -->
                <div
                    class="clsPanel"
                    :style="{ order: getPanelOrder('panelItems', corner), background: panelBackgroundColor }"
                    v-if="panelItems.show && items.length>0 && panelItems.position===corner"
                >

                    <div
                        :style="{ overflow:'auto', ...panelItems.style }"
                        @wheel="handleWheel($event, panelItems)"
                    >

                        <div
                            :key="'item:'+ki"
                            style="padding:2px 0;"
                            v-for="(item, ki) in items"
                        >

                            <label style="cursor:pointer; display:flex; align-items:center; gap:4px; font-size:0.8rem;">
                                <input type="checkbox" :checked="item.visible" @change="toggleItemVisible(ki, $event, item)" />
                                <span style="display:inline-flex; flex-direction:column; gap:1px;">
                                    <span>{{ item.name }}</span>
                                    <span v-if="item.msg" style="font-size:0.7rem; color:#888; font-weight:normal; white-space:pre-wrap;">{{ item.msg }}</span>
                                </span>
                            </label>

                        </div>

                    </div>

                </div>

                <!-- 地圖資訊（經緯度/縮放） -->
                <div
                    class="clsPanel"
                    :style="{ order: getPanelOrder('panelLabels', corner), background: panelBackgroundColor }"
                    v-if="panelLabels.show && panelLabels.type!=='bar' && panelLabels.position===corner"
                >

                    <div :style="{ overflow:'auto', ...panelLabels.style }">
                        <template v-if="panelLabels.title !== ''">
                            <div style="font-size:1.1rem; font-weight:bold; text-align:center;">{{ panelLabels.title }}</div>
                            <div style="border-top:1px solid #b9b9b9; margin:4px 0;"></div>
                        </template>
                        <table><tbody>
                            <tr v-for="(u, ku) in panelLabels.useItems" :key="ku">
                                <td style="text-align:right;">{{ panelLabels[u] }}</td><td> : </td>
                                <td>{{ getLabelValue(u) }}</td>
                            </tr>
                        </tbody></table>
                    </div>

                </div>

                <!-- 地圖資訊（經緯度/縮放）橫排 -->
                <div
                    class="clsLabelsBar"
                    :style="{ order: getPanelOrder('panelLabels', corner), background: panelLabels.backgroundColor, color: panelLabels.textColor, '--wml-line': panelLabels.lineColor, '--wml-text2': panelLabels.textColorSecondary, '--wml-zoomw': zoomLabelWidth }"
                    v-if="corner===labelsBarCorner"
                >
                    <div class="clsLabelsBarItems" :style="panelLabels.style">
                        <span class="clsLabelsBarItem" v-if="panelLabels.title !== ''">{{ panelLabels.title }}</span>
                        <span class="clsLabelsBarItem" v-for="(u, ku) in panelLabels.useItems" :key="ku">
                            <span class="clsLabelsBarName" v-if="panelLabels[u] !== ''">{{ panelLabels[u] }}</span>
                            <span class="clsLabelsBarValue" :class="'clsLabelsBarValue-'+u">{{ getLabelValue(u) }}</span>
                        </span>
                    </div>
                </div>

                <!-- 縮放按鈕 -->
                <div
                    class="clsPanel"
                    :style="{ order: getPanelOrder('panelZoom', corner), padding: '0', '--wmz-bg': panelZoom.backgroundColor, '--wmz-bg-hover': panelZoom.backgroundColorHover, '--wmz-icon': panelZoom.iconColor, '--wmz-icon-hover': panelZoom.iconColorHover }"
                    v-if="panelZoom.show && panelZoom.position===corner"
                >
                    <button class="clsZoomBtn" @click="zoomIn" :title="panelZoom.text.zoomIn">+</button>
                    <div :style="{ borderTop: `1px solid ${panelZoom.lineColor}` }"></div>
                    <button class="clsZoomBtn" @click="zoomOut" :title="panelZoom.text.zoomOut">−</button>
                </div>

                <!-- 比例尺 -->
                <div
                    class="clsPanel clsScale"
                    :style="{ order: getPanelOrder('panelScale', corner), background: 'rgba(0,0,0,0.6)', color:'#fff' }"
                    v-if="panelScale.show && !useBar && panelScale.position===corner"
                >
                    <div style="display:flex; align-items:center; gap:4px;">
                        <!-- 色條寬依整齊距離換算(R15); border-box 使實寬(含 1px 邊框)即為算出之寬度, 外高維持 5px(3px + 邊框) -->
                        <div :style="{ width: scaleBar.width+'px', height:'5px', background:'#fff', border:'1px solid #fff', boxSizing:'border-box' }"></div>
                        <span>{{ scaleBar.text }}</span>
                    </div>
                </div>

                <!-- 圖例區（等值線用） -->
                <div
                    class="clsPanel"
                    :style="{ order: getPanelOrder('panelLegends', corner), background: panelBackgroundColor }"
                    v-if="panelLegends.show && countVisible(contourSets)>0 && panelLegends.position===corner"
                >

                    <div
                        :style="{ display:'flex', alignItems:'flex-start', overflow:'auto', ...panelLegends.style }"
                        @wheel="handleWheel($event, panelLegends)"
                    >

                        <div
                            :key="'contourSet:'+kcontourSet"
                            v-for="(contourSet, kcontourSet) in contourSets"
                        >

                            <div
                                style="padding:4px 6px; white-space:nowrap;"
                                v-if="contourSet.visible"
                            >
                                <div style="margin-bottom:5px;">
                                    <div style="text-align:center;">{{ contourSet.title }}</div>
                                    <div style="font-size:0.85rem; text-align:center;" v-html="contourSet.legendMsg"></div>
                                </div>
                                <table style="border-collapse:collapse;">
                                    <tbody>
                                        <tr :key="'klegend:'+klegend" v-for="(legend, klegend) in contourSet.legend">
                                            <td style="height:18px; line-height:18px;" v-if="false">
                                                <span :style="`opacity:${legend.arrow?1:0};`">▶</span>
                                            </td>
                                            <td :style="`background:${legend.color}; width:18px; height:18px;`"></td>
                                            <td style="padding-left:5px;"></td>
                                            <td style="text-align:right; font-size:0.7rem; height:18px; line-height:18px;">
                                                <span v-html="legend.low"></span>
                                            </td>
                                            <td style="padding:0px 2px; text-align:center; font-size:0.7rem; height:18px; line-height:18px;">
                                                <span v-html="legend.delimiter"></span>
                                            </td>
                                            <td style="text-align:left; font-size:0.7rem; height:18px; line-height:18px;">
                                                <span v-html="legend.up"></span>
                                            </td>
                                            <td style="padding-left:3px;" v-if="legend.textExt"></td>
                                            <td style="text-align:left; font-size:0.7rem; height:18px; line-height:18px;" v-if="legend.textExt">
                                                <span v-html="legend.textExt"></span>
                                            </td>
                                        </tr>
                                    </tbody>
                                </table>
                            </div>

                        </div>

                    </div>

                </div>

            </div>

        </div>

        <!-- 隱藏的 slot 容器：用來承載外部傳入的 popup/tooltip slot 內容 -->
        <div style="display:none;">
            <!-- point popup -->
            <div ref="refPointPopup">
                <div ref="refPointPopupInner">
                    <CmpPopupResizable
                        :resizable="popupResizeCfg.resizable"
                        :resizeModes="popupResizeCfg.resizeModes"
                        :minWidth="popupResizeCfg.minWidth"
                        :minHeight="popupResizeCfg.minHeight"
                        :width="popupResizeCfg.width"
                        :height="popupResizeCfg.height"
                        @resizing-change="onPopupResizingChange"
                    >
                        <slot name="point-popup"
                            :point="activePoint"
                            :pointSet="activePointSet"
                        ></slot>
                    </CmpPopupResizable>
                </div>
            </div>
            <!-- point tooltip -->
            <div ref="refPointTooltip">
                <slot name="point-tooltip"
                    :point="activePointTooltip"
                    :pointSet="activePointSetTooltip"
                ></slot>
            </div>
            <!-- polyline popup -->
            <div ref="refPolylinePopup">
                <div ref="refPolylinePopupInner">
                    <CmpPopupResizable
                        :resizable="popupResizeCfg.resizable"
                        :resizeModes="popupResizeCfg.resizeModes"
                        :minWidth="popupResizeCfg.minWidth"
                        :minHeight="popupResizeCfg.minHeight"
                        :width="popupResizeCfg.width"
                        :height="popupResizeCfg.height"
                        @resizing-change="onPopupResizingChange"
                    >
                        <slot name="polyline-popup"
                            :polylineSet="activePolylineSet"
                            :polylineSets="polylineSets"
                        ></slot>
                    </CmpPopupResizable>
                </div>
            </div>
            <!-- polyline tooltip -->
            <div ref="refPolylineTooltip">
                <slot name="polyline-tooltip"
                    :polylineSet="activePolylineSetTooltip"
                    :polylineSets="polylineSets"
                ></slot>
            </div>
            <!-- polygon popup -->
            <div ref="refPolygonPopup">
                <div ref="refPolygonPopupInner">
                    <CmpPopupResizable
                        :resizable="popupResizeCfg.resizable"
                        :resizeModes="popupResizeCfg.resizeModes"
                        :minWidth="popupResizeCfg.minWidth"
                        :minHeight="popupResizeCfg.minHeight"
                        :width="popupResizeCfg.width"
                        :height="popupResizeCfg.height"
                        @resizing-change="onPopupResizingChange"
                    >
                        <slot name="polygon-popup"
                            :polygonSet="activePolygonSet"
                            :polygonSets="polygonSets"
                        ></slot>
                    </CmpPopupResizable>
                </div>
            </div>
            <!-- polygon tooltip -->
            <div ref="refPolygonTooltip">
                <slot name="polygon-tooltip"
                    :polygonSet="activePolygonSetTooltip"
                    :polygonSets="polygonSets"
                ></slot>
            </div>
            <!-- geojson popup -->
            <div ref="refGeojsonPopup">
                <div ref="refGeojsonPopupInner">
                    <CmpPopupResizable
                        :resizable="popupResizeCfg.resizable"
                        :resizeModes="popupResizeCfg.resizeModes"
                        :minWidth="popupResizeCfg.minWidth"
                        :minHeight="popupResizeCfg.minHeight"
                        :width="popupResizeCfg.width"
                        :height="popupResizeCfg.height"
                        @resizing-change="onPopupResizingChange"
                    >
                        <slot name="geojson-popup"
                            :geojsonSet="activeGeojsonSet"
                            :geojsonSets="geojsonSets"
                        ></slot>
                    </CmpPopupResizable>
                </div>
            </div>
            <!-- geojson tooltip -->
            <div ref="refGeojsonTooltip">
                <slot name="geojson-tooltip"
                    :geojsonSet="activeGeojsonSetTooltip"
                    :geojsonSets="geojsonSets"
                ></slot>
            </div>
            <!-- contour popup -->
            <div ref="refContourPopup">
                <div ref="refContourPopupInner">
                    <CmpPopupResizable
                        :resizable="popupResizeCfg.resizable"
                        :resizeModes="popupResizeCfg.resizeModes"
                        :minWidth="popupResizeCfg.minWidth"
                        :minHeight="popupResizeCfg.minHeight"
                        :width="popupResizeCfg.width"
                        :height="popupResizeCfg.height"
                        @resizing-change="onPopupResizingChange"
                    >
                        <slot name="contour-popup"
                            :contourSet="activeContourSet"
                            :contourSets="contourSets"
                        ></slot>
                    </CmpPopupResizable>
                </div>
            </div>
            <!-- contour tooltip -->
            <div ref="refContourTooltip">
                <slot name="contour-tooltip"
                    :contourSet="activeContourSetTooltip"
                    :contourSets="contourSets"
                ></slot>
            </div>
            <!-- 沒有插槽內容時 popupPoint、popupFeatureById 所用之文字彈窗 -->
            <div ref="refTextPopup">
                <div ref="refTextPopupInner">
                    <CmpPopupResizable
                        :resizable="popupResizeCfg.resizable"
                        :resizeModes="popupResizeCfg.resizeModes"
                        :minWidth="popupResizeCfg.minWidth"
                        :minHeight="popupResizeCfg.minHeight"
                        :width="popupResizeCfg.width"
                        :height="popupResizeCfg.height"
                        @resizing-change="onPopupResizingChange"
                    >
                        <div :style="`padding:8px; ${popupResizeCfg.resizable?'height:100%; box-sizing:border-box; overflow:auto;':''}`"><b>{{ popupText.title }}</b><br/>{{ popupText.msg }}</div>
                    </CmpPopupResizable>
                </div>
            </div>
        </div>

    </div>
</template>

<script>
import map from 'lodash-es/map.js'
import each from 'lodash-es/each.js'
import findLast from 'lodash-es/findLast.js'
import omit from 'lodash-es/omit.js'
import get from 'lodash-es/get.js'
import isEqual from 'lodash-es/isEqual.js'
import cloneDeep from 'lodash-es/cloneDeep.js'
import isfun from 'wsemi/src/isfun.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import isarr from 'wsemi/src/isarr.mjs'
import isobj from 'wsemi/src/isobj.mjs'
import isbol from 'wsemi/src/isbol.mjs'
import isearr from 'wsemi/src/isearr.mjs'
import dig from 'wsemi/src/dig.mjs'
import debounce from 'wsemi/src/debounce.mjs'
import isPlainObj from 'wsemi/src/isPlainObj.mjs'
import 'maplibre-gl/dist/maplibre-gl.css'
import defBaseMaps from '../js/defBaseMaps.mjs'
import defTerrainMap from '../js/defTerrainMap.mjs'
import uiRes from '../uiRes.mjs'
import { createMap, applyProjection as _applyProjection, applyZoomRange } from '../js/mapCore.mjs'
import { maplibregl } from '../js/maplibreWorker.mjs'
import { readMapError } from '../js/mapError.mjs'
import { createMoveState, MOVE_STATE_MOVING } from '../js/moveState.mjs'
import { createReadyState } from '../js/readyState.mjs'
import { createPoseEcho, isPoseNear } from '../js/poseEcho.mjs'
import { createBaseMapStyleLoader, stopBaseMapSprite, resumeBaseMapSprite } from '../js/baseMapStyles.mjs'
import { applyBaseMaps, addBaseMapStyles, applyTerrain, rebuildTerrain, updateTerrainExaggeration, switchBaseMap as _switchBaseMap, toggleOverlayVisible as _toggleOverlayVisible, setOverlayOpacity as _setOverlayOpacity, previewOverlayOpacity as _previewOverlayOpacity, getBaseMapOpacity, updateBaseMapPaint, isBaseMapsPaintOnlyDiff, isBaseMapsStructuralDiff, updateBaseMapsIncremental } from '../js/basemapManager.mjs'
import { computeBasicOpt, computeViewOpt, isOptBaseMapsChanged, computePanelBaseMaps, computePanelCompassRose, computePanelCompass3d, computePanelLabels, computePanelItems, computePanelZoom, computePanelScale, computePanelAttribution, computePanelLegends, computeClusterOpts } from '../js/configProcessor.mjs'
import { computeScaleBar, measureRow } from '../js/scaleBar.mjs'
import { clearTrackedByPrefix, buildItemsList, countVisible } from '../js/layerVisibility.mjs'
import { createDirectionalPopup, recheckSinglePopupDir, registerIconImage, hasPopupSlot } from '../js/popupManager.mjs'
import { renderPointSets as renderPointSetsImpl, renderPolylineSets as renderPolylineSetsImpl, renderPolygonSets as renderPolygonSetsImpl, renderGeojsonSets as renderGeojsonSetsImpl, renderImageSets as renderImageSetsImpl, renderContourSets as renderContourSetsImpl, hasPendingPointSets } from '../js/layerRenderers.mjs'
import { getMapObject as _getMapObject, calcPanToCenter, findPointById, resolveFeatureById } from '../js/publicApi.mjs'
import { copyOpt, touchOpt, isEqualOpt, readOptItem, writeOpt } from '../js/copyOpt.mjs'
import { readModelSets } from '../js/modelSets.mjs'
import { FEATURE_TYPES, getFeatureRank, findModelPlace } from '../js/layerOrder.mjs'
import { SETS_KEYS, readSetRows, isSetRowsChanged, findSetRow, findOptSet, findClickedRow } from '../js/optSets.mjs'
import { optReader, readText, readPopupSizes, readSetBase, getSetFields, readSetNums, readPointSet, readPointType, readPointNum, readPointCircle, readPointDraw, keepPointDraws, getPointAnchor, readImageSetNums, readContourNums, readGradient, readLatLng } from '../js/numOpts.mjs'
import CmpPopupResizable from './CmpPopupResizable.vue'
import CmpAttributionBar from './CmpAttributionBar.vue'


//opt 之資料鍵與其變更處理。各鍵於 mounted 各掛一個深層監看; opt 設定之監看(created)略過這些鍵,
//否則任何設定變更(含每次平移之位姿寫回)皆須走訪全部點位。新增資料型別時只加於此
const dataWatchs = {
    imageSets: 'changeImageSetsDebounce',
    pointSets: 'changePointSetsDebounce',
    pointSetsClick: 'changePointSetsDebounce',
    polylineSets: 'changePolylineSetsDebounce',
    polylineSetsClick: 'changePolylineSetsDebounce',
    polygonSets: 'changePolygonSetsDebounce',
    polygonSetsClick: 'changePolygonSetsDebounce',
    geojsonSets: 'changeGeojsonSetsDebounce',
    geojsonSetsClick: 'changeGeojsonSetsDebounce',
    contourSets: 'changeContourSetsDebounce',
    contourSetsClick: 'changeContourSetsDebounce',
    modelSets: 'changeModelSetsDebounce',
    modelSetsClick: 'changeModelSetsDebounce',
    modelEngine: 'changeModelSetsDebounce',
}
const defPanelsOrder = ['panelBaseMaps', 'panelLabels', 'panelScale', 'panelCompassRose', 'panelCompass3d', 'panelZoom', 'panelItems', 'panelLegends']


/**
 * 深度凍結「大量座標」欄位（points / latLngs），使 Vue 2 observe 直接跳過該子樹
 * Vue 2 之 observe() 對 !Object.isExtensible 者不遞迴、不掛 getter/setter，
 * 萬點級資料存入 reactive data 之深走訪成本(數百 ms)因此免除。
 *
 * 僅可用於「套件內外皆唯讀」之座標欄位:
 *   - 組物件本身不可凍結: syncSetsVisible / toggleItemVisible / modifyItemsVisible 會回寫 visible
 *   - contourSets 不可凍結: renderContourSets 會回寫 cs.legend
 * 座標欄位來源為 processSetsChange 內 copyOpt 之私有副本, 凍結不影響呼叫端原資料。
 * 副本保有原資料之循環與共用參照, 故同 copyOpt、touchOpt 記下已造訪者, 各物件只處理一次。
 */
function freezeCoordField(v, seen = new Set()) {
    let isArr = isarr(v)
    if (!isArr && !isobj(v)) return v //數值/字串/函數等原生值不處理
    if (seen.has(v)) return v
    seen.add(v)
    let vs = isArr ? v : Object.values(v)
    for (let i = 0; i < vs.length; i++) freezeCoordField(vs[i], seen)
    return Object.freeze(v)
}


/**
 * 各型別繪製函數所用之已追蹤來源與圖層清單: 讀寫皆直達元件當下之清單, 不交出副本。
 * 圖標之圖層於圖片載完才加入, 晚於繪製函數返回, 其間其他型別之繪製已換掉清單
 */
function getTracked(vo) {
    return {
        get sourceIds() {
            return vo.trackedSourceIds
        },
        set sourceIds(v) {
            vo.trackedSourceIds = v
        },
        get layerIds() {
            return vo.trackedLayerIds
        },
        set layerIds(v) {
            vo.trackedLayerIds = v
        },
    }
}


//文字彈窗之標題與說明: 照原文顯示, 非字串者視為未給(清單內之點與各組於正規化時已同此)
function readPopupText(item) {
    let { title, msg } = item
    return { title: isestr(title) ? title : '', msg: isestr(msg) ? msg : '' }
}


//以方法開啟之彈窗之內容: 有插槽內容者為該插槽之活元素(可互動), 沒有者為文字彈窗
function getPopupContent(vo, refName) {
    let el = vo.$refs[refName]
    return hasPopupSlot(el) ? el : vo.$refs.refTextPopupInner
}


//讀取全域 click 函數(opt.xxxSetsClick), 非函數者為 null
function readClick(opt, key) {
    return optReader(opt)(key, null, isfun, 'a function')
}


//集合之穩定識別碼 kid: 使用者給 key(字串, 需於陣列內唯一)則陣列位移時組身分不變(可走逐組差異跳過); 未給則為索引字串
function getKid(set, k) {
    let key = optReader(set).read('key')
    return isestr(key) ? `k-${key}` : String(k)
}


//圓點之半徑(恆為有限數)、顏色與線寬寫入點 p(元件內部之副本), 供插槽、回呼與彈窗取用。
//圖標之繪製不用此四值: 圖標點有給其一者才判定, 其餘直接取集合之值 vSet
function fillPoint(p, draw, st, vSet) {
    let v = draw
    if (draw.type !== 'circle') {
        let isGiven = (k) => p[k] !== undefined && p[k] !== null
        v = isGiven('size') || isGiven('fillColor') || isGiven('lineColor') || isGiven('lineWidth') ? readPointCircle(optReader(p), st) : vSet
    }
    p.radius = v.radius; p.fillColor = v.fillColor; p.lineColor = v.lineColor; p.lineWidth = v.lineWidth
}


//三維模型之引擎函數, 未給或無效者為 null
function readModelEngine(opt) {
    return optReader(opt)('modelEngine', null, isfun, 'a function')
}


//圖層面板各列產生時, 各型別清單之紀錄(R28): 列物件 → { 型別: readSetRows 之結果 }; 另存於此, 使交給 modifyItemsVisible 之列不含內部資料
const itemRows = new WeakMap()


//移除元件之地圖; 引擎移除時只中止其欄位現有之圖示檔下載, 連續切換後欄位已清空, 故先行中止
function removeMap(vo) {
    stopBaseMapSprite(vo.map)
    vo.map.remove()
    vo.map = null
}

/**
 * WMaplibreglVue2 - 使用 MapLibre GL JS 重構的地圖組件（Vue 2）
 * 所有面板透過四角容器 (corner container) 自動堆疊，不重疊。
 *
 * 核心業務邏輯已提取至 src/js/ 模組，此元件僅保留：
 *   - 響應式狀態（data / computed / watch）
 *   - 薄委派方法（調用模組函式 + 同步 Vue 狀態）
 *   - Vue 特定操作（$nextTick / $refs / $forceUpdate）
 *
 * 根節點 state 屬性（唯讀，圖台移動狀態，比照 w-component-vue WDrawer 之 state 語彙，供使用端與 e2e 偵測圖台是否已靜止，讀法如 this.$refs.wm.$el.getAttribute('state')，e2e 以 Playwright 等候根節點 [state="idle"] 即可，詳見 README）：
 *   - 'moving'：移動中。初次載入完成（首次 idle）前亦為此值；其後自 maplibre 的 movestart 起至 idle 止，涵蓋 panTo/centerTo、easeTo、flyTo、jumpTo、zoomTo、縮放按鈕、滾輪縮放、拖曳、羅盤、容器尺寸改變(resize)與投影切換（opt.projection 變更、自動投影於層級8的切換、使用端經 getMapObject().setProjection 切換；投影切換可無相機移動，以 maplibre 的 projectiontransition 標記）；相機停止後仍等圖磚載入與繪製完成才轉為 idle，故此時 map.isMoving() 已為 false 而值仍可為 moving；靜止時收到滾輪事件即轉為 moving（搶在 movestart 之前，maplibre 滾輪縮放自首個 wheel 事件到 movestart 約有 40~80ms）；相機已停、仍在等 idle 時收到滾輪事件則維持 moving，該滾輪之 movestart 前之 idle 不採計，不會先轉 idle 再轉 moving（滾輪恰在前一次移動之最後數十毫秒內、isMoving() 仍為 true 時到達者除外）。容器尺寸改變由 maplibre 內建 trackResize 單一來源處理，一次尺寸改變只發一組 movestart/resize/moveend；state 為 Vue 響應式屬性（微任務更新），moving → idle 若於同一 JS 任務內完成（如 resize 後同步重繪即達 idle）則被 Vue 合併，屬性不曾顯示 moving（此時地圖已靜止，維持 idle 即為真），使用端請等待 idle，不要等待 moving 出現。
 *   - 'idle'：靜止。maplibre 的 idle 事件（相機不在移動，且目前請求之圖磚皆已載入、繪製完成）。此時 map.isMoving() 為 false 且 map.loaded() 為 true，畫面與中心、層級不再改變。
 *   - 逾時後備：相機停止 3000ms 後仍未收到 idle（圖磚逾時未載完、繪製被暫停等）仍落定為 idle；滾輪事件後 600ms 內地圖未開始移動（如層級已達上下限；其間再到之滾輪相隔逾約 400ms 者才重新起算，較密之連續滾動於停止後隨 idle 落定）亦落定為 idle，但滾輪到達時仍在等 idle 而其後也還沒收到者，照原本之等待繼續；逾時當下地圖仍在移動（長動畫、持續手勢）則續等。
 *   - 只新增屬性，不改變既有外觀、行為與動畫；與 loading 屬性並存（loading 為 true 時才有該屬性，載入結束後移除，結束時點見下方 loading 事件）；state 於地圖 load 之後轉為 idle 當下 loading 已移除，反向不成立（持續移動者 loading 先結束而 state 仍為 moving）。
 *
 * 公開方法 previewOverlayOpacity(name, val)（連續調整疊加層透明度，如拖曳滑桿；詳見 README）：以名稱定位疊加層，只改地圖上該圖層之繪製屬性，不回寫 opt、不改元件內部 baseMaps、不重繪面板，可逐幀呼叫，回傳 true 表已套用、false 表未套用（不拋錯）；放開時以 setOverlayOpacity(idx, val) 或更新 opt.panelBaseMaps.baseMaps[i].opacity 提交。
 *
 * 公開方法 setOverlayOpacity(idx, val)：以索引定位疊加層、寫入 val 並套用；val 須為 0~1 之有效數字(數字或數字字串)，無效或超界不改動任何資料；回傳 true 表已寫入、false 表未寫入。
 *
 * 數值欄位之判定：以下各數值選項以有效數字(數字或數字字串)判定，NaN、±Infinity、'0x10'、'12abc'、空字串、布林、null、陣列與物件等無效值及超出各鍵範圍者一律視為未給而取預設(註明夾限者除外；影像四至為必要值，無效即略過該影像)；
 * 座標以[緯度,經度]給予，兩值皆須為有效數字(數字或數字字串)且緯度在±90內，經度不限範圍(可跨換日線)；圖形資料內有無效者不當成0繪製，而是略過該點或該組並console.warn，其餘照常；
 * 設定物件(各 *Sets 元素與各面板設定)只讀自有屬性且須為一般物件(物件字面值或 JSON 解析結果)，類別實例之欄位視為未給(*Sets元素之圖形資料與自訂欄位仍保留)，讀取時拋錯之欄位亦視為未給。
 *
 * @vue-prop {Object} opt 輸入資料設定物件
 * @vue-prop {Array} [opt.center=[23.5, 121.1]] 輸入地圖顯示中點陣列，陣列為WGS84[緯度,經度]，須恰為2個有效數字(數字或數字字串，如'23.5')且緯度在±90內，否則視為未給(用預設)，地圖移動後以數字寫回本欄位，使用端將寫回之值取位後再給者以所給者為準，預設[23.5, 121.1]
 * @vue-prop {Number} [opt.zoom=6] 輸入地圖顯示層級數字，可給數字或數字字串，非有效數字(含NaN、±Infinity、'0x10')視為未給(用預設6)，範圍由opt.minZoom與opt.maxZoom決定(元件不另夾值)，超出範圍者由地圖拉入範圍，使用者縮放、縮放按鈕或API縮放後會把地圖實際層級寫回本欄位(地球投影下實際下限隨緯度略低於minZoom，墨卡托投影下受容器高度限制而略高於minZoom，皆以實際層級為準；地球投影下僅改center時地圖亦會依緯度差調整層級並寫回本欄位；使用端將寫回之值取位後再給者以所給者為準)，欲於執行期變更或接收寫回須於opt預先宣告此鍵，預設6
 * @vue-prop {Number} [opt.minZoom=0] 輸入地圖可縮小至之最小顯示層級數字，使用者縮放、縮放按鈕、opt.zoom與API皆受此限制，可給數字或數字字串，夾在0~24，非數值或非有限數視為未給，大於maxZoom時忽略minZoom並console.warn，可於執行期變更(須於opt預先宣告此鍵)，預設0
 * @vue-prop {Number} [opt.maxZoom=22] 輸入地圖可放大至之最大顯示層級數字，給法同minZoom(夾在0~24)，可於執行期變更(須於opt預先宣告此鍵)，預設22；此為地圖顯示層級上限，與圖磚層級不同(256px圖磚於地圖層級z約請求z+1級)，各底圖服務之層級上限請以baseMaps[i].maxzoom設定(超過時改以該級圖磚放大顯示)，勿以本欄位遷就單一圖資；欲還原舊版上限18可給18
 * @vue-prop {String} [opt.panelBackgroundColor='rgba(255,255,255,0.95)'] 輸入各顯示資訊區背景顏色字串，非字串視為未給，預設'rgba(255,255,255,0.95)'
 * @vue-prop {String} [opt.projection=''] 輸入地圖投影方式字串，''代表自動(顯示層級≤8用球面globe、以上用平面mercator)，可選'globe'、'mercator'，其餘值視為''，預設''
 * @vue-prop {Number} [opt.maxPitch=60] 輸入地圖可傾斜至之最大角度數字，單位度，預設60，須為0~90之有效數字(數字或數字字串)，無效視為未給，可於執行期變更(須於opt預先宣告此鍵)，小於現行傾斜角時地圖轉回至該角度
 * @vue-prop {Boolean} [opt.antialias=false] 輸入是否平滑三維圖形邊緣布林值，只有true才開啟，預設false，僅於建立地圖時讀取，沒有顯示卡之電腦開啟後繪製變慢
 * @vue-prop {Boolean} [opt.displayOrderByType=true] 輸入是否依圖徵型別面積序堆疊布林值，開啟時圖層由上而下為點>線>面>等值線>影像，且點擊命中最上層型別(小面積優先)，非布林視為未給，預設true
 * @vue-prop {String} [opt.popupPosition='top'] 輸入popup預設彈出方向字串，可選'top'、'bottom'、'left'、'right'，其餘值視為未給，靠近地圖邊緣時會自動翻轉，預設'top'
 * @vue-prop {String} [opt.tooltipPosition='left'] 輸入tooltip預設彈出方向字串，可選'top'、'bottom'、'left'、'right'，其餘值視為未給，預設'left'
 * @vue-prop {Array} [opt.panelsOrder=詳見程式碼] 輸入各角落內面板的堆疊順序陣列，預設值詳見程式碼的defPanelsOrder
 * @vue-prop {Object} [opt.popupResize={}] 輸入popup可拖曳調整大小的設定物件，預設{}
 * @vue-prop {Boolean} [opt.popupResize.resizable=false] 輸入是否開啟popup四邊/四角拖曳調整大小布林值，滑鼠左鍵、觸控與觸控筆皆可拖曳，其他滑鼠按鍵不動作；把手於滑鼠停留時顯示，於無法停留之裝置(如手機)常態顯示；放開後保留當下尺寸。false時為純穿透、行為與未啟用一致，預設false
 * @vue-prop {Array} [opt.popupResize.resizeModes=詳見程式碼] 輸入可拖曳的把手方向陣列，元素可為'top'、'bottom'、'left'、'right'、'top-left'、'top-right'、'bottom-left'、'bottom-right'，預設為八向全開
 * @vue-prop {Number} [opt.popupResize.minWidth=200] 輸入popup可調整的最小寬度數字，單位px，預設200，須大於等於0之有效數字(數字或數字字串)，無效視為未給
 * @vue-prop {Number} [opt.popupResize.minHeight=200] 輸入popup可調整的最小高度數字，單位px，預設200，須大於等於0之有效數字(數字或數字字串)，無效視為未給
 * @vue-prop {Number} [opt.popupResize.width=400] 輸入popup初始寬度數字，單位px，預設400，須大於等於0之有效數字(數字或數字字串)，無效視為未給
 * @vue-prop {Number} [opt.popupResize.height=300] 輸入popup初始高度數字，單位px，預設300，須大於等於0之有效數字(數字或數字字串)，無效視為未給
 * @vue-prop {Boolean} [opt.clusterPoints=false] 輸入是否啟用點叢集布林值，非布林視為未給，預設false
 * @vue-prop {Number} [opt.clusterPointsRadius=50] 輸入點叢集半徑數字，單位px，預設50，須大於0之有效數字(數字或數字字串)，無效視為未給
 * @vue-prop {Number} [opt.clusterPointsMaxZoom=14] 輸入點叢集套用的最大顯示層級數字，預設14，須為0~24之有效數字(數字或數字字串)，超出範圍與無效視為未給
 * @vue-prop {Number} [opt.clusterPointsLevelNum=3] 輸入點叢集分級數量整數，須為1~16之整數(數字或數字字串)，0、負數、小數、超過16與無效值視為未給(上限理由：預設門檻逐級乘10，16級時最末門檻10^15仍為可精確表示之整數，且超過約9~12級即難以目視分辨)，預設3
 * @vue-prop {Array} [opt.clusterPointsLevelValues=[10,100]] 輸入點叢集各級的點數門檻陣列，長度須為分級數量-1，各元素須為有效數字(數字或數字字串)且嚴格遞增，長度不符、任一元素無效或未嚴格遞增時整個陣列用預設，預設[10,100]，分級數量大於3時其後逐級乘10
 * @vue-prop {Array} [opt.clusterPointsLevelRadius=[10,15,20]] 輸入點叢集各級的圓半徑陣列，單位px，長度須為分級數量，各元素須為大於等於0之有效數字(數字或數字字串)，長度不符或任一元素無效時整個陣列用預設，預設[10,15,20]，分級數量大於3時其後逐級加5
 * @vue-prop {Array} [opt.clusterPointsLevelFillColors=詳見程式碼] 輸入點叢集各級的填充顏色陣列，長度須為分級數量，各元素須為非空白之字串，長度不符或任一元素無效時整個陣列用預設；不檢測顏色是否可解析，無法解析者由MapLibre拒絕，叢集不顯示，預設值詳見程式碼，分級數量大於3時其後沿用末值
 * @vue-prop {Array} [opt.clusterPointsLevelLineColors=['#fff','#fff','#fff']] 輸入點叢集各級的框線顏色陣列，長度須為分級數量，各元素須為非空白之字串，長度不符或任一元素無效時整個陣列用預設；不檢測顏色是否可解析，無法解析者由MapLibre拒絕，叢集不顯示，預設['#fff','#fff','#fff']，分級數量大於3時其後沿用末值
 * @vue-prop {Array} [opt.clusterPointsLevelLineWidths=[2,2,2]] 輸入點叢集各級的框線寬度陣列，單位px，長度須為分級數量，各元素須為大於等於0之有效數字(數字或數字字串)，長度不符或任一元素無效時整個陣列用預設，預設[2,2,2]，分級數量大於3時其後沿用末值
 * @vue-prop {Array} [opt.clusterPointsLevelTextSizes=[12,12,12]] 輸入點叢集各級的計數文字大小陣列，單位px，長度須為分級數量，各元素須為大於等於0之有效數字(數字或數字字串)，長度不符或任一元素無效時整個陣列用預設，預設[12,12,12]，分級數量大於3時其後沿用末值
 * @vue-prop {Array} [opt.clusterPointsLevelTextColors=['#fff','#fff','#fff']] 輸入點叢集各級的計數文字顏色陣列，長度須為分級數量，各元素須為非空白之字串，長度不符或任一元素無效時整個陣列用預設；不檢測顏色是否可解析，無法解析者由MapLibre拒絕，叢集不顯示，預設['#fff','#fff','#fff']，分級數量大於3時其後沿用末值
 * @vue-prop {Boolean} [opt.panelBaseMaps.show=true] 輸入是否顯示底圖選擇區布林值，非布林視為未給，預設true
 * @vue-prop {Array} [opt.panelBaseMaps.baseMaps=詳見程式碼] 輸入底圖選擇清單陣列，各元素為底圖設定物件(欄位見下)，預設值詳見程式碼的defBaseMaps(免金鑰之公開服務，預設顯示OpenFreeMap(淺灰)；需權杖之服務由使用端自行申請並給網址)。給陣列即照用：空陣列為無底圖，只有地圖底色，不顯示底圖面板，不請求任何底圖資源，執行期可給空陣列移除底圖，再給非空陣列恢復；未給或非陣列視為未給，首次用預設清單，其後沿用現行清單(現行為空清單者維持無底圖)；非物件之元素略過，面板與公開方法之索引以略過後之清單為準；面板操作與公開方法皆以執行當下之清單為準，同一輪內先改清單再呼叫者亦然。空陣列不影響地形，完全不對外連線須另給terrainMap為{}
 * @vue-prop {String} [opt.panelBaseMaps.baseMaps[i].name=詳見程式碼] 輸入第i個底圖的名稱字串，供面板清單顯示
 * @vue-prop {String} [opt.panelBaseMaps.baseMaps[i].url=詳見程式碼] 輸入第i個底圖的連結字串，依type而異：raster為圖磚網址樣板，支援{s}(子網域a/b/c，可出現多次，同一網址內皆代入同一個)、{z}/{x}/{y}、//(自動補https)，maplibre原生之{quadkey}、{bbox-epsg-3857}等佔位符原樣支援；wms為服務端點(自動附加GetMap參數)；vector為TileJSON網址(支援//自動補https，不支援圖磚樣板與{s})；style為MapLibre style JSON網址(樣式檔於同一頁面內依網址快取，最多64份)。url非有效字串之條目會被略過(console.warn)且不影響其他條目
 * @vue-prop {String} [opt.panelBaseMaps.baseMaps[i].type=raster] 輸入第i個底圖的來源類型字串，省略代表raster圖磚，可為'wms'、'vector'、'style'(url指向完整MapLibre style JSON，於該底圖首次顯示時才下載，整組sources/layers注入現有地圖，glyphs/sprite為全圖台單例，由最後變為可見者決定；下載失敗、單次下載滿30秒未完成或內容無法套用時console.warn一則，並於3、10、30秒後各自動重新下載一次，其後再次點選該底圖或變更底圖清單之結構〔增刪條目或改網址等欄位〕時重新下載)，預設raster
 * @vue-prop {String} [opt.panelBaseMaps.baseMaps[i].colorShade=''] 輸入第i個底圖的色調字串，非空(如'light'/'dark')代表底圖(radio單選)，空字串''代表疊加層(checkbox多選並有透明度滑桿)，預設''
 * @vue-prop {Boolean} [opt.panelBaseMaps.baseMaps[i].visible=false] 輸入是否顯示第i個底圖布林值，非布林者視為未給，預設false
 * @vue-prop {Number} [opt.panelBaseMaps.baseMaps[i].opacity=1] 輸入第i個底圖的透明度數字(0~1)，可給數字或數字字串，超出範圍夾限、非有效數字(含NaN、±Infinity、'0x10')視為未給，raster與wms預設1、vector預設0.8(疊加層面板滑桿與實繪一致)，type為'style'時不支援(各層自帶opacity，面板亦不顯示滑桿)
 * @vue-prop {String} [opt.panelBaseMaps.baseMaps[i].layerType='fill'] 輸入第i個底圖(type為vector時)的圖層類型字串，可選'fill'、'line'、'fill-extrusion'，其餘值視為未給，預設'fill'
 * @vue-prop {String} [opt.panelBaseMaps.baseMaps[i].layer=''] 輸入第i個底圖(type為vector時)的source-layer名稱字串，預設''
 * @vue-prop {String} [opt.panelBaseMaps.baseMaps[i].layers=''] 輸入第i個底圖(type為wms時)的LAYERS參數字串，多個圖層以逗號分隔，各名稱照原文給即可(自動做網址編碼，已編碼者保持原樣)，預設''
 * @vue-prop {Number} [opt.panelBaseMaps.baseMaps[i].maxzoom=null] 輸入第i個底圖(type為raster、wms、vector時)的圖磚來源最大層級整數，即服務實際提供圖磚之最深「圖磚層級」(非地圖顯示層級：256px圖磚於地圖層級z時約請求z+1級)，超過時改以該級圖磚放大顯示，避免請求不存在之層級致圖層空白並報錯，圖台可放大至opt.maxZoom(預設22，此時請求之圖磚層級可達23)，故服務層級未達該值之圖磚服務須給本欄位，可給數字或數字字串，小數無條件捨去，負數、非有限數或非數值視為未給，不給則沿用maplibre預設(raster與wms為22，vector依其TileJSON)，vector僅宜往內限縮TileJSON之範圍(大於TileJSON者會請求不存在之層級)，type為'style'時不適用(由style JSON自帶)，預設null
 * @vue-prop {Number} [opt.panelBaseMaps.baseMaps[i].minzoom=null] 輸入第i個底圖(type為raster、wms、vector時)的圖磚來源最小層級整數，需求之圖磚層級低於此值時不請求圖磚且該處不顯示(地圖俯視或開啟地形時，遠景低於此層級之區域亦不顯示)，給法同maxzoom但小數無條件進位，須不大於服務最大層級，與maxzoom同時給且大於maxzoom時忽略minzoom，不給則沿用maplibre預設(raster與wms為0，vector依其TileJSON)，type為'style'時不適用，預設null
 * @vue-prop {String} [opt.panelBaseMaps.baseMaps[i].attribution=null] 輸入第i個底圖(type為raster、wms、vector時)的來源標示字串，以HTML顯示(僅保留連結等安全標籤)，該底圖顯示時常駐列於地圖右下角，多個來源以' | '分隔且重複者只列一次，不給或非有效字串時raster與wms不列、vector沿用其TileJSON自帶者，type為'style'時不適用(沿用其來源TileJSON自帶者)，目前可見之底圖與啟用中之地形皆無來源標示時整行不出現，opt.panelAttribution.type為'bar'時改列於底部資訊列，只保留文字、連結(http、https、mailto)與b、strong、i、em、span、br、sup、sub(屬性一律去除)，含換行(br)者不列於列內而浮於列上，預設null
 * @vue-prop {Boolean} [opt.panelBaseMaps.baseMaps[i].attributionInline=null] 輸入第i個底圖的來源標示是否直接列於底部資訊列布林值，不給則依opt.panelAttribution.inlineKinds，服務條款要求不需操作即可看到之疊加層(例如資料取自OpenStreetMap者)給true，只於opt.panelAttribution.type為'bar'時有作用，預設null
 * @vue-prop {Boolean} [opt.panelBaseMaps.baseMaps[i].attributionCollapsible=true] 輸入第i個底圖的來源標示於底部資訊列放不下時，是否可於顯示一段時間後收進圖資來源面板布林值，服務條款不許收合者(例如tile.openstreetmap.org)給false：一律直接列出(不論attributionInline與inlineKinds)，放不下時一直浮於列上並可折行，只於opt.panelAttribution.type為'bar'時有作用，預設true(defBaseMaps之OpenStreetMap與OpenTopoMap給false)
 * @vue-prop {Object} [opt.panelBaseMaps.baseMaps[i].logo=null] 輸入第i個底圖之服務所要求的標誌設定物件，該底圖顯示時列於底部資訊列，同一圖檔只列一次，未給有效之src、width、height者不列，只於opt.panelAttribution.type為'bar'時有作用，預設null
 * @vue-prop {String} [opt.panelBaseMaps.baseMaps[i].logo.src] 輸入標誌圖檔來源字串，可使用base64格式或網址
 * @vue-prop {Number} [opt.panelBaseMaps.baseMaps[i].logo.width] 輸入標誌顯示寬度數字，單位px，須為大於0之有效數字(數字或數字字串)
 * @vue-prop {Number} [opt.panelBaseMaps.baseMaps[i].logo.height] 輸入標誌顯示高度數字，單位px，須為大於0之有效數字(數字或數字字串)，宜小於opt.panelAttribution.height，超出者被裁去
 * @vue-prop {String} [opt.panelBaseMaps.baseMaps[i].logo.href=''] 輸入標誌連結字串，只收http或https之絕對網址(以//開頭者自動補https)，未給或無效者標誌不帶連結，預設''
 * @vue-prop {String} [opt.panelBaseMaps.baseMaps[i].logo.title=''] 輸入標誌提示文字字串，預設''
 * @vue-prop {String} [opt.panelBaseMaps.baseMaps[i].colorFillExtrusion=null] 輸入第i個底圖(layerType為fill-extrusion時)的統一建物顏色字串，不傳則回退用資料colour屬性，預設null
 * @vue-prop {String} [opt.panelBaseMaps.position='topleft'] 輸入底圖選擇區位置字串，可選'topleft'、'topright'、'bottomleft'、'bottomright'，其餘值視為未給，預設'topleft'
 * @vue-prop {Number} [opt.panelBaseMaps.width=null] 輸入底圖選擇區寬度數字，單位px，預設null，須大於等於0之有效數字(數字或數字字串)，無效視為未給
 * @vue-prop {Number} [opt.panelBaseMaps.maxWidth=null] 輸入底圖選擇區最大寬度數字，單位px，預設null，須大於等於0之有效數字(數字或數字字串)，無效視為未給
 * @vue-prop {Number} [opt.panelBaseMaps.height=null] 輸入底圖選擇區高度數字，單位px，預設null，須大於等於0之有效數字(數字或數字字串)，無效視為未給
 * @vue-prop {Number} [opt.panelBaseMaps.maxHeight=null] 輸入底圖選擇區最大高度數字，單位px，預設null，須大於等於0之有效數字(數字或數字字串)，無效視為未給
 * @vue-prop {Boolean} [opt.panelBaseMaps.stopWheel=false] 輸入底圖選擇區當過高出現垂直捲軸時，是否可接收捲軸布林值，非布林視為未給，預設false
 * @vue-prop {Object} [opt.panelBaseMaps.terrainMap=詳見程式碼] 輸入3D地形設定物件，不給則使用程式碼的defTerrainMap(遠端DEM)，給物件即整組取代預設(未給之欄位不繼承預設，例如只給exaggeration則無地形)，給{}則不套用地形，預設值詳見程式碼的defTerrainMap
 * @vue-prop {String} [opt.panelBaseMaps.terrainMap.terrainSource.url] 輸入地形DEM圖磚網址樣板字串，支援{z}/{x}/{y}、//(自動補https)，未給則不套用地形(陰影亦不套用)
 * @vue-prop {String} [opt.panelBaseMaps.terrainMap.terrainSource.encoding='terrarium'] 輸入地形DEM編碼字串，可選'terrarium'、'mapbox'，其餘值視為未給，預設'terrarium'
 * @vue-prop {Number} [opt.panelBaseMaps.terrainMap.terrainSource.tileSize=256] 輸入地形DEM圖磚尺寸數字，單位px，須為大於等於16之有效數字(數字或數字字串)，16為MapLibre之下限，無效視為未給，預設256
 * @vue-prop {Number} [opt.panelBaseMaps.terrainMap.terrainSource.maxzoom=null] 輸入地形DEM圖磚來源最大層級整數，給法同baseMaps[i].maxzoom，預設null(defTerrainMap給13)
 * @vue-prop {String} [opt.panelBaseMaps.terrainMap.terrainSource.attribution=null] 輸入地形DEM的來源標示字串，給法同baseMaps[i].attribution，地形啟用時列於地圖右下角，預設null(defTerrainMap給其來源連結)
 * @vue-prop {Number} [opt.panelBaseMaps.terrainMap.exaggeration=1.5] 輸入地形高度誇張倍率數字，預設1.5，須大於等於0之有效數字(數字或數字字串)，無效視為未給
 * @vue-prop {Object} [opt.panelBaseMaps.terrainMap.hillshadeSource=null] 輸入陰影DEM來源設定物件，欄位同terrainSource(url、encoding、tileSize、maxzoom、attribution)，須同時給有效之terrainSource才生效，url與terrainSource.url相同時共用地形來源(encoding、tileSize、maxzoom、attribution以terrainSource為準)，不給則不顯示陰影，預設null
 * @vue-prop {Number} [opt.panelBaseMaps.terrainMap.hillshadeExaggeration=0.5] 輸入陰影強度數字，預設0.5，須為0~1之有效數字(數字或數字字串)，超出範圍與無效視為未給
 * @vue-prop {Boolean} [opt.panelLabels.show=true] 輸入是否顯示地圖資訊區布林值，非布林視為未給，預設true
 * @vue-prop {String} [opt.panelLabels.position='topright'] 輸入地圖資訊區位置字串，可選'topleft'、'topright'、'bottomleft'、'bottomright'，其餘值視為未給，預設'topright'
 * @vue-prop {String} [opt.panelLabels.type='table'] 輸入地圖資訊區呈現方式字串，可選'table'(直排，各項目一列)、'bar'(橫排於一列，各項目以直線分隔，列內放不下時折行)，其餘值視為未給，預設'table'
 * @vue-prop {String} [opt.panelLabels.backgroundColor='rgba(17,22,30,0.82)'] 輸入type為'bar'時之背景顏色字串，預設'rgba(17,22,30,0.82)'，本區各顏色非字串或為空白字串者用預設；type為'table'時背景由opt.panelBackgroundColor設定
 * @vue-prop {String} [opt.panelLabels.lineColor='rgba(255,255,255,0.12)'] 輸入type為'bar'時之外框與分隔線顏色字串，預設'rgba(255,255,255,0.12)'
 * @vue-prop {String} [opt.panelLabels.textColor='rgba(255,255,255,0.88)'] 輸入type為'bar'時之標題與數值顏色字串，預設'rgba(255,255,255,0.88)'
 * @vue-prop {String} [opt.panelLabels.textColorSecondary='rgba(255,255,255,0.55)'] 輸入type為'bar'時之項目標注顏色字串，預設'rgba(255,255,255,0.55)'
 * @vue-prop {String} [opt.panelLabels.title=''] 輸入地圖資訊區內標題字串，非字串視為未給，預設''
 * @vue-prop {String} [opt.panelLabels.lng='Longitude'] 輸入地圖資訊區內標注經度字串，非字串視為未給，預設'Longitude'
 * @vue-prop {String} [opt.panelLabels.lat='Latitude'] 輸入地圖資訊區內標注緯度字串，非字串視為未給，預設'Latitude'
 * @vue-prop {String} [opt.panelLabels.zoom='Zoom'] 輸入地圖資訊區內標注顯示層級字串，非字串視為未給，預設'Zoom'
 * @vue-prop {Number} [opt.panelLabels.zoomDigits=null] 輸入地圖資訊區內顯示層級之小數位數整數，可為0至5(數字或數字字串)，給予時固定顯示該位數(四捨五入，不略去尾端之0)，type為'bar'時該值之保留寬亦隨之縮小，使右側留白接近左側；未給或無效時至多5位並略去尾端之0，預設null
 * @vue-prop {Array} [opt.panelLabels.useItems=['lng','lat','zoom']] 輸入地圖資訊區內呈現項目陣列，各元素給字串，'lng'代表經度，'lat'代表緯度，'zoom'代表顯示層級，其他值略過(opt.debug為true時提示)，非陣列視為未給，預設['lng','lat','zoom']
 * @vue-prop {Number} [opt.panelLabels.width=null] 輸入地圖資訊區寬度數字，單位px，預設null，須大於等於0之有效數字(數字或數字字串)，無效視為未給
 * @vue-prop {Number} [opt.panelLabels.maxWidth=null] 輸入地圖資訊區最大寬度數字，單位px，預設null，須大於等於0之有效數字(數字或數字字串)，無效視為未給
 * @vue-prop {Number} [opt.panelLabels.height=null] 輸入地圖資訊區高度數字，單位px，預設null，須大於等於0之有效數字(數字或數字字串)，無效視為未給
 * @vue-prop {Number} [opt.panelLabels.maxHeight=null] 輸入地圖資訊區最大高度數字，單位px，預設null，須大於等於0之有效數字(數字或數字字串)，無效視為未給
 * @vue-prop {Boolean} [opt.panelCompassRose.show=false] 輸入是否顯示玫瑰羅盤區布林值，非布林視為未給，預設false
 * @vue-prop {String} [opt.panelCompassRose.position='topright'] 輸入玫瑰羅盤區位置字串，可選'topleft'、'topright'、'bottomleft'、'bottomright'，其餘值視為未給，預設'topright'
 * @vue-prop {Number} [opt.panelCompassRose.size=120] 輸入玫瑰羅盤區尺寸(長寬)數字，單位px，預設120，須大於等於0之有效數字(數字或數字字串)，無效視為未給
 * @vue-prop {Boolean} [opt.panelCompassRose.withPanel=false] 輸入是否顯示玫瑰羅盤區底部面板布林值，非布林視為未給，預設false
 * @vue-prop {String} [opt.panelCompassRose.iconSrcLight=詳見程式碼] 輸入淺色系玫瑰羅盤圖標來源字串，可使用base64格式或網址，非字串視為未給，預設值詳見程式碼
 * @vue-prop {String} [opt.panelCompassRose.iconSrcDark=詳見程式碼] 輸入深色系玫瑰羅盤圖標來源字串，可使用base64格式或網址，非字串視為未給，預設值詳見程式碼
 * @vue-prop {String} [opt.panelCompassRose.iconSrc=null] 輸入玫瑰羅盤圖標來源字串，若有則直接使用；若為null則withPanel為true時用iconSrcDark，否則自動依顯示中之底圖colorShade決定(空或'light'用iconSrcDark，'dark'用iconSrcLight；同時顯示數張底圖者依清單中最後一張，即疊於最上者)，非字串視為未給，預設null
 * @vue-prop {Boolean} [opt.panelCompass3d.show=true] 輸入是否顯示3D指北針區布林值(可點擊重設正北/俯仰)，非布林視為未給，預設true
 * @vue-prop {String} [opt.panelCompass3d.position='topright'] 輸入3D指北針區位置字串，可選'topleft'、'topright'、'bottomleft'、'bottomright'，其餘值視為未給，預設'topright'
 * @vue-prop {Number} [opt.panelCompass3d.size=44] 輸入3D指北針尺寸數字，單位px，預設44，須大於等於0之有效數字(數字或數字字串)，無效視為未給
 * @vue-prop {String} [opt.panelCompass3d.text.faceNorth='Click to face north'] 輸入滑鼠停留於3D指北針且視角未傾斜時之提示文字字串，非字串或為空白字串者用預設，預設'Click to face north'
 * @vue-prop {String} [opt.panelCompass3d.text.reset2d='Click to reset 2D north-up view'] 輸入滑鼠停留於3D指北針且視角有傾斜時之提示文字字串，非字串或為空白字串者用預設，預設'Click to reset 2D north-up view'
 * @vue-prop {Boolean} [opt.panelZoom.show=true] 輸入是否顯示縮放按鈕區布林值，非布林視為未給，預設true
 * @vue-prop {String} [opt.panelZoom.position='bottomleft'] 輸入縮放按鈕區位置字串，可選'topleft'、'topright'、'bottomleft'、'bottomright'，其餘值視為未給，預設'bottomleft'
 * @vue-prop {String} [opt.panelZoom.backgroundColor='rgba(255,255,255,0.95)'] 輸入縮放按鈕背景顏色字串，預設'rgba(255,255,255,0.95)'，本區各顏色非字串或為空白字串者用預設
 * @vue-prop {String} [opt.panelZoom.backgroundColorHover='rgba(230,230,230,1)'] 輸入滑鼠移入時縮放按鈕背景顏色字串，預設'rgba(230,230,230,1)'
 * @vue-prop {String} [opt.panelZoom.iconColor='#000'] 輸入縮放按鈕符號顏色字串，預設'#000'
 * @vue-prop {String} [opt.panelZoom.iconColorHover='#000'] 輸入滑鼠移入時縮放按鈕符號顏色字串，預設'#000'
 * @vue-prop {String} [opt.panelZoom.lineColor='#ccc'] 輸入兩縮放按鈕間之分隔線顏色字串，預設'#ccc'
 * @vue-prop {String} [opt.panelZoom.text.zoomIn='放大'] 輸入滑鼠停留於放大按鈕時之提示文字字串，非字串或為空白字串者用預設，預設'放大'
 * @vue-prop {String} [opt.panelZoom.text.zoomOut='縮小'] 輸入滑鼠停留於縮小按鈕時之提示文字字串，非字串或為空白字串者用預設，預設'縮小'
 * @vue-prop {Boolean} [opt.panelScale.show=true] 輸入是否顯示比例尺區布林值，非布林視為未給，預設true
 * @vue-prop {String} [opt.panelScale.position='bottomright'] 輸入比例尺區位置字串，可選'topleft'、'topright'、'bottomleft'、'bottomright'，其餘值視為未給，opt.panelAttribution.type為'bar'時比例尺固定於底部資訊列之左側，本欄位無作用，預設'bottomright'
 * @vue-prop {String} [opt.panelAttribution.type='strip'] 輸入來源標示的顯示方式字串，可選'strip'(右下角之來源標示行，全部常駐，比例尺為獨立面板)、'bar'(圖台底部之資訊列，由左而右為比例尺、底圖服務之標誌、來源文字與圖資來源鈕，點該鈕開啟逐層列出來源之面板)，圖層未隱藏者即列出(含目前縮放層級下不繪製者，與底圖面板之勾選一致)，沒有任何來源標示時不出現圖資來源鈕，預設'strip'
 * @vue-prop {Array} [opt.panelAttribution.inlineKinds=['baseMap','overlay','terrain','other']] 輸入來源文字直接列於資訊列的種類陣列，可選'baseMap'(底圖)、'overlay'(疊加層)、'terrain'(地形)、'other'(使用端自行加入之來源)，未列入者只列於圖資來源面板，給空陣列則皆只列於面板，無任何有效種類者用預設；放得下即列於列內，放不下時浮於列上，經showMs或使用者操作地圖後收起，以下panelAttribution各鍵皆只於type為'bar'時有作用
 * @vue-prop {Number} [opt.panelAttribution.showMs=5000] 輸入來源文字放不下時浮於資訊列上的時間數字，單位ms，自文字真正顯示於畫面起算(圖台隱藏或捲出畫面者不計)，須為大於0且不大於2147483647之有效數字(數字或數字字串)，無效視為未給，低於5000者可能不符OpenStreetMap基金會之來源標示指引，預設5000
 * @vue-prop {Number} [opt.panelAttribution.height=28] 輸入資訊列高度數字，單位px，須為大於等於16之有效數字(數字或數字字串)，無效視為未給，預設28
 * @vue-prop {Number} [opt.panelAttribution.maxWidth=300] 輸入圖資來源面板最大寬度數字，單位px，圖台較窄時隨之縮小，須為大於0之有效數字(數字或數字字串)，無效視為未給，預設300
 * @vue-prop {Number} [opt.panelAttribution.maxHeight=240] 輸入圖資來源面板最大高度數字，單位px，超出者於面板內捲動，圖台較矮時隨之縮小，須為大於0之有效數字(數字或數字字串)，無效視為未給，預設240
 * @vue-prop {String} [opt.panelAttribution.backgroundColor='rgba(17,22,30,0.82)'] 輸入資訊列、浮動文字與圖資來源面板的背景顏色字串，預設'rgba(17,22,30,0.82)'，本區各顏色與文字非字串或為空白字串者用預設
 * @vue-prop {String} [opt.panelAttribution.lineColor='rgba(255,255,255,0.12)'] 輸入邊線、分隔線與滑鼠移入按鈕時的底色字串，預設'rgba(255,255,255,0.12)'
 * @vue-prop {String} [opt.panelAttribution.textColor='rgba(255,255,255,0.88)'] 輸入文字、比例尺與圖示顏色字串，預設'rgba(255,255,255,0.88)'
 * @vue-prop {String} [opt.panelAttribution.textColorSecondary='rgba(255,255,255,0.55)'] 輸入圖資來源面板內圖層名稱與捲軸顏色字串，預設'rgba(255,255,255,0.55)'
 * @vue-prop {String} [opt.panelAttribution.iconColorActive='#ff5c93'] 輸入圖資來源面板開啟時該鈕顏色字串，預設'#ff5c93'
 * @vue-prop {Object} [opt.panelAttribution.text={title:'圖資來源',close:'關閉',baseMap:'底圖',overlay:'套圖',terrain:'地形',other:'其他'}] 輸入圖資來源面板的文字物件，只給部分鍵者其餘用預設
 * @vue-prop {Boolean} [opt.panelItems.show=true] 輸入圖層顯隱切換區是否顯示布林值，非布林視為未給，預設true
 * @vue-prop {String} [opt.panelItems.position='topleft'] 輸入圖層顯隱切換區位置字串，可選'topleft'、'topright'、'bottomleft'、'bottomright'，其餘值視為未給，預設'topleft'
 * @vue-prop {Number} [opt.panelItems.width=null] 輸入圖層顯隱切換區寬度數字，單位px，預設null，須大於等於0之有效數字(數字或數字字串)，無效視為未給
 * @vue-prop {Number} [opt.panelItems.maxWidth=null] 輸入圖層顯隱切換區最大寬度數字，單位px，預設null，須大於等於0之有效數字(數字或數字字串)，無效視為未給
 * @vue-prop {Number} [opt.panelItems.height=null] 輸入圖層顯隱切換區高度數字，單位px，預設null，須大於等於0之有效數字(數字或數字字串)，無效視為未給
 * @vue-prop {Number} [opt.panelItems.maxHeight=null] 輸入圖層顯隱切換區最大高度數字，單位px，預設null，須大於等於0之有效數字(數字或數字字串)，無效視為未給
 * @vue-prop {Boolean} [opt.panelItems.stopWheel=false] 輸入圖層顯隱切換區當過高出現垂直捲軸時，是否可接收捲軸布林值，非布林視為未給，預設false
 * @vue-prop {Boolean} [opt.panelLegends.show=true] 輸入是否顯示圖例區布林值(僅有可見等值線時呈現)，非布林視為未給，預設true
 * @vue-prop {String} [opt.panelLegends.position='bottomright'] 輸入圖例區位置字串，可選'topleft'、'topright'、'bottomleft'、'bottomright'，其餘值視為未給，預設'bottomright'
 * @vue-prop {Number} [opt.panelLegends.width=null] 輸入圖例區寬度數字，單位px，預設null，須大於等於0之有效數字(數字或數字字串)，無效視為未給
 * @vue-prop {Number} [opt.panelLegends.maxWidth=300] 輸入圖例區最大寬度數字，單位px，預設300，須大於等於0之有效數字(數字或數字字串)，無效視為未給
 * @vue-prop {Number} [opt.panelLegends.height=null] 輸入圖例區高度數字，單位px，預設null，須大於等於0之有效數字(數字或數字字串)，無效視為未給
 * @vue-prop {Number} [opt.panelLegends.maxHeight=null] 輸入圖例區最大高度數字，單位px，預設null，須大於等於0之有效數字(數字或數字字串)，無效視為未給
 * @vue-prop {Array} [opt.pointSets=[]] 輸入點集合陣列，各元素為物件，預設[]
 * @vue-prop {String} [opt.pointSets[i].title=''] 輸入第i個點集合的標題字串，預設''
 * @vue-prop {String} [opt.pointSets[i].msg=''] 輸入第i個點集合的說明字串，預設''
 * @vue-prop {String} [opt.pointSets[i].key=null] 輸入第i個點集合的穩定識別鍵字串，需於陣列內唯一；提供後陣列插入或重排時該組身分不變(未變更組可增量跳過不重建)，未給則以陣列索引識別，預設null
 * @vue-prop {Number} [opt.pointSets[i].order=null] 輸入第i個點集合的排序用數字，預設null，有效數字(數字或數字字串，可為負值與小數)，無效視為未給
 * @vue-prop {Boolean} [opt.pointSets[i].visible=true] 輸入是否顯示第i個點集合布林值，預設true
 * @vue-prop {String} [opt.pointSets[i].type='circle'] 輸入第i個點集合的預設呈現類型字串，可選'circle'(圓)、'icon'(圖標)，其餘值視為未給，預設'circle'
 * @vue-prop {String} [opt.pointSets[i].lineColor='rgba(255,255,255,1)'] 輸入第i個點集合(circle)的框線顏色字串，非字串與空白字串視為未給；不檢測顏色是否可解析，無法解析者MapLibre以黑色繪製，預設'rgba(255,255,255,1)'
 * @vue-prop {Number} [opt.pointSets[i].lineWidth=1] 輸入第i個點集合(circle)的框線寬度數字，預設1，須大於等於0之有效數字(數字或數字字串)，無效視為未給
 * @vue-prop {String} [opt.pointSets[i].fillColor='rgba(0,150,255,0.65)'] 輸入第i個點集合(circle)的填充顏色字串，非字串與空白字串視為未給；不檢測顏色是否可解析，無法解析者MapLibre以黑色繪製，預設'rgba(0,150,255,0.65)'
 * @vue-prop {Number} [opt.pointSets[i].size=10] 輸入第i個點集合(circle)的圓半徑數字，預設10，須大於等於0之有效數字(數字或數字字串)，無效視為未給
 * @vue-prop {String} [opt.pointSets[i].iconSrc=詳見程式碼] 輸入第i個點集合(icon)的圖標來源字串，可使用base64格式或網址，須與iconAnchor一併給予才生效，非字串與空白字串視為未給，未給時顯示內建點圖標，詳見程式碼
 * @vue-prop {Array} [opt.pointSets[i].iconSize=[25,41]] 輸入第i個點集合(icon)的圖標尺寸陣列[寬,高]，單位px，須恰為2個大於0之有效數字(數字或數字字串)，以四捨五入後之整數(至少1)登錄圖片，任一元素無效時整個陣列視為未給，預設[25,41]；顯示內建點圖標時不使用，其尺寸固定為[24,40]
 * @vue-prop {Array} [opt.pointSets[i].iconAnchor=null] 輸入第i個點集合(icon)的圖標定位位置陣列[x,y]，為圖標上對齊座標點之位置，由圖標左上角起算，往右為+x、往下為+y，單位px，須恰為2個有效數字(數字或數字字串)，可為負值與0，任一元素無效時整個陣列視為未給；未給時顯示內建點圖標(尖端對齊座標點)而不使用iconSrc，要使用iconSrc須一併給予，如底部中央為[iconSize[0]/2,iconSize[1]]，預設null
 * @vue-prop {Array} [opt.pointSets[i].popupAnchor=[0,-iconSize[1]/1.0]] 輸入第i個點集合顯示popup時的指向偏移陣列[x,y]，由實際定位點起算，往右為+x、往下為+y，單位px，取前2個元素，須皆為有效數字(數字或數字字串)，可為負值與0，任一無效時整個陣列視為未給，未給時自動依半徑或iconSize計算
 * @vue-prop {Array} [opt.pointSets[i].tooltipAnchor=[0,-iconSize[1]/1.0]] 輸入第i個點集合顯示tooltip時的指向偏移陣列[x,y]，給法同popupAnchor，未給時圓點為[0,0]、圖標依iconSize計算
 * @vue-prop {Array} [opt.pointSets[i].points=[]] 輸入第i個點集合的各點數據陣列，各元素為物件或緯經度陣列(即[{p1},...]或[[lat,lng],...])，預設[]。點可帶自訂欄位(含巢狀物件)，由插槽point-popup、point-tooltip與opt.pointSetsClick以point取得；point為元件內部之副本且整體唯讀(含巢狀欄位)，於嚴格模式(如ES模組)改寫即拋TypeError，要改請改opt內之原資料，下次點擊或移入即得新值
 * @vue-prop {Array} [opt.pointSets[i].points[j].latLng=[]] 輸入第i個點集合第j個點的緯經度座標陣列[lat,lng]，須皆為有效數字(數字或數字字串)且緯度在±90內，經度不限範圍，第3個起之元素忽略；有給而無效者不繪製該點，每組合計console.warn一次，未給者不繪製亦不警告，預設[]
 * @vue-prop {String} [opt.pointSets[i].points[j].title=''] 輸入第i個點集合第j個點的標題字串，預設''
 * @vue-prop {String} [opt.pointSets[i].points[j].msg=''] 輸入第i個點集合第j個點的說明字串，預設''
 * @vue-prop {String} [opt.pointSets[i].points[j].type=繼承pointSet] 輸入第i個點集合第j個點的呈現類型字串，可選'circle'、'icon'，未給與其餘值則繼承所屬點集合
 * @vue-prop {String} [opt.pointSets[i].points[j].lineColor=繼承pointSet] 輸入第i個點集合第j個點的框線顏色字串，未給、非字串與空白字串則繼承所屬點集合
 * @vue-prop {Number} [opt.pointSets[i].points[j].lineWidth=繼承pointSet] 輸入第i個點集合第j個點的框線寬度數字，未給則繼承所屬點集合，須大於0之有效數字(數字或數字字串)才覆蓋，0與無效值皆繼承
 * @vue-prop {String} [opt.pointSets[i].points[j].fillColor=繼承pointSet] 輸入第i個點集合第j個點的填充顏色字串，未給、非字串與空白字串則繼承所屬點集合
 * @vue-prop {Number} [opt.pointSets[i].points[j].size=繼承pointSet] 輸入第i個點集合第j個點的圓半徑數字，未給則繼承所屬點集合，須大於0之有效數字(數字或數字字串)才覆蓋，0與無效值皆繼承
 * @vue-prop {String} [opt.pointSets[i].points[j].iconSrc=繼承pointSet] 輸入第i個點集合第j個點的圖標來源字串，未給、非字串與空白字串則繼承所屬點集合
 * @vue-prop {Array} [opt.pointSets[i].points[j].iconSize=繼承pointSet] 輸入第i個點集合第j個點的圖標尺寸陣列[寬,高]，給法同點集合之iconSize，未給或無效則整個陣列繼承所屬點集合
 * @vue-prop {Array} [opt.pointSets[i].points[j].iconAnchor=繼承pointSet] 輸入第i個點集合第j個點的圖標定位位置陣列，給法同點集合之iconAnchor，未給或無效則整個陣列繼承所屬點集合
 * @vue-prop {Array} [opt.pointSets[i].points[j].popupAnchor=null] 輸入第i個點集合第j個點顯示popup時的指向偏移陣列[x,y]，給法同點集合之popupAnchor，未給或無效則繼承所屬點集合，預設null
 * @vue-prop {Array} [opt.pointSets[i].points[j].tooltipAnchor=null] 輸入第i個點集合第j個點顯示tooltip時的指向偏移陣列[x,y]，給法同點集合之popupAnchor，未給或無效則繼承所屬點集合，預設null
 * @vue-prop {Function} [opt.pointSetsClick=function(){}] 輸入全域點集合的click呼叫函數，引數為{ point, pointSet, pointSets }，預設function(){}。point整體唯讀(含巢狀自訂欄位)，於嚴格模式(如ES模組)改寫即拋TypeError，要改請改opt內之原資料
 * @vue-prop {Array} [opt.polylineSets=[]] 輸入折線集合陣列，各元素為物件，預設[]
 * @vue-prop {String} [opt.polylineSets[i].title=''] 輸入第i個折線集合的標題字串，預設''
 * @vue-prop {String} [opt.polylineSets[i].msg=''] 輸入第i個折線集合的說明字串，預設''
 * @vue-prop {Number} [opt.polylineSets[i].order=null] 輸入第i個折線集合的排序用數字，預設null，有效數字(數字或數字字串，可為負值與小數)，無效視為未給
 * @vue-prop {Boolean} [opt.polylineSets[i].visible=true] 輸入是否顯示第i個折線集合布林值，預設true
 * @vue-prop {String} [opt.polylineSets[i].lineColor='rgba(0,150,255,1)'] 輸入第i個折線集合的框線顏色字串，預設'rgba(0,150,255,1)'
 * @vue-prop {Number} [opt.polylineSets[i].lineWidth=3] 輸入第i個折線集合的框線寬度數字，預設3，須大於等於0之有效數字(數字或數字字串)，無效視為未給
 * @vue-prop {Array} [opt.polylineSets[i].latLngs=[]] 輸入第i個折線集合的數據陣列，可為polyline([[lat,lng],...])或multiPolyline([[[lat,lng],...],...])，各點座標為緯經度，給法同pointSets[i].points[j].latLng；任一頂點無效即略過該組並console.warn，不影響其他組；其中之空陣列略去，沒有任何座標者不繪製亦不警告，預設[]
 * @vue-prop {Function} [opt.polylineSetsClick=function(){}] 輸入全域折線集合的click呼叫函數，引數為{ ev, polylineSet, kpolylineSet, polylineSets }，預設function(){}
 * @vue-prop {Array} [opt.polygonSets=[]] 輸入多邊形集合陣列，各元素為物件，預設[]
 * @vue-prop {String} [opt.polygonSets[i].title=''] 輸入第i個多邊形集合的標題字串，預設''
 * @vue-prop {String} [opt.polygonSets[i].msg=''] 輸入第i個多邊形集合的說明字串，預設''
 * @vue-prop {Number} [opt.polygonSets[i].order=null] 輸入第i個多邊形集合的排序用數字，預設null，有效數字(數字或數字字串，可為負值與小數)，無效視為未給
 * @vue-prop {Boolean} [opt.polygonSets[i].visible=true] 輸入是否顯示第i個多邊形集合布林值，預設true
 * @vue-prop {String} [opt.polygonSets[i].lineColor='rgba(0,150,255,1)'] 輸入第i個多邊形集合的框線顏色字串，預設'rgba(0,150,255,1)'
 * @vue-prop {Number} [opt.polygonSets[i].lineWidth=3] 輸入第i個多邊形集合的框線寬度數字，預設3，須大於等於0之有效數字(數字或數字字串)，無效視為未給
 * @vue-prop {String} [opt.polygonSets[i].fillColor='rgba(0,150,255,0.25)'] 輸入第i個多邊形集合的填充顏色字串，預設'rgba(0,150,255,0.25)'
 * @vue-prop {Array} [opt.polygonSets[i].latLngs=[]] 輸入第i個多邊形集合的數據陣列，各點座標為緯經度，給法同pointSets[i].points[j].latLng，各環須至少3點(首尾同點者尾點不計)；任一頂點或環無效，或各環構不成面(如頂點重複、折返)者，略過該組並console.warn，不影響其他組；其中之空陣列略去，沒有任何座標者不繪製亦不警告，預設[]。可為單一環([[lat,lng],...])、環陣列([[[lat,lng],...],...]，代表1個polygon，環間為XOR套疊可表示挖洞)、或polygon陣列([[[[lat,lng],...],...],...]，代表1個multiPolygon，各polygon之環各自XOR後合併)
 * @vue-prop {Function} [opt.polygonSetsClick=function(){}] 輸入全域多邊形集合的click呼叫函數，引數為{ ev, polygonSet, kpolygonSet, polygonSets }，預設function(){}
 * @vue-prop {Array} [opt.geojsonSets=[]] 輸入geojson集合陣列，各元素為物件，預設[]
 * @vue-prop {String} [opt.geojsonSets[i].title=''] 輸入第i個geojson集合的標題字串，預設''
 * @vue-prop {String} [opt.geojsonSets[i].msg=''] 輸入第i個geojson集合的說明字串，預設''
 * @vue-prop {Number} [opt.geojsonSets[i].order=null] 輸入第i個geojson集合的排序用數字，預設null，有效數字(數字或數字字串，可為負值與小數)，無效視為未給
 * @vue-prop {Boolean} [opt.geojsonSets[i].visible=true] 輸入是否顯示第i個geojson集合布林值，預設true
 * @vue-prop {String} [opt.geojsonSets[i].lineColor='rgba(0,150,255,1)'] 輸入第i個geojson集合的框線顏色字串，預設'rgba(0,150,255,1)'
 * @vue-prop {Number} [opt.geojsonSets[i].lineWidth=3] 輸入第i個geojson集合的框線寬度數字，預設3，須大於等於0之有效數字(數字或數字字串)，無效視為未給
 * @vue-prop {String} [opt.geojsonSets[i].fillColor='rgba(0,150,255,0.25)'] 輸入第i個geojson集合的填充顏色字串，預設'rgba(0,150,255,0.25)'
 * @vue-prop {Object} [opt.geojsonSets[i].geojson={}] 輸入第i個geojson集合的GeoJSON物件(自動拆成點/線/面子圖層)，各點座標為緯經度，預設{}
 * @vue-prop {Function} [opt.geojsonSetsClick=function(){}] 輸入全域geojson集合的click呼叫函數，引數為{ ev, lat, lng, geojsonSet, kgeojsonSet, geojsonSets }，預設function(){}
 * @vue-prop {Array} [opt.contourSets=[]] 輸入等值線集合陣列，各元素為物件，預設[]
 * @vue-prop {String} [opt.contourSets[i].title=''] 輸入第i個等值線集合的標題字串(圖例與圖層清單顯示用)，照原文顯示，預設''
 * @vue-prop {String} [opt.contourSets[i].msg=''] 輸入第i個等值線集合的說明字串，預設''
 * @vue-prop {String} [opt.contourSets[i].legendMsg=''] 輸入第i個等值線集合的圖例副標題字串，以HTML顯示，外來文字須先跳脫，預設''
 * @vue-prop {Number} [opt.contourSets[i].order=null] 輸入第i個等值線集合的排序用數字，預設null，有效數字(數字或數字字串，可為負值與小數)，無效視為未給
 * @vue-prop {Boolean} [opt.contourSets[i].visible=false] 輸入是否顯示第i個等值線集合布林值，預設false
 * @vue-prop {Array} [opt.contourSets[i].points=[]] 輸入第i個等值線集合的數據陣列，各點座標為緯經度，自動以三角網格技術計算等值線，預設[]
 * @vue-prop {Array} [opt.contourSets[i].thresholds=[]] 輸入第i個等值線集合的門檻值陣列，給予非有效陣列則自動計算各線門檻值，預設[]
 * @vue-prop {Object} [opt.contourSets[i].gradient=詳見程式碼] 輸入第i個等值線集合的色階(color map)設定物件，鍵須為0至1之數字字串(如'0.5')、值為對應顏色，各鍵之間採內插取色，各色須可解析且須涵蓋0與1兩端，任一項不符則整組改用預設色階並於console警告，預設值詳見程式碼
 * @vue-prop {Function} [opt.contourSets[i].getColor=null] 輸入第i個等值線集合的顏色函數，引數為{ defaultColor, k, n, polygonSet }，回傳顏色字串，不是字串、只含空白或函數拋錯者該色帶用defaultColor，拋錯者並console.warn，預設null
 * @vue-prop {String} [opt.contourSets[i].lineColor=''] 輸入第i個等值線集合的框線顏色字串，''則用填充顏色，預設''
 * @vue-prop {Number} [opt.contourSets[i].lineWidth=1] 輸入第i個等值線集合的框線寬度數字，預設1，須大於等於0之有效數字(數字或數字字串)，無效視為未給
 * @vue-prop {Number} [opt.contourSets[i].fillOpacity=0.2] 輸入第i個等值線集合的填充透明度數字，預設0.2，須為0~1之有效數字(數字或數字字串)，超出範圍與無效視為未給
 * @vue-prop {String} [opt.contourSets[i].lineColorHover=同lineColor] 輸入滑鼠移入時第i個等值線集合的框線顏色字串，預設同lineColor
 * @vue-prop {Number} [opt.contourSets[i].lineWidthHover=3] 輸入滑鼠移入時第i個等值線集合的框線寬度數字，預設3，須大於等於0之有效數字(數字或數字字串)，無效視為未給
 * @vue-prop {Number} [opt.contourSets[i].fillOpacityHover=0.5] 輸入滑鼠移入時第i個等值線集合的填充透明度數字，預設0.5，須為0~1之有效數字(數字或數字字串)，超出範圍與無效視為未給
 * @vue-prop {Boolean} [opt.contourSets[i].changeStyleWhenHover=true] 輸入第i個等值線集合是否啟用滑鼠移入切換style效果布林值，預設true
 * @vue-prop {Number} [opt.contourSets[i].legendNumDig=null] 輸入第i個等值線集合對圖例內數字取的小數位數，null代表不取，預設null，須為0~100之整數(數字或數字字串)，其餘(含小數)視為未給
 * @vue-prop {Function} [opt.contourSets[i].legendTextFormater=null] 輸入第i個等值線集合對圖例各色階產生顯示文字的函數，引數為{ low, up, legends, index }，回傳{ low, up, delimiter }，三者各須為字串或有限數，缺漏或其他值者各自用原文字(delimiter為'-')，函數拋錯者三者皆用原文字並console.warn，以HTML顯示，外來文字須先跳脫，預設null
 * @vue-prop {Function} [opt.contourSets[i].legendTextExtra=null] 輸入第i個等值線集合對圖例各色階附加額外文字的函數，引數為{ k, n, polygonSet }，回傳字串或有限數，其他值或函數拋錯者為空字串，拋錯者並console.warn，回傳之文字以HTML顯示，外來文字須先跳脫，預設null
 * @vue-prop {Array} [opt.contourSets[i].polygonClipOuter=null] 輸入第i個等值線集合剔除以外之多邊形(polygon)陣列，座標給法同polygonSets[i].latLngs，惟環陣列([[[lat,lng],...],...])於此為多個各自獨立之polygon；無效者略過該組等值線並console.warn，不影響其他組，沒有任何座標者視為未給，預設null
 * @vue-prop {Array} [opt.contourSets[i].polygonsClipInner=null] 輸入第i個等值線集合剔除以內之複數多邊形(multiPolygon)陣列，給法與無效之處置同polygonClipOuter，預設null
 * @vue-prop {Array} [opt.contourSets[i].polygonsContainInner=null] 輸入第i個等值線集合保留以內之複數多邊形(multiPolygon)陣列，給法與無效之處置同polygonClipOuter，預設null
 * @vue-prop {Function} [opt.contourSetsClick=function(){}] 輸入全域等值線集合的click呼叫函數，引數為{ ev, lat, lng, latLngs, polygonSet, kpolygonSet, contourSet, kcontourSet, contourSets }，預設function(){}
 * @vue-prop {Array} [opt.imageSets=[]] 輸入影像集合陣列，各元素為物件，預設[]
 * @vue-prop {String} [opt.imageSets[i].title=''] 輸入第i個影像集合的標題字串，預設''
 * @vue-prop {String} [opt.imageSets[i].msg=''] 輸入第i個影像集合的說明字串，預設''
 * @vue-prop {String} [opt.imageSets[i].key=null] 輸入第i個影像集合的穩定識別鍵字串，需於陣列內唯一；提供後陣列插入或重排時該組身分不變(未變更組不重載影像)，未給則以陣列索引識別，預設null
 * @vue-prop {Number} [opt.imageSets[i].order=null] 輸入第i個影像集合的排序用數字，預設null，有效數字(數字或數字字串，可為負值與小數)，無效視為未給
 * @vue-prop {Boolean} [opt.imageSets[i].visible=false] 輸入是否顯示第i個影像集合布林值，預設false
 * @vue-prop {Object} [opt.imageSets[i].image={}] 輸入第i個影像集合的影像來源物件，含url(影像連結字串)與lngMin/lngMax/latMin/latMax(四至經緯度，有效數字或數字字串，皆為必要值：任一缺漏或無效即略過該影像並console.warn，不影響其他影像)，預設{}。四至以實際數值判定東西南北(較大緯度即為北邊)，不依欄位命名方向，故latMin填北緯之像素列慣例亦可正確貼合不致上下顛倒
 * @vue-prop {Number} [opt.imageSets[i].opacity=1] 輸入第i個影像集合的透明度數字，範圍0~1，超出範圍將夾限，非有效數字(含NaN、±Infinity)視為未給，預設1
 * @vue-prop {Function} [opt.modelEngine=null] 輸入三維模型之繪製引擎函數，為獨立檔案w-maplibregl-vue-model.umd.js之匯出(瀏覽器為window['w-maplibregl-vue-model'])，給modelSets時須一併給入，未給者模型不顯示並console.warn，預設null，引擎於首次有模型時建立，其後更換不生效
 * @vue-prop {Array} [opt.modelSets=[]] 輸入三維模型集合陣列，各元素為物件，用法、座標與限制詳見README，預設[]
 * @vue-prop {String} [opt.modelSets[i].key=''] 輸入第i個三維模型集合的穩定識別鍵字串，需於陣列內唯一，提供後陣列插入或重排時不重新載入，未給則以陣列索引識別，預設''
 * @vue-prop {String} [opt.modelSets[i].title=''] 輸入第i個三維模型集合的標題字串，為圖層面板該列之文字，預設''
 * @vue-prop {String} [opt.modelSets[i].msg=''] 輸入第i個三維模型集合的說明字串，顯示於圖層面板該列標題之下，預設''
 * @vue-prop {Number} [opt.modelSets[i].order=null] 輸入第i個三維模型集合於圖層面板之排序用數字，不影響模型彼此之遮蔽，預設null，有效數字(數字或數字字串，可為負值與小數)，無效視為未給，未給者列於各圖徵之後
 * @vue-prop {Boolean} [opt.modelSets[i].visible=true] 輸入是否顯示第i個三維模型集合布林值，圖層面板之勾選與modifyItemsVisible會改寫此值，切換時不重新載入模型，預設true
 * @vue-prop {Array} opt.modelSets[i].origin 輸入第i個三維模型集合之模型座標(0,0)所在之點陣列，陣列為WGS84[緯度,經度]，為必要值，無效即略過該集合並console.warn
 * @vue-prop {Function} opt.modelSets[i].getModel 輸入第i個三維模型集合取得模型資料之函數，無引數，回傳{ parts, meshs }或Promise，為必要值，無效即略過該集合並console.warn。首次要顯示時才呼叫，其後換成另一個函數才重新載入，故須給固定之函數。parts各元素為{ key, color }，由上而下排列；meshs與parts等長，各元素為{ position, normal, index }，為數字之型別陣列或陣列：position為各頂點之x(東)、y(北)、z(海拔高)，單位公尺，x與y自origin起算；normal為各頂點之法向；index為各三角形之頂點編號，自外側看為逆時針。資料有誤者整個模型不顯示並console.warn說明是第幾個部位之第幾個元素
 * @vue-prop {Number} [opt.modelSets[i].scaleZ=1] 輸入第i個三維模型集合的垂直放大倍率數字，預設1，須大於0之有效數字(數字或數字字串)，無效視為未給
 * @vue-prop {Number} [opt.modelSets[i].lift=0] 輸入第i個三維模型集合的整體抬升高度數字，單位公尺，可為負值，於垂直放大後計算，預設0，有效數字(數字或數字字串)，無效視為未給
 * @vue-prop {Object} [opt.modelSets[i].parts={}] 輸入第i個三維模型集合各部位之樣式物件，鍵為部位之key，值為{ visible, opacity }，visible為是否顯示布林值(預設true)，opacity為透明度數字(須為0~1之有效數字，預設1)，未列之部位為顯示且不透明，預設{}
 * @vue-prop {Function} [opt.modelSetsClick=function(){}] 輸入全域三維模型集合的click呼叫函數，引數為{ ev, modelSet, kmodelSet, part, point }，modelSet為{ key, title }，part為所點部位之key，point為所點之模型座標[x,y,z](單位公尺，未含scaleZ與lift)，同一點有點、線、面、GeoJSON或等值線者由該圖徵處理而不呼叫，預設function(){}
 * @vue-event {Boolean} loading - 載入階段開始時送出true、結束時送出false，各一次，根節點之loading屬性同步出現與移除，面板於結束後才顯示。地圖load之後，maplibre首次idle事件、state轉為idle、滿3秒(仍在移動亦然)，任一先到即結束(載入時某一圖層之處理拋錯者console.error記錄，其餘照做，載入階段照常結束)，故結束時圖磚未必已載完，要等圖磚載完者請用maplibre之idle事件。事件送出時根節點屬性與面板尚未重繪，要讀畫面者請等下一次更新($nextTick)；處理函數內可銷毀元件
 * @vue-event {Number} attrib-height - 右下角來源標示行(opt.panelAttribution.type為'bar'時為底部資訊列)之實際高度改變時送出，值為高度(px)，折行時為多行之高，該行不出現時為0(初始即不出現者不送)，供疊在圖台上之自有面板讓位；處理函數內可直接改變其他元素之位置與尺寸，使該行之高度又改變者，於下一次重繪後再送出改變後之高度，每次重繪最多送一次
 * @vue-event {Number} attrib-note-height - opt.panelAttribution.type為'bar'，且不可收合之來源(attributionCollapsible為false)於列內放不下而一直浮於列上時，該文字於底部資訊列上方所占之高度改變時送出，值為高度(px，含與資訊列之間距10)，沒有者為0(初始即沒有者不送)；會自行收起之來源文字與圖資來源面板不計，惟與不可收合者併為一段之文字於收起前暫計在內。疊在圖台上之自有面板可與attrib-height相加後讓位；送出時機同attrib-height
 * @vue-event {Object} map-error - 地圖建不起來時送出一次，值為{ message, reason }，message為原錯誤內容，reason為'webgl2'(瀏覽器未提供WebGL2)或'other'。此前已依序送出loading之true與false，圖台位置顯示英文說明，可用同名插槽map-error(引數同事件值)改寫。此時沒有地圖：getMapObject()為null，state維持moving，其餘公開方法可呼叫而無作用
 */
export default {
    maplibregl, //元件所用之同一份引擎, 供以<script>載入umd者註冊自訂協定等(見README〈取得地圖引擎〉)
    components: {
        CmpPopupResizable,
        CmpAttributionBar,
    },
    props: {
        opt: {
            type: Object,
            default: () => ({}),
        },
    },
    data() {
        return {

            loading: true,
            mapError: null, //地圖建立失敗者為 { message, reason }, 此時沒有地圖
            state: MOVE_STATE_MOVING, //圖台移動狀態(根節點 state 屬性): 'moving' 移動中(含初次載入至首次 idle)、'idle' 靜止; 由 moveState.mjs 追蹤(非響應式實例屬性 moveState), 規則帳本 R16

            map: null,
            corners: ['topleft', 'topright', 'bottomleft', 'bottomright'],

            // debounce
            dbcChangePointSets: debounce(),
            dbcChangePolylineSets: debounce(),
            dbcChangePolygonSets: debounce(),
            dbcChangeGeojsonSets: debounce(),
            dbcChangeContourSets: debounce(),
            dbcChangeImageSets: debounce(),
            dbcChangeModelSets: debounce(),
            dbcChangeItems: debounce(),

            wats: [],
            dataTick: 0, //資料鍵之監看觸發次數
            optTick: 0, //遞增即令 opt 設定之監看再執行一次
            currentZoom: 7,
            projectionTick: 0, //切換投影之次數, 供比例尺重算(中心與層級可能不變)
            currentCenter: [23.5, 121.1],
            currentPitch: 0,
            maxPitch: 60, //地圖現行之最大傾斜角
            currentBearing: 0,
            zoomRange: null, //地圖現行縮放範圍 { minZoom, maxZoom }(建圖後由地圖讀取, 與 opt 比對以判斷是否需執行期變更)
            zoomWarnKey: '', //minZoom 被忽略(大於 maxZoom)之警告去重鍵(輸入組合), ''=無需警告
            holdWriteBack: false, //範圍變更期間護欄: zoomend/moveend 不回寫 opt(R12)
            holdCenter: false, //父層給了新中心而先結束進行中之移動期間: 其補發之 moveend 不把中途點寫回 opt.center(R12-10)
            panTarget: null, //元件發起、尚未結束之平移動畫目標([lat,lng]); 動畫中又要改 zoom 時連同落定, 否則 jumpTo/setZoom 之 stop() 會把動畫中途點寫回 opt.center(R12)
            mapLoaded: false, //地圖已載入且可增修圖層; 繪圖環境遺失期間為 false(R29)
            projection: '',
            panelsOrder: [...defPanelsOrder],
            terrainMap: null,
            terrainMapTemp: null,
            attribHeight: 0, //右下角來源標示行(或底部資訊列)之實際高度(px, 折行時為多行之高), 不出現時為 0

            // 面板設定
            panelBackgroundColor: 'rgba(255,255,255,0.95)',
            panelBaseMaps: { show: true, position: 'topleft', baseMaps: [], style: {}, stopWheel: false },
            panelCompassRose: { show: false, position: 'topright', size: 120, withPanel: false, iconSrc: null, iconSrcLight: uiRes.iconCompassRoseLight, iconSrcDark: uiRes.iconCompassRoseDark },
            panelCompassRoseTemp: {},
            panelCompass3d: { show: true, position: 'topright', size: 44, text: {} },
            panelCompass3dTemp: {},
            panelLabels: { show: true, type: 'table', position: 'topright', useItems: ['lng', 'lat', 'zoom'], lng: 'Longitude', lat: 'Latitude', zoom: 'Zoom', zoomDigits: null, title: '', style: {} },
            panelLabelsTemp: {},
            panelItems: { show: true, position: 'topleft', stopWheel: false, style: {} },
            panelItemsTemp: {},
            panelZoom: { show: true, position: 'bottomleft', text: {} },
            panelZoomTemp: {},
            panelScale: { show: true, position: 'bottomright' },
            panelScaleTemp: {},
            panelAttribution: computePanelAttribution(null),
            panelLegends: { show: true, position: 'bottomright', maxWidth: 300, stopWheel: false, style: {} },
            panelLegendsTemp: {},

            popupPosition: 'top',
            tooltipPosition: 'left',
            showLoc: { lat: '', lng: '' },

            // 數據集
            imageSets: [],
            pointSets: [],
            polylineSets: [],
            polygonSets: [],
            geojsonSets: [],
            contourSets: [],

            items: [],
            trackedSourceIds: [],
            trackedLayerIds: [],

            displayOrderByType: true, //圖徵依型別面積序堆疊(點>線>面類>影像), 點擊命中小面積圖徵; false=維持插入序
            raiseOrderPending: false, //圖層型別重排的 idle 補重排去抖旗標

            // 叢集化設定（統一物件，由 computeClusterOpts 產生）
            clusterOpts: {
                enabled: false,
                radius: 50,
                maxZoom: 14,
                levelNum: 3,
                levelValues: [10, 100],
                levelRadius: [10, 15, 20],
                levelFillColors: ['rgba(140, 40, 25, 0.75)', 'rgba(255, 125, 50, 0.75)', 'rgba(255, 50, 100, 0.75)'],
                levelLineColors: ['#fff', '#fff', '#fff'],
                levelLineWidths: [2, 2, 2],
                levelTextSizes: [12, 12, 12],
                levelTextColors: ['#fff', '#fff', '#fff'],
                key: '',
            },

            featurePopup: null,
            featurePopupOwner: '',
            featureTooltip: null,
            featureTooltipOwner: '',

            // 當前活躍的 feature（供 slot 使用的響應式資料）
            activePolylineSet: {},
            activePolygonSet: {},
            activeGeojsonSet: {},
            activeContourSet: {},
            activePoint: {},
            activePointSet: {},
            //tooltip 專屬 active 變數: 與 popup 分離, 避免 hover 圖徵時 tooltip setter 連帶重繪已開 popup 的活元素
            activePolylineSetTooltip: {},
            activePolygonSetTooltip: {},
            activeGeojsonSetTooltip: {},
            activeContourSetTooltip: {},
            activePointTooltip: {},
            activePointSetTooltip: {},
            popupText: { title: '', msg: '' }, //文字彈窗之內容, 照原文顯示

            baseMapsDataTemp: null, //上次套用之底圖清單, null 為尚未套用過
            prevClusterKey: '',
        }
    },
    mounted() {
        let vo = this
        vo.initMap()
        if (vo.destroyed) return //建圖過程中已銷毀(R16)
        window.addEventListener('resize', vo.onWindowResize)
        each(dataWatchs, (name, k) => {
            //以函數走訪內容而不用 deep: 後者遇使用端之存取器拋錯即建立不成(R21); 每次回傳新物件, 內容有變即執行, 同 deep
            vo.wats.push(vo.$watch(() => {
                touchOpt(optReader(vo.opt).read(k))
                return {}
            }, () => {
                vo.dataTick++; vo[name]()
            }))
            if (vo.destroyed) return false //監看建立時即讀取 opt, 使用端之存取器於此執行
            vo[name]()
        })
        if (vo.destroyed) return
        //Vue 觀察不到之設定變更(如未宣告而直接賦值之 opt.zoom)隨資料變更一併生效: 令設定之監看於同一輪再執行一次。
        //須建於上列監看之後: 同一輪內依建立順序執行, 多個資料鍵同時觸發(如 $set 新鍵、opt 整個換新)時只重跑一次
        vo.wats.push(vo.$watch('dataTick', () => {
            vo.optTick++
        }))
    },
    beforeDestroy() {
        this.destroyed = true //非響應式: 供同步執行使用端程式之處, 於其後判斷元件是否已被銷毀(R16)
        window.removeEventListener('resize', this.onWindowResize)
        each(this.wats, (w) => {
            w()
        })
        each(this.$data, (v, k) => {
            if (k.indexOf('dbc') === 0) v.cancel() //去抖動而尚未執行者
        })
        if (this.moveState) {
            this.moveState.dispose(); this.moveState = null
        }
        if (this.readyState) {
            this.readyState.dispose(); this.readyState = null
        }
        if (this.attribObserver) {
            this.attribObserver.disconnect(); this.attribObserver = null
        }
        each(this.attribJobs, (job) => {
            clearTimeout(job.timer)
            if (job.frame) cancelAnimationFrame(job.frame)
        })
        if (this.styleLoader) {
            this.styleLoader.dispose(); this.styleLoader = null
        }
        if (this.modelLayer) {
            this.modelLayer.dispose(); this.modelLayer = null
        }
        if (this.map && !this.applying) removeMap(this)
    },
    created() {
        let vo = this
        vo.poseEcho = createPoseEcho() //非響應式; 須先於下列監看, 其建立時即執行 changeOpt
        Object.assign(vo, { modelSets: [], modelEngineNow: null, modelMsgs: [] }) //上次處理之三維模型清單、引擎函數與說明(R33); 非響應式
        //opt 設定之監看: 以函數逐次列出資料鍵以外之各鍵(含未宣告而後加者), 走訪其內容(不用 deep 之理由與回傳新物件同 mounted)
        vo.wats.push(vo.$watch(() => {
            let rd = optReader(vo.opt)
            each(Object.keys(vo.opt || {}), (k) => {
                if (!isestr(dataWatchs[k])) touchOpt(rd.read(k))
            })
            return { tick: vo.optTick }
        }, vo.changeOpt, { immediate: true }))
    },
    computed: {

        /** 依底圖色調選擇羅盤圖標 */
        useIconCompassRose() {
            let p = this.panelCompassRose
            if (isestr(p.iconSrc)) return p.iconSrc
            if (p.withPanel) return p.iconSrcDark
            return this.baseMapColorShade === 'dark' ? p.iconSrcLight : p.iconSrcDark
        },

        /** 當前可見底圖的色調(R34): 清單後者疊於前者之上, 故取可見底圖中之最後一張 */
        baseMapColorShade() {
            let bm = findLast(get(this, 'panelBaseMaps.baseMaps', []), (v) => v.visible && isestr(v.colorShade))
            return get(bm, 'colorShade', '')
        },

        /**
         * 比例尺之距離文字與色條寬(R15; 緯度 0 為有效值, 非有限數字才回退預設緯度, 見 scaleBar.mjs)
         * 於中心或層級更新(移動、縮放結束)與切換投影時重算; 地圖仍在前往所設位姿之途中者, 尚量不到該處, 以公式計算, 到達後再量
         */
        scaleBar() {
            let { map, currentCenter, currentZoom, projectionTick } = this
            let isThere = () => {
                let c = map.getCenter()
                return !map.isMoving() || isPoseNear([map.getZoom(), c.lat, c.lng], [currentZoom, ...currentCenter])
            }
            let measure = (w) => projectionTick >= 0 && map && isThere() ? measureRow(map, w) : null
            return computeScaleBar(currentCenter[0], currentZoom, measure)
        },

        /** 橫排時顯示層級之保留寬, 未給位數者為 null(用樣式之預設) */
        zoomLabelWidth() {
            let nd = this.panelLabels.zoomDigits
            if (nd === null) return null
            return `${nd > 0 ? 3 + nd : 2}ch` //整數至多二位(層級至多 24), 有小數者另加小數點
        },

        /** 橫排之地圖資訊所在之角, 沒有者為空字串 */
        labelsBarCorner() {
            let p = this.panelLabels
            return p.show && p.type === 'bar' && this.corners.includes(p.position) ? p.position : ''
        },

        /** 來源標示是否改用底部資訊列(R24) */
        useBar() {
            return this.panelAttribution.type === 'bar'
        },

        /** 底部資訊列現佔之高度, 未使用或尚未顯示者為 0 */
        barHeight() {
            return this.useBar && !this.loading ? this.panelAttribution.height : 0
        },

        /** 3D指北針：模擬俯視角傾斜效果的 CSS transform */
        compass3dDiscStyle() {
            let tilt = Math.min(this.currentPitch * Math.min(0.72, 52 / this.maxPitch), 52) //至多 52 度, 使地圖至最大傾斜角前圓盤仍隨之變化
            return {
                display: 'inline-block',
                transform: `perspective(160px) rotateX(${tilt}deg)`,
                transition: 'transform 0.08s linear',
                transformOrigin: 'center center',
            }
        },

        /** popup 可調大小設定(讀 opt.popupResize, 給預設) */
        popupResizeCfg() {
            let c = optReader(this.opt).read('popupResize')
            let rd = optReader(c)
            let modes = copyOpt(rd.read('resizeModes'))
            return {
                resizable: rd.read('resizable') === true,
                resizeModes: isearr(modes) ? modes : ['top', 'bottom', 'left', 'right', 'top-left', 'top-right', 'bottom-left', 'bottom-right'],
                ...readPopupSizes(c), //minWidth、minHeight、width、height: 大於等於 0 之有效數字, 否則取預設
            }
        },

    },
    watch: {
        barHeight() {
            this.$nextTick(() => { //重繪後才量: 改回來源標示行者, 該行此時才顯示
                if (!this.updateAttribHeight || this.destroyed) return
                this.updateAttribHeight()
                this.updateNoteHeight() //資訊列移除者, 浮動文字隨之消失
            })
        },
    },
    methods: {

        // ===== 初始化 =====

        //使用端之程式於下列各處同步執行, 其內可能銷毀元件, 故其後須以 destroyed 判斷, 已銷毀者即停止(R16):
        //loading 事件之處理函數、opt 之存取器、寫回 opt 時使用端之 sync 監看、地圖事件之監聽、等值線之 getColor 等函數
        initMap() {
            let vo = this
            vo.loading = true
            vo.$emit('loading', true)
            if (vo.destroyed) return
            let map = null
            try {
                map = createMap(vo.$refs.panel, vo.opt)
            }
            catch (err) {
                console.error('[WMaplibreglVue] createMap error:', err)
                if (vo.destroyed) return
                vo.mapError = readMapError(vo.$refs.panel, err)
                vo.loading = false
                vo.$emit('loading', false)
                if (!vo.destroyed) vo.$emit('map-error', { ...vo.mapError })
                return
            }
            Object.defineProperty(map, '__v_skip', { value: true, enumerable: false, configurable: true, writable: true }) //同 Vue 2.7 之 markRaw(屬性描述亦同, 使用端仍可再呼叫 markRaw): 不使 Vue 走訪並觀察地圖內部(拖曳每幀新增之物件亦然)
            vo.map = map
            if (vo.destroyed) return removeMap(vo) //建圖時讀取 opt(使用端之存取器)之途中已銷毀
            //畫布解析度所依之 devicePixelRatio: map 每次 resize 皆以當下值重算畫布, 於 resize 事件記下(非響應式實例屬性), 供 onWindowResize 判斷 devicePixelRatio 是否已變(R16-6)
            vo.dprApplied = window.devicePixelRatio
            vo.map.on('resize', () => {
                vo.dprApplied = window.devicePixelRatio
            })
            vo.watchAttribution()
            //載入階段之結束(根節點 loading 屬性與 loading 事件, R16): 自 load 起算, 見 readyState.mjs
            vo.readyState = createReadyState(vo.map, () => {
                vo.loading = false
                vo.$emit('loading', false)
            })
            //圖台移動狀態追蹤(根節點 state 屬性, R16): 須早於下方 load/projectiontransition 處理器註冊(追蹤器的 load 計時、投影遷移標記先於元件自身處理)
            vo.moveState = createMoveState(vo.map, (s) => {
                vo.state = s
                vo.readyState.changeState(s)
            })
            vo.state = vo.moveState.getState() //初值以追蹤器為準(moving)
            //style 型底圖之樣式檔下載(首次要顯示時才下載, R22); 某一份取得後即加入地圖, 不等其他底圖; 回傳內容無法套用之網址, 由下載器重新下載
            vo.styleLoader = createBaseMapStyleLoader(() => {
                if (!vo.mapLoaded) return [] //繪圖環境遺失期間取得者, 恢復後才加入(R29)
                return addBaseMapStyles(vo.map, get(vo, 'panelBaseMaps.baseMaps', []))
            })
            vo.currentZoom = vo.map.getZoom()
            vo.zoomRange = { minZoom: vo.map.getMinZoom(), maxZoom: vo.map.getMaxZoom() }
            vo.maxPitch = computeViewOpt(vo.opt).maxPitch
            //建圖後 opt.zoom(未給/非數值者為預設 6)與地圖實際層級不同(被地圖夾入範圍)時回寫實際層級, 使 opt.zoom 與地圖一致(R12-7);
            //與地圖一致者(含未給 opt.zoom 而預設 6 落在範圍內)不回寫, 不替使用端新增鍵; 不一致卻不回寫, 日後第一次無關之 opt 變更會以過期值 setZoom 而中斷使用者手勢
            let b0 = computeBasicOpt(vo.opt)
            if (!isPoseNear(b0.zoom, vo.currentZoom)) vo.writePose('zoom', vo.currentZoom)
            if (vo.destroyed) return
            vo.zoomWarnKey = vo.getZoomWarnKey(b0) //minZoom 被忽略之警告已由 createMap 於建圖時發出一次

            //同一次地圖操作接連發出數個事件, 前一個之處理即可能使元件銷毀, 而地圖仍會呼叫其餘事件之監聽
            let on = (name, fun) => vo.map.on(name, (e) => {
                if (!vo.destroyed) fun(e)
            })
            on('load', () => {
                vo.mapLoaded = true
                vo.readyState.start()
                vo.runSteps(['applyProjection', 'applyBaseMaps', 'applyTerrain', 'ensureDataProcessed', 'applyAllDataLayers'])
            })
            on('webglcontextlost', () => vo.onContextLost())
            on('style.load', () => vo.onStyleLoad())
            on('mousemove', (e) => {
                vo.showLoc = { lat: dig(e.lngLat.lat, 7), lng: dig(e.lngLat.lng, 7) }
            })
            on('zoomend', () => {
                let z = vo.map.getZoom(); vo.currentZoom = z; if (!vo.holdWriteBack) vo.writeZoom(z)
                if (vo.projection === '') vo.applyProjection()
                vo.syncZoomFromMap() //切換投影時 maplibre 帶約束遷移 transform 且不發事件, 層級可能被改
            })
            on('moveend', () => {
                if (vo.holdWriteBack) return //範圍變更連帶之移動不回寫(尚未處理之 opt.center 不可被舊值蓋掉)
                vo.panTarget = null //平移動畫(或被中斷之動畫)已結束
                if (!vo.holdCenter) {
                    let c = vo.map.getCenter(); let nc = [c.lat, c.lng]
                    if (isPoseNear(nc, vo.currentCenter)) nc = [...vo.currentCenter] //已到達所求之中心, 或中心未變: 不寫出落點之浮點雜訊, 否則取位後寫回之父層會使地圖一直移動(R12-10)
                    vo.writePose('center', nc)
                    vo.currentCenter = nc
                }
                vo.syncZoomFromMap() //resize 等不發 zoomend 之層級變更
                if (vo.isPoseSkipped) { //移動中略過父層寫回之舊值者(R12-10), 層級於此以地圖實際值寫回(中心見上)
                    vo.isPoseSkipped = false
                    vo.writeZoom(vo.map.getZoom())
                }
                if (!vo.isPosing) vo.poseEcho.end()
            })
            //切換投影(含使用端經 getMapObject().setProjection、load 後自動投影、changeOpt 之 opt.projection): maplibre 帶約束遷移 transform 且不發 zoomend/moveend,
            //層級與中心可能被約束改動 → 事件於遷移後同步發出, 在此重讀(R12-6)
            on('projectiontransition', () => {
                vo.projectionTick++
                vo.syncZoomFromMap()
                vo.syncCenterFromMap()
            })
            on('move', () => {
                vo.recheckPopupDirections()
            })
            on('pitch', () => {
                vo.currentPitch = vo.map.getPitch()
            })
            on('rotate', () => {
                vo.currentBearing = vo.map.getBearing()
            })
            on('click', (e) => vo.clickModel(e))
        },

        /** 元件根節點(圖台之外框) */
        getRootEl() {
            return this.$el
        },

        //追蹤右下角來源標示行(maplibre 之 AttributionControl)或底部資訊列(R24, 高度固定)之實際高度, 供底部兩角之面板上移讓位(R22)。
        //只讀該容器之高度, 不呼叫 map.resize()(R16-6)。容器於建圖時即存在且只放行來源標示(見樣式), 該行不出現時尺寸歸 0;
        //wsemi 之 domDetect 於尺寸歸 0(隱藏)時不發事件, 面板無法回到原位, 故直接用 ResizeObserver(maplibre 之 trackResize 亦依賴它)
        watchAttribution() {
            let vo = this
            let el = vo.map.getContainer().querySelector('.maplibregl-ctrl-bottom-right')
            let getHeight = () => vo.barHeight || el.offsetHeight //使用底部資訊列者, 右下角容器隱藏而高度為 0
            vo.attribJobs = [] //各事件待執行之計時與重繪, 供銷毀時取消
            //事件延到本輪尺寸通知結束後才送出(微任務仍在其內): 處理函數改變其他受觀察元素之尺寸時, 瀏覽器才不會報 ResizeObserver loop 錯誤
            let genCheck = (name, getH) => {
                let sent = 0 //該事件上次送出之高度
                let job = {}
                vo.attribJobs.push(job)
                let check = () => {
                    clearTimeout(job.timer)
                    job.timer = setTimeout(() => {
                        let h = getH()
                        if (h === sent) return
                        sent = h
                        vo.$emit(name, h)
                        //處理函數使高度回到上次尺寸通知時之值者, 瀏覽器不再通知, 故送出後再讀一次; 於下一次重繪後才檢查, 每次都改變高度者每次重繪最多送一次
                        if (!vo.destroyed && getH() !== h) job.frame = requestAnimationFrame(check)
                    }, 0)
                }
                return check
            }
            let check = genCheck('attrib-height', getHeight)
            //一直浮於資訊列上之來源文字: 只送事件, 底部兩角之面板不隨之移動(R24 第 10 點)
            vo.updateNoteHeight = genCheck('attrib-note-height', () => (vo.$refs.attribBar ? vo.$refs.attribBar.getNoteHeight() : 0))
            vo.updateAttribHeight = () => {
                vo.attribHeight = getHeight()
                check()
            }
            vo.attribObserver = new ResizeObserver(vo.updateAttribHeight)
            vo.attribObserver.observe(el)
        },

        onAttribNoteSize() {
            if (this.updateNoteHeight && !this.destroyed) this.updateNoteHeight()
        },

        /** 地圖資訊區一個項目之值: 經緯度為滑鼠所在位置(尚未移入者為地圖中心), 縮放為目前層級(給 zoomDigits 者固定位數, 否則至多 5 位) */
        getLabelValue(item) {
            if (item !== 'zoom') return this.showLoc[item]
            let z = Math.max(0, this.currentZoom)
            let nd = this.panelLabels.zoomDigits
            return nd === null ? Math.round(z * 1e5) / 1e5 : z.toFixed(nd)
        },

        /** 四角面板容器之樣式: 底部兩角以下緣外距讓出來源標示行之高度(該行不出現時為 0, 位置同樣式之 bottom:10px) */
        getCornerStyle(corner) {
            return corner.indexOf('bottom') === 0 ? { marginBottom: `${this.attribHeight}px` } : {}
        },

        //公開方法: 手動重算地圖尺寸。容器尺寸改變之追蹤只由 maplibre 內建 trackResize(ResizeObserver)負責(單一來源, R16-6):
        //元件不得另行偵測尺寸並呼叫 map.resize(), 否則同一次尺寸改變發兩組 movestart/resize/moveend, 第二組晚於繪製時 state 會中途 idle 再 moving
        resize() {
            if (this.map) this.map.resize()
        },

        //視窗 resize 事件(瀏覽器縮放、跨不同像素比之螢幕): devicePixelRatio 改變而容器 CSS 尺寸不變(固定像素容器)時, ResizeObserver 不觸發,
        //maplibre 6.14.0 亦無 devicePixelRatio 監聽, 畫布解析度會停在舊值(畫面模糊); 此時補一次 map.resize()(以當下 devicePixelRatio 重算畫布)。
        //容器尺寸亦改變者(百分比尺寸之容器)交 maplibre 內建 trackResize 處理(其 resize 同樣以當下 devicePixelRatio 重算), 此處不重複呼叫(R16-6)
        onWindowResize() {
            let vo = this
            if (!vo.map || window.devicePixelRatio === vo.dprApplied) return
            let cv = vo.map.getCanvas()
            let ct = vo.map.getContainer()
            if (cv.clientWidth !== ct.clientWidth || cv.clientHeight !== ct.clientHeight) return
            vo.map.resize()
        },

        // 位姿寫回 opt 之唯一出口: v 為地圖現況, 與 opt 不同才寫; 不論是否須寫皆記下, 供辨認父層取位後寫回者(R12-10)
        writePose(key, v) {
            this.poseEcho.sent(key, v)
            if (isEqual(copyOpt(optReader(this.opt).read(key)), v)) return
            writeOpt(this.opt, key, isarr(v) ? [...v] : v) //陣列寫副本: 使用端就地更改 opt.center 時不改到元件內部之值
        },

        // 以地圖實際層級寫回 opt.zoom; 與所給者僅差浮點雜訊時以所給者為準(數字字串轉為數字)
        writeZoom(z) {
            let given = optReader(this.opt).num('zoom', null)
            this.writePose('zoom', given !== null && isPoseNear(given, z) ? given : z)
        },

        // 以地圖實際層級為準同步 currentZoom 與 opt.zoom(層級被不發 zoomend 之路徑改動時, 如切換投影、resize 後之世界高度適配; R12-6)
        syncZoomFromMap() {
            let vo = this
            if (!vo.map || vo.holdWriteBack) return
            let z = vo.map.getZoom()
            if (!isPoseNear(z, vo.currentZoom)) {
                vo.currentZoom = z; vo.writeZoom(z)
            }
        },

        // 以地圖實際中心為準同步 currentCenter 與 opt.center(切換投影帶約束遷移 transform 且不發事件, 中心可能被約束改動; R12-6)。
        // 動畫進行中不同步(中途點非最終值, 動畫結束之 moveend 會寫回)
        syncCenterFromMap() {
            let vo = this
            if (!vo.map || vo.holdWriteBack || vo.map.isMoving()) return
            let c = vo.map.getCenter(); let nc = [c.lat, c.lng]
            if (!isPoseNear(nc, vo.currentCenter)) {
                vo.currentCenter = nc; vo.writePose('center', nc)
            }
        },

        // minZoom 被忽略(大於 maxZoom)時之警告去重鍵; 無需警告回 ''
        getZoomWarnKey(basic) {
            let rd = optReader(this.opt)
            return basic.ignoredMin ? `${rd.num('minZoom', null)}|${rd.num('maxZoom', null)}` : ''
        },

        // ===== 面板排序 =====

        getPanelOrder(panelName, corner) {
            let order = this.panelsOrder
            let idx = order.indexOf(panelName)
            if (corner.startsWith('bottom')) return idx < 0 ? -1 : (order.length - idx)
            return idx < 0 ? order.length : idx
        },

        // ===== 投影 =====

        applyProjection() {
            if (this.lost) { //引擎於繪圖環境遺失期間收到投影, 會改用空白樣式, 恢復後全部圖層消失(R29)
                this.lost.todo.projection = true
                return
            }
            _applyProjection(this.map, this.projection) //投影遷移期間之 moving 由 moveState 聽 projectiontransition 標記(R16)
        },

        // ===== 底圖 =====

        applyBaseMaps() {
            let vo = this
            applyBaseMaps(vo.map, get(vo, 'panelBaseMaps.baseMaps', []))
            vo.showBaseMapStyles(true) //清單已整組重建: 先前失敗而仍可見者立即重新嘗試
        },

        //使可見之 style 型底圖顯示: 樣式檔已下載而未加入地圖者加入, 未下載者開始下載(取得後加入); 不再可見者之下載與再試取消。
        //凡底圖之可見性、順序、名稱或清單改變後皆須呼叫; restart 為須立即重新嘗試之先前失敗者(true 為全部, 或只給其網址), 見 baseMapStyles.mjs 與 R22
        showBaseMapStyles(restart) {
            let vo = this
            if (!vo.map || !vo.mapLoaded || vo.destroyed) return //載入完成時之 applyBaseMaps 會處理; 加底圖途中銷毀者不再下載
            vo.styleLoader.sync(get(vo, 'panelBaseMaps.baseMaps', []), restart)
        },

        //使用者點選底圖: 其樣式檔先前失敗者立即重新嘗試(已選取之 radio 再次點選只發 click 不發 change)
        reloadBaseMapStyle(idx) {
            this.flushOptBaseMaps()
            this.showBaseMapStyles(get(this.panelBaseMaps.baseMaps, [idx, 'url']))
        },

        applyTerrain() {
            applyTerrain(this.map, this.terrainMap, this.trackedLayerIds)
        },

        //面板操作與以底圖索引或名稱定位之公開方法, 執行前皆須呼叫(R22): 使用端之底圖清單已改而監看尚未執行者(同一輪內先改 opt 再操作),
        //先以監看之同一處理路徑處理完, 操作即以現行清單為準, 其後監看到來時已無差異而不重做。只比對底圖清單, 不讀取資料圖層
        flushOptBaseMaps() {
            let vo = this
            if (isOptBaseMapsChanged(vo.opt, vo.optBaseMaps, vo.baseMapsDataTemp)) vo.processPanelBaseMaps()
        },

        // 將執行期底圖的顯隱/透明度寫回 opt。
        // opt 有給 baseMaps 時，computePanelBaseMaps 一律以原始 opt 的 baseMaps 為準；
        // 而元件自身於 moveend/zoomend 會改動 opt.center/opt.zoom，經 deep watcher 觸發重推，
        // 若未寫回，重推就會以原始 opt 的 visible/opacity 覆寫，使使用者的底圖選取被還原。
        // 寫回之對象為現行清單所由來之那一份(optBaseMaps), 不重新讀 opt: 使用端其間又換成之新清單不得被寫入
        syncBaseMapsToOpt() {
            let vo = this
            each(get(vo, 'panelBaseMaps.baseMaps', []), (bm, k) => {
                let obm = get(vo.optBaseMaps, k, null); if (!obm) return //opt 未給 baseMaps 時 computePanelBaseMaps 本就沿用執行期狀態，無須寫回
                if (optReader(obm).read('visible') !== bm.visible) writeOpt(obm, 'visible', bm.visible, vo.$set)
                if (Number.isFinite(bm.opacity)) writeOpt(obm, 'opacity', bm.opacity, vo.$set)
            })
        },

        switchBaseMap(idx) {
            this.flushOptBaseMaps()
            _switchBaseMap(this.map, this.panelBaseMaps.baseMaps, idx)
            this.showBaseMapStyles(get(this.panelBaseMaps.baseMaps, [idx, 'url']))
            // 同步 baseMapsDataTemp，避免 processPanelBaseMaps 將此 visible 變動誤判為 baseMapsChanged
            // 而觸發 applyBaseMaps()，導致底圖圖層被重新堆疊在資料圖層上方
            this.baseMapsDataTemp = cloneDeep(this.panelBaseMaps.baseMaps)
            this.syncBaseMapsToOpt()
            this.$forceUpdate()
        },
        toggleOverlayVisible(idx) {
            this.flushOptBaseMaps()
            _toggleOverlayVisible(this.map, this.panelBaseMaps.baseMaps, idx)
            this.showBaseMapStyles()
            // 同步 baseMapsDataTemp，避免 processPanelBaseMaps 將此 visible 變動誤判為 baseMapsChanged
            // 而觸發 applyBaseMaps()，導致底圖圖層被重新堆疊在資料圖層上方
            this.baseMapsDataTemp = cloneDeep(this.panelBaseMaps.baseMaps)
            this.syncBaseMapsToOpt()
            this.$forceUpdate()
        },
        // 面板顯示用之疊加層透明度(與實繪同一擁有者 getBaseMapOpacity; style 型不渲染滑桿故不會取到 null, 保底回 1)
        bmOpacity(bm) {
            let v = getBaseMapOpacity(bm)
            return v === null ? 1 : v
        },
        /**
         * 設定疊加層透明度(公開方法): 以索引定位, 寫入元件底圖資料與 opt 並套用到地圖
         * @param {Number} idx 底圖清單索引
         * @param {Number|String} val 透明度, 須為 0~1 之有效數字(數字字串照收); 無效或超界不改動任何資料
         * @returns {Boolean} true 表已寫入, false 表未寫入
         */
        setOverlayOpacity(idx, val) {
            this.flushOptBaseMaps()
            if (!_setOverlayOpacity(this.map, this.panelBaseMaps.baseMaps, idx, val)) return false
            this.baseMapsDataTemp = cloneDeep(this.panelBaseMaps.baseMaps)
            this.syncBaseMapsToOpt()
            this.$forceUpdate()
            return true
        },

        // ===== 自訂縮放 =====

        zoomIn() {
            if (this.map) this.map.zoomIn()
        },
        zoomOut() {
            if (this.map) this.map.zoomOut()
        },

        // ===== 滾輪攔截 =====

        handleWheel(e, panel) {
            if (panel && panel.stopWheel) e.stopPropagation()
        },

        // ===== opt 變更 =====

        changeOpt() {
            let vo = this

            let basic = computeBasicOpt(vo.opt, vo.currentZoom, vo.currentCenter)
            vo.panelBackgroundColor = basic.panelBackgroundColor
            //minZoom 被忽略(大於 maxZoom)之警告: 與是否改變有效範圍無關(例如只給 minZoom:23 而有效範圍仍為預設 0~22), 以輸入組合去重(同一組只警告一次)
            if (vo.map) {
                let wk = vo.getZoomWarnKey(basic)
                if (wk !== vo.zoomWarnKey) {
                    vo.zoomWarnKey = wk
                    if (wk !== '') console.warn(`[WMaplibreglVue] opt.minZoom 大於 opt.maxZoom(有效 maxZoom=${basic.maxZoom}), 忽略 minZoom`)
                }
            }
            let zoom0 = vo.currentZoom //範圍變更前之層級: 父層本輪明給之 zoom 是否與現行不同, 須以此判斷(範圍變更可能已把現行層級拉到恰等於目標)
            //範圍變更先套用(maplibre 會把範圍外之現行層級拉入); 期間 zoomend/moveend 不回寫 opt, 由下方以地圖實際值統一回寫(R11、R12-2)
            if (vo.map && vo.zoomRange && (vo.zoomRange.minZoom !== basic.minZoom || vo.zoomRange.maxZoom !== basic.maxZoom)) {
                vo.holdWriteBack = true
                try {
                    applyZoomRange(vo.map, basic)
                }
                finally {
                    vo.holdWriteBack = false
                }
                vo.zoomRange = { minZoom: vo.map.getMinZoom(), maxZoom: vo.map.getMaxZoom() } //以地圖實際值為準(套用失敗時不誤記為已套用)
                vo.currentZoom = vo.map.getZoom()
                vo.poseEcho.forget()
            }
            let { maxPitch } = computeViewOpt(vo.opt)
            if (vo.map && Number.isFinite(vo.maxPitch) && vo.maxPitch !== maxPitch) { //與 zoomRange 同: 已記錄地圖現行值者才比對
                vo.maxPitch = maxPitch
                vo.holdWriteBack = true //小於現行傾斜角者由地圖拉回, 其補發之 moveend 同上不回寫
                vo.runStep('setMaxPitch', () => vo.map.setMaxPitch(maxPitch)) //使用端自行設定之最小傾斜角大於此值者, 地圖拋錯
                vo.holdWriteBack = false
            }
            //浮點雜訊不視為變更(R12-4); 範圍變更前後任一與目標不同即視為父層要變更 zoom: 否則範圍把現行層級拉到恰等於目標時 needZoom 為假,
            //僅剩 center 時走 panTo, globe 下 maplibre 會依緯度差調整層級而丟掉父層明給之 zoom(R12-1)
            let needZoom = !isPoseNear(zoom0, basic.zoom) || !isPoseNear(vo.currentZoom, basic.zoom)
            let needCenter = !isEqual(vo.currentCenter, basic.center)
            if (vo.map) {
                //父層把元件寫出之位姿取位後寫回者(R12-10): 地圖至多為之移動一次, 使用者操作中則不移動
                let isBusy = vo.map.isMoving() && !vo.panTarget
                let isMove = (key) => {
                    let r = vo.poseEcho.judge(key, basic[key], isBusy)
                    if (r === 'skip') vo.isPoseSkipped = true
                    return r === 'move'
                }
                needZoom = needZoom && isMove('zoom')
                needCenter = needCenter && isMove('center')
            }
            vo.isPosing = true
            if (vo.map && needCenter && vo.map.isMoving()) {
                //先結束進行中之移動, 其 moveend 於此同步補發: 當下之中心不得寫回而蓋掉父層所給者; 層級照常寫回
                vo.holdCenter = true
                try {
                    vo.map.stop()
                }
                finally {
                    vo.holdCenter = false
                }
            }
            if (!vo.map) {
                vo.currentZoom = basic.zoom; vo.currentCenter = basic.center
            }
            else if (needZoom && needCenter) {
                //同時變更: 單一 jumpTo, 避免 setZoom 同步觸發之 moveend 把尚未平移之舊 center 寫回 opt.center 而吞掉新 center(R12-1)
                vo.currentCenter = basic.center
                vo.panTarget = null
                vo.map.jumpTo({ center: [basic.center[1], basic.center[0]], zoom: basic.zoom })
            }
            else if (needZoom) {
                if (vo.panTarget && vo.map.isMoving()) {
                    //元件發起之平移動畫尚未結束又要改 zoom: setZoom 之 stop() 會中斷動畫並把中途點寫回 opt.center → 連同平移目標一併落定(R12-5)
                    vo.map.jumpTo({ center: [vo.panTarget[1], vo.panTarget[0]], zoom: basic.zoom })
                }
                else {
                    vo.map.setZoom(basic.zoom)
                }
            }
            else if (needCenter) {
                vo.currentCenter = basic.center
                vo.map.panTo([basic.center[1], basic.center[0]])
                //panTarget 須於 panTo 之後設: 平移即刻完成(無動畫)者不留 panTarget
                vo.panTarget = vo.map.isMoving() ? basic.center : null
            }
            if (vo.map && needZoom) {
                //以地圖實際層級為準: 超出範圍者被 maplibre 拉入; 若拉入後與原層級相同則不觸發 zoomend, 須在此補回寫, opt.zoom 方不與地圖脫節(R12-3);
                //opt.zoom 非有效數字者(含 NaN、Infinity、'0x10'、Symbol 等)一律回寫實際層級; 判準與 computeBasicOpt 相同
                let z = vo.map.getZoom(); vo.currentZoom = z
                let oz = optReader(vo.opt).num('zoom', null)
                if (oz !== null && isPoseNear(oz, z)) vo.poseEcho.sent('zoom', z) //已到達所給者, 不改寫其型別(如 '6')
                else vo.writePose('zoom', z)
            }
            vo.isPosing = false
            if (vo.map && !vo.map.isMoving()) vo.poseEcho.end()
            //面板經緯度文字: 元件發起之平移未結束時取其目標(停下後即地圖中心)。此時 opt.center 可能是動畫被中斷當下之位置, 而未宣告 center 者於動畫結束後之寫回不觸發監看, 文字會停在該處(R12-9)
            let loc = vo.panTarget || basic.center
            vo.showLoc = { lat: dig(loc[0], 7), lng: dig(loc[1], 7) }
            vo.displayOrderByType = basic.displayOrderByType
            vo.popupPosition = basic.popupPosition
            vo.tooltipPosition = basic.tooltipPosition

            vo.processPanelBaseMaps()
            vo.processPanelCompassRose()
            vo.processPanelCompass3d()
            vo.processPanelLabels()
            vo.processPanelItems()
            vo.processPanelZoom()
            vo.processPanelScale()
            vo.processPanelAttribution()
            vo.processPanelLegends()

            // 叢集化
            let newOpts = computeClusterOpts(vo.opt)
            let clusterChanged = vo.prevClusterKey !== '' && vo.prevClusterKey !== newOpts.key
            vo.clusterOpts = newOpts
            vo.prevClusterKey = newOpts.key
            if (clusterChanged && vo.map && vo.mapLoaded) vo.redrawPointSets()

            // panelsOrder
            let panelsOrder = copyOpt(optReader(vo.opt).read('panelsOrder'))
            if (!isearr(panelsOrder)) panelsOrder = [...defPanelsOrder]
            if (!isEqual(vo.panelsOrder, panelsOrder)) vo.panelsOrder = panelsOrder

            // projection
            let projection = basic.projection
            if (vo.projection !== projection) {
                vo.projection = projection
                if (vo.map && (vo.mapLoaded || vo.lost)) vo.applyProjection() //層級/中心被約束改動之同步由 projectiontransition 事件處理(R12-6)
            }

            vo.changeItemsDebounce()
        },

        processPanelBaseMaps() {
            let vo = this
            let result = computePanelBaseMaps(vo.opt, get(vo, 'panelBaseMaps.baseMaps', []), vo.terrainMapTemp, vo.baseMapsDataTemp, defBaseMaps, defTerrainMap)
            vo.terrainMapTemp = cloneDeep(result.terrainMap)
            vo.terrainMap = result.terrainMap
            vo.panelBaseMaps = result.panelBaseMaps
            vo.optBaseMaps = result.optBaseMaps //現行清單所由來之使用端各條目, 供寫回; 非響應式實例屬性
            if (result.baseMapsChanged) {
                let prevBaseMaps = vo.baseMapsDataTemp //更新前的上次套用值, 供 paint-only 判斷
                let nextBaseMaps = result.panelBaseMaps.baseMaps
                vo.baseMapsDataTemp = cloneDeep(nextBaseMaps)
                if (vo.map && vo.mapLoaded) vo.redrawBaseMaps(prevBaseMaps, nextBaseMaps)
            }
            if (result.terrainChanged && vo.map && vo.mapLoaded) {
                //僅倍率變更: 同來源就地 setTerrain(不移除/重建 DEM 來源 → 不重抓 DEM, hillshade 不動); 無法就地(未啟用地形、來源不在、拋錯)才整組重套
                if (!(result.terrainExaggerationOnly && updateTerrainExaggeration(vo.map, vo.terrainMap))) vo.applyTerrain()
            }
            if (result.terrainChanged && vo.lost) vo.lost.todo.terrain = true
        },

        //底圖清單由 prevBaseMaps(地圖現況)改為 nextBaseMaps, 依差異之種類擇最小之更新
        redrawBaseMaps(prevBaseMaps, nextBaseMaps) {
            let vo = this
            if (isBaseMapsPaintOnlyDiff(prevBaseMaps, nextBaseMaps)) {
                //僅 paint(如 colorFillExtrusion/opacity)變更: 就地 setPaintProperty,
                //不重建底圖 layer/source → 不重抓圖磚、不影響其他未變更圖層(無閃爍)
                updateBaseMapPaint(vo.map, nextBaseMaps)
            }
            else if (!isBaseMapsStructuralDiff(prevBaseMaps, nextBaseMaps)) {
                //僅順序/可見性/名稱(可含 paint)變更: 增量套用(setPaintProperty + setLayoutProperty + moveLayer),
                //不重建 layer/source → 不重抓圖磚、不擾動資料圖層 z-order(無閃爍)
                updateBaseMapsIncremental(vo.map, nextBaseMaps)
                vo.showBaseMapStyles()
            }
            else {
                //資料圖層現行之疊序(由下到上): 與加入清單之先後可不同, 圖標之圖層即晚於其他點集合加入
                let lids = map(get(vo.map.getStyle(), 'layers', []), 'id').filter((lid) => vo.trackedLayerIds.includes(lid))
                vo.applyBaseMaps()
                // applyBaseMaps 會移除後重新加入底圖圖層（無 beforeId），使底圖排在資料圖層之上；
                // 因此需將所有已追蹤的資料圖層依原疊序移回最頂層
                //hillshade 不在 tracked 清單, 先單獨壓回(維持「底圖上、資料下」之疊序)
                if (vo.map.getLayer('terrain-hillshade')) vo.map.moveLayer('terrain-hillshade')
                each(lids, (lid) => {
                    if (vo.map.getLayer(lid)) vo.map.moveLayer(lid)
                })
                //再依圖徵型別面積序重排(點>線>面), 使點擊命中小面積圖徵(displayOrderByType=false 則不重排)
                vo.raiseFeatureLayersByType()
            }
        },

        processPanelCompassRose() {
            let vo = this
            let p = computePanelCompassRose(vo.opt, uiRes)
            if (!isEqual(vo.panelCompassRoseTemp, p)) {
                vo.panelCompassRose = p; vo.panelCompassRoseTemp = cloneDeep(p)
            }
        },

        processPanelCompass3d() {
            let vo = this
            let p = computePanelCompass3d(vo.opt)
            if (!isEqual(vo.panelCompass3dTemp, p)) {
                vo.panelCompass3d = p; vo.panelCompass3dTemp = cloneDeep(p)
            }
        },

        resetTo2d() {
            if (this.map) this.map.easeTo({ pitch: 0, bearing: 0, duration: 400 })
        },

        processPanelLabels() {
            let vo = this
            let p = computePanelLabels(vo.opt)
            if (!isEqual(vo.panelLabelsTemp, p)) {
                vo.panelLabels = p; vo.panelLabelsTemp = cloneDeep(p)
            }
        },

        processPanelItems() {
            let vo = this
            let p = computePanelItems(vo.opt)
            if (!isEqual(vo.panelItemsTemp, p)) {
                vo.panelItems = p; vo.panelItemsTemp = cloneDeep(p)
            }
        },

        processPanelZoom() {
            let vo = this
            let p = computePanelZoom(vo.opt)
            if (!isEqual(vo.panelZoomTemp, p)) {
                vo.panelZoom = p; vo.panelZoomTemp = cloneDeep(p)
            }
        },

        processPanelScale() {
            let vo = this
            let p = computePanelScale(vo.opt)
            if (!isEqual(vo.panelScaleTemp, p)) {
                vo.panelScale = p; vo.panelScaleTemp = cloneDeep(p)
            }
        },

        processPanelAttribution() {
            let vo = this
            let p = computePanelAttribution(vo.opt)
            if (!isEqual(vo.panelAttribution, p)) vo.panelAttribution = p
        },

        processPanelLegends() {
            let vo = this
            let p = computePanelLegends(vo.opt)
            if (!isEqual(vo.panelLegendsTemp, p)) {
                vo.panelLegends = p; vo.panelLegendsTemp = cloneDeep(p)
            }
        },

        // ===== 資料圖層 =====

        //執行載入時之一步(方法名, 或另給函數), 拋錯者記錄而不中斷其後各步(R26); 前面某步已使元件銷毀者不執行
        runStep(name, fun) {
            if (this.destroyed) return
            try {
                fun ? fun() : this[name]()
            }
            catch (err) {
                console.error(`[WMaplibreglVue] ${name} error:`, err)
            }
        },

        //依序執行數步; 某一步途中(如地圖之 dataloading 事件)銷毀者, 該步仍會對地圖加來源與圖層, 故地圖待其結束後才移除
        runSteps(steps) {
            let vo = this
            vo.applying = true //非響應式
            each(steps, (fun, name) => (isfun(fun) ? vo.runStep(name, fun) : vo.runStep(fun)))
            vo.applying = false
            if (vo.destroyed) removeMap(vo)
        },

        //繪圖環境遺失(R29): 引擎移除樣式而自留一份, 恢復後以該份(遺失當時者)重建; 其間對地圖增修來源、圖層或投影, 引擎會改用空白樣式, 恢復後全部圖層消失。
        //故期間不動地圖, 元件內部之資料、面板與 opt 照常更新, 於此記下地圖現況與待補者, 恢復後才補做
        onContextLost() {
            let vo = this
            if (vo.lost) return //恢復後之樣式尚未載完即再次遺失: 地圖仍為第一次遺失時者, 沿用原紀錄
            vo.lost = { //非響應式
                isLoaded: vo.mapLoaded,
                baseMaps: vo.baseMapsDataTemp,
                clusterKey: vo.prevClusterKey,
                todo: {}, //待補者: projection、terrain 與各型圖徵清單之鍵
            }
            vo.mapLoaded = false
        },

        //樣式載入完成: 繪圖環境恢復後者, 補做遺失期間之變更; 沒有變更者不動地圖(使用端自行加入之圖層, 其疊序不變)
        onStyleLoad() {
            let vo = this
            let lost = vo.lost
            if (!lost) return //建圖後第一次載入
            vo.lost = null
            if (!lost.isLoaded) return //地圖載入前即遺失: 其 load 事件於恢復後才發出, 屆時全部套用
            vo.mapLoaded = true
            let { projection, terrain, ...sets } = lost.todo
            let steps = {
                rebuildTerrain: () => rebuildTerrain(vo.map),
            }
            if (projection) steps.applyProjection = () => vo.applyProjection()
            steps.redrawBaseMaps = () => {
                resumeBaseMapSprite(vo.map)
                let next = get(vo, 'panelBaseMaps.baseMaps', [])
                if (!isEqual(lost.baseMaps, next)) vo.redrawBaseMaps(lost.baseMaps, next)
                vo.showBaseMapStyles(true) //期間取得或下載失敗之樣式檔
            }
            if (terrain) steps.applyTerrain = () => vo.applyTerrain()
            if (lost.clusterKey !== vo.prevClusterKey) steps.redrawPointSets = () => vo.redrawPointSets()
            else if (hasPendingPointSets(vo.map, vo.pointSets)) sets.pointSets = true //圖標於遺失期間才載完者, 當時未繪製
            each(sets, (v, t) => {
                steps[t] = () => vo.renderSetsByType(t)
            })
            if (vo.modelLayer) steps.restoreModels = () => vo.modelLayer.restore() //引擎所留之樣式不含模型(R33)
            vo.runSteps(steps)
        },

        ensureDataProcessed() {
            let vo = this
            let rd = optReader(vo.opt)
            let isWait = (k) => !isearr(vo[k]) && isearr(rd.read(k)) //有給而尚未處理
            if (isWait('pointSets')) vo.runStep('changePointSets')
            if (isWait('polylineSets')) vo.runStep('changePolylineSets')
            if (isWait('polygonSets')) vo.runStep('changePolygonSets')
            if (isWait('geojsonSets')) vo.runStep('changeGeojsonSets')
            if (isWait('contourSets')) vo.runStep('changeContourSets')
            if (isWait('imageSets')) vo.runStep('changeImageSets')
            if (isWait('modelSets')) vo.runStep('changeModelSets')
        },

        applyAllDataLayers() {
            each(['renderPointSets', 'renderPolylineSets', 'renderPolygonSets', 'renderGeojsonSets', 'renderContourSets', 'renderImageSets', 'renderModelSets'], (name) => this.runStep(name))
        },

        //依「圖徵型別面積序」重新堆疊圖層: image(最底)→contour→polygon→geojson→polyline→point(最頂),
        //使面積小者在上(點>線>面), 點擊才命中小面積圖徵而非被大面積圖徵攔截; 同時讓資料圖層位於底圖之上.
        //直接掃描地圖實際圖層(tracked 之次序為加入先後, 非疊序). displayOrderByType=false 時不重排.
        raiseFeatureLayersByType() {
            let vo = this
            if (!vo.map || !vo.displayOrderByType) return
            let style = vo.map.getStyle()
            if (!style || !isarr(style.layers)) return
            let ids = style.layers.map((l) => l.id).filter((id) => isestr(id))
            //由下到上, 後 moveLayer 者疊在上層(moveLayer 無 beforeId = 移到最頂)
            each(FEATURE_TYPES, (t, rank) => {
                each(ids, (lid) => {
                    if (getFeatureRank(lid) === rank && vo.map.getLayer(lid)) vo.map.moveLayer(lid)
                })
            })
        },
        //圖層(尤其點)為非同步載入, 故先同步重排一次, 再掛一次性 idle 待延後圖層就位後重排;
        //raiseOrderPending 將連續 render 的多次重排合併為一次 idle 重排
        scheduleRaiseFeatureLayers() {
            let vo = this
            if (!vo.map || !vo.mapLoaded || !vo.displayOrderByType) return
            vo.raiseFeatureLayersByType()
            if (vo.raiseOrderPending) return
            vo.raiseOrderPending = true
            vo.map.once('idle', () => {
                vo.raiseOrderPending = false
                vo.raiseFeatureLayersByType()
            })
        },
        //點擊優先權: displayOrderByType 開啟時, 同一點若有「更高優先型別」(point>polyline>geojson>polygon>contour)的圖徵,
        //則目前型別讓位(該 click handler 直接 return, 不開 popup 也不觸發 funSetsClick), 使點擊確定命中視覺最上層型別,
        //與 z-order 一致. 因 maplibre 各圖層 click listener 皆會觸發、而同時只有一個 popup(最後者勝), 故需此閘門.
        shouldDeferFeatureClick(screenPoint, myType) {
            let vo = this
            if (!vo.displayOrderByType || !vo.map || !screenPoint) return false
            let myRank = Math.max(FEATURE_TYPES.indexOf(myType), 0)
            let fs = []
            try {
                fs = vo.map.queryRenderedFeatures(screenPoint) || []
            }
            catch (e) {
                return false
            }
            let topRank = 0
            each(fs, (f) => {
                topRank = Math.max(topRank, getFeatureRank(get(f, 'layer.id')))
            })
            return topRank > myRank //同點有更高優先型別 → 讓位
        },

        //叢集設定改變: 點之來源與圖層須整組重建
        redrawPointSets() {
            let t = clearTrackedByPrefix(this.map, 'point-', this.trackedLayerIds, this.trackedSourceIds)
            this.trackedLayerIds = t.layerIds; this.trackedSourceIds = t.sourceIds
            this.renderPointSets()
        },

        // -- 點 --
        changePointSetsDebounce() {
            this.dbcChangePointSets(() => {
                this.changePointSets()
            })
        },
        //六型別 changeXxxSets 共用流程: copyOpt → 結構 diff(omit visible) → 早退時僅同步 visible → normalize → 面板清單 + 繪製。
        //o: { optKey, setsKey, defVisible, clickKey, normalize(sets), stepOnIdle }
        //注意: o.defVisible 須與該型別 normalize 內的 visible 預設值一致(point/polyline/polygon/geojson=true, image/contour=false),
        //兩處不一致會使「visible 同步早退」與「完整 normalize」對缺省 visible 的解讀不同
        processSetsChange(o) {
            let vo = this
            let raw = optReader(vo.opt).read(o.optKey)
            let rows = readSetRows(raw)
            let sets = copyOpt(raw); if (!isarr(sets)) sets = [] //其後之處理皆只動此副本, 不改寫使用端之資料
            if (!vo._setRows) vo._setRows = {} //各型別上次處理時 opt 內各組之紀錄(R28), 與元件內部之各組同索引; 非響應式
            let eff = map(sets, (v) => omit(v, 'visible'))
            //全域 click 函數(opt.xxxSetsClick)不在 eff 內(位於 sets 之外), 須另以參考比對偵測——
            //否則 runtime 只更換 click 函數時會被結構早退擋下, 新函數永不進正規化資料
            if (!vo._effSets) vo._effSets = {} //各型別上次處理之快照, 刻意不進 reactive data: 否則存入時 Vue 走訪全部點位並逐欄掛 getter
            if (!vo._effClickFns) vo._effClickFns = {} //刻意不進 reactive data(僅存函式參考快照)
            let fcNow = o.clickKey ? readClick(vo.opt, o.clickKey) : null
            let clickChanged = o.clickKey ? vo._effClickFns[o.clickKey] !== fcNow : false
            if (!clickChanged && isEqualOpt(vo._effSets[o.optKey] || [], eff)) {
                vo._setRows[o.optKey] = rows
                //結構未變: 僅同步 visible(涵蓋外部直接改 opt.xxxSets[k].visible 的路徑), 有差異才重新套用顯隱
                if (vo.syncSetsVisible(vo[o.setsKey], sets, o.defVisible)) {
                    vo.changeItemsDebounce(); vo.drawSets(o.optKey)
                }
                return
            }
            vo._effSets[o.optKey] = eff
            if (o.clickKey) vo._effClickFns[o.clickKey] = fcNow
            vo[o.setsKey] = o.normalize(sets)
            vo._setRows[o.optKey] = rows
            vo.changeItemsDebounce()
            if (vo.map) {
                if (vo.mapLoaded || vo.lost) vo.drawSets(o.optKey)
                else if (o.stepOnIdle) vo.map.once('idle', () => vo.runStep(o.stepOnIdle)) //地圖依序呼叫同一事件之監聽, 拋錯會使其後者不執行
            }
        },

        changePointSets() {
            let vo = this
            vo.processSetsChange({
                optKey: 'pointSets',
                setsKey: 'pointSets',
                defVisible: true,
                clickKey: 'pointSetsClick',
                stepOnIdle: 'renderPointSets', //點圖層允許 map 尚未 load 完就排程渲染(once idle)
                normalize: (sets) => {
                    let fc = readClick(vo.opt, 'pointSetsClick')
                    let norm = map(sets, (ps, kps) => {
                        let kid = getKid(ps, kps)
                        let fields = getSetFields(ps)
                        let st = readPointSet(ps) //order 與供各點繼承之設定: 判準見 numOpts
                        let vSet = readPointCircle(optReader(null), st) //各鍵皆未給之點所得
                        let draws = []
                        let points = map(fields.points, (v, kpt) => {
                            let p = { id: `pointSet-${kid}-point-${kpt}`, ...(isearr(v) ? { latLng: [v[0], v[1]] } : v) }
                            if (!isestr(p.title)) p.title = ''; if (!isestr(p.msg)) p.msg = ''
                            let draw = readPointDraw(p, st)
                            draws.push(draw)
                            fillPoint(p, draw, st, vSet)
                            p.funSetsClick = fc
                            return p
                        })
                        freezeCoordField(points) //萬點級: 免 Vue 深度 observe(渲染/事件反查/popup 皆唯讀取用)
                        keepPointDraws(points, draws)
                        return { id: `pointSet-${kid}`, ...fields, ...readSetBase(ps, true), order: st.order, lineWidth: st.lineWidth, points, kid, funSetsClick: fc }
                    })
                    //kid 查找表(刻意不進 reactive data): 事件 handler 以 _kid 取「最新」資料。
                    //key 重複時後者覆蓋前者(同 Vue :key 約定)
                    let byKid = {}
                    each(norm, (ps) => {
                        if (byKid[ps.kid] !== undefined) console.warn(`[WMaplibreglVue] pointSets 有重複 key「${ps.kid}」: 各組將共用同一組圖層 id 互相覆蓋, 請保持 key 於陣列內唯一`)
                        byKid[ps.kid] = ps
                    })
                    vo.pointSetsByKid = byKid
                    return norm
                },
            })
        },

        renderPointSets() {
            let vo = this
            //過期清理改於 impl 內以 kid 判斷(索引式 removeStaleSetLayers 會誤刪位移後的組)
            renderPointSetsImpl(vo.map, vo.pointSets, vo.clusterOpts, getTracked(vo), {
                isDrawable: () => !vo.lost, //圖標為非同步載入, 完成時繪圖環境可能已遺失(R29)
                registerIcon: (key, src, w, h) => registerIconImage(vo.map, key, src, w, h),
                //kid 可能含 . 與 -(來自使用者 key), 須用陣列路徑查找, 不可用字串路徑
                getPointData: (kid, kpt) => get(vo, ['pointSetsByKid', kid, 'points', kpt], null),
                getPointSetData: (kid) => get(vo, ['pointSetsByKid', kid], null),
                getDisplayOrderByType: () => vo.displayOrderByType,
                onPointClick: (ptData, psData, p, coords) => {
                    if (isfun(ptData.funSetsClick)) ptData.funSetsClick({ point: ptData, pointSet: psData, pointSets: vo.pointSets })
                    let popAnchor = getPointAnchor('popupAnchor', ptData, psData, p)
                    vo.activePoint = ptData; vo.activePointSet = psData
                    vo.$nextTick(() => {
                        let refInner = vo.$refs.refPointPopupInner; if (!hasPopupSlot(refInner)) return
                        vo.closeAllPopupsIfOnlyone()
                        vo.featurePopup = createDirectionalPopup(vo.map, coords, refInner, vo.popupPosition, 0, { maxWidth: 'none' }, popAnchor)
                        //owner 以組身分(kid)記錄: 索引會因 keyed 重排位移, 面板隱藏之關閉路徑由 closePopupByOwner 轉譯對應
                        vo.featurePopupOwner = `pointSets.k:${p._kid}`
                    })
                },
                onPointEnter: (ptData, psData, p, coords) => {
                    let tipAnchor = getPointAnchor('tooltipAnchor', ptData, psData, p)
                    vo.activePointTooltip = ptData; vo.activePointSetTooltip = psData
                    vo.$nextTick(() => {
                        let refEl = vo.$refs.refPointTooltip; if (!refEl) return
                        let html = refEl.innerHTML.trim(); if (!html) return
                        vo.hideFeatureTooltip()
                        let ct = document.createElement('div'); ct.innerHTML = html
                        vo.featureTooltip = createDirectionalPopup(vo.map, coords, ct, vo.tooltipPosition, 0, { closeButton: false, closeOnClick: false, maxWidth: 'none', className: 'wlv2-tooltip' }, tipAnchor)
                        vo.featureTooltipOwner = `pointSets.k:${p._kid}` //owner 以組身分(kid)記錄, 同 popup
                    })
                },
                onPointLeave: () => {
                    vo.hideFeatureTooltip()
                },
            }, {
                src: uiRes.iconPoint,
                size: [24, 40],
                key: 'point-icon-default',
            })
            vo.scheduleRaiseFeatureLayers()
        },

        // -- 折線 --
        changePolylineSetsDebounce() {
            this.dbcChangePolylineSets(() => {
                this.changePolylineSets()
            })
        },
        changePolylineSets() {
            let vo = this
            vo.processSetsChange({
                optKey: 'polylineSets',
                setsKey: 'polylineSets',
                defVisible: true,
                clickKey: 'polylineSetsClick',
                normalize: (sets) => {
                    let fc = readClick(vo.opt, 'polylineSetsClick')
                    each(sets, (v) => {
                        freezeCoordField(get(v, 'latLngs')) //大量座標: 免 Vue 深度 observe(渲染端唯讀取用)
                    })
                    return map(sets, (v, k) => {
                        let rd = optReader(v)
                        let { order, lineWidth } = readSetNums(v, 3) //判準見 numOpts
                        return {
                            id: `polylineSet-${k}`,
                            ...getSetFields(v),
                            ...readSetBase(v, true),
                            order,
                            lineColor: readText(rd, 'lineColor', 'rgba(0,150,255,1)'),
                            lineWidth,
                            funSetsClick: fc,
                        }
                    })
                },
            })
        },
        renderPolylineSets() {
            let vo = this
            //聚合渲染(單 source + 1 層, id 無數字尾綴): 過期/無可見組之清理由 impl 內自行處理
            renderPolylineSetsImpl(vo.map, vo.polylineSets, getTracked(vo), {
                shouldDeferClick: (pt, type) => vo.shouldDeferFeatureClick(pt, type),
                onPopupClick: (lngLat, fd, type, idx) => vo.showFeaturePopup(lngLat, fd, type, idx),
                onTooltipEnter: (lngLat, fd, type, idx) => vo.showFeatureTooltip(lngLat, fd, type, idx),
                onTooltipLeave: () => vo.hideFeatureTooltip(),
            })
            vo.scheduleRaiseFeatureLayers()
        },

        // -- 多邊形 --
        changePolygonSetsDebounce() {
            this.dbcChangePolygonSets(() => {
                this.changePolygonSets()
            })
        },
        changePolygonSets() {
            let vo = this
            vo.processSetsChange({
                optKey: 'polygonSets',
                setsKey: 'polygonSets',
                defVisible: true,
                clickKey: 'polygonSetsClick',
                normalize: (sets) => {
                    let fc = readClick(vo.opt, 'polygonSetsClick')
                    //註: polygonSets.latLngs 不凍結, 回呼與插槽所得者維持可改寫; 繪製與中心計算用 readLatLngs 轉換後之新陣列, 不改寫此處之座標
                    return map(sets, (v, k) => {
                        let rd = optReader(v)
                        let { order, lineWidth } = readSetNums(v, 3) //判準見 numOpts
                        return {
                            id: `polygonSet-${k}`,
                            ...getSetFields(v),
                            ...readSetBase(v, true),
                            order,
                            lineColor: readText(rd, 'lineColor', 'rgba(0,150,255,1)'),
                            lineWidth,
                            fillColor: readText(rd, 'fillColor', 'rgba(0,150,255,0.25)'),
                            funSetsClick: fc,
                        }
                    })
                },
            })
        },
        renderPolygonSets() {
            let vo = this
            //聚合渲染(單 source + 2 層, id 無數字尾綴): 過期/無可見組之清理由 impl 內自行處理
            renderPolygonSetsImpl(vo.map, vo.polygonSets, getTracked(vo), {
                shouldDeferClick: (pt, type) => vo.shouldDeferFeatureClick(pt, type),
                onPopupClick: (lngLat, fd, type, idx) => vo.showFeaturePopup(lngLat, fd, type, idx),
                onTooltipEnter: (lngLat, fd, type, idx) => vo.showFeatureTooltip(lngLat, fd, type, idx),
                onTooltipLeave: () => vo.hideFeatureTooltip(),
            })
            vo.scheduleRaiseFeatureLayers()
        },

        // -- GeoJSON --
        changeGeojsonSetsDebounce() {
            this.dbcChangeGeojsonSets(() => {
                this.changeGeojsonSets()
            })
        },
        changeGeojsonSets() {
            let vo = this
            vo.processSetsChange({
                optKey: 'geojsonSets',
                setsKey: 'geojsonSets',
                defVisible: true,
                clickKey: 'geojsonSetsClick',
                normalize: (sets) => {
                    let fc = readClick(vo.opt, 'geojsonSetsClick')
                    return map(sets, (v, k) => {
                        let rd = optReader(v)
                        let { order, lineWidth } = readSetNums(v, 3) //判準見 numOpts
                        return {
                            id: `geojsonSet-${k}`,
                            ...getSetFields(v),
                            ...readSetBase(v, true),
                            order,
                            lineColor: readText(rd, 'lineColor', 'rgba(0,150,255,1)'),
                            lineWidth,
                            fillColor: readText(rd, 'fillColor', 'rgba(0,150,255,0.25)'),
                            funSetsClick: fc,
                        }
                    })
                },
            })
        },
        renderGeojsonSets() {
            let vo = this
            //聚合渲染(3 source + 4 層, id 無數字尾綴): 過期/無可見組之清理由 impl 內自行處理
            renderGeojsonSetsImpl(vo.map, vo.geojsonSets, getTracked(vo), {
                shouldDeferClick: (pt, type) => vo.shouldDeferFeatureClick(pt, type),
                onPopupClick: (lngLat, fd, type, idx) => vo.showFeaturePopup(lngLat, fd, type, idx),
                onTooltipEnter: (lngLat, fd, type, idx) => vo.showFeatureTooltip(lngLat, fd, type, idx),
                onTooltipLeave: () => vo.hideFeatureTooltip(),
            })
            vo.scheduleRaiseFeatureLayers()
        },

        // -- 影像 --
        changeImageSetsDebounce() {
            this.dbcChangeImageSets(() => {
                this.changeImageSets()
            })
        },
        changeImageSets() {
            let vo = this
            vo.processSetsChange({
                optKey: 'imageSets',
                setsKey: 'imageSets',
                defVisible: false,
                normalize: (sets) => {
                    let seenKid = {}
                    return map(sets, (im, k) => {
                        let kid = getKid(im, k) //給 key 者位移時未變更組零觸碰, 不重載圖片
                        if (seenKid[kid]) console.warn(`[WMaplibreglVue] imageSets 有重複 key「${kid}」: 各組將共用同一組圖層 id 互相覆蓋, 請保持 key 於陣列內唯一`)
                        seenKid[kid] = true
                        //readImageSetNums: order; opacity 有效者夾限 0~1、其餘為 1
                        return { id: `imageSet-${kid}`, ...getSetFields(im), ...readSetBase(im, false), ...readImageSetNums(im), kid }
                    })
                },
            })
        },
        renderImageSets() {
            let vo = this
            //kid 識別 + 逐組差異跳過: 過期/隱藏組之清理由 impl 內處理
            renderImageSetsImpl(vo.map, vo.imageSets, getTracked(vo), {
                getDisplayOrderByType: () => vo.displayOrderByType,
            })
            vo.scheduleRaiseFeatureLayers()
        },

        // -- 等值線 --
        changeContourSetsDebounce() {
            this.dbcChangeContourSets(() => {
                this.changeContourSets()
            })
        },
        changeContourSets() {
            let vo = this
            vo.processSetsChange({
                optKey: 'contourSets',
                setsKey: 'contourSets',
                defVisible: false,
                clickKey: 'contourSetsClick',
                normalize: (sets) => vo.normalizeContourSets(sets),
            })
        },
        normalizeContourSets(contourSets) {
            let vo = this
            let funSetsClick = readClick(vo.opt, 'contourSetsClick')
            return map(contourSets, (contourSet, kcontourSet) => {
                let rd = optReader(contourSet)
                let gradient = rd.read('gradient')
                if (gradient !== undefined && gradient !== null && readGradient(contourSet) === null) console.warn(`[WMaplibreglVue] contourSets[${kcontourSet}].gradient 無法解析, 改用預設色階`)
                let lineColor = readText(rd, 'lineColor', '')
                return {
                    id: `contourSet-${kcontourSet}`,
                    ...getSetFields(contourSet),
                    ...readSetBase(contourSet, false),
                    ...readContourNums(contourSet), //order、lineWidth、fillOpacity、lineWidthHover、fillOpacityHover、legendNumDig
                    lineColor,
                    lineColorHover: readText(rd, 'lineColorHover', lineColor),
                    changeStyleWhenHover: rd('changeStyleWhenHover', true, isbol, 'a boolean'),
                    legendTextFormater: rd('legendTextFormater', null, isfun, 'a function'),
                    legendTextExtra: rd('legendTextExtra', null, isfun, 'a function'),
                    legend: [],
                    funSetsClick,
                }
            })
        },
        renderContourSets() {
            let vo = this
            //聚合渲染(單 source + 2 層, id 無數字尾綴): 過期/無可見組之清理由 impl 內自行處理
            renderContourSetsImpl(vo.map, vo.contourSets, getTracked(vo), {
                shouldDeferClick: (pt, type) => vo.shouldDeferFeatureClick(pt, type),
                onContourClick: (e, ps, kps, cs, kcs, contourSets) => {
                    let msg = {
                        ev: e,
                        lat: e.lngLat.lat,
                        lng: e.lngLat.lng,
                        latLngs: ps.latLngs,
                        polygonSet: ps,
                        kpolygonSet: kps,
                        contourSet: cs,
                        kcontourSet: kcs,
                        contourSets,
                    }
                    if (isfun(cs.funSetsClick)) cs.funSetsClick(msg)
                    vo.activeContourSet = cs
                    vo.$nextTick(() => {
                        let el = vo.$refs.refContourPopupInner; if (!hasPopupSlot(el)) return
                        vo.closeAllPopupsIfOnlyone()
                        vo.featurePopup = createDirectionalPopup(vo.map, e.lngLat, el, vo.popupPosition, 5, { maxWidth: 'none' })
                        vo.featurePopupOwner = `contourSets.${kcs}`
                    })
                },
                onContourEnter: (e, cs, kcs) => {
                    vo.activeContourSetTooltip = cs
                    vo.$nextTick(() => {
                        let el = vo.$refs.refContourTooltip; if (!el) return
                        let html = el.innerHTML.trim(); if (!html) return
                        vo.hideFeatureTooltip()
                        let container = document.createElement('div'); container.innerHTML = html
                        vo.featureTooltip = createDirectionalPopup(vo.map, e.lngLat, container, vo.tooltipPosition, 10, { closeButton: false, closeOnClick: false, maxWidth: 'none', className: 'wlv2-tooltip' })
                        vo.featureTooltipOwner = `contourSets.${kcs}`
                    })
                },
                onContourLeave: () => {
                    vo.hideFeatureTooltip()
                },
            })
            vo.scheduleRaiseFeatureLayers()
        },

        // ===== 圖層顯隱 =====

        countVisible(arr) {
            return countVisible(arr)
        },

        changeItemsDebounce() {
            if (this.destroyed) return //資料處理途中被銷毀(使用端之存取器、等值線之函數)者不再排入
            this.dbcChangeItems(() => {
                this.changeItems()
            })
        },
        changeItems() {
            let rows = { ...this._setRows }
            //沒有引擎者模型不顯示, 勾選不會有作用, 故不列; 引擎已建立者, 其後由設定移除仍顯示, 故照列
            let modelSets = !this.modelLayer && readModelEngine(this.opt) === null ? [] : this.modelSets
            this.items = buildItemsList(this.imageSets, this.pointSets, this.polylineSets, this.polygonSets, this.geojsonSets, this.contourSets, modelSets)
            each(this.items, (v) => {
                itemRows.set(v, rows)
            })
        },

        //同步 opt 端 visible 到已正規化資料並回傳是否有變更。
        //各 changeXxxSets 的結構 diff 刻意 omit visible(避免面板寫回時雙重渲染),
        //外部「直接改 opt.xxxSets[k].visible」會走到 eff 相等的早退路徑, 故以此另行同步使其生效
        syncSetsVisible(normSets, rawSets, defVisible) {
            let changed = false
            each(normSets, (v, k) => {
                if (!isPlainObj(rawSets[k])) return //類別實例之 visible 不讀取, 顯隱只由面板與 modifyItemsVisible 決定; 不略過者面板之切換會被還原為預設
                let { visible: b } = readSetBase(rawSets[k], defVisible)
                if (v.visible !== b) {
                    v.visible = b; changed = true
                }
            })
            return changed
        },

        //將顯隱寫回 opt: 目標欄位可能原不存在(使用者未宣告 visible), 直接賦值不具響應性,
        //父層對 opt.xxxSets[i].visible 的 watcher/template 會收不到通知, 故用 $set(與 syncBaseMapsToOpt 同慣例)
        setOptVisibleReactive(updatePath, b) {
            let vo = this
            let [optKey, k] = updatePath.split('.') //如 'pointSets.0.visible'
            let owner = readOptItem(optReader(vo.opt).read(optKey), k)
            if (isobj(owner)) writeOpt(owner, 'visible', b, vo.$set)
        },
        //僅重繪指定型別: 顯隱切換不需整批重跑六型別 renderer(重型別如 contour 之 calcContours
        //不應被無關切換觸發); 與「外部直改 opt.xxxSets[k].visible」路徑僅 render 自身型別的行為一致
        renderSetsByType(t) {
            let vo = this
            let m = {
                imageSets: () => vo.renderImageSets(),
                pointSets: () => vo.renderPointSets(),
                polylineSets: () => vo.renderPolylineSets(),
                polygonSets: () => vo.renderPolygonSets(),
                geojsonSets: () => vo.renderGeojsonSets(),
                contourSets: () => vo.renderContourSets(),
                modelSets: () => vo.renderModelSets(),
            }
            if (isfun(m[t])) m[t]()
        },
        //資料變更後重繪一型; 地圖未載入者由其 load 事件全部套用, 繪圖環境遺失期間者於恢復後補做
        drawSets(t) {
            let vo = this
            if (vo.map && vo.mapLoaded) vo.renderSetsByType(t)
            else if (vo.lost) vo.lost.todo[t] = true
        },

        // -- 三維模型(R33) --
        changeModelSetsDebounce() {
            this.dbcChangeModelSets(() => {
                this.changeModelSets()
            })
        },
        changeModelSets() {
            let vo = this
            let msgs = []
            let sets = readModelSets(vo.opt, (msg) => msgs.push(msg))
            if (!isEqual(msgs, vo.modelMsgs)) each(msgs, (msg) => console.warn(msg)) //面板每點一次即重讀清單, 內容相同者不重複說明
            vo.modelMsgs = msgs
            vo._setRows = { ...vo._setRows, modelSets: readSetRows(optReader(vo.opt).read('modelSets'), 'modelSets') } //各組之紀錄(R28), 含略過之組, 與 opt 同索引
            let engine = readModelEngine(vo.opt)
            if (engine === vo.modelEngineNow && isEqualOpt(vo.modelSets, sets)) return
            vo.modelEngineNow = engine
            vo.modelSets = sets
            vo.changeItemsDebounce()
            vo.drawSets('modelSets')
        },
        renderModelSets() {
            let vo = this
            if (!vo.modelLayer) {
                if (!isearr(vo.modelSets)) return
                let fun = readModelEngine(vo.opt)
                if (fun === vo.modelEngineBad) return //同一函數已不能用者不再試, 只說明一次
                vo.modelEngineBad = fun //非響應式
                if (fun === null) {
                    console.warn('[WMaplibreglVue] opt.modelSets 須另給 opt.modelEngine(獨立檔案 w-maplibregl-vue-model), 模型不顯示')
                    return
                }
                let layer = null
                try {
                    //插入位置由元件給入: 圖層之次序只由 layerOrder.mjs 認定, 引擎不另存一份
                    layer = fun(vo.map, { findPlace: findModelPlace, onError: (msg) => console.warn(`[WMaplibreglVue] ${msg}`) })
                    if (!isfun(get(layer, 'setSets')) || !isfun(get(layer, 'dispose'))) throw new Error('invalid engine')
                }
                catch (err) {
                    console.error('[WMaplibreglVue] opt.modelEngine 不能使用, 模型不顯示:', err)
                    return
                }
                if (vo.destroyed) return layer.dispose() //使用端之函數於其間銷毀元件
                vo.modelLayer = layer //非響應式
            }
            vo.modelLayer.setSets(vo.modelSets)
        },
        //點擊模型: 模型在向量圖徵之下, 同一點有向量圖徵者由圖徵處理
        clickModel(e) {
            let vo = this
            let fun = vo.modelLayer ? readClick(vo.opt, 'modelSetsClick') : null
            if (fun === null) return
            let r = vo.pickModel(e.point)
            if (r === null || vo.map.queryRenderedFeatures(e.point).some((f) => getFeatureRank(f.layer.id) > 0)) return
            fun({ ev: e, ...r })
        },
        /**
         * 取得畫面上一點所見之模型部位
         *
         * @memberof WMaplibreglVue
         * @param {Object} point 輸入畫面位置物件，含x、y，單位px，原點為地圖左上角，例如maplibre事件之point
         * @returns {Object|null} 回傳物件，含modelSet({ key, title })、kmodelSet(於opt.modelSets之索引)、part(部位之key)、point(模型座標[x,y,z]，單位公尺，未含scaleZ與lift)，該處沒有模型者回傳null
         */
        pickModel(point) {
            let vo = this
            let r = vo.modelLayer ? vo.modelLayer.pick(point) : null
            if (!r) return null
            let { k, key, title } = vo.modelSets.find((v) => v.id === r.id)
            return { modelSet: { key, title }, kmodelSet: k, part: r.part, point: r.point }
        },

        //圖層面板之操作與 modifyItemsVisible, 執行前皆須呼叫(R28): 使用端已改清單而元件尚未處理者(監看或防抖未到), 先以同一處理路徑處理完,
        //操作即以現行清單為準, 其後之處理到來時已無差異而不重做。只比對各組本身與面板所列之欄位, 清單未改者不複製圖徵資料
        flushOptSets() {
            let vo = this
            each(SETS_KEYS, (t) => {
                if (isSetRowsChanged(optReader(vo.opt).read(t), get(vo._setRows, t), t)) vo.runStep(dataWatchs[t].replace('Debounce', ''))
            })
            vo.changeItems()
        },

        //改數組之顯隱: rows 為 items 之列(已為現行清單), getVisible(列, 索引)回傳非布林者該組不變。
        //逐組以使用端之物件本身寫回, 不以索引: getVisible 為使用端之函數, 其內可能又改了清單, 已移除者不寫(不復活)
        changeItemsVisible(rows, getVisible) {
            let vo = this
            let owners = map(rows, (v) => {
                let [t, k] = v.updatePath.split('.')
                return { t, k: Number(k), owner: vo._setRows[t][k].owner }
            })
            //元件內部之一組: 三維模型已略過無效之組, 以其於 opt 之索引 k 找; 其餘與 opt 同索引
            let findSet = (t, n) => (t === 'modelSets' ? vo.modelSets.find((v) => v.k === n) : vo[t][n])
            let types = {} //顯隱有變更之型別: 僅重繪此等型別
            try {
                each(rows, (v, i) => {
                    let b = getVisible(v, i)
                    let { t, k, owner } = owners[i]
                    let at = findOptSet(optReader(vo.opt).read(t), k, owner) //於使用端清單之現行索引
                    let n = findSetRow(vo._setRows[t], k, owner) //於上次處理時之索引
                    let set = findSet(t, n)
                    if (!isbol(b) || at < 0 || !set) return
                    vo.setOptVisibleReactive(`${t}.${at}.visible`, b)
                    vo._setRows[t][n].visible = optReader(owner).read('visible') //自己所寫者不視為使用端之更改
                    let cur = set.visible //不取 v.visible: getVisible 內可能又改過顯隱並已重繪
                    if (!b && cur) vo.closePopupByOwner(`${t}.${n}`)
                    if (cur !== b) types[t] = true
                    set.visible = b
                })
            }
            finally {
                each(types, (b, t) => vo.drawSets(t))
                vo.flushOptSets()
            }
        },

        //點圖層面板之第 i 列; ev 為該核取方塊之 change 事件, seen 為畫面上該列之物件(未給者取現行之第 i 列)。
        //畫面之更新晚於 items, items 之更新又晚於各組之處理, 故所點者一律以該列產生時之紀錄認定, 不以列號
        toggleItemVisible(i, ev, seen = this.items[i]) {
            let vo = this
            if (!itemRows.has(seen) || vo.destroyed) return
            let [t, k] = seen.updatePath.split('.')
            let olds = itemRows.get(seen)[t]
            vo.flushOptSets()
            let path = `${t}.${findClickedRow(olds, vo._setRows[t], Number(k))}.visible`
            vo.changeItemsVisible(vo.items.filter((v) => v.updatePath === path), () => !seen.visible)
            //瀏覽器已切換所點之方塊, 而該列其後可能改為另一組; Vue 只在該列之值改變時才寫入, 故另行對齊
            let el = get(ev, 'target', null)
            if (el) {
                vo.$nextTick(() => {
                    el.checked = get(vo.items, [i, 'visible'], false)
                })
            }
        },

        // ===== Popup / Tooltip =====

        recheckPopupDirections() {
            let vo = this; if (!vo.map) return
            if (vo._popupResizing) return //拖曳 resize 中暫停翻轉, 避免重建摧毀拖曳 handler
            let fp = recheckSinglePopupDir(vo.map, vo.featurePopup); if (fp !== vo.featurePopup) vo.featurePopup = fp
            let ft = recheckSinglePopupDir(vo.map, vo.featureTooltip); if (ft !== vo.featureTooltip) vo.featureTooltip = ft
        },

        //resize 拖曳開始/結束: 暫停/恢復翻轉; 結束後補正一次方向
        onPopupResizingChange(v) {
            let vo = this
            vo._popupResizing = v
            if (!v && vo.map) vo.recheckPopupDirections()
        },

        showFeaturePopup(lngLat, featureData, type, setIndex) {
            let vo = this
            if (type === 'polyline') vo.activePolylineSet = featureData
            else if (type === 'polygon') vo.activePolygonSet = featureData
            else if (type === 'geojson') vo.activeGeojsonSet = featureData
            vo.$nextTick(() => {
                let refName = type === 'polyline' ? 'refPolylinePopupInner' : type === 'polygon' ? 'refPolygonPopupInner' : 'refGeojsonPopupInner'
                let el = vo.$refs[refName]; if (!hasPopupSlot(el)) return
                vo.closeAllPopupsIfOnlyone()
                vo.featurePopup = createDirectionalPopup(vo.map, lngLat, el, vo.popupPosition, 5, { maxWidth: 'none' })
                vo.featurePopupOwner = `${type}Sets.${setIndex}`
            })
        },

        showFeatureTooltip(lngLat, featureData, type, setIndex) {
            let vo = this
            if (type === 'polyline') vo.activePolylineSetTooltip = featureData
            else if (type === 'polygon') vo.activePolygonSetTooltip = featureData
            else if (type === 'geojson') vo.activeGeojsonSetTooltip = featureData
            vo.$nextTick(() => {
                let refName = type === 'polyline' ? 'refPolylineTooltip' : type === 'polygon' ? 'refPolygonTooltip' : 'refGeojsonTooltip'
                let el = vo.$refs[refName]; if (!el) return
                let html = el.innerHTML.trim(); if (!html) return
                vo.hideFeatureTooltip()
                let container = document.createElement('div'); container.innerHTML = html
                vo.featureTooltip = createDirectionalPopup(vo.map, lngLat, container, vo.tooltipPosition, 10, { closeButton: false, closeOnClick: false, maxWidth: 'none', className: 'wlv2-tooltip' })
                vo.featureTooltipOwner = `${type}Sets.${setIndex}`
            })
        },

        hideFeatureTooltip() {
            if (this.featureTooltip) {
                this.featureTooltip.remove(); this.featureTooltip = null
            }
            this.featureTooltipOwner = ''
        },

        closePopup() {
            let vo = this
            if (vo.featurePopup) {
                vo.featurePopup.remove(); vo.featurePopup = null
            }
            vo.featurePopupOwner = ''
            vo.hideFeatureTooltip()
        },

        closePopupByOwner(setKey) {
            let vo = this
            //pointSets 之 owner 以 kid 記錄(索引因 keyed 重排會位移): 面板路徑傳入的「pointSets.<idx>」先轉譯為 kid 形式
            if (String(setKey).indexOf('pointSets.') === 0) {
                let idx = parseInt(String(setKey).slice('pointSets.'.length), 10)
                let kid = get(vo, ['pointSets', idx, 'kid'], null)
                if (isestr(kid)) setKey = `pointSets.k:${kid}`
            }
            if (vo.featurePopup && vo.featurePopupOwner === setKey) {
                vo.featurePopup.remove(); vo.featurePopup = null; vo.featurePopupOwner = ''
            }
            if (vo.featureTooltip && vo.featureTooltipOwner === setKey) {
                vo.featureTooltip.remove(); vo.featureTooltip = null; vo.featureTooltipOwner = ''
            }
        },

        closeAllPopupsIfOnlyone() {
            let vo = this
            // 任一時刻僅一個 featurePopup, 開新的前一律先關舊的:
            // featurePopup 為單例變數, 若不關舊的就覆寫參考會造成舊 popup 殘留;
            // 且承載活 slot 元素時, 開新 popup 會把活元素自舊 popup 搬走 → 舊 popup 變空
            if (vo.featurePopup) {
                vo.featurePopup.remove(); vo.featurePopup = null
            }
            vo.featurePopupOwner = ''
        },

        // ===== 公開方法 =====

        /**
         * 取得maplibre之地圖物件, 可呼叫其全部方法; 僅panTo改為[緯度,經度]順序:
         * panTo(latLng, options)之latLng為陣列者依[緯度,經度]判定, 無效即拋錯而不移動(錯誤訊息同本元件之panTo); 非陣列者(如LngLat物件)原樣交給maplibre
         *
         * @returns {Object|null} 回傳地圖物件, 地圖尚未建立者為null
         */
        getMapObject() {
            return _getMapObject(this.map)
        },

        /**
         * 連續調整疊加層透明度(如拖曳滑桿)期間之預覽: 以名稱定位, 只改地圖上該疊加層之繪製屬性,
         * 不回寫opt、不改元件內部baseMaps、不重繪面板, 可逐幀呼叫(每次僅對地圖設一次paint屬性)。
         * 使用情境: 拖曳中(input事件)呼叫本方法使地圖即時跟著變, 放開時(change事件)再以setOverlayOpacity(idx, val)或更新opt.panelBaseMaps.baseMaps[i].opacity提交完整狀態。
         * 預覽是暫態: 未提交而底圖因opt變更被增量更新或重套時, 圖層回到已提交值; 面板滑桿與百分比在提交前仍顯示已提交值。
         *
         * @param {String} name 輸入疊加層名稱(baseMaps[i].name), 須為非空字串, 嚴格比對(不去空白、區分大小寫)
         * @param {Number|String} val 輸入透明度, 須為0~1之有效數字(數字或數字字串, 如0.3、'0.3'); NaN、Infinity、'abc'、''、null、布林等非有效數字, 或超出0~1(如1.5、-0.2)皆回傳false且不改繪製(不夾限)
         * @returns {Boolean} 回傳是否已套用: true為已套用至地圖; false為未套用(不拋錯)——地圖尚未載入、WebGL繪圖環境遺失期間、查無名稱、名稱對到多個條目(同名疊加層, 或疊加層與底圖同名, 不擇一)、名稱對到底圖(colorShade非空字串)、type為'style'、圖層尚未加入(如url無效被略過)、val無效或超出0~1
         */
        previewOverlayOpacity(name, val) {
            if (!this.map || !this.mapLoaded) return false //地圖尚未載入(圖層尚未加入)
            this.flushOptBaseMaps()
            return _previewOverlayOpacity(this.map, get(this, 'panelBaseMaps.baseMaps', []), name, val)
        },

        /**
         * 平移地圖使座標移到畫面中央, 可依比率讓開被面板遮住之範圍; 地圖尚未建立者不動作, 亦不檢查座標
         *
         * @param {Array} latLng 輸入座標陣列[緯度,經度], 須皆為有效數字(數字或數字字串)且緯度在±90內, 經度不限範圍, 無效即拋錯而不移動地圖
         * @param {Object} [opt={}] 輸入設定物件, 預設{}
         * @param {Number} [opt.ratioHorizontal] 輸入畫面左側讓開之寬度比率(如0.3), 座標改置於其餘部分之中央, 無效視為未給(不偏移)
         * @param {Number} [opt.ratioVertical] 輸入畫面上方讓開之高度比率, 座標改置於其餘部分之中央, 偏移後之中心緯度限於±90, 無效視為未給(不偏移)
         * @param {Function} [opt.funLatLng] 輸入決定地圖中心之函數, 引數為(latLng, { bds, lngRange, latRange, lngMin, lngMax, latMin, latMax, ratioHorizontal, ratioVertical, latLngNew }):
         *   latLng為所給座標(已轉為數字), bds為目前視野(maplibre之LngLatBounds), lngRange與latRange為視野之經緯度範圍, lngMin等四至為以latLng為中心之視野, latLngNew為依比率偏移後之中心;
         *   須回傳地圖中心[緯度,經度], 給法同latLng, 無效(含沒有回傳)即拋錯而不移動地圖
         * @throws {Error} 座標或funLatLng之回傳值無效時拋出 'invalid latLng: must be an array of a latitude between -90 and 90 and a longitude'
         */
        panTo(latLng, opt = {}) {
            let vo = this
            let latLngNew = calcPanToCenter(vo.map, latLng, opt); if (!latLngNew) return
            vo.map.panTo([latLngNew[1], latLngNew[0]])
        },
        /**
         * 平移地圖使座標移到畫面中央, 同panTo而不偏移
         *
         * @param {Array} ll 輸入座標陣列[緯度,經度], 給法與無效時之拋錯同panTo
         */
        centerTo(ll) {
            this.panTo(ll)
        },

        /**
         * 開啟一個點之popup, 內容為插槽point-popup; 沒有插槽內容者顯示該點之title與msg, 照原文顯示(不解析HTML), 同依opt.popupResize調整大小
         *
         * @param {Object} obj 輸入物件, 其point為點物件: latLng為popup位置[緯度,經度], 須皆為有效數字(數字或數字字串)且緯度在±90內; id與opt.pointSets內之點相同者, 顯示該點之資料, 其餘(含未給id或為空字串)顯示所給之點
         * @returns {Array|null} 回傳popup位置[緯度,經度], 皆為數字; 沒有point或座標無效者為null, 不開啟popup亦不拋錯
         */
        popupPoint(obj) {
            let vo = this
            let point = copyOpt(get(obj, 'point', null)); if (!isobj(point)) return null //不在清單之點會成為響應式資料, 故取副本
            let ll = readLatLng(get(point, 'latLng', null)); if (ll === null) return null
            let targetId = get(point, 'id', '')
            let { foundPt, foundPs, foundPsIndex } = findPointById(vo.pointSets, targetId)
            let ptData = foundPt || point; let psData = foundPs || {}
            let rd = optReader(ptData)
            let ptype = readPointType(rd, readPointSet(psData).type)
            let radius = foundPt ? ptData.radius : readPointNum(rd, 'radius', 10) //清單內之點已正規化; 不在清單之點為呼叫端所給, 另行判定
            vo.activePoint = ptData; vo.activePointSet = psData
            vo.popupText = readPopupText(ptData)
            vo.$nextTick(() => {
                let content = getPopupContent(vo, 'refPointPopupInner')
                vo.closeAllPopupsIfOnlyone()
                let popGap = ptype === 'circle' ? radius : 5
                vo.featurePopup = createDirectionalPopup(vo.map, [ll[1], ll[0]], content, vo.popupPosition, popGap, { maxWidth: 'none' })
                //owner 以組身分(kid)記錄(同 onPointClick): 索引因 keyed 重排會位移
                vo.featurePopupOwner = foundPsIndex >= 0 ? `pointSets.k:${get(vo, ['pointSets', foundPsIndex, 'kid'], foundPsIndex)}` : ''
            })
            return ll
        },

        /**
         * 開啟一個折線集合或多邊形集合之popup, 位置為折線之中間頂點或多邊形之形心
         * 內容為插槽polyline-popup或polygon-popup; 沒有插槽內容者顯示該集合之title與msg, 給法同popupPoint
         *
         * @param {String} id 輸入圖徵識別字串, 為'polylineSet-<i>'或'polygonSet-<i>', i為該集合於opt內之索引
         * @returns {Array|null} 回傳popup位置[緯度,經度], 皆為數字; 查無該集合、其座標無效或沒有座標者為null, 不開啟popup亦不拋錯
         */
        popupFeatureById(id) {
            let vo = this
            let resolved = resolveFeatureById(id, vo.polylineSets, vo.polygonSets); if (!resolved) return null
            let { center, featureData, ownerPath, type } = resolved
            if (type === 'polyline') vo.activePolylineSet = featureData
            else if (type === 'polygon') vo.activePolygonSet = featureData
            vo.popupText = readPopupText(featureData)
            vo.$nextTick(() => {
                let content = getPopupContent(vo, type === 'polyline' ? 'refPolylinePopupInner' : 'refPolygonPopupInner')
                vo.closeAllPopupsIfOnlyone()
                vo.featurePopup = createDirectionalPopup(vo.map, [center[1], center[0]], content, vo.popupPosition, 5, { maxWidth: 'none' })
                vo.featurePopupOwner = ownerPath
            })
            return center
        },

        /**
         * 逐一決定圖層面板所列各組(六型圖徵清單之全部組, 與可顯示之三維模型)之顯隱, 並寫回opt各組之visible
         * 以呼叫當下opt之清單為準: 同一輪內先增刪或換掉清單再呼叫者亦然
         *
         * @param {Function} fun 輸入決定顯隱之函數, 逐組呼叫fun(v, k): v為{ name: 標題, msg: 說明, order, visible: 目前是否顯示, updatePath: 該組於opt之路徑, 如'pointSets.0.visible' }, k為面板之列序;
         *   須回傳布林值, true為顯示、false為隱藏; 回傳其他值(含沒有回傳)者該組不變, 每個元件警告一次。非函數者不動作
         */
        modifyItemsVisible(fun) {
            let vo = this; if (!isfun(fun) || vo.destroyed) return
            vo.flushOptSets()
            vo.changeItemsVisible(vo.items, (v, k) => {
                let b = fun(v, k)
                if (!isbol(b) && !vo.isBadVisible) {
                    vo.isBadVisible = true //非響應式
                    console.warn('[WMaplibreglVue] invalid return value of the function given to modifyItemsVisible: must be a boolean, the item is not changed')
                }
                return b
            })
        },
    },
}
</script>

<style scoped>
/* 四角容器：flex column 自動堆疊，不重疊 */
.clsCorner { position:absolute; z-index:10; display:flex; flex-direction:column; gap:8px; pointer-events:none; }
.clsCorner > * { pointer-events:auto; }
.clsCorner-topleft { top:10px; left:10px; align-items:flex-start; }
.clsCorner-topright { top:10px; right:10px; align-items:flex-end; }
.clsCorner-bottomleft { bottom:10px; left:10px; align-items:flex-start; }
.clsCorner-bottomright { bottom:10px; right:10px; align-items:flex-end; }

.clsPanel { display:flex; flex-direction:column; padding:3px 8px; box-shadow:0 0 15px rgba(0,0,0,0.2); border-radius:5px; font-size:0.8rem; font-family:'Microsoft JhengHei','Avenir','Helvetica'; }

/* 地圖建立失敗之說明 */
.clsMapError { position:absolute; top:0; right:0; bottom:0; left:0; box-sizing:border-box; padding:16px; display:flex; align-items:center; justify-content:center; text-align:center; }

/* 橫排之地圖資訊區所在之列(上或下): 左右兩角同處一彈性容器, 另一角先占其寬, 橫排區塊於剩餘之寬度內折行, 剩餘寬度放不下一個項目者改為自成一列, 不蓋住另一角之面板; 另一列之兩角不變.
   容器與圖台同大且不攔滑鼠; 底部資訊列不參與排列 */
.clsFit { position:absolute; top:0; right:0; bottom:0; left:0; box-sizing:border-box; padding:10px; display:flex; flex-wrap:wrap; gap:8px; pointer-events:none; }
.clsFit > :not(.clsCorner) { display:contents; pointer-events:auto; }
.clsFit-top { align-items:flex-start; align-content:flex-start; }
.clsFit-bottom { align-items:flex-end; align-content:flex-end; }
.clsFit-top > .clsCorner-topleft, .clsFit-top > .clsCorner-topright, .clsFit-bottom > .clsCorner-bottomleft, .clsFit-bottom > .clsCorner-bottomright { position:relative; top:auto; right:auto; bottom:auto; left:auto; flex:none; }
.clsFit-top > .clsCorner-topright, .clsFit-bottom > .clsCorner-bottomright { margin-left:auto; }
.clsFit > .clsCorner-bar { flex:1 1 calc(5.7rem + 28px); min-width:0; }

/* 橫排之地圖資訊區: 各項目左側之分隔線以內層左移 1px 藏去每列之首條, 折行後亦然; 數值以最長之字數留寬(數字等寬), 位數或正負號改變時不折行、不位移; 一項仍放不下時標注與數值分為兩列 */
.clsLabelsBar { display:flex; box-sizing:border-box; max-width:100%; padding:8px 0; overflow:hidden; border:1px solid var(--wml-line); border-radius:10px; font-size:0.8rem; line-height:16px; font-family:'Microsoft JhengHei','Avenir','Helvetica'; font-variant-numeric:tabular-nums; }
.clsLabelsBarItems { flex:0 1 auto; min-width:0; display:flex; flex-wrap:wrap; row-gap:6px; margin-left:-1px; overflow:auto; }
.clsLabelsBarItem { flex:0 1 auto; padding:0 13px; border-left:1px solid var(--wml-line); }
.clsLabelsBarName { margin-right:4px; color:var(--wml-text2); font-size:0.7rem; }
.clsLabelsBarValue { display:inline-block; white-space:nowrap; }
.clsLabelsBarValue-lng { min-width:12ch; }
.clsLabelsBarValue-lat { min-width:11ch; }
.clsLabelsBarValue-zoom { min-width:var(--wml-zoomw, 8ch); }

/* 自訂縮放按鈕 */
.clsZoomBtn { width:30px; height:30px; border:none; background:var(--wmz-bg); color:var(--wmz-icon); cursor:pointer; font-size:1.2rem; font-weight:bold; display:flex; align-items:center; justify-content:center; }
.clsZoomBtn:hover { background:var(--wmz-bg-hover); color:var(--wmz-icon-hover); }

/* 比例尺 */
.clsScale { padding:2px 6px; font-size:0.7rem; border-radius:3px; }

::v-deep .maplibregl-popup-content { padding:0; border-radius:5px; }
/* 放大 popup 關閉按鈕（maplibre 預設過小不好點） */
::v-deep .maplibregl-popup-close-button {
    width:26px; height:26px; padding:0;
    font-size:22px; line-height:24px;
    border-radius:0 5px 0 5px;
}
::v-deep .maplibregl-popup-close-button:hover { background-color:rgba(0,0,0,0.08); }
/* tooltip 樣式：移除關閉按鈕 padding 並加上陰影，pointer-events:none 避免遮擋 canvas 事件造成閃爍 */
::v-deep .wlv2-tooltip { pointer-events: none; }
::v-deep .wlv2-tooltip .maplibregl-popup-content { padding:0; border-radius:5px; box-shadow:0 2px 8px rgba(0,0,0,0.25); }
/* 隱藏 maplibre 預設 control 容器; 右下角只放行元件自身之來源標示(建圖時最先加入, 後加入右下角者皆插在其前, 故必為末項), 無來源時由 maplibre 加上 maplibregl-attrib-empty */
::v-deep .maplibregl-ctrl-top-left,
::v-deep .maplibregl-ctrl-top-right,
::v-deep .maplibregl-ctrl-bottom-left { display:none; }
/* 高於四角面板(z-index:10): 圖台過矮而上方兩角之面板延伸至底部時, 來源標示仍不被蓋住 */
::v-deep .maplibregl-ctrl-bottom-right { z-index:11; }
::v-deep .maplibregl-ctrl-bottom-right > * { display:none; }
::v-deep .maplibregl-ctrl-bottom-right > .maplibregl-ctrl-attrib:last-child:not(.maplibregl-attrib-empty) { display:block; }
/* 使用底部資訊列者, 來源標示改由該列顯示 */
.clsUseBar ::v-deep .maplibregl-ctrl-bottom-right { display:none; }
</style>
