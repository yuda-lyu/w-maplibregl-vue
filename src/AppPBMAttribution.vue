<template>
    <div>

        <div class="bkh">
            <div style="font-size:1.5rem;">baseMap.logo,attributionInline,attributionCollapsible</div>
            <a href="//yuda-lyu.github.io/w-maplibregl-vue/examples/ex-AppPBMAttribution.html" target="_blank" class="item-link">example</a>
            <a href="//github.com/yuda-lyu/w-maplibregl-vue/blob/master/docs/examples/ex-AppPBMAttribution.html" target="_blank" class="item-link">code</a>
        </div>

        <div class="bkp">

            <div>
                <button style="margin:0px 3px 3px 0px;" @click="opt.panelBaseMaps.baseMaps[2].attributionInline=true">overlay: attributionInline=true</button>
                <button style="margin:0px 3px 3px 0px;" @click="opt.panelBaseMaps.baseMaps[2].attributionInline=false">overlay: attributionInline=false</button>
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
                    inlineKinds: ['baseMap'],
                },
                panelBaseMaps: {
                    baseMaps: [
                        {
                            name: 'OpenFreeMap(淺灰)',
                            type: 'style',
                            url: 'https://tiles.openfreemap.org/styles/positron',
                            colorShade: 'light',
                            visible: true,
                            logo: {
                                src: 'data:image/svg+xml;charset=utf8,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%2265%22 height=%2220%22%3E%3Ccircle cx=%2210%22 cy=%2210%22 r=%228%22 fill=%22%234da3ff%22/%3E%3Ctext x=%2224%22 y=%2214%22 font-size=%2212%22 fill=%22%23fff%22%3ELogo%3C/text%3E%3C/svg%3E',
                                width: 65,
                                height: 20,
                                href: 'https://openfreemap.org',
                                title: 'Logo of the service',
                            },
                        },
                        {
                            name: 'OpenStreetMap',
                            url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
                            colorShade: 'light',
                            visible: false,
                            maxzoom: 19,
                            attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a> contributors',
                            attributionCollapsible: false,
                        },
                        {
                            name: 'OpenFreeMap Buildings',
                            type: 'vector',
                            url: 'https://tiles.openfreemap.org/planet',
                            layer: 'building',
                            layerType: 'fill-extrusion',
                            colorShade: '',
                            visible: true,
                            attributionInline: true,
                        },
                    ],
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
        showOptJson: function() {
            let vo = this
            jv(vo.opt, document.querySelector('#optjson'), { expanded: true })
        },
    },
}
</script>

<style>
</style>
