// Công cụ quản trị tác phẩm (MBO 01 – M4.2). Mọi thay đổi đi qua RPC `music_*` (máy chủ kiểm quyền + ghi nhật ký).
import type { ProductKind, Rpc } from './works.ts'

type Row = Record<string, unknown>
const str = (v: unknown) => (typeof v === 'string' && v ? v : null)

const MESSAGES: [string, string][] = [
  ['MUSIC_VERSION_CONFLICT', 'Tác phẩm vừa được sửa ở nơi khác. Tải lại trang rồi thử lại.'],
  ['MUSIC_UNDO_CONFLICT', 'Không hoàn tác được: đã có thay đổi mới hơn sau thao tác này.'],
  ['MUSIC_WORK_HAS_ITEMS', 'Tác phẩm còn sản phẩm. Hãy chuyển hoặc gỡ sản phẩm trước.'],
  ['MUSIC_WORK_NOT_ACTIVE', 'Chỉ hợp nhất được hai tác phẩm đang dùng.'],
  ['MUSIC_ALREADY_LINKED', 'Sản phẩm này đã thuộc một tác phẩm.'],
  ['MUSIC_FORBIDDEN', 'Tài khoản này không có quyền quản trị thư viện.'],
  ['MUSIC_NOT_FOUND', 'Không còn tìm thấy mục này. Tải lại trang.'],
]
export function friendlyError(message: string): string {
  return MESSAGES.find(([code]) => message.includes(code))?.[1] ?? `Chưa thực hiện được: ${message}`
}

async function call(rpc: Rpc, fn: string, args: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await rpc(fn, args)
  if (error) throw new Error(error.message)
  return data
}

export async function musicCaps(rpc: Rpc): Promise<{ manage: boolean; publish: boolean }> {
  const data = await call(rpc, 'my_music_caps', {}) as Row | null
  return { manage: data?.manage === true, publish: data?.publish === true }
}

// ── Phiên bản MusicXML ──
export type XmlVersion = { id: string; number: number; note: string | null; current: boolean }
export async function listXmlVersions(rpc: Rpc, musicxmlId: string): Promise<XmlVersion[]> {
  const data = await call(rpc, 'music_xml_version_list', { p_musicxml_id: musicxmlId })
  return (Array.isArray(data) ? data as Row[] : []).map(r => ({ id: String(r.version_id), number: Number(r.version_number), note: str(r.note), current: r.is_current === true }))
    .sort((a, b) => b.number - a.number)
}
/** `baseId` = phiên bản người dùng đang nhìn: người khác vừa đổi thì máy chủ từ chối, không ghi đè. */
export async function publishXml(rpc: Rpc, musicxmlId: string, baseId: string, xml: string, note: string): Promise<{ number: number; created: boolean }> {
  const data = await call(rpc, 'music_xml_publish', { p_musicxml_id: musicxmlId, p_base_version_id: baseId, p_musicxml_text: xml, p_note: note.trim() || null }) as Row
  return { number: Number(data.version_number), created: data.created === true }
}
export const useXmlVersion = (rpc: Rpc, musicxmlId: string, versionId: string, expected: string) =>
  call(rpc, 'music_xml_set_current', { p_musicxml_id: musicxmlId, p_version_id: versionId, p_expected_current: expected })

export type WorkFields = { title: string; composer: string; otherTitles: string[]; isTest: boolean }
const fields = (f: WorkFields) => ({ p_title: f.title.trim(), p_composer: f.composer.trim() || null,
  p_other_titles: f.otherTitles.map(t => t.trim()).filter(Boolean), p_is_test: f.isTest })

export async function createWork(rpc: Rpc, f: WorkFields): Promise<{ workId: string; batch: number }> {
  const data = await call(rpc, 'music_work_create', fields(f)) as Row
  return { workId: String(data.work_id), batch: Number(data.batch) }
}
export const updateWork = (rpc: Rpc, workId: string, revision: number, f: WorkFields, archived = false) =>
  call(rpc, 'music_work_update', { p_work_id: workId, p_revision: revision, ...fields(f), p_archived: archived })

export type ProductRef = { kind: ProductKind; id: string }
export const linkProduct = (rpc: Rpc, workId: string, p: ProductRef) => call(rpc, 'music_link', { p_work_id: workId, p_kind: p.kind, p_product_id: p.id })
export const moveProduct = (rpc: Rpc, p: ProductRef, workId: string) => call(rpc, 'music_move', { p_kind: p.kind, p_product_id: p.id, p_work_id: workId })
export const unlinkProduct = (rpc: Rpc, p: ProductRef) => call(rpc, 'music_unlink', { p_kind: p.kind, p_product_id: p.id })
export const mergeWorks = (rpc: Rpc, source: string, target: string) => call(rpc, 'music_merge', { p_source: source, p_target: target })
export const undoBatch = (rpc: Rpc, batch: number) => call(rpc, 'music_undo', { p_batch: batch })
export const decidePair = (rpc: Rpc, a: ProductRef, b: ProductRef, decision: 'different' | 'unsure') =>
  call(rpc, 'music_decide', { p_a_kind: a.kind, p_a_id: a.id, p_b_kind: b.kind, p_b_id: b.id, p_decision: decision })

