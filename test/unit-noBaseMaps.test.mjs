// unit: panelBaseMaps.baseMaps 之給法(src/js/configProcessor.mjs 之 computePanelBaseMaps 與元件之接線; 規則帳本 R22)
//
// 規格句(src/components/WMaplibreglVue.vue 之 @vue-prop opt.panelBaseMaps.baseMaps, 以下代稱):
//   J-arr   給陣列即照用, 空陣列為無底圖
//   J-none  未給或非陣列視為未給: 首次用內建清單, 其後沿用現行清單(現行為空清單者維持無底圖)
//   J-item  非物件之元素略過
//   J-pure  傳入之 opt、內建清單、現行清單皆不被改寫, 結果亦不與其共用元素
//   J-write 面板之勾選寫回使用端清單之同一筆(清單內有非物件之元素者亦同)
//   J-shade 無底圖時羅盤用深色圖標(同淺色底圖)
//   J-panel 清單為空時不顯示底圖面板
//   J-def   show 預設 true、position 預設 'topleft'、stopWheel 預設 false; 各筆底圖之 colorShade 預設 ''
//
// 真地圖上之顯示與請求由 test/e2e-ready.test.mjs 驗證。
import assert from 'assert/strict'
import fs from 'fs'
import vmNode from 'vm'
import { compile, parseComponent } from 'vue-template-compiler'
import cloneDeep from 'lodash-es/cloneDeep.js'
import { computePanelBaseMaps } from '../src/js/configProcessor.mjs'
import defBaseMaps from '../src/js/defBaseMaps.mjs'
import { loadMountOpt } from './tools/mountOpt.mjs'

let bm = (name, ext) => ({ name, url: `https://${name}.example/{z}/{x}/{y}.png`, colorShade: 'light', visible: true, ...ext })
let names = (list) => list.map((v) => v.name)

const DEF = [bm('內建1'), bm('內建2', { visible: false })]
//各狀態: 現行清單、上次套用之清單(null 為尚未套用過)、視為未給時應得之清單
const STATES = {
    首次: { cur: [], temp: null, keep: DEF },
    已有現行清單: { cur: [bm('現行', { visible: false })], temp: [bm('現行', { visible: false })], keep: [bm('現行', { visible: false })] },
    現行為空清單: { cur: [], temp: [], keep: [] },
}
//各給法: opt 與應得之清單; want 為 null 者即視為未給
const GIVES = {
    '未給 opt': { opt: undefined, want: null },
    '未給 panelBaseMaps': { opt: {}, want: null },
    'panelBaseMaps 為 null': { opt: { panelBaseMaps: null }, want: null },
    '未給 baseMaps': { opt: { panelBaseMaps: { show: true } }, want: null },
    'undefined': { opt: { panelBaseMaps: { baseMaps: undefined } }, want: null },
    'null': { opt: { panelBaseMaps: { baseMaps: null } }, want: null },
    '5': { opt: { panelBaseMaps: { baseMaps: 5 } }, want: null },
    'true': { opt: { panelBaseMaps: { baseMaps: true } }, want: null },
    '{}': { opt: { panelBaseMaps: { baseMaps: {} } }, want: null },
    '{ a }': { opt: { panelBaseMaps: { baseMaps: { a: bm('甲') } } }, want: null },
    '\'x\'': { opt: { panelBaseMaps: { baseMaps: 'x' } }, want: null },
    '繼承鍵': { opt: { panelBaseMaps: Object.create({ baseMaps: [bm('繼承')] }) }, want: null },
    '[]': { opt: { panelBaseMaps: { baseMaps: [] } }, want: [] },
    '非空陣列': { opt: { panelBaseMaps: { baseMaps: [bm('甲'), bm('乙', { visible: false })] } }, want: [bm('甲'), bm('乙', { visible: false })] },
    '[null]': { opt: { panelBaseMaps: { baseMaps: [null] } }, want: [] },
    '夾雜非物件': { opt: { panelBaseMaps: { baseMaps: [null, bm('甲'), undefined, 5, 'x', [], bm('乙')] } }, want: [bm('甲'), bm('乙')] },
}

