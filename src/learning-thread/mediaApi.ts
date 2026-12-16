// Nộp bài có tệp: tải lên kho riêng tư `submissions` rồi gọi RPC lt_submit_media. Xem tệp = đường dẫn ký có hạn.
// Mạng đứt giữa chừng: request_id GIỮ NGUYÊN trong cả lượt nộp → gọi lại không tạo lượt/tệp thừa; tệp đã lên không tải lại.
import { ltErrorText } from './ltModel'
import { filesPayload, isAlreadyUploaded, pathOf, type DraftFile } from './mediaModel'
import type { Visibility } from './ltModel'

export type Result<T> = { ok: true; value: T } | { ok: false; message: string }
const db = () => import('../supabase').then(m => m.supabase)
const BUCKET = 'submissions'
const online = () => (typeof navigator === 'undefined' ? true : navigator.onLine !== false)
const fail = <T>(e: { message?: string; code?: string; status?: number } | null): Result<T> => ({ ok: false, message: ltErrorText(e, online()) })

export const newRequestId = (): string => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/[x]/g, () => ((Math.random() * 16) | 0).toString(16)))

async function currentUid(): Promise<string | null> {
  const { data } = await (await db()).auth.getUser()
  return data?.user?.id ?? null
}

/** Xoá tệp CHƯA nộp (người dùng bỏ ảnh / thay ghi âm / huỷ). Lỗi → trả về danh sách còn sót để thử lại sau. */
export async function removeUploads(paths: string[]): Promise<string[]> {
  if (!paths.length) return []
  try {
    const { error } = await (await db()).storage.from(BUCKET).remove(paths)
    return error ? paths : []
  } catch { return paths }
}

/** Nộp: (1) dọn tệp chờ xoá, (2) tải tệp chưa lên, (3) gọi RPC. `trash` được cập nhật tại chỗ. */
export async function submitWithMedia(input: {
  classId: string; sessionNo: number; checkpointId: string; body: string
  files: DraftFile[]; requestId: string; trash: DraftFile[]; visibility?: Visibility
  onProgress?: (done: number, total: number) => void
}): Promise<Result<{ threadId: string; duplicate: boolean }>> {
  try {
    const uid = await currentUid()
    if (!uid) return { ok: false, message: ltErrorText({ message: 'LT_NOT_AUTHENTICATED' }) }
    const client = await db()
    if (input.trash.length) {
      const left = await removeUploads(input.trash.map(f => pathOf(uid, input.requestId, f)))
      if (left.length) return { ok: false, message: 'Chưa dọn được tệp cũ. Kiểm tra mạng rồi bấm Gửi lại — bài chưa được gửi.' }
      input.trash.splice(0, input.trash.length)
    }
    const todo = input.files.filter(f => !f.uploaded)
    let done = input.files.length - todo.length
    input.onProgress?.(done, input.files.length)
    for (const f of todo) {
      const { error } = await client.storage.from(BUCKET).upload(pathOf(uid, input.requestId, f), f.blob, { contentType: f.mime, upsert: false, cacheControl: '3600' })
      if (error && !isAlreadyUploaded(error as never)) {
        return { ok: false, message: `Chưa tải được ${f.kind === 'image' ? 'ảnh' : 'bản ghi âm'} lên (${done}/${input.files.length} tệp đã lên). Kiểm tra mạng rồi bấm Gửi lại — tệp đã lên không phải tải lại.` }
      }
      f.uploaded = true; done += 1; input.onProgress?.(done, input.files.length)
    }
    const { data, error, status } = await client.rpc('lt_submit_media', {
      p_class: input.classId, p_session_no: input.sessionNo, p_checkpoint_id: input.checkpointId, p_body: input.body,
      p_files: filesPayload(uid, input.requestId, input.files), p_request_id: input.requestId, p_visibility: input.visibility ?? null,
    })
    if (error || !data || typeof data !== 'object') return fail(error ? { ...error, status } : null)
    const r = data as { thread_id?: unknown; duplicate?: unknown }
    if (typeof r.thread_id !== 'string') return fail(null)
    return { ok: true, value: { threadId: r.thread_id, duplicate: r.duplicate === true } }
  } catch (e) {
    return fail(e as Error)
  }
}

