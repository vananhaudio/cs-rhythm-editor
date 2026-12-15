// Học sinh Trả bài / Hỏi bài NGAY TẠI BÀI ĐANG HỌC. Không chọn khoá/bài/lớp — server đã biết từ lessonId
// và tự đóng dấu danh tính. Chỉ cần: loại (theo cấu hình bài), video (tuỳ chọn), nội dung, và lần đầu: ai được xem.
// Lỗi → GIỮ nguyên chữ đang gõ; chống gửi đúp.
import { useEffect, useMemo, useRef, useState } from 'react'
import ExternalMediaView from '../class-social/media/ExternalMediaView'
import { MEDIA_ERROR_TEXT, parseExternalMedia } from '../class-social/media/parseExternalMedia'
import { submitStudentEvent } from './ltApi'
import MediaPicker from './MediaPicker'
import { discardDraft, newRequestId, submitWithMedia, type Result } from './mediaApi'
import { summaryLine, type DraftFile } from './mediaModel'
import { fmtScore } from './gradeModel'
import type { RubricCriterion } from '../lesson/lessonTypes'
import { MAX_EVENT_BODY, VISIBILITY_HINT, VISIBILITY_LABEL, checkBody, type StudentKind, type Visibility } from './ltModel'

const KIND_TEXT: Record<StudentKind, { title: string; placeholder: string; send: string }> = {
  submission: {
    title: 'Trả bài',
    placeholder: 'Ví dụ: Em gửi phần thực hành bài này, Thầy xem giúp em đoạn đầu đã đều nhịp chưa ạ.',
    send: 'Gửi bài',
  },
  question: {
    title: 'Hỏi bài',
    placeholder: 'Bạn đang vướng ở đâu trong bài này? Viết câu hỏi cho Thầy.',
    send: 'Gửi câu hỏi',
  },
}

