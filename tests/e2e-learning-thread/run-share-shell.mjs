// E2E 1.8.2 — luồng "Khoanh để hỏi → Gửi bạn bè → Mở cuộc trò chuyện → người nhận mở vùng khoanh" TRONG KHUNG CLASS MOBILE như app native
// (WebKit/Playwright, iPhone 13, giả lập nền tảng native bằng window.androidBridge ⇒ "/me" mở khung 5 tab). Chạy SAU run-share-region-db.mjs (DB đã có V2/V3).
// Chứng minh 3 lỗi build 38: (1) chạm ô "Tìm bạn bè" phải lấy được focus + gõ được; (2) "Mở cuộc trò chuyện" phải mở hội thoại trong khung (không tải lại);
// (3) người nhận thấy thẻ chia sẻ, chạm "Mở vùng khoanh" mở đúng Buổi + tô vùng; tin được lưu ĐÚNG MỘT bản. WebKit ≠ iPhone thật.
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'

const require = createRequire((process.env.PLAYWRIGHT_DIR || process.env.PUPPETEER_DIR) + '/')
const { webkit, devices } = require('playwright-core')
const BASE = `http://class.localhost:${process.env.VITE_PORT}`
const sql = q => execFileSync(`${process.env.E2E_PG_BIN}/psql`, ['-X', '-q', '-tA', '-h', process.env.E2E_PG_SOCK, '-p', process.env.E2E_PG_PORT, '-U', 'postgres', '-d', 'e2e', '-v', 'ON_ERROR_STOP=1', '-c', q], { encoding: 'utf8' }).trim()
const sleep = ms => new Promise(r => setTimeout(r, ms))
const TH01 = 'b1000000-0000-4000-8000-000000000001'
let pass = 0
const ok = m => { pass++; console.log('PASS: [shell share] ' + m) }
const errors = []

// Nền: khung Mobile hỏi đồng ý Quy tắc cộng đồng (bản giả CHỈ cho DB tạm) + 9 người bạn thêm để ô "Tìm bạn bè" xuất hiện (> 8 bạn)
sql(`create or replace function public.class_ugc_status() returns table(accepted_version int, required_version int) language sql stable as $$ select 1, 1 $$;
     create or replace function public.class_ugc_accept(p_version int) returns void language sql as $$ select $$;
     grant execute on function public.class_ugc_status() to authenticated, anon;`)
sql(`insert into auth.users (id, email) select ('f000000'||g||'-0000-4000-8000-00000000000f')::uuid, 'f'||g||'@test.local' from generate_series(1,9) g on conflict do nothing;
     insert into public.app_users (id, role, name, email) select ('f000000'||g||'-0000-4000-8000-00000000000f')::uuid, 'student', 'Bạn '||g, 'f'||g||'@test.local' from generate_series(1,9) g on conflict do nothing;
     insert into public.edu_students (user_id, full_name, display_name, email, phone, level) select ('f000000'||g||'-0000-4000-8000-00000000000f')::uuid, 'Bạn số '||g, 'Bạn '||g, 'f'||g||'@test.local', '09000001'||g, 'beginner' from generate_series(1,9) g on conflict do nothing;
     insert into public.friendships (requester_id, addressee_id, status, responded_at) select 'aaaaaaaa-0000-4000-8000-00000000000a', ('f000000'||g||'-0000-4000-8000-00000000000f')::uuid, 'accepted', now() from generate_series(1,9) g on conflict do nothing;`)

