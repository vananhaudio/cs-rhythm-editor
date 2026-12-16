// Hiển thị MỘT learning thread — renderer DÙNG CHUNG cho App học (sheet) và Social (/me/t/<id>).
// Đầu: người học + danh tính học tập LỊCH SỬ (đóng dấu lúc mở thread, không theo hồ sơ hiện tại).
// Thân: dòng thời gian mọi lượt Trả bài / Hỏi bài / Thầy phản hồi theo đúng thứ tự.
// Nội dung là plain text (React escape); video chỉ qua ExternalMediaView (tự dựng embed từ ID đã kiểm).
// CSS nạp ở container (./styles) — file này không import CSS để test render được bằng Node.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { AttachmentView } from './mediaApi'
import { fmtDuration } from './mediaModel'
import { fmtScore, type GradeView } from './gradeModel'
import ExternalMediaView from '../class-social/media/ExternalMediaView'
import LinkedText from './LinkedText'
import { parseExternalMedia } from '../class-social/media/parseExternalMedia'
import ResourceCard from '../class-social/sections/comments/ResourceCard'
import { relativeTime } from '../class-social/posts/postModel'
import { Avatar, PersonLink } from '../class-social/ui'
import SafetyMenu from '../class-safety/SafetyMenu'
import { useIsBlocked } from '../class-safety/blockedStore'
import { IdentityBadges } from '../class-social/identity/IdentityBadges'
import {
  SOCIAL_STATUS_LABEL, STATUS_UI, VISIBILITY_LABEL, eventLabels, identityLine, moduleLabel,
  type ThreadDetail, type ThreadEvent, type ThreadStatus,
} from './ltModel'

/** social = nhãn cho người XEM trên Feed/Tường/Hành trình ("Chờ Thầy phản hồi", không "Đã gửi"). */
export function StatusChip({ status, social = false }: { status: ThreadStatus; social?: boolean }) {
  const s = STATUS_UI[status]
  return <span className={'lt-chip is-' + s.tone}>{social ? SOCIAL_STATUS_LABEL[status] : s.label}</span>
}

function fullTime(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'numeric', year: 'numeric' })
}

// Đầu thread: NGƯỜI HỌC → BÀI (chính) → chương (phụ) → danh tính lớp/khoá lúc bắt đầu (nhỏ) → trạng thái.
export function ThreadHeader({ thread, onOpenProfile, showIdentity = false }: { thread: ThreadDetail; onOpenProfile?: (userId: string) => void; showIdentity?: boolean }) {
  const id = thread.identity
  const module = moduleLabel(id.module.name)
  const identity = identityLine(id)
  const context = [identity, id.course.name && !identity.includes(id.course.name) ? id.course.name : null].filter(Boolean).join(' · ')
  const learner = thread.learner
  return (
    <div className="lt-head">
      {learner.userId ? (
        <PersonLink userId={learner.userId} onOpen={onOpenProfile} label={`Trang cá nhân của ${learner.name}`}>
          <Avatar name={learner.name} url={learner.avatarUrl} size={48} />
        </PersonLink>
      ) : <Avatar name={learner.name} url={learner.avatarUrl} size={48} />}
      <div className="lt-head-main">
        {learner.userId && onOpenProfile
          ? <PersonLink userId={learner.userId} onOpen={onOpenProfile} label={`Trang cá nhân của ${learner.name}`} className="lt-head-name">{learner.name}</PersonLink>
          : <span className="lt-head-name">{learner.name}</span>}
        {showIdentity && <IdentityBadges userId={learner.userId} />}
        <span className="lt-head-lesson">{id.lesson.title}</span>
        {module && <span className="lt-head-module">{module}</span>}
        <span className="lt-head-identity" title="Lớp / khoá lúc bắt đầu cuộc trao đổi">{context}</span>
        <div className="lt-head-meta">
          {/* Chính chủ thấy "Đã gửi · …" như trong App; người khác (Thầy, bạn) thấy nhãn của người xem */}
          <StatusChip status={thread.status} social={!thread.isMine} />
          <span className="lt-badge">{VISIBILITY_LABEL[thread.visibility]}</span>
          {thread.isHidden && <span className="lt-badge">Đang ẩn</span>}
        </div>
      </div>
    </div>
  )
}

