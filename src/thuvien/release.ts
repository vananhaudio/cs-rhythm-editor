// MBO 03 — "Cho phép dùng" một phiên bản bản phối. Quyền do RPC `music_release_*` quyết ở máy chủ.
import type { Rpc } from './works.ts'

export type Release = { workId: string; workTitle: string; composer: string | null; arrangementId: string; arrangementName: string; versionId: string; versionNumber: number }
type Row = Record<string, unknown>

/** Máy chủ chưa có chức năng này (chưa chạy migration) hoặc không có quyền → rỗng, giao diện giữ như cũ. */
export async function releaseCatalog(rpc: Rpc): Promise<Release[]> {
  const { data, error } = await rpc('music_release_catalog', { p_band_id: null })
  if (error || !Array.isArray(data)) return []
  return (data as Row[]).map(r => ({
    workId: String(r.work_id), workTitle: String(r.work_title), composer: typeof r.composer === 'string' ? r.composer : null,
    arrangementId: String(r.arrangement_id), arrangementName: String(r.arrangement_name), versionId: String(r.version_id), versionNumber: Number(r.version_number),
  }))
}

/** null = máy chủ chưa có chức năng (ẩn nút); '' = chưa cho phép bản nào. */
export async function releasedVersion(rpc: Rpc, arrangementId: string): Promise<string | null> {
  const { data, error } = await rpc('music_release_state', { p_arrangement_id: arrangementId })
  if (error) return null
  return String((data as Row | null)?.version_id ?? '')
}

export async function setRelease(rpc: Rpc, arrangementId: string, versionId: string | null): Promise<void> {
  const { error } = await rpc('music_release_set', { p_arrangement_id: arrangementId, p_version_id: versionId })
  if (error) throw new Error(error.message)
}
