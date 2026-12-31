// 三維模型之設定讀取與圖層位置(R33): modelSets.mjs、layerOrder.mjs、configProcessor.mjs 之 computeViewOpt、mapError.mjs。不需瀏覽器
//
// 規格句(以下代稱):
//   MS-read   只讀所列之鍵; 無效之選填值以未給論, 缺 origin 或 getModel 者略過並說明是第幾組
//   MS-id     識別碼依 key, 未給者依索引; 重複者改以索引識別並說明
//   MS-parts  部位之樣式只認自有鍵
//   MS-place  模型在底圖、陰影與影像之上, 最下方之向量圖徵之下; 已在其間者不動
//   MS-view   antialias 預設 false, maxPitch 預設 60 而可至 90
//   MS-err    地圖建不起來者說明原因並清空容器
import assert from 'assert/strict'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import { readModelSets } from '../src/js/modelSets.mjs'
import { FEATURE_TYPES, getFeatureRank, findModelPlace } from '../src/js/layerOrder.mjs'
import { computeViewOpt } from '../src/js/configProcessor.mjs'
import { readMapError } from '../src/js/mapError.mjs'
import { BAD, withInherited } from './tools/numCases.mjs'
import { loadWithStubs, removeTmp } from './tools/loadWithStubs.mjs'

let getModel = () => {}
let genSet = (o = {}) => ({ origin: [23.9, 120.9], getModel, ...o })

describe('三維模型之設定讀取(R33)', function() {
    let warns = []
    let warn = console.warn
    beforeEach(function() {
        warns = []
        console.warn = (...a) => warns.push(a.join(' '))
    })
    afterEach(function() {
        console.warn = warn
    })
    let read = (sets) => readModelSets({ modelSets: sets })

    it('MS1 只給必要之鍵者, 其餘為預設', function() {
        assert.deepEqual(read([genSet()]), [{ k: 0, key: '', id: 'modelSet-0', title: '', msg: '', visible: true, order: null, origin: [23.9, 120.9], scaleZ: 1, lift: 0, parts: new Map(), getModel }]) // MS-read
        assert.deepEqual(warns, [])
        let all = { key: 'a', title: '地下', msg: '說明', visible: false, order: '-1.5', origin: ['23.5', '121'], scaleZ: 3, lift: -20, parts: { p: { visible: false, opacity: 0.5 } }, getModel }
        assert.deepEqual(read([all]), [{ ...all, k: 0, id: 'modelSet-k-a', order: -1.5, origin: [23.5, 121], parts: new Map([['p', { visible: false, opacity: 0.5 }]]) }])
    })

    it('MS2 無效之選填值以未給論', function() {
        for (let [label, v] of BAD) {
            let [r] = read([genSet({ key: v, title: v, msg: v, visible: v, order: v, scaleZ: v, lift: v, parts: v })])
            let text = typeof v === 'string' && v !== '' ? v : ''
            assert.deepEqual([r.key, r.title, r.msg, r.visible, r.order, r.scaleZ, r.lift, r.parts.size], [text, text, text, typeof v === 'boolean' ? v : true, null, 1, 0, 0], label) // MS-read
        }
        for (let v of [0, -1]) assert.equal(read([genSet({ scaleZ: v })])[0].scaleZ, 1)
        for (let [label, v] of BAD) assert.deepEqual(read([genSet({ parts: { p: { opacity: v, visible: v } } })])[0].parts.get('p'), { visible: typeof v === 'boolean' ? v : true, opacity: 1 }, label)
        assert.deepEqual([-0.1, 1.1, 0, '0.3'].map((opacity) => read([genSet({ parts: { p: { opacity } } })])[0].parts.get('p').opacity), [1, 1, 0, 0.3])
    })

    it('MS14 該組或該部位帶 debug: true 者, 說明無效之鍵與應給之種類', function() {
        let run = (o) => {
            getOptReader.resetWarned() //同一鍵每個行程只說明一次
            warns.length = 0
            read([genSet({ debug: true, ...o })])
            return warns.map((s) => s.replace(/^.*invalid opt\.(.*), using.*$/, '$1')).filter((s) => !s.startsWith('['))
        }
        assert.deepEqual(run({ key: 5, title: 5, msg: 5, visible: 5, order: 'x', scaleZ: 0, lift: 'x' }), ['key: must be a non-empty string', 'title: must be a non-empty string', 'msg: must be a non-empty string', 'visible: must be a boolean', 'order: must be a finite number', 'scaleZ: must be a number greater than 0', 'lift: must be a finite number']) // MS-read
        assert.deepEqual(run({ parts: { p: { debug: true, visible: 5, opacity: 2 } } }), ['visible: must be a boolean', 'opacity: must be a number from 0 to 1'])
        assert.deepEqual(run({ getModel: 5 }), ['getModel: must be a function'])
        getOptReader.resetWarned()
    })

    it('MS3 缺有效之 origin 或 getModel 者略過並說明是第幾組, 其餘照常而索引不變', function() {
        for (let [label, v] of [...BAD, ['少一個', [23.9]], ['緯度逾 90', [120.9, 23.9]]]) {
            warns.length = 0
            assert.deepEqual(read([genSet({ origin: v }), genSet()]).map((r) => [r.k, r.id]), [[1, 'modelSet-1']], label) // MS-read
            assert.deepEqual(warns.map((s) => [s.includes('modelSets[0]'), s.includes('origin')]), [[true, true]], label)
        }
        warns.length = 0
        assert.deepEqual(read([null, 5, 'x', genSet({ getModel: null }), genSet({ getModel: 'f' }), genSet()]).map((r) => r.k), [5])
        assert.equal(warns.length, 5)
        assert.ok(warns[3].includes('modelSets[3]') && warns[3].includes('getModel'))
        //另給收取說明之函數者, 內容相同而不印出
        let msgs = []
        let sets = [null, genSet({ key: 'a' }), genSet({ key: 'a' }), genSet({ getModel: null })]
        warns.length = 0
        read(sets)
        let texts = warns.splice(0)
        assert.deepEqual(readModelSets({ modelSets: sets }, (msg) => msgs.push(msg)).map((r) => r.k), [1, 2])
        assert.deepEqual([msgs, texts.length, warns], [texts, 3, []])
    })

    it('MS4 清單不是陣列、opt 無效或讀取即拋錯者為空清單, 不拋錯', function() {
        let bad = Object.defineProperty({}, 'modelSets', {
            enumerable: true,
            get() {
                throw new Error('boom')
            }
        })
        for (let opt of [undefined, null, 5, {}, bad, { modelSets: null }, { modelSets: {} }, { modelSets: 'abc' }]) assert.deepEqual(readModelSets(opt), []) // MS-read
        let part = Object.defineProperty(genSet(), 'title', {
            enumerable: true,
            get() {
                throw new Error('boom')
            }
        })
        assert.equal(read([part])[0].title, '')
    })

    it('MS5 識別碼: 同 key 者改以索引識別並說明; key 為 0 之文字者不與未給 key 之第 0 組相撞', function() {
        assert.deepEqual(read([genSet({ key: 'a' }), genSet({ key: 'a' }), genSet(), genSet({ key: 'constructor' })]).map((r) => r.id), ['modelSet-k-a', 'modelSet-1', 'modelSet-2', 'modelSet-k-constructor']) // MS-id
        assert.equal(warns.length, 1)
        assert.ok(warns[0].includes('modelSets[1]'))
        let ids = read([genSet(), genSet({ key: '0' }), genSet({ key: 'k-0' }), genSet({ key: '3' }), genSet()]).map((r) => r.id)
        assert.equal(new Set(ids).size, 5)
    })

    it('MS6 部位之樣式只認自有鍵: 名稱為原型成員者未給時沒有樣式, 有給時照用', function() {
        for (let k of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
            assert.equal(read([genSet({ parts: {} })])[0].parts.get(k), undefined, k) // MS-parts
            let parts = JSON.parse(`{"${k}":{"visible":false}}`)
            assert.deepEqual(read([genSet({ parts })])[0].parts.get(k), { visible: false, opacity: 1 }, k)
        }
        withInherited('p', { visible: false }, () => assert.equal(read([genSet({ parts: { q: {} } })])[0].parts.get('p'), undefined))
    })

    it('MS7 不讀取所列以外之鍵, 也不呼叫 getModel', function() {
        let num = 0
        let set = genSet({
            getModel: () => {
                num++
            }
        })
        for (let k of ['mesh', 'position', 'custom']) {
            Object.defineProperty(set, k, {
                enumerable: true,
                get() {
                    num++
                    return 1
                }
            })
        }
        read([set])
        assert.equal(num, 0) // MS-read
    })
})

