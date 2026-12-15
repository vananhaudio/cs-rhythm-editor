// Phần DOM của nộp bài đa phương tiện: thu nhỏ ảnh, đo thời lượng âm thanh, ghi âm bằng MediaRecorder.
// Tách riêng khỏi mediaModel (thuần) để test logic bằng Node.
import { IMAGE_MAX_EDGE, MAX_AUDIO_MS, checkPick, extOfMime, fitEdge, freeSlot, kindOfMime, normalizeMime, type DraftFile } from './mediaModel'

const uid = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : String(Math.random()).slice(2))

/** Ảnh → JPEG, cạnh dài ≤ 2000 px, đã xoay đúng chiều (EXIF). Không giải mã được (vd. HEIC trên máy cũ) → báo lỗi, không nộp bừa. */
export async function prepareImage(file: File): Promise<{ blob: Blob; width: number; height: number } | { error: string }> {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions)
    const { w, h } = fitEdge(bmp.width, bmp.height, IMAGE_MAX_EDGE)
    const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) return { error: 'Trình duyệt chưa xử lý được ảnh này.' }
    ctx.drawImage(bmp, 0, 0, w, h); bmp.close?.()
    const blob = await new Promise<Blob | null>(res => canvas.toBlob(res, 'image/jpeg', 0.86))
    return blob ? { blob, width: w, height: h } : { error: 'Trình duyệt chưa xử lý được ảnh này.' }
  } catch {
    return { error: 'Không đọc được ảnh này. Hãy chọn ảnh JPG hoặc PNG.' }
  }
}

/** Thời lượng (ms) của tệp âm thanh; không đo được (một số webm trả Infinity) → null. Đồng thời xác nhận trình duyệt phát được. */
export function probeAudio(blob: Blob): Promise<{ durationMs: number | null; playable: boolean }> {
  return new Promise(resolve => {
    const url = URL.createObjectURL(blob); const a = new Audio(); a.preload = 'metadata'
    let settled = false
    const done = (r: { durationMs: number | null; playable: boolean }) => { if (settled) return; settled = true; URL.revokeObjectURL(url); resolve(r) }
    a.onloadedmetadata = () => done({ durationMs: Number.isFinite(a.duration) ? Math.round(a.duration * 1000) : null, playable: true })
    a.onerror = () => done({ durationMs: null, playable: false })
    setTimeout(() => done({ durationMs: null, playable: true }), 4000)   // metadata chậm: không chặn học sinh
    a.src = url
  })
}

export type AddResult = { ok: true; file: DraftFile } | { ok: false; error: string }

/** Tệp học sinh chọn / chụp / vừa ghi → DraftFile đã kiểm giới hạn (hoặc lỗi tiếng Việt). */
export async function toDraft(file: File | Blob, name: string, have: DraftFile[], allow: { image: boolean; audio: boolean }, usedSlots: number[], knownDurationMs?: number | null): Promise<AddResult> {
  const mime0 = normalizeMime((file as File).type, name)
  // ảnh HEIC/HEIF (iPhone): Safari giải mã được → luôn nộp dưới dạng JPEG
  const heic = /\.(heic|heif)$/i.test(name) || /image\/hei[cf]/i.test((file as File).type)
  const kind = kindOfMime(mime0) ?? (heic ? 'image' : null)
  if (!kind) return { ok: false, error: checkPick({ mime: mime0, size: file.size }, have, allow) ?? 'Định dạng chưa hỗ trợ.' }
  const slot = freeSlot(usedSlots)
  if (slot === null) return { ok: false, error: 'Đã đủ số tệp cho phép. Hãy bỏ bớt rồi chọn lại.' }
  if (kind === 'image') {
    const early = checkPick({ mime: 'image/jpeg', size: 1 }, have, allow); if (early) return { ok: false, error: early }
    const p = await prepareImage(file as File)
    if ('error' in p) return { ok: false, error: p.error }
    const err = checkPick({ mime: 'image/jpeg', size: p.blob.size }, have, allow); if (err) return { ok: false, error: err }
    return { ok: true, file: { id: uid(), kind: 'image', blob: p.blob, mime: 'image/jpeg', ext: 'jpg', size: p.blob.size, name, durationMs: null, width: p.width, height: p.height, slot, uploaded: false, previewUrl: URL.createObjectURL(p.blob) } }
  }
  const early = checkPick({ mime: mime0, size: file.size }, have.filter(h => h.kind !== 'audio'), allow); if (early) return { ok: false, error: early }
  const probe = await probeAudio(file)
  if (!probe.playable) return { ok: false, error: 'Không nghe lại được tệp này trên thiết bị. Hãy chọn tệp M4A, MP3 hoặc WAV.' }
  const dur = knownDurationMs ?? probe.durationMs
  const err = checkPick({ mime: mime0, size: file.size, durationMs: dur }, have.filter(h => h.kind !== 'audio'), allow); if (err) return { ok: false, error: err }
  const blob = (file as Blob).type === mime0 ? file : new Blob([file], { type: mime0 })
  return { ok: true, file: { id: uid(), kind: 'audio', blob, mime: mime0, ext: extOfMime(mime0)!, size: file.size, name, durationMs: dur, width: null, height: null, slot, uploaded: false, previewUrl: URL.createObjectURL(blob) } }
}

