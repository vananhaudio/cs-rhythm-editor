// ── CLASS_CONTENT_CACHE_V1 — nhớ KHỐI giáo trình đã tải, trên thiết bị, theo (tài khoản, buổi) ──
// NGUYÊN TẮC: cache KHÔNG BAO GIỜ quyết quyền xem. Mỗi lần mở, server (RLS) vẫn trả một dòng "meta" nhỏ
// (status, updated_at, content_version) cho đúng buổi đó; không có dòng ⇒ không được xem ⇒ xoá cache và dừng.
// Cache chỉ cho phép BỎ QUA việc tải lại `blocks` khi bộ ba (content_version, updated_at, status) khớp tuyệt đối.
// Không có chế độ "ngoại tuyến dùng cache": mất mạng / lỗi server ⇒ báo lỗi như cũ, không phát nội dung cũ.

export interface CachedContent { v: number; t: string; status: string; blocks: unknown }

export interface ContentCache {
  get(uid: string, sessionId: string): CachedContent | undefined
  set(uid: string, sessionId: string, e: CachedContent): void
  delete(uid: string, sessionId: string): void
  /** Xoá toàn bộ (đăng xuất / đổi tài khoản). */
  clear(): void
}

const MAX_ENTRIES = 60

/** Cache trong bộ nhớ (mất khi tải lại trang). Khoá gồm uid ⇒ hai tài khoản trên một thiết bị không bao giờ đọc nhầm nhau. */
export function createMemoryContentCache(max = MAX_ENTRIES): ContentCache {
  const m = new Map<string, CachedContent>()
  const k = (u: string, s: string) => `${u}|${s}`
  return {
    get(u, s) { const e = m.get(k(u, s)); if (e) { m.delete(k(u, s)); m.set(k(u, s), e) } return e },   // LRU
    set(u, s, e) { m.delete(k(u, s)); m.set(k(u, s), e); while (m.size > max) m.delete(m.keys().next().value as string) },
    delete(u, s) { m.delete(k(u, s)) },
    clear() { m.clear() },
  }
}

let shared: ContentCache = createMemoryContentCache()
export const getContentCache = (): ContentCache => shared
/** Dùng cho test, hoặc thay bằng cache bền nếu sau này cần. */
export const setContentCache = (c: ContentCache) => { shared = c }
export const clearContentCache = () => shared.clear()
