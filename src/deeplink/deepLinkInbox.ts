// Hộp nhận link của app native — THUẦN (nguồn link được tiêm vào) để test được.
// Hai nguồn: sự kiện `appUrlOpen` (app đang chạy; cả lúc khởi động) và `getLaunchUrl` (link đã MỞ app).
// Bẫy: getLaunchUrl vẫn trả link cũ sau khi webview tải lại (app có vài chỗ location.replace) → nếu không nhớ, màn đã đóng
// sẽ tự mở lại. Vì vậy ghi các link đã nhận vào sessionStorage (mất khi tiến trình app tắt, đúng ý).
// Một link bấm LẠI lúc app đang chạy luôn đi qua appUrlOpen → vẫn mở lại.
import { resolveDeepLink, type DeepLinkTarget } from './resolveDeepLink'

export type LinkSource = {
  onUrlOpen: (cb: (url: string) => void) => Promise<{ remove: () => unknown }>
  getLaunchUrl: () => Promise<string | null>
}
export type SeenStore = Pick<Storage, 'getItem' | 'setItem'> | null

export const SEEN_KEY = 'dl.seen'
const SEEN_MAX = 20

function readSeen(store: SeenStore): string[] {
  try {
    const v = JSON.parse(store?.getItem(SEEN_KEY) ?? '[]')
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
  } catch { return [] }
}
function remember(store: SeenStore, url: string) {
  try { store?.setItem(SEEN_KEY, JSON.stringify([...readSeen(store).filter(x => x !== url), url].slice(-SEEN_MAX))) } catch { /* bỏ qua */ }
}

/** Bắt đầu nhận link; trả hàm dừng. Lỗi plugin không bao giờ làm hỏng app. */
export function startDeepLinkInbox(source: LinkSource, store: SeenStore, deliver: (t: DeepLinkTarget) => void): () => void {
  let stopped = false
  let handle: { remove: () => unknown } | null = null
  let eventSeen = false
  const take = (url: string) => {
    const target = resolveDeepLink(url)
    if (!target || stopped) return
    remember(store, url)
    deliver(target)
  }
  void (async () => {
    try {
      const h = await source.onUrlOpen(url => { eventSeen = true; take(url) })
      if (stopped) { void h.remove(); return }
      handle = h
    } catch { /* không nghe được sự kiện → vẫn thử link khởi động */ }
    try {
      const url = await source.getLaunchUrl()
      // Đã có sự kiện thì sự kiện mới hơn link khởi động — không để link cũ đè lên.
      if (url && !eventSeen && !readSeen(store).includes(url)) take(url)
    } catch { /* bỏ qua */ }
  })()
  return () => { stopped = true; void handle?.remove() }
}
