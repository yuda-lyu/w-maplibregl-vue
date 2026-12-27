<template>

    <!-- 單一根元素: 指標之監聽於掛載時綁在根元素, 切換 resizable 後仍有效; resizable 為 false 時無樣式、無把手 -->
    <div :style="resizable ? rootStyle() : ''">

        <div
            v-for="dir in dirs"
            :key="dir"
            ref="handles"
            :class="['rpf-handle', dir]"
            :data-dir="dir"
            @mousedown.prevent.stop
        ></div>

        <slot></slot>

    </div>

</template>

<script>
import domDragPointer from 'wsemi/src/domDragPointer.mjs'


//把手之方向, 亦為其排列次序
const DIRS = ['top', 'bottom', 'left', 'right', 'top-left', 'top-right', 'bottom-left', 'bottom-right']


/**
 * CmpPopupResizable
 * 套件內建的「可調整大小 popup 外框」。包在 WMaplibreglVue 的 popup slot 內層,
 * 由本元件自有尺寸 state(w/h), 以 inline style 寫在自身 root 上。
 * 把手以滑鼠左鍵、觸控或觸控筆拖曳(wsemi domDragPointer)。
 * 拖曳期間 emit('resizing-change', true), 供外層在拖曳中暫停 recheckPopupDirections,
 * 避免地圖 move 觸發翻轉而移走拖曳中之彈窗; 結束時依序 emit('resize', { width, height })、emit('resizing-change', false)。
 */
export default {
    props: {
        resizable: { type: Boolean, default: false },
        resizeModes: { type: Array, default: () => [...DIRS] },
        minWidth: { type: Number, default: 200 },
        minHeight: { type: Number, default: 200 },
        width: { type: Number, default: 400 },
        height: { type: Number, default: 300 },
    },
    data() {
        return {
            //尺寸 state(本元件自有), 未拖曳前為 null → 用 props 初始值
            w: null,
            h: null,
        }
    },
    computed: {
        dirs: function() {
            let modes = this.resizable && this.resizeModes ? this.resizeModes : []
            return DIRS.filter((dir) => modes.includes(dir))
        },
        useWidth: function() {
            return this.w === null ? this.width : this.w
        },
        useHeight: function() {
            return this.h === null ? this.height : this.h
        },
    },
    watch: {
        resizable: function(v) {
            if (!v) this.finishDrag() //拖曳途中關閉者視同放開; 指標之監聽留著, 再開啟後仍可拖
        },
    },
    created: function() {
        //非響應式: 拖曳中不改響應式之 w、h, 否則每次移動皆重繪外框並連帶重繪 slot
        this.dragState = null //拖曳中之暫存, 未在拖曳者為 null
        this.dragPointer = null
    },
    mounted: function() {
        let vo = this
        vo.dragPointer = domDragPointer(vo.$el, {
            canPress: (e) => (vo.$refs.handles || []).includes(e.target),
            cancelTouchMove: false, //彈窗內容仍可觸控捲動; 把手自身以 touch-action: none 保住手勢
        })
        vo.dragPointer.on('press', vo.startDrag)
        vo.dragPointer.on('drag', vo.moveDrag)
        vo.dragPointer.on('free', vo.finishDrag)
    },
    methods: {

        //根元素之樣式; 為函數而非 computed: 拖曳中之尺寸非響應式, 其間之重繪須取當下者
        rootStyle: function() {
            let { w, h } = this.dragState || { w: this.useWidth, h: this.useHeight }
            return `position:relative; width:${w}px; height:${h}px; box-sizing:border-box;`
        },

        startDrag: function(msg) {
            let vo = this
            let dir = msg.event.target.getAttribute('data-dir')
            //依 popup 錨定方向決定縮放增益: 被 maplibre 置中(translate -50%)的軸, 其邊距中心為 size/2,
            //故拖該軸需 *2 才能讓被拖的邊跟上滑鼠(操作同步感). top/bottom→水平置中; left/right→垂直置中; 角錨定→皆 *1
            let popup = vo.$el.closest('.maplibregl-popup')
            let mm = popup ? popup.className.match(/maplibregl-popup-anchor-([a-z-]+)/) : null
            let anchor = mm ? mm[1] : ''
            let gainX = (anchor === 'top' || anchor === 'bottom') ? 2 : 1
            let gainY = (anchor === 'left' || anchor === 'right') ? 2 : 1
            vo.dragState = {
                x: msg.clientX,
                y: msg.clientY,
                w0: vo.useWidth,
                h0: vo.useHeight,
                //指標每移動 1px 之尺寸變化, 0 為該軸不變; 邊與角之把手共用
                kx: dir.includes('right') ? gainX : dir.includes('left') ? -gainX : 0,
                ky: dir.includes('bottom') ? gainY : dir.includes('top') ? -gainY : 0,
                //當下尺寸
                w: vo.useWidth,
                h: vo.useHeight,
                raf: null,
            }
            vo.$emit('resizing-change', true) //外層用以暫停翻轉
        },

        moveDrag: function(msg) {
            let vo = this
            let st = vo.dragState
            if (st === null) return //已因關閉縮放而結束, 指標尚未放開
            if (st.kx !== 0) st.w = Math.max(st.w0 + (msg.clientX - st.x) * st.kx, vo.minWidth)
            if (st.ky !== 0) st.h = Math.max(st.h0 + (msg.clientY - st.y) * st.ky, vo.minHeight)
            if (st.raf !== null) return //直接寫 DOM, 每幀至多一次
            st.raf = window.requestAnimationFrame(() => {
                st.raf = null
                if (vo.dragState === st) vo.applySize(st)
            })
        },

        applySize: function({ w, h }) {
            this.$el.style.width = `${w}px`
            this.$el.style.height = `${h}px`
        },

        //結束拖曳而不提交, 回傳其暫存; 未在拖曳者為 null
        stopDrag: function() {
            let st = this.dragState
            this.dragState = null
            if (st !== null && st.raf !== null) window.cancelAnimationFrame(st.raf)
            return st
        },

        finishDrag: function() {
            let vo = this
            let st = vo.stopDrag()
            if (st === null) return
            if (vo.resizable) vo.applySize(st) //最後一幀可能尚未寫入, 而提交之尺寸與前次相同者不會重繪
            vo.w = st.w
            vo.h = st.h
            vo.$emit('resize', { width: st.w, height: st.h })
            vo.$emit('resizing-change', false)
        },

    },
    beforeDestroy: function() {
        let vo = this
        if (vo.dragPointer) vo.dragPointer.clear() //未掛載即銷毀者沒有監聽
        if (vo.stopDrag() !== null) vo.$emit('resizing-change', false) //clear 不補發 free, 外層須恢復翻轉
    },
}
</script>

