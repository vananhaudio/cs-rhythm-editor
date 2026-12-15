// Điểm bài kiểm tra cuối buổi: LẤY TỪ MÁY CHỦ (db/exam_attempts_v1_setup.sql) — đổi máy vẫn thấy, không phụ thuộc trình duyệt.
import type { ExamState } from '../../classLearning/examApi'

export function ExamSummary({ cau, toiDaThay, state }: {
  cau: { id: string; so: number; points: number }[]
  /** điểm tối đa của câu Thầy chấm tay (Câu 3) */
  toiDaThay: number
  /** undefined = đang tải · null = chưa tải được */
  state: ExamState | null | undefined
}) {
  if (state === undefined) return <p className="cs-quiz-note" role="status">Đang tải điểm…</p>
  if (state === null) return <p className="cs-quiz-note" role="status">Chưa tải được điểm các câu tự chấm. Hãy tải lại trang.</p>
  const diem = (id: string) => state.items.find(i => i.checkpointId === id)
  const tong = cau.reduce((t, c) => t + (diem(c.id)?.score ?? 0), 0)
  return (
    <p className="cs-quiz-note" role="status">
      {cau.map(c => `Câu ${c.so}: ${diem(c.id) ? `${diem(c.id)!.score}/${c.points}` : 'chưa làm'}`).join(' · ')}
      {` · Tạm tính ${tong}/${cau.reduce((t, c) => t + c.points, 0)} điểm. Câu 3 (${toiDaThay} điểm) chờ Thầy chấm.`}
    </p>
  )
}
