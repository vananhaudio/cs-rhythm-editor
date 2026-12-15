// Chạy: SITE=<build Class, có thư mục teamlab/> PLAYWRIGHT_CORE=<playwright-core> [CHROMIUM_PATH=..] node tests/deeplink/web/login-return.e2e.mjs
// Build: vite build --outDir $SITE (Class), rồi ở repo TeamLab: vite build --outDir $SITE/teamlab
// Luồng thật: khách mở link phòng → Đăng nhập (trang /start thật của Class) → tự về ĐÚNG phòng. Supabase GIẢ ở tầng mạng.
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { readFileSync, existsSync, statSync } from 'node:fs'
import { join, extname } from 'node:path'
import assert from 'node:assert/strict'
const require = createRequire(import.meta.url)
const { chromium } = require(process.env.PLAYWRIGHT_CORE)
const SITE = process.env.SITE
const T = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }
const srv = createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname); let f = join(SITE, p)
  if (!existsSync(f) || statSync(f).isDirectory()) f = p.startsWith('/teamlab') ? join(SITE, 'teamlab/index.html') : join(SITE, 'index.html')
  res.writeHead(200, { 'content-type': T[extname(f)] || 'application/octet-stream' }); res.end(readFileSync(f))
})
await new Promise(r => srv.listen(0, '127.0.0.1', r))
const BASE = `http://class.localhost:${srv.address().port}`
const P1 = '3098cc4c-41cf-4617-8716-a3290d3eaad6', S1 = 'la-mua-thu-aaaaa', SONG = '99999999-aaaa-bbbb-cccc-dddddddddddd', BAND = '11111111-2222-3333-4444-555555555555'
const row = (id, name, slug) => ({ id, owner_id: 'u1', name, description: '', is_public: true, avatar_path: null, cover_path: null, music_tastes: [], show_on_teamlab_home: true, public_slug: slug, created_at: '2026-01-01T00:00:00Z' })
const PUBLIC_BAND = { slug: S1, name: 'Lá Mùa Thu', description: 'Ban nhạc', music_tastes: [], avatar_path: null, cover_path: null, member_count: 2, members: [], songs: [] }
const ACC = { 'thanhvien@test.local': { id: 'u1', member: true }, 'ngoai@test.local': { id: 'u9', member: false } }
const sess = (email) => { const a = ACC[email]; return { access_token: 'x.y.z', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r', user: { id: a.id, aud: 'authenticated', role: 'authenticated', email, app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' } } }
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' })
let n = 0; const ok = m => { n++; console.log('PASS', m) }
async function open() {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' }); const page = await ctx.newPage()
  const st = { who: null, nav: [], other: [], rest: [], rpc: [] }
  page.on('framenavigated', f => { if (f === page.mainFrame()) { const u = new URL(f.url()); st.nav.push(u.pathname + u.search + u.hash) } })
  await page.route('**/*', route => {
    const req = route.request(), u = new URL(req.url()); const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    if (u.hostname.endsWith('supabase.co')) {
      const json = (d, s = 200) => route.fulfill({ status: s, contentType: 'application/json', headers: cors, body: JSON.stringify(d) })
      const email = st.who; const a = email && ACC[email]
      if (u.pathname === '/auth/v1/token') { const b = JSON.parse(req.postData() || '{}'); if (ACC[b.email] && b.password === 'dung') { st.who = b.email; return json(sess(b.email)) } return json({ error: 'invalid_grant', error_description: 'Invalid login credentials' }, 400) }
      if (u.pathname === '/auth/v1/user') return a ? json(sess(email).user) : json({ msg: 'no' }, 401)
      if (u.pathname.startsWith('/auth/')) return json({})
      if (u.pathname.startsWith('/rest/v1/rpc/')) { const name = u.pathname.split('/').pop(); const body = req.postDataJSON?.() ?? {}; st.rpc.push(name)
        if (name === 'teamlab_public_band') return json(body.p_slug === S1 ? PUBLIC_BAND : null); if (name === 'my_tool_route_access') return json(true); return json(null) }
      if (u.pathname.startsWith('/rest/v1/')) { const t = u.pathname.split('/').pop(); st.rest.push(t)
        if (t === 'app_users') return json({ id: a?.id, phone: '', email, name: 'Tester', role: 'student', status: 'active', must_change_password: false, storage_used_mb: 0, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z', last_login_at: null, avatar_url: null })
        if (t === 'projects') return json(u.search.includes('public_slug=eq.') ? { id: P1 } : (a?.member ? [row(P1, 'Lá Mùa Thu', S1)] : []))
        if (t === 'edu_students') return json({ id: 's1', full_name: 'Tester', display_name: 'Tester', email, avatar_url: null, level: 'beginner', is_active: true })
        if (t === 'teams') { const r = { id: SONG, project_id: P1, band_id: BAND, name: 'Diễm xưa', tone: 'Am', tempo: 80, created_at: '2026-01-01T00:00:00Z' }; return a?.member ? (req.headers().accept?.includes('object+json') ? json(r) : json([r])) : json([]) }
        return json([]) }
      return json({}) }
    if (u.hostname === 'class.vananhaudio.com') { st.official = (st.official||0)+1; return route.fulfill({ status: 302, headers: { location: BASE + u.pathname + u.search + u.hash } }) }
    if (/^fonts\./.test(u.hostname)) return route.abort()
    if (u.origin !== BASE) { st.other.push(req.url()); return route.abort() }
    return route.continue() })
  return { ctx, page, st }
}
const here = p => { const u = new URL(p.url()); return u.pathname + u.hash }
async function waitUrl(p, fn, ms = 15000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn(new URL(p.url()))) { await p.waitForTimeout(2500); return } await p.waitForTimeout(150) } throw new Error('hết hạn chờ: ' + p.url()) }
const ROOM = `/teamlab/band/${S1}/room/studio/${SONG}`
const doLogin = async (page, email, pw = 'dung') => { await page.locator('input[type=email]').waitFor({ timeout: 15000 }); await page.locator('input[type=email]').fill(email); await page.locator('input[type=password]').fill(pw); await page.getByRole('button', { name: /Đăng nhập →/ }).click() }

