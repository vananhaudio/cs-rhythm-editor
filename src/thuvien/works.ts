// Thư viện theo TÁC PHẨM (MBO 01 – M4.1). Chỉ đọc. Mọi quyền do RPC `music_*` quyết ở máy chủ: client chỉ hiển thị
// đúng những gì máy chủ trả (sản phẩm bị giới hạn không xuất hiện, kể cả trong số đếm).
export type ProductKind = 'musicxml' | 'chord_sheet' | 'nhipphach'
/** 'arrangement' (Bản phối): mục đã có chỗ, dữ liệu chưa có — chưa nối Music Composer/TeamLab. */
export type KindFilter = 'all' | ProductKind | 'arrangement'

export type WorkRow = { workId: string; title: string; composer: string | null; musicxml: number; chord: number; working: number; arrangement?: number }
export type WorkProduct = {
  kind: ProductKind; id: string; title: string; composer: string | null; bandId: string | null
  currentVersionId: string | null; archived: boolean; hidden: boolean
}
export type WorkDetail = { workId: string; title: string; composer: string | null; otherTitles: string[]; revision: number; isTest: boolean; products: WorkProduct[] }
export type VersionInfo = { number: number | null; total: number | null }

export type Rpc = (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>
type Row = Record<string, unknown>

export const WORKS_PAGE_LIMIT = 200
export const KIND_LABELS: Record<ProductKind, string> = { musicxml: 'Bản nhạc MusicXML', chord_sheet: 'Hợp âm', nhipphach: 'Nhịp Phách' }
export const KIND_ORDER: readonly ProductKind[] = ['musicxml', 'chord_sheet', 'nhipphach']
export const FILTERS: readonly { id: KindFilter; label: string }[] = [
  { id: 'all', label: 'Tất cả' }, { id: 'musicxml', label: 'Bản nhạc' }, { id: 'chord_sheet', label: 'Hợp âm' }, { id: 'nhipphach', label: 'Nhịp Phách' }, { id: 'arrangement', label: 'Bản phối' },
]

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value : null)
const count = (value: unknown) => Number(value) || 0

export function countOf(row: WorkRow, kind: ProductKind | 'arrangement'): number {
  return kind === 'musicxml' ? row.musicxml : kind === 'chord_sheet' ? row.chord : kind === 'nhipphach' ? row.working : row.arrangement ?? 0
}

export function filterWorks(rows: WorkRow[], filter: KindFilter): WorkRow[] {
  return filter === 'all' ? rows : rows.filter(row => countOf(row, filter) > 0)
}

/** "2 bản nhạc · 1 hợp âm" */
export function summaryOf(row: WorkRow): string {
  return [row.musicxml && `${row.musicxml} bản nhạc`, row.chord && `${row.chord} hợp âm`, row.working && `${row.working} Nhịp Phách`, row.arrangement && `${row.arrangement} bản phối`]
    .filter(Boolean).join(' · ') || 'Chưa có sản phẩm'
}

export function groupProducts(products: WorkProduct[]): { kind: ProductKind; items: WorkProduct[] }[] {
  return KIND_ORDER.map(kind => ({ kind, items: products.filter(p => p.kind === kind) })).filter(group => group.items.length)
}

export async function searchWorks(rpc: Rpc, query: string): Promise<{ total: number; rows: WorkRow[] }> {
  const { data, error } = await rpc('music_work_search', { p_query: query.trim(), p_limit: WORKS_PAGE_LIMIT })
  if (error) throw new Error(error.message)
  const body = (data ?? {}) as { total?: unknown; items?: Row[] }
  return {
    total: count(body.total),
    rows: (body.items ?? []).map(r => ({ workId: String(r.work_id), title: String(r.title), composer: text(r.composer),
      musicxml: count(r.musicxml), chord: count(r.chord_sheet), working: count(r.working) })),
  }
}

export async function getWork(rpc: Rpc, workId: string): Promise<WorkDetail> {
  const { data, error } = await rpc('music_work_get', { p_work_id: workId })
  if (error) throw new Error(error.message)
  const w = data as Row
  return {
    workId: String(w.work_id), title: String(w.title), composer: text(w.composer),
    otherTitles: Array.isArray(w.other_titles) ? w.other_titles.map(String) : [],
    revision: count(w.revision), isTest: w.is_test === true,
    products: (Array.isArray(w.products) ? w.products as Row[] : []).map(p => ({
      kind: p.kind as ProductKind, id: String(p.id), title: String(p.title), composer: text(p.composer), bandId: text(p.band_id),
      currentVersionId: text(p.current_version_id), archived: p.archived === true, hidden: p.hidden === true,
    })),
  }
}

export async function xmlVersionInfo(rpc: Rpc, musicxmlId: string): Promise<VersionInfo> {
  const { data, error } = await rpc('music_xml_version_list', { p_musicxml_id: musicxmlId })
  if (error) throw new Error(error.message)
  const list = Array.isArray(data) ? data as Row[] : []
  return { number: count(list.find(v => v.is_current === true)?.version_number) || null, total: list.length || null }
}

export function versionLabel(info: VersionInfo | undefined): string | null {
  if (!info?.number) return null
  return info.total && info.total > 1 ? `Phiên bản ${info.number} (có ${info.total} phiên bản)` : `Phiên bản ${info.number}`
}

// ── Cờ tính năng ──
/**
 * Bản xem trước bật bằng biến build; production bật bằng `edu_tools.music_library.config.works_ui = true`.
 * KHÔNG dùng `enabled`: cổng học viên liệt kê mọi công cụ `enabled` và sẽ hiện một ô không có đường dẫn.
 */
export function worksEnabled(previewSetting: string | undefined, toolRow: { config?: unknown } | null | undefined): boolean {
  return previewSetting === '1' || (toolRow?.config as { works_ui?: unknown } | null | undefined)?.works_ui === true
}
