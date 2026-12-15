// Câu KIỂM TRA tự chấm, LÀM LẠI KHÔNG GIỚI HẠN (db/exam_attempts_v1_setup.sql). Server chấm + lưu MỖI lượt theo tài khoản; client chỉ gửi toạ độ + lựa chọn.
// Không bao giờ có đáp án ở client. Lỗi mạng KHÔNG làm mất/tạo thừa lượt: mỗi lần nộp mang một requestId; server ghi và trả kết quả trong một giao dịch,
// nộp lại CÙNG requestId trả đúng lượt đã lưu. Điểm hiện tại = lượt gần nhất.
import { ltErrorText } from '../learning-thread/ltModel'

export type Result<T> = { ok: true; value: T } | { ok: false; message: string; /** KHÔNG rõ máy chủ đã nhận chưa (mạng đứt/hết giờ/5xx) → phải đối chiếu lại trước khi cho chọn lại */ unsure?: boolean }

const db = () => import('../supabase').then(m => m.supabase)

export interface ExamItem {
  checkpointId: string
  correct: boolean
  score: number
  maxScore: number
  attemptNo: number
  choices: string[]
  answeredAt: string | null
  /** mã của lần nộp tạo ra lượt này — đối chiếu sau lỗi mạng: lượt gần nhất có requestId trùng mã đang nộp = máy chủ ĐÃ nhận */
  requestId: string | null
}
export interface ExamState { items: ExamItem[]; total: number; maxTotal: number }
/** Một lượt làm (mọi lượt đều được giữ). */
export interface ExamAttemptRow { attemptNo: number; choices: string[]; correct: boolean; score: number; maxScore: number; answeredAt: string | null }
/** Kết quả một câu của một học sinh = lượt GẦN NHẤT, kèm lịch sử mọi lượt (mới → cũ). */
export interface ExamResultItem {
  checkpointId: string; correct: boolean; score: number; maxScore: number; attemptNo: number; answeredAt: string | null
  options: { id: string; text: string }[]; attempts: ExamAttemptRow[]
}
export interface ExamResultRow { learnerId: string; name: string; total: number; maxTotal: number; items: ExamResultItem[] }

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : 0)
const str = (v: unknown): string | null => (typeof v === 'string' ? v : null)

export function toExamItem(raw: unknown, fallbackId = ''): ExamItem | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const id = str(r.checkpoint_id) ?? fallbackId
  if (!id) return null
  return {
    checkpointId: id, correct: r.correct === true, score: num(r.score), maxScore: num(r.max_score), attemptNo: Math.max(1, Math.trunc(num(r.attempt_no)) || 1),
    choices: Array.isArray(r.choices) ? r.choices.filter((x): x is string => typeof x === 'string') : [], answeredAt: str(r.answered_at), requestId: str(r.request_id),
  }
}

export function toExamState(raw: unknown): ExamState {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const items = (Array.isArray(r.items) ? r.items : []).map(i => toExamItem(i)).filter((x): x is ExamItem => !!x)
  return { items, total: num(r.total), maxTotal: num(r.max_total) }
}

const strArr = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

function toAttempt(raw: unknown): ExamAttemptRow | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  return { attemptNo: Math.max(1, Math.trunc(num(r.attempt_no)) || 1), choices: strArr(r.choices), correct: r.correct === true, score: num(r.score), maxScore: num(r.max_score),
           answeredAt: str(r.answered_at) }
}

function toResultItem(raw: unknown): ExamResultItem | null {
  const base = toExamItem(raw)
  if (!base) return null
  const r = raw as Record<string, unknown>
  const options = (Array.isArray(r.options) ? r.options : []).flatMap((o): { id: string; text: string }[] => {
    const x = o as Record<string, unknown> | null
    return x && typeof x.id === 'string' ? [{ id: x.id, text: typeof x.text === 'string' ? x.text : x.id }] : []
  })
  const attempts = (Array.isArray(r.attempts) ? r.attempts : []).map(toAttempt).filter((a): a is ExamAttemptRow => !!a)
  const { choices: _c, ...rest } = base
  return { ...rest, options, attempts }
}

