// Bước C — điều phối QUYỀN SỞ HỮU micro giữa MicOwner (app) và TeamLab Studio (iframe cùng origin).
// Studio TỰ quản lý cấu hình và quy trình thu; ở đây chỉ nhận thông báo "Studio đang dùng micro" để nhả/chặn các chủ khác.
// Không có bộ đếm giờ: Studio có thể thu rất lâu; quyền chỉ mất khi (a) Studio báo nhả, (b) Studio tải lại / đóng / thoát, (c) khung bị huỷ.
// Hết thảy đều đi qua reset()/dispose(), nên micro không bao giờ bị giữ vĩnh viễn khi khung đã đi.
import type { MicOwner } from './MicOwner'

export type MicReply =
  | { type: 'mic-grant'; id: string }
  | { type: 'mic-denied'; id: string; reason: 'failed' }
  | { type: 'mic-revoked'; id: string; reason: 'reload' | 'closed' }

export class StudioMic {
  private id: string | null = null
  private release: (() => Promise<void>) | null = null
  private gen = 0
  private owner: Pick<MicOwner, 'claimExternal'>
  private post: (m: MicReply) => void
  constructor(owner: Pick<MicOwner, 'claimExternal'>, post: (m: MicReply) => void) { this.owner = owner; this.post = post }

  /** Đang giữ (đã được MicOwner xác nhận) hay đang chờ nhận. */
  get state(): 'idle' | 'pending' | 'held' { return this.id === null ? 'idle' : this.release ? 'held' : 'pending' }
  get holder(): string | null { return this.id }

  /** Trùng id → chỉ xác nhận lại (không nhận hai lần). Id mới khi đang giữ → cùng một quyền, đổi id. */
  request(id: string): void {
    if (this.id !== null) {
      this.id = id
      if (this.release) this.post({ type: 'mic-grant', id })
      return
    }
    this.id = id
    const g = ++this.gen
    this.owner.claimExternal('studio').then(rel => {
      if (g !== this.gen || this.id === null) { void rel().catch(() => {}); return }   // đã nhả/reset trong lúc chờ
      this.release = rel
      this.post({ type: 'mic-grant', id: this.id })
    }, () => {
      if (g !== this.gen || this.id === null) return
      const id2 = this.id; this.id = null
      this.post({ type: 'mic-denied', id: id2, reason: 'failed' })
    })
  }

  /** Nhả theo id: id cũ/muộn/trùng thì bỏ qua (không nhả nhầm lượt thu mới). */
  releaseId(id: string): void {
    if (this.id !== id) return
    this.drop()
  }

  /** Khung đi mất hoặc tải lại: nhả vô điều kiện, báo cho Studio (nếu còn nghe). */
  reset(reason: 'reload' | 'closed'): void {
    const id = this.id
    if (id === null) return
    this.drop()
    this.post({ type: 'mic-revoked', id, reason })
  }

  dispose(): void { this.drop() }

  private drop(): void {
    const rel = this.release
    this.release = null; this.id = null; this.gen++
    if (rel) void rel().catch(() => {})
  }
}
