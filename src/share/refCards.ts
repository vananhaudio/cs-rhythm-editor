// Class Universal Share — dựng CARD của tin share từ object GỐC, theo LOẠI tham chiếu. Chat chỉ lưu tham chiếu; ở đây đọc object theo LÔ
// (một truy vấn mỗi loại mỗi nhịp, không N+1) qua RLS hiện có của chính object — KHÔNG RPC share nào được dùng để lách quyền.
// Không đọc được (đã xoá / không có quyền / dữ liệu hỏng) → null = "Nội dung này không còn khả dụng" (không phân biệt lý do).
// Card dùng lại ToolShareView + describeToolShare của Tool Share. supabase nạp ĐỘNG: component lá test được trên Node.
import { useEffect, useSyncExternalStore } from 'react'
import { BookOpen, GraduationCap, MessageCircleQuestion } from 'lucide-react'
import { describeToolShare, type ToolShareView } from '../class-social/toolshare/registry'
import { classPath, sessionPath } from '../class-social/resolveMeRoute'
import { shareNoteHref } from './shareNoteLink'
import { refId, type ShareRef, type ShareRefType } from './shareRef'
import { diag, shortId } from '../lib/diagLog'

export const UNAVAILABLE_TEXT = 'Nội dung này không còn khả dụng'

// ── Artifact (BMS | Nhịp & Phách) ────────────────────────────────────────────
/** Hàng đọc từ tool_artifacts: chỉ các trường cần cho card — KHÔNG kéo lời bài hát / MusicXML */
export type ArtifactCardRow = {
  id: string; tool: string; kind: string; title: string | null
  video_id?: string | null; bpm?: string | number | null; ts?: string | number | null; chords?: unknown
  meter?: string | null; level?: string | null
}
export const ARTIFACT_CARD_SELECT = 'id,tool,kind,title,video_id:data->>video_id,bpm:data->fit->>bpm,ts:data->>time_signature,chords:data->chords,meter:data->>meter,level:data->settings->>countingLevel'

/** Hàng artifact → view card (THUẦN) theo tool. Tool/kind lạ hoặc dữ liệu không qua kiểm registry → null. */
export function artifactCardView(row: ArtifactCardRow | null | undefined): ToolShareView | null {
  if (!row) return null
  if (row.tool === 'bms' && row.kind === 'song') {
    const bpm = Math.round(Number(row.bpm)), beats = Number(row.ts)
    const names = new Set<string>()
    if (Array.isArray(row.chords)) for (const c of row.chords) { const n = (c as { name?: unknown })?.name; if (typeof n === 'string' && n) names.add(n) }
    return describeToolShare({
      v: 1, tool: 'bms', kind: 'song', artifact_id: row.id, title: row.title ?? '', video_id: row.video_id ?? '',
      bpm: Number.isFinite(bpm) ? bpm : null, beats_per_bar: Number.isFinite(beats) ? beats : null, chord_count: names.size,
    })
  }
  if (row.tool === 'nhipphach' && row.kind === 'score') {
    return describeToolShare({ v: 1, tool: 'nhipphach', kind: 'score', artifact_id: row.id, title: row.title ?? '', meter: row.meter ?? null, counting_level: row.level ?? '' })
  }
  return null
}
/** Tương thích Chat V1b */
export const bmsCardView = artifactCardView
export type BmsArtifactCardRow = ArtifactCardRow

// ── Lớp học / Buổi học: tham chiếu thuần; metadata công khai (tên lớp, số buổi) — nội dung do trang đích + RLS quyết ──
export type ClassCardRow = { id: string; name: string | null; code?: string | null }
export type SessionCardRow = { id: string; class_id: string; session_number: number | string | null; title: string | null; event_type: string | null }

export function classCardView(row: ClassCardRow | null | undefined): ToolShareView | null {
  const name = (row?.name ?? '').trim()
  if (!row || !name || name.length > 200) return null
  return {
    tool: 'class', toolLabel: 'Lớp học', icon: GraduationCap, kindLabel: 'Lớp', headline: name, detail: row.code?.trim() || null,
    thumbnail: null, note: null, action: { label: 'Mở lớp', href: classPath(row.id) },
  }
}

export function sessionCardView(row: SessionCardRow | null | undefined, className: string | null | undefined): ToolShareView | null {
  const n = Number(row?.session_number)
  if (!row || row.event_type !== 'lesson' || !Number.isInteger(n) || n < 0 || n > 9999) return null
  const cname = (className ?? '').trim()
  const title = (row.title ?? '').trim()
  return {
    tool: 'class_session', toolLabel: 'Buổi học', icon: BookOpen, kindLabel: cname || 'Lớp học', headline: title || `Buổi ${n}`,
    detail: title ? `Buổi ${n}` : null, thumbnail: null, note: null, action: { label: 'Mở buổi học', href: sessionPath(row.class_id, n) },
  }
}

