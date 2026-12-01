// E2E Chrome thật: phản hồi bài trả hiện THÊM trong Trò chuyện — xem scripts/e2e-chat-feedback.sh.
// B (học viên TH01) nộp bài 1.1 qua UI → Thầy yêu cầu nộp lại / nhận xét / chấm Đạt bằng lt_respond THẬT → trigger V3 sinh thông báo.
// Kiểm: cùng nội dung với mục Thông báo · cùng đích · đồng bộ đã đọc + số hai chiều · bộ lọc · quyền · web /me và khung app /classapp.
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { assertControlsVisible } from './visibility.mjs'

const require = createRequire(process.env.PUPPETEER_DIR + '/')
const puppeteer = require('puppeteer-core')
const ORIGIN = `http://class.localhost:${process.env.VITE_PORT}`
const ME = `${ORIGIN}/me`
const TH01 = 'b1000000-0000-4000-8000-000000000001'
const B = 'bbbbbbbb-0000-4000-8000-00000000000b'
const T = 'dddddddd-0000-4000-8000-00000000000d'
const SHOTS = process.env.SHOTS
mkdirSync(SHOTS, { recursive: true })
const sql = q => execFileSync(`${process.env.E2E_PG_BIN}/psql`, ['-X', '-q', '-tA', '-h', process.env.E2E_PG_SOCK, '-p', process.env.E2E_PG_PORT, '-U', 'postgres', '-d', 'e2e', '-v', 'ON_ERROR_STOP=1', '-c', q], { encoding: 'utf8' }).trim()
const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true, args: ['--no-first-run', '--no-default-browser-check'],
})
let pass = 0
const ok = m => { pass++; console.log('PASS: ' + m) }
const errors = []
const sleep = ms => new Promise(r => setTimeout(r, ms))

async function meAs(email, path = '', width = 390, height = 844) {
  let ctx
  for (let i = 0; !ctx; i++) { try { ctx = await browser.createBrowserContext() } catch (e) { if (i > 3) throw e; await sleep(400) } }
  const page = await ctx.newPage()
  await page.setViewport({ width, height, deviceScaleFactor: 1, isMobile: width < 600, hasTouch: width < 600 })
  page.on('pageerror', e => errors.push(`${email} pageerror: ` + e.message))
  page.on('console', m => { if (m.type() === 'error' && !/favicon|manifest|fonts\.g|net::ERR_|Failed to load resource/.test(m.text())) errors.push(`${email} console: ` + m.text()) })
  page.rpcs = []
  page.on('request', r => { const m = r.url().match(/\/rest\/v1\/rpc\/(\w+)/); if (m && r.method() !== 'OPTIONS') page.rpcs.push({ fn: m[1], body: r.postData() ?? '' }) })
  await page.goto(ME, { waitUntil: 'networkidle0' })
  await page.waitForSelector('#cs-login-email', { timeout: 15000 })
  await page.type('#cs-login-email', email); await page.type('#cs-login-pass', 'e2e')
  await page.click('.cs-guest-submit')
  await page.waitForSelector('.cs-account', { timeout: 15000 })
  if (path) await page.goto(ORIGIN + path, { waitUntil: 'networkidle0' })
  return { ctx, page }
}
const waitText = (page, re, timeout = 15000) => page.waitForFunction(r => new RegExp(r, 'u').test(document.body.textContent), { timeout }, re.source)
async function clickText(page, label, scope = 'button', within = 'body') {
  const h = await page.waitForFunction((l, s, w) => [...document.querySelectorAll(`${w} ${s}`)].find(b => b.textContent.trim() === l && !b.disabled && b.offsetParent !== null),
    { timeout: 15000 }, label, scope, within)
  await h.asElement().click()
}
const noHScroll = async (page, label) => {
  const [sw, iw] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])
  assert.ok(sw <= iw + 1, `${label}: tràn ngang ${sw} > ${iw}`)
}
// Các dòng thông báo trong một vùng: đúng những gì người dùng đọc được
const rows = (page, scope) => page.$$eval(`${scope} .cs-nr`, els => els.map(e => ({
  chip: e.querySelector('.cs-nr-chip')?.textContent.trim(), body: e.querySelector('.cs-nr-body')?.textContent.trim(),
  action: e.querySelector('.cs-nr-act')?.textContent.replace(/\s+/g, ' ').trim(), unread: e.classList.contains('is-unread'),
})))
const FB = '[data-testid="chat-feedback"]'
// Số trên menu/tab Trò chuyện và trên chuông (web /me và khung app)
const labelCount = (page, re) => page.evaluate(src => {
  const r = new RegExp(src, 'u')
  for (const e of document.querySelectorAll('button, a')) {
    if (!e.offsetParent && getComputedStyle(e).position !== 'fixed') continue
    const t = e.getAttribute('aria-label') ?? ''; if (r.test(t)) return Number(t.match(/(\d+) chưa đọc/)?.[1] ?? 0)
  }
  return null
}, re.source)
const bell = page => labelCount(page, /^Thông báo(, \d+ chưa đọc)?$/)
const webChatBadge = page => page.evaluate(() => {
  const el = [...document.querySelectorAll('.cs-nav a, .cs-nav button, nav a, nav button, aside a, aside button')]
    .find(e => /^Trò chuyện/.test(e.textContent.trim()) && e.offsetParent !== null)
  return el ? Number(el.querySelector('.cs-nav-badge')?.textContent.trim() ?? 0) : null
})
const appChatBadge = page => labelCount(page, /^Trò chuyện(, \d+ chưa đọc)?$/)
async function until(fn, want, label, timeout = 20000) {
  const end = Date.now() + timeout; let got
  while (Date.now() < end) { got = await fn(); if (JSON.stringify(got) === JSON.stringify(want)) return; await sleep(250) }
  assert.deepEqual(got, want, label)
}
const readCursor = () => Number(sql(`select coalesce((select last_read_seq from class_system_notice_reads where user_id = '${B}'), 0)`))
const serverUnread = kinds => Number(sql(`select count(*) from class_system_notices where user_id = '${B}' ${kinds ? `and kind in (${kinds})` : ''}
  and seq > coalesce((select last_read_seq from class_system_notice_reads where user_id = '${B}'), 0)`))
