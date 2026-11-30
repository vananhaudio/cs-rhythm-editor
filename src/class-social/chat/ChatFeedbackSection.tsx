// Khu "Phản hồi bài trả" ở đầu Trò chuyện. Thuần trình bày: mỗi dòng là ĐÚNG component Notice của mục Thông báo.
// Gọn: mặc định chỉ hiện phản hồi chưa đọc (tối đa 3), đọc hết thì 1 phản hồi mới nhất; phần còn lại mở tại chỗ.
import { useState } from 'react'
import { Notice } from './SystemNoticeItem'
import { FEEDBACK_TITLE, visibleFeedback, type SystemNotice } from './chatModel'

export default function ChatFeedbackSection({ items, unreadOnly, onOpen, initialExpanded = false }: {
  /** Mới nhất trước (feedbackNotices) */
  items: SystemNotice[]
  unreadOnly: boolean
  onOpen: (n: SystemNotice) => void
  initialExpanded?: boolean
}) {
  const [expanded, setExpanded] = useState(initialExpanded)
  const shown = visibleFeedback(items, { expanded, unreadOnly })
  if (shown.length === 0) return null
  const total = unreadOnly ? items.filter(n => n.unread).length : items.length
  const unread = items.filter(n => n.unread).length
  const hiddenUnread = unread - shown.filter(n => n.unread).length
  const canToggle = expanded || total > shown.length

  return (
    <section className="cs-chat-fb" aria-label={FEEDBACK_TITLE} data-testid="chat-feedback">
      <h2 className="cs-inbox-sec">
        {FEEDBACK_TITLE}
        {unread > 0 && <span className="cs-inbox-chip-n" aria-label={`${unread} chưa đọc`}>{unread > 99 ? '99+' : unread}</span>}
      </h2>
      <div className="cs-chat-fb-list">
        {shown.map(n => <Notice key={n.seq} n={n} onOpen={() => onOpen(n)} />)}
      </div>
      {canToggle && (
        <button type="button" className="cs-chat-fb-more" aria-expanded={expanded} onClick={() => setExpanded(x => !x)} data-testid="chat-feedback-toggle">
          {expanded ? 'Thu gọn' : hiddenUnread > 0 ? `Xem tất cả phản hồi (còn ${hiddenUnread} chưa đọc)` : 'Xem tất cả phản hồi'}
        </button>
      )}
    </section>
  )
}