describe('三維模型之圖層位置(R33)', function() {
    let M = 'model-agg'
    //移動後之次序
    let place = (ids) => {
        let r = findModelPlace(ids, M)
        if (r === null) return null
        let others = ids.filter((v) => v !== M)
        let i = r.beforeId === undefined ? others.length : others.indexOf(r.beforeId)
        assert.ok(i >= 0, `${r.beforeId} 不在清單內`)
        return [...others.slice(0, i), M, ...others.slice(i)]
    }
    let B = ['background', 'basemap-layer-0', 'terrain-hillshade']

    it('MS8 底圖、陰影與影像之上, 向量圖徵之下; 沒有圖徵者在最上; 已在位置者不動', function() {
        for (let t of FEATURE_TYPES.slice(1)) {
            let ok = [...B, 'image-a', M, `${t}-a`]
            for (let i = 0; i < ok.length; i++) {
                let ids = ok.filter((v) => v !== M)
                ids.splice(i, 0, M)
                assert.deepEqual(place(ids), ids.join() === ok.join() ? null : ok, `${t} ${i}`) // MS-place
            }
        }
        assert.deepEqual([place(['background']), place([...B, 'image-a']), place([]), place([...B, M]), place([M, ...B])], [['background', M], [...B, 'image-a', M], [M], null, [...B, M]])
        //沒有底圖而圖徵在最下方者, 模型仍在其下
        assert.deepEqual([place(['polygon-a', M]), place(['polygon-a', 'user-a', M]), place([M, 'polygon-a'])], [[M, 'polygon-a'], [M, 'polygon-a', 'user-a'], null])
    })

    it('MS9 使用端自行加入之圖層: 夾在其間者不改變其與模型之先後; 影像在圖徵之上者以圖徵為準', function() {
        assert.equal(place([...B, 'user-a', M, 'user-b', 'polygon-a']), null) // MS-place
        assert.equal(place([...B, M, 'user-a', 'polygon-a', 'user-b']), null)
        assert.deepEqual(place([...B, 'polygon-a', 'image-a', M]), [...B, M, 'polygon-a', 'image-a'])
        assert.deepEqual(place([...B, 'user-a', 'polygon-a', M]), [...B, M, 'user-a', 'polygon-a'])
        //整組更換底圖樣式而帶有名稱相近之圖層者, 不視為圖徵
        assert.deepEqual(place(['background', 'basemap-layer-0-point-label', M, 'points', 'basemap-layer-1']), ['background', 'basemap-layer-0-point-label', 'points', 'basemap-layer-1', M])
    })

    it('MS10 圖層所屬型別: 只認「型別加連字號」開頭者, 非字串者為 -1', function() {
        assert.deepEqual(FEATURE_TYPES.map((t) => getFeatureRank(`${t}-x`)), FEATURE_TYPES.map((t, i) => i))
        assert.deepEqual(['points-x', 'xpoint-1', 'point', '', 'model-agg', undefined, null, 5].map(getFeatureRank), new Array(8).fill(-1))
        assert.deepEqual(FEATURE_TYPES, ['image', 'contour', 'polygon', 'geojson', 'polyline', 'point'])
    })
})

