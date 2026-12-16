// Chấm theo tiêu chí (đợt 3) — LOGIC THUẦN: kiểm điểm nhập, tính tổng, định dạng. Máy chủ tính lại và kiểm lại tất cả (lt_grade).
import type { RubricCriterion } from '../lesson/lessonTypes'

export type GradeView = {
  id: string
  submissionEventId: string
  responseEventId: string
  rubric: { id: string; ten: string; diem: number }[]
  scores: Record<string, number>
  total: number
  maxTotal: number
  comment: string
  verdict: 'pass' | 'retry' | null
  createdAt: string
}

/** 8.5 → "8,5" · 10 → "10" (kiểu Việt Nam). */
export const fmtScore = (n: number): string => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace('.', ','))

/** Ô nhập điểm của Thầy: chấp nhận "8,5" và "8.5"; rỗng = chưa chấm. */
export function parseScoreInput(raw: string): number | null {
  const t = raw.trim().replace(',', '.')
  if (!t || !/^\d{1,3}(\.\d{1,2})?$/.test(t)) return null
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

export type ScoreCheck =
  | { state: 'none' }                                      // chưa nhập ô nào → Thầy nhận xét như cũ
  | { state: 'incomplete'; missing: string[] }
  | { state: 'invalid'; message: string }
  | { state: 'ok'; scores: Record<string, number>; total: number; max: number }

/** Kiểm điểm Thầy nhập cho từng tiêu chí: 0..tối đa, bước 0,5; phải đủ MỌI tiêu chí (hoặc để trống cả bộ). */
export function checkScores(rubric: RubricCriterion[], inputs: Record<string, string>): ScoreCheck {
  const filled = rubric.filter(c => (inputs[c.id] ?? '').trim() !== '')
  if (filled.length === 0) return { state: 'none' }
  const scores: Record<string, number> = {}
  for (const c of filled) {
    const v = parseScoreInput(inputs[c.id])
    if (v === null) return { state: 'invalid', message: `«${c.ten}»: nhập số điểm (ví dụ 3 hoặc 3,5).` }
    if (v > c.diem) return { state: 'invalid', message: `«${c.ten}»: tối đa ${c.diem} điểm.` }
    if ((v * 2) % 1 !== 0) return { state: 'invalid', message: `«${c.ten}»: điểm theo bước 0,5.` }
    scores[c.id] = v
  }
  const missing = rubric.filter(c => !(c.id in scores)).map(c => c.ten)
  if (missing.length) return { state: 'incomplete', missing }
  return { state: 'ok', scores, total: Object.values(scores).reduce((a, b) => a + b, 0), max: rubric.reduce((a, c) => a + c.diem, 0) }
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null)
export function toGrade(v: unknown): GradeView | null {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const rub = (Array.isArray(o.rubric) ? o.rubric : []).map(c => (c && typeof c === 'object' ? c : {}) as Record<string, unknown>)
    .filter(c => typeof c.id === 'string' && typeof c.ten === 'string' && num(c.diem) !== null)
    .map(c => ({ id: c.id as string, ten: c.ten as string, diem: num(c.diem)! }))
  const sc = (o.scores && typeof o.scores === 'object' ? o.scores : {}) as Record<string, unknown>
  const scores: Record<string, number> = {}
  for (const c of rub) { const n = num(sc[c.id]); if (n !== null) scores[c.id] = n }
  const total = num(o.total), max = num(o.max_total)
  if (typeof o.id !== 'string' || typeof o.response_event_id !== 'string' || total === null || max === null || !rub.length) return null
  return {
    id: o.id, submissionEventId: typeof o.submission_event_id === 'string' ? o.submission_event_id : '', responseEventId: o.response_event_id,
    rubric: rub, scores, total, maxTotal: max, comment: typeof o.comment === 'string' ? o.comment : '',
    verdict: o.verdict === 'pass' || o.verdict === 'retry' ? o.verdict : null, createdAt: typeof o.created_at === 'string' ? o.created_at : '',
  }
}
