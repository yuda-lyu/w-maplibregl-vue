/**
 * layerOrder.mjs
 * 圖層由下到上之次序: 圖徵型別之單一清單, 與三維模型應在之位置(規則帳本 R30、R33)。
 * 各型別之圖層 id 皆以「型別加連字號」開頭; 新增圖徵型別時只加於 FEATURE_TYPES, 重排、點擊讓位、底圖之插入位置與模型之位置皆由此取得
 */
import isestr from 'wsemi/src/isestr.mjs'


//圖徵型別由下到上: 面積小者在上, 點擊才命中小面積圖徵; 首項影像為點陣圖, 其餘為向量圖徵
export const FEATURE_TYPES = Object.freeze(['image', 'contour', 'polygon', 'geojson', 'polyline', 'point'])


/**
 * 圖層所屬圖徵型別之次序
 * @param {String} lid - 圖層 id
 * @returns {Number} 於 FEATURE_TYPES 之索引(0 為影像), 非圖徵之圖層為 -1
 */
export function getFeatureRank(lid) {
    if (!isestr(lid)) return -1
    return FEATURE_TYPES.findIndex((t) => lid.indexOf(`${t}-`) === 0)
}


//模型之下者: 背景、底圖、地形陰影、影像
function isUnderModel(lid) {
    return lid === 'background' || lid === 'terrain-hillshade' || lid.indexOf('basemap-layer-') === 0 || getFeatureRank(lid) === 0
}


/**
 * 三維模型之圖層應在之位置: 底圖、陰影與影像之上, 最下方之向量圖徵之下。
 * 影像疊在某向量圖徵之上者(displayOrderByType 為 false 時依加入先後), 以向量圖徵為準, 該影像留在模型之上
 * @param {Array} ids - 地圖現行全部圖層之 id(由下到上), 含模型者亦可
 * @param {String} lid - 模型之圖層 id
 * @returns {{ beforeId: String|undefined }|null} 已在該位置者為 null; 否則為應置於其下之圖層, undefined 為移到最上
 */
export function findModelPlace(ids, lid) {
    let others = ids.filter((id) => id !== lid)
    let iTop = others.findIndex((id) => getFeatureRank(id) > 0)
    if (iTop < 0) iTop = others.length
    let iLow = 0 //其下應有之圖層數
    others.slice(0, iTop).forEach((id, i) => {
        if (isUnderModel(id)) iLow = i + 1
    })
    let i = ids.indexOf(lid)
    if (i >= iLow && i <= iTop) return null //其間另有使用端自行加入之圖層者, 不改變其與模型之先後
    return { beforeId: others[iLow] }
}