sql(`notify pgrst, 'reload schema'`); await sleep(2000)   // PostgREST nạp lại schema (hàm giả vừa tạo) trước khi đăng nhập
const browser = await webkit.launch()
async function open(email) {
  const ctx = await browser.newContext({ ...devices['iPhone 13'] })
  await ctx.addInitScript(() => { window.androidBridge = { postMessage() {} } })
  const page = await ctx.newPage()
  page.on('pageerror', e => errors.push(`${email} pageerror: ${e.message}`))
  await page.goto(BASE + '/me', { waitUntil: 'networkidle' })
  await page.fill('#cs-login-email', email); await page.fill('#cs-login-pass', 'e2e'); await page.click('.cs-guest-submit')
  for (let i = 0; i < 40 && !(await page.$('.cm-tabbar')); i++) {
    const cb = await page.$('.csafe-gate input[type=checkbox]:not(:checked)'); if (cb) await cb.click()
    const bt = await page.$('.csafe-gate button:not([disabled])'); if (bt) await bt.click()
    await sleep(500)
  }
  await page.waitForSelector('.cm-tabbar', { timeout: 10000 }).catch(async e => { throw new Error(e.message.split('\n')[0] + ' — trang đang hiện: ' + (await page.textContent('body')).replace(/\s+/g, ' ').slice(0, 200)) })
  return page
}
const tabs = page => page.$$('.cm-tab')
const dmCount = () => Number(sql(`select count(*) from dm_messages where ref_type = 'share_note'`))

