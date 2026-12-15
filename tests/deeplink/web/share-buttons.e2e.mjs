// Nút Chia sẻ / Sao chép trên preview: B=<origin preview> PUPPETEER_CORE=<puppeteer-core> node tests/deeplink/web/share-buttons.e2e.mjs
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
const require = createRequire(import.meta.url)
const puppeteer = require(process.env.PUPPETEER_CORE || 'puppeteer-core')
const B = process.env.B || 'https://deploy-preview-108--reliable-genie-43d4dc.netlify.app'
const SONG = 'con-duong-xua-em-di-daisy-pham-va-huu-th-b016e'
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--no-sandbox'] })
const t = async (n, f) => { try { await f(); console.log('PASS', n) } catch (e) { console.log('FAIL', n, '\n   ', String(e.message).slice(0, 400)); process.exitCode = 1 } }
const open = async (stub) => {
  const ctx = browser.defaultBrowserContext(); await ctx.overridePermissions(B, ['clipboard-read', 'clipboard-write'])
  const p = await browser.newPage(); await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true })
  await p.evaluateOnNewDocument(stub); await p.goto(`${B}/teamlab/song/${SONG}`, { waitUntil: 'networkidle2', timeout: 60000 })
  await p.waitForSelector('[data-testid="song-share-button"]', { timeout: 30000 }); await p.click('[data-testid="song-share-button"]')
  return p
}
const BAND = 'tinh-ca-cua-linh-e7004'
const open2 = async (path, btn, stub) => {
  const ctx = browser.defaultBrowserContext(); await ctx.overridePermissions(B, ['clipboard-read', 'clipboard-write'])
  const p = await browser.newPage(); await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true })
  await p.evaluateOnNewDocument(stub); await p.goto(`${B}${path}`, { waitUntil: 'networkidle2', timeout: 60000 })
  await p.waitForSelector(btn, { timeout: 30000 }); return p
}
const OFF = 'https://class.vananhaudio.com'
for (const [name, path, btn, want] of [['bài hát', `/teamlab/song/${SONG}`, '[data-testid="song-share-button"]', `${OFF}/teamlab/song/${SONG}`], ['Band', `/teamlab/band/${BAND}`, '[data-testid="band-share-button"]', `${OFF}/teamlab/band/${BAND}`]]) {
  await t(`S ${name}: nút Chia sẻ → navigator.share nhận link chính thức (không preview)`, async () => {
    const p = await open2(path, btn, 'window.__shared=[]; navigator.share=async d=>{window.__shared.push(d)}; navigator.canShare=()=>true')
    await p.click(btn); await new Promise(r => setTimeout(r, 1000))
    const sh = await p.evaluate(() => window.__shared); console.log('    share nhận:', JSON.stringify(sh))
    assert.equal(sh.length, 1); assert.equal(sh[0].url, want); assert.ok(!/netlify|localhost/.test(JSON.stringify(sh)))
    await p.close()
  })
  await t(`C ${name}: không có share sheet → Sao chép liên kết: clipboard = link chính thức`, async () => {
    const p = await open2(path, btn, 'Object.defineProperty(navigator,"share",{value:undefined,configurable:true}); Object.defineProperty(navigator,"canShare",{value:undefined,configurable:true}); window.__copied=[]; Object.defineProperty(navigator,"clipboard",{value:{writeText:async t=>{window.__copied.push(t)}},configurable:true})')
    await p.click(btn); await new Promise(r => setTimeout(r, 1000))
    const cp = await p.evaluate(() => window.__copied); const st = await p.$eval(btn.replace('-button','-status'), e => e.textContent); console.log('    sao chép:', JSON.stringify(cp), '| trạng thái:', st)
    assert.equal(cp.length, 1); assert.equal(cp[0].trim(), want); await p.close()
  })
}
await browser.close()
