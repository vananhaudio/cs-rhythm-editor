// Hộp thoại có ô nhập (Trả bài / Sửa hồ sơ) nằm GỌN trong vùng nhìn thấy khi bàn phím mở — đo hình học thật trên WebKit.
// WebKit/Playwright không có bàn phím thật ⇒ giả lập vùng nhìn thấy bằng --vv-top/--vv-h (đúng thứ useVisualViewportBox công bố). KHÔNG thay iPhone thật.
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const require = createRequire((process.env.PLAYWRIGHT_DIR || process.env.PUPPETEER_DIR) + '/')
const { webkit } = require('playwright-core')
const css = readFileSync(new URL('../../src/class-social/classSocial.css', import.meta.url), 'utf8')
const b = await webkit.launch()
let pass = 0
try {
  for (const [name, vp] of [['mobile 390x844', { width: 390, height: 844 }], ['desktop 1280x900', { width: 1280, height: 900 }]]) {
    const p = await (await b.newContext({ viewport: vp })).newPage()
    await p.setContent(`<style>:root{--cs-surface:#fff}${css}</style><div id=a class="cs-composer-modal"><div style="height:2000px"></div></div><div id=m class="cs-media-dialog"><div style="height:2000px"></div></div>`)
    const rect = id => p.evaluate(i => { const r = document.getElementById(i).getBoundingClientRect(); return { t: Math.round(r.top), b: Math.round(r.bottom) } }, id)
    const set = (top, h) => p.evaluate(([t, h]) => { document.documentElement.style.setProperty('--vv-top', t + 'px'); document.documentElement.style.setProperty('--vv-h', h + 'px') }, [top, h])
    const base = { a: await rect('a'), m: await rect('m') }
    assert.ok(base.a.t >= 0 && base.a.b <= vp.height && base.m.t >= 0 && base.m.b <= vp.height, `${name}: chưa có biến → vẫn nằm trong màn hình (hành vi cũ)`)
    for (const [top, h] of [[0, 330], [120, 330], [0, 520]]) {
      await set(top, h)
      for (const id of ['a', 'm']) { const r = await rect(id); assert.ok(r.t >= top && r.b <= top + h, `${name} ${id} vv(top=${top},h=${h}) → [${r.t},${r.b}] phải nằm trong [${top},${top + h}]`) }
    }
    console.log(`PASS: [modal vv] ${name}: Trả bài + Sửa hồ sơ nằm gọn trong vùng nhìn thấy (cả khi iOS cuộn trang offsetTop>0); chưa có biến → như cũ`); pass++
  }
} finally { await b.close() }
console.log(`ALL_MODAL_VV_OK ${pass} PASS`)
