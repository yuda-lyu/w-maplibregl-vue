<template>
    <div :style="cssVars">

        <!-- 底部資訊列: 左為比例尺與標誌(過寬時由此側裁去), 右為來源文字(放得下才列)與圖資來源鈕; 高度固定 -->
        <div class="clsBar" ref="bar">

            <div class="clsBarLeft">

                <div class="clsBarScale" v-if="scale">
                    <div class="clsBarScaleLine" :style="{ width: scale.width+'px' }"></div>
                    <span>{{ scale.text }}</span>
                </div>

                <template v-for="(logo, k) in list.logos">
                    <div class="clsBarSep" :key="'s'+k" v-if="scale || k > 0"></div>
                    <a class="clsBarLogo" :key="'l'+k" :href="logo.href" :title="logo.title" target="_blank" rel="noopener" v-if="logo.href !== ''">
                        <img :src="logo.src" :alt="logo.title" :style="{ width: logo.width+'px', height: logo.height+'px' }">
                    </a>
                    <img class="clsBarLogo" :key="'l'+k" :src="logo.src" :alt="logo.title" :title="logo.title" :style="{ width: logo.width+'px', height: logo.height+'px' }" v-else>
                </template>

            </div>

            <div class="clsBarRight">

                <div class="clsBarText" v-if="shown.bar !== ''" v-html="shown.bar"></div>

                <button
                    type="button"
                    class="clsBarBtn"
                    :class="{ active: open }"
                    :title="cfg.text.title"
                    :aria-label="cfg.text.title"
                    :aria-expanded="open ? 'true' : 'false'"
                    @click="toggle"
                    v-if="items.length > 0"
                >
                    <svg viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="M11 9h2V7h-2m1 13c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8m0-18A10 10 0 0 0 2 12a10 10 0 0 0 10 10 10 10 0 0 0 10-10A10 10 0 0 0 12 2m-1 15h2v-6h-2v6z"/></svg>
                </button>

            </div>

            <!-- 只供量測單行時之寬度: 全部來源文字、其中不可收合者 -->
            <div class="clsBarMeasure" ref="measureAll" aria-hidden="true" v-html="allHtml"></div>
            <div class="clsBarMeasure" ref="measureKeep" aria-hidden="true" v-html="keepHtml"></div>

        </div>

        <!-- 資訊列之上: 圖資來源面板(逐層列出, 限高並可捲動)與列內放不下之來源文字 -->
        <div class="clsBarFloats" :style="floatsStyle">

            <div class="clsBarFloat clsBarList" :style="{ width: listWidth+'px', maxHeight: listHeight+'px' }" v-if="open">
                <div class="clsBarListHead">
                    <span style="flex:1 1 0; min-width:0;">{{ cfg.text.title }}</span>
                    <button type="button" class="clsBarBtn" :title="cfg.text.close" :aria-label="cfg.text.close" @click="open = false">
                        <svg viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>
                    </button>
                </div>
                <div class="clsBarListBody">
                    <div class="clsBarListItem" :key="k" v-for="(item, k) in items">
                        <div class="clsBarListName">{{ item.label }}</div>
                        <div v-html="item.html"></div>
                    </div>
                </div>
            </div>

            <div class="clsBarFloat clsBarNote" ref="note" :style="{ maxHeight: noteHeight+'px' }" v-html="shown.note" v-if="shown.note !== ''"></div>

        </div>

    </div>
</template>

<script>
import each from 'lodash-es/each.js'
import isEqual from 'lodash-es/isEqual.js'
import { listAttributionItems } from '../js/attributionItems.mjs'
import { calcTextRoom, calcFloatRange, NOTE_ZONE, PAD } from '../js/attributionLayout.mjs'
import { cleanAttribution } from '../js/cleanAttribution.mjs'

