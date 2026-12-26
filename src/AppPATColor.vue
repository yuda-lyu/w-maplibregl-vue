<template>
    <div>

        <div class="bkh">
            <div style="font-size:1.5rem;">panelAttribution.color,height,text</div>
            <a href="//yuda-lyu.github.io/w-maplibregl-vue/examples/ex-AppPATColor.html" target="_blank" class="item-link">example</a>
            <a href="//github.com/yuda-lyu/w-maplibregl-vue/blob/master/docs/examples/ex-AppPATColor.html" target="_blank" class="item-link">code</a>
        </div>

        <div class="bkp">

            <div>
                <button style="margin:0px 3px 3px 0px;" @click="setLight">light</button>
                <button style="margin:0px 3px 3px 0px;" @click="setDark">dark(default)</button>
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
                panelAttribution: {
                    type: 'bar',
                    height: 32,
                    backgroundColor: 'rgba(255,255,255,0.92)',
                    lineColor: 'rgba(0,0,0,0.12)',
                    textColor: '#333',
                    textColorSecondary: '#666',
                    iconColorActive: '#d81b60',
                    text: {
                        title: 'Map data sources',
                        close: 'Close',
                        baseMap: 'Base map',
                        overlay: 'Overlay',
                        terrain: 'Terrain',
                        other: 'Other',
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
        setLight: function() {
            let vo = this
            vo.opt.panelAttribution = { ...vo.opt.panelAttribution, backgroundColor: 'rgba(255,255,255,0.92)', lineColor: 'rgba(0,0,0,0.12)', textColor: '#333', textColorSecondary: '#666', iconColorActive: '#d81b60' }
        },
        setDark: function() {
            let vo = this
            vo.opt.panelAttribution = { type: 'bar', height: vo.opt.panelAttribution.height, text: vo.opt.panelAttribution.text }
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
