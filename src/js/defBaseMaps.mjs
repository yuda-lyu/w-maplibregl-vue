/**
 * defBaseMaps.mjs
 * 預設底圖與疊圖清單, 供組件預設值使用, 亦可由外部直接引用或作為自訂清單之基礎
 *
 * 清單規則(規則帳本 R9、R22):
 *   - 只收免金鑰、免權杖且條款允許之服務; 需權杖之服務由使用端自行申請, 於 opt.panelBaseMaps.baseMaps 給網址
 *   - 恰一筆底圖 visible 為 true; 網址一律以 https:// 開頭(以 file:// 開啟之頁面亦可用)
 *   - 服務層級有上限之 raster 必帶 maxzoom; raster 必帶 attribution(來源標示, 以 HTML 顯示於地圖右下角), style 與 vector 沿用服務 TileJSON 自帶者
 *   - 服務條款不許收合來源標示, 或要求明顯可見而未載可否收合者, 必帶 attributionCollapsible: false(規則帳本 R24)
 */
let defBaseMaps = [
    {
        name: 'OpenFreeMap(淺灰)',
        type: 'style',
        url: 'https://tiles.openfreemap.org/styles/positron',
        colorShade: 'light',
        opacity: 1,
        visible: true,
    },
    {
        name: 'OpenFreeMap(明亮)',
        type: 'style',
        url: 'https://tiles.openfreemap.org/styles/bright',
        colorShade: 'light',
        opacity: 1,
        visible: false,
    },
    {
        name: 'OpenFreeMap(自由)',
        type: 'style',
        url: 'https://tiles.openfreemap.org/styles/liberty',
        colorShade: 'light',
        opacity: 1,
        visible: false,
    },
    {
        name: 'OpenFreeMap(峽灣)',
        type: 'style',
        url: 'https://tiles.openfreemap.org/styles/fiord',
        colorShade: 'dark',
        opacity: 1,
        visible: false,
    },
    {
        name: 'OpenFreeMap(深色)',
        type: 'style',
        url: 'https://tiles.openfreemap.org/styles/dark',
        colorShade: 'dark',
        opacity: 1,
        visible: false,
    },

    {
        name: 'OpenStreetMap',
        url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', //官方僅支援此網址, 不用子網域
        colorShade: 'light',
        opacity: 1,
        visible: false,
        maxzoom: 19, //服務只提供至 19 級(20 級起回 400 且無 CORS 標頭), 圖台可放大至 22 級, 超出改以 19 級放大顯示
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a> contributors',
        attributionCollapsible: false, //圖磚使用政策不許收合
    },
    {
        name: 'OpenTopoMap',
        url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
        colorShade: 'light',
        opacity: 1,
        visible: false,
        maxzoom: 17, //服務只提供至 17 級(18 級起回固定佔位圖且無 CORS 標頭), 超出改以 17 級放大顯示
        attribution: 'Kartendaten: &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>-Mitwirkende, SRTM | Kartendarstellung: &copy; <a href="https://opentopomap.org" target="_blank">OpenTopoMap</a> (<a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank">CC-BY-SA</a>)',
        attributionCollapsible: false, //服務要求明顯可見(deutlich sichtbar)
    },

    // //使用google.cn圖資, maplibre-gl嚴格限制cors無法使用
    // {
    //     name: 'GoogleStreets',
    //     url: '//www.google.cn/maps/vt?lyrs=m@189&gl=cn&x={x}&y={y}&z={z}',
    //     colorShade: 'light',
    //     opacity: 1,
    //     visible: false,
    // },
    // {
    //     name: 'GoogleSatellite',
    //     url: '//www.google.cn/maps/vt?lyrs=s@189&gl=cn&x={x}&y={y}&z={z}',
    //     colorShade: 'dark',
    //     opacity: 1,
    //     visible: false,
    // },
    // {
    //     name: 'GoogleHybrid',
    //     url: '//www.google.cn/maps/vt?lyrs=s,h@189&gl=cn&x={x}&y={y}&z={z}',
    //     colorShade: 'dark',
    //     opacity: 1,
    //     visible: false,
    // },

    // {
    //     name: 'EsriWorldImagery',
    //     url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    //     colorShade: 'dark',
    //     opacity: 1,
    //     visible: false,
    // },

    {
        name: 'OpenFreeMap Buildings',
        type: 'vector',
        url: 'https://tiles.openfreemap.org/planet',
        layer: 'building',
        layerType: 'fill-extrusion',
        colorShade: '',
        opacity: 1,
        visible: false,
    },

    // //測試geoserver的wms圖層
    // {
    //     name: '縣市邊界',
    //     type: 'wms',
    //     url: 'http://localhost:9041/geoserver/tw/wms?',
    //     layers: 'tw:COUNTY_MOI_1090820',
    //     colorShade: '',
    //     opacity: 1,
    //     visible: false,
    // },
    // {
    //     name: '鄉鎮邊界',
    //     type: 'wms',
    //     url: 'http://localhost:9041/geoserver/tw/wms?',
    //     layers: 'tw:TOWN_NLSC_1140825',
    //     colorShade: '',
    //     opacity: 1,
    //     visible: false,
    // },
    // {
    //     name: '村里邊界',
    //     type: 'wms',
    //     url: 'http://localhost:9041/geoserver/tw/wms?',
    //     layers: 'tw:VILLAGE_NLSC_1140825',
    //     colorShade: '',
    //     opacity: 1,
    //     visible: false,
    // },

    // //google要申請tokne才能用
    // {
    //     name: 'GoogleStreets',
    //     url: 'http://{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}',
    //     colorShade: 'light',
    //     opacity: 1,
    //     visible: false,
    // },
    // {
    //     name: 'GoogleHybrid',
    //     url: 'http://{s}.google.com/vt/lyrs=s,h&x={x}&y={y}&z={z}',
    //     colorShade: 'dark',
    //     opacity: 1,
    //     visible: false,
    // },
    // {
    //     name: 'GoogleSat',
    //     url: 'http://{s}.google.com/vt/lyrs=s&x={x}&y={y}&z={z}',
    //     colorShade: 'dark',
    //     opacity: 1,
    //     visible: false,
    // },
    // {
    //     name: 'GoogleTerrain',
    //     url: 'http://{s}.google.com/vt/lyrs=p&x={x}&y={y}&z={z}',
    //     colorShade: 'dark',
    //     opacity: 1,
    //     visible: false,
    // },

    // //TGOS要申請token才能用
    // {
    //     name: 'TGOS福衛二號影像',
    //     url: 'http://gis.sinica.edu.tw/tgos/file-exists.php?img=F2IMAGE_W-png-{z}-{x}-{y}',
    //     colorShade: 'dark',
    //     opacity: 1,
    //     visible: false,
    // },
    // {
    //     name: 'TGOS福衛二號混合圖',
    //     url: 'http://gis.sinica.edu.tw/tgos/file-exists.php?img=ROADMAP_W-png-{z}-{x}-{y}',
    //     colorShade: 'dark',
    //     opacity: 1,
    //     visible: false,
    // },
    // {
    //     name: 'TGOS電子地圖',
    //     url: 'http://gis.sinica.edu.tw/tgos/file-exists.php?img=TGOSMAP_W-png-{z}-{x}-{y}',
    //     colorShade: 'light',
    //     opacity: 1,
    //     visible: false,
    // },
    // {
    //     name: 'TGOS地形暈渲圖',
    //     url: 'http://gis.sinica.edu.tw/tgos/file-exists.php?img=HILLSHADE_W-png-{z}-{x}-{y}',
    //     colorShade: 'dark',
    //     opacity: 1,
    //     visible: false,
    // },
    // {
    //     name: 'TGOS地形暈渲混合圖',
    //     url: 'http://gis.sinica.edu.tw/tgos/file-exists.php?img=HILLSHADEMIX_W-png-{z}-{x}-{y}',
    //     colorShade: 'dark',
    //     opacity: 1,
    //     visible: false,
    // },

    // //經濟部地礦中心
    // //山崩雲API服務供應平台
    // //https://landslide.geologycloud.tw/map
    // //地質資料整合查詢平台
    // //https://geomap.gsmma.gov.tw/gwh/gsb97-1/sys8a/t3/index1.cfm
    // {
    //     name: '五萬分之一地質圖',
    //     url: 'https://landslide.geologycloud.tw/jlwmts/jetlink/gm50000/GoogleMapsCompatible/{z}/{x}/{y}',
    //     colorShade: '',
    //     opacity: 1,
    //     visible: false,
    // },
    // {
    //     name: '數值地形多向陰影圖',
    //     url: 'https://landslide.geologycloud.tw/jlwmts/jetlink/Shadw20/GoogleMapsCompatible/{z}/{x}/{y}',
    //     colorShade: '',
    //     opacity: 1,
    //     visible: false,
    // },
    // {
    //     name: '岩體強度分級',
    //     url: 'https://landslide.geologycloud.tw/jlwmts/jetlink/EVGM_a1/GoogleMapsCompatible/{z}/{x}/{y}',
    //     colorShade: '',
    //     opacity: 1,
    //     visible: false,
    // },
    // {
    //     name: '岩性組合分佈圖',
    //     url: 'https://landslide.geologycloud.tw/jlwmts/jetlink/EVGM_all/GoogleMapsCompatible/{z}/{x}/{y}',
    //     colorShade: '',
    //     opacity: 1,
    //     visible: false,
    // },
    // {
    //     name: '山崩與地滑地質敏感區',
    //     url: 'https://landslide.geologycloud.tw/jlwmts/jetlink/SensitiveArea/GoogleMapsCompatible/{z}/{x}/{y}',
    //     colorShade: '',
    //     opacity: 1,
    //     visible: false,
    // },
    // {
    //     name: '落石地質災害潛勢圖',
    //     url: 'https://landslide.geologycloud.tw/jlwmts/jetlink/EVGM_G01/GoogleMapsCompatible/{z}/{x}/{y}',
    //     colorShade: '',
    //     opacity: 1,
    //     visible: false,
    // },
    // {
    //     name: '岩屑崩滑地質災害潛勢圖',
    //     url: 'https://landslide.geologycloud.tw/jlwmts/jetlink/EVGM_G02/GoogleMapsCompatible/{z}/{x}/{y}',
    //     colorShade: '',
    //     opacity: 1,
    //     visible: false,
    // },
    // {
    //     name: '岩體滑動地質災害潛勢圖',
    //     url: 'https://landslide.geologycloud.tw/jlwmts/jetlink/EVGM_G04/GoogleMapsCompatible/{z}/{x}/{y}',
    //     colorShade: '',
    //     opacity: 1,
    //     visible: false,
    // },
    // {
    //     name: '五十萬之一地體構造圖',
    //     url: 'https://geomap.gsmma.gov.tw/api/Tile/v1/getTile.cfm?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=500K_TECTONIC_MAP_1978&STYLE=default&FORMAT=image/png&TILEMATRIXSET=GoogleMapsCompatible&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}',
    //     colorShade: '',
    //     opacity: 1,
    //     visible: false,
    // },
    // {
    //     name: '五十萬之一變質相圖',
    //     url: 'https://geomap.gsmma.gov.tw/api/Tile/v1/getTile.cfm?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=500K_METAMORPHIC_FACIES_MAP_1994&STYLE=default&FORMAT=image/png&TILEMATRIXSET=GoogleMapsCompatible&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}',
    //     colorShade: '',
    //     opacity: 1,
    //     visible: false,
    // },
    // {
    //     name: '五十萬之一附近海域沉積物分佈圖',
    //     url: 'https://geomap.gsmma.gov.tw/api/Tile/v1/getTile.cfm?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=500K_OFFSHORE_SEDIMENT_MAP_1995&STYLE=default&FORMAT=image/png&TILEMATRIXSET=GoogleMapsCompatible&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}',
    //     colorShade: '',
    //     opacity: 1,
    //     visible: false,
    // },
    // {
    //     name: '五十萬之一陸上砂資源分佈與品質圖',
    //     url: 'https://geomap.gsmma.gov.tw/api/Tile/v1/getTile.cfm?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=500K_LAND_GRAVEL_MAP_1998&STYLE=default&FORMAT=image/png&TILEMATRIXSET=GoogleMapsCompatible&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}',
    //     colorShade: '',
    //     opacity: 1,
    //     visible: false,
    // },
    // {
    //     name: '五十萬之一能源礦產及地下水資源分佈圖',
    //     url: 'https://geomap.gsmma.gov.tw/api/Tile/v1/getTile.cfm?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=500K_ENERGY_GROUNDWATER_REOUSRCE_2006&STYLE=default&FORMAT=image/png&TILEMATRIXSET=GoogleMapsCompatible&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}',
    //     colorShade: '',
    //     opacity: 1,
    //     visible: false,
    // },

    // //內政部國土測繪中心
    // //https://www.nlsc.gov.tw/cp.aspx?n=10702
    // {
    //     name: '臺灣通用電子地圖',
    //     url: 'https://wmts.nlsc.gov.tw/wmts/EMAP/default/EPSG:3857/{z}/{y}/{x}',
    //     colorShade: 'light',
    //     opacity: 1,
    //     visible: false,
    // },
    // {
    //     name: '臺灣通用正射影像',
    //     url: 'https://wmts.nlsc.gov.tw/wmts/PHOTO2/default/EPSG:3857/{z}/{y}/{x}',
    //     colorShade: 'dark',
    //     opacity: 1,
    //     visible: false,
    // },
    // {
    //     name: '臺灣地形陰影圖',
    //     url: 'https://wmts.nlsc.gov.tw/wmts/MOI_HILLSHADE/default/EPSG:3857/{z}/{y}/{x}',
    //     colorShade: '',
    //     opacity: 1,
    //     visible: false,
    // },
    // {
    //     name: '國家級特定風景區',
    //     url: 'https://wmts.nlsc.gov.tw/wmts/Scenic/default/EPSG:3857/{z}/{y}/{x}',
    //     colorShade: '',
    //     opacity: 1,
    //     visible: false,
    // },
    // {
    //     name: '段籍圖',
    //     url: 'https://wmts.nlsc.gov.tw/wmts/LANDSECT/default/EPSG:3857/{z}/{y}/{x}',
    //     colorShade: '',
    //     opacity: 1,
    //     visible: false,
    // },

    // //中研院台灣百年歷史地圖
    // //https://gissrv4.sinica.edu.tw/gis/twhgis/
    // {
    //     name: '1987-臺灣地形圖',
    //     url: '//gis.sinica.edu.tw/tileserver/file-exists.php?img=TM100K_1987-png-{z}-{x}-{y}',
    //     colorShade: '',
    //     opacity: 1,
    //     visible: false,
    // },
    // {
    //     name: '1956-臺灣地形圖',
    //     url: '//gis.sinica.edu.tw/tileserver/file-exists.php?img=TM50K_1956-jpg-{z}-{x}-{y}',
    //     colorShade: '',
    //     opacity: 1,
    //     visible: false,
    // },
    // {
    //     name: '美軍航照影像(1945/6/17攝影)',
    //     url: '//gis.sinica.edu.tw/taipei/file-exists.php?img=Taipei_aerialphoto_1945-jpg-{z}-{x}-{y}',
    //     colorShade: '',
    //     opacity: 1,
    //     visible: false,
    // },
    // {
    //     name: '1945-美軍繪製臺灣城市地圖',
    //     url: '//gis.sinica.edu.tw/tileserver/file-exists.php?img=AMCityPlan_1945-png-{z}-{x}-{y}',
    //     colorShade: '',
    //     opacity: 1,
    //     visible: false,
    // },
    // {
    //     name: '1944-美軍地形圖',
    //     url: '//gis.sinica.edu.tw/tileserver/file-exists.php?img=AM50K_1944-png-{z}-{x}-{y}',
    //     colorShade: '',
    //     opacity: 1,
    //     visible: false,
    // },
    // {
    //     name: '1942-日治二萬五千分之一地形圖(昭和修正版)',
    //     url: '//gis.sinica.edu.tw/tileserver/file-exists.php?img=JM25K_1942-png-{z}-{x}-{y}',
    //     colorShade: '',
    //     opacity: 1,
    //     visible: false,
    // },
    // {
    //     name: '1939-日治臺灣全圖(第五版)',
    //     url: '//gis.sinica.edu.tw/tileserver/file-exists.php?img=JM300K_1939-png-{z}-{x}-{y}',
    //     colorShade: '',
    //     opacity: 1,
    //     visible: false,
    // },
    // {
    //     name: '1934-日治臺灣全圖(第三版)',
    //     url: '//gis.sinica.edu.tw/tileserver/file-exists.php?img=JM300K_1934-jpg-{z}-{x}-{y}',
    //     colorShade: '',
    //     opacity: 1,
    //     visible: false,
    // },
    // {
    //     name: '1932-二十萬分一帝國圖(臺灣部份)',
    //     url: '//gis.sinica.edu.tw/tileserver/file-exists.php?img=JM200K_1932-png-{z}-{x}-{y}',
    //     colorShade: '',
    //     opacity: 1,
    //     visible: false,
    // },
    // {
    //     name: '1924-日治地形圖(陸地測量部)',
    //     url: '//gis.sinica.edu.tw/tileserver/file-exists.php?img=JM50K_1924_new-png-{z}-{x}-{y}',
    //     colorShade: '',
    //     opacity: 1,
    //     visible: false,
    // },
    // {
    //     name: '1921-日治臺灣堡圖(大正版)',
    //     url: '//gis.sinica.edu.tw/tileserver/file-exists.php?img=JM20K_1921-jpg-{z}-{x}-{y}',
    //     colorShade: '',
    //     opacity: 1,
    //     visible: false,
    // },
    // {
    //     name: '1921-日治地形圖',
    //     url: '//gis.sinica.edu.tw/tileserver/file-exists.php?img=JM25K_1921-png-{z}-{x}-{y}',
    //     colorShade: '',
    //     opacity: 1,
    //     visible: false,
    // },
    // {
    //     name: '1920-日治地形圖(總督府土木局)',
    //     url: '//gis.sinica.edu.tw/tileserver/file-exists.php?img=JM50K_1920-png-{z}-{x}-{y}',
    //     colorShade: '',
    //     opacity: 1,
    //     visible: false,
    // },
    // {
    //     name: '1916-日治蕃地地形圖',
    //     url: '//gis.sinica.edu.tw/tileserver/file-exists.php?img=JM50K_1916-jpg-{z}-{x}-{y}',
    //     colorShade: '',
    //     opacity: 1,
    //     visible: false,
    // },
    // {
    //     name: '1905-日治臺灣圖',
    //     url: '//gis.sinica.edu.tw/tileserver/file-exists.php?img=JM100K_1905-png-{z}-{x}-{y}',
    //     colorShade: '',
    //     opacity: 1,
    //     visible: false,
    // },
    // {
    //     name: '1904-日治臺灣堡圖(明治版)',
    //     url: '//gis.sinica.edu.tw/tileserver/file-exists.php?img=JM20K_1904-jpg-{z}-{x}-{y}',
    //     colorShade: '',
    //     opacity: 1,
    //     visible: false,
    // },
    // {
    //     name: '1899-日治臺灣全圖',
    //     url: '//gis.sinica.edu.tw/tileserver/file-exists.php?img=JM400K_1899-png-{z}-{x}-{y}',
    //     colorShade: '',
    //     opacity: 1,
    //     visible: false,
    // },

]


export default defBaseMaps