export type AttachmentView = {
  id: string; eventId: string; position: number; kind: 'image' | 'audio' | 'video'; mime: string
  sizeBytes: number; durationMs: number | null; width: number | null; height: number | null; url: string | null
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
export function toAttachment(r: unknown, url: string | null): AttachmentView | null {
  const o = (r && typeof r === 'object' ? r : {}) as Record<string, unknown>
  if (typeof o.id !== 'string' || typeof o.event_id !== 'string' || (o.kind !== 'image' && o.kind !== 'audio' && o.kind !== 'video')) return null
  return { id: o.id, eventId: o.event_id, position: num(o.position) ?? 0, kind: o.kind, mime: String(o.mime ?? ''), sizeBytes: num(o.size_bytes) ?? 0,
    durationMs: num(o.duration_ms), width: num(o.width), height: num(o.height), url }
}

/** Tệp của một cuộc trao đổi + đường dẫn ký (4 giờ). Lỗi → danh sách rỗng (bài vẫn đọc được chữ). */
export async function fetchAttachments(threadId: string): Promise<AttachmentView[]> {
  try {
    const client = await db()
    const { data, error } = await client.rpc('lt_attachments', { p_thread_id: threadId })
    if (error || !Array.isArray(data) || !data.length) return []
    const paths = data.map((r: { path?: string }) => r.path).filter((p): p is string => typeof p === 'string')
    const signed = await client.storage.from(BUCKET).createSignedUrls(paths, 4 * 3600)
    const byPath = new Map<string, string>()
    for (const s of (signed.data ?? []) as { path: string | null; signedUrl: string }[]) if (s.path && s.signedUrl) byPath.set(s.path, s.signedUrl)
    return data.map((r: { path?: string }) => toAttachment(r, r.path ? byPath.get(r.path) ?? null : null)).filter((x: AttachmentView | null): x is AttachmentView => !!x)
  } catch { return [] }
}

/** Bước cuối trước khi xoá tài khoản: mở khoá xoá tệp đã nộp rồi xoá hết tệp của mình. Lỗi → báo, KHÔNG chặn xoá tài khoản. */
export async function purgeMySubmissionFiles(): Promise<{ ok: boolean; removed: number }> {
  try {
    const client = await db()
    const uid = await currentUid()
    if (!uid) return { ok: true, removed: 0 }
    const prep = await client.rpc('submissions_prepare_account_deletion')
    if (prep.error) return { ok: false, removed: 0 }
    let removed = 0
    const dirs = await client.storage.from(BUCKET).list(uid, { limit: 1000 })
    for (const d of dirs.data ?? []) {
      const files = await client.storage.from(BUCKET).list(`${uid}/${d.name}`, { limit: 100 })
      const paths = (files.data ?? []).map(f => `${uid}/${d.name}/${f.name}`)
      if (paths.length) { const r = await client.storage.from(BUCKET).remove(paths); if (!r.error) removed += paths.length }
    }
    return { ok: true, removed }
  } catch { return { ok: false, removed: 0 } }
}

/** Bỏ bản nháp (Huỷ / rời trang): xoá mọi tệp đã lên của lượt nộp CHƯA gửi. Không báo lỗi — tệp sót chỉ chiếm hạn mức nhỏ. */
export async function discardDraft(files: DraftFile[], trash: DraftFile[], requestId: string): Promise<void> {
  const all = [...files, ...trash].filter(f => f.uploaded)
  if (!all.length) return
  try { const uid = await currentUid(); if (uid) await removeUploads(all.map(f => pathOf(uid, requestId, f))) } catch { /* bỏ qua */ }
}
