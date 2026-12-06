import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import StudioPage from '/Users/vananhaudio/App/cs-tva-micowner/src/class-mobile/StudioPage'
import { getMicOwner, TUNER_WEB, type MicLease } from '/Users/vananhaudio/App/cs-tva-micowner/src/mic'
const w = window as any
const exp = Math.floor(Date.now() / 1000) + 3600
localStorage.setItem('sb-wojmdilyflffvdtpovmq-auth-token', JSON.stringify({ access_token: 'x.y.z', token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r',
  user: { id: 'u1', aud: 'authenticated', role: 'authenticated', email: 'a@b.c', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' } }))
if (location.search.includes('flag=1')) localStorage.setItem('tva.micOwner', '1'); else localStorage.removeItem('tva.micOwner')
let lease: MicLease | null = null
w.__host = {
  async tuner() { try { lease = await getMicOwner().acquire('tuner', TUNER_WEB); w.__tunerRevoked = false; return 'ok' } catch (e: any) { return e.code } },
  async tunerOff() { await lease?.release(); lease = null },
  current: () => getMicOwner().current()?.owner ?? null,
  events: [] as string[],
}
function App() { const [show, setShow] = useState(false); w.__host.set = setShow
  return show ? <StudioPage onExit={() => { w.__host.exited = true }} onBackChange={() => {}} /> : <div id="tuner-screen">tuner</div> }
createRoot(document.getElementById('root')!).render(<App />)