export default function StudentComposer({ lessonId, kinds, initialKind, isNewThread, onSent, onCancel, sendEvent = submitStudentEvent,
  visibilities = ['community', 'private'], placeholder, requireMedia = false, allowMedia = true, title, media: mediaAllow, submitMedia, rubric }: {
  /** khoá của nơi trả bài (lessonId của bài học, hoặc khoá checkpoint) — server không nhận giá trị này từ đây */
  lessonId: string
  /** loại được phép theo cấu hình bài (server vẫn kiểm lại) */
  kinds: StudentKind[]
  initialKind: StudentKind
  /** lần gửi đầu tiên → cho chọn Cộng đồng học tập / Chỉ Thầy */
  isNewThread: boolean
  onSent: (threadId: string) => void
  onCancel?: () => void
  sendEvent?: typeof submitStudentEvent
  /** lựa chọn "Ai được xem" lần đầu (lựa chọn đầu = mặc định). Bài trả checkpoint: ['class', 'private'] */
  visibilities?: Visibility[]
  /** gợi ý trong ô nội dung (mặc định theo loại) */
  placeholder?: string
  /** bài trả chỉ nhận video → bắt buộc dán liên kết */
  requireMedia?: boolean
  /** bài trả chỉ nhận văn bản → ẩn ô liên kết video */
  allowMedia?: boolean
  title?: string
  /** tiêu chí chấm công khai: học sinh biết trước Thầy chấm theo gì */
  rubric?: RubricCriterion[] | null
  /** bài trả nhận ảnh / âm thanh → hiện bộ chọn tệp; `submitMedia` nộp qua kho riêng + lt_submit_media */
  media?: { image: boolean; audio: boolean }
  submitMedia?: (i: { body: string; files: DraftFile[]; requestId: string; trash: DraftFile[]; visibility?: Visibility; onProgress: (d: number, t: number) => void }) => Promise<Result<{ threadId: string }>>
}) {
  const [kind, setKind] = useState<StudentKind>(kinds.includes(initialKind) ? initialKind : kinds[0])
  const [body, setBody] = useState('')
  const [url, setUrl] = useState('')
  const [visibility, setVisibility] = useState<Visibility>(visibilities[0] ?? 'community')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inFlight = useRef(false)
  const [files, setFiles] = useState<DraftFile[]>([])
  const [progress, setProgress] = useState<string | null>(null)
  const trash = useRef<DraftFile[]>([])
  const requestId = useRef(newRequestId())
  const live = useRef({ files, sent: false })
  live.current.files = files
  const usedSlots = [...files.map(f => f.slot), ...trash.current.map(f => f.slot)]
  const addFile = (f: DraftFile) => { setFiles(p => [...p, f]); setError(null) }
  const removeFile = (f: DraftFile) => {
    setFiles(p => p.filter(x => x.id !== f.id))
    if (f.uploaded) trash.current.push(f)
    URL.revokeObjectURL(f.previewUrl)
  }
  // rời khỏi form mà chưa gửi → dọn tệp đã lên kho (không để rác)
  useEffect(() => () => { if (!live.current.sent) void discardDraft(live.current.files, trash.current, requestId.current) }, [])

  const parsed = useMemo(() => (url.trim() ? parseExternalMedia(url) : null), [url])
  const media = parsed?.ok ? parsed.media : null
  const urlError = parsed && !parsed.ok ? MEDIA_ERROR_TEXT[parsed.error] : null
  const text = KIND_TEXT[kind]

  const submit = async () => {
    if (inFlight.current) return
    if (urlError) { setError(urlError); return }
    const hasFiles = files.length > 0
    if (requireMedia && !media && !hasFiles) { setError('Bài trả này cần liên kết video, ảnh hoặc âm thanh.'); return }
    if (hasFiles && media) { setError('Mỗi lần nộp chọn MỘT cách: ảnh/âm thanh hoặc liên kết video. Hãy bỏ liên kết hoặc bỏ tệp.'); return }
    const chk = hasFiles ? { ok: true as const, body: body.trim() } : checkBody(body, !!media)
    if (!chk.ok) { setError(chk.error); return }
    inFlight.current = true; setSending(true); setError(null)
    const r = hasFiles && submitMedia
      ? await submitMedia({ body: chk.body, files, requestId: requestId.current, trash: trash.current, visibility: isNewThread ? visibility : undefined,
          onProgress: (d, t) => setProgress(d < t ? `Đang tải lên ${d}/${t}…` : 'Đang gửi bài…') })
      : await sendEvent({ lessonId, kind, body: chk.body, mediaUrl: url, visibility: isNewThread ? visibility : undefined })
    inFlight.current = false; setSending(false); setProgress(null)
    if (!r.ok) { setError(r.message); return }
    files.forEach(f => URL.revokeObjectURL(f.previewUrl))
    setBody(''); setUrl(''); setFiles([]); requestId.current = newRequestId(); trash.current = []; live.current.files = []
    onSent(r.value.threadId)
  }

  return (
    <form className="lt-compose" onSubmit={e => { e.preventDefault(); void submit() }} noValidate aria-label={text.title}>
      <h3>{title ?? text.title}</h3>
      {kinds.length > 1 && (
        <div className="lt-seg" role="group" aria-label="Bạn muốn">
          {kinds.map(k => (
            <button key={k} type="button" aria-pressed={k === kind} onClick={() => setKind(k)} disabled={sending}>{KIND_TEXT[k].title}</button>
          ))}
        </div>
      )}
      {allowMedia && <label className="lt-field">
        <span>Video / liên kết {kind === 'submission' ? 'phần thực hành' : 'minh hoạ'} <small>({requireMedia ? 'bắt buộc' : 'không bắt buộc'})</small></span>
        <input className="lt-input" type="url" inputMode="url" autoComplete="off" autoCapitalize="off" spellCheck={false}
          placeholder="Dán liên kết YouTube, TikTok hoặc Facebook" value={url} maxLength={2100}
          onChange={e => { setUrl(e.target.value); if (error) setError(null) }} disabled={sending} aria-invalid={!!urlError} />
      </label>}
      {allowMedia && urlError && <p className="lt-error" role="alert">{urlError}</p>}
      {allowMedia && media && <ExternalMediaView media={media} title="Xem trước video" />}
      {rubric && rubric.length > 0 && (
        <div className="lt-note" aria-label="Tiêu chí chấm">
          <b>Thầy chấm theo {rubric.length} tiêu chí ({fmtScore(rubric.reduce((a, c) => a + c.diem, 0))} điểm):</b>
          <ul className="lt-rubric-info">{rubric.map(c => <li key={c.id}>{c.ten} — {c.diem} điểm{c.goiY ? ` · ${c.goiY}` : ''}</li>)}</ul>
        </div>
      )}
      {mediaAllow && submitMedia && (
        <fieldset className="lt-field" style={{ border: 'none', margin: 0, padding: 0 }}>
          <legend style={{ padding: 0, marginBottom: 4 }}>Ảnh / âm thanh <small>(không bắt buộc)</small></legend>
          <MediaPicker allow={mediaAllow} files={files} usedSlots={usedSlots} disabled={sending} onAdd={addFile} onRemove={removeFile} />
        </fieldset>
      )}
      <label className="lt-field">
        <span>Nội dung</span>
        <textarea className="lt-input" rows={4} maxLength={MAX_EVENT_BODY} placeholder={placeholder ?? text.placeholder}
          value={body} onChange={e => { setBody(e.target.value); if (error) setError(null) }} disabled={sending} />
      </label>
      {isNewThread && (
        <fieldset className="lt-vis" style={{ border: 'none', margin: 0, padding: 0 }}>
          <legend className="lt-field" style={{ padding: 0, marginBottom: 4 }}>Ai được xem cuộc trao đổi này?</legend>
          {visibilities.map(v => (
            <label key={v}>
              <input type="radio" name={`lt-vis-${lessonId}`} value={v} checked={visibility === v} onChange={() => setVisibility(v)} disabled={sending} />
              <span>{VISIBILITY_LABEL[v]}<small>{VISIBILITY_HINT[v]}</small></span>
            </label>
          ))}
        </fieldset>
      )}
      {error && <p className="lt-error" role="alert">{error}</p>}
      <div className="lt-compose-foot">
        {onCancel && <button type="button" className="lt-btn is-ghost" onClick={onCancel} disabled={sending}>Huỷ</button>}
        <button type="submit" className="lt-btn is-primary" disabled={sending || (!body.trim() && !media && files.length === 0) || (requireMedia && !media && files.length === 0)} aria-busy={sending}>
          {sending ? (progress ?? 'Đang gửi…') : files.length ? `${text.send} (${summaryLine(files)})` : text.send}
        </button>
      </div>
    </form>
  )
}
