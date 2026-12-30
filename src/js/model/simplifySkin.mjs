import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js'


//簡化程式庫於匯入當下即啟動 WebAssembly, 不允許者(如頁面之內容安全政策)會有未處理之拒絕, 故只能由背景執行緒之進入點匯入, 主執行緒不得匯入本檔
let ready = Promise.resolve(MeshoptSimplifier.ready).then(() => MeshoptSimplifier.supported === true, () => false)


/**
 * 簡化一個面, 邊界鎖住不動, 故相鄰之面簡化後仍接合
 * @param {Float32Array} position
 * @param {Uint32Array} index
 * @param {Number} num - 所求之三角形數; 受邊界與容許誤差所限, 結果可能較多
 * @returns {Promise<Uint32Array|null>} 新索引(仍指向原頂點); 不能用 WebAssembly 者為 null
 */
export async function simplifySkin(position, index, num) {
    if (!(await ready)) return null
    let [ix] = MeshoptSimplifier.simplify(new Uint32Array(index), position, 3, Math.max(num, 1) * 3, 0.01, ['LockBorder'])
    return ix
}