// ── Hợp âm (Play Scroll): metadata công khai của bản approved qua RPC chord_share_card (không kéo lời/hợp âm) ──
export type ChordCardRow = { version_id: string; title: string | null; composer?: string | null; meter?: unknown; bpm?: number | null }
export function chordCardView(row: ChordCardRow | null | undefined): ToolShareView | null {
  if (!row) return null
  return describeToolShare({ v: 1, tool: 'chord_sheet', kind: 'chord_sheet', version_id: row.version_id, title: row.title ?? '', composer: row.composer ?? '', meter: row.meter ?? null, bpm: row.bpm ?? null })
}

// ── Khoanh ô nhịp (Share Note V1): lời nhắn + buổi + dải ô qua RPC share_note_card (quyền THẤY) — mở bản nhạc do trang Buổi + RPC open quyết ──
export type ShareNoteCardView = { id: string; note: string; class_id: string; session_no: number | string | null; anchor_kind?: string | null; bar_from: number | string | null; bar_to: number | string | null }
export function shareNoteCardView(row: ShareNoteCardView | null | undefined): ToolShareView | null {
  const n = Number(row?.session_no), a = Number(row?.bar_from), b = Number(row?.bar_to)
  const note = (row?.note ?? '').trim()
  if (row?.anchor_kind === 'region') {   // V3: vùng khoanh hỗn hợp — thẻ tham chiếu
    if (!note || note.length > 500 || !Number.isInteger(n) || n < 0) return null
    return {
      tool: 'share_note', toolLabel: 'Giáo trình', icon: MessageCircleQuestion, kindLabel: `Buổi ${n}`, headline: note,
      detail: 'Vùng khoanh trong giáo trình', thumbnail: null, note: null,
      action: { label: 'Mở vùng khoanh', href: shareNoteHref(row.class_id, n, row.id) },
    }
  }
  if (row?.anchor_kind === 'text') {   // V2: vùng văn bản — thẻ tham chiếu (Chat chưa dựng khung)
    if (!note || note.length > 500 || !Number.isInteger(n) || n < 0) return null
    return {
      tool: 'share_note', toolLabel: 'Giáo trình', icon: MessageCircleQuestion, kindLabel: `Buổi ${n}`, headline: note,
      detail: 'Đoạn văn bản', thumbnail: null, note: null,
      action: { label: 'Mở trong giáo trình', href: shareNoteHref(row.class_id, n, row.id) },
    }
  }
  if (!row || !note || note.length > 500 || !Number.isInteger(n) || n < 0 || !Number.isInteger(a) || !Number.isInteger(b) || a < 1 || b < a) return null
  return {
    tool: 'share_note', toolLabel: 'Bản nhạc', icon: MessageCircleQuestion, kindLabel: `Buổi ${n}`, headline: note,
    detail: a === b ? `Ô ${a}` : `Ô ${a}–${b}`, thumbnail: null, note: null,
    action: { label: 'Mở trong giáo trình', href: shareNoteHref(row.class_id, n, row.id) },
  }
}

// ── Resolver theo loại: keys[] → Map<key, view | null>. Lỗi mạng ném ra (KHÔNG coi là "đã xoá") ───────────────
type Resolver = (keys: string[]) => Promise<Map<string, ToolShareView | null>>
type Db = { from: (t: string) => { select: (c: string) => { in: (col: string, v: string[]) => PromiseLike<{ data: unknown[] | null; error: { code?: string; message?: string } | null }> } } }
const db = async (): Promise<Db> => (await import('../supabase')).supabase as unknown as Db

async function fetchRows<T>(table: string, cols: string, ids: string[]): Promise<T[]> {
  const out: T[] = []
  for (let i = 0; i < ids.length; i += 50) {
    const { data, error } = await (await db()).from(table).select(cols).in('id', ids.slice(i, i + 50))
    if (error) { if (import.meta.env.DEV) console.warn('[share] card', table, error.code, error.message); throw new Error(error.message ?? 'card') }
    out.push(...((data ?? []) as T[]))
  }
  return out
}

export const REF_RESOLVERS: Record<ShareRefType, Resolver> = {
  tool_artifact: async keys => {
    const m = new Map<string, ToolShareView | null>(keys.map(k => [k, null]))
    for (const r of await fetchRows<ArtifactCardRow>('tool_artifacts', ARTIFACT_CARD_SELECT, keys)) m.set(r.id.toLowerCase(), artifactCardView(r))
    return m
  },
  class: async keys => {
    const m = new Map<string, ToolShareView | null>(keys.map(k => [k, null]))
    for (const r of await fetchRows<ClassCardRow>('class_schedule', 'id,name,code', keys)) m.set(r.id.toLowerCase(), classCardView(r))
    return m
  },
  chord_sheet: async keys => {
    const m = new Map<string, ToolShareView | null>(keys.map(k => [k, null]))
    const { fetchChordCards } = await import('./chordShareApi')
    for (let i = 0; i < keys.length; i += 50) {
      for (const r of await fetchChordCards(keys.slice(i, i + 50))) m.set(r.version_id.toLowerCase(), chordCardView(r))
    }
    return m
  },
  share_note: async keys => {
    const m = new Map<string, ToolShareView | null>(keys.map(k => [k, null]))
    const { fetchShareNoteCards } = await import('./shareNoteApi')
    for (let i = 0; i < keys.length; i += 50) {
      for (const r of await fetchShareNoteCards(keys.slice(i, i + 50))) m.set(r.id.toLowerCase(), shareNoteCardView(r))
    }
    return m
  },
  class_session: async keys => {
    const m = new Map<string, ToolShareView | null>(keys.map(k => [k, null]))
    const rows = await fetchRows<SessionCardRow>('class_sessions', 'id,class_id,session_number,title,event_type', keys)
    const names = new Map<string, string>()
    for (const c of await fetchRows<ClassCardRow>('class_schedule', 'id,name', [...new Set(rows.map(r => r.class_id))])) names.set(c.id.toLowerCase(), c.name ?? '')
    for (const r of rows) m.set(r.id.toLowerCase(), sessionCardView(r, names.get(r.class_id.toLowerCase())))
    return m
  },
}