describe('unit-noBaseMaps', function() {

    for (let [kState, { cur, temp, keep }] of Object.entries(STATES)) {
        for (let [kGive, { opt, want }] of Object.entries(GIVES)) {
            it(`NB1 ${kState} × ${kGive}: ${want === null ? '視為未給' : `照用 ${want.length} 筆`}`, function() {
                let args = [opt, cur, null, temp, DEF, {}]
                let snap = cloneDeep(args)
                let r = computePanelBaseMaps(...args)
                let list = r.panelBaseMaps.baseMaps
                assert.deepEqual(list, want === null ? keep : want) //J-arr、J-none、J-item
                assert.equal(r.baseMapsChanged, temp === null || (want !== null && names(want).join() !== names(temp).join()), '與上次套用者是否不同')
                //J-pure
                assert.deepEqual(args, snap)
                let given = [...DEF, ...cur, ...(want === null ? [] : opt.panelBaseMaps.baseMaps)]
                assert.ok(list.every((v) => !given.includes(v)), '結果不與傳入者共用元素')
            })
        }
    }

    it('NB2 無底圖時其餘面板設定與地形照常: 未給 terrainMap 用內建地形, 給 {} 則無地形', function() {
        let tm = { terrainSource: { url: 'https://t.example/{z}/{x}/{y}.png' } }
        let calc = (p) => computePanelBaseMaps({ panelBaseMaps: { baseMaps: [], position: 'topright', ...p } }, [], null, null, DEF, tm)
        assert.deepEqual(calc({}).terrainMap, tm)
        assert.deepEqual(calc({ terrainMap: {} }).terrainMap, {})
        let p = calc({}).panelBaseMaps
        assert.deepEqual([p.show, p.position, p.baseMaps], [true, 'topright', []])
    })

    it('NB7 面板與各筆底圖未給之欄位用文件所載預設; 未給 baseMaps 者不採原型鏈上之同名鍵', function() {
        let list = [{ name: '疊', url: 'u' }]
        let calc = () => computePanelBaseMaps({ panelBaseMaps: {} }, [], null, null, list, {}).panelBaseMaps
        let want = { show: true, position: 'topleft', baseMaps: [{ name: '疊', url: 'u', colorShade: '' }], style: {}, stopWheel: false } //J-def
        assert.deepEqual(calc(), want)
        let proto = Object.getPrototypeOf({})
        proto.baseMaps = [bm('原型')]
        let r = null
        try {
            r = calc()
        }
        finally {
            delete proto.baseMaps
        }
        assert.deepEqual(r, want) //J-none
    })

    describe('元件之接線', function() {
        let t = null
        before(async function() {
            t = await loadMountOpt('unit-noBaseMaps')
        })
        after(function() {
            t.cleanup()
        })
        let list = (vm) => names(vm.panelBaseMaps.baseMaps)

        it('NB3 執行期逐次改變清單: 空陣列即清空, 其後改為未給者維持無底圖', async function() {
            let vm = await t.mount({ panelBaseMaps: { baseMaps: [bm('甲')] } })
            let step = async (v) => {
                vm.opt.panelBaseMaps = v
                await t.settle()
                return list(vm)
            }
            assert.deepEqual(list(vm), ['甲'])
            assert.deepEqual(await step({ baseMaps: [] }), []) //J-arr
            assert.deepEqual(await step({}), []) //J-none: 現行為空清單
            assert.deepEqual(await step({ baseMaps: 5 }), []) //J-none
            assert.deepEqual(await step({ baseMaps: [bm('乙')] }), ['乙'])
            assert.deepEqual(await step({}), ['乙']) //J-none: 沿用現行清單
            assert.deepEqual(t.errors, [])
        })

        it('NB4 首次未給用內建清單, 首次給空陣列即無底圖而不下載樣式檔; 後者之羅盤用深色圖標', async function() {
            let vm = await t.mount({ panelBaseMaps: { baseMaps: [] }, panelCompassRose: { show: true, iconSrcLight: 'L', iconSrcDark: 'D' } })
            assert.deepEqual([list(vm), t.fetched], [[], []]) //J-arr
            assert.deepEqual([vm.baseMapColorShade, vm.useIconCompassRose], ['', 'D']) //J-shade
            assert.deepEqual(list(await t.mount({})), names(defBaseMaps)) //J-none
            //對照: 清單內有可見之 style 型底圖者即下載(已下載之樣式檔由同行程共用, 故用本案專屬之網址)
            let url = 'https://nb4.example/style.json'
            await t.mount({ panelBaseMaps: { baseMaps: [bm('樣式', { type: 'style', url })] } })
            assert.ok(t.fetched.includes(url))
            //對照: 深色底圖用淺色圖標
            vm.opt.panelBaseMaps = { baseMaps: [bm('甲', { colorShade: 'dark' })] }
            await t.settle()
            assert.equal(vm.useIconCompassRose, 'L')
            assert.deepEqual(t.errors, [])
        })

        it('NB5 清單內有非物件之元素: 面板之勾選與透明度寫回使用端清單之同一筆', async function() {
            let vm = await t.mount({ panelBaseMaps: { baseMaps: [null, bm('甲'), 5, bm('乙', { visible: false, opacity: 0.5 })] } })
            assert.deepEqual(list(vm), ['甲', '乙']) //J-item
            Object.assign(vm.panelBaseMaps.baseMaps[0], { visible: false })
            Object.assign(vm.panelBaseMaps.baseMaps[1], { visible: true, opacity: 0.2 })
            vm.syncBaseMapsToOpt()
            let given = vm.opt.panelBaseMaps.baseMaps
            assert.deepEqual([given[0], given[2]], [null, 5])
            assert.deepEqual([given[1].visible, given[3].visible, given[3].opacity], [false, true, 0.2]) //J-write
            await t.settle()
            assert.deepEqual(vm.panelBaseMaps.baseMaps.map((v) => v.visible), [false, true], '寫回後重算不還原使用者之選取')
            assert.deepEqual(t.errors, [])
        })
    })

    it('NB6 底圖面板之出現條件(模板原文求值): show 開啟、清單非空、位於該角落, 三者皆成立才出現', function() {
        let code = fs.readFileSync(new URL('../src/components/WMaplibreglVue.vue', import.meta.url), 'utf8')
        //底圖面板即清單 v-for 所在之面板
        let find = (el, panel = null) => {
            if (el.attrsMap?.class === 'clsPanel') panel = el
            if (el.for === 'panelBaseMaps.baseMaps') return panel
            for (let c of el.children || []) {
                let r = find(c, panel)
                if (r) return r
            }
            return null
        }
        let cond = find(compile(parseComponent(code).template.content).ast).attrsMap['v-if']
        let calc = (panelBaseMaps, corner) => vmNode.runInNewContext(cond, { panelBaseMaps, corner })
        for (let show of [true, false]) {
            for (let n of [0, 1, 2]) {
                for (let position of ['topleft', 'topright']) {
                    let baseMaps = [bm('甲'), bm('乙')].slice(0, n)
                    assert.equal(!!calc({ show, baseMaps, position }, 'topleft'), show && n > 0 && position === 'topleft', JSON.stringify({ show, n, position })) //J-panel
                }
            }
        }
    })

})
