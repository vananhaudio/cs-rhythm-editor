// L7 trên NETLIFY DEPLOY PREVIEW THẬT (không chặn/chèn gì tại máy): edge function thật gắn gợi ý, trình duyệt thật hiển thị.
// Chạy: PREVIEW=https://deploy-preview-<n>--<site>.netlify.app PUPPETEER_CORE=<puppeteer-core> CHROMIUM_PATH=<chrome> [SHOTS=dir] node tests/deeplink/web/app-prompt-preview.e2e.mjs
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const puppeteer = require(process.env.PUPPETEER_CORE || 'puppeteer-core')
const PREVIEW = (process.env.PREVIEW || '').replace(/\/$/, '')
assert.match(PREVIEW, /^https:\/\/[a-z0-9-]+--[a-z0-9-]+\.netlify\.app$/, 'PREVIEW phải là địa chỉ deploy preview')
const SLUG = process.env.SLUG || 'con-duong-xua-em-di-daisy-pham-va-huu-th-b016e'
const SHOTS = process.env.SHOTS || ''
const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)'
const AND = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko)'
const UA = {
  iosSafari: `${IOS} Version/18.2 Mobile/15E148 Safari/604.1`,
  iosZalo: `${IOS} Mobile/15E148 Zalo iOS/640 ZaloTheme/light`,
  andChrome: `${AND} Chrome/130.0.0.0 Mobile Safari/537.36`,
  andZalo: 'Mozilla/5.0 (Linux; Android 14; Pixel 7 Build/AP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.0.0 Mobile Safari/537.36 Zalo android/12100',
  desktop: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
}
const browser = await puppeteer.launch({ executablePath: process.env.CHROMIUM_PATH, headless: true })
const sleep = ms => new Promise(r => setTimeout(r, ms))
async function open(ua, query, { width = 390 } = {}) {
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  await page.setViewport({ width, height: 760, deviceScaleFactor: 2, isMobile: width < 800, hasTouch: width < 800 })
  await page.setUserAgent(UA[ua])
  const docs = []
  page.on('framenavigated', f => { if (f === page.mainFrame()) docs.push(f.url()) })
  await page.goto(`${PREVIEW}/teamlab/song/${SLUG}${query}`, { waitUntil: 'networkidle2', timeout: 60000 })
  await sleep(1500)
  return { page, ctx, docs }
}
const bar = p => p.$('[data-testid="tva-app-prompt"]')
const failures = []
async function t(name, fn) { try { await fn(); console.log('PASS', name) } catch (e) { failures.push(name); console.log('FAIL', name, '\n    ', String(e.message).split('\n')[0]) } }

await t('mặc định (không tham số) tắt: không thanh, không Smart App Banner', async () => {
  for (const ua of ['iosZalo', 'iosSafari', 'andChrome']) {
    const s = await open(ua, ''); assert.equal(await bar(s.page), null, ua); assert.equal(await s.page.$('meta[name="apple-itunes-app"]'), null, ua); await s.ctx.close()
  }
})
await t('?app_prompt=ios,android — Safari iPhone: Smart App Banner đúng app-id + app-argument, không thanh riêng', async () => {
  const s = await open('iosSafari', '?app_prompt=ios,android')
  assert.equal(await bar(s.page), null)
  assert.equal(await s.page.$eval('meta[name="apple-itunes-app"]', e => e.content), `app-id=6776205968, app-argument=https://class.vananhaudio.com/teamlab/song/${SLUG}`)
  await s.ctx.close()
})
await t('Zalo iPhone: thanh với scheme + App Store; không tự chuyển trang (6 giây)', async () => {
  const s = await open('iosZalo', '?app_prompt=ios,android')
  await s.page.waitForSelector('[data-testid="tva-app-prompt"]', { visible: true })
  assert.equal(await s.page.$eval('[data-testid="tva-app-open"]', e => e.getAttribute('href')), `tvaguitar://open/teamlab/song/${SLUG}`)
  assert.equal(await s.page.$eval('[data-testid="tva-app-store"]', e => e.getAttribute('href')), 'https://apps.apple.com/vn/app/id6776205968')
  if (SHOTS) await s.page.screenshot({ path: `${SHOTS}/preview-iosZalo.png` })
  await sleep(6000); assert.equal(s.docs.length, 1); await s.ctx.close()
})
await t('Android Chrome + Zalo: intent (dự phòng Play) + Google Play', async () => {
  for (const ua of ['andChrome', 'andZalo']) {
    const s = await open(ua, '?app_prompt=ios,android')
    await s.page.waitForSelector('[data-testid="tva-app-prompt"]', { visible: true })
    assert.match(await s.page.$eval('[data-testid="tva-app-open"]', e => e.getAttribute('href')), new RegExp(`^intent://open/teamlab/song/${SLUG}#Intent;scheme=tvaguitar;package=com\\.vananhaudio\\.guitar;S\\.browser_fallback_url=`))
    assert.equal(await s.page.$eval('[data-testid="tva-app-store"]', e => e.getAttribute('href')), 'https://play.google.com/store/apps/details?id=com.vananhaudio.guitar')
    if (SHOTS && ua === 'andChrome') await s.page.screenshot({ path: `${SHOTS}/preview-andChrome.png` })
    await s.ctx.close()
  }
})
await t('bật độc lập: chỉ ios → Android không gì; chỉ android → iOS không gì', async () => {
  let s = await open('andChrome', '?app_prompt=ios'); assert.equal(await bar(s.page), null); await s.ctx.close()
  s = await open('iosZalo', '?app_prompt=android'); assert.equal(await bar(s.page), null); assert.equal(await s.page.$('meta[name="apple-itunes-app"]'), null); await s.ctx.close()
})
await t('máy tính, ?embed=1, ?app_prompt=off: không hiện', async () => {
  let s = await open('desktop', '?app_prompt=ios,android', { width: 1280 }); assert.equal(await bar(s.page), null); await s.ctx.close()
  s = await open('iosZalo', '?embed=1&app_prompt=ios,android'); assert.equal(await bar(s.page), null); await s.ctx.close()
  s = await open('iosZalo', '?app_prompt=off'); assert.equal(await bar(s.page), null); await s.ctx.close()
})
await t('đóng được và nhớ; trang vẫn dùng được', async () => {
  const s = await open('andChrome', '?app_prompt=android')
  await s.page.click('[aria-label="Đóng, tiếp tục trên web"]'); assert.equal(await bar(s.page), null)
  await s.page.reload({ waitUntil: 'networkidle2' }); await sleep(1000); assert.equal(await bar(s.page), null)
  assert.ok(await s.page.$$eval('#root button', b => b.length > 3)); await s.ctx.close()
})
await browser.close()
console.log(failures.length ? `\n${failures.length} ca HỎNG` : '\nTẤT CẢ ĐẠT')
process.exit(failures.length ? 1 : 0)