const FEEDBACK = `'checkpoint_graded','teacher_commented','question_answered'`
const teacher = (thread, body, verdict) => sql(`select set_config('request.jwt.claims', '{"sub":"${T}","role":"authenticated"}', false);
  select public.lt_respond('${thread}', 'teacher_feedback', '${body}', ${verdict ? `'${verdict}'` : 'null'})`)

let ctx, page, threadId

// ── 1. B nộp bài 1.1 qua UI; chưa có phản hồi → Trò chuyện không dựng khu phản hồi ──
;({ ctx, page } = await meAs('b@test.local', `/me/classes/${TH01}/sessions/1`, 1280))
await page.waitForSelector('#bai-tra-1\\.1', { timeout: 15000 })
await clickText(page, 'TRẢ BÀI', 'button', '#bai-tra-1\\.1')
await page.waitForSelector('#bai-tra-1\\.1 textarea')
await page.type('#bai-tra-1\\.1 textarea', 'Em gửi bài âm giai C–Am.')
await clickText(page, 'Gửi bài', 'button', '#bai-tra-1\\.1')
await page.waitForFunction(() => /Đã trả · Chờ chấm/.test(document.querySelector('#bai-tra-1\\.1')?.textContent ?? ''), { timeout: 15000 })
await clickText(page, 'Xem cuộc trao đổi', 'button', '#bai-tra-1\\.1')
await page.waitForFunction(() => location.pathname.startsWith('/me/t/'))
threadId = await page.evaluate(() => location.pathname.split('/').pop())
await page.goto(`${ME}/chat`, { waitUntil: 'networkidle0' }); await page.waitForSelector('[data-testid="inbox"]')
await sleep(1000)
assert.equal(await page.$(FB), null)
ok('Chưa có phản hồi: Trò chuyện không dựng khu "Phản hồi bài trả"')
await ctx.close()

// ── 2. Thầy phản hồi (lt_respond thật → trigger V3). Thêm 2 thông báo LOẠI KHÁC cho B (chỉ được ở chuông) ──
teacher(threadId, 'Nhịp chưa đều, em quay lại đoạn giữa.', 'retry')
teacher(threadId, 'Tay trái thả lỏng thêm.', null)
teacher(threadId, 'Âm giai đã đều.', 'pass')
sql(`insert into class_system_notices (user_id, kind, body, ref_type, ref_key, dedupe_key)
  values ('${B}', 'submission_received', 'Thông báo loại khác (không phải phản hồi).', 'thread', '${threadId}', 'e2e:other:1')`)
