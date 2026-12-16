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
// AAC trong MP4 trước (m4a: phát được ở mọi nơi). Chrome cũng ghi được AAC; chỉ khi không có mới dùng WebM/Opus (rồi đổi sang WAV).
const REC_TYPES = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus']
export const canRecord = (): boolean => typeof window !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined'
export const pickRecorderType = (): string | undefined => REC_TYPES.find(t => (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported?.(t)))

export function micErrorText(e: unknown): string {
  const n = (e as { name?: string } | null)?.name
  if (n === 'NotAllowedError' || n === 'SecurityError') return 'Chưa có quyền dùng micro. Hãy cho phép micro cho trang/ứng dụng này trong cài đặt, rồi thử lại. Bạn vẫn có thể chọn một tệp âm thanh có sẵn.'
  if (n === 'NotFoundError' || n === 'OverconstrainedError') return 'Không tìm thấy micro trên thiết bị. Bạn có thể chọn một tệp âm thanh có sẵn.'
  if (n === 'NotReadableError') return 'Micro đang được ứng dụng khác dùng. Hãy tắt ứng dụng đó rồi thử lại.'
  return 'Chưa ghi âm được. Bạn có thể chọn một tệp âm thanh có sẵn.'
}

/** Mức tín hiệu (RMS, 0..1) dưới ngưỡng này ≈ -46 dBFS coi là KHÔNG có tiếng (micro tắt / sai thiết bị / chưa cắm). */
export const SILENT_RMS = 0.005
export const rmsOf = (buf: Float32Array): number => { let s = 0; for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i]; return Math.sqrt(s / (buf.length || 1)) }
/** RMS → thanh đo 0..1 (thang dB: -60 dB = 0, -10 dB = 1) để thấy rõ cả tiếng nhỏ. */
export const levelOfRms = (rms: number): number => Math.max(0, Math.min(1, (20 * Math.log10(Math.max(rms, 1e-6)) + 60) / 50))

/** PCM 16-bit mono → tệp WAV (phát được trên mọi trình duyệt: Chrome, Safari, iPhone, Android). */
export function encodeWav(samples: Float32Array, rate: number): ArrayBuffer {
  const n = samples.length, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf)
  const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)) }
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true)
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true)
  for (let i = 0; i < n; i++) { const x = Math.max(-1, Math.min(1, samples[i])); v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true) }
  return buf
}
export const WAV_RATE = 22050
/**
 * Bản ghi của Chrome/Android là WebM/Opus — iPhone/Safari cũ KHÔNG phát được, Thầy dùng iPhone sẽ không nghe. Vì vậy mọi bản ghi không phải MP4/AAC
 * được giải mã rồi đổi sang WAV 22,05 kHz mono (5 phút ≈ 13 MB, dưới trần 20 MB) — phát được ở mọi nơi. Không đổi được → giữ nguyên bản gốc.
 * Trả thêm mức RMS lớn nhất đo trên DỮ LIỆU ĐÃ GHI (không phải trên mic), để kết luận «có tiếng» đúng sự thật.
 */
export async function toUniversalAudio(blob: Blob, mime: string, fullType = mime): Promise<{ blob: Blob; mime: string; dataRms: number | null }> {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    const OAC = window.OfflineAudioContext ?? (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext
    if (!AC || !OAC) return { blob, mime, dataRms: null }
    const ctx = new AC()
    const decoded = await ctx.decodeAudioData(await blob.arrayBuffer()); void ctx.close?.()
    const off = new OAC(1, Math.max(1, Math.ceil(decoded.duration * WAV_RATE)), WAV_RATE)
    const src = off.createBufferSource(); src.buffer = decoded; src.connect(off.destination); src.start()
    const mono = (await off.startRendering()).getChannelData(0)
    let peak = 0; const win = 2205                      // cửa sổ 0,1 s
    for (let i = 0; i < mono.length; i += win) peak = Math.max(peak, rmsOf(mono.subarray(i, Math.min(mono.length, i + win))))
    // giữ nguyên chỉ khi là MP4/AAC thật (Opus-trong-MP4 của một số bản Chrome thì Safari cũ không phát được → vẫn đổi sang WAV)
    if ((mime === 'audio/mp4' || mime === 'audio/x-m4a') && !/opus/i.test(fullType)) return { blob, mime, dataRms: peak }
    return { blob: new Blob([encodeWav(mono, WAV_RATE)], { type: 'audio/wav' }), mime: 'audio/wav', dataRms: peak }
  } catch { return { blob, mime, dataRms: null } }
}

