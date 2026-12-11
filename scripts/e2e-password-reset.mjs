// E2E đặt lại mật khẩu trên stack LOCAL sec-teamlab. PW=<đường dẫn playwright-core> node scripts/e2e-password-reset.mjs
import { execSync, spawn } from 'node:child_process'
const { chromium } = await import(process.env.PW + '/index.mjs')
const SEC = process.env.HOME + '/Projects/teamlab-supabase-sec'
const env = Object.fromEntries(execSync('supabase status -o env 2>/dev/null', { cwd: SEC }).toString().split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/"/g, '')] }))
const API = 'http://127.0.0.1:54921', MAIL = 'http://127.0.0.1:54924', APP = 'http://127.0.0.1:4390'
const sql = q => execSync(`${SEC}/lq -At -c "${q}"`).toString().trim()
const vite = spawn('npx', ['vite', '--port', '4390', '--strictPort', '--host', '127.0.0.1'], { env: { ...process.env, VITE_SUPABASE_URL: API, VITE_SUPABASE_ANON_KEY: env.ANON_KEY }, stdio: 'ignore', detached: true })
let ok = 0, bad = 0
const check = (name, cond) => { cond ? ok++ : bad++; console.log(cond ? 'ĐẠT' : 'SAI', name) }
const token = async (email, password) => (await fetch(`${API}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: env.ANON_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })).status
let browser
try {
  for (let i = 0; i < 60; i++) { try { await fetch(APP); break } catch { await new Promise(r => setTimeout(r, 500)) } }
  const [id, email] = sql("select u.id, u.email from auth.users u join tva_private.pw_rotation r on r.user_id=u.id join public.edu_students e on e.user_id=u.id where r.segment='chua_dang_nhap' order by 2 limit 1").split('|')
  check('mật khẩu mặc định đã hết tác dụng', await token(email, '12345678') !== 200)
  await fetch(`${MAIL}/api/v1/messages`, { method: 'DELETE' })
  browser = await chromium.launch({ channel: 'chrome' })
  const requests = []
  const a = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage()
  a.on('request', r => { if (r.url().includes('supabase.co')) requests.push(r.url()) })
  await a.goto(`${APP}/classapp`); await a.getByRole('link', { name: 'Quên mật khẩu?' }).click({ timeout: 30000 })
  await a.locator('#pr-email').fill(email); await a.getByRole('button', { name: 'Gửi link đặt lại' }).click()
  await a.getByText('Nếu email này có tài khoản').waitFor({ timeout: 20000 })
  check('gửi yêu cầu → thông báo trung tính', true)
  let msg
  for (let i = 0; i < 40 && !msg; i++) { msg = (await (await fetch(`${MAIL}/api/v1/messages`)).json()).messages?.[0]; if (!msg) await new Promise(r => setTimeout(r, 500)) }
  check('mail tới đúng người', !!msg && msg.To[0].Address === email)
  const body = await (await fetch(`${MAIL}/api/v1/message/${msg.ID}`)).json()
  const link = (body.HTML || body.Text).match(/https?:\/\/127\.0\.0\.1:54921\/auth\/v1\/verify[^"'\s<)]+/)[0].replaceAll('&amp;', '&')
  const b = await (await browser.newContext()).newPage()   // trình duyệt KHÁC nơi bấm gửi
  b.on('request', r => { if (r.url().includes('supabase.co')) requests.push(r.url()) })
  await b.goto(link); await b.locator('#pr-new').waitFor({ timeout: 30000 })
  check('mở link ở trình duyệt khác → màn đặt mật khẩu', true)
  check('token không còn trên thanh địa chỉ', !b.url().includes('access_token'))
  await b.locator('#pr-new').fill('12345678'); await b.locator('#pr-new2').fill('12345678'); await b.getByRole('button', { name: 'Lưu mật khẩu' }).click()
  check('mật khẩu yếu bị từ chối', await b.getByRole('alert').filter({ hasText: 'quá dễ đoán' }).isVisible())
  await b.locator('#pr-new').fill('Guitar-moi-2026'); await b.locator('#pr-new2').fill('Guitar-moi-2026'); await b.getByRole('button', { name: 'Lưu mật khẩu' }).click()
  await b.getByText('Đã đổi mật khẩu').waitFor({ timeout: 20000 })
  check('đăng nhập được bằng mật khẩu mới', await token(email, 'Guitar-moi-2026') === 200)
  const c = await (await browser.newContext()).newPage()
  await c.goto(link); await c.getByText('Link đã hết hạn hoặc đã dùng').waitFor({ timeout: 30000 })
  check('dùng lại link → báo hết hạn', true)
  const d = await (await browser.newContext()).newPage()
  await d.goto(`${APP}/dat-mat-khau`); await d.locator('#pr-email').fill('khong-co-tai-khoan@example.test'); await d.getByRole('button', { name: 'Gửi link đặt lại' }).click()
  await d.getByText('Nếu email này có tài khoản').waitFor({ timeout: 20000 })
  check('email lạ → cùng câu trả lời (không lộ ai có tài khoản)', true)
  check('không có yêu cầu nào tới production', requests.length === 0)
} catch (e) { bad++; console.log('SAI', String(e.message || e).split('\n')[0]) } finally {
  await browser?.close(); try { process.kill(-vite.pid) } catch { /* đã tắt */ }
}
console.log(`${ok}/${ok + bad} đạt`)