// một tin nhắn riêng chưa đọc → số Trò chuyện = hội thoại chưa đọc + phản hồi chưa đọc
sql(`update dm_conversations set last_seq = 3, last_message_at = now();
  insert into dm_messages (conversation_id, seq, sender_kind, sender_id, body)
  select id, 3, 'user', 'aaaaaaaa-0000-4000-8000-00000000000a', 'Tối nay tập chung nhé' from dm_conversations`)
const total = serverUnread(), fb = serverUnread(FEEDBACK)
assert.equal(fb, 3, 'trigger V3 sinh đúng 3 phản hồi')
assert.equal(total, 4)
ok('Dữ liệu: 3 phản hồi (nộp lại · nhận xét · ĐẠT) + 1 thông báo loại khác + 1 tin nhắn riêng chưa đọc')

;({ ctx, page } = await meAs('b@test.local', '/me/notices', 1280))
await page.waitForSelector('.cs-nr', { timeout: 20000 })
const noticePage = await rows(page, 'body')
assert.equal(noticePage.length, 4, 'mục Thông báo giữ nguyên đủ 4')
await page.goto(`${ME}/chat`, { waitUntil: 'networkidle0' }); await page.waitForSelector(FB, { timeout: 20000 })
const inChat = await rows(page, FB)
assert.deepEqual(inChat, noticePage.filter(r => !r.body.startsWith('Thông báo loại khác')))
assert.deepEqual(inChat.map(r => r.chip), ['ĐẠT', 'Nhận xét', 'NỘP LẠI'])
ok('Trò chuyện hiện đúng 3 phản hồi, TRÙNG TỪNG CHỮ (nhãn, nội dung, nút, dấu chưa đọc) với mục Thông báo; loại khác không vào')
assert.equal(readCursor(), 0); ok('Chỉ mở Thông báo / Trò chuyện không tự đánh dấu đã đọc')
await until(() => webChatBadge(page), 1 + fb, 'số menu Trò chuyện')
assert.equal(await bell(page), total)
assert.equal(await page.$eval('[data-testid="chip-unread"] .cs-inbox-chip-n', e => Number(e.textContent)), 1 + fb)
ok(`Số: menu Trò chuyện = ${1 + fb} (1 tin riêng + ${fb} phản hồi) · chip "Chưa đọc" = ${1 + fb} · chuông = ${total}`)
const above = await page.evaluate(sel => {
  const a = document.querySelector(sel).getBoundingClientRect(), r = document.querySelector('.cs-inbox-row')?.getBoundingClientRect()
  return { inView: a.top >= 0 && a.top < innerHeight / 2, beforeList: !!r && a.bottom <= r.top + 1 }
}, FB)
assert.deepEqual(above, { inView: true, beforeList: true }); ok('Vị trí: ngay đầu Trò chuyện, trên các cuộc trò chuyện, thấy ngay không cần cuộn')
await assertControlsVisible(page, 'Trò chuyện 1280')
await page.screenshot({ path: `${SHOTS}/fb-1280-chat.png` })

// ── 3. Bộ lọc + tìm kiếm ──
for (const tab of ['dm', 'class', 'band']) { await page.click(`[data-testid="tab-${tab}"]`); await sleep(300); assert.equal(await page.$(FB), null, tab) }
await page.click('[data-testid="tab-all"]'); await page.waitForSelector(FB)
await page.type('[data-testid="inbox-search"]', 'Bình'); await sleep(600); assert.equal(await page.$(FB), null)
await page.click('.cs-inbox-search-x'); await page.waitForSelector(FB)
await page.click('[data-testid="chip-unread"]'); await sleep(500)
assert.equal((await rows(page, FB)).length, 3)
await page.click('[data-testid="chip-unread"]'); await page.waitForSelector(FB)
ok('Khu phản hồi chỉ ở tab Tất cả, ẩn khi tìm kiếm / tab khác, có trong lọc "Chưa đọc"')