/** Ảnh + bản ghi âm của một lượt nộp. Ảnh bấm để phóng to; âm thanh nghe ngay tại chỗ (đường dẫn ký có hạn, kho riêng tư). */
export function Attachments({ items }: { items: AttachmentView[] }) {
  const [zoom, setZoom] = useState<AttachmentView | null>(null)
  if (!items.length) return null
  const images = items.filter(a => a.kind === 'image'), audios = items.filter(a => a.kind === 'audio')
  return (
    <div className="lt-att" aria-label="Tệp đính kèm">
      {images.map((a, i) => a.url
        ? <button key={a.id} type="button" className="lt-att-img" onClick={() => setZoom(a)} aria-label={`Xem ảnh ${i + 1} to hơn`}><img src={a.url} alt={`Ảnh bài nộp ${i + 1}`} loading="lazy" /></button>
        : <span key={a.id} className="lt-att-miss">Ảnh {i + 1}: chưa tải được</span>)}
      {audios.map(a => a.url
        ? <audio key={a.id} controls preload="metadata" src={a.url} aria-label={`Nghe bản ghi âm${a.durationMs ? ' ' + fmtDuration(a.durationMs) : ''}`} />
        : <span key={a.id} className="lt-att-miss">Bản ghi âm: chưa tải được</span>)}
      {zoom?.url && (
        <div className="lt-zoom" role="dialog" aria-modal="true" aria-label="Xem ảnh" onClick={() => setZoom(null)}>
          <img src={zoom.url} alt="Ảnh bài nộp" />
          <button type="button" className="lt-btn" onClick={() => setZoom(null)}>Đóng</button>
        </div>
      )}
    </div>
  )
}

/** Điểm từng tiêu chí + tổng của MỘT lần chấm (bản chụp tiêu chí lúc chấm). */
export function GradeCard({ g }: { g: GradeView }) {
  return (
    <div className="lt-grade" role="group" aria-label={`Kết quả chấm ${fmtScore(g.total)} trên ${fmtScore(g.maxTotal)}`}>
      <table>
        <tbody>
          {g.rubric.map(c => (
            <tr key={c.id}><th scope="row">{c.ten}</th><td>{fmtScore(g.scores[c.id] ?? 0)}<small>/{fmtScore(c.diem)}</small></td></tr>
          ))}
        </tbody>
        <tfoot><tr><th scope="row">Tổng điểm</th><td><b>{fmtScore(g.total)}</b><small>/{fmtScore(g.maxTotal)}</small></td></tr></tfoot>
      </table>
    </div>
  )
}