export type MicInfo = { deviceId: string; label: string }
/** Danh sách micro (nhãn chỉ có sau khi đã cấp quyền). */
export async function listMics(): Promise<MicInfo[]> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return []
  const all = await navigator.mediaDevices.enumerateDevices()
  return all.filter(d => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'communications' && d.deviceId !== 'default').map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Micro ${i + 1}` }))
}

export type RecorderResult = { blob: Blob; durationMs: number; mime: string; /** RMS lớn nhất đo được trong lúc ghi */ peakRms: number; silent: boolean }
export type RecorderHandle = { stop: () => void; cancel: () => void; micLabel: string; done: Promise<RecorderResult | null> }

/**
 * Bắt đầu ghi (gọi TRONG thao tác chạm của học sinh). Tự dừng ở 5 phút. onTick = ms đã ghi; onLevel = mức tín hiệu 0..1 (đo THẬT từ micro).
 * Kết quả có peakRms/silent: bản ghi không có tiếng thì giao diện báo cho học sinh biết, không để nộp bài im lặng mà không hay.
 */
export async function startRecording(onTick: (ms: number) => void, opts: { deviceId?: string; onLevel?: (level: number, rms: number) => void } = {}): Promise<RecorderHandle> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: opts.deviceId ? { deviceId: { exact: opts.deviceId } } : true })
  const type = pickRecorderType()
  const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined)
  const chunks: Blob[] = []; const t0 = Date.now(); let cancelled = false; let peakRms = 0
  const micLabel = stream.getAudioTracks()[0]?.label || 'Micro'
  // đo mức tín hiệu thật bằng AnalyserNode (không nối ra loa → không hú)
  let ctx: AudioContext | null = null; let meter: ReturnType<typeof setInterval> | null = null
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (AC) {
      ctx = new AC(); void ctx.resume?.()
      const an = ctx.createAnalyser(); an.fftSize = 1024
      ctx.createMediaStreamSource(stream).connect(an)
      const buf = new Float32Array(an.fftSize)
      meter = setInterval(() => { an.getFloatTimeDomainData(buf); const r = rmsOf(buf); if (r > peakRms) peakRms = r; opts.onLevel?.(levelOfRms(r), r) }, 80)
    }
  } catch { /* không đo được mức: vẫn ghi bình thường (silent sẽ không được kết luận) */ }
  const metered = !!meter
  const cleanup = () => { clearInterval(tick); if (meter) clearInterval(meter); stream.getTracks().forEach(t => t.stop()); void ctx?.close?.() }
  rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data) }
  const tick = setInterval(() => { const ms = Date.now() - t0; onTick(ms); if (ms >= MAX_AUDIO_MS && rec.state === 'recording') rec.stop() }, 200)
  const done = new Promise<RecorderResult | null>(resolve => {
    rec.onstop = async () => {
      cleanup()
      if (cancelled || !chunks.length) return resolve(null)
      const mime = normalizeMime(rec.mimeType || type || '', '') || 'audio/webm'
      const raw = new Blob(chunks, { type: mime })
      const u = await toUniversalAudio(raw, mime, rec.mimeType || type || '')
      const peak = u.dataRms ?? peakRms                  // ưu tiên mức đo trên dữ liệu đã ghi
      resolve({ blob: u.blob, durationMs: Math.min(Date.now() - t0, MAX_AUDIO_MS), mime: u.mime, peakRms: peak, silent: (metered || u.dataRms !== null) && peak < SILENT_RMS })
    }
    rec.onerror = () => { cleanup(); resolve(null) }
  })
  rec.start(1000)
  return { micLabel, stop: () => { if (rec.state === 'recording') rec.stop() }, cancel: () => { cancelled = true; if (rec.state === 'recording') rec.stop() }, done }
}

// ── Camera thật (xem trước + chụp) ──
export const canCamera = (): boolean => typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia
export function camErrorText(e: unknown): string {
  const n = (e as { name?: string } | null)?.name
  if (n === 'NotAllowedError' || n === 'SecurityError') return 'Chưa có quyền dùng camera. Hãy cho phép camera cho trang/ứng dụng này trong cài đặt, rồi thử lại. Bạn vẫn có thể bấm «Chọn ảnh» để lấy ảnh có sẵn.'
  if (n === 'NotFoundError' || n === 'OverconstrainedError') return 'Thiết bị này không có camera. Bạn có thể bấm «Chọn ảnh» để lấy ảnh có sẵn.'
  if (n === 'NotReadableError') return 'Camera đang được ứng dụng khác dùng. Hãy tắt ứng dụng đó rồi thử lại.'
  return 'Chưa mở được camera. Bạn có thể bấm «Chọn ảnh» để lấy ảnh có sẵn.'
}
export function openCamera(): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })
}
/** Chụp khung hình hiện tại của <video> thành tệp JPEG (kích thước thật của camera; toDraft sẽ thu nhỏ ≤ 2000 px). */
export async function snapFrame(video: HTMLVideoElement): Promise<File | null> {
  const w = video.videoWidth, h = video.videoHeight
  if (!w || !h) return null
  const c = document.createElement('canvas'); c.width = w; c.height = h
  c.getContext('2d')?.drawImage(video, 0, 0, w, h)
  const blob = await new Promise<Blob | null>(res => c.toBlob(res, 'image/jpeg', 0.92))
  return blob ? new File([blob], `chup-${Date.now()}.jpg`, { type: 'image/jpeg' }) : null
}
