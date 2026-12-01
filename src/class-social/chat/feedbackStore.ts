// Phản hồi bài trả HIỆN THÊM trong Trò chuyện — không phải nguồn dữ liệu mới: cùng RPC class_system_notices + cùng con trỏ đã đọc
// (class_system_notice_mark_read) với mục Thông báo. Một kho nhỏ ở shell nuôi CẢ khu phản hồi lẫn số trên tab Trò chuyện.
// Logic thuần (nguồn được tiêm vào) để test không cần React/mạng.
//   • Tải lại khi tóm tắt đang polling đổi (lastSeq / unread) — tức là có thông báo mới hoặc đã đọc ở nơi khác (chuông, thiết bị khác).
//   • Chỉ trong NOTICE_SCAN thông báo gần nhất (trần của RPC; Owner chấp nhận 30/11).
import { applyReadCursor, feedbackNotices, type SystemNotice, type SystemSummary } from './chatModel'
import type { Result } from '../posts/postsApi'

/** Trần p_limit của RPC class_system_notices */
export const NOTICE_SCAN = 100

export type FeedbackSource = {
  list: () => Promise<Result<SystemNotice[]>>
  markRead: (seq: number) => Promise<Result<number>>
}

export function createFeedbackStore(source: FeedbackSource) {
  let raw: SystemNotice[] = []
  let view: SystemNotice[] = []
  let cursor = 0          // đã đọc trên máy này (lạc quan) — kết quả tải về cũ hơn không được "bỏ đọc" lại
  let wanted = ''         // khoá tóm tắt mới nhất cần có
  let loaded = ''         // khoá đã tải xong
  let loading = ''        // khoá đang tải
  let generation = 0      // chỉ nhận kết quả của lượt tải mới nhất
  const listeners = new Set<() => void>()

  const publish = () => { view = applyReadCursor(raw, cursor); listeners.forEach(f => f()) }

  async function load(key: string) {
    const mine = ++generation
    loading = key
    const r = await source.list()
    if (mine !== generation) return
    loading = ''
    if (!r.ok) return     // giữ dữ liệu cũ; lượt polling sau gọi sync() lại sẽ thử tiếp
    loaded = key
    raw = feedbackNotices(r.value)
    publish()
  }

  return {
    subscribe(f: () => void) { listeners.add(f); return () => { listeners.delete(f) } },
    getSnapshot: () => view,
    /** Gọi mỗi khi có tóm tắt mới. null = tạm không lấy được tóm tắt → giữ nguyên. */
    sync(summary: SystemSummary | null): Promise<void> {
      if (!summary) return Promise.resolve()
      if (!summary.lastSeq) {
        generation++; wanted = loaded = loading = ''
        if (raw.length) { raw = []; publish() }
        return Promise.resolve()
      }
      wanted = `${summary.lastSeq}:${summary.unread}`
      if (wanted === loaded || wanted === loading) return Promise.resolve()
      return load(wanted)
    },
    /** Đọc đến seq (cùng ngữ nghĩa mục Thông báo: mọi thông báo cũ hơn cũng thành đã đọc). Lỗi → trả lại trạng thái cũ. */
    async markRead(seq: number): Promise<boolean> {
      if (!(seq > cursor)) return false
      const prev = cursor
      cursor = seq
      publish()
      const r = await source.markRead(seq)
      if (!r.ok && cursor === seq) { cursor = prev; publish() }
      return r.ok
    },
  }
}
