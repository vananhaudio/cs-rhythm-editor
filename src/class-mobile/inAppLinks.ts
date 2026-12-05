// Khung Class Mobile điều hướng bằng NGĂN XẾP trong bộ nhớ, KHÔNG theo URL: một thẻ <a href="/me/..."> bình thường sẽ TẢI LẠI trang
// và khung mở lại ở tab cuối cùng — mất đích đến ("Mở cuộc trò chuyện" sau khi chia sẻ, "Mở vùng khoanh" trong thẻ Chat, thẻ Feed, thông báo…).
// Quy ước hệ thống (một chỗ): liên kết nội bộ /me/... được khung chặn và đổi thành MobileView; ngoài khung (web) vẫn là liên kết thường.
// THUẦN (không React/DOM) để test.
import { isMePath, viewFromPath, canonicalView, type MeView } from '../class-social/resolveMeRoute'
import { shareNoteIdFromSearch } from '../share/shareNoteLink'

export type InAppTarget = { view: MeView }

/** href → màn trong khung, hoặc null (liên kết ngoài / không thuộc /me / không hiểu → để trình duyệt xử lý như cũ). */
export function resolveInAppLink(href: string | null | undefined, currentOrigin: string): InAppTarget | null {
  if (!href) return null
  let u: URL
  try { u = new URL(href, currentOrigin + '/') } catch { return null }
  if (u.origin !== currentOrigin) return null
  if (!isMePath(u.pathname)) return null
  if (new URLSearchParams(u.search).has('tab')) return null   // deep link cũ /me?tab=… → App học (chuyển hướng ở router), không phải màn khung
  const view = canonicalView(viewFromPath(u.pathname))
  if (view.kind === 'session') {
    const note = shareNoteIdFromSearch(u.search)
    return { view: note ? { ...view, note } : view }
  }
  // Mục gốc của /me (chưa chỉ định màn con) = không có đích cụ thể → không chặn
  if (view.kind === 'section' && u.pathname.replace(/\/+$/, '') === '/me') return null
  return { view }
}

/** Sự kiện click có phải một lần "đi theo liên kết" bình thường (chuột/chạm trái, không phím bổ trợ, không tải về/tab mới)? */
export function isPlainLinkClick(e: { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean; defaultPrevented: boolean }, a: { target?: string; hasDownload: boolean }): boolean {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return false
  if (a.hasDownload) return false
  return !a.target || a.target === '_self'
}
