<template>
    <div>

        <div class="bkh">
            <div style="font-size:1.5rem;">modelSets</div>
            <a href="//yuda-lyu.github.io/w-maplibregl-vue/examples/ex-AppMDLModelSets.html" target="_blank" class="item-link">example</a>
            <a href="//github.com/yuda-lyu/w-maplibregl-vue/blob/master/docs/examples/ex-AppMDLModelSets.html" target="_blank" class="item-link">code</a>
        </div>

        <div class="bkp">

            <div style="padding-bottom:5px;">
                <label style="margin-right:10px;"><input id="chkModel" type="checkbox" v-model="opt.modelSets[0].visible">model</label>
                <label style="margin-right:10px;" v-for="(p, key) in opt.modelSets[0].parts" :key="key"><input type="checkbox" :data-part="key" v-model="p.visible">{{ key }}</label>
                <label style="margin-right:10px;">opacity <input type="range" min="0" max="1" step="0.05" :value="opt.modelSets[0].parts.top.opacity" @input="(ev) => setOpacity(ev.target.value)"></label>
                <label style="margin-right:10px;">scaleZ <input type="range" min="1" max="5" step="0.5" v-model.number="opt.modelSets[0].scaleZ"></label>
                <span id="modelmsg">{{ msg }}</span>
            </div>

            <div style="display:flex; padding-bottom:40px; overflow-x:auto;">

                <div style="position:relative;">
                    <WMaplibreglVue
                        ref="wmgl"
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
import modelEngine from './js/model/modelEngine.mjs' //for html, it is window['w-maplibregl-vue-model']
import jv from 'w-jsonview-tree'

export default {
    components: {
        WMaplibreglVue,
    },
    data: function() {

        //a closed solid between two surfaces z=f(x,y): x is east, y is north, z is up, in meters from the origin.
        //vertices are given for each triangle, so that every triangle has its own normal
        let genSolid = (fTop, fBottom) => {
            let n = 32
            let size = 1600
            let position = []
            let normal = []
            let add = (a, b, c) => {
                let [ux, uy, uz] = b.map((v, i) => v - a[i])
                let [wx, wy, wz] = c.map((v, i) => v - a[i])
                let m = [uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx]
                let len = Math.hypot(...m) || 1
                position.push(...a, ...b, ...c)
                for (let i = 0; i < 3; i++) {
                    normal.push(m[0] / len, m[1] / len, m[2] / len)
                }
            }
            let at = (i, j, f) => {
                let x = (i / n - 0.5) * size
                let y = (j / n - 0.5) * size
                return [x, y, f(x, y)]
            }
            for (let i = 0; i < n; i++) {
                for (let j = 0; j < n; j++) {
                    //counterclockwise when viewed from outside
                    let [a, b, c, d] = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map((v) => at(...v, fTop))
                    add(a, b, c)
                    add(a, c, d)
                    let [e, f, g, h] = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map((v) => at(...v, fBottom))
                    add(e, g, f)
                    add(e, h, g)
                }
                //south, north, west, east
                for (let [p, q] of [[[i, 0], [i + 1, 0]], [[i + 1, n], [i, n]], [[0, i + 1], [0, i]], [[n, i], [n, i + 1]]]) {
                    add(at(...p, fBottom), at(...q, fBottom), at(...q, fTop))
                    add(at(...p, fBottom), at(...q, fTop), at(...p, fTop))
                }
            }
            return {
                position: new Float32Array(position),
                normal: new Float32Array(normal),
                index: Uint32Array.from({ length: position.length / 3 }, (v, i) => i),
            }
        }

        //fictional strata, adjacent parts share the same surface
        let getModel = () => {
            let fs = [
                (x, y) => 40 * Math.sin(x / 400) * Math.cos(y / 500),
                (x, y) => -60 + 30 * Math.sin(x / 350 + 1),
                (x, y) => -150 + 40 * Math.cos((x + y) / 600),
                () => -300,
            ]
            return {
                parts: [
                    { key: 'top', color: '#c99a5b' },
                    { key: 'middle', color: '#6b9a6b' },
                    { key: 'base', color: '#7a5a78' },
                ],
                meshs: [genSolid(fs[0], fs[1]), genSolid(fs[1], fs[2]), genSolid(fs[2], fs[3])],
            }
        }

        return {
            'msg': '',
            'opt': {
                center: [23.93, 120.92],
                zoom: 13.6,
                maxPitch: 85,
                pointSets: [
                    {
                        title: 'boreholes',
                        msg: 'msg from boreholes',
                        size: 6,
                        points: [
                            {
                                title: 'BH-1',
                                msg: 'msg from BH-1',
                                latLng: [23.931, 120.9215],
                            },
                        ],
                        visible: true,
                    },
                ],
                modelEngine,
                modelSetsClick: ({ part, point }) => {
                    this.msg = `${part}, z=${point[2].toFixed(0)}m`
                },
                modelSets: [
                    {
                        key: 'strata',
                        title: 'fictional strata',
                        origin: [23.93, 120.92],
                        scaleZ: 2,
                        lift: 0,
                        parts: {
                            top: { visible: true, opacity: 1 },
                            middle: { visible: true, opacity: 1 },
                            base: { visible: true, opacity: 1 },
                        },
                        getModel,
                        visible: true,
                    },
                ],
            },
            'action': [
            ],
        }
    },
    mounted: function() {
        let vo = this
        vo.$refs.wmgl.getMapObject().jumpTo({ pitch: 60, bearing: -30 })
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
        setOpacity: function(v) {
            let vo = this
            Object.values(vo.opt.modelSets[0].parts).forEach((p) => {
                p.opacity = Number(v)
            })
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
