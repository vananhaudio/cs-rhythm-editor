// CHIA SẺ GỐC trong app (Capacitor): Android WebView không có Web Share API (iOS có). Cài MỘT cầu duy nhất ở khung chủ:
//  · window.__tvaNativeShare(data) — khung TeamLab nhúng (cùng origin, iframe) gọi qua window.parent;
//  · navigator.share / canShare — chỉ khi trình duyệt không có sẵn, để mã web dùng chung (thẻ bài hát Class…) không cần biết nền tảng.
// Chỉ gửi tiêu đề, lời nhắn và MỘT đường dẫn https; không tệp, không dữ liệu khác.
import { Capacitor } from '@capacitor/core'
import { Share } from '@capacitor/share'

export type NativeShareData = { title?: string; text?: string; url?: string }

const isCancel = (e: unknown) => /cancel/i.test(String((e as { message?: unknown } | null)?.message ?? e))

function abortError(): Error { const e = new Error('Share canceled'); e.name = 'AbortError'; return e }

export function sanitizeShare(d: NativeShareData): { title?: string; text?: string; url?: string } | null {
  const out: { title?: string; text?: string; url?: string } = {}
  if (typeof d?.title === 'string' && d.title) out.title = d.title.slice(0, 200)
  if (typeof d?.text === 'string' && d.text) out.text = d.text.slice(0, 500)
  if (typeof d?.url === 'string' && d.url) {
    let u: URL; try { u = new URL(d.url) } catch { return null }
    if (u.protocol !== 'https:') return null
    out.url = u.toString()
  }
  return out.url || out.text ? out : null
}

export async function nativeShare(d: NativeShareData, plugin: Pick<typeof Share, 'share'> = Share): Promise<void> {
  const clean = sanitizeShare(d)
  if (!clean) throw new TypeError('Dữ liệu chia sẻ không hợp lệ')
  try { await plugin.share({ ...clean, dialogTitle: 'Chia sẻ' }) } catch (e) { throw isCancel(e) ? abortError() : e }
}

export function installNativeShare(w: Window & typeof globalThis = window): void {
  if (!Capacitor.isNativePlatform()) return
  ;(w as unknown as { __tvaNativeShare?: typeof nativeShare }).__tvaNativeShare = nativeShare
  if (typeof w.navigator.share !== 'function') {
    Object.defineProperty(w.navigator, 'share', { configurable: true, value: (d: NativeShareData) => nativeShare(d) })
    Object.defineProperty(w.navigator, 'canShare', { configurable: true, value: (d: NativeShareData) => sanitizeShare(d) !== null })
  }
}
