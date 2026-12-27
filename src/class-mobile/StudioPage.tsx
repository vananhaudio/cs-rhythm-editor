// Studio TeamLab ngay trong Class Mobile (iOS) — iframe CÙNG ORIGIN tới bản TeamLab đóng gói chung (ios-embed/README.md).
// Cùng phiên (localStorage), không Safari, không Header/tab thứ hai của TeamLab (TeamLab ẩn khi có ?classapp=1).
// Quay lại: một nút của khung → nhờ Studio lùi một cấp (Band → bài → phòng), hết cấp thì Studio báo `exit` và khung quay về Ban Nhạc.
import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import {
  INITIAL_STUDIO, STUDIO_READY_TIMEOUT_MS, TO_STUDIO, backAction, parseStudioMessage, reduceStudio, showShellBack, studioSrc,
} from './studioBridge'
import { getMicOwner, holdForStudio, micOwnerEnabled } from '../mic'

/** Quá hạn mà chưa giữ được quyền micro (không nên xảy ra) → vẫn mở Studio, không bao giờ chặn học sinh. */
const MIC_HOLD_CAP_MS = 1500

const online = () => (typeof navigator === 'undefined' ? true : navigator.onLine !== false)

export default function StudioPage({ projectId, teamId, entry, onExit, onBackChange }: { projectId?: string | null; teamId?: string | null; entry?: boolean; onExit: () => void; onBackChange: (back: (() => void) | null) => void }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [st, dispatch] = useReducer(reduceStudio, INITIAL_STUDIO)
  const [attempt, setAttempt] = useState(0)   // đổi → nạp lại iframe

  // Bước C: quyền micro gắn với MÀN Studio (không phải với tài liệu trong iframe): giữ trước khi nạp iframe, nhả khi đóng màn.
  // Tải lại iframe / "Thử lại" không đụng tới quyền. Cờ tắt → bỏ qua hoàn toàn (hành vi 1.8.x).
  const [micReady, setMicReady] = useState(() => !micOwnerEnabled())
  useEffect(() => {
    if (!micOwnerEnabled()) return
    const hold = holdForStudio(getMicOwner())
    const t = window.setTimeout(() => setMicReady(true), MIC_HOLD_CAP_MS)
    void hold.ready.then(() => setMicReady(true))
    return () => { window.clearTimeout(t); hold.dispose() }
  }, [])

  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      const m = parseStudioMessage(ev, frame.current?.contentWindow, window.location.origin)
      if (!m) return
      if (m.type === 'exit') onExit()
      else dispatch(m)
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [onExit])

  // Không thấy `ready` đúng hạn (mạng/Supabase lỗi) → báo lỗi; mất mạng → báo ngay
  useEffect(() => {
    if (!online()) { dispatch({ type: 'offline' }); return }
    const t = window.setTimeout(() => dispatch({ type: 'timeout' }), STUDIO_READY_TIMEOUT_MS)
    return () => window.clearTimeout(t)
  }, [attempt])

  const back = useCallback(() => {
    if (backAction(st) === 'ask-studio') frame.current?.contentWindow?.postMessage({ source: TO_STUDIO, type: 'back' }, window.location.origin)
    else onExit()
  }, [st, onExit])
  // "‹" trên thanh của khung: chỉ khi Studio chưa có nút quay lại riêng (hoặc đang tải/lỗi) — không bao giờ hai nút
  useEffect(() => { onBackChange(showShellBack(st) ? back : null) }, [st, back, onBackChange])
  useEffect(() => () => onBackChange(null), [onBackChange])
  const retry = () => { dispatch({ type: 'retry' }); setAttempt(a => a + 1) }

  const failed = st.status === 'error' || st.status === 'offline' || st.status === 'auth'
  return (
    <div className="cm-studio-wrap">
      {failed && (
        <div className="cm-error" role="alert" style={{ margin: '12px 16px' }}>
          <span>
            {st.status === 'offline' && 'Không có mạng. Kiểm tra kết nối rồi thử lại.'}
            {st.status === 'error' && 'Chưa mở được Studio. Kiểm tra mạng rồi thử lại.'}
            {st.status === 'auth' && 'Studio chưa nhận được phiên đăng nhập của bạn (hết hạn hoặc không đủ quyền). Quay lại rồi đăng nhập lại nếu cần.'}
          </span>
          <button type="button" onClick={retry}>Thử lại</button>
        </div>
      )}
      {st.status === 'loading' && <div className="cm-skeleton" role="status" aria-label="Đang mở Studio" style={{ margin: '12px 16px' }} />}
      {micReady && st.status !== 'offline' && st.status !== 'auth' && (
        <iframe
          key={attempt}
          ref={frame}
          className={'cm-studio' + (st.status === 'ready' ? ' is-ready' : '')}
          title="Studio TeamLab"
          src={studioSrc(projectId, teamId, entry)}
          allow="microphone; autoplay; fullscreen"
        />
      )}
    </div>
  )
}
