// E2E 1.8.2 — link phòng Studio (https://class.vananhaudio.com/teamlab/band/<slug>/room/studio/<teamId>) → "đích chờ" → khung Class Mobile mở ĐÚNG phòng.
// WebKit/Playwright iPhone 13 giả lập native (window.androidBridge). Chạy sau run-share-shell.mjs (cùng DB tạm). Studio thật (TeamLab) không chạy ở đây:
// kiểm iframe được trỏ đúng #/project/<pid>/team/<tid>. DeepLinkHost↔appUrlOpen kiểm bằng test đơn vị; ở đây phát đúng sự kiện mà DeepLinkHost phát.
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'

const require = createRequire((process.env.PLAYWRIGHT_DIR || process.env.PUPPETEER_DIR) + '/')
const { webkit, devices } = require('playwright-core')
const BASE = `http://class.localhost:${process.env.VITE_PORT}`
const sql = q => execFileSync(`${process.env.E2E_PG_BIN}/psql`, ['-X', '-q', '-tA', '-h', process.env.E2E_PG_SOCK, '-p', process.env.E2E_PG_PORT, '-U', 'postgres', '-d', 'e2e', '-v', 'ON_ERROR_STOP=1', '-c', q]).toString()
const sleep = ms => new Promise(r => setTimeout(r, ms))
let pass = 0
const ok = m => { pass++; console.log('PASS: [room link] ' + m) }
const errors = []
const PID = '5a5a5a5a-1111-4222-8333-444444444444'
const TID = '973e2ee9-0f61-4184-8c51-333b5488c3f4'
const SLUG = 'la-mua-thu-87e06'

// Bảng projects (giống production: SELECT cho authenticated) — CHỈ trong DB tạm
sql(`create table if not exists public.projects (id uuid primary key, name text);
     alter table public.projects add column if not exists name text, add column if not exists public_slug text, add column if not exists is_public boolean default false, add column if not exists show_on_teamlab_home boolean default false;
     grant select on public.projects to authenticated;
     insert into public.projects (id, name, public_slug, is_public, show_on_teamlab_home) values ('${PID}', 'La mua thu', '${SLUG}', true, true) on conflict (id) do nothing;
     insert into public.projects (id, name, public_slug, is_public, show_on_teamlab_home) values ('5a5a5a5a-1111-4222-8333-555555555555', 'Rieng tu', 'rieng-tu-1', false, false) on conflict (id) do nothing;`)
sql(`notify pgrst, 'reload schema'`); await sleep(2000)

const browser = await webkit.launch()
const newCtx = async () => {
  const ctx = await browser.newContext({ ...devices['iPhone 13'] })
  await ctx.addInitScript(() => { window.androidBridge = { postMessage() {} } })
  return ctx
}
async function login(page, email) {
  await page.fill('#cs-login-email', email); await page.fill('#cs-login-pass', 'e2e'); await page.click('.cs-guest-submit')
  for (let i = 0; i < 40 && !(await page.$('.cm-tabbar')); i++) {
    const cb = await page.$('.csafe-gate input[type=checkbox]:not(:checked)'); if (cb) await cb.click()
    const bt = await page.$('.csafe-gate button:not([disabled])'); if (bt) await bt.click()
    await sleep(500)
  }
  await page.waitForSelector('.cm-tabbar', { timeout: 10000 })
}
// đúng những gì DeepLinkHost làm khi nhận link phòng
const deliver = (page, slug, teamId, at) => page.evaluate(([s, t, a]) => {
  localStorage.setItem('dl.pending', JSON.stringify({ kind: 'studioRoom', slug: s, teamId: t, at: a ?? Date.now() }))
  window.dispatchEvent(new Event('tva:pending-destination'))
}, [slug, teamId, at])
const frameSrc = page => page.evaluate(() => document.querySelector('iframe.cm-studio')?.getAttribute('src') ?? null)

