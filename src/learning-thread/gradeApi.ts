// Chấm theo tiêu chí: lt_grade (Thầy) / lt_grades (chính chủ + Thầy). Mọi tính toán và quyền ở máy chủ.
import type { ResourceRef } from '../class-social/comments/commentModel'
import { toResourcePayload } from '../class-social/comments/commentModel'
import { mediaParams } from './ltApi'
import { ltErrorText, type Verdict } from './ltModel'
import { toGrade, type GradeView } from './gradeModel'

export type Result<T> = { ok: true; value: T } | { ok: false; message: string }
const db = () => import('../supabase').then(m => m.supabase)
const online = () => (typeof navigator === 'undefined' ? true : navigator.onLine !== false)

export async function gradeAsTeacher(input: {
  threadId: string; scores: Record<string, number>; body: string; verdict: Verdict | null; mediaUrl: string; tagIds: number[]; resources: ResourceRef[]
}): Promise<Result<{ eventId: string; total: number; maxTotal: number }>> {
  const m = mediaParams(input.mediaUrl)
  if (!m.ok) return m
  try {
    const { data, error, status } = await (await db()).rpc('lt_grade', {
      p_thread_id: input.threadId, p_scores: input.scores, p_body: input.body, p_verdict: input.verdict,
      p_tag_ids: input.tagIds, p_resources: toResourcePayload(input.resources), ...m.value,
    })
    if (error || !data || typeof data !== 'object') return { ok: false, message: ltErrorText(error ? { ...error, status } : null, online()) }
    const r = data as { event_id?: unknown; total?: unknown; max_total?: unknown }
    return { ok: true, value: { eventId: String(r.event_id ?? ''), total: Number(r.total), maxTotal: Number(r.max_total) } }
  } catch (e) {
    return { ok: false, message: ltErrorText(e as Error, online()) }
  }
}

/** Kết quả chấm của một cuộc trao đổi. Lỗi / máy chủ chưa có hàm → rỗng (trang vẫn đọc được chữ). */
export async function fetchGrades(threadId: string): Promise<GradeView[]> {
  try {
    const { data, error } = await (await db()).rpc('lt_grades', { p_thread_id: threadId })
    if (error || !Array.isArray(data)) return []
    return data.map(toGrade).filter((g): g is GradeView => !!g)
  } catch { return [] }
}