// ── Cache ngắn + gom lô (card luôn phản ánh object hiện tại; mở lại hội thoại sau 60 s thì đọc mới) ──
const TTL_MS = 60_000
const MAX_TRIES = 4
const BACKOFF_MS = [1500, 5000, 15000]
const tries = new Map<string, number>()
const waitUntil = new Map<string, number>()
type Entry = { at: number; view: ToolShareView | null }
const cache = new Map<string, Entry>()
const pending = new Map<string, ShareRef>()
const listeners = new Set<() => void>()
let timer: ReturnType<typeof setTimeout> | null = null
let version = 0

async function flush() {
  timer = null
  const batch = [...pending.values()]; pending.clear()
  const byType = new Map<ShareRefType, string[]>()
  for (const r of batch) byType.set(r.type, [...(byType.get(r.type) ?? []), r.key])
  await Promise.all([...byType].map(async ([type, keys]) => {
    try {
      const got = await REF_RESOLVERS[type](keys)
      for (const k of keys) {
        const view = got.get(k) ?? null
        cache.set(refId({ type, key: k }), { at: Date.now(), view })
        diag('card', { type, ref: shortId(k), r: view ? 'view' : 'null' })   // null = server không trả dòng (không thấy được / đã xoá / dữ liệu lệch)
      }
      for (const k of keys) { tries.delete(refId({ type, key: k })); waitUntil.delete(refId({ type, key: k })) }
    } catch (e) {
      diag('card.fail', { type, n: keys.length, err: e instanceof Error ? e.message : 'unknown' })
      // Lỗi mạng/quyền tạm thời: KHÔNG ghi cache (không coi là "đã xoá"). Thử lại có GIÃN CÁCH (trước đây: thử lại ngay lập tức, vô hạn —
      // vòng lặp dồn yêu cầu, thẻ kẹt ở khung chờ). Hết lượt → trạng thái 'failed' có nút "Thử lại" thay vì chờ mãi.
      for (const k of keys) {
        const id = refId({ type, key: k })
        const n = (tries.get(id) ?? 0) + 1
        tries.set(id, n)
        if (n >= MAX_TRIES) diag('card.giveup', { type, ref: shortId(k) })
        if (n < MAX_TRIES) {
          const wait = BACKOFF_MS[n - 1] ?? BACKOFF_MS[BACKOFF_MS.length - 1]
          waitUntil.set(id, Date.now() + wait)
          setTimeout(() => { version++; listeners.forEach(l => l()) }, wait)
        }
      }
    }
  }))
  version++
  listeners.forEach(l => l())
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
const snapshot = () => version

/** undefined = đang tải · null = không khả dụng · 'failed' = không tải được (lỗi mạng, hết lượt thử) · ToolShareView = hiển thị được */
export type RefViewState = ToolShareView | null | undefined | 'failed'
export function useSharedRefView(ref: ShareRef): RefViewState {
  const v = useSyncExternalStore(subscribe, snapshot, () => 0)
  const id = refId(ref)
  const { type, key } = ref
  useEffect(() => {
    const hit = cache.get(id)
    if ((hit && Date.now() - hit.at < TTL_MS) || pending.has(id)) return
    if ((tries.get(id) ?? 0) >= MAX_TRIES) return           // hết lượt: chờ người dùng bấm "Thử lại"
    if ((waitUntil.get(id) ?? 0) > Date.now()) return        // đang giãn cách giữa hai lần thử
    pending.set(id, { type, key })
    if (!timer) timer = setTimeout(() => void flush(), 0)
  }, [id, type, key, v])
  const hit = cache.get(id)
  if (hit) return hit.view
  return (tries.get(id) ?? 0) >= MAX_TRIES ? 'failed' : undefined
}

/** Người dùng bấm "Thử lại" trên thẻ không tải được. */
export function retrySharedRef(ref: ShareRef) {
  const id = refId(ref)
  tries.delete(id); waitUntil.delete(id)
  version++; listeners.forEach(l => l())
}

/** Chỉ cho test: xoá cache */
export function _resetShareCardCache() { cache.clear(); pending.clear(); tries.clear(); waitUntil.clear(); version++ }