try {
  // 1) CHƯA đăng nhập: link tới trước → đăng nhập xong mở đúng phòng
  const ctx = await newCtx(); const P = await ctx.newPage()
  P.on('pageerror', e => errors.push('pageerror: ' + e.message))
  await P.goto(BASE + '/me', { waitUntil: 'networkidle' })
  await deliver(P, SLUG, TID)
  assert.equal(await P.$('.cm-tabbar'), null, 'chưa đăng nhập')
  await login(P, 'a@test.local')
  await P.waitForSelector('iframe.cm-studio', { state: 'attached', timeout: 15000 }).catch(async e => {
    throw new Error(e.message.split('\n')[0] + ' — diag: ' + (await P.evaluate(() => sessionStorage.getItem('tva-diag-v1')))?.slice(-400) + ' — pending: ' + (await P.evaluate(() => localStorage.getItem('dl.pending'))) + ' — dom: ' + JSON.stringify(await P.evaluate(() => ({ iframes: [...document.querySelectorAll('iframe')].map(f => f.className + '|' + f.getAttribute('src')), wrap: !!document.querySelector('.cm-studio-wrap'), err: document.querySelector('.cm-error')?.textContent, url: location.href }))) + ' — body: ' + (await P.textContent('body')).replace(/\s+/g, ' ').slice(0, 200))
  })
  assert.equal(await frameSrc(P), `/teamlab/index.html?classapp=1#/project/${PID}/team/${TID}`)
  assert.equal(await P.evaluate(() => localStorage.getItem('dl.pending')), null, 'dùng một lần')
  ok('1 link tới lúc CHƯA đăng nhập → sau đăng nhập mở đúng phòng (project + team), đích chờ đã xoá')

  // 2) Đang ở Studio: link khác KHÔNG đổi phòng, có thông báo
  await deliver(P, SLUG, '00000000-0000-4000-8000-000000000000'); await sleep(800)
  assert.ok((await frameSrc(P)).endsWith(`/team/${TID}`), 'không đổi phòng')
  assert.match(await P.textContent('.cm-error[role=alert]'), /đang ở trong Studio/)
  ok('2 đang ở Studio → không tự đổi phòng, có thông báo rõ')
  await P.click('.cm-error[role=alert] button'); await sleep(200)

  // 3) Đã đăng nhập, rời Studio (chọn tab Trang chủ) rồi bấm link: mở đúng phòng, không tải lại trang
  await P.evaluate(() => { window.__marker = 'same-page' })
  await (await P.$$('.cm-tab'))[0].click(); await sleep(1000)
  assert.equal(await P.$('iframe.cm-studio'), null, 'đã rời Studio')
  await deliver(P, SLUG, TID); await P.waitForSelector('iframe.cm-studio', { state: 'attached', timeout: 10000 })
  assert.equal(await P.evaluate(() => window.__marker), 'same-page', 'không tải lại trang')
  assert.ok((await frameSrc(P)).endsWith(`#/project/${PID}/team/${TID}`))
  ok('3 đã đăng nhập, bấm link → mở phòng trong khung, không tải lại')

  // 4) Slug không tồn tại / Team riêng tư → thông báo, không mở Studio
  const C2 = await newCtx(); const Q = await C2.newPage()
  Q.on('pageerror', e => errors.push('pageerror: ' + e.message))
  await Q.goto(BASE + '/me', { waitUntil: 'networkidle' }); await login(Q, 'b@test.local')
  await deliver(Q, 'khong-co-slug', TID); await sleep(1500)
  assert.match(await Q.textContent('.cm-error[role=alert]'), /Không tìm thấy phòng/)
  assert.equal(await Q.$('iframe.cm-studio'), null)
  await Q.click('.cm-error[role=alert] button')
  await deliver(Q, 'rieng-tu-1', TID); await sleep(1500)
  assert.match(await Q.textContent('.cm-error[role=alert]'), /Không tìm thấy phòng/)
  assert.equal(await Q.$('iframe.cm-studio'), null)
  ok('4 slug không có / Team không công khai → "Không tìm thấy phòng", không mở Studio, không lặp')

  // 5) Đích chờ quá hạn (> 30 phút) bị bỏ
  await Q.click('.cm-error[role=alert] button')
  await deliver(Q, SLUG, TID, Date.now() - 31 * 60 * 1000); await sleep(1200)
  assert.equal(await Q.$('iframe.cm-studio'), null)
  assert.equal(await Q.$('.cm-error[role=alert]'), null)
  ok('5 đích chờ quá 30 phút bị bỏ lặng lẽ')

  // 6) Nhật ký chẩn đoán không lộ slug/id đầy đủ
  const dump = await Q.evaluate(() => sessionStorage.getItem('tva-diag-v1') ?? '')
  assert.ok(dump.includes('room.link'), 'có sự kiện room.link')
  assert.ok(!dump.includes(SLUG) && !dump.includes(TID) && !dump.includes(PID), 'không lộ slug/id đầy đủ')
  ok('6 nhật ký chẩn đoán có room.link, không lộ slug/id đầy đủ')

  assert.deepEqual(errors, [], errors.join('\n'))
  console.log(`\n${pass} PASS (WebKit, khung Class Mobile giả lập native)`)
} catch (e) {
  console.log('FAIL:', e.message); process.exitCode = 1
} finally { await browser.close() }
