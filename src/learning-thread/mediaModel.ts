// Nộp bài bằng ảnh / ghi âm / tệp âm thanh — LOGIC THUẦN (không DOM, không mạng) để test bằng Node.
// Luật khớp db/submission_media_v1_setup.sql (server kiểm lại tất cả; đây chỉ để báo lỗi sớm, thân thiện).
import type { CheckpointAccept } from '../lesson/lessonTypes'

export const MAX_IMAGES = 5
export const MAX_AUDIO = 1
export const MAX_AUDIO_MS = 5 * 60 * 1000
export const MAX_AUDIO_BYTES = 20 * 1024 * 1024
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024
export const IMAGE_MAX_EDGE = 2000
export const SLOTS = 10   // tên tệp trong kho: 0..9

export type MediaKind = 'image' | 'audio'
export type DraftFile = {
  id: string
  kind: MediaKind
  blob: Blob
  mime: string            // đã chuẩn hoá (không có ;codecs=)
  ext: string
  size: number
  name: string
  durationMs: number | null
  width: number | null
  height: number | null
  slot: number            // số trong tên tệp {uid}/{request}/{slot}.{ext}
  uploaded: boolean
  previewUrl: string
}

const IMAGE_EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
const AUDIO_EXT: Record<string, string> = {
  'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/m4a': 'm4a', 'audio/aac': 'aac', 'audio/x-aac': 'aac',
  'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/wave': 'wav',
  'audio/webm': 'webm', 'audio/ogg': 'ogg',
}
const EXT_MIME: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
  m4a: 'audio/mp4', mp4: 'audio/mp4', aac: 'audio/aac', mp3: 'audio/mpeg', wav: 'audio/wav', webm: 'audio/webm', ogg: 'audio/ogg',
}

/** "audio/webm;codecs=opus" → "audio/webm". Rỗng/không rõ → suy từ đuôi tên tệp. */
export function normalizeMime(mime: string | null | undefined, name = ''): string {
  const base = (mime ?? '').split(';')[0].trim().toLowerCase()
  if (base && (IMAGE_EXT[base] || AUDIO_EXT[base])) return base
  const ext = /\.([A-Za-z0-9]+)$/.exec(name)?.[1]?.toLowerCase()
  return (ext && EXT_MIME[ext]) || base
}
export const kindOfMime = (mime: string): MediaKind | null => (IMAGE_EXT[mime] ? 'image' : AUDIO_EXT[mime] ? 'audio' : null)
export const extOfMime = (mime: string): string | null => IMAGE_EXT[mime] ?? AUDIO_EXT[mime] ?? null

/** Bài trả nhận những loại tệp nào (đọc từ accepts). */
export function mediaKindsOf(accepts: CheckpointAccept[] | undefined): { image: boolean; audio: boolean } {
  const a = Array.isArray(accepts) ? accepts : []
  return { image: a.includes('image'), audio: a.includes('audio') }
}

export const fmtDuration = (ms: number | null): string => {
  if (ms === null || !Number.isFinite(ms)) return ''
  const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
export const fmtSize = (n: number): string => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)

/** Kiểm MỘT tệp sắp thêm. Trả lỗi tiếng Việt hoặc null. `have` = các tệp đã chọn. */
export function checkPick(f: { mime: string; size: number; durationMs?: number | null }, have: Pick<DraftFile, 'kind'>[], allow: { image: boolean; audio: boolean }): string | null {
  const kind = kindOfMime(f.mime)
  if (!kind) return 'Định dạng này chưa hỗ trợ. Hãy chọn ảnh JPG/PNG hoặc tệp âm thanh M4A/MP3/WAV.'
  if (!allow[kind]) return kind === 'image' ? 'Bài này không nhận ảnh.' : 'Bài này không nhận âm thanh.'
  if (f.size <= 0) return 'Tệp rỗng. Hãy chọn lại.'
  if (kind === 'image') {
    if (have.filter(h => h.kind === 'image').length >= MAX_IMAGES) return `Mỗi lần nộp tối đa ${MAX_IMAGES} ảnh.`
    if (f.size > MAX_IMAGE_BYTES) return 'Ảnh lớn hơn 10 MB. Hãy chọn ảnh nhỏ hơn.'
  } else {
    if (f.size > MAX_AUDIO_BYTES) return 'Tệp âm thanh lớn hơn 20 MB. Hãy chọn tệp ngắn hơn.'
    if (f.durationMs != null && f.durationMs > MAX_AUDIO_MS + 500) return 'Âm thanh dài hơn 5 phút. Hãy chọn đoạn ngắn hơn.'
  }
  return null
}

/** Tên tệp (slot) còn trống: 0..9, tránh slot của tệp đang giữ và tệp chờ xoá. */
export function freeSlot(used: number[]): number | null {
  for (let i = 0; i < SLOTS; i++) if (!used.includes(i)) return i
  return null
}

export const pathOf = (uid: string, requestId: string, f: Pick<DraftFile, 'slot' | 'ext'>): string => `${uid}/${requestId}/${f.slot}.${f.ext}`

/** Chuyển bản nháp thành tham số RPC `p_files` (ảnh trước, âm thanh sau — thứ tự hiển thị). */
export function filesPayload(uid: string, requestId: string, files: DraftFile[]) {
  const ordered = [...files.filter(f => f.kind === 'image'), ...files.filter(f => f.kind === 'audio')]
  return ordered.map(f => ({
    path: pathOf(uid, requestId, f), kind: f.kind, mime: f.mime, size_bytes: f.size,
    ...(f.durationMs != null ? { duration_ms: Math.round(Math.min(f.durationMs, MAX_AUDIO_MS)) } : {}),
    ...(f.width && f.height ? { width: f.width, height: f.height } : {}),
  }))
}

export function summaryLine(files: Pick<DraftFile, 'kind'>[]): string {
  const i = files.filter(f => f.kind === 'image').length, a = files.filter(f => f.kind === 'audio').length
  return [i ? `${i} ảnh` : '', a ? `${a} bản ghi âm` : ''].filter(Boolean).join(' và ')
}

/** Kích thước ảnh sau khi thu nhỏ (cạnh dài ≤ IMAGE_MAX_EDGE, không phóng to). */
export function fitEdge(w: number, h: number, max = IMAGE_MAX_EDGE): { w: number; h: number } {
  const m = Math.max(w, h)
  if (m <= max) return { w, h }
  const k = max / m
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) }
}

/** Tệp tải lên thông báo "đã tồn tại" (gọi lại sau khi lần trước đã lên được nhưng mạng đứt trước khi báo). */
export const isAlreadyUploaded = (e: { message?: string; statusCode?: string | number; status?: number } | null | undefined): boolean =>
  !!e && (String(e.statusCode) === '409' || e.status === 409 || /already exists|duplicate/i.test(e.message ?? ''))
