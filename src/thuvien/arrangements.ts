// Bản phối của tác phẩm (MBO 02). Chỉ đọc trên web; soạn và lưu ở Music Composer. Quyền do RPC `music_arr_*` quyết.
import type { Rpc } from './works.ts'

export type ArrVersion = { id: string; number: number; parentNumber: number | null; source: string | null; createdAt: string }
export type Arrangement = { id: string; name: string; versions: ArrVersion[] }
/** 'off' = thư viện chưa chạy migration `music_arrangement_v1` → giao diện giữ như trước. */
export type ArrState = { status: 'off' } | { status: 'ready'; items: Arrangement[] }

/** Music Composer chạy trên máy của người soạn, nên chỉ nhận địa chỉ nội bộ (cấu hình sai không dẫn ra ngoài). */
export const COMPOSER_URL = 'http://127.0.0.1:4640'
export function composerUrlOf(value: unknown): string {
  return typeof value === 'string' && /^http:\/\/(127\.0\.0\.1|localhost):\d{2,5}\/?$/.test(value) ? value.replace(/\/$/, '') : COMPOSER_URL
}
export const openLink = (base: string, versionId: string) => `${base}/?mo=${encodeURIComponent(versionId)}`

const missing = (message: string) => /Could not find the function|PGRST202/.test(message)
type Row = Record<string, unknown>

export async function listArrangements(rpc: Rpc, workId: string): Promise<ArrState> {
  const { data, error } = await rpc('music_arr_list', { p_work_id: workId })
  if (error) { if (missing(error.message)) return { status: 'off' }; throw new Error(error.message) }
  const items = (Array.isArray(data) ? data as Row[] : []).filter(a => a.archived !== true).map(a => {
    const versions = Array.isArray(a.versions) ? a.versions as Row[] : []
    const numberOf = new Map(versions.map(v => [String(v.id), Number(v.number)]))
    return { id: String(a.id), name: String(a.name), versions: versions.map(v => ({
      id: String(v.id), number: Number(v.number), parentNumber: numberOf.get(String(v.parent_id)) ?? null,
      source: v.source_title ? `${String(v.source_title)} (bản ${Number(v.source_version_number)})` : null, createdAt: String(v.created_at),
    })).sort((x, y) => y.number - x.number) }
  })
  return { status: 'ready', items }
}

/** Số bản phối theo tác phẩm cho bộ lọc; chưa bật/không có quyền → rỗng. */
export async function arrangementCounts(rpc: Rpc): Promise<Record<string, number>> {
  const { data, error } = await rpc('music_arr_counts', {})
  if (error || !data || typeof data !== 'object' || Array.isArray(data)) return {}
  return Object.fromEntries(Object.entries(data as Row).map(([id, n]) => [id, Number(n) || 0]))
}