const LINE_HEIGHT = 16 //列內與浮動框之行高
const NOTE_FRAME = 22 //浮動文字之左右內距與框線
const ROW_GAP = 8 //圖資來源面板與浮動文字之間距(同 .clsBarFloats 之 row-gap)

//各段文字併為一行: 相同者只列一次
function joinPieces(items) {
    return [...new Set(items.flatMap((v) => v.pieces))].join(' | ')
}

/**
 * CmpAttributionBar
 * 套件內建之底部資訊列(opt.panelAttribution.type 為 'bar'): 比例尺、底圖服務之標誌、來源文字與圖資來源面板排成一列(規則帳本 R24).
 * 來源文字放得下即列於列內; 放不下時浮於列上 cfg.showMs 毫秒, 或至使用者操作地圖為止, 其後收進圖資來源面板; 不可收合者一直顯示.
 * 來源由本元件自地圖列出: 監聽與計算只於本元件掛載期間存在, 不用資訊列者沒有任何額外計算.
 */
export default {
    props: {
        map: { type: Object, required: true }, //MapLibre 地圖實例
        baseMaps: { type: Array, default: () => [] }, //現行底圖清單
        cfg: { type: Object, required: true }, //computePanelAttribution 之結果
        scale: { type: Object, default: null }, //computeScaleBar 之結果, null 為不顯示
        getRoot: { type: Function, required: true }, //取得圖台根節點
        panelsOrder: { type: Array, default: () => [] }, //四角各面板之堆疊順序
    },
    data() {
        return {
            list: { items: [], logos: [] }, //listAttributionItems 之結果
            root: { width: 0, height: 0 }, //圖台尺寸, 未量得(如圖台隱藏中)者為 0
            panels: [], //四角各面板之位置
            widthAll: 0, //全部來源文字單行時之寬
            widthKeep: 0, //不可收合者單行時之寬
            expired: false, //放不下之來源文字是否已可收起
            open: false,
        }
    },
    computed: {

        /** 有來源文字之各項(已清除), 即圖資來源面板之各列 */
        items() {
            return this.list.items.map((v) => {
                let pieces = [...new Set(v.htmls.map(cleanAttribution))].filter((s) => s !== '')
                let label = this.cfg.text[v.kind]
                return { pieces, html: pieces.join(' | '), label: v.name === '' ? label : `${label}：${v.name}`, inline: v.inline, collapsible: v.collapsible }
            }).filter((v) => v.pieces.length > 0)
        },
        allHtml() {
            return joinPieces(this.items.filter((v) => v.inline))
        },
        keepHtml() {
            return joinPieces(this.items.filter((v) => v.inline && !v.collapsible))
        },

        room() {
            return calcTextRoom(this.root.width, !!this.scale, this.list.logos.map((v) => v.width))
        },
        fitsAll() {
            return this.widthAll <= this.room
        },
        /** 是否有一直浮於列上之來源文字: 不可收合者於列內放不下 */
        noteKept() {
            return this.root.width > 0 && this.keepHtml !== '' && this.widthKeep > this.room
        },

        /** 列內與浮動之來源文字(擇一, 另一為空字串); 圖資來源面板開啟時, 可收合者改由面板列出 */
        shown() {
            if (this.root.width === 0) return { bar: '', note: '' }
            if (this.fitsAll) return { bar: this.allHtml, note: '' }
            if (!this.expired && !this.open) return { bar: '', note: this.allHtml }
            return this.widthKeep <= this.room ? { bar: this.keepHtml, note: '' } : { bar: '', note: this.keepHtml }
        },

        /** 浮動框可用之左右範圍 */
        range() {
            let height = NOTE_ZONE
            if (this.open) height = this.shown.note === '' ? this.listHeight : Math.min(this.listHeight + ROW_GAP + NOTE_ZONE, this.roomHeight)
            let width = this.open ? this.cfg.maxWidth : (this.expired ? this.widthKeep : this.widthAll) + NOTE_FRAME
            return calcFloatRange(this.root, this.panels, { barHeight: this.cfg.height, height, width })
        },
        roomHeight() {
            return Math.max(this.root.height - this.cfg.height - PAD * 2, 0)
        },
        listHeight() {
            return Math.min(this.cfg.maxHeight, this.roomHeight)
        },
        /** 浮動文字之最大高度: 超過者於框內捲動, 不超出圖台上緣; 與面板並存者各占一半 */
        noteHeight() {
            return this.open ? Math.max((this.roomHeight - ROW_GAP) / 2, 0) : this.roomHeight
        },
        listWidth() {
            return Math.min(this.cfg.maxWidth, this.range.width)
        },
        floatsStyle() {
            return { right: `${this.range.right}px`, bottom: `${this.cfg.height + PAD}px`, maxWidth: `${this.range.width}px`, maxHeight: `${this.roomHeight}px` }
        },
        cssVars() {
            let c = this.cfg
            return {
                '--wmb-h': `${c.height}px`,
                '--wmb-bg': c.backgroundColor,
                '--wmb-line': c.lineColor,
                '--wmb-text': c.textColor,
                '--wmb-text2': c.textColorSecondary,
                '--wmb-active': c.iconColorActive,
            }
        },

    },
    watch: {
        //底圖清單換新(名稱、標誌與是否直接列出等欄位之改變不經地圖事件)、直接列出之種類改變
        'baseMaps': 'schedule',
        'cfg.inlineKinds': 'schedule',
        'cfg.showMs': 'setTimer',
        'allHtml': 'restart',
        fitsAll(v) {
            if (v) this.restart() //放得下後又變窄者, 重新顯示一次
        },
        items(v) {
            if (v.length === 0) this.open = false
        },
        'noteKept': 'onNoteSize',
        'open': 'layout',
        'panelsOrder': 'layout', //角落內之面板換序, 角落之尺寸不變而無尺寸通知
    },
    mounted() {
        //非響應式之實例屬性: handlers、frame(待重新列出之重繪)、noteEl(觀察中之浮動文字)、seen(浮動文字是否在畫面上)、timer、inClick
        this.handlers = {
            styledata: this.schedule, //圖層增刪、顯隱
            sourcedata: (e) => {
                if (e.sourceDataType === 'metadata' || e.sourceDataType === 'visibility') this.schedule() //來源之說明(TileJSON)取得; 圖磚載入者不改變來源
            },
            terrain: this.schedule,
            movestart: this.onUse,
            click: this.onUse,
        }
        each(this.handlers, (f, k) => {
            this.map.on(k, f)
        })
        let root = this.getRoot()
        root.addEventListener('click', this.onRootClick, true)
        document.addEventListener('visibilitychange', this.setTimer)
        this.sizeObserver = new ResizeObserver(this.layout)
        //資訊列本身: 其高改變時, 底部兩角之面板隨之移動而尺寸不變
        each([root, this.$refs.bar, this.$refs.measureAll, this.$refs.measureKeep, ...root.querySelectorAll('.clsCorner')], (el) => {
            this.sizeObserver.observe(el)
        })
        this.noteObserver = new IntersectionObserver((entries) => {
            let e = entries.filter((v) => v.target === this.noteEl).pop() //已換掉之元素, 其通知可能晚到
            if (!e) return
            this.seen = e.intersectionRatio >= 0.5
            this.setTimer()
        }, { threshold: 0.5 })
        this.noteSizer = new ResizeObserver(this.onNoteSize)
        this.refresh() //尺寸於開始觀察後之首次通知量得
    },
    updated() {
        this.syncNote()
    },
    beforeDestroy() {
        each(this.handlers, (f, k) => {
            this.map.off(k, f)
        })
        this.getRoot().removeEventListener('click', this.onRootClick, true)
        document.removeEventListener('visibilitychange', this.setTimer)
        this.sizeObserver.disconnect()
        this.noteObserver.disconnect()
        this.noteSizer.disconnect()
        cancelAnimationFrame(this.frame)
        clearTimeout(this.timer)
        clearTimeout(this.clickTimer)
    },
    methods: {

        toggle() {
            this.open = !this.open
            if (this.open) this.expired = true //面板已列出全部來源
        },

        // ===== 來源清單 =====

        //重新列出來源: 地圖事件發得很頻繁, 併為每個畫面重繪至多一次
        schedule() {
            if (this.frame) return
            this.frame = requestAnimationFrame(() => {
                this.frame = 0
                this.refresh()
            })
        },
        refresh() {
            let list = listAttributionItems(this.map, this.baseMaps, this.cfg.inlineKinds)
            if (!isEqual(this.list, list)) this.list = Object.freeze(list)
        },

        // ===== 浮動文字之計時 =====

        //來源文字改變: 重新顯示與計時
        restart() {
            this.expired = false
            this.setTimer()
        },
        //自浮動文字真正顯示於畫面起算; 圖台隱藏、捲出畫面、切到其他頁籤者不計, 再次顯示時重新起算
        setTimer() {
            clearTimeout(this.timer)
            if (!this.seen || this.expired || document.hidden) return
            this.timer = setTimeout(() => {
                this.expired = true
            }, this.cfg.showMs)
        },
        //浮動文字之元素出現、換新或消失時, 改為觀察現行之元素
        syncNote() {
            let el = this.$refs.note || null
            if (el === this.noteEl) return
            if (this.noteEl) {
                this.noteObserver.unobserve(this.noteEl)
                this.noteSizer.unobserve(this.noteEl)
            }
            this.noteEl = el
            this.seen = false
            this.setTimer()
            if (!el) return
            this.noteObserver.observe(el)
            this.noteSizer.observe(el)
            this.layout()
        },
        //使用者操作地圖, 浮動文字即收起。拖曳、鍵盤、點擊之事件帶有 originalEvent; 單次滾輪者不一定帶, 另以滾輪縮放中判斷; 縮放按鈕與指北針者為點擊之同一輪內開始之移動
        onUse(e) {
            if (this.noteEl && (e.originalEvent || this.inClick || this.map.scrollZoom.isZooming())) this.expired = true
        },
        onRootClick() {
            this.inClick = true
            clearTimeout(this.clickTimer)
            this.clickTimer = setTimeout(() => {
                this.inClick = false
            }, 0)
        },

        // ===== 一直浮著之來源文字所占之高度 =====

        //該高度可能已改變: 由圖台元件於延後後以 getNoteHeight 取當下之值
        onNoteSize() {
            this.$emit('note-size')
        },
        /** 一直浮著之來源文字於列上所占之高度(含與列之間距), 沒有者為 0; 會自行收起者不計 */
        getNoteHeight() {
            let el = this.$refs.note
            return this.noteKept && el ? el.offsetHeight + PAD : 0
        },

        // ===== 版面 =====

        //量測圖台、來源文字與四角面板; 皆不受資訊列本身之顯示內容影響, 故不會來回切換。以 offset 系列取值: 不受外層之縮放(transform)影響
        layout() {
            let root = this.getRoot()
            this.root = { width: root.clientWidth, height: root.clientHeight }
            let measure = (el) => {
                if (el.offsetHeight >= LINE_HEIGHT * 2) return Infinity //含換行者不列於列內
                return el.offsetWidth + 1 //offsetWidth 為四捨五入之值
            }
            this.widthAll = measure(this.$refs.measureAll)
            this.widthKeep = measure(this.$refs.measureKeep)
            let panels = [...root.querySelectorAll('.clsCorner > *')].filter((el) => el.offsetWidth > 0).map((el) => {
                let c = el.parentElement
                let left = c.offsetLeft + el.offsetLeft
                let top = c.offsetTop + el.offsetTop
                return { left, right: left + el.offsetWidth, top, bottom: top + el.offsetHeight, side: /left/.test(c.className) ? 'left' : 'right', zoom: !!el.querySelector('.clsZoomBtn') }
            })
            if (!isEqual(this.panels, panels)) this.panels = panels
        },

    },
}
</script>

