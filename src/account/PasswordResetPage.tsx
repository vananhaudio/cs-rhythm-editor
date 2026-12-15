// /dat-mat-khau — tự đặt lại mật khẩu qua email.
//  • Mở thẳng: nhập email → gửi link.
//  • Mở từ link trong mail (#access_token…&type=recovery): đặt mật khẩu mới, đăng xuất các thiết bị khác.
import { useEffect, useState, type FormEvent } from 'react'
import { createClient } from '@supabase/supabase-js'
import { supabase, SUPABASE_ANON_KEY, SUPABASE_URL } from '../supabase'
import { passwordProblem } from './weakPassword'
import '../class-social/classSocial.css'

export const PASSWORD_RESET_PATH = '/dat-mat-khau'

// Yêu cầu gửi link bằng luồng "implicit": client chính dùng PKCE, link khi đó chỉ mở được ĐÚNG trình duyệt đã bấm gửi
// (bấm trong app, mở mail ở Safari → hỏng).
const mailer = () => createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { flowType: 'implicit', persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'tva-pw-reset' },
})

// Đọc link MỘT lần ở cấp module: AppRouter dựng lại trang khi phiên đăng nhập đổi, state trong component sẽ mất.
type Landing = 'set' | 'expired' | 'request'
let landing: Promise<Landing> | null = null
let finished = false

function readLink(): Promise<Landing> {
  const hash = new URLSearchParams(window.location.hash.slice(1))
  const access_token = hash.get('access_token')
  const refresh_token = hash.get('refresh_token')
  if (window.location.hash) window.history.replaceState(null, '', PASSWORD_RESET_PATH) // không để token nằm trên thanh địa chỉ
  if (hash.get('type') === 'recovery' && access_token && refresh_token) {
    return supabase.auth.setSession({ access_token, refresh_token }).then(({ error }) => (error ? 'expired' : 'set'))
  }
  return Promise.resolve(hash.get('error') ? 'expired' : 'request')
}

export default function PasswordResetPage() {
  const [mode, setMode] = useState<'loading' | 'request' | 'sent' | 'set' | 'done'>(finished ? 'done' : 'loading')
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (finished) return
    let alive = true
    void (landing ??= readLink()).then(kind => {
      if (!alive) return
      if (kind === 'expired') setErr('Link đã hết hạn hoặc đã dùng. Hãy gửi lại link mới.')
      setMode(kind === 'set' ? 'set' : 'request')
    })
    return () => { alive = false }
  }, [])

  const request = async (e: FormEvent) => {
    e.preventDefault()
    if (busy || !email.trim()) return
    setBusy(true); setErr('')
    const { error } = await mailer().auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin + PASSWORD_RESET_PATH })
    setBusy(false)
    if (error) setErr('Chưa gửi được lúc này. Bạn đợi vài phút rồi thử lại nhé.')
    else setMode('sent') // cùng một câu trả lời dù email có tài khoản hay không
  }

  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    const problem = passwordProblem(pw) ?? (pw !== pw2 ? 'Hai lần nhập chưa khớp.' : null)
    if (problem) { setErr(problem); return }
    setBusy(true); setErr('')
    const { error } = await supabase.auth.updateUser({ password: pw })
    if (error) { setBusy(false); setErr('Chưa đổi được mật khẩu. Hãy thử mật khẩu khác hoặc gửi lại link.'); return }
    await supabase.auth.signOut({ scope: 'others' })
    await supabase.rpc('clear_my_must_change_password')
    finished = true
    setBusy(false); setMode('done')
  }

  return (
    <div className="cs-root">
      <main className="cs-guest">
        <section className="cs-card cs-guest-card">
          <div className="cs-guest-kicker">Thầy Văn Anh Guitar</div>
          <h1 className="cs-guest-title">{mode === 'set' ? 'Đặt mật khẩu mới' : 'Đặt lại mật khẩu'}</h1>
          {mode === 'request' && (
            <form className="cs-guest-form" onSubmit={e => void request(e)} noValidate>
              <label className="cs-guest-label" htmlFor="pr-email">Email tài khoản</label>
              <input id="pr-email" className="cs-guest-input" type="email" autoComplete="email" inputMode="email" value={email} onChange={e => setEmail(e.target.value)} />
              {err && <div className="cs-guest-err" role="alert">{err}</div>}
              <button type="submit" className="cs-btn cs-btn-primary cs-guest-submit" disabled={busy}>{busy ? 'Đang gửi…' : 'Gửi link đặt lại'}</button>
            </form>
          )}
          {mode === 'sent' && <p className="cs-guest-lead">Nếu email này có tài khoản, bạn sẽ nhận được link trong vài phút. Nhớ xem cả hộp thư rác. Không nhận được thì nhắn Thầy.</p>}
          {mode === 'set' && (
            <form className="cs-guest-form" onSubmit={e => void save(e)} noValidate>
              <label className="cs-guest-label" htmlFor="pr-new">Mật khẩu mới</label>
              <input id="pr-new" className="cs-guest-input" type="password" autoComplete="new-password" value={pw} onChange={e => setPw(e.target.value)} />
              <label className="cs-guest-label" htmlFor="pr-new2">Nhập lại</label>
              <input id="pr-new2" className="cs-guest-input" type="password" autoComplete="new-password" value={pw2} onChange={e => setPw2(e.target.value)} />
              {err && <div className="cs-guest-err" role="alert">{err}</div>}
              <button type="submit" className="cs-btn cs-btn-primary cs-guest-submit" disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu mật khẩu'}</button>
            </form>
          )}
          {mode === 'done' && <p className="cs-guest-lead">Đã đổi mật khẩu. Các thiết bị khác đã được đăng xuất.</p>}
          <p className="cs-guest-foot"><a href="/me">Về trang đăng nhập</a></p>
        </section>
      </main>
    </div>
  )
}
