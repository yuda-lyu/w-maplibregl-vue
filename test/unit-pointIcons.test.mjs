// unit: 點集合之更新次序與圖標圖片之回收——圖片載入先後與更新先後不同時, 點位、圖片、彈窗內容皆為最新; 沒有任何點使用之圖片移除
//
// 元件之正規化、繪製與圖片登錄皆以原始碼執行, 只換掉彈窗與瀏覽器之 Image、canvas。圖片何時載入完成由案例決定
// 規格句(以下代稱):
//   J-seq  sgud/rule/rulebook_opts.md 之 R21: 點集合之繪製序號於整張圖台單調遞增, 不因移除而重來
//   J-icon R21: 圖片鍵沒有任何點使用時移除圖片; 集合移除時一併移除; 仍在載入者完成後不留下
//   J-track R30: 每一個資料圖層與來源皆在元件之追蹤紀錄內, 不論圖標何時載完、其間有無其他型別重繪; 重繪某型別只替換該型別自己之條目
import assert from 'assert/strict'
import { computeClusterOpts } from '../src/js/configProcessor.mjs'
import { registerIconImage, dropIconImage } from '../src/js/iconImages.mjs'
import { hasPendingPointSets } from '../src/js/layerRenderers.mjs'
import { loadWithStubs, removeTmp } from './tools/loadWithStubs.mjs'


