// 來源標示文字清除之案例表: [說明, 輸入, 應得之 HTML]。單元測試(以替身解析器)與 e2e(真瀏覽器)共用, 兩端須得同一結果
//
// 規格句(src/js/cleanAttribution.mjs 之 JSDoc):
//   J-keep  只留文字、a 與 b、strong、i、em、span、br、sup、sub(不帶屬性)
//   J-href  a 只留 http、https、mailto 之 href, 一律於新分頁開啟
//   J-strip 其餘標籤去殼留字
//   J-drop  script、style、template 等連內容去除
//   J-empty 清除後沒有文字者為空字串

export const link = (href, text) => `<a href="${href}" target="_blank" rel="noopener">${text}</a>`

export const CLEAN_CASES = [
    //J-keep
    ['純文字', 'A & B', 'A &amp; B'],
    ['保留之標籤, 屬性全去', '<b style="color:red">1</b><strong class="c">2</strong><i id="d">3</i><em title="t">4</em><span onclick="alert(1)">5</span>x<br clear="all">y<sup data-a="1">6</sup><sub lang="en">7</sub>', '<b>1</b><strong>2</strong><i>3</i><em>4</em><span>5</span>x<br>y<sup>6</sup><sub>7</sub>'],
    ['保留之標籤巢狀', '<span><b>A<i>B</i></b></span>', '<span><b>A<i>B</i></b></span>'],
    //J-href
    ['連結只留網址', '&copy; <a href="https://a.example/x?p=1&amp;q=2#h" target="_self" rel="opener" onclick="alert(1)" style="color:red" download>A</a>', `© ${link('https://a.example/x?p=1&amp;q=2#h', 'A')}`],
    ['http 與 mailto 照收', '<a href="http://a.example/">A</a><a href="mailto:a@a.example">B</a>', link('http://a.example/', 'A') + link('mailto:a@a.example', 'B')],
    ['// 開頭者補 https', '<a href=" //a.example/x">A</a>', link('https://a.example/x', 'A')],
    ['連結內之標籤同樣清除', '<a href="https://a.example/"><u>A</u><b class="c">B</b></a>', link('https://a.example/', 'A<b>B</b>')],
    ['javascript 網址', '<a href="javascript:alert(1)">A</a>', 'A'],
    ['實體編碼之 javascript', '<a href="&#106;&#x61;vascript&colon;alert(1)">A</a>', 'A'],
    ['夾換行與定位字元之 javascript', '<a href="java&#10;scr&Tab;ipt:alert(1)">A</a>', 'A'],
    ['前有空白與控制字元之 javascript', '<a href=" &#1; javascript:alert(1)">A</a>', 'A'],
    ['大小寫混寫之 javascript', '<A HREF="jAvAsCrIpT:alert(1)">A</A>', 'A'],
    ['data、vbscript、file、blob 網址', '<a href="data:text/html,<b>x</b>">1</a><a href="vbscript:x">2</a><a href="file:///c:/x">3</a><a href="blob:https://a.example/x">4</a>', '1234'],
    ['相對網址、空網址、沒有網址', '<a href="/x">1</a><a href="#h">2</a><a href="">3</a><a name="n">4</a>', '1234'],
    ['網址內之引號', '<a href=\'https://a.example/"onmouseover="alert(1)\'>A</a>', link('https://a.example/%22onmouseover=%22alert(1)', 'A')],
    ['連結內之連結', '<a href="https://a.example/">A<marquee><a href="https://b.example/">B</a></marquee></a>', link('https://a.example/', 'AB')],
    //J-strip
    ['其餘標籤去殼留字', '<div><p>1</p><h1>2</h1><u>3</u><img src="x" onerror="alert(1)"><button>4</button><font color="red">5</font></div>', '12345'],
    ['表單與自訂標籤', '<form action="https://a.example/"><input value="v"><x-y onfoo="1">1</x-y></form>', '1'],
    ['註解', 'a<!-- <b>c</b> -->b', 'ab'],
    ['body 之屬性', '<body onload="alert(1)">x</body></html>y', 'xy'],
    ['title 與 textarea 之內容為文字', '<title>1</title><textarea><b>2</b></textarea>', '1&lt;b&gt;2&lt;/b&gt;'],
    //J-drop
    ['script、style、template、iframe、noscript', '1<script>alert(1)</script>2<style>*{color:red}</style>3<template><b>t</b></template>4<iframe src="javascript:alert(1)">i</iframe>5<noscript><b>n</b></noscript>6<object data="x">o</object>7', '1234567'],
    ['noscript 內為一般標籤(DOMParser 不啟用指令碼), 其內未結束之 style 併吞其後文字', 'a<noscript><style></noscript>b', 'a'],
    ['大小寫混寫之 script', '<ScRiPt>alert(1)</sCrIpT>A<STYLE>x</STYLE>', 'A'],
    ['保留標籤內之 script', '<b>1<script>alert(1)</script>2</b>', '<b>12</b>'],
    //畸形與命名空間
    ['畸形標籤', '<<b>x</b><b><i>y</b>z</i>', '&lt;<b>x</b><b><i>y</i></b><i>z</i>'],
    ['標籤名內夾標籤', '<scr<script>ipt>alert(1)</script>', 'ipt&gt;alert(1)'],
    ['未閉合', '<b>x<a href="https://a.example/">A', `<b>x${link('https://a.example/', 'A')}</b>`],
    ['svg 內之連結、樣式與程式', '<svg onload="alert(1)"><a href="https://a.example/" xlink:href="javascript:alert(1)"><text>1</text></a><style>x</style><script>alert(1)</script><animate onbegin="alert(1)"></svg>2', '12'],
    ['svg 之連結屬其他命名空間, 去殼留字', '<svg><a href="https://a.example/"><text>1</text></a></svg>2', '12'],
    ['svg 內嵌之 HTML', '<svg><foreignObject><a href="https://a.example/" onclick="x">A</a><img src=x onerror="alert(1)"></foreignObject></svg>', link('https://a.example/', 'A')],
    ['math 命名空間之變形', '<math><mtext><table><mglyph><style><!--</style><img title="--&gt;&lt;img src=1 onerror=alert(1)&gt;">', ''],
    ['math 之文字', '<math><mi href="javascript:alert(1)">x</mi></math>', 'x'],
    ['巢狀極深', `${'<div>'.repeat(600)}x`, 'x'],
    //J-empty
    ['沒有文字', '<img src="x"> &nbsp;<b> </b>', ''],
    ['空白', '  ', ''],
]
