// L7 trong trình duyệt thật trên TRANG BÀI HÁT THẬT. Chỉ HTML tài liệu được gắn gợi ý NGAY TẠI MÁY trước khi trình duyệt nhận;
// production không đổi, mọi yêu cầu khác (tệp tĩnh, RPC đọc công khai) đi như khách bình thường.
// Chạy: PUPPETEER_CORE=<puppeteer-core> CHROMIUM_PATH=<chrome> [SHOTS=dir] node --experimental-strip-types tests/deeplink/web/app-prompt.e2e.mjs
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { injectAppPrompt } from '../../../netlify/app-prompt/appPrompt.ts'
const require = createRequire(import.meta.url)
const puppeteer = require(process.env.PUPPETEER_CORE || 'puppeteer-core')
const SLUG = process.env.SLUG || 'con-duong-xua-em-di-daisy-pham-va-huu-th-b016e'
const URL_ = `https://class.vananhaudio.com/teamlab/song/${SLUG}`
const SHOTS = process.env.SHOTS || ''
const BOTH = { ios: '1.8.0', android: '1.8.0' }
const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)'
const AND = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko)'
const UA = {
  iosSafari: `${IOS} Version/18.2 Mobile/15E148 Safari/604.1`,
  iosZalo: `${IOS} Mobile/15E148 Zalo iOS/640 ZaloTheme/light`,
  iosChrome: `${IOS} CriOS/130.0.0.0 Mobile/15E148 Safari/604.1`,
  iosFacebook: `${IOS} Mobile/15E148 [FBAN/FBIOS;FBAV/480.0.0.0]`,
  andChrome: `${AND} Chrome/130.0.0.0 Mobile Safari/537.36`,
  andZalo: 'Mozilla/5.0 (Linux; Android 14; Pixel 7 Build/AP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.0.0 Mobile Safari/537.36 Zalo android/12100',
  desktop: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
}
// Production đã BẬT L7 (cờ APP_PROMPT_*_RELEASED) nên HTML tải về đã có gợi ý: gỡ trước, để mỗi ca tự gắn đúng cấu hình cần thử.
const original = (await (await fetch(URL_)).text())
  .replace(/<script data-tva-app-prompt>[\s\S]*?<\/script>/g, '')
  .replace(/<meta name="apple-itunes-app"[^>]*>/g, '')
const browser = await puppeteer.launch({ executablePath: process.env.CHROMIUM_PATH, headless: true })
const sleep = ms => new Promise(r => setTimeout(r, ms))

async function open(ua, config = BOTH, { path = '', width = 390, height = 760, capacitor = false } = {}) {
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  await page.setViewport({ width, height, deviceScaleFactor: 2, isMobile: width < 800, hasTouch: width < 800 })
  await page.setUserAgent(UA[ua])
  if (capacitor) await page.evaluateOnNewDocument(() => { window.Capacitor = {} })
  const s = { page, ctx, errors: [], documents: [] }
  page.on('pageerror', e => s.errors.push(e.message))
  await page.setRequestInterception(true)
  page.on('request', req => {
    if (req.isNavigationRequest() && req.frame() === page.mainFrame()) {
      s.documents.push(req.url())
      const u = new URL(req.url())
      if (u.href.startsWith(URL_)) return req.respond({ status: 200, contentType: 'text/html; charset=utf-8', body: injectAppPrompt(original, u, config) })
    }
    return req.continue()
  })
  await page.goto(URL_ + path, { waitUntil: 'networkidle2', timeout: 45000 })
  await sleep(1500)
  return s
}
const bar = page => page.$('[data-testid="tva-app-prompt"]')
const href = (page, id) => page.$eval(`[data-testid="${id}"]`, e => e.getAttribute('href'))
const failures = []
async function t(name, fn) { try { await fn(); console.log('PASS', name) } catch (e) { failures.push(name); console.log('FAIL', name, '\n    ', String(e.message).split('\n')[0]) } }