describe('建圖設定與建圖失敗(R33)', function() {

    it('MS11 antialias 只有 true 才開啟; maxPitch 為 0～90 之數, 其餘為 60', function() {
        for (let opt of [undefined, null, {}, { antialias: 1 }, { antialias: 'true' }, { antialias: null }, { antialias: false }]) assert.deepEqual(computeViewOpt(opt), { antialias: false, maxPitch: 60 }) // MS-view
        assert.equal(computeViewOpt({ antialias: true }).antialias, true)
        assert.deepEqual([0, 45, '75', 90].map((maxPitch) => computeViewOpt({ maxPitch }).maxPitch), [0, 45, 75, 90])
        for (let [label, v] of [...BAD, ['-1', -1], ['91', 91]]) assert.equal(computeViewOpt({ maxPitch: v }).maxPitch, 60, label)
        let tips = []
        getOptReader.resetWarned()
        computeViewOpt({ debug: true, funLog: (s) => tips.push(s), antialias: 1, maxPitch: 91 })
        assert.deepEqual(tips.map((s) => s.replace(/^.*invalid opt\.(.*), using.*$/, '$1')), ['antialias: must be a boolean', 'maxPitch: must be a number from 0 to 90'])
    })

    it('MS13 建圖時交給 maplibre 之平滑與最大傾斜角', async function() {
        try {
            let { createMap } = await loadWithStubs('src/js/mapCore.mjs', {
                'maplibre-gl': 'export class Map { constructor(o) { this.o = o } }\n',
                './maplibreWorker.mjs': 'export let ensureWorkerUrl = () => {}\n',
            }, 'unit-modelSets')
            for (let [opt, want] of [[{}, [false, 60]], [{ antialias: true, maxPitch: 85 }, [true, 85]]]) {
                let { o } = createMap('container', opt)
                assert.deepEqual([o.canvasContextAttributes, o.maxPitch], [{ antialias: want[0] }, want[1]]) // MS-view
            }
        }
        finally {
            removeTmp('unit-modelSets')
        }
    })

    it('MS12 建圖失敗: 原因分為未提供 WebGL2 與其他, 內容為原錯誤; 容器清空並釋放繪圖環境', function() {
        let run = (err, exts = []) => {
            let ops = []
            let cvs = exts.map((ext) => ({ getContext: (t) => (ext === null ? null : { getExtension: (s) => (ext && t === 'webgl2' && s === 'WEBGL_lose_context' ? { loseContext: () => ops.push('lose') } : null) }) }))
            let container = { querySelectorAll: (s) => (s === 'canvas' ? cvs : []), replaceChildren: (...a) => ops.push(`clear${a.length}`), removeAttribute: (k) => ops.push(k) }
            return [readMapError(container, err), ops]
        }
        let gpu = Object.assign(new Error('WebGL2 is required'), { name: 'GPUInitializationError' })
        assert.deepEqual(run(gpu), [{ message: 'WebGL2 is required', reason: 'webgl2' }, ['clear0', 'class']]) // MS-err
        assert.deepEqual(run(new Error('boom'), [true, false, null]), [{ message: 'boom', reason: 'other' }, ['lose', 'clear0', 'class']])
        assert.deepEqual([null, undefined, 'x', {}, { message: '' }].map((e) => run(e)[0]), ['null', 'undefined', 'x', '[object Object]', '[object Object]'].map((message) => ({ message, reason: 'other' })))
    })
})