// ── Ghi âm ──
const REC_TYPES = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus']
export const canRecord = (): boolean => typeof window !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined'
export const pickRecorderType = (): string | undefined => REC_TYPES.find(t => (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported?.(t)))

export function micErrorText(e: unknown): string {
  const n = (e as { name?: string } | null)?.name
  if (n === 'NotAllowedError' || n === 'SecurityError') return 'Chưa có quyền dùng micro. Hãy cho phép micro cho trang/ứng dụng này trong cài đặt, rồi thử lại. Bạn vẫn có thể chọn một tệp âm thanh có sẵn.'
  if (n === 'NotFoundError' || n === 'OverconstrainedError') return 'Không tìm thấy micro trên thiết bị. Bạn có thể chọn một tệp âm thanh có sẵn.'
  if (n === 'NotReadableError') return 'Micro đang được ứng dụng khác dùng. Hãy tắt ứng dụng đó rồi thử lại.'
  return 'Chưa ghi âm được. Bạn có thể chọn một tệp âm thanh có sẵn.'
}

export type RecorderHandle = { stop: () => void; cancel: () => void; done: Promise<{ blob: Blob; durationMs: number; mime: string } | null> }

/** Bắt đầu ghi (gọi TRONG thao tác chạm của học sinh). Tự dừng ở 5 phút. onTick báo số ms đã ghi. */
export async function startRecording(onTick: (ms: number) => void): Promise<RecorderHandle> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  const type = pickRecorderType()
  const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined)
  const chunks: Blob[] = []; const t0 = Date.now(); let cancelled = false
  rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data) }
  const tick = setInterval(() => { const ms = Date.now() - t0; onTick(ms); if (ms >= MAX_AUDIO_MS && rec.state === 'recording') rec.stop() }, 200)
  const done = new Promise<{ blob: Blob; durationMs: number; mime: string } | null>(resolve => {
    rec.onstop = () => {
      clearInterval(tick); stream.getTracks().forEach(t => t.stop())
      if (cancelled || !chunks.length) return resolve(null)
      const mime = normalizeMime(rec.mimeType || type || '', '') || 'audio/webm'
      resolve({ blob: new Blob(chunks, { type: mime }), durationMs: Math.min(Date.now() - t0, MAX_AUDIO_MS), mime })
    }
    rec.onerror = () => { clearInterval(tick); stream.getTracks().forEach(t => t.stop()); resolve(null) }
  })
  rec.start(1000)
  return { stop: () => { if (rec.state === 'recording') rec.stop() }, cancel: () => { cancelled = true; if (rec.state === 'recording') rec.stop() }, done }
}