// ── 4. Bấm phản hồi GIỮA (Nhận xét) trong Trò chuyện → đúng đích, đồng bộ hai nơi theo luật hiện hành ──
await page.evaluate(sel => document.querySelectorAll(`${sel} .cs-nr-main`)[1].click(), FB)
await page.waitForFunction(id => location.pathname === `/me/t/${id}` && location.search === '?focus=ket-qua', { timeout: 15000 }, threadId)
await waitText(page, /Âm giai đã đều/)
await page.waitForSelector('.lt-ev.is-teacher.is-focus', { timeout: 10000 })
ok('Bấm ở Trò chuyện → thẳng /me/t/<bài trả>?focus=ket-qua, đưa phản hồi của Thầy vào tầm nhìn (đúng đường của mục Thông báo)')
const leftFb = serverUnread(FEEDBACK), leftAll = serverUnread()
assert.equal(leftFb, 1); assert.equal(leftAll, 2)   // mục mới hơn: ĐẠT + loại khác
await until(() => bell(page), leftAll, 'chuông sau khi đọc ở Trò chuyện')
await until(() => webChatBadge(page), 1 + leftFb, 'menu Trò chuyện sau khi đọc')
ok(`Đọc ở Trò chuyện: server, chuông (${leftAll}) và menu Trò chuyện (${1 + leftFb}) cùng giảm ngay`)
await page.goBack(); await page.waitForSelector(FB, { timeout: 15000 })
await until(async () => (await rows(page, FB)).map(r => [r.chip, r.unread]), [['ĐẠT', true]], 'khu phản hồi sau khi quay lại')
ok('Quay lại Trò chuyện: chỉ còn phản hồi chưa đọc được hiện khi thu gọn')
await page.click('[data-testid="chat-feedback-toggle"]')
await until(async () => (await rows(page, FB)).map(r => [r.chip, r.unread]), [['ĐẠT', true], ['Nhận xét', false], ['NỘP LẠI', false]], 'mở rộng')
await assertControlsVisible(page, 'Trò chuyện mở rộng')
ok('"Xem tất cả phản hồi": đủ cả phản hồi cũ đã đọc')

// ── 5. Đọc ở CHUÔNG khi Trò chuyện đang mở → Trò chuyện đổi ngay, không tải lại trang ──
await page.evaluate(() => { window.__same = true })
await page.click('.cs-bell-btn'); await page.waitForSelector('.cs-notif-pop .cs-nr-markall', { timeout: 15000 })
await page.click('.cs-notif-pop .cs-nr-markall')
await until(async () => (await rows(page, FB)).filter(r => r.unread).length, 0, 'Trò chuyện sau khi đọc hết ở chuông', 8000)
await until(() => webChatBadge(page), 1, 'menu Trò chuyện còn lại tin riêng')
await until(() => bell(page), 0, 'chuông về 0')
assert.equal(await page.evaluate(() => window.__same), true)
ok('"Đánh dấu tất cả đã đọc" ở chuông → Trò chuyện cập nhật ngay: hết dấu chưa đọc, menu chỉ còn tin nhắn riêng')
await page.keyboard.press('Escape')

// ── 6. Thông báo MỚI khi đang mở + đọc ở THIẾT BỊ KHÁC → theo nhịp polling ──
sql(`insert into class_system_notices (user_id, kind, body, ref_type, ref_key, dedupe_key)
  values ('${B}', 'question_answered', 'Thầy đã trả lời câu hỏi của bạn.', 'thread', '${threadId}', 'e2e:new:1')`)
await until(async () => (await rows(page, FB)).filter(r => r.unread).map(r => r.chip), ['Trả lời'], 'phản hồi mới', 75000)
await until(() => webChatBadge(page), 2, 'menu +1'); await until(() => bell(page), 1, 'chuông +1')
ok('Phản hồi mới đến khi đang mở: tự hiện trong Trò chuyện, hai số cùng tăng (không tải lại)')
sql(`insert into class_system_notice_reads (user_id, last_read_seq) select '${B}', max(seq) from class_system_notices
  on conflict (user_id) do update set last_read_seq = excluded.last_read_seq`)
await until(async () => (await rows(page, FB)).filter(r => r.unread).length, 0, 'đọc ở thiết bị khác', 75000)
await until(() => webChatBadge(page), 1, 'menu sau khi đọc ở thiết bị khác')
ok('Đọc ở thiết bị khác: Trò chuyện và số tự khớp theo nhịp cập nhật sẵn có')
const marks = page.rpcs.filter(r => r.fn === 'class_system_notice_mark_read').length
assert.equal(marks, 2, `đúng 2 lần đánh dấu do 2 thao tác bấm, thực tế ${marks}`)
assert.ok(page.rpcs.filter(r => r.fn === 'class_system_notices').every(r => JSON.parse(r.body).p_limit <= 100))
ok('Chỉ dùng API sẵn có; đánh dấu đọc đúng bằng số thao tác bấm; mỗi lần tải ≤ 100 thông báo')
await ctx.close()

