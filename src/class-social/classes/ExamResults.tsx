// THẦY: kết quả câu kiểm tra tự chấm của cả lớp trong một buổi. Mặc định = điểm lượt GẦN NHẤT của mỗi học sinh; bấm «Lịch sử bài làm» để xem
// mọi lượt (thời gian nộp, đáp án đã chọn, đúng/sai, điểm). Học sinh tự làm lại không giới hạn → Thầy KHÔNG phải mở lại hay duyệt gì.
import { useCallback, useEffect, useState } from 'react'
import { fetchExamResults, type ExamResultItem, type ExamResultRow } from '../../classLearning/examApi'

const REAL_API = { fetch: fetchExamResults }

export default function ExamResults({ classId, sessionNo, labelOf, api = REAL_API }: {
  classId: string
  sessionNo: number
  /** nhãn câu theo id checkpoint, vd {'1.4': 'Câu 1'} */
  labelOf: Record<string, string>
  api?: { fetch: typeof fetchExamResults }
}) {
  const [rows, setRows] = useState<ExamResultRow[] | null | undefined>(undefined)
  const [err, setErr] = useState<string | null>(null)
  const load = useCallback(async () => {
    const r = await api.fetch(classId, sessionNo)
    if (r.ok) { setRows(r.value); setErr(null) } else { setRows(null); setErr(r.message) }
  }, [classId, sessionNo, api])
  useEffect(() => { void load() }, [load])

  const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—')
  const pickedText = (it: ExamResultItem, choices: string[]) => choices.map(c => it.options.find(o => o.id === c)?.text ?? c).join('; ') || '—'

  return (
    <details className="cs-card lt-panel is-compact" open>
      <summary><strong>Kết quả bài kiểm tra tự chấm (cả lớp)</strong></summary>
      {rows === undefined && <p className="cs-quiz-note" role="status">Đang tải…</p>}
      {err && <p className="cs-form-error" role="alert">{err}</p>}
      {rows && rows.length === 0 && <p className="cs-quiz-note">Chưa có học viên nào làm các câu tự chấm.</p>}
      {rows && rows.length > 0 && (
        <ul className="cs-exam-results" style={{ listStyle: 'none', padding: 0, margin: '8px 0 0', display: 'flex', flexDirection: 'column', gap: 10 }}>
          {rows.map(r => (
            <li key={r.learnerId}>
              <strong>{r.name}</strong> — {r.total}/{r.maxTotal} điểm tự chấm (lượt gần nhất)
              <ul style={{ listStyle: 'none', padding: 0, margin: '4px 0 0', display: 'flex', flexDirection: 'column', gap: 4 }}>
                {r.items.map(i => (
                  <li key={i.checkpointId}>
                    {labelOf[i.checkpointId] ?? i.checkpointId}: {i.score}/{i.maxScore}{i.attempts.length > 1 ? ` · lượt ${i.attemptNo}` : ''}
                    {i.attempts.length > 0 && (
                      <details className="cs-exam-history" style={{ marginTop: 2 }}>
                        <summary style={{ cursor: 'pointer' }}>Lịch sử bài làm ({i.attempts.length} lượt)</summary>
                        <ol style={{ listStyle: 'none', padding: 0, margin: '4px 0 0', display: 'flex', flexDirection: 'column', gap: 2 }}>
                          {i.attempts.map((a, k) => (
                            <li key={a.attemptNo}>
                              Lượt {a.attemptNo} · nộp {when(a.answeredAt)} · chọn: {pickedText(i, a.choices)} · {a.correct ? 'Đúng' : 'Chưa đúng'} {a.score}/{a.maxScore}
                              {k === 0 ? ' · gần nhất' : ''}
                            </li>
                          ))}
                        </ol>
                      </details>
                    )}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </details>
  )
}
