import rollupFile from 'w-package-tools/src/rollupFile.mjs'
import rollupFiles from 'w-package-tools/src/rollupFiles.mjs'


let fdSrc = './src/components/'
let fdTar = './dist'


//注意: 本產物包含 src/js/maplibreWorkerInline.mjs(內嵌之 maplibre worker 原始碼),
//其須先由 toolg/gDistRollupWorkerFuncs.mjs 產製, 見 script.txt 之執行順序
await rollupFiles({
    fns: 'WMaplibreglVue.vue',
    fdSrc,
    fdTar,
    format: 'umd',
    nameDistType: 'kebabCase',
    globals: {
    },
    external: [
    ],
})


//三維模型之繪製引擎為獨立產物(內含 three), 只有用到 opt.modelSets 者才需載入。
//須排在元件之後且用 rollupFile: rollupFiles 會先清空 dist。
//本產物包含 src/js/model/modelWorkerInline.mjs, 亦由 toolg/gDistRollupWorkerFuncs.mjs 產製
await rollupFile({
    fn: 'modelEngine.mjs',
    fdSrc: './src/js/model/',
    fdTar,
    format: 'umd',
    hookNameDist: () => 'w-maplibregl-vue-model',
    globals: {
    },
    external: [
    ],
})
