// Bước C — Studio TeamLab (iframe cùng origin) và MicOwner: quyền micro được GIỮ THEO VÒNG ĐỜI màn Studio, không theo thông báo.
//
// Vì sao không dùng tin nhắn request/release: Studio tự mở micro bằng getUserMedia trong iframe, MicOwner không chặn được lời gọi đó;
// thông báo chỉ "ghi nhận" sau khi đã tranh chấp. Giữ theo vòng đời thì tuần tự được đảm bảo từ cấu trúc:
//   1. màn Studio mở → claimExternal('studio'): chủ đang giữ micro (tuner…) bị nhả và ĐÓNG xong;
//   2. chỉ sau đó iframe mới được nạp (xem StudioPage), nên Studio không thể mở micro trước khi quyền được cấp;
//   3. suốt thời gian Studio mở, chức năng khác xin micro qua MicOwner nhận `busy` — không bao giờ thu hồi phiên thu đang chạy;
//   4. màn Studio đóng (thoát, chuyển màn, huỷ khung) → nhả. Iframe tải lại KHÔNG ảnh hưởng (quyền gắn với màn, không gắn với tài liệu trong iframe).
// Không có bộ đếm giờ, không cần Studio gửi gì: Studio không thể làm kẹt quyền, và tin nhắn trùng/muộn/mất không còn là một dạng lỗi.
import type { MicOwner } from './MicOwner'

export interface StudioHold {
  /** Resolve khi đã giữ được quyền (không bao giờ reject; lỗi MicOwner → vẫn resolve để Studio không bị chặn). */
  ready: Promise<void>
  /** Nhả quyền (idempotent). Gọi trước khi giữ xong thì nhả ngay khi xong. */
  dispose(): void
  readonly state: 'pending' | 'held' | 'released'
}

export function holdForStudio(owner: Pick<MicOwner, 'claimExternal'>): StudioHold {
  let state: StudioHold['state'] = 'pending'
  let disposed = false
  let release: (() => Promise<void>) | null = null
  const ready = owner.claimExternal('studio').then(rel => {
    if (disposed) { void rel().catch(() => {}); return }
    release = rel; state = 'held'
  }, () => { /* MicOwner lỗi: không chặn Studio */ })
  return {
    ready,
    get state() { return state },
    dispose() {
      if (disposed) return
      disposed = true; state = 'released'
      const rel = release; release = null
      if (rel) void rel().catch(() => {})
    },
  }
}
