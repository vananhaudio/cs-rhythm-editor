// Bài trả (checkpoint) trong giáo trình — logic THUẦN dùng chung cho renderer, màn học /me và script kiểm giáo trình.
// Định nghĩa canonical nằm trong blocks của class_lesson_content; server (cl_session_checkpoints) đọc cùng luật này.
import type { CheckpointAccept, CheckpointQuiz, CheckpointSection, LessonSection } from './lessonTypes'

export const CHECKPOINT_ID_RE = /^[0-9A-Za-z][0-9A-Za-z._-]{0,15}$/
export const DEFAULT_ACCEPTS: CheckpointAccept[] = ['text', 'video_link']
/** Loại nộp chạy được thật qua Learning Thread (Thầy chấm). Trắc nghiệm ('quiz') đi đường riêng: quizOf(). */
export const SUPPORTED_ACCEPTS: CheckpointAccept[] = ['text', 'video_link']
export const QUIZ_OPTION_ID_RE = /^[0-9A-Za-z][0-9A-Za-z_-]{0,15}$/
/** Khoá KHÔNG được có trong khối trắc nghiệm công khai (chặn lỡ tay dán đáp án vào giáo án). */
const QUIZ_FORBIDDEN_KEYS = ['correct', 'answer', 'answers', 'key', 'isCorrect', 'is_correct', 'right']

const ACCEPT_LABEL: Record<CheckpointAccept, string> = {
  text: 'văn bản', video_link: 'link video', image: 'hình ảnh', audio: 'âm thanh', quiz: 'trắc nghiệm', exam: 'câu kiểm tra', interaction: 'thao tác trong giáo trình',
}

export function checkpointAccepts(cp: Pick<CheckpointSection, 'accepts'>): CheckpointAccept[] {
  return Array.isArray(cp.accepts) && cp.accepts.length ? cp.accepts : DEFAULT_ACCEPTS
}

export function checkpointAcceptsLabel(accepts: CheckpointSection['accepts']): string {
  return checkpointAccepts({ accepts }).map(a => ACCEPT_LABEL[a] ?? a).join(', ')
}

/** Học viên nộp được bằng gì ở V1: chữ (ghi chú/bài viết) và/hoặc link video. */
export function submitModes(cp: Pick<CheckpointSection, 'accepts'>): { text: boolean; video: boolean; image: boolean; audio: boolean; supported: boolean } {
  const a = checkpointAccepts(cp)
  const text = a.includes('text'), video = a.includes('video_link')
  // Ảnh/âm thanh chỉ chạy khi bài vẫn nhận chữ (giai đoạn chuyển: server dùng lại lt_submit_checkpoint; app cũ vẫn nộp được chữ).
  const image = text && a.includes('image'), audio = text && a.includes('audio')
  return { text, video, image, audio, supported: text || video }
}

export const RUBRIC_ID_RE = /^[0-9A-Za-z][0-9A-Za-z_-]{0,15}$/
export const RUBRIC_MAX_CRITERIA = 10
/** Kiểm tiêu chí chấm: 1–10 tiêu chí, id hợp lệ không trùng, tên 1–80 ký tự, điểm nguyên 1–100. */
export function rubricProblems(r: unknown): string[] {
  if (!Array.isArray(r) || r.length < 1 || r.length > RUBRIC_MAX_CRITERIA) return [`tiêu chí chấm (rubric) phải là danh sách 1–${RUBRIC_MAX_CRITERIA} tiêu chí`]
  const out: string[] = [], seen = new Set<string>()
  r.forEach((c, i) => {
    const o = (c && typeof c === 'object' ? c : {}) as Record<string, unknown>
    if (typeof o.id !== 'string' || !RUBRIC_ID_RE.test(o.id)) out.push(`tiêu chí #${i + 1}: id không hợp lệ`)
    else if (seen.has(o.id)) out.push(`tiêu chí #${i + 1}: id "${o.id}" bị trùng`)
    else seen.add(o.id)
    if (typeof o.ten !== 'string' || !o.ten.trim() || o.ten.length > 80) out.push(`tiêu chí #${i + 1}: thiếu tên (tối đa 80 ký tự)`)
    if (typeof o.diem !== 'number' || !Number.isInteger(o.diem) || o.diem < 1 || o.diem > 100) out.push(`tiêu chí #${i + 1}: điểm tối đa phải là số nguyên 1–100`)
    if (o.goiY !== undefined && (typeof o.goiY !== 'string' || o.goiY.length > 200)) out.push(`tiêu chí #${i + 1}: gợi ý tối đa 200 ký tự`)
  })
  return out
}
export const rubricTotal = (r: { diem: number }[] | undefined): number => (r ?? []).reduce((t, c) => t + c.diem, 0)

export const isCheckpoint = (s: LessonSection): s is CheckpointSection => s.kind === 'checkpoint'

