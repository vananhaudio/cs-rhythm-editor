// Mục "Bản phối" trong trang tác phẩm (MBO 02).
import { useEffect, useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { COMPOSER_URL, listArrangements, openLink } from './arrangements.ts'
import type { ArrState, Arrangement } from './arrangements.ts'
import type { Rpc } from './works.ts'
import { releasedVersion, setRelease } from './release.ts'

const when = (s: string) => new Date(s).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })

export default function Arrangements({ rpc, workId, manage, loadComposerUrl }: { rpc: Rpc; workId: string; manage: boolean; loadComposerUrl?: () => Promise<string> }) {
  const [state, setState] = useState<ArrState | { status: 'error' } | null>(null)
  const [base, setBase] = useState(COMPOSER_URL)
  const [reload, setReload] = useState(0)
  useEffect(() => {
    if (!manage) return
    let alive = true
    listArrangements(rpc, workId).then(s => { if (alive) setState(s) }).catch(() => { if (alive) setState({ status: 'error' }) })
    void loadComposerUrl?.().then(url => { if (alive) setBase(url) }).catch(() => undefined)
    return () => { alive = false }
  }, [rpc, workId, manage, loadComposerUrl, reload])

  const items = manage && state?.status === 'ready' ? state.items : []
  return <section><h2 className="tw-section">Bản phối</h2>
    {manage && state?.status === 'error'
      ? <p className="tw-group tw-empty" role="alert">Không tải được danh sách bản phối. <button type="button" className="tw-link" onClick={() => setReload(n => n + 1)}>Thử lại</button></p>
      : items.length === 0
        ? <p className="tw-group tw-empty">Chưa có bản phối.</p>
        : <>{items.map(a => <ArrangementCard key={a.id} rpc={rpc} arrangement={a} base={base} />)}
          <p className="tw-note">“Mở” chỉ chạy trên máy đang bật Music Composer.</p></>}
  </section>
}

function ArrangementCard({ rpc, arrangement, base }: { rpc: Rpc; arrangement: Arrangement; base: string }) {
  const [all, setAll] = useState(false)
  // MBO 03: phiên bản đang cho phép dùng (null = máy chủ chưa có chức năng → không hiện nút).
  const [released, setReleased] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let alive = true
    void releasedVersion(rpc, arrangement.id).then(v => { if (alive) setReleased(v) }).catch(() => undefined)
    return () => { alive = false }
  }, [rpc, arrangement.id])
  async function release(versionId: string | null) {
    setBusy(true); setFailed(false)
    try { await setRelease(rpc, arrangement.id, versionId); setReleased(versionId ?? '') } catch { setFailed(true) } finally { setBusy(false) }
  }
  const shown = all ? arrangement.versions : arrangement.versions.slice(0, 1)
  return <ul className="tw-group tw-arr" aria-label={arrangement.name}>
    {shown.map((v, i) => <li key={v.id}>
      <a className="tw-row" href={openLink(base, v.id)} target="_blank" rel="noopener noreferrer" aria-label={`Mở ${arrangement.name} V${v.number} bằng Music Composer`}>
        <span className="tw-row-main"><b>{i === 0 ? arrangement.name : `Phiên bản ${v.number}`}</b>
          <small>{[`V${v.number}`, when(v.createdAt), v.parentNumber ? `từ V${v.parentNumber}` : null, v.source ? `nguồn: ${v.source}` : null].filter(Boolean).join(' · ')}</small></span>
        <span className="tw-row-side">Mở bằng Music Composer</span><ExternalLink size={16} aria-hidden="true" />
      </a>
      {released !== null && <div className="tw-release" data-version={v.number}>
        {released === v.id
          ? <><span className="tw-release-on">Đang cho phép dùng V{v.number}</span><button type="button" className="tw-link" disabled={busy} onClick={() => void release(null)}>Ngừng dùng</button></>
          : <button type="button" className="tw-link" disabled={busy} onClick={() => void release(v.id)}>Cho phép dùng V{v.number}</button>}
      </div>}
    </li>)}
    {failed && <li><p className="tw-error" role="alert">Chưa lưu được. Thử lại.</p></li>}
    {arrangement.versions.length > 1 && <li><button type="button" className="tw-row tw-action" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Thu gọn' : `Xem cả ${arrangement.versions.length} phiên bản`}</button></li>}
  </ul>
}
