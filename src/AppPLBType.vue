<template>
    <div>

        <div class="bkh">
            <div style="font-size:1.5rem;">panelLabels.type</div>
            <a href="//yuda-lyu.github.io/w-maplibregl-vue/examples/ex-AppPLBType.html" target="_blank" class="item-link">example</a>
            <a href="//github.com/yuda-lyu/w-maplibregl-vue/blob/master/docs/examples/ex-AppPLBType.html" target="_blank" class="item-link">code</a>
        </div>

        <div class="bkp">

            <div>
                <button style="margin:0px 3px 3px 0px;" @click="opt.panelLabels.type='table'">table(default)</button>
                <button style="margin:0px 3px 3px 0px;" @click="setDark">bar</button>
                <button style="margin:0px 3px 3px 0px;" @click="setLight">bar(light)</button>
                <button style="margin:0px 3px 3px 0px;" @click="setDigits">bar(zoomDigits:2)</button>
            </div>

            <div style="display:flex; padding-bottom:40px; overflow-x:auto;">

                <div style="position:relative;">
                    <WMaplibreglVue
                        style="width:800px; height:500px;"
                        :opt="opt"
                    ></WMaplibreglVue>
                </div>

                <div style="width:600px; min-width:600px; padding:0px 20px;">

                    <div style="border:1px solid #ddd;">
                        <div style="padding-left:5px; overflow-y:auto; height:500px;">
                            <div id="optjson" style="font-size:10pt;"></div>
                        </div>
                    </div>

                </div>

            </div>

        </div>

    </div>
</template>

<script>
import WMaplibreglVue from './components/WMaplibreglVue.vue'
import jv from 'w-jsonview-tree'

export default {
    components: {
        WMaplibreglVue,
    },
    data: function() {
        return {
            'opt': {
                panelLabels: {
                    type: 'bar',
                },
                panelCompass3d: {
                    text: {
                        faceNorth: 'North up',
                        reset2d: 'North up, no tilt',
                    },
                },
                panelZoom: {
                    text: {
                        zoomIn: 'Zoom in',
                        zoomOut: 'Zoom out',
                    },
                },
            },
            'action': [
            ],
        }
    },
    mounted: function() {
        let vo = this
        vo.showOptJson()
    },
    watch: {
        opt: {
            handler: function() {
                let vo = this
                vo.showOptJson()
            },
            deep: true,
        },
    },
    methods: {
        setDark: function() {
            let vo = this
            vo.opt.panelLabels = { type: 'bar' }
        },
        setLight: function() {
            let vo = this
            vo.opt.panelLabels = { type: 'bar', backgroundColor: 'rgba(255,255,255,0.92)', lineColor: 'rgba(0,0,0,0.12)', textColor: '#333', textColorSecondary: '#666' }
        },
        setDigits: function() {
            let vo = this
            vo.opt.panelLabels = { type: 'bar', zoomDigits: 2 }
        },
        showOptJson: function() {
            let vo = this
            jv(vo.opt, document.querySelector('#optjson'), { expanded: true })
        },
    },
}
</script>

<style>
</style>