// ── 7. Quyền: Thầy và học viên khác không thấy khu phản hồi của B ──
for (const who of ['t@test.local', 'a@test.local']) {
  ;({ ctx, page } = await meAs(who, '/me/chat', 1280))
  await page.waitForSelector('[data-testid="inbox"]', { timeout: 15000 }); await sleep(1500)
  assert.equal(await page.$(FB), null, who)
  await ctx.close()
}
ok('Thầy (chỉ có thông báo "học viên nộp bài") và học viên cùng lớp: không có khu phản hồi')

// ── 8. Responsive web + KHUNG APP (/classapp — đúng component của bản app kế tiếp) ──
sql(`delete from class_system_notice_reads where user_id = '${B}'`)
for (const w of [320, 390, 768, 1440]) {
  ;({ ctx, page } = await meAs('b@test.local', '/me/chat', w))
  await page.waitForSelector(FB, { timeout: 20000 })
  await noHScroll(page, `Trò chuyện ${w}px`)
  const fits = await page.$$eval(`${FB} .cs-nr-main, ${FB} .cs-chat-fb-more`, els => els.every(e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.height >= 32 }))
  assert.ok(fits, `${w}px: hàng phản hồi nằm trong màn, đủ cao để bấm`)
  await assertControlsVisible(page, `Trò chuyện ${w}px`)
  await page.screenshot({ path: `${SHOTS}/fb-${w}-chat.png` })
  await ctx.close()
}
ok('Web 320/390/768/1440: không tràn ngang, bấm được, không có nút vô hình')

;({ ctx, page } = await meAs('b@test.local', '/classapp', 390))
// khung app yêu cầu đồng ý Quy tắc cộng đồng ở lần đầu (hành vi sẵn có) → bấm như người dùng thật
await Promise.race([page.waitForSelector('.cm-tabbar', { timeout: 20000 }), clickText(page, 'Tôi đồng ý và tiếp tục')])
await page.waitForSelector('.cm-tabbar', { timeout: 20000 })
const appUnread = serverUnread(FEEDBACK)
await until(() => appChatBadge(page), 1 + appUnread, 'số trên tab Trò chuyện của khung app')
assert.equal(await bell(page), serverUnread())
await page.evaluate(() => [...document.querySelectorAll('.cm-tab')].find(b => /Trò chuyện/.test(b.textContent)).click())
await page.waitForSelector(FB, { timeout: 20000 })
await noHScroll(page, 'khung app Trò chuyện'); await assertControlsVisible(page, 'khung app Trò chuyện')
await page.screenshot({ path: `${SHOTS}/fb-app-390-chat.png` })
await page.evaluate(sel => document.querySelector(`${sel} .cs-nr-main`).click(), FB)
await page.waitForSelector('.lt-ev.is-teacher.is-focus', { timeout: 15000 })
await until(() => appChatBadge(page), 1, 'tab app sau khi đọc mục mới nhất'); await until(() => bell(page), 0, 'chuông app')
await page.screenshot({ path: `${SHOTS}/fb-app-390-thread.png` })
await page.click('.cm-top-back'); await page.waitForSelector(FB, { timeout: 15000 })
ok(`Khung app: tab Trò chuyện = ${1 + appUnread}, bấm mở đúng bài trả, đọc xong tab + chuông cùng giảm, "‹" quay lại đúng Trò chuyện`)
await page.click('.cm-top-row [aria-label^="Thông báo"]'); await page.waitForSelector('.cs-nr', { timeout: 15000 })
assert.equal((await rows(page, 'body')).filter(r => r.unread).length, 0)
ok('Khung app: mục Thông báo vẫn đủ, trạng thái đã đọc khớp')
await ctx.close()

await browser.close()
assert.deepEqual(errors, [], 'console/page errors: ' + errors.join(' | '))
ok('không có lỗi console/pageerror')
console.log(`ALL CHAT FEEDBACK E2E PASS (${pass})`)