// A. Thành viên: khách → link phòng → bấm Đăng nhập → /start?return=<phòng> → đăng nhập → về ĐÚNG phòng, là App (không PublicBand), URL giữ nguyên
{ const { ctx, page, st } = await open(); await page.goto(BASE + ROOM); await page.getByTestId('public-home-login').waitFor({ timeout: 20000 })
  assert.equal(here(page), ROOM, 'khách ở lại link phòng')
  await page.getByTestId('public-home-login').click(); await waitUrl(page, u => u.pathname === '/start')
  assert.equal(new URL(page.url()).searchParams.get('return'), ROOM)
  await doLogin(page, 'thanhvien@test.local'); await waitUrl(page, u => u.pathname.startsWith('/teamlab/'))
  assert.equal(here(page), ROOM, 'sau đăng nhập về ĐÚNG phòng: ' + st.nav.join(' > '))
  assert.equal(await page.getByTestId('public-band-shell').count(), 0, 'đã là App, không còn PublicBand')
  assert.ok(st.rest.includes('projects'), 'App đã tải Team của thành viên')
  assert.equal(st.other.length, 0, 'không gọi ra ngoài: ' + st.other)
  await page.reload(); await page.waitForTimeout(2500); assert.equal(here(page), ROOM, 'reload giữ phòng')
  ok('THÀNH VIÊN: link phòng → Đăng nhập → /start?return → tự về đúng phòng (App), reload vẫn ở phòng'); await ctx.close() }
// B. Đã đăng nhập sẵn (thành viên) mở link phòng → vào thẳng, không qua /start
{ const { ctx, page, st } = await open(); st.who = 'thanhvien@test.local'
  await ctx.addCookies([{ name: 'sb-wojmdilyflffvdtpovmq-auth-token', value: 'base64-' + Buffer.from(JSON.stringify(sess('thanhvien@test.local'))).toString('base64url'), url: BASE }])
  await page.goto(BASE + ROOM); await page.waitForTimeout(3500); assert.equal(here(page), ROOM); assert.ok(!st.nav.some(x => x.startsWith('/start')))
  ok('THÀNH VIÊN đã đăng nhập: vào thẳng phòng, không qua /start'); await ctx.close() }
// C. Tài khoản KHÔNG có quyền: đăng nhập thành công nhưng không vào được phòng, không thấy nội dung riêng
{ const { ctx, page, st } = await open(); await page.goto(BASE + ROOM); await page.getByTestId('public-home-login').waitFor({ timeout: 20000 })
  await page.getByTestId('public-home-login').click(); await waitUrl(page, u => u.pathname === '/start')
  await doLogin(page, 'ngoai@test.local'); await waitUrl(page, u => u.pathname.startsWith('/teamlab/'))
  const txt = await page.evaluate(() => document.body.innerText)
  assert.notEqual(here(page), ROOM, 'KHÔNG vào được phòng: ' + here(page))
  assert.ok(!/Diễm xưa|Lá Mùa Thu/.test(txt), 'không lộ tên bài/Team riêng')
  assert.equal(await page.getByTestId('team-admin-toggle').count(), 0, 'không có khu quản trị')
  ok('KHÔNG QUYỀN: đăng nhập được nhưng không vào phòng, không thấy tên bài/Team (lên ' + here(page) + ')'); await ctx.close() }
// D. Sai mật khẩu → báo lỗi, vẫn giữ đích; đúng → về phòng
{ const { ctx, page } = await open(); await page.goto(BASE + ROOM); await page.getByTestId('public-home-login').waitFor({ timeout: 20000 }); await page.getByTestId('public-home-login').click(); await waitUrl(page, u => u.pathname === '/start')
  await doLogin(page, 'thanhvien@test.local', 'sai'); await page.getByText('Sai mật khẩu').waitFor({ timeout: 8000 })
  assert.equal(new URL(page.url()).searchParams.get('return'), ROOM)
  await page.locator('input[type=password]').fill('dung'); await page.getByRole('button', { name: /Đăng nhập →/ }).click(); await waitUrl(page, u => u.pathname.startsWith('/teamlab/')); assert.equal(here(page), ROOM)
  ok('Sai mật khẩu rồi đúng: vẫn về đúng phòng'); await ctx.close() }
// E. Link hash cũ khi chưa đăng nhập → /start?return=<hash> → đăng nhập → về đúng Team (hash giữ)
{ const H = `/teamlab/#/project/${P1}/team/${SONG}`; const { ctx, page, st } = await open(); await page.goto(BASE + H); await waitUrl(page, u => u.pathname === '/start')
  assert.equal(new URL(page.url()).searchParams.get('return'), H)
  await doLogin(page, 'thanhvien@test.local'); await waitUrl(page, u => u.pathname.startsWith('/teamlab'))
  assert.equal(here(page), H, 'về đúng link hash: ' + st.nav.join(' > ')); ok('HASH CŨ: khách → đăng nhập → về đúng #/project/…/team/…'); await ctx.close() }
console.log(`\n${n}/5 đạt`); await browser.close(); srv.close()
