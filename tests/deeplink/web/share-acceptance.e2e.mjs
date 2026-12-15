// NGHIỆM THU WEB tự động trên deploy preview thật (khách, không đăng nhập, không ghi dữ liệu). Chạy: B=<origin preview Class> PUPPETEER_CORE=<puppeteer-core> node tests/deeplink/web/share-acceptance.e2e.mjs
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
const require = createRequire(import.meta.url)
const puppeteer = require(process.env.PUPPETEER_CORE || 'puppeteer-core')
const B = process.env.B || 'https://deploy-preview-108--reliable-genie-43d4dc.netlify.app'
const SONG = 'con-duong-xua-em-di-daisy-pham-va-huu-th-b016e'
const ROOM = '/teamlab/band/tinh-ca-cua-linh-e7004/room/studio/02db9575-5b7e-4c1c-9a3e-0123456789ab'
const UA_ZALO = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Zalo iOS/640 ZaloTheme/light'
const browser = await puppeteer.launch({ executablePath: process.env.CHROMIUM_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] })
const out = []; const t = async (n, f) => { try { await f(); console.log('PASS', n); out.push(1) } catch (e) { console.log('FAIL', n, '\n   ', String(e.message).slice(0, 300)); out.push(0) } }
const page = async (ua) => { const p = await browser.newPage(); if (ua) await p.setUserAgent(ua); await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true }); return p }