describe('unit-pointIcons', function() {
    let C = null
    let box = globalThis.__pointIcons = { popups: [], pm: null }
    let g0 = { Image: globalThis.Image, document: globalThis.document }
    let imgs = []

    before(async function() {
        box.pm = await loadWithStubs('src/js/popupManager.mjs', { 'maplibre-gl': 'export class Popup {}' }, 'unit-pointIcons')
        C = (await loadWithStubs('src/components/WMaplibreglVue.vue', {
            './CmpPopupResizable.vue': 'export default {}',
            'maplibre-gl/dist/maplibre-gl.css': null,
            '../js/popupManager.mjs': `let box = globalThis.__pointIcons
                export const createDirectionalPopup = () => ({ remove() {} })
                export const recheckSinglePopupDir = (map, p) => p
                export const hasPopupSlot = () => false
                export const registerIconImage = (...a) => box.pm.registerIconImage(...a)`,
        }, 'unit-pointIcons')).default
        globalThis.Image = class {
            constructor() {
                imgs.push(this)
            }
        }
        //圖片內容以來源字串之末字代表
        globalThis.document = {
            createElement: () => ({
                getContext: () => {
                    let img = null
                    return {
                        drawImage(v) {
                            img = v
                        },
                        getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4).fill(img.src.charCodeAt(img.src.length - 1)) }),
                    }
                },
            }),
        }
    })

    beforeEach(function() {
        imgs = []
    })

    after(function() {
        for (let [k, v] of Object.entries(g0)) {
            if (v === undefined) delete globalThis[k]
            else globalThis[k] = v
        }
        delete globalThis.__pointIcons
        removeTmp('unit-pointIcons')
    })

    const tick = () => new Promise((resolve) => setImmediate(resolve))
    const icon = (c) => `data:image/png;base64,${c}`

    //假地圖: 圖片、來源、圖層各存一份; idle 事件由 idle() 觸發
    function genMap() {
        let images = {}
        let sources = {}
        let layers = {}
        let onces = []
        return {
            style: {},
            images,
            sources,
            layers,
            idle: () => onces.splice(0).forEach((f) => f()),
            waiting: () => onces.length,
            once: (t, f) => {
                assert.equal(t, 'idle')
                onces.push(f)
            },
            on: () => {},
            off: () => {},
            hasImage: (k) => Object.hasOwn(images, k),
            addImage: (k, v) => {
                images[k] = v
            },
            removeImage: (k) => {
                assert.ok(Object.hasOwn(images, k), `移除不存在之圖片 ${k}`)
                delete images[k]
            },
            getSource: (id) => sources[id],
            addSource: (id, spec) => {
                sources[id] = {
                    ...spec,
                    setData(d) {
                        sources[id].data = d
                    }
                }
            },
            removeSource: (id) => {
                delete sources[id]
            },
            getLayer: (id) => layers[id],
            addLayer: (l) => {
                layers[l.id] = l
            },
            removeLayer: (id) => {
                delete layers[id]
            },
            setLayoutProperty: () => {},
        }
    }

    //一個圖台: set 為使用端改 opt.pointSets; finish 使第 i 次載入完成
    function genStage() {
        let map = genMap()
        let clicks = []
        let vm = {
            opt: { pointSets: [], pointSetsClick: (e) => clicks.push(e.point.title) },
            map,
            mapLoaded: true,
            pointSets: [],
            trackedSourceIds: [],
            trackedLayerIds: [],
            clusterOpts: computeClusterOpts({}),
            displayOrderByType: false,
            $refs: {},
            $nextTick: (f) => f(),
            changeItemsDebounce() {},
            hideFeatureTooltip() {},
            scheduleRaiseFeatureLayers() {},
            syncSetsVisible: C.methods.syncSetsVisible,
            processSetsChange: C.methods.processSetsChange,
            drawSets: C.methods.drawSets,
            renderSetsByType: C.methods.renderSetsByType,
            renderPointSets: C.methods.renderPointSets,
        }
        let handlers = {}
        map.on = (t, lid, f) => {
            handlers[`${t} ${lid}`] = f
        }
        let data = (kid) => map.sources[`point-${kid}-src`].data.features
        return {
            map,
            vm,
            set: (sets) => {
                vm.opt.pointSets = sets
                C.methods.changePointSets.call(vm)
            },
            finish: async (i) => {
                imgs[i].onload()
                await tick()
            },
            //畫面上第一個點之 [經度, 圖片內容, 點擊所得之標題]
            read: (kid) => {
                let f = data(kid)[0]
                handlers[`click point-${kid}-symbol`]({ features: [f] })
                let im = map.images[f.properties._iconKey]
                return [f.geometry.coordinates[0], im ? String.fromCharCode(im.data[0]) : null, clicks.pop()]
            },
            keys: () => Object.keys(map.images).sort(),
        }
    }
    //一組一點之圖標集合: c 為圖片內容, 經度與標題隨之
    const LNG = { A: 10, B: 20, C: 30 }
    const mk = (c, o = {}) => ({ key: 's', type: 'icon', iconSrc: icon(c), iconSize: [20, 20], iconAnchor: [10, 20], points: [{ latLng: [0, LNG[c]], title: c }], ...o })
    const shown = (c) => [LNG[c], c, c]

    describe('更新次序', function() {

        it('圖片載入中移除集合, 再以同一 key 加回新內容: 新舊兩次載入不論先後, 皆為新內容', async function() {
            for (let order of [[0, 1], [1, 0]]) {
                imgs = []
                let s = genStage()
                s.set([mk('A')])
                s.set([])
                s.set([mk('B')])
                for (let i of order) await s.finish(i)
                assert.deepEqual(s.read('k-s'), shown('B'), JSON.stringify(order)) //J-seq
                s.map.idle()
                assert.deepEqual(s.keys(), ['point-icon-ps-k-s'])
            }
        })

        it('隱藏後再顯示而其間改內容者同此', async function() {
            for (let order of [[0, 1], [1, 0]]) {
                imgs = []
                let s = genStage()
                s.set([mk('A')])
                s.set([mk('A', { visible: false })])
                s.set([mk('B')])
                for (let i of order) await s.finish(i)
                assert.deepEqual(s.read('k-s'), shown('B'), JSON.stringify(order)) //J-seq
            }
        })

        it('連續更新三次, 六種載入完成先後皆為第三次之內容; 最後一次載入完成前不出現較舊者', async function() {
            for (let order of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) {
                imgs = []
                let s = genStage()
                for (let c of ['A', 'B', 'C']) s.set([mk(c)])
                for (let i of order) {
                    await s.finish(i)
                    if (order.indexOf(2) > order.indexOf(i)) assert.equal(s.map.sources['point-k-s-src'], undefined, JSON.stringify(order))
                    else assert.deepEqual(s.read('k-s'), shown('C'), JSON.stringify(order)) //J-seq
                }
            }
        })

        it('已顯示 A 而 B 載入中改回 A: 其後 B 載入完成亦不取代', async function() {
            let s = genStage()
            s.set([mk('A')])
            await s.finish(0)
            assert.deepEqual(s.read('k-s'), shown('A'))
            s.set([mk('B')])
            s.set([mk('A')])
            await tick()
            assert.deepEqual(s.read('k-s'), shown('A')) //J-seq
            await s.finish(1)
            assert.deepEqual(s.read('k-s'), shown('A')) //J-seq
        })

        it('沒有圖片之圓點: 內容未變者不重畫, 改變者立即為新內容', async function() {
            let s = genStage()
            let circle = (lng) => ({ key: 's', points: [{ latLng: [0, lng], title: 'x' }] })
            s.set([circle(1), { key: 'other', points: [] }])
            let d0 = s.map.sources['point-k-s-src'].data
            s.set([circle(1), { key: 'other', points: [{ latLng: [0, 5] }] }])
            assert.equal(s.map.sources['point-k-s-src'].data, d0)
            s.set([circle(2)])
            assert.equal(s.map.sources['point-k-s-src'].data.features[0].geometry.coordinates[0], 2)
        })
    })

    describe('與他型重繪交錯(圖標之圖層於載完後才加入)', function() {

        //圖標一組與折線一組; line 為使用端改 opt.polylineSets
        function genBoth() {
            let s = genStage()
            Object.assign(s.vm, { polylineSets: [], renderPolylineSets: C.methods.renderPolylineSets, redrawPointSets: C.methods.redrawPointSets })
            s.line = (lng) => {
                s.vm.opt.polylineSets = lng === null ? [] : [{ title: 'L', latLngs: [[23, lng], [24, lng]] }]
                C.methods.changePolylineSets.call(s.vm)
            }
            //已追蹤者與地圖上者(皆排序)
            s.track = () => [[...s.vm.trackedLayerIds].sort(), [...s.vm.trackedSourceIds].sort()]
            s.onMap = () => [Object.keys(s.map.layers).sort(), Object.keys(s.map.sources).sort()]
            return s
        }

        it('圖標載入途中他型重繪、隱藏或移除: 載完後地圖上之資料圖層與來源皆在追蹤紀錄內, 不多也不少', async function() {
            for (let [label, before, during] of [
                ['其間首次繪製', [], [121]],
                ['其間重繪', [120], [121, 122]],
                ['其間移除', [120], [null]],
            ]) {
                imgs = []
                let s = genBoth()
                before.forEach(s.line)
                s.set([mk('A'), { key: 'c', points: [{ latLng: [0, 1] }] }])
                during.forEach(s.line)
                await s.finish(0)
                assert.deepEqual(s.track(), s.onMap(), label) //J-track
                assert.equal(s.track()[0].includes('point-k-s-symbol'), true, label)
                //其後他型再重繪: 只替換自己之條目
                s.line(125)
                assert.deepEqual(s.track(), s.onMap(), label)
                s.set([])
                assert.deepEqual([s.track(), s.track()[0].some((id) => id.startsWith('point-'))], [s.onMap(), false], label)
            }
        })

        it('圖標載入途中他型重繪, 其後開啟、關閉叢集: 圖標型點集合之來源依現行設定重建', async function() {
            let s = genBoth()
            s.line(120)
            s.set([mk('A')])
            s.line(null) //其間移除: 追蹤紀錄之條目數變少
            await s.finish(0)
            for (let clusterPoints of [true, false]) {
                s.vm.clusterOpts = computeClusterOpts({ clusterPoints })
                s.vm.redrawPointSets()
                await tick()
                assert.equal(!!s.map.sources['point-k-s-src'].cluster, clusterPoints) //J-track
                assert.deepEqual(s.track(), s.onMap())
            }
            assert.deepEqual(s.read('k-s'), shown('A'))
        })
    })

    describe('繪圖環境遺失期間(R29)', function() {

        it('圖標於遺失期間載完者不動地圖且不警告, 列為尚未繪製; 恢復後重繪即顯示。已繪製、隱藏、沒有點集合者不列', async function() {
            let warn0 = console.warn
            let warns = []
            console.warn = (...a) => warns.push(a)
            try {
                let s = genStage()
                assert.equal(hasPendingPointSets(s.map, []), false)
                assert.equal(hasPendingPointSets(s.map, undefined), false)
                s.set([mk('A'), mk('B', { key: 't', visible: false })])
                assert.equal(hasPendingPointSets(s.map, s.vm.pointSets), true) //載入中
                //遺失: 引擎清空 style
                s.map.style = null
                s.vm.lost = { todo: {} }
                await s.finish(0)
                assert.deepEqual([s.keys(), Object.keys(s.map.sources), Object.keys(s.map.layers), warns], [[], [], [], []])
                assert.equal(hasPendingPointSets(s.map, s.vm.pointSets), true)
                //恢復
                s.map.style = {}
                s.vm.lost = null
                s.vm.renderPointSets()
                await s.finish(1)
                assert.deepEqual(s.read('k-s'), shown('A'))
                assert.equal(hasPendingPointSets(s.map, s.vm.pointSets), false)
                //沒有識別碼之組, 同繪製時以索引代之
                s.vm.pointSets = [{ ...s.vm.pointSets[0], kid: undefined }]
                s.vm.renderPointSets()
                assert.equal(hasPendingPointSets(s.map, s.vm.pointSets), true)
                await s.finish(2)
                assert.equal(hasPendingPointSets(s.map, s.vm.pointSets), false)
            }
            finally {
                console.warn = warn0
            }
        })

        it('圖標已登錄而繪製前遺失者(樣式已恢復而尚未載完)不繪製', async function() {
            let s = genStage()
            s.set([mk('A')])
            s.vm.lost = { todo: {} }
            await s.finish(0)
            assert.deepEqual([Object.keys(s.map.sources), hasPendingPointSets(s.map, s.vm.pointSets)], [[], true])
        })
    })

    describe('圖片之回收', function() {

        //自給尺寸之點, 尺寸不同即為不同圖片鍵
        const sized = (w) => mk('A', { points: [{ latLng: [0, w], iconSize: [w, 20] }] })

        it('連續改點之圖標尺寸: 只留現行者之圖片; 集合移除後為 0', async function() {
            let s = genStage()
            for (let [i, w] of [30, 31, 32].entries()) {
                s.set([sized(w)])
                await s.finish(i)
                assert.equal(s.map.waiting(), i === 0 ? 0 : 1, '沒有舊圖片者不等待地圖靜止')
                s.map.idle()
                assert.deepEqual(s.keys(), [`point-icon-psz-${w}x20-k-s`]) //J-icon
            }
            s.set([])
            assert.deepEqual(s.keys(), []) //J-icon: 集合移除者立即移除
        })

        it('換圖片鍵者, 舊圖片待地圖靜止後才移除: 其前仍有舊圖磚引用', async function() {
            let s = genStage()
            s.set([sized(30)])
            await s.finish(0)
            s.set([sized(31)])
            assert.deepEqual(s.keys(), ['point-icon-psz-30x20-k-s'], '新圖片載入中, 畫面仍為舊者')
            await s.finish(1)
            assert.deepEqual(s.keys(), ['point-icon-psz-30x20-k-s', 'point-icon-psz-31x20-k-s'])
            s.map.idle()
            assert.deepEqual(s.keys(), ['point-icon-psz-31x20-k-s']) //J-icon
        })

        it('地圖物件沒有 once 者, 舊圖片立即移除', async function() {
            let s = genStage()
            delete s.map.once
            s.set([sized(30)])
            await s.finish(0)
            s.set([sized(31)])
            await s.finish(1)
            assert.deepEqual(s.keys(), ['point-icon-psz-31x20-k-s']) //J-icon
        })

        it('等待移除期間又改回使用舊圖片者, 不移除', async function() {
            let s = genStage()
            s.set([sized(30)])
            await s.finish(0)
            s.set([sized(31)])
            await s.finish(1)
            s.set([sized(30)])
            await tick()
            assert.equal(imgs.length, 2, '圖片仍在, 不重新載入')
            s.map.idle()
            assert.deepEqual(s.keys(), ['point-icon-psz-30x20-k-s']) //J-icon
        })

        it('由圖標改為圓點者, 圖片移除', async function() {
            let s = genStage()
            s.set([mk('A')])
            await s.finish(0)
            s.set([mk('A', { type: 'circle' })])
            s.map.idle()
            assert.deepEqual(s.keys(), []) //J-icon
        })

        it('兩個集合共用預設圖標: 移除其一不影響另一, 兩者皆移除後才移除', async function() {
            let s = genStage()
            let def = (key) => ({ key, type: 'icon', points: [{ latLng: [0, 1], title: key }] })
            s.set([def('a'), def('b')])
            assert.equal(imgs.length, 1, '同一圖片只載入一次')
            await s.finish(0)
            s.set([def('b')])
            s.map.idle()
            assert.deepEqual([s.keys(), s.map.sources['point-k-b-src'].data.features.length], [['point-icon-default'], 1]) //J-icon
            s.set([])
            assert.deepEqual(s.keys(), []) //J-icon
        })

        it('載入中即移除集合: 完成後不留下; 其後以同內容加回者仍得圖片', async function() {
            let s = genStage()
            s.set([mk('A')])
            s.set([])
            await s.finish(0)
            assert.deepEqual([s.keys(), Object.keys(s.map.sources)], [[], []]) //J-icon
            s.set([mk('A')])
            await s.finish(1)
            assert.deepEqual([s.keys(), s.read('k-s')], [['point-icon-ps-k-s'], shown('A')])
        })

        it('載入中移除後立即以同內容加回: 沿用載入中之那一次, 圖片留下', async function() {
            let s = genStage()
            s.set([mk('A')])
            s.set([])
            s.set([mk('A')])
            assert.equal(imgs.length, 1)
            await s.finish(0)
            assert.deepEqual([s.keys(), s.read('k-s')], [['point-icon-ps-k-s'], shown('A')]) //J-icon
        })

        it('載入中換圖片鍵: 先換掉者完成後不留下', async function() {
            for (let order of [[0, 1], [1, 0]]) {
                imgs = []
                let s = genStage()
                s.set([sized(30)])
                s.set([sized(31)])
                for (let i of order) await s.finish(i)
                s.map.idle()
                assert.deepEqual(s.keys(), ['point-icon-psz-31x20-k-s'], JSON.stringify(order)) //J-icon
            }
        })

        it('隱藏中之集合保留其圖片: 再顯示時不重新載入; 隱藏中移除者一併移除', async function() {
            let s = genStage()
            s.set([mk('A')])
            await s.finish(0)
            s.set([mk('A', { visible: false })])
            s.map.idle()
            assert.deepEqual([s.keys(), Object.keys(s.map.sources)], [['point-icon-ps-k-s'], []])
            s.set([mk('A')])
            await tick()
            assert.deepEqual([imgs.length, s.read('k-s')], [1, shown('A')])
            s.set([mk('A', { visible: false })])
            s.set([])
            assert.deepEqual(s.keys(), []) //J-icon
        })

        it('等待移除期間地圖已銷毀者, 不呼叫地圖方法', async function() {
            let s = genStage()
            s.set([sized(30)])
            await s.finish(0)
            s.set([sized(31)])
            await s.finish(1)
            delete s.map.style
            s.map.hasImage = () => {
                throw new Error('地圖已銷毀')
            }
            s.map.idle()
        })
    })

    describe('圖片之登錄與移除(直接呼叫)', function() {
        let map = null
        let log = []
        let doc = null
        let warn0 = console.warn
        let warns = []
        const reg = (c) => registerIconImage(map, 'k', icon(c), 2, 3)

        beforeEach(function() {
            log = []
            warns = []
            map = genMap()
            for (let k of ['addImage', 'removeImage']) {
                let f = map[k]
                map[k] = (...a) => {
                    log.push([k, ...a])
                    f(...a)
                }
            }
            doc = globalThis.document
            globalThis.document = {
                createElement: (tag) => {
                    log.push(['createElement', tag])
                    let c = {
                        getContext: (t) => {
                            log.push(['getContext', t, c.width, c.height])
                            return {
                                drawImage: (img, ...a) => log.push(['drawImage', img.src, ...a]),
                                getImageData: (...a) => {
                                    log.push(['getImageData', ...a])
                                    return { data: new Uint8ClampedArray([1, 2, 3, 4]) }
                                },
                            }
                        },
                    }
                    return c
                },
            }
            console.warn = (...a) => {
                warns.push(a)
            }
        })

        afterEach(function() {
            globalThis.document = doc
            console.warn = warn0
        })

        it('以指定尺寸繪製後登錄; 同鍵換內容者先移除舊者再登錄', async function() {
            let draw = (c) => [['createElement', 'canvas'], ['getContext', '2d', 2, 3], ['drawImage', icon(c), 0, 0, 2, 3], ['getImageData', 0, 0, 2, 3]]
            let added = ['addImage', 'k', { width: 2, height: 3, data: new Uint8Array([1, 2, 3, 4]) }]
            let pm = reg('A')
            imgs[0].onload()
            await pm
            assert.deepEqual(log, [...draw('A'), added])
            log = []
            pm = reg('B')
            imgs[1].onload()
            await pm
            assert.deepEqual([log, warns], [[...draw('B'), ['removeImage', 'k'], added], []])
        })

        it('圖片已不在地圖上者(被他人移除, 或本元件移除後他人以同鍵加入), 同內容亦重新載入並登錄', async function() {
            let pm = reg('A')
            imgs[0].onload()
            await pm
            map.removeImage('k')
            pm = reg('A')
            assert.equal(imgs.length, 2)
            imgs[1].onload()
            await pm
            assert.equal(map.images.k.width, 2)
            dropIconImage(map, 'k') //J-icon
            assert.deepEqual(Object.keys(map.images), [])
            map.addImage('k', '他人')
            pm = reg('A')
            assert.equal(imgs.length, 3)
            imgs[2].onload()
            await pm
            assert.equal(map.images.k.width, 2)
        })

        it('沒有地圖、載入失敗、登錄時拋錯者, Promise 皆完成; 登錄拋錯者警告一次。移除未登錄過之鍵不拋錯', async function() {
            assert.ok(registerIconImage(null, 'k', icon('A'), 2, 3) instanceof Promise)
            let pm = reg('A')
            imgs[0].onerror()
            await pm
            map.addImage = () => {
                throw new Error('登錄')
            }
            pm = reg('A')
            imgs[1].onload()
            await pm
            assert.deepEqual([warns.length, Object.keys(map.images)], [1, []])
            dropIconImage(genMap(), 'k')
        })
    })
})
