/**
 * defTerrainMap.mjs
 * 預設3D地形資料源設定, 供組件預設值使用, 亦可由外部直接引用或作為自訂設定之基礎
 */
let defTerrainMap = {
    terrainSource: {
        url: 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',
        layerType: 'raster-dem', //保留欄位, 程式不讀(地形來源固定為 raster-dem)
        encoding: 'terrarium',
        tileSize: 256,
        maxzoom: 13,
        attribution: 'Terrain: <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank">Tilezen Joerd</a>', //來源標示(以 HTML 顯示於地圖右下角)
    },
    // hillshadeSource: {
    //     url: 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',
    //     layerType: 'raster-dem',
    //     encoding: 'terrarium',
    //     tileSize: 256,
    //     maxzoom: 13,
    // },
}


export default defTerrainMap
