// Màn "Nghe bài" mở từ liên kết — xem được khi CHƯA đăng nhập, ngang quyền trang web công khai /teamlab/song/<slug>.
// Trình phát = NGUYÊN Published Player công khai của TeamLab (?embed=1), cùng nguồn với thẻ Feed; không viết trình phát mới.
// Màn này không đụng tới phiên đăng nhập và không dẫn sang khu vực nào khác của app.
import { useCallback, useEffect, useState } from 'react'
import { SUPABASE_ANON_KEY, SUPABASE_URL } from '../supabase'
import { embedSrc, publicSongUrl } from '../class-social/sections/publicationEmbed'
import { lookupPublicSong, type SongLookup } from './publicSongLookup'
import LinkFallback from './LinkFallback'
import type { DeepLinkTarget } from './resolveDeepLink'

const FRAME_TIMEOUT_MS = 20000

/**
 * sandbox KHÔNG có allow-top-navigation / allow-popups: trang trong khung không thể điều hướng app hay mở lại chính link này
 * (trình phát khi lỗi có link target="_top" tới trang bài → với App Links sẽ gọi lại app).
 */
export const FRAME_SANDBOX = 'allow-scripts allow-same-origin'

function Player({ slug, onRetry }: { slug: string; onRetry: () => void }) {
  const [loaded, setLoaded] = useState(false)
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (loaded) return
    const t = window.setTimeout(() => setSlow(true), FRAME_TIMEOUT_MS)
    return () => window.clearTimeout(t)
  }, [loaded])
  return (
    <div className="dl-player">
      {!loaded && <p className="dl-note" role="status">{slow ? 'Trình phát tải lâu quá. Kiểm tra mạng rồi thử lại.' : 'Đang mở trình phát…'}</p>}
      <iframe className="dl-frame" src={embedSrc(slug, true)} title="Trình phát bài hát" sandbox={FRAME_SANDBOX}
        allow="autoplay" referrerPolicy="strict-origin-when-cross-origin" onLoad={() => setLoaded(true)} />
      <button type="button" className="dl-link" onClick={onRetry}>Chưa nghe được? Tải lại</button>
    </div>
  )
}

function SongBody({ slug }: { slug: string }) {
  const [state, setState] = useState<SongLookup | { status: 'loading' }>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [copied, setCopied] = useState(false)
  const retry = useCallback(() => { setState({ status: 'loading' }); setAttempt(a => a + 1) }, [])

  useEffect(() => {
    let alive = true
    void lookupPublicSong(slug, { supabaseUrl: SUPABASE_URL, anonKey: SUPABASE_ANON_KEY }).then(r => { if (alive) setState(r) })
    return () => { alive = false }
  }, [slug, attempt])
  // Có mạng lại → tự thử lại khi đang báo lỗi
  useEffect(() => {
    if (state.status !== 'error') return
    window.addEventListener('online', retry)
    return () => window.removeEventListener('online', retry)
  }, [state.status, retry])

  if (state.status === 'loading') return <p className="dl-note" role="status">Đang mở bài hát…</p>
  if (state.status === 'gone') return <p className="dl-note" role="alert">Bài hát này không còn được xuất bản, hoặc liên kết không đúng.</p>
  if (state.status === 'error') {
    return (
      <div className="dl-note" role="alert">
        <p>Chưa tải được bài hát. Kiểm tra mạng rồi thử lại.</p>
        <button type="button" className="dl-btn" onClick={retry}>Thử lại</button>
      </div>
    )
  }
  const copy = () => { void navigator.clipboard?.writeText(publicSongUrl(slug)).then(() => setCopied(true), () => undefined) }
  return (
    <>
      {state.song.coverUrl && <img className="dl-cover" src={state.song.coverUrl} alt="" />}
      <h1 className="dl-title">{state.song.title}</h1>
      {state.song.teamName && <p className="dl-team">{state.song.teamName}</p>}
      <Player key={attempt} slug={slug} onRetry={retry} />
      {/* Không có nút "Mở trên web": mở chính link này từ trong app sẽ quay lại app. */}
      <button type="button" className="dl-link" onClick={copy}>{copied ? 'Đã sao chép liên kết' : 'Sao chép liên kết bài hát'}</button>
    </>
  )
}

export default function PublicSongScreen({ target, onClose }: { target: DeepLinkTarget; onClose: () => void }) {
  return (
    <div className="dl-screen" role="dialog" aria-modal="true" aria-label={target.kind === 'publicSong' ? 'Bài hát được chia sẻ' : 'Liên kết được chia sẻ'}>
      <div className="dl-bar"><button type="button" className="dl-close" onClick={onClose}>‹ Đóng</button></div>
      <div className="dl-body">
        {target.kind === 'publicSong'
          ? <SongBody key={target.slug} slug={target.slug} />
          : target.kind === 'fallback' ? <LinkFallback target={target} /> : null}
      </div>
    </div>
  )
}