try {
  // ── Người gửi (An) ──
  const A = await open('a@test.local')
  const noteText = 'Câu hỏi trong khung ' + Date.now()
  await (await tabs(A))[1].click(); await sleep(1200)
  await A.evaluate(c => document.querySelector(`a[href="/me/classes/${c}"]`)?.click(), TH01); await sleep(1500)
  await A.evaluate(() => [...document.querySelectorAll('.cm-content button')].find(x => /^Buổi 01/.test(x.textContent.trim()))?.click()); await sleep(3000)
  await A.click('[data-testid=region-start]'); await A.waitForSelector('[data-testid=region-capture]')
  await A.evaluate(() => { const e = [...document.querySelectorAll('[data-tp]')].find(x => /blocks\.\d+\.text$/.test(x.dataset.tp) && x.textContent.length > 30); e.scrollIntoView({ block: 'center' }) }); await sleep(500)
  const r = await A.evaluate(() => { const e = [...document.querySelectorAll('[data-tp]')].find(x => /blocks\.\d+\.text$/.test(x.dataset.tp) && x.textContent.length > 30); const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height } })
  await A.evaluate(async ([a, c]) => {
    const cap = document.querySelector('[data-testid=region-capture]'); const mk = (t, p) => new PointerEvent(t, { pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: p.x, clientY: p.y, bubbles: true, cancelable: true })
    const w = () => new Promise(r => setTimeout(r, 30))
    cap.dispatchEvent(mk('pointerdown', a)); await w()
    for (let i = 1; i <= 6; i++) { cap.dispatchEvent(mk('pointermove', { x: a.x + (c.x - a.x) * i / 6, y: a.y + (c.y - a.y) * i / 6 })); await w() }
    cap.dispatchEvent(mk('pointerup', c))
  }, [{ x: r.x + 2, y: r.y - 2 }, { x: r.x + r.w - 2, y: r.y + r.h + 2 }])
  await sleep(600)
  await A.click('[data-testid=region-ask]'); await sleep(500)
  await A.fill('#share-note-text', noteText)
  await A.click('text=Gửi cho bạn bè'); await A.waitForSelector('[role=dialog] [role=radio]', { timeout: 15000 })
  const n0 = dmCount()

  // Lỗi 1: ô tìm kiếm phải nhận focus khi chạm và gõ được (khung cha render lại không được cướp focus)
  assert.ok((await A.$$('[role=dialog] [role=radio]')).length > 8, 'đủ bạn để hiện ô tìm kiếm')
  await A.tap('[role=dialog] input[type=search]'); await sleep(400)
  assert.equal(await A.evaluate(() => document.activeElement?.tagName + '/' + document.activeElement?.type), 'INPUT/search', 'chạm ô "Tìm bạn bè" → focus nằm ở ô, không bị kéo về nút Đóng')
  await A.evaluate(() => window.dispatchEvent(new Event('resize'))); await sleep(300)   // khung cha render lại (như bàn phím mở/đóng)
  const geo = () => A.evaluate(() => { const i = document.querySelector('[role=dialog] input[type=search]').getBoundingClientRect(); const c = document.querySelector('[role=dialog]').getBoundingClientRect(); return { inputTop: Math.round(i.top), cardTop: Math.round(c.top), cardH: Math.round(c.height), vv: [Math.round(window.visualViewport.offsetTop), Math.round(window.visualViewport.height)], lock: document.body.style.overflow, vars: [document.documentElement.style.getPropertyValue('--vv-top'), document.documentElement.style.getPropertyValue('--vv-h')] } })
  const g0 = await geo()
  await A.keyboard.type('Bình'); await sleep(300)
  assert.equal(await A.$eval('[role=dialog] input[type=search]', e => e.value), 'Bình')
  // Giao diện KHÔNG nhảy khi gõ: lọc 10 → 1 người nhưng thẻ + ô tìm giữ nguyên vị trí/chiều cao; lớp phủ bám vùng nhìn thấy; nền khoá cuộn
  const g1 = await geo()
  assert.deepEqual([g1.inputTop, g1.cardTop, g1.cardH], [g0.inputTop, g0.cardTop, g0.cardH], `thẻ/ô tìm không nhảy khi lọc: ${JSON.stringify([g0, g1])}`)
  assert.deepEqual(g1.vars, [`${g1.vv[0]}px`, `${g1.vv[1]}px`], 'lớp phủ bám visualViewport')
  assert.equal(g1.lock, 'hidden', 'trang nền khoá cuộn khi sheet mở')
  assert.equal((await A.$$('[role=dialog] [role=radio]')).length, 1, 'gõ lọc danh sách còn đúng người cần tìm')
  ok('1 chạm ô "Tìm bạn bè" lấy được focus, vẫn giữ sau khi khung render lại, gõ được và lọc đúng')

  // Gửi (bấm đúp = một lần) → lưu đúng MỘT tin
  await A.click('[role=dialog] [role=radio]')
  await A.evaluate(() => { const b = [...document.querySelectorAll('[role=dialog] button')].find(x => /^Gửi cho /.test(x.textContent.trim())); b.click(); b.click() })
  await A.waitForSelector('text=Mở cuộc trò chuyện', { timeout: 15000 })
  assert.equal(dmCount(), n0 + 1, 'đúng MỘT tin chia sẻ được lưu (không mất, không trùng)')
  ok('2 gửi bạn bè (bấm đúp): đúng một tin được lưu trong DB')

  // Lỗi 2: "Mở cuộc trò chuyện" mở hội thoại TRONG khung, không tải lại trang; thấy ngay thẻ vừa gửi
  const loadMarker = await A.evaluate(() => (window.__e2eMarker = 'còn nguyên', performance.timeOrigin))
  await A.click('text=Mở cuộc trò chuyện'); await sleep(2500)
  assert.equal(await A.evaluate(() => window.__e2eMarker), 'còn nguyên', 'không tải lại trang')
  assert.equal(await A.evaluate(() => performance.timeOrigin), loadMarker)
  assert.ok(await A.$('.cm-tabbar'), 'vẫn trong khung 5 tab')
  assert.match(await A.textContent('body'), /Bình/, 'đang ở hội thoại với người vừa gửi')
  const sentCards = await A.$$eval('a.cs-share-card', es => es.map(e => e.textContent))
  assert.ok(sentCards.some(t => t.includes(noteText)), 'hội thoại hiện thẻ chia sẻ vừa gửi')
  assert.equal(sentCards.filter(t => t.includes(noteText)).length, 1, 'thẻ chỉ hiện một lần')
  ok('3 "Mở cuộc trò chuyện" mở đúng hội thoại trong khung (không tải lại) và thấy thẻ vừa gửi, một lần')

  // Chẩn đoán (không nội dung): có sự kiện chia sẻ/điều hướng/thẻ, và TUYỆT ĐỐI không có lời nhắn, tên, id đầy đủ
  const diagTxt = await A.evaluate(() => sessionStorage.getItem('tva-diag-v1') ?? '')
  for (const k of ['dm_share', 'link', 'conv.load', 'card']) assert.ok(diagTxt.includes(`"k":"${k}`), 'nhật ký có sự kiện ' + k)
  assert.ok(!diagTxt.includes(noteText) && !diagTxt.includes('Bình') && !/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}/.test(diagTxt), 'nhật ký KHÔNG chứa lời nhắn, tên hay id đầy đủ')
  ok('3b nhật ký chẩn đoán ghi dm_share/link/conv.load/card, không có nội dung/tên/id đầy đủ')

  // Hồi quy điều hướng chung: Quay lại → chuyển 5 tab → quay lại tab → mở lạnh theo địa chỉ; không lần nào tải lại trang
  const stay = async what => assert.equal(await A.evaluate(() => window.__e2eMarker), 'còn nguyên', 'không tải lại trang: ' + what)
  await A.click('button[aria-label="Quay lại danh sách trò chuyện"]'); await sleep(800); await stay('Quay lại')
  assert.ok(!(await A.$('.cs-chat-back')), 'đã rời màn hội thoại về danh sách')
  for (const i of [0, 1, 2, 3, 4, 3]) { await (await tabs(A))[i].click(); await sleep(700); await stay('tab ' + i); assert.ok(await A.$('.cm-tabbar')) }
  const conv = sql(`select conversation_id from dm_messages where ref_type = 'share_note' order by created_at desc limit 1`)
  await A.goto(`${BASE}/me/chat/${conv}`, { waitUntil: 'networkidle' }); await sleep(3500)
  assert.ok(await A.$('.cm-tabbar'), 'mở lạnh theo địa chỉ vẫn vào khung')
  assert.ok((await A.$$eval('a.cs-share-card', es => es.map(e => e.textContent))).some(t => t.includes(noteText)), 'mở lạnh /me/chat/<id> → đúng hội thoại, thấy thẻ vừa gửi')
  ok('3c điều hướng chung: Quay lại, chuyển 5 tab, mở lạnh theo địa chỉ — không tải lại, đúng đích')

  // ── Người nhận (Bình) ──
  const B = await open('b@test.local')
  await (await tabs(B))[3].click(); await sleep(2500)
  await B.evaluate(() => [...document.querySelectorAll('.cm-content button, .cm-content a')].find(x => /An/.test(x.textContent))?.click()); await sleep(2500)
  const recv = await B.$$eval('a.cs-share-card', es => es.map(e => e.textContent))
  assert.equal(recv.filter(t => t.includes(noteText)).length, 1, 'người nhận thấy đúng MỘT thẻ với nội dung đã gửi')
  assert.ok(!(await B.$('.cs-share-card.is-unavailable')), 'thẻ không báo "không khả dụng"')
  ok('4 người nhận thấy thẻ chia sẻ đúng nội dung, một lần')

  // Lỗi 3: chạm thẻ → mở đúng Buổi + tô vùng khoanh, trong khung
  await B.evaluate(t => [...document.querySelectorAll('a.cs-share-card')].find(e => e.textContent.includes(t)).click(), noteText); await sleep(5000)
  assert.ok(await B.$('.cm-tabbar'), 'vẫn trong khung')
  assert.equal(await B.evaluate(() => document.querySelector('.cm-top')?.textContent?.includes('Buổi học')), true, 'mở màn Buổi học')
  const hl = await B.evaluate(() => ({ outline: document.querySelectorAll('.lsn-rg-outline').length, fills: document.querySelectorAll('.lsn-rg-fill').length }))
  assert.ok(hl.outline >= 1 && hl.fills >= 1, 'vùng khoanh được tô: ' + JSON.stringify(hl))
  ok('5 người nhận chạm "Mở vùng khoanh" → đúng Buổi học + vùng được tô, trong khung')
  await B.click('button[aria-label="Quay lại"]'); await sleep(1500)
  assert.ok((await B.$$eval('a.cs-share-card', es => es.map(e => e.textContent))).some(t => t.includes(noteText)), 'Quay lại từ Buổi học → về đúng hội thoại')
  ok('6 người nhận bấm Quay lại từ Buổi học → về hội thoại có thẻ')
  assert.deepEqual(errors, [], errors.join('\n'))
  console.log(`\n${pass} PASS (WebKit, khung Class Mobile giả lập native)`)
} catch (e) {
  console.log('FAIL:', e.message); process.exitCode = 1
} finally { await browser.close() }
