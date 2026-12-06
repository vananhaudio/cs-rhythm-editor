// "ĐÍCH CHỜ" — link tới đích CẦN ĐĂNG NHẬP (hiện: phòng Studio) được nhớ cho tới khi người dùng qua hết cổng đăng nhập.
// THUẦN (kho lưu được tiêm vào) để test. Một chỗ duy nhất cho mọi đích cần đăng nhập về sau; không lưu URL thô — chỉ đích đã kiểm dạng.
//  • bền qua tắt app (localStorage), hết hạn 30 phút, DÙNG MỘT LẦN (take = đọc + xoá), link mới đè link cũ,
//  • chỉ nhận đúng dạng; dữ liệu hỏng/lạ → bỏ, không bao giờ ném lỗi.
export const PENDING_KEY = 'dl.pending'
export const PENDING_TTL_MS = 30 * 60 * 1000
export const PENDING_EVENT = 'tva:pending-destination'

export type PendingDestination = { kind: 'studioRoom'; slug: string; teamId: string }
export type PendingStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

export function isPending(v: unknown): v is PendingDestination {
  const o = v as Record<string, unknown> | null
  return !!o && o.kind === 'studioRoom' && typeof o.slug === 'string' && o.slug.length <= 60 && SLUG.test(o.slug) && typeof o.teamId === 'string' && UUID.test(o.teamId)
}

export function setPending(store: PendingStore, dest: PendingDestination, now = Date.now()): boolean {
  if (!store || !isPending(dest)) return false
  try { store.setItem(PENDING_KEY, JSON.stringify({ ...dest, at: now })); return true } catch { return false }
}

/** Đọc + XOÁ (một lần). Quá hạn / hỏng → null (và xoá). */
export function takePending(store: PendingStore, now = Date.now()): PendingDestination | null {
  if (!store) return null
  try {
    const raw = store.getItem(PENDING_KEY)
    if (raw === null) return null
    store.removeItem(PENDING_KEY)
    const v = JSON.parse(raw) as Record<string, unknown>
    const at = typeof v?.at === 'number' ? v.at : NaN
    if (!(now - at >= 0 && now - at <= PENDING_TTL_MS) || !isPending(v)) return null
    return { kind: 'studioRoom', slug: v.slug as string, teamId: v.teamId as string }
  } catch { return null }
}

export const hasPending = (store: PendingStore): boolean => { try { return store?.getItem(PENDING_KEY) != null } catch { return false } }
export const clearPending = (store: PendingStore): void => { try { store?.removeItem(PENDING_KEY) } catch { /* bỏ qua */ } }