/** Kiểm checkpoint của MỘT buổi (Admin/script): id hợp lệ, không trùng, có tiêu đề, accepts thuộc danh sách. */
export function checkpointProblems(sections: LessonSection[]): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  const known = new Set<string>(Object.keys(ACCEPT_LABEL))
  sections.filter(isCheckpoint).forEach((cp, i) => {
    const where = `Bài trả #${i + 1}${cp.id ? ` (${cp.id})` : ''}`
    if (typeof cp.id !== 'string' || !CHECKPOINT_ID_RE.test(cp.id)) out.push(`${where}: id không hợp lệ (ví dụ đúng: "4.1")`)
    else if (seen.has(cp.id)) out.push(`${where}: id bị trùng trong buổi`)
    else seen.add(cp.id)
    if (typeof cp.title !== 'string' || !cp.title.trim()) out.push(`${where}: thiếu tiêu đề`)
    if (cp.required !== undefined && typeof cp.required !== 'boolean') out.push(`${where}: required phải là true/false`)
    if (cp.accepts !== undefined && (!Array.isArray(cp.accepts) || cp.accepts.some(a => !known.has(a)))) out.push(`${where}: accepts có loại lạ`)
    const isExam = Array.isArray(cp.accepts) && cp.accepts.includes('exam')
    const isQuiz = (Array.isArray(cp.accepts) && cp.accepts.includes('quiz')) || isExam
    if (Array.isArray(cp.accepts) && (cp.accepts.includes('image') || cp.accepts.includes('audio')) && !cp.accepts.includes('text')) {
      out.push(`${where}: nhận ảnh/âm thanh thì accepts PHẢI có cả 'text' (giai đoạn chuyển: app cũ và máy chủ nộp chữ qua đường cũ)`)
    }
    if (cp.rubric !== undefined && isQuiz) out.push(`${where}: trắc nghiệm/câu kiểm tra tự chấm, không dùng rubric`)
    if (cp.rubric !== undefined) out.push(...rubricProblems(cp.rubric).map(p => `${where}: ${p}`))
    if (isQuiz && cp.accepts!.length !== 1) out.push(`${where}: trắc nghiệm không trộn với loại nộp khác (accepts phải đúng ['quiz'] hoặc ['exam'])`)
    if (cp.quiz !== undefined && !isQuiz) out.push(`${where}: có câu trắc nghiệm nhưng accepts thiếu 'quiz'`)
    if (isExam && !(typeof cp.exam?.points === 'number' && cp.exam.points > 0 && cp.exam.points <= 999)) out.push(`${where}: câu kiểm tra thiếu exam.points (điểm tối đa > 0)`)
    if (cp.exam !== undefined && cp.quiz !== undefined && !isExam) out.push(`${where}: câu có điểm (exam) mà accepts thiếu 'exam' — app cũ sẽ cho làm nhiều lần`)
    if (isQuiz || cp.quiz !== undefined) out.push(...quizProblems(cp.quiz).map(p => `${where}: ${p}`))
  })
  return out
}

/** Học viên LÀM ĐƯỢC bài trả này trên giao diện hiện tại: trắc nghiệm hợp lệ, hoặc nộp chữ/link video. */
export const isActionableCheckpoint = (cp: Pick<CheckpointSection, 'accepts' | 'quiz'>): boolean => quizOf(cp) !== null || submitModes(cp).supported

/** Bài trả BẮT BUỘC mà server tính vào điều kiện hoàn thành buổi (cl_session_checkpoints: id hợp lệ, required mặc định true). */
export const requiredCheckpoints = (sections: LessonSection[]): CheckpointSection[] =>
  sections.filter(isCheckpoint).filter(cp => typeof cp.id === 'string' && CHECKPOINT_ID_RE.test(cp.id) && cp.required !== false)

/**
 * ĐƯỜNG HOÀN THÀNH của MỘT buổi: bài tập bắt buộc phải làm được, và buổi trong lớp chế độ bài trả phải có ít nhất một bài bắt buộc
 * (lsp_try_complete không bao giờ hoàn thành buổi không có bài bắt buộc → buổi kế không mở). Buổi 0 (nhập môn) tự hoàn thành → miễn.
 * checkpointMode = lớp có ít nhất một bài trả đã xuất bản; lớp giáo trình chỉ đọc (vd HT2027, 0 bài trả) → false, không áp luật "phải có bài".
 */
export function completionProblems(sections: LessonSection[], opts: { checkpointMode: boolean; sessionNo: number }): string[] {
  const out: string[] = []
  const req = requiredCheckpoints(sections)
  for (const cp of req) {
    if (!isActionableCheckpoint(cp)) {
      out.push(`Bài trả ${cp.id}: bắt buộc nhưng loại nộp (${checkpointAcceptsLabel(cp.accepts)}) chưa làm được trên giao diện — học viên không hoàn thành được buổi`)
    }
  }
  if (opts.checkpointMode && opts.sessionNo >= 1 && req.length === 0) {
    out.push('Buổi chưa có bài trả BẮT BUỘC nào trong lớp chế độ bài trả — học viên không hoàn thành được buổi này nên buổi kế sẽ không mở')
  }
  return out
}