/** Tách = tạo tác phẩm mới rồi chuyển sản phẩm sang. Không chuyển được cái nào thì gỡ luôn tác phẩm vừa tạo. */
export async function splitWork(rpc: Rpc, f: WorkFields, products: ProductRef[]): Promise<{ workId: string; moved: number; error?: string }> {
  const created = await createWork(rpc, f)
  let moved = 0
  try {
    for (const p of products) { await moveProduct(rpc, p, created.workId); moved += 1 }
  } catch (e) {
    if (!moved) { await undoBatch(rpc, created.batch).catch(() => undefined); throw e }
    return { workId: created.workId, moved, error: friendlyError((e as Error).message) }
  }
  return { workId: created.workId, moved }
}

/** Sản phẩm chờ xếp → tác phẩm mới của riêng nó. Gắn không được thì hoàn tác việc tạo, không để tác phẩm rỗng. */
export async function createAndLink(rpc: Rpc, f: WorkFields, product: ProductRef): Promise<string> {
  const created = await createWork(rpc, f)
  try { await linkProduct(rpc, created.workId, product) }
  catch (e) { await undoBatch(rpc, created.batch).catch(() => undefined); throw e }
  return created.workId
}

// ── Hàng chờ và gợi ý ──
export type Unlinked = ProductRef & { title: string; composer: string | null }
export async function listUnlinked(rpc: Rpc): Promise<Unlinked[]> {
  const data = await call(rpc, 'music_unlinked', {})
  return (Array.isArray(data) ? data as Row[] : []).map(r => ({ kind: r.kind as ProductKind, id: String(r.id), title: String(r.title), composer: str(r.composer) }))
}

export type Suggestion = { category: string; a: ProductRef & { title: string; composer: string | null; workId: string | null }; b: Suggestion['a'] }
export const CATEGORY_LABELS: Record<string, string> = {
  same_content: 'Cùng nội dung', same_work: 'Có thể cùng tác phẩm', new_version: 'Có thể là phiên bản của nhau',
  insufficient: 'Thiếu thông tin để kết luận', same_title_different_work: 'Trùng tên, khác tác giả',
}
export async function listSuggestions(rpc: Rpc): Promise<Suggestion[]> {
  const data = await call(rpc, 'music_suggestions', {}) as { pairs?: Row[] } | null
  const side = (r: Row, x: 'a' | 'b') => ({ kind: r[`${x}_kind`] as ProductKind, id: String(r[`${x}_id`]), title: String(r[`${x}_title`]), composer: str(r[`${x}_composer`]), workId: str(r[`${x}_work`]) })
  return (data?.pairs ?? []).map(r => ({ category: String(r.category), a: side(r, 'a'), b: side(r, 'b') }))
}

// ── Lịch sử ──
export type HistoryEntry = { batch: number; at: string; lines: string[]; canUndo: boolean; setup: boolean }
type Event = { batch: number; at: string; entity: string; op: string; before: Row | null; after: Row | null }

const productId = (row: Row) => String(row.musicxml_id ?? row.chord_sheet_id ?? row.nhipphach_score_id ?? '')
const productKind = (row: Row) => row.musicxml_id ? 'bản nhạc' : row.chord_sheet_id ? 'hợp âm' : 'bài Nhịp Phách'

/**
 * Gom sự kiện theo đợt, mới nhất trước. `music_undo` hoàn tác CẢ ĐỢT trên toàn thư viện; đợt vừa tạo tác phẩm vừa liên kết
 * sản phẩm là đợt thiết lập hàng loạt (giao diện này không bao giờ tạo đợt như vậy) → không cho hoàn tác từ đây.
 */
export function historyEntries(events: Event[], workId: string, names: Record<string, string>): HistoryEntry[] {
  const batches = new Map<number, Event[]>()
  for (const e of events) batches.set(e.batch, [...(batches.get(e.batch) ?? []), e])
  return [...batches.entries()].sort((a, b) => b[0] - a[0]).map(([batch, list]) => {
    const setup = list.some(e => e.entity === 'work' && e.op === 'INSERT') && list.some(e => e.entity === 'item' && e.op === 'INSERT')
    const lines = list.flatMap(e => {
      const row = (e.after ?? e.before)!
      if (e.entity === 'work') {
        if (e.op === 'INSERT') return [`Tạo tác phẩm “${row.title}”`]
        if (e.after?.status === 'merged') return ['Hợp nhất vào tác phẩm khác']
        if (e.after?.status === 'archived') return ['Lưu trữ tác phẩm']
        const changed = [e.before?.title !== e.after?.title && `tên “${e.before?.title}” → “${e.after?.title}”`,
          e.before?.composer !== e.after?.composer && `tác giả “${e.before?.composer ?? '—'}” → “${e.after?.composer ?? '—'}”`].filter(Boolean)
        return [changed.length ? `Sửa ${changed.join(', ')}` : 'Sửa thông tin tác phẩm']
      }
      if (e.entity !== 'item') return []
      const name = `${productKind(row)}${names[productId(row)] ? ` “${names[productId(row)]}”` : ''}`
      if (e.op === 'INSERT') return [`Thêm ${name}`]
      if (e.op === 'DELETE') return [`Gỡ ${name}`]
      return [e.after?.work_id === workId ? `Nhận ${name} từ tác phẩm khác` : `Chuyển ${name} sang tác phẩm khác`]
    })
    return { batch, at: list[0].at, lines, setup, canUndo: !setup && lines.length > 0 }
  })
}

export async function workHistory(rpc: Rpc, workId: string, names: Record<string, string>): Promise<HistoryEntry[]> {
  const data = await call(rpc, 'music_history', { p_work_id: workId })
  return historyEntries(Array.isArray(data) ? data as Event[] : [], workId, names)
}
