// Thầy phản hồi một thread: viết nhận xét / trả lời, tuỳ chọn kết luận "Cần làm lại" hoặc "Đạt".
// Thẻ kiến thức + bài giảng Kho dùng lại picker của Social (chỉ khi allowKho — Kho proxy chỉ có trên class.*).
// Quyền thật do server kiểm (lt_respond chỉ chạy với teacher/admin).
import { useEffect, useRef, useState } from 'react'
import { BookOpen, Hash } from 'lucide-react'
import type { ResourceRef, Tag } from '../class-social/comments/commentModel'
import ResourceCard from '../class-social/sections/comments/ResourceCard'
import TagPicker from '../class-social/sections/comments/TagPicker'
import KhoResourcePicker from '../class-social/sections/comments/KhoResourcePicker'
import { MEDIA_ERROR_TEXT, parseExternalMedia } from '../class-social/media/parseExternalMedia'
import { respondAsTeacher } from './ltApi'
import { gradeAsTeacher } from './gradeApi'
import { checkScores, fmtScore } from './gradeModel'
import type { RubricCriterion } from '../lesson/lessonTypes'
import { MAX_EVENT_BODY, checkBody, teacherKind, type ThreadEvent, type Verdict } from './ltModel'

export default function TeacherComposer({ threadId, events, allowKho, onSent, respond = respondAsTeacher, isCheckpoint = false, miraDraft = null, onMiraDraft, rubric = null, grade = gradeAsTeacher }: {
  threadId: string
  events: Pick<ThreadEvent, 'authorRole' | 'kind'>[]
  allowKho: boolean
  onSent: () => void
  respond?: typeof respondAsTeacher
  /** Tiêu chí chấm của bài trả (nếu có): Thầy nhập điểm từng tiêu chí; gửi qua lt_grade. Bỏ trống mọi ô = nhận xét + Đạt/Làm lại như cũ. */
  rubric?: RubricCriterion[] | null
  grade?: typeof gradeAsTeacher
  /** bài trả checkpoint trong giáo trình lớp: Đạt đủ bài bắt buộc → server hoàn thành buổi + mở buổi kế */
  isCheckpoint?: boolean
  /** Nháp từ Mira (đã kiểm ở khung Mira). CHỈ điền vào ô soạn; không tự gửi. n đổi = có nháp mới. */
  miraDraft?: { n: number; text: string } | null
  /** Báo số phận nháp n cho khung Mira: received (chờ Thầy xác nhận) · applied (ĐÃ điền vào ô) · declined (không điền). Mira chỉ báo thành công khi nhận 'applied'. */
  onMiraDraft?: (n: number, outcome: 'received' | 'applied' | 'declined') => void
}) {
  const [body, setBody] = useState('')
  const [url, setUrl] = useState('')
  const [tags, setTags] = useState<Tag[]>([])
  const [resources, setResources] = useState<ResourceRef[]>([])
  const [picker, setPicker] = useState<'tags' | 'kho' | null>(null)
  const [sending, setSending] = useState<Verdict | 'none' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const inFlight = useRef(false)
  const [pts, setPts] = useState<Record<string, string>>({})
  const sc = rubric ? checkScores(rubric, pts) : ({ state: 'none' } as const)
  // Nháp Mira: ô trống → điền ngay; ô đã có chữ → hỏi xác nhận (Giữ nguyên / Thay). Không bao giờ gọi respond().
  const [pending, setPending] = useState<{ n: number; text: string } | null>(null)
  const pendingRef = useRef<{ n: number; text: string } | null>(null)
  useEffect(() => { pendingRef.current = pending }, [pending])
  const [fromMira, setFromMira] = useState(false)
  const bodyRef = useRef(body)
  useEffect(() => { bodyRef.current = body }, [body])
  const taRef = useRef<HTMLTextAreaElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const seenDraft = useRef(0)
  const show = () => {   // đưa Thầy về ô phản hồi: cuộn vào giữa màn hình + đặt con trỏ
    boxRef.current?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
    taRef.current?.focus({ preventScroll: true })
  }
  const applyDraft = (d: { n: number; text: string }) => { setBody(d.text); setError(null); setPending(null); setFromMira(true); show(); onMiraDraft?.(d.n, 'applied') }
  const keepMine = (d: { n: number }) => { setPending(null); taRef.current?.focus({ preventScroll: true }); onMiraDraft?.(d.n, 'declined') }
  useEffect(() => {
    if (!miraDraft || miraDraft.n === seenDraft.current) return
    seenDraft.current = miraDraft.n
    const prev = pendingRef.current
    if (prev) { setPending(null); onMiraDraft?.(prev.n, 'declined') }                    // nháp mới thay nháp đang chờ xác nhận
    if (inFlight.current) { onMiraDraft?.(miraDraft.n, 'declined'); return }            // đang gửi: không đụng vào ô
    if (!bodyRef.current.trim()) applyDraft(miraDraft)
    else { setPending(miraDraft); onMiraDraft?.(miraDraft.n, 'received'); show() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [miraDraft])

  const send = async (verdict: Verdict | null) => {
    if (inFlight.current) return
    const parsed = url.trim() ? parseExternalMedia(url) : null
    if (parsed && !parsed.ok) { setError(MEDIA_ERROR_TEXT[parsed.error]); return }
    if (sc.state === 'invalid') { setError(sc.message); return }
    if (sc.state === 'incomplete') { setError(`Còn thiếu điểm: ${sc.missing.join(', ')}. Chấm đủ các tiêu chí, hoặc xoá hết điểm để chỉ nhận xét.`); return }
    // chấm theo tiêu chí: có điểm thì KHÔNG bắt buộc gõ nhận xét (máy chủ ghi «Đã chấm: x/y điểm»)
    const chk = sc.state === 'ok' ? { ok: true as const, body: body.trim() } : checkBody(body, !!parsed)
    if (!chk.ok) { setError(chk.error); return }
    inFlight.current = true; setSending(verdict ?? 'none'); setError(null)
    const r = sc.state === 'ok'
      ? await grade({ threadId, scores: sc.scores, body: chk.body, verdict, mediaUrl: url, tagIds: tags.map(t => t.id), resources })
      : await respond({ threadId, kind: teacherKind(verdict, events), body: chk.body, verdict, mediaUrl: url, tagIds: tags.map(t => t.id), resources })
    inFlight.current = false; setSending(null)
    if (!r.ok) { setError(r.message); return }
    setPts({})
    setBody(''); setUrl(''); setTags([]); setResources([]); setPicker(null); setFromMira(false)
    if (pendingRef.current) { onMiraDraft?.(pendingRef.current.n, 'declined'); setPending(null) }   // đã gửi bản của Thầy: nháp đang chờ không còn áp dụng
    onSent()
  }

  const busy = sending !== null
  return (
    <div className="lt-compose" aria-label="Thầy phản hồi" ref={boxRef}>
      <h3>Thầy phản hồi</h3>
      {rubric && rubric.length > 0 && (
        <fieldset className="lt-rubric" disabled={busy}>
          <legend>Chấm theo tiêu chí</legend>
          {rubric.map(c => (
            <div key={c.id} className="lt-rubric-row">
              <label htmlFor={`lt-pt-${c.id}`}>{c.ten}{c.goiY && <small>{c.goiY}</small>}</label>
              <input id={`lt-pt-${c.id}`} data-testid={`lt-pt-${c.id}`} inputMode="decimal" autoComplete="off" placeholder={`/${c.diem}`} aria-label={`Điểm ${c.ten}, tối đa ${c.diem}`}
                value={pts[c.id] ?? ''} onChange={e => { setPts(p => ({ ...p, [c.id]: e.target.value })); if (error) setError(null) }} />
            </div>
          ))}
          <div className="lt-rubric-total">
            <span>Tổng: <b data-testid="lt-total">{sc.state === 'ok' ? fmtScore(sc.total) : Object.values(pts).some(v => v.trim()) ? '…' : '—'}</b> / {fmtScore(rubric.reduce((a, c) => a + c.diem, 0))}</span>
            <span>
              <button type="button" className="lt-link-btn" onClick={() => setPts(Object.fromEntries(rubric.map(c => [c.id, String(c.diem)])))}>Cho đủ điểm</button>
              {' · '}
              <button type="button" className="lt-link-btn" onClick={() => setPts({})}>Xoá điểm</button>
            </span>
          </div>
        </fieldset>
      )}
      <label className="lt-field">
        <span>Nhận xét / trả lời</span>
        <textarea ref={taRef} className="lt-input" rows={4} maxLength={MAX_EVENT_BODY} value={body} disabled={busy}
          placeholder="Nhận xét phần thực hành hoặc trả lời câu hỏi của học sinh…"
          onChange={e => { setBody(e.target.value); setFromMira(false); if (error) setError(null) }} />
      </label>
      {pending !== null && (
        <div className="lt-note" role="alertdialog" aria-label="Thay nội dung bằng nháp của Mira">
          <p style={{ margin: '0 0 6px' }}>Ô phản hồi đang có chữ. Thay bằng nháp vừa nhận từ Mira?</p>
          <div className="lt-actions">
            <button type="button" className="lt-btn is-primary" onClick={() => applyDraft(pending)}>Thay bằng nháp của Mira</button>
            <button type="button" className="lt-btn is-ghost" onClick={() => keepMine(pending)}>Giữ nguyên</button>
          </div>
        </div>
      )}
      {fromMira && pending === null && <p className="lt-note" role="status">Đã điền nháp từ Mira. Thầy xem lại và sửa; chưa gửi cho học viên.</p>}
      <label className="lt-field">
        <span>Video minh hoạ <small>(không bắt buộc)</small></span>
        <input className="lt-input" type="url" inputMode="url" autoComplete="off" spellCheck={false} value={url} disabled={busy}
          placeholder="Dán liên kết YouTube…" onChange={e => { setUrl(e.target.value); if (error) setError(null) }} />
      </label>
      {allowKho && (
        <>
          {(tags.length > 0 || resources.length > 0) && (
            <div className="cs-cmt-attached">
              {tags.length > 0 && (
                <ul className="cs-tags" aria-label="Thẻ đã chọn">
                  {tags.map(t => (
                    <li key={t.id}><button type="button" className="cs-tag cs-tag-btn" onClick={() => setTags(ts => ts.filter(x => x.id !== t.id))}>#{t.name} ✕</button></li>
                  ))}
                </ul>
              )}
              {resources.map((r, i) => <ResourceCard key={r.resourceId + i} res={r} onRemove={() => setResources(rs => rs.filter((_, j) => j !== i))} />)}
            </div>
          )}
          <div className="cs-cmt-tools">
            <button type="button" className="cs-tool-btn" aria-expanded={picker === 'tags'} disabled={busy || tags.length >= 10}
              onClick={() => setPicker(p => (p === 'tags' ? null : 'tags'))}><Hash size={15} /> Gắn thẻ</button>
            <button type="button" className="cs-tool-btn" disabled={busy || resources.length >= 5} onClick={() => setPicker('kho')}>
              <BookOpen size={15} /> Đính kèm bài giảng
            </button>
          </div>
          {picker === 'tags' && (
            <TagPicker selected={tags} onClose={() => setPicker(null)} onAdd={t => setTags(ts => (ts.some(x => x.id === t.id) ? ts : [...ts, t].slice(0, 10)))} />
          )}
          {picker === 'kho' && (
            <KhoResourcePicker onClose={() => setPicker(null)} onAttach={r => { setResources(rs => [...rs, r].slice(0, 5)); setPicker(null) }} />
          )}
        </>
      )}
      {error && <p className="lt-error" role="alert">{error}</p>}
      <div className="lt-compose-foot">
        <button type="button" className="lt-btn is-primary" disabled={busy || (!body.trim() && sc.state !== 'ok')} onClick={() => void send(null)}>
          {sending === 'none' ? 'Đang gửi…' : 'Gửi phản hồi'}
        </button>
        <button type="button" className="lt-btn is-warn-soft" disabled={busy || (!body.trim() && sc.state !== 'ok')} onClick={() => void send('retry')}>
          {sending === 'retry' ? 'Đang gửi…' : 'Cần làm lại'}
        </button>
        <button type="button" className="lt-btn is-ok-soft" disabled={busy || (!body.trim() && sc.state !== 'ok')} onClick={() => void send('pass')}>
          {sending === 'pass' ? 'Đang gửi…' : 'Đạt'}
        </button>
      </div>
      <p className="lt-note">{isCheckpoint
        ? '"Đạt" ghi kết quả bài trả này. Khi mọi bài trả bắt buộc của buổi đã Đạt, buổi được hoàn thành và buổi tiếp theo tự mở cho học viên.'
        : '"Đạt" chỉ ghi kết quả vào cuộc trao đổi — chưa tự hoàn thành bài hay mở bài tiếp theo.'}</p>
    </div>
  )
}
