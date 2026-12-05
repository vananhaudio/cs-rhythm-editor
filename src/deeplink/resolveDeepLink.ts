// DEEP LINKING — MỘT chỗ duy nhất đổi URL bên ngoài thành đích trong app, cho cả hệ sinh thái. THUẦN (không DOM/mạng).
//
// Thêm tính năng mới (xem docs/DEEP-LINKING.md):
//  1) một dòng trong rules/deeplink-rules.json  2) một dòng trong DEEP_LINK_TARGETS + màn của nó
//  3) khai đường dẫn ở public/.well-known/apple-app-site-association và AndroidManifest (cổng LinkGateActivity).
// KHÔNG xây cổng/hộp nhận link thứ hai. tests/deeplink bắt lệch.
//
// Mọi URL đều là dữ liệu KHÔNG tin cậy: đích chỉ mang giá trị đã kiểm dạng; địa chỉ "mở trên web" do classifyLink dựng lại.
import { classifyLink, LINK_RULES } from './classifyLink.ts'

export const LINK_HOST = LINK_RULES.host
export const LINK_ORIGIN = `https://${LINK_HOST}`
/** Scheme riêng — dự phòng cho nút "Mở trong ứng dụng" (chưa bật trên web). Dạng: tvaguitar://open/<cùng đường dẫn web>. */
export const APP_SCHEME = LINK_RULES.appScheme

export type DeepLinkTarget =
  | { kind: 'publicSong'; slug: string }
  /** Phòng Studio của Team công khai: CẦN đăng nhập → KHÔNG mở ở DeepLinkHost mà đi qua "đích chờ" (pendingDestination) tới khung đã đăng nhập. */
  | { kind: 'studioRoom'; slug: string; teamId: string }
  /** Link của hệ TVA Guitar mà app không mở được → LUÔN có đường thoát (Đóng, Mở trên web); không im lặng, không màn trắng. */
  | { kind: 'fallback'; reason: 'invalid' | 'unsupported'; webUrl: string }

const SONG_RULE = LINK_RULES.routes.find(r => r.id === 'publicSong')!
const SONG_SLUG_RE = new RegExp(`^(?:${SONG_RULE.paramPattern})$`)
export const isSongSlug = (s: string): boolean => s.length > 0 && s.length <= SONG_RULE.paramMaxLength && SONG_SLUG_RE.test(s)

/** id đích trong bộ luật → đích của app. */
export const DEEP_LINK_TARGETS: Readonly<Record<string, (param: string) => DeepLinkTarget | null>> = {
  publicSong: slug => ({ kind: 'publicSong', slug }),
  // param đã khớp paramPattern: "<slug>/room/studio/<teamId>"
  studioRoom: param => { const m = /^(.+)\/room\/studio\/(.+)$/.exec(param); return m ? { kind: 'studioRoom', slug: m[1], teamId: m[2].toLowerCase() } : null },
}

/** URL → đích. null = bỏ qua, app giữ nguyên màn đang mở (link lạ, hoặc trình phát nhúng — chống vòng lặp). */
export function resolveDeepLink(raw: unknown): DeepLinkTarget | null {
  const r = classifyLink(raw)
  if (r.verdict === 'reject' || r.verdict === 'embed') return null
  if (r.verdict === 'open') {
    const make = Object.hasOwn(DEEP_LINK_TARGETS, r.route) ? DEEP_LINK_TARGETS[r.route] : undefined
    return make?.(r.param) ?? { kind: 'fallback', reason: 'unsupported', webUrl: r.webUrl }
  }
  return { kind: 'fallback', reason: r.verdict, webUrl: r.webUrl }
}