await t('iOS Safari: chỉ Smart App Banner (meta), không vẽ thanh riêng', async () => {
  const s = await open('iosSafari')
  assert.equal(await bar(s.page), null)
  assert.equal(await s.page.$eval('meta[name="apple-itunes-app"]', e => e.content), `app-id=6776205968, app-argument=${URL_}`)
  await s.ctx.close()
})
for (const ua of ['iosZalo', 'iosChrome', 'iosFacebook']) {
  await t(`${ua}: có "Mở trong TeamLab" (scheme) + "Tải ứng dụng" (App Store)`, async () => {
    const s = await open(ua)
    await s.page.waitForSelector('[data-testid="tva-app-prompt"]', { visible: true })
    assert.equal(await href(s.page, 'tva-app-open'), `tvaguitar://open/teamlab/song/${SLUG}`)
    assert.equal(await href(s.page, 'tva-app-store'), 'https://apps.apple.com/vn/app/id6776205968')
    if (SHOTS) await s.page.screenshot({ path: `${SHOTS}/prompt-${ua}.png` })
    await s.ctx.close()
  })
}
for (const ua of ['andChrome', 'andZalo']) {
  await t(`${ua}: "Mở trong TeamLab" (intent, dự phòng Play) + "Tải ứng dụng" (Google Play)`, async () => {
    const s = await open(ua)
    await s.page.waitForSelector('[data-testid="tva-app-prompt"]', { visible: true })
    assert.match(await href(s.page, 'tva-app-open'), new RegExp(`^intent://open/teamlab/song/${SLUG}#Intent;scheme=tvaguitar;package=com\\.vananhaudio\\.guitar;S\\.browser_fallback_url=https%3A%2F%2Fplay`))
    assert.equal(await href(s.page, 'tva-app-store'), 'https://play.google.com/store/apps/details?id=com.vananhaudio.guitar')
    if (SHOTS) await s.page.screenshot({ path: `${SHOTS}/prompt-${ua}.png` })
    await s.ctx.close()
  })
}
await t('không tự chuyển trang: để 6 giây không chạm, chỉ có đúng một lần tải tài liệu', async () => {
  const s = await open('andZalo')
  await sleep(6000)
  assert.equal(s.documents.length, 1, s.documents.join(' , '))
  assert.equal(s.page.url(), URL_)
  assert.equal(browser.targets().filter(x => x.type() === 'page' && x.url().startsWith('https://play.google.com')).length, 0)
  await s.ctx.close()
})
await t('web vẫn dùng bình thường: thanh không che nút nào kể cả khi cuộn tới đáy, không tràn ngang, một thanh', async () => {
  const s = await open('iosZalo', BOTH, { height: 640 })
  await s.page.waitForFunction(() => document.querySelectorAll('#root button').length > 0, { timeout: 30000 })
  await sleep(2000)
  assert.equal((await s.page.$$('[data-testid="tva-app-prompt"]')).length, 1)
  const r = await s.page.evaluate(async () => {
    const bar = document.querySelector('[data-testid="tva-app-prompt"]')
    for (const el of [document.scrollingElement, ...document.querySelectorAll('#root, #root *')]) if (el.scrollHeight > el.clientHeight + 4) el.scrollTop = el.scrollHeight
    await new Promise(done => setTimeout(done, 600))
    const items = [...document.querySelectorAll('#root button, #root a, #root input')].filter(e => e.getClientRects().length)
    const covered = items.filter(e => { const b = e.getBoundingClientRect(); const x = b.x + b.width / 2, y = b.y + b.height / 2; if (y < 0 || y > innerHeight || x < 0 || x > innerWidth) return false; return bar.contains(document.elementFromPoint(x, y)) })
    return { total: items.length, covered: covered.map(e => (e.innerText || e.getAttribute('aria-label') || e.tagName).slice(0, 40)), barH: bar.offsetHeight, overflowX: document.documentElement.scrollWidth > innerWidth + 1 }
  })
  console.log('     ', JSON.stringify(r))
  if (SHOTS) await s.page.screenshot({ path: `${SHOTS}/prompt-bottom.png` })
  assert.deepEqual(r.covered, [])
  assert.ok(r.total > 0 && !r.overflowX)
  await s.ctx.close()
})
// Chrome chạy ngầm không phát được âm thanh của trang này kể cả khi KHÔNG có gợi ý → chỉ so phản ứng của nút; NGHE THẬT thuộc phiếu máy thật.
await t('bấm phát khi thanh đang hiện: trình phát phản ứng giống hệt trang không có gợi ý', async () => {
  const after = async config => {
    const s = await open('iosZalo', config)
    await s.page.waitForFunction(() => [...document.querySelectorAll('#root button')].some(b => /^Phát /.test(b.getAttribute('aria-label') || '')), { timeout: 30000 })
    const play = await s.page.evaluateHandle(() => [...document.querySelectorAll('#root button')].find(b => /^Phát /.test(b.getAttribute('aria-label') || '')))
    await play.asElement().click()
    await sleep(3000)
    const labels = await s.page.$$eval('#root button[aria-label]', els => els.map(e => e.getAttribute('aria-label')))
    assert.equal(s.documents.length, 1); assert.deepEqual(s.errors, [])
    await s.ctx.close()
    return labels
  }
  const withPrompt = await after(BOTH)
  assert.ok(withPrompt.some(l => /^Tạm dừng /.test(l)), 'bấm phát không đổi trạng thái')
  assert.deepEqual(withPrompt, await after({ ios: null, android: null }))
})
await t('đóng được; tải lại không hiện nữa; trang vẫn ở nguyên', async () => {
  const s = await open('andChrome')
  await s.page.click('[aria-label="Đóng, tiếp tục trên web"]')
  assert.equal(await bar(s.page), null)
  assert.equal(s.page.url(), URL_)
  await s.page.reload({ waitUntil: 'networkidle2' }); await sleep(1000)
  assert.equal(await bar(s.page), null)
  await s.ctx.close()
})
await t('bật độc lập: chỉ iOS → Android không có gì; chỉ Android → iOS không meta, không thanh', async () => {
  let s = await open('andChrome', { ios: '1.8.0', android: null }); assert.equal(await bar(s.page), null); await s.ctx.close()
  s = await open('iosZalo', { ios: null, android: '1.8.0' }); assert.equal(await bar(s.page), null)
  assert.equal(await s.page.$('meta[name="apple-itunes-app"]'), null); await s.ctx.close()
})
await t('tắt (mặc định production): trang như cũ', async () => {
  const s = await open('iosZalo', { ios: null, android: null })
  assert.equal(await bar(s.page), null); assert.equal(await s.page.$('script[data-tva-app-prompt]'), null); await s.ctx.close()
})
await t('máy tính, trong app (Capacitor), bản nhúng ?embed=1: không hiện', async () => {
  let s = await open('desktop', BOTH, { width: 1280 }); assert.equal(await bar(s.page), null); await s.ctx.close()
  s = await open('iosZalo', BOTH, { capacitor: true }); assert.equal(await bar(s.page), null); await s.ctx.close()
  s = await open('iosZalo', BOTH, { path: '?embed=1' }); assert.equal(await bar(s.page), null); assert.equal(await s.page.$('script[data-tva-app-prompt]'), null); await s.ctx.close()
})
await t('trong iframe: không hiện', async () => {
  const s = await open('iosZalo')
  await s.page.evaluate(u => { const f = document.createElement('iframe'); f.id = 'f'; f.src = u; f.style.cssText = 'width:390px;height:600px'; document.body.appendChild(f) }, URL_)
  await sleep(6000)
  const frame = await (await s.page.$('#f')).contentFrame()
  assert.equal(await frame.$('[data-testid="tva-app-prompt"]'), null)
  await s.ctx.close()
})
await browser.close()
console.log(failures.length ? `\n${failures.length} ca HỎNG` : '\nTẤT CẢ ĐẠT')
process.exit(failures.length ? 1 : 0)
