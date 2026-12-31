import fs from 'fs'
import _ from 'lodash-es'
import w from 'wsemi'
import getFiles from 'w-package-tools/src/getFiles.mjs'
import cleanFolder from 'w-package-tools/src/cleanFolder.mjs'
import parseVueCode from 'w-package-tools/src/parseVueCode.mjs'
import extractHtml from 'w-package-tools/src/extractHtml.mjs'


let fdSrc = './src/'
let fdTestHtml = './test-html/'


function writeHtml(v) {

    function getAppTmp() {
        return v.tmp
    }

    function procHtml(h) {

        //change cmp name
        h = w.replace(h, 'WMaplibreglVue', 'w-maplibregl-vue')

        return h
    }

    //headModel, 僅用到三維模型之範例載入其引擎
    let headModel = ''
    if (v.data.indexOf('modelEngine') >= 0) {
        headModel = `
        <!-- w-maplibregl-vue-model -->
        <script src="../dist/w-maplibregl-vue-model.umd.js"></script>
        <script>
            let modelEngine=window['w-maplibregl-vue-model']
        </script>
        `
    }

    //headEngine, 用到引擎(maplibregl)之範例自元件取得同一份引擎
    let headEngine = ''
    if (v.extra?.imports.includes('maplibregl')) {
        headEngine = `
        <!-- maplibregl -->
        <script>
            let maplibregl=window['w-maplibregl-vue'].maplibregl
        </script>
        `
    }

    //opt
    let opt = {
        title: `example for ${v.casename}`,
        head: `
    
        <!-- extractHtml已自動添加@babel/polyfill與vue -->
        
        <!-- maplibre-gl已包入 -->
        <script _src="https://cdn.jsdelivr.net/npm/maplibre-gl@5.20.0/dist/maplibre-gl.min.js"></script>
        <link rel="stylesheet" _href="https://cdn.jsdelivr.net/npm/maplibre-gl@5.20.0/dist/maplibre-gl.min.css">

        <!-- w-maplibregl-vue -->
        <script src="../dist/w-maplibregl-vue.umd.js"></script>
    
        <!-- lodash -->
        <script src="https://cdn.jsdelivr.net/npm/lodash/lodash.min.js"></script>

        <!-- wsemi -->
        <script src="https://yuda-lyu.github.io/wsemi/dist/wsemi.umd.js"></script>
    
        <!-- w-gis -->
        <script _src="https://yuda-lyu.github.io/w-gis/dist/w-gis.umd.js"></script>
        <script src="https://yuda-lyu.github.io/w-gis/dist/interp2.wk.umd.js"></script>
  
        <!-- data -->
        <script src="https://cdn.jsdelivr.net/npm/w-demores/res/data/dataRain.js"></script>
        <script src="https://cdn.jsdelivr.net/npm/w-demores/res/data/dataRainClip.js"></script>

        <!-- w-jsonview-tree -->
        <script src="https://yuda-lyu.github.io/w-jsonview-tree/dist/w-jsonview-tree.umd.js"></script>
        <script>
            let jv=window['w-jsonview-tree']
        </script>
        ${headModel}${headEngine}
    
        <style>
            .item-link {
                display: inline-block;
                margin: 10px 10px 0px 0px;
                padding: 5px 10px;
                font-size: 0.8rem;
                color: #fff;
                background-color: #443a65;
                cursor: pointer;
                text-decoration: none;
            }
            .bkh { /* 寬 */
                padding:20px;
            }
            @media screen and (max-width:800px){ /* 中 */
                .bkh {
                    padding:10px;
                }
            }
            @media screen and (max-width:400px){ /* 窄 */
                .bkh {
                    padding:5px;
                }
            }
            .bkp { /* 寬 */
                padding:0px 20px;
            }
            @media screen and (max-width:800px){ /* 中 */
                .bkp {
                    padding:0px 10px;
                }
            }
            @media screen and (max-width:400px){ /* 窄 */
                .bkp {
                    padding:0px 5px;
                }
            }
        </style>
    
        `,
        appTag: `div`,
        appClass: `bkh`,
        appStyle: ``,
        appTmp: getAppTmp(),
        installVue: `Vue.component('w-maplibregl-vue', window['w-maplibregl-vue'])`,
        newVue: ``,
        data: v.data,
        mounted: v.mounted,
        computed: v.computed,
        methods: v.methods,
        extra: v.extra,
        procHtml,
        fpHtml: `${fdTestHtml}${v.fn}.html`,
    }

    //extractHtml
    extractHtml(opt)

}


function extractApp(fn) {

    //casename
    let casename = fn.replace('.vue', '')

    //read
    let hh = fs.readFileSync(fdSrc + fn, 'utf8')

    // //取代example與code
    // hh = w.replace(hh, '{filename}', casename)

    // //複寫回去, 因開發階段懶得手動改全部, 故得用程式改
    // fs.writeFileSync(fdSrc + fn, hh, 'utf8')

    //parseVueCode
    let { tmp, mounted, data, computed, methods, extra } = parseVueCode(hh, fn)

    //writeHtml
    writeHtml({
        fn: `ex-${casename}`,
        casename,
        tmp,
        mounted,
        data,
        computed,
        methods,
        extra,
    })

}


function main() {
    //由jsdoc產製之wsemi.html, 自動添加將example轉換成codepen線上編輯功能

    //cleanFolder
    cleanFolder(fdTestHtml)

    //getFiles
    let ltfs = getFiles(fdSrc)

    //filter
    ltfs = _.filter(ltfs, function(v) {
        return v.indexOf('App') >= 0
    })
    _.pull(ltfs, 'App.vue')
    //console.log(ltfs)

    //extractApp
    _.each(ltfs, function(v) {
        console.log('extracting: ' + fdSrc + v)
        extractApp(v)
    })

}
main()
