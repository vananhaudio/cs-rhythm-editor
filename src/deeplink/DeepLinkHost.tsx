// Điểm gắn Deep Linking của app native. Nằm NGOÀI mọi cổng đăng nhập/route (như App Update Manager):
// link tới lúc app đang tắt, đang chạy, đã hay chưa đăng nhập đều đi qua đúng một chỗ này.
// Đích CÔNG KHAI mở ngay bằng lớp phủ. (Đích cần đăng nhập — nếu sau này có — phải đi qua cổng đăng nhập, KHÔNG mở ở đây.)
import { Component, useEffect, useState, type ReactNode } from 'react'
import './deepLink.css'
import PublicSongScreen from './PublicSongScreen'
import { startDeepLinkInbox } from './deepLinkInbox'
import { bindAndroidBack, nativeLinkSource } from './native'
import type { DeepLinkTarget } from './resolveDeepLink'
import { activeEmbedId, closeEmbed } from '../class-social/sections/publicationEmbed'
import { PENDING_EVENT, setPending } from './pendingDestination'

const localStore = () => { try { return window.localStorage } catch { return null } }

const sessionStore = () => { try { return window.sessionStorage } catch { return null } }

/** Lỗi ở lớp này không được kéo sập app: bỏ lớp phủ, app bên dưới vẫn dùng bình thường. */
class Guard extends Component<{ children: ReactNode; onError: () => void }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch() { this.props.onError() }
  render() { return this.state.failed ? null : this.props.children }
}

export default function DeepLinkHost() {
  const [open, setOpen] = useState<{ target: DeepLinkTarget; n: number } | null>(null)

  useEffect(() => startDeepLinkInbox(nativeLinkSource, sessionStore(), target => {
    // Đích CẦN ĐĂNG NHẬP (phòng Studio): không mở ở đây. Nhớ lại; khung đã đăng nhập (MobileShell) nhận và mở — chưa đăng nhập thì sau khi đăng nhập.
    if (target.kind === 'studioRoom') {
      if (setPending(localStore(), target)) window.dispatchEvent(new Event(PENDING_EVENT))
      return
    }
    const feed = activeEmbedId()
    if (feed) closeEmbed(feed)   // dừng trình phát đang mở trên Feed — không để hai bài phát chồng nhau
    // Cùng một đích đang mở → giữ nguyên (không nạp lại trình phát đang nghe)
    setOpen(cur => (cur && JSON.stringify(cur.target) === JSON.stringify(target) ? cur : { target, n: (cur?.n ?? 0) + 1 }))
  }), [])

  // Nút Back của Android: CHỈ khi màn này đang mở thì Back = đóng màn; lúc khác hành vi như cũ.
  const isOpen = open !== null
  useEffect(() => (isOpen ? bindAndroidBack(() => setOpen(null)) : undefined), [isOpen])

  if (!open) return null
  return (
    <Guard key={open.n} onError={() => setOpen(null)}>
      <PublicSongScreen target={open.target} onClose={() => setOpen(null)} />
    </Guard>
  )
}