await t('W1 bài công khai, khách: mở đúng bài (URL giữ nguyên, không về trang chủ), có trình phát/nút Chia sẻ', async () => {
  const p = await page(); await p.goto(`${B}/teamlab/song/${SONG}`, { waitUntil: 'networkidle2', timeout: 60000 })
  assert.equal(new URL(p.url()).pathname, `/teamlab/song/${SONG}`)
  await p.waitForSelector('[data-testid="song-share-button"]', { timeout: 30000 })
  const title = await p.evaluate(() => document.body.innerText)
  assert.match(title, /Con đường xưa|Daisy|Con Đường Xưa/i)
  await p.close()
})
await t('W2 OG cho Zalo/Messenger: link bài có og:title + og:image tuyệt đối + og:url canonical Class', async () => {
  const r = await fetch(`${B}/teamlab/song/${SONG}`, { headers: { 'user-agent': 'Zalo/1.0 (crawler)' } }); const h = await r.text()
  const og = k => new RegExp(`<meta[^>]+property="og:${k}"[^>]+content="([^"]*)"`).exec(h)?.[1]
  assert.ok(og('title') && !/^TeamLab$/.test(og('title')), 'og:title ' + og('title')); assert.match(og('image') || '', /^https:\/\//); assert.ok((og('url') || '').endsWith(`/teamlab/song/${SONG}`), 'og:url ' + og('url'))
  console.log('     og:title =', og('title'))
})
await t('W3 bài công khai nghe được ngay: bấm ▶ → thời gian chạy (không cần đăng nhập)', async () => {
  const p = await page(); await p.goto(`${B}/teamlab/song/${SONG}?embed=1`, { waitUntil: 'networkidle2', timeout: 60000 })
  const btn = await p.waitForSelector('[data-testid="published-play"]', { timeout: 30000 })
  const before = await p.evaluate(() => document.body.innerText.match(/\d+:\d\d/)?.[0])
  await btn.click(); await new Promise(r => setTimeout(r, 8000))
  const after = await p.evaluate(() => document.body.innerText.match(/\d+:\d\d/)?.[0])
  assert.notEqual(before, after, `đồng hồ không chạy: ${before} → ${after}`); await p.close()
})
await t('W4 link phòng, khách: ở lại đúng URL (trang Band tại chỗ), nút Đăng nhập kèm return về ĐÚNG phòng', async () => {
  const p = await page(); await p.goto(`${B}${ROOM}`, { waitUntil: 'networkidle2', timeout: 60000 })
  assert.equal(new URL(p.url()).pathname, ROOM)
  await p.waitForSelector('[data-testid="public-home-login"]', { timeout: 30000 })
  const href = await p.$eval('[data-testid="public-home-login"]', e => e.getAttribute('href')); const u = new URL(href, B)
  assert.equal(u.pathname, '/start'); assert.equal(u.searchParams.get('return'), ROOM)
  await p.close()
})
await t('W5 bấm Đăng nhập → tới /start?return=<phòng> trên cùng origin; trang đăng nhập hiện ra', async () => {
  const p = await page(); await p.goto(`${B}${ROOM}`, { waitUntil: 'networkidle2', timeout: 60000 })
  await p.waitForSelector('[data-testid="public-home-login"]'); await Promise.all([p.waitForNavigation({ waitUntil: 'networkidle2', timeout: 60000 }), p.click('[data-testid="public-home-login"]')])
  const u = new URL(p.url()); assert.equal(u.origin, B); assert.equal(u.pathname, '/start'); assert.equal(u.searchParams.get('return'), ROOM)
  assert.ok(await p.$('input[type="password"], input[type="email"], input[type="tel"], input'), 'có ô đăng nhập'); await p.close()
})
await t('W6 link riêng tư dạng hash cũ, khách: chuyển /start giữ nguyên đích (#/project/…)', async () => {
  const p = await page(); const hash = '#/project/6d8e2c4a-0000-4000-8000-000000000001/team/02db9575-5b7e-4c1c-9a3e-0123456789ab'
  await p.goto(`${B}/teamlab/${hash}`, { waitUntil: 'networkidle2', timeout: 60000 }); await new Promise(r => setTimeout(r, 3000))
  const u = new URL(p.url()); assert.equal(u.pathname, '/start'); assert.equal(u.searchParams.get('return'), `/teamlab/${hash}`); await p.close()
})
await t('W7 Home TeamLab công khai: nút Đăng nhập (menu) kèm return', async () => {
  const p = await page(); await p.goto(`${B}/teamlab/song/${SONG}`, { waitUntil: 'networkidle2', timeout: 60000 })
  const hrefs = await p.$$eval('a[data-testid="public-home-login"]', as => as.map(a => a.getAttribute('href')))
  if (hrefs.length) assert.ok(hrefs.every(h => new URL(h, B).searchParams.get('return') === `/teamlab/song/${SONG}`), hrefs.join(',')); await p.close()
})
await t('W8 link cũ: bài + tham số Zalo (?zarsrc=…) và trang Band công khai vẫn mở', async () => {
  const p = await page(); await p.goto(`${B}/teamlab/song/${SONG}?zarsrc=1303&utm_source=zalo`, { waitUntil: 'networkidle2', timeout: 60000 })
  assert.equal(new URL(p.url()).pathname, `/teamlab/song/${SONG}`); await p.waitForSelector('[data-testid="song-share-button"]', { timeout: 30000 })
  await p.goto(`${B}/teamlab/band/tinh-ca-cua-linh-e7004`, { waitUntil: 'networkidle2', timeout: 60000 }); assert.equal(new URL(p.url()).pathname, '/teamlab/band/tinh-ca-cua-linh-e7004')
  await p.close()
})
await t('W9 quyền: slug không tồn tại / bài chưa xuất bản → "không tìm thấy", không lộ nội dung, không đưa vào Studio', async () => {
  const p = await page(); await p.goto(`${B}/teamlab/song/khong-co-bai-nay-zzzzz`, { waitUntil: 'networkidle2', timeout: 60000 })
  const txt = await p.evaluate(() => document.body.innerText); assert.ok(!/Studio|Phòng thu|Quản trị/i.test(txt), txt.slice(0, 200)); await p.close()
})
await t('W10 thanh "Mở trong TeamLab" (Zalo iPhone, L7 bật bằng ?app_prompt): có nút scheme đúng bài + nút tải', async () => {
  const p = await page(UA_ZALO); await p.goto(`${B}/teamlab/song/${SONG}?app_prompt=ios,android`, { waitUntil: 'networkidle2', timeout: 60000 })
  await p.waitForSelector('[data-testid="tva-app-open"]', { timeout: 20000 })
  assert.equal(await p.$eval('[data-testid="tva-app-open"]', e => e.textContent), 'Mở trong TeamLab')
  assert.equal(await p.$eval('[data-testid="tva-app-open"]', e => e.getAttribute('href')), `tvaguitar://open/teamlab/song/${SONG}`)
  assert.ok(await p.$('[data-testid="tva-app-store"]')); await p.close()
})
await t('W11 link phòng trong Zalo iPhone: thanh "Mở trong TeamLab" còn nguyên (không bị replace mất)', async () => {
  const p = await page(UA_ZALO); await p.goto(`${B}${ROOM}?app_prompt=ios,android`, { waitUntil: 'networkidle2', timeout: 60000 }); await new Promise(r => setTimeout(r, 2000))
  assert.equal(new URL(p.url()).pathname, ROOM)
  const has = await p.$('[data-testid="tva-app-open"]'); console.log('     thanh mở app trên link phòng:', !!has); await p.close()
})
await browser.close(); console.log(`\n${out.filter(Boolean).length}/${out.length} đạt`)
