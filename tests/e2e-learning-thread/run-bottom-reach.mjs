// 1.8.1 — E2E BỐ CỤC ĐÁY của khung Class Mobile trong Chrome thật, 3 cỡ iPhone với Home Indicator giả lập (CDP Emulation.setSafeAreaInsetsOverride):
// cuộn hết cỡ từng màn rồi kiểm: (1) không điều khiển nào bị thanh Tab / phần tử cố định ở nửa dưới che, (2) không nút nổi nào lấn vào vùng thanh Tab.
// Chạy (DB tạm, KHÔNG production):
//   E2E_CHECKPOINTS=1 E2E_SKIP_BASE=1 E2E_EXTRA_SQL=db/tests/local/shell_consent_stub.sql E2E_EXTRA_RUNNER=tests/e2e-learning-thread/run-bottom-reach.mjs \
//   PUPPETEER_DIR=<thư mục có node_modules/puppeteer-core> bash scripts/e2e-learning-thread.sh
// NEG=1 thêm lại số neo cũ (48px) cho nút "Khoanh để hỏi" → kịch bản PHẢI báo lỗi (đối chứng âm). SIZES=SE,14,15PM chọn cỡ.
// Giới hạn: vùng an toàn là GIẢ LẬP; thanh Tab đo thật theo Chrome, không phải WKWebView; bàn phím mở không giả lập được ở đây.
import { createRequire } from 'node:module'
const require = createRequire(process.env.PUPPETEER_DIR + '/')
const puppeteer = require('puppeteer-core')
const BASE = `http://class.localhost:${process.env.VITE_PORT}`
const sizes = [
  { n: 'SE', w: 375, h: 667, b: 0, t: 20 },
  { n: '14', w: 390, h: 844, b: 34, t: 47 },
  { n: '15PM', w: 430, h: 932, b: 34, t: 59 },
]
const sleep = ms => new Promise(r => setTimeout(r, ms))
async function open(s, email = 'a@test.local') {
  const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--no-first-run'] })
  const page = await (await browser.createBrowserContext()).newPage()
  await page.setViewport({ width: s.w, height: s.h, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
  const cdp = await page.createCDPSession()
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: s.t, bottom: s.b, left: 0, right: 0 } })
  await page.goto(BASE + '/classapp', { waitUntil: 'networkidle0' })
  await page.waitForSelector('#cs-login-email', { timeout: 15000 })
  await page.type('#cs-login-email', email)
  await page.type('#cs-login-pass', 'e2e')
  await page.click('.cs-guest-submit')
  for (let i = 0; i < 40 && !(await page.$('.cm-tabbar')); i++) {
    const cb = await page.$('.csafe-gate input[type=checkbox]:not(:checked)')
    if (cb) await cb.click()
    const b = await page.$('.csafe-gate button:not([disabled])')
    if (b) await b.click()
    await sleep(500)
  }
  await page.waitForSelector('.cm-tabbar', { timeout: 5000 })
  return { browser, page }
}


// Đo MỘT màn: cuộn hết cỡ, tìm điều khiển bị thanh Tab / phần tử cố định khác che, và phần tử cố định lấn vào vùng thanh Tab.
async function check(page, label) {
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await sleep(400)
  const r = await page.evaluate(() => {
    const tb = document.querySelector('.cm-tabbar')
    const tr = tb ? tb.getBoundingClientRect() : { top: innerHeight }
    const sel = 'button, a[href], input:not([type=hidden]), textarea, select, [role=button], summary'
    const bad = []
    const vis = e => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 4 && r.height > 4 && c.visibility !== 'hidden' && c.display !== 'none' && +c.opacity !== 0 }
    for (const e of document.querySelectorAll(sel)) {
      if (!vis(e) || (tb && tb.contains(e))) continue
      const r = e.getBoundingClientRect()
      if (r.bottom <= 0 || r.top >= innerHeight) continue
      // điểm thử: giữa nút, bị kẹp vào vùng đang thấy
      const x = Math.min(Math.max(r.left + r.width / 2, 1), innerWidth - 1)
      const y = Math.min(Math.max(r.top + r.height / 2, 1), innerHeight - 1)
      const t = document.elementFromPoint(x, y)
      if (!t || e === t || e.contains(t) || t.contains(e)) continue
      const fixed = (() => { for (let n = t; n; n = n.parentElement) if (['fixed', 'sticky'].includes(getComputedStyle(n).position)) return n; return null })()
      const br = fixed && fixed.getBoundingClientRect()
      const modal = fixed && /cm-sheet|backdrop|dialog|csafe/.test(String(fixed.className))
      if (fixed && !modal && br.top > innerHeight * 0.45) bad.push({ el: (e.textContent || e.getAttribute('aria-label') || e.tagName).trim().replace(/\s+/g, ' ').slice(0, 28), by: String(fixed.className).slice(0, 36) })
    }
    const over = []
    for (const e of document.querySelectorAll('body *')) {
      if (tb && (tb.contains(e) || e.contains(tb))) continue
      const c = getComputedStyle(e)
      if (c.position !== 'fixed' || !vis(e)) continue
      const r = e.getBoundingClientRect()
      const inter = e.matches(sel) || e.querySelector(sel)
      if (inter && r.bottom > tr.top + 1 && r.top < tr.top + 1 && r.height < innerHeight * 0.6) over.push({ cls: String(e.className).slice(0, 36), bottom: Math.round(r.bottom), tabTop: Math.round(tr.top), z: c.zIndex })
    }
    return { bad, over }
  })
  const ok = r.bad.length === 0 && r.over.length === 0
  console.log((ok ? 'OK  ' : 'FAIL') + ' ' + label + (ok ? '' : ' ' + JSON.stringify(r)))
  return ok
}

const CLASS = 'b1000000-0000-4000-8000-000000000001'
const only = process.env.SIZES ? process.env.SIZES.split(',') : null
let fails = 0
for (const s of sizes.filter(x => !only || only.includes(x.n))) {
  const { browser, page } = await open(s)
  if (process.env.NEG) await page.addStyleTag({ content: '.lsn-rg-start{bottom:48px !important}' })   // đối chứng âm: số cũ 48px PHẢI bị bắt
  const run = async (label) => { if (!(await check(page, `${s.n} ${label}`))) fails++ }
  const tabs = await page.$$('.cm-tab')
  for (let i = 0; i < tabs.length; i++) {
    await (await page.$$('.cm-tab'))[i].click()
    await sleep(1400)
    await run(`tab ${i}`)
  }
  await (await page.$$('.cm-tab'))[1].click(); await sleep(1000)
  for (const suffix of ['', '/space', '/members']) {
    await page.evaluate(h => document.querySelector(`a[href="${h}"]`)?.click(), `/me/classes/${CLASS}${suffix}`)
    await sleep(1500)
    await run(`lớp${suffix || ''}`)
  }
  await page.evaluate(h => document.querySelector(`a[href="${h}"]`)?.click(), `/me/classes/${CLASS}`)
  await sleep(1200)
  await page.evaluate(() => [...document.querySelectorAll('.cm-content button')].find(b => /^Buổi 01/.test(b.textContent.trim()))?.click())
  await sleep(2200)
  await run('Buổi 01')
  // mở ngăn "Chức năng khác" và Thông báo
  await browser.close()
}
console.log(fails ? `${fails} màn LỖI` : 'TẤT CẢ ĐẠT')
process.exit(fails ? 1 : 0)