<style scoped>
/* 高於四角面板(z-index:10) */
.clsBar { position:absolute; z-index:11; left:0; right:0; bottom:0; height:var(--wmb-h); box-sizing:border-box; padding:0 10px; display:flex; align-items:center; column-gap:12px; overflow:hidden; white-space:nowrap; background:var(--wmb-bg); backdrop-filter:blur(10px); border-top:1px solid var(--wmb-line); }
.clsBar, .clsBarFloats { font-size:11px; line-height:16px; font-family:'Microsoft JhengHei','Avenir','Helvetica'; color:var(--wmb-text); }

.clsBarLeft { flex:0 1 auto; min-width:0; overflow:hidden; display:flex; align-items:center; column-gap:12px; }
.clsBarScale { flex:none; display:flex; align-items:center; column-gap:6px; font-variant-numeric:tabular-nums; }
.clsBarScaleLine { height:6px; box-sizing:border-box; border:1px solid var(--wmb-text); border-top:none; }
.clsBarSep { flex:none; width:1px; height:14px; background:var(--wmb-line); }
.clsBarLogo { flex:none; display:block; }
.clsBarLogo img { display:block; }

.clsBarRight { flex:none; margin-left:auto; display:flex; align-items:center; column-gap:12px; }
.clsBarText { flex:none; }
.clsBarMeasure { position:absolute; left:0; top:0; visibility:hidden; pointer-events:none; }

