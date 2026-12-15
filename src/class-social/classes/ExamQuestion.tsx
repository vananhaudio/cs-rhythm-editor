// CÂU KIỂM TRA tự chấm, LÀM LẠI KHÔNG GIỚI HẠN (accepts ['exam']) — mỗi lượt LƯU Ở MÁY CHỦ theo tài khoản (db/exam_attempts_v1_setup.sql).
// Câu hỏi + nút nghe do LessonDocument in sẵn; ở đây chỉ lựa chọn + Xác nhận + Làm lại. Điểm hiện tại = lượt GẦN NHẤT; Thầy xem mọi lượt.
// KHÔNG MẤT / KHÔNG TẠO THỪA LƯỢT VÌ LỖI KỸ THUẬT:
//   • Chưa có kết quả từ máy chủ thì chưa cho chọn (tránh hiện "chưa làm" khi thật ra đã làm ở máy khác).
//   • Mỗi lượt có MỘT requestId tạo khi bắt đầu lượt; nộp lại sau lỗi mạng dùng lại CÙNG mã → máy chủ không tạo lượt thừa.
//   • Đề có âm thanh mà âm thanh chưa tải được → KHÔNG cho Xác nhận (học sinh chưa nghe được thì chưa nộp).
//   • Gửi lỗi mạng/5xx/hết giờ (không rõ máy chủ đã nhận chưa) → tự đối chiếu: lượt gần nhất mang đúng requestId = đã nhận → hiện kết quả;
//     chưa nhận → báo lượt CHƯA gửi, điểm cũ vẫn giữ, bấm Xác nhận lại.
//   • Bấm «Làm lại» KHÔNG xoá điểm cũ: điểm chỉ đổi khi lượt mới đã được máy chủ lưu.
// Client không biết đáp án: chỉ nhận đúng/sai + điểm.
import { useCallback, useEffect, useState } from 'react'
import { CircleCheck, CircleX } from 'lucide-react'
import { DotBar } from '../../lesson/SachBlocks'
import type { CheckpointQuiz } from '../../lesson/lessonTypes'
import { newRequestId, type ExamItem, type Result } from '../../classLearning/examApi'

export type AudioCheck = 'none' | 'checking' | 'ok' | 'failed'

/** Kiểm âm thanh của đề tải được (không phát). Không có Audio (test/Node) hoặc không có đề âm thanh → bỏ qua. */
export function useAudioReady(src: string | undefined, enabled: boolean): { state: AudioCheck; retry: () => void } {
  const [state, setState] = useState<AudioCheck>(src && enabled ? 'checking' : 'none')
  const [nonce, setNonce] = useState(0)
  useEffect(() => {
    if (!src || !enabled || typeof Audio === 'undefined') { setState('none'); return }
    setState('checking')
    const a = new Audio()
    let done = false
    const finish = (s: AudioCheck) => { if (!done) { done = true; setState(s) } }
    const timer = setTimeout(() => finish('failed'), 20000)
    a.preload = 'auto'
    a.addEventListener('loadedmetadata', () => { clearTimeout(timer); finish('ok') })
    a.addEventListener('canplay', () => { clearTimeout(timer); finish('ok') })
    a.addEventListener('error', () => { clearTimeout(timer); finish('failed') })
    a.src = src
    a.load()
    return () => { done = true; clearTimeout(timer); a.removeAttribute('src'); a.load() }
  }, [src, enabled, nonce])
  return { state, retry: useCallback(() => setNonce(n => n + 1), []) }
}

