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


//checkKey, 對一個「設定物件之一鍵」跑完整之值表: run(設定物件) 回可觀察結果。
//accessor=false 用於元件之正規化(其輸入已經 cloneDeep, 不會帶存取器)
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