.clsBarBtn { flex:none; display:flex; padding:0; border:none; border-radius:50%; background:none; color:inherit; cursor:pointer; }
.clsBarBtn:hover { background:var(--wmb-line); box-shadow:0 0 0 3px var(--wmb-line); }
.clsBarBtn.active { color:var(--wmb-active); }

/* 自下緣往上堆疊; 面板與浮動文字並存時, 面板讓出高度 */
.clsBarFloats { position:absolute; z-index:12; display:flex; flex-direction:column; justify-content:flex-end; align-items:flex-end; row-gap:8px; pointer-events:none; }
.clsBarFloat { box-sizing:border-box; max-width:100%; background:var(--wmb-bg); backdrop-filter:blur(10px); border:1px solid var(--wmb-line); border-radius:4px; box-shadow:0 4px 14px rgba(0,0,0,0.25); pointer-events:auto; }
.clsBarNote { flex:none; padding:5px 10px; overflow-wrap:anywhere; overflow-y:auto; overscroll-behavior:contain; scrollbar-width:thin; scrollbar-color:var(--wmb-text2) transparent; }

.clsBarList { flex:0 1 auto; min-height:0; display:flex; flex-direction:column; }
.clsBarListHead { flex:none; height:30px; box-sizing:border-box; padding:0 8px 0 10px; display:flex; align-items:center; font-size:12.8px; border-bottom:1px solid var(--wmb-line); }
.clsBarListBody { flex:1 1 auto; min-height:0; padding:4px 0; overflow-y:auto; overscroll-behavior:contain; scrollbar-width:thin; scrollbar-color:var(--wmb-text2) transparent; }
.clsBarListItem { padding:4px 10px; overflow-wrap:anywhere; }
.clsBarListName { color:var(--wmb-text2); }

::v-deep .clsBar sup, ::v-deep .clsBar sub, ::v-deep .clsBarFloats sup, ::v-deep .clsBarFloats sub { line-height:0; }
::v-deep .clsBarText a, ::v-deep .clsBarNote a, ::v-deep .clsBarListItem a { color:inherit; text-decoration:none; }
::v-deep .clsBarText a:hover, ::v-deep .clsBarNote a:hover, ::v-deep .clsBarListItem a:hover { text-decoration:underline; }
</style>
