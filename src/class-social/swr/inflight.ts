// CLASS_PERF_V1 — gộp các yêu cầu ĐỒNG THỜI cùng khoá thành MỘT lần gọi server.
// Không có TTL: sau khi lần gọi kết thúc, khoá được xoá ngay → lần sau luôn hỏi server lại (không bao giờ cho dữ liệu cũ hơn lần gọi đang bay).
// Dùng cho đọc thuần (class_learning_state, chi tiết lớp, danh sách buổi…) — khi 3 thành phần cùng mở một lớp, server chỉ làm 1 lần.
const pending = new Map<string, Promise<unknown>>()

export function coalesce<T>(key: string, run: () => Promise<T>): Promise<T> {
  const cur = pending.get(key)
  if (cur) return cur as Promise<T>
  const p = run().finally(() => { if (pending.get(key) === p) pending.delete(key) })
  pending.set(key, p)
  return p
}

/** Chỉ để kiểm thử. */
export const _pendingCount = () => pending.size