export default function ExamQuestion({ cpId, quiz, points, saved, onAnswer, onReconcile }: {
  cpId: string
  quiz: CheckpointQuiz
  points: number
  /** undefined = đang tải kết quả từ máy chủ · null = chưa làm · ExamItem = lượt GẦN NHẤT đã lưu */
  saved: ExamItem | null | undefined
  onAnswer: (choices: string[], requestId: string) => Promise<Result<ExamItem>>
  /** đối chiếu lại với máy chủ sau lỗi không rõ: trả lượt gần nhất (null nếu chưa có lượt nào; undefined nếu không hỏi được) */
  onReconcile: () => Promise<ExamItem | null | undefined>
}) {
  const [picked, setPicked] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fresh, setFresh] = useState<ExamItem | null>(null)
  const [redo, setRedo] = useState(false)
  const [requestId, setRequestId] = useState(() => newRequestId())
  const item = saved && fresh ? (fresh.attemptNo >= saved.attemptNo ? fresh : saved) : fresh ?? saved ?? null
  const answering = !item || redo
  const audio = useAudioReady(quiz.audio, answering && saved !== undefined)
  const name = `exam-${cpId}`

  if (saved === undefined && !fresh) return <p className="cs-quiz-note" role="status">Đang tải kết quả của bạn…</p>

  const toggle = (id: string) => {
    setError(null)
    setPicked(cur => quiz.mode === 'single' ? [id] : cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id])
  }
  const landed = (it: ExamItem) => { setFresh(it); setRedo(false); setPicked([]); setRequestId(newRequestId()) }
  const startRedo = () => { setRedo(true); setPicked([]); setError(null); setRequestId(newRequestId()) }
  const cancelRedo = () => { setRedo(false); setPicked([]); setError(null) }
  const submit = async () => {
    if (!picked.length || busy || !answering || audio.state === 'checking' || audio.state === 'failed') return
    setBusy(true); setError(null)
    const r = await onAnswer(picked, requestId)
    if (r.ok) { landed(r.value); setBusy(false); return }
    if (r.unsure) {
      // Không rõ máy chủ đã nhận chưa: đối chiếu theo requestId trước khi cho nộp lại.
      const again = await onReconcile()
      setBusy(false)
      if (again && again.requestId === requestId) { landed(again); return }
      setError(again === undefined
        ? 'Chưa rõ máy chủ đã nhận bài chưa. Hãy kiểm tra mạng rồi bấm Xác nhận — bài đã gửi sẽ không bị tính hai lần.'
        : 'Chưa gửi được (mạng yếu). Lượt này CHƯA được ghi' + (again ? ', điểm cũ của bạn vẫn giữ nguyên' : '') + ' — hãy bấm Xác nhận lại.')
      return
    }
    setBusy(false); setError(r.message)
  }

  const chosen = answering ? picked : item!.choices
  const blocked = audio.state === 'checking' || audio.state === 'failed'
  return (
    <div className="cs-quiz">
      <fieldset className="cs-quiz-set" disabled={busy || !answering}>
        <legend className="cs-sr-only">{quiz.question}</legend>
        {quiz.mode === 'multiple' && <p className="cs-quiz-help">Chọn tất cả đáp án đúng.</p>}
        {quiz.options.map(o => (
          <label key={o.id} className={'cs-quiz-opt' + (chosen.includes(o.id) ? ' is-picked' : '')}>
            <input type={quiz.mode === 'single' ? 'radio' : 'checkbox'} name={name} value={o.id}
              checked={chosen.includes(o.id)} onChange={() => toggle(o.id)} />
            <span className="cs-quiz-text">{o.text}
              {quiz.figures?.[o.id] && <DotBar alt={o.text} {...quiz.figures[o.id]} />}</span>
          </label>
        ))}
      </fieldset>
      {answering ? (
        <>
          {item && (
            <p className="cs-quiz-note" role="status">
              Điểm hiện tại (lượt {item.attemptNo}): {item.correct ? 'Đúng' : 'Chưa đúng'} · {item.score}/{item.maxScore} — giữ nguyên cho tới khi bạn nộp lượt mới.
            </p>
          )}
          <p className="cs-quiz-note">Bạn có thể làm lại nhiều lần. Điểm là của lượt làm gần nhất ({points} điểm).</p>
          {audio.state === 'checking' && <p className="cs-quiz-note" role="status">Đang tải âm thanh của đề…</p>}
          {audio.state === 'failed' && (
            <p className="cs-form-error" role="alert">Chưa tải được âm thanh của đề nên chưa thể xác nhận (lượt này chưa được tính).{' '}
              <button type="button" className="lt-btn is-ghost" onClick={audio.retry}>Tải lại âm thanh</button></p>
          )}
          {error && <p className="cs-form-error" role="alert">{error}</p>}
          <div className="lt-actions">
            <button type="button" className="lt-btn is-primary" onClick={() => void submit()} disabled={!picked.length || busy || blocked}>
              {busy ? 'Đang gửi…' : 'Xác nhận'}</button>
            {item && <button type="button" className="lt-btn is-ghost" onClick={cancelRedo} disabled={busy}>Hủy</button>}
          </div>
        </>
      ) : (
        <div role="status">
          <p className="cs-quiz-wrong-h">
            {item!.correct ? <CircleCheck size={15} aria-hidden="true" /> : <CircleX size={15} aria-hidden="true" />} {item!.correct ? 'Đúng' : 'Chưa đúng'} · {item!.score}/{item!.maxScore} điểm
            {item!.attemptNo > 1 ? ` (lượt ${item!.attemptNo})` : ''}
          </p>
          {!item!.correct && quiz.hint && <p className="cs-quiz-hint">{quiz.hint} Bạn nghe lại để luyện tai nhé.</p>}
          <p className="cs-quiz-note">Kết quả đã lưu trong tài khoản của bạn.</p>
          <div className="lt-actions">
            <button type="button" className="lt-btn is-primary" onClick={startRedo}>Làm lại</button>
          </div>
        </div>
      )}
    </div>
  )
}