export function toExamResults(raw: unknown): ExamResultRow[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((x): ExamResultRow[] => {
    if (!x || typeof x !== 'object') return []
    const r = x as Record<string, unknown>
    const id = str(r.learner_id)
    if (!id) return []
    const items = (Array.isArray(r.items) ? r.items : []).map(toResultItem).filter((v): v is ExamResultItem => !!v)
    return [{ learnerId: id, name: str(r.name) ?? 'Học viên', total: num(r.total), maxTotal: num(r.max_total), items }]
  })
}

/** Lỗi mà server CHẮC CHẮN đã từ chối trước khi ghi (mã LT_* hoặc 4xx) → không tốn lượt. Còn lại (mạng/5xx/hết giờ) → không chắc. */
export function isUnsure(err: { message?: string; code?: string; status?: number } | null | undefined): boolean {
  if (!err) return true
  if (/LT_[A-Z_]+/.test(err.message ?? '')) return false
  if (typeof err.status === 'number' && err.status >= 400 && err.status < 500 && err.status !== 408 && err.status !== 429) return false
  return true
}

const fail = <T>(err: { message?: string; code?: string; status?: number } | null): Result<T> => {
  const online = typeof navigator === 'undefined' ? true : navigator.onLine !== false
  return { ok: false, message: ltErrorText(err, online), unsure: isUnsure(err) }
}

/** Chấm + lưu MỘT câu. Gọi lại (mạng đứt, bấm đúp) trả đúng kết quả đã lưu, không chấm lại. */
export async function answerExam(input: { classId: string; sessionNo: number; checkpointId: string; choices: string[]; requestId: string }): Promise<Result<ExamItem & { already: boolean }>> {
  try {
    const { data, error, status } = await (await db()).rpc('lt_answer_exam', {
      p_class: input.classId, p_session_no: input.sessionNo, p_checkpoint_id: input.checkpointId, p_choices: input.choices, p_request_id: input.requestId,
    })
    if (error || !data) return fail(error ? { ...error, status } : null)
    const item = toExamItem({ ...(data as object), checkpoint_id: input.checkpointId }, input.checkpointId)
    return item ? { ok: true, value: { ...item, already: (data as { already_answered?: unknown }).already_answered === true } } : fail(null)
  } catch (e) {
    return fail(e as Error)
  }
}

/** Kết quả CỦA CHÍNH MÌNH trong một buổi (lưu ở máy chủ → đổi máy vẫn thấy). */
export async function fetchExamState(classId: string, sessionNo: number): Promise<Result<ExamState>> {
  try {
    const { data, error, status } = await (await db()).rpc('lt_exam_state', { p_class: classId, p_session_no: sessionNo })
    if (error) return fail({ ...error, status })
    return { ok: true, value: toExamState(data) }
  } catch (e) {
    return fail(e as Error)
  }
}

/** THẦY: kết quả cả lớp trong một buổi. */
export async function fetchExamResults(classId: string, sessionNo: number): Promise<Result<ExamResultRow[]>> {
  try {
    const { data, error, status } = await (await db()).rpc('lt_exam_results', { p_class: classId, p_session_no: sessionNo })
    if (error) return fail({ ...error, status })
    return { ok: true, value: toExamResults(data) }
  } catch (e) {
    return fail(e as Error)
  }
}

/** Mã cho MỖI lần nộp (uuid v4). Tạo MỘT lần khi học sinh bắt đầu lượt làm và dùng lại khi nộp lại sau lỗi mạng. */
export function newRequestId(): string {
  const c = (globalThis as { crypto?: Crypto }).crypto
  if (c && typeof c.randomUUID === 'function') return c.randomUUID()
  const b = new Uint8Array(16)
  if (c && typeof c.getRandomValues === 'function') c.getRandomValues(b); else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256)
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80
  const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}
