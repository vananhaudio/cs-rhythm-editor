// Link phòng Studio (https://class.vananhaudio.com/teamlab/band/<slug>/room/studio/<teamId> hoặc tvaguitar://open/…) → mở ĐÚNG phòng trong khung.
// Khung này chỉ mount SAU các cổng đăng nhập ⇒ link tới lúc chưa đăng nhập được nhớ ("đích chờ", pendingDestination) và mở ngay khi vào được khung.
// Quyền không do app quyết: Studio (TeamLab) chạy dưới RLS như khi đi bằng đường khác; không có quyền/không thấy phòng → Studio báo, không lặp.
import { useEffect, useState } from 'react'
import { PENDING_EVENT, clearPending, hasPending, setPending, takePending, type PendingStore } from '../deeplink/pendingDestination'
import { lookupProjectBySlug } from './studioRoomApi'
import { diag, shortId } from '../lib/diagLog'
import { useLatest } from '../lib/useLatest'

const store = (): PendingStore => { try { return window.localStorage } catch { return null } }

export const NOTICE_NOT_FOUND = 'Không tìm thấy phòng Studio này (link sai hoặc phòng không còn công khai).'
export const NOTICE_ERROR = 'Chưa mở được phòng Studio. Kiểm tra mạng rồi bấm lại link.'
export const NOTICE_BUSY = 'Bạn đang ở trong Studio. Thoát Studio rồi bấm lại link để mở phòng mới (không tự đổi phòng để khỏi mất bản đang thu).'

export function useStudioRoomLink(open: (projectId: string, teamId: string) => void, inStudio: () => boolean) {
  const [notice, setNotice] = useState<string | null>(null)
  const openRef = useLatest(open)
  const inStudioRef = useLatest(inStudio)
  useEffect(() => {
    let alive = true
    let busy = false
    const consume = async () => {
      if (busy || !hasPending(store())) return
      if (inStudioRef.current()) { clearPending(store()); setNotice(NOTICE_BUSY); diag('room.link', { ok: false, why: 'in-studio' }); return }
      busy = true
      try {
        const dest = takePending(store())
        if (!dest) return
        const r = await lookupProjectBySlug(dest.slug)
        if (!alive) {
          // Khung bị gỡ/dựng lại giữa lúc tra cứu (đăng nhập xong khung mount lại): trả đích về kho để khung mới nhận, KHÔNG làm mất link
          if (setPending(store(), dest)) window.dispatchEvent(new Event(PENDING_EVENT))
          return
        }
        diag('room.link', { ok: r.ok, why: r.ok ? null : r.reason, room: shortId(dest.teamId) })
        if (r.ok) { setNotice(null); openRef.current(r.projectId, dest.teamId) }
        else {
          if (r.reason === 'error') setPending(store(), dest)   // lỗi mạng: giữ lại để thử lại khi người dùng bấm link hoặc mở lại khung
          setNotice(r.reason === 'error' ? NOTICE_ERROR : NOTICE_NOT_FOUND)
        }
      } finally { busy = false }
    }
    void consume()
    window.addEventListener(PENDING_EVENT, consume)
    return () => { alive = false; window.removeEventListener(PENDING_EVENT, consume) }
  }, [openRef, inStudioRef])
  return { notice, dismiss: () => setNotice(null) }
}
