// CÂU KIỂM TRA tự chấm MỘT lượt (accepts ['exam']) — kết quả LƯU Ở MÁY CHỦ theo tài khoản (db/exam_attempts_v1_setup.sql).
// Câu hỏi + nút nghe do LessonDocument in sẵn; ở đây chỉ lựa chọn + Xác nhận.
// KHÔNG MẤT LƯỢT VÌ LỖI KỸ THUẬT:
//   • Chưa có kết quả từ máy chủ thì chưa cho chọn (tránh hiện "chưa làm" khi thật ra đã làm ở máy khác).
//   • Đề có âm thanh mà âm thanh chưa tải được → KHÔNG cho Xác nhận (học sinh chưa nghe được thì chưa bị tính lượt).
//   • Gửi lỗi mạng/5xx/hết giờ (không rõ máy chủ đã nhận chưa) → tự đối chiếu với máy chủ; chưa nhận thì lượt vẫn còn nguyên.
//   • Gọi lại luôn trả đúng kết quả đã lưu (không chấm lại, không trừ thêm).
//   • Thầy mở lại được từng câu cho từng học sinh (ExamResults.tsx).
// Client không biết đáp án: chỉ nhận đúng/sai + điểm.
import { useCallback, useEffect, useState } from 'react'
import { CircleCheck, CircleX } from 'lucide-react'
import { DotBar } from '../../lesson/SachBlocks'
import type { CheckpointQuiz } from '../../lesson/lessonTypes'
import type { ExamItem, Result } from '../../classLearning/examApi'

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
  /** undefined = đang tải kết quả từ máy chủ · null = chưa làm · ExamItem = đã làm (kết quả đã lưu) */
  saved: ExamItem | null | undefined
  onAnswer: (choices: string[]) => Promise<Result<ExamItem>>
  /** đối chiếu lại với máy chủ sau lỗi không rõ: trả kết quả đã lưu nếu máy chủ ĐÃ nhận; null nếu CHƯA; undefined nếu không hỏi được */
  onReconcile: () => Promise<ExamItem | null | undefined>
}) {
  const [picked, setPicked] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fresh, setFresh] = useState<ExamItem | null>(null)
  const item = fresh ?? saved ?? null
  const audio = useAudioReady(quiz.audio, saved === null && !fresh)
  const name = `exam-${cpId}`

  if (saved === undefined && !fresh) return <p className="cs-quiz-note" role="status">Đang tải kết quả của bạn…</p>

  const toggle = (id: string) => {
    setError(null)
    setPicked(cur => quiz.mode === 'single' ? [id] : cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id])
  }
  const submit = async () => {
    if (!picked.length || busy || item || audio.state === 'checking' || audio.state === 'failed') return
    setBusy(true); setError(null)
    const r = await onAnswer(picked)
    if (r.ok) { setFresh(r.value); setBusy(false); return }
    if (r.unsure) {
      // Không rõ máy chủ đã nhận chưa: đối chiếu trước khi cho chọn lại — nếu đã nhận thì hiện đúng kết quả đã lưu.
      const again = await onReconcile()
      setBusy(false)
      if (again) { setFresh(again); return }
      setError(again === null
        ? 'Chưa gửi được (mạng yếu). Lượt làm của bạn CHƯA bị tính — hãy bấm Xác nhận lại.'
        : 'Chưa rõ máy chủ đã nhận bài chưa. Hãy kiểm tra mạng rồi bấm Xác nhận — bài đã gửi sẽ không bị tính lại.')
      return
    }
    setBusy(false); setError(r.message)
  }

  const chosen = item ? item.choices : picked
  const blocked = audio.state === 'checking' || audio.state === 'failed'
  return (
    <div className="cs-quiz">
      <fieldset className="cs-quiz-set" disabled={busy || !!item}>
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
      {item ? (
        <div role="status">
          <p className="cs-quiz-wrong-h">
            {item.correct ? <CircleCheck size={15} aria-hidden="true" /> : <CircleX size={15} aria-hidden="true" />} {item.correct ? 'Đúng' : 'Chưa đúng'} · {item.score}/{item.maxScore} điểm
          </p>
          {!item.correct && quiz.hint && <p className="cs-quiz-hint">{quiz.hint} Bạn nghe lại để luyện tai nhé.</p>}
          <p className="cs-quiz-note">Kết quả đã lưu trong tài khoản của bạn.</p>
        </div>
      ) : (
        <>
          <p className="cs-quiz-note">Câu này chỉ tính lần xác nhận đầu tiên ({points} điểm).</p>
          {audio.state === 'checking' && <p className="cs-quiz-note" role="status">Đang tải âm thanh của đề…</p>}
          {audio.state === 'failed' && (
            <p className="cs-form-error" role="alert">Chưa tải được âm thanh của đề nên chưa thể xác nhận (bạn chưa bị tính lượt).{' '}
              <button type="button" className="lt-btn is-ghost" onClick={audio.retry}>Tải lại âm thanh</button></p>
          )}
          {error && <p className="cs-form-error" role="alert">{error}</p>}
          <div className="lt-actions">
            <button type="button" className="lt-btn is-primary" onClick={() => void submit()} disabled={!picked.length || busy || blocked}>
              {busy ? 'Đang gửi…' : 'Xác nhận'}</button>
          </div>
        </>
      )}
    </div>
  )
}