/** Kiểm MỘT câu trắc nghiệm công khai: câu hỏi · ≥ 2 lựa chọn · id lựa chọn hợp lệ, không trùng · mode · KHÔNG chứa đáp án. */
export function quizProblems(q: unknown): string[] {
  const out: string[] = []
  if (!q || typeof q !== 'object' || Array.isArray(q)) return ['trắc nghiệm thiếu câu hỏi (quiz)']
  const z = q as Record<string, unknown>
  if (z.mode !== 'single' && z.mode !== 'multiple') out.push("trắc nghiệm: mode phải là 'single' hoặc 'multiple'")
  if (typeof z.question !== 'string' || !z.question.trim()) out.push('trắc nghiệm: thiếu câu hỏi')
  if (z.hint !== undefined && typeof z.hint !== 'string') out.push('trắc nghiệm: hint phải là chữ')
  const opts = Array.isArray(z.options) ? z.options : null
  if (!opts || opts.length < 2) out.push('trắc nghiệm: cần ít nhất 2 lựa chọn')
  const ids = new Set<string>()
  for (const [i, o] of (opts ?? []).entries()) {
    const r = (o && typeof o === 'object' ? o : {}) as Record<string, unknown>
    if (typeof r.id !== 'string' || !QUIZ_OPTION_ID_RE.test(r.id)) out.push(`trắc nghiệm: lựa chọn #${i + 1} id không hợp lệ`)
    else if (ids.has(r.id)) out.push(`trắc nghiệm: id lựa chọn "${r.id}" bị trùng`)
    else ids.add(r.id)
    if (typeof r.text !== 'string' || !r.text.trim()) out.push(`trắc nghiệm: lựa chọn #${i + 1} thiếu nội dung`)
    if (QUIZ_FORBIDDEN_KEYS.some(k => k in r)) out.push(`trắc nghiệm: lựa chọn #${i + 1} chứa ĐÁP ÁN — đáp án chỉ ở server`)
  }
  if (QUIZ_FORBIDDEN_KEYS.some(k => k in z)) out.push('trắc nghiệm: chứa ĐÁP ÁN — đáp án chỉ ở server')
  return out
}

/** Câu trắc nghiệm DÙNG ĐƯỢC của checkpoint (accepts đúng ['quiz'] + câu hợp lệ), ngược lại null → hiện như chưa hỗ trợ. */
export function quizOf(cp: Pick<CheckpointSection, 'accepts' | 'quiz'>): CheckpointQuiz | null {
  if (!Array.isArray(cp.accepts) || cp.accepts.length !== 1 || (cp.accepts[0] !== 'quiz' && cp.accepts[0] !== 'exam')) return null
  return quizProblems(cp.quiz).length ? null : cp.quiz!
}

/** Câu KIỂM TRA tự chấm MỘT lượt (accepts đúng ['exam'] + câu hợp lệ + exam.points). App cũ không biết loại này nên không cho bấm → không mất lượt oan. */
export function examOf(cp: Pick<CheckpointSection, 'accepts' | 'quiz' | 'exam'>): { quiz: CheckpointQuiz; no: number; points: number } | null {
  if (!Array.isArray(cp.accepts) || cp.accepts.length !== 1 || cp.accepts[0] !== 'exam') return null
  const quiz = quizOf(cp)
  return quiz && cp.exam && cp.exam.points > 0 ? { quiz, no: cp.exam.no, points: cp.exam.points } : null
}

// ── KHUNG XEM TRƯỚC "TRẢ BÀI" (CHỈ giáo viên/admin, CHỈ khi buổi chưa có bài trả thật) ──
// Trạng thái RỖNG / REVIEW giao diện — KHÔNG phải checkpoint: không lưu DB, không gọi RPC, không tạo thread/tiến độ,
// không in. Bài trả THẬT luôn hiện ĐÚNG VỊ TRÍ đặt trong giáo án, không gom xuống cuối như khung này.
export const PREVIEW_CHECKPOINT: CheckpointSection = {
  kind: 'checkpoint', id: 'xem-truoc', preview: true, title: 'Trả bài',
  prompt: 'Khi giáo án có bài trả, nút trả bài sẽ xuất hiện ngay tại vị trí được đặt trong bài học.',
}

export function withTeacherPreview(sections: LessonSection[], role: 'learner' | 'teacher'): LessonSection[] {
  if (role !== 'teacher' || sections.some(x => x.kind === 'checkpoint')) return sections
  return [...sections, PREVIEW_CHECKPOINT]
}
