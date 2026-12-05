// Card của tin share trong dòng chat (V1b). Cả card là MỘT liên kết tới object gốc (route Class do registry quyết);
// không có URL thô, không JSON/id. Object không đọc được → "Nội dung này không còn khả dụng" (không link, không rò chi tiết).
import { useEffect } from 'react'
import { diag, shortId } from '../../lib/diagLog'
import type { ToolShareView } from '../toolshare/registry'
import { UNAVAILABLE_TEXT, retrySharedRef, useSharedRefView, type RefViewState } from '../../share/refCards'
import type { ShareRef } from '../../share/shareRef'

export function ShareCardView({ view, onRetry }: { view: RefViewState; onRetry?: () => void }) {
  if (view === 'failed') return <div className="cs-share-card is-unavailable" role="note">Chưa tải được nội dung chia sẻ. {onRetry && <button type="button" className="cs-share-cta" style={{ background: 'none', border: 0, padding: 0, font: 'inherit', cursor: 'pointer' }} onClick={onRetry}>Thử lại</button>}</div>
  if (view === undefined) return <div className="cs-share-card is-loading" aria-busy="true"><span className="cs-skeleton" style={{ width: '55%', height: 16 }} /></div>
  if (view === null) return <div className="cs-share-card is-unavailable" role="note">{UNAVAILABLE_TEXT}</div>
  const Icon = view.icon
  const body = (
    <>
      <div className="cs-share-kind"><Icon size={14} aria-hidden="true" /> {view.toolLabel} · {view.kindLabel}</div>
      <div className="cs-share-title">{view.headline}</div>
      {view.detail && <div className="cs-share-detail">{view.detail}</div>}
      {view.thumbnail && <img className="cs-share-thumb" src={view.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer"
        onError={e => { e.currentTarget.style.display = 'none' }} />}
      {view.action && <span className="cs-share-cta">{view.action.label}</span>}
    </>
  )
  return view.action
    ? <a className="cs-share-card" href={view.action.href} aria-label={`${view.toolLabel}: ${view.headline}. ${view.action.label}`}>{body}</a>
    : <div className="cs-share-card">{body}</div>
}

const shown = new Set<string>()
export default function ShareMessageCard({ shareRef, onSettle }: { shareRef: ShareRef; onSettle?: () => void }) {
  const view = useSharedRefView(shareRef)
  // card đổi chiều cao khi tải xong → báo danh sách tin (giữ vị trí cuối nếu đang ở cuối)
  useEffect(() => { if (view !== undefined) onSettle?.() }, [view, onSettle])
  // Chẩn đoán: thẻ ĐANG HIỆN trạng thái gì trên màn hình (chờ / có nội dung / không khả dụng / không tải được) — mỗi thẻ mỗi trạng thái một lần
  const state = view === undefined ? 'loading' : view === null ? 'null' : view === 'failed' ? 'failed' : 'view'
  useEffect(() => { const k = shortId(shareRef.key) + state; if (!shown.has(k)) { shown.add(k); diag('card.show', { type: shareRef.type, ref: shortId(shareRef.key), s: state }) } }, [state, shareRef.key, shareRef.type])
  return <ShareCardView view={view} onRetry={() => retrySharedRef(shareRef)} />
}