<style scoped>
.rpf-handle {
    position: absolute;
    background: rgba(255, 255, 255, 0.8);
    z-index: 1000;
    transition: opacity 0.2s;
    opacity: 0;
    touch-action: none; /* 瀏覽器不接手捲動, 觸控才拖得動 */
    user-select: none;
    -webkit-touch-callout: none;
}
.rpf-handle:hover,
.rpf-handle:active { opacity: 1; }
/* 無法停留之裝置(手機、平板): 常態顯示 */
@media (hover: none) {
    .rpf-handle { opacity: 1; }
}
.rpf-handle.top { top: 0; left: 0; width: 100%; height: 12px; cursor: ns-resize; transform: translateY(-6px); }
.rpf-handle.bottom { bottom: 0; left: 0; width: 100%; height: 12px; cursor: ns-resize; transform: translateY(6px); }
.rpf-handle.left { top: 0; left: 0; height: 100%; width: 12px; cursor: ew-resize; transform: translateX(-6px); }
.rpf-handle.right { top: 0; right: 0; height: 100%; width: 12px; cursor: ew-resize; transform: translateX(6px); }
.rpf-handle.top-left { top: 0; left: 0; width: 14px; height: 14px; cursor: nwse-resize; transform: translate(-6px, -6px); z-index: 1001; }
.rpf-handle.top-right { top: 0; right: 0; width: 14px; height: 14px; cursor: nesw-resize; transform: translate(6px, -6px); z-index: 1001; }
.rpf-handle.bottom-left { bottom: 0; left: 0; width: 14px; height: 14px; cursor: nesw-resize; transform: translate(-6px, 6px); z-index: 1001; }
.rpf-handle.bottom-right { bottom: 0; right: 0; width: 14px; height: 14px; cursor: nwse-resize; transform: translate(6px, 6px); z-index: 1001; }
</style>