function EventItem({ e, label, now, canModerate, canReport, onModerate, onOpenProfile }: {
  e: ThreadEvent
  label: string
  now?: Date
  canModerate: boolean
  /** Lượt của học viên khác (không phải của mình, không phải Thầy) → có Báo cáo / Chặn */
  canReport: boolean
  onModerate?: (e: ThreadEvent, hidden: boolean) => void
  onOpenProfile?: (userId: string) => void
}) {
  const blocked = useIsBlocked(e.author.userId)
  if (canReport && blocked) return null
  const teacher = e.authorRole === 'teacher'
  const parsed = e.mediaUrl ? parseExternalMedia(e.mediaUrl) : null
  const cls = 'lt-ev' + (teacher ? ' is-teacher' : '') + (e.verdict ? ' is-' + e.verdict : '') + (e.isHidden ? ' is-hidden' : '')
  const avatar = <Avatar name={e.author.name} url={e.author.avatarUrl} size={32} />
  return (
    <li className={cls}>
      {e.author.userId
        ? <PersonLink userId={e.author.userId} onOpen={onOpenProfile} label={`Trang cá nhân của ${e.author.name}`}>{avatar}</PersonLink>
        : avatar}
      <div className="lt-ev-main">
        <div className="lt-ev-bubble">
          <div className="lt-ev-head">
            <span className="lt-ev-author">{e.author.name}</span>
            {teacher && <span className="lt-ev-role">Thầy</span>}
            {/* Bong bóng Thầy đã có nhãn "Thầy" → "nhận xét · Đạt" (không lặp "Thầy … Thầy nhận xét") */}
            <span className="lt-ev-kind">· {teacher ? label.replace(/^Thầy /, '') : label}</span>
            {e.createdAt && <time className="lt-ev-time" dateTime={e.createdAt} title={fullTime(e.createdAt)}>{relativeTime(e.createdAt, now)}</time>}
          </div>
          {e.body && <p className="lt-ev-body"><LinkedText text={e.body} /></p>}
          {e.attachments && e.attachments.length > 0 && <Attachments items={e.attachments} />}
          {e.grade && <GradeCard g={e.grade} />}
          {parsed?.ok && <ExternalMediaView media={parsed.media} title={`Video · ${label} · ${e.author.name}`} />}
          {e.tags.length > 0 && (
            <ul className="cs-tags" aria-label="Thẻ kiến thức">{e.tags.map(t => <li key={t.id} className="cs-tag">#{t.name}</li>)}</ul>
          )}
          {e.resources.length > 0 && (
            <div className="cs-res-list">
              {e.resources.map((r, i) => <ResourceCard key={r.resourceId + i} res={{ ...r }} />)}
            </div>
          )}
          {e.isHidden && <span className="lt-note">Đã ẩn · chỉ Thầy thấy</span>}
        </div>
        {canReport && (
          <div className="lt-ev-tools">
            <SafetyMenu label="Tuỳ chọn lượt trao đổi" kind="thread" targetId={e.id} userId={e.author.userId || null} userName={e.author.name} noBlock={!e.author.userId} />
          </div>
        )}
        {canModerate && onModerate && (
          <div className="lt-ev-tools">
            <button type="button" className="lt-link-btn" onClick={() => onModerate(e, !e.isHidden)}>{e.isHidden ? 'Bỏ ẩn' : 'Ẩn lượt này'}</button>
          </div>
        )}
      </div>
    </li>
  )
}

export function ThreadTimeline({ thread, now, canModerate = false, onModerate, onOpenProfile, focus: focusProp }: {
  thread: ThreadDetail
  now?: Date
  canModerate?: boolean
  onModerate?: (e: ThreadEvent, hidden: boolean) => void
  onOpenProfile?: (userId: string) => void
  /** Điểm cuộn tới khi mở từ thông báo; không truyền → đọc ?focus= trên URL (Web) */
  focus?: 'ket-qua' | 'bai-moi'
}) {
  const labels = eventLabels(thread.events)
  const list = useRef<HTMLOListElement>(null)
  // Đến từ thông báo Class 2.0 (chỉ điều hướng, không đổi dữ liệu):
  //   ?focus=ket-qua → phản hồi MỚI NHẤT của Thầy (đã chấm / đã trả lời) · ?focus=bai-moi → lượt MỚI NHẤT của học viên (Thầy xem bài / câu hỏi)
  useEffect(() => {
    if (typeof window === 'undefined') return
    const focus = focusProp ?? new URLSearchParams(window.location.search).get('focus')
    const sel = focus === 'ket-qua' ? '.lt-ev.is-teacher' : focus === 'bai-moi' ? '.lt-ev:not(.is-teacher)' : null
    if (!sel) return
    const hits = list.current?.querySelectorAll<HTMLElement>(sel)
    const el = hits && hits.length ? hits[hits.length - 1] : null
    if (el) { el.scrollIntoView({ block: 'center' }); el.classList.add('is-focus') }
  }, [thread.id, focusProp])
  if (thread.events.length === 0) return <p className="lt-empty">Chưa có lượt trao đổi nào.</p>
  return (
    <ol className="lt-timeline" aria-label="Dòng thời gian trao đổi" ref={list}>
      {thread.events.map((e, i) => (
        <EventItem key={e.id} e={e} label={labels[i]} now={now} canModerate={canModerate} canReport={!thread.isMine && !canModerate && e.authorRole === 'student'} onModerate={onModerate} onOpenProfile={onOpenProfile} />
      ))}
    </ol>
  )
}

export default function ThreadView(props: {
  thread: ThreadDetail
  now?: Date
  canModerate?: boolean
  onModerate?: (e: ThreadEvent, hidden: boolean) => void
  onOpenProfile?: (userId: string) => void
  /** Social (/me/t/<id>): nhãn danh tính HIỆN TẠI của người học cạnh tên — tách khỏi danh tính lịch sử của bài */
  showIdentity?: boolean
  focus?: 'ket-qua' | 'bai-moi'
  /** Chèn giữa phần đầu và dòng thời gian (vd. thẻ Đề bài cho Thầy) */
  aside?: ReactNode
}) {
  return (
    <div className="lt-page">
      <section className="lt-card"><ThreadHeader thread={props.thread} onOpenProfile={props.onOpenProfile} showIdentity={props.showIdentity} /></section>
      {props.aside}
      <section className="lt-card"><ThreadTimeline {...props} /></section>
    </div>
  )
}
