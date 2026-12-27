// 數值設定測試之共用值表與檢查函數(unit-numOpts、unit-componentNums 共用)
import assert from 'assert'


//BAD, 每一數值鍵皆須視為未給之值
export const BAD = [
    ['NaN', NaN], ['Infinity', Infinity], ['-Infinity', -Infinity], ['\'Infinity\'', 'Infinity'], ['\'NaN\'', 'NaN'],
    ['\'0x10\'', '0x10'], ['\'12abc\'', '12abc'], ['\'\'', ''], ['\' \'', ' '], ['null', null], ['undefined', undefined],
    ['true', true], ['false', false], ['[]', []], ['[5]', [5]], ['{}', {}], ['Object(5)', Object(5)],
]


//withInherited, 暫時於 Object.prototype 放值(繼承鍵)後執行
export function withInherited(key, value, fn) {
    // eslint-disable-next-line no-extend-native -- 測試刻意模擬原型上之同名鍵, finally 即刪除
    Object.defineProperty(Object.prototype, key, { value, configurable: true, writable: true, enumerable: false })
    try {
        return fn()
    }
    finally {
        delete Object.prototype[key]
    }
}


//throwing, 讀取即拋錯之自有存取器
export function throwing(key) {
    return Object.defineProperty({}, key, {
        get() {
            throw new Error('boom')
        },
        enumerable: true,
        configurable: true,
    })
}


//merge, 把 o 之屬性(含存取器, 不取值)併到 base 之複本; 展開運算子會觸發存取器, 不能用於讀取拋錯之案
export function merge(base, o) {
    return Object.defineProperties({ ...base }, Object.getOwnPropertyDescriptors(o))
}


//badArrays, 由一個有效之數值陣列產生全部須視為未給之變形: 每一元素位置各放一次 BAD 與 bads 之值及空位、長度少 1、空陣列、非陣列;
//longer 為 true 者(只用前幾個元素之鍵)長度多 1 仍有效, 故不產生該變形
export function badArrays(good, { bads = [], longer = false } = {}) {
    let r = []
    let elems = [...BAD, ...bads.map((v) => [String(v), v])]
    good.forEach((_, i) => {
        elems.forEach(([label, v]) => r.push([`[${i}]=${label}`, good.map((g, j) => (j === i ? v : g))]))
        let sparse = [...good]
        delete sparse[i]
        r.push([`[${i}] 為空位`, sparse])
    })
    r.push(['長度少 1', good.slice(0, -1)], ['空陣列', []])
    if (!longer) r.push(['長度多 1', [...good, good[good.length - 1] + 1]])
    BAD.filter(([, v]) => !Array.isArray(v)).forEach(([label, v]) => r.push([`非陣列 ${label}`, v]))
    r.push(['非陣列 數字', 5], ['非陣列 字串', good.join(',')], ['類陣列物件', { ...good, length: good.length }])
    return r
}


//checkKey, 對一個「設定物件之一鍵」跑完整之值表: run(設定物件) 回可觀察結果。
//accessor=false 用於元件之正規化(其輸入為 copyOpt 之副本, 不會帶存取器)
export function checkKey({ key, run, def, ok, bad = [], accessor = true }) {
    it(`${key}: 有效值照收(數字字串轉為數字)`, function() {
        for (let [v, exp] of ok) {
            assert.deepStrictEqual(run({ [key]: v }), exp, `${key}=${String(v)}(${typeof v})`)
        }
    })
    it(`${key}: 非有效數字與超出範圍者取預設, 未給亦同`, function() {
        assert.deepStrictEqual(run({}), def, `${key} 未給`)
        for (let [label, v] of BAD) {
            assert.deepStrictEqual(run({ [key]: v }), def, `${key}=${label}`)
        }
        for (let v of bad) {
            assert.deepStrictEqual(run({ [key]: v }), def, `${key}=${String(v)}`)
        }
    })
    it(`${key}: 不讀繼承鍵(原型上之值)`, function() {
        let v = ok[ok.length - 1][0]
        assert.deepStrictEqual(withInherited(key, v, () => run({})), def)
        assert.deepStrictEqual(run(Object.create({ [key]: v })), def)
    })
    if (accessor) {
        it(`${key}: 讀取拋錯之存取器視為未給, 不拋錯`, function() {
            assert.deepStrictEqual(run(throwing(key)), def)
        })
    }
}
