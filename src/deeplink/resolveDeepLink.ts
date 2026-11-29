// DEEP LINKING — MỘT chỗ duy nhất tiếp nhận, kiểm tra và phân giải URL từ bên ngoài cho cả hệ sinh thái. THUẦN (không DOM/mạng).
//
// Thêm tính năng mới = thêm MỘT dòng vào DEEP_LINK_ROUTES (+ một kiểu đích + màn của nó), rồi khai cùng đường dẫn ở
// public/.well-known/apple-app-site-association và android/app/src/main/AndroidManifest.xml. tests/deeplink bắt lệch.
//
// Mọi URL đều là dữ liệu KHÔNG tin cậy (bất kỳ app/trang nào cũng gọi được): đích chỉ mang giá trị đã kiểm dạng,
// không bao giờ mang đường dẫn/URL tuỳ ý vào bộ điều hướng của app.

export const LINK_HOST = 'class.vananhaudio.com'
export const LINK_ORIGIN = `https://${LINK_HOST}`
/** Scheme riêng — dự phòng cho nút "Mở trong ứng dụng" (chưa bật trên web). Dạng: tvaguitar://open/<cùng đường dẫn web>. */
export const APP_SCHEME = 'tvaguitar'
const SCHEME_PREFIX = `${APP_SCHEME}://open/`
const MAX_LEN = 2048

export type DeepLinkTarget =
  | { kind: 'publicSong'; slug: string }
  /** Đúng khu vực app nhận link nhưng link hỏng → app báo "liên kết không hợp lệ" (không im lặng, không màn trắng). */
  | { kind: 'invalid' }

export type DeepLinkRoute = {
  id: string
  /** Tiền tố đường dẫn app nhận — trùng AASA và AndroidManifest. */
  pathPrefix: string
  /** `rest` = phần sau tiền tố (đã bỏ một dấu "/" cuối). null = không phải đích hợp lệ. */
  resolve: (rest: string) => DeepLinkTarget | null
}

const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/
export const isSongSlug = (s: string): boolean => s.length > 0 && s.length <= 60 && SLUG_RE.test(s)

export const DEEP_LINK_ROUTES: readonly DeepLinkRoute[] = [
  { id: 'publicSong', pathPrefix: '/teamlab/song/', resolve: rest => (isSongSlug(rest) ? { kind: 'publicSong', slug: rest } : null) },
]

/**
 * URL → đích. null = không phải link của app (bỏ qua, app giữ nguyên màn đang mở).
 * `?embed=…` LUÔN bị bỏ qua: đó là trình phát nhúng nằm trong trang; mở app vì nó sẽ tạo vòng lặp
 * (intent filter Android không loại được tham số nên chốt này là bắt buộc).
 */
export function resolveDeepLink(raw: unknown): DeepLinkTarget | null {
  if (typeof raw !== 'string' || !raw || raw.length > MAX_LEN) return null
  // Scheme riêng: tự đổi tiền tố về địa chỉ web rồi kiểm chung (WebView cũ phân tích sai host của scheme lạ).
  const text = raw.startsWith(SCHEME_PREFIX) ? `${LINK_ORIGIN}/${raw.slice(SCHEME_PREFIX.length)}` : raw
  let u: URL
  try { u = new URL(text) } catch { return null }
  if (u.protocol !== 'https:' || u.hostname !== LINK_HOST || u.port || u.username || u.password) return null
  if (u.searchParams.has('embed')) return null
  const route = DEEP_LINK_ROUTES.find(r => u.pathname.startsWith(r.pathPrefix))
  if (!route) return null
  return route.resolve(u.pathname.slice(route.pathPrefix.length).replace(/\/$/, '')) ?? { kind: 'invalid' }
}
