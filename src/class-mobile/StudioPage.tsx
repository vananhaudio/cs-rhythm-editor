// Studio TeamLab ngay trong Class Mobile (iOS) — iframe CÙNG ORIGIN tới bản TeamLab đóng gói chung (ios-embed/README.md).
// Cùng phiên (localStorage), không Safari, không Header/tab thứ hai của TeamLab (TeamLab ẩn khi có ?classapp=1).
// Quay lại: một nút của khung → nhờ Studio lùi một cấp (Band → bài → phòng), hết cấp thì Studio báo `exit` và khung quay về Ban Nhạc.
import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import {
  INITIAL_STUDIO, STUDIO_READY_TIMEOUT_MS, TO_STUDIO, backAction, parseStudioMessage, reduceStudio, showShellBack, studioSrc,
} from './studioBridge'
import { getMicOwner, micOwnerEnabled, StudioMic, type MicReply } from '../mic'

const online = () => (typeof navigator === 'undefined' ? true : navigator.onLine !== false)

export default function StudioPage({ projectId, onExit, onBackChange }: { projectId?: string | null; onExit: () => void; onBackChange: (back: (() => void) | null) => void }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [st, dispatch] = useReducer(reduceStudio, INITIAL_STUDIO)
  const [attempt, setAttempt] = useState(0)   // đổi → nạp lại iframe

  // Bước C: phối hợp QUYỀN dùng micro với MicOwner (chỉ khi bật cờ). Studio tự thu; ở đây chỉ nhả/chặn các chủ khác.
  const studioMic = useRef<StudioMic | null>(null)
  useEffect(() => {
    if (!micOwnerEnabled()) return
    const sm = new StudioMic(getMicOwner(), (r: MicReply) => frame.current?.contentWindow?.postMessage({ source: TO_STUDIO, ...r }, window.location.origin))
    studioMic.current = sm
    return () => { studioMic.current = null; sm.dispose() }   // đóng màn hình / Thử lại (iframe nạp mới) → nhả
  }, [attempt])

  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      const m = parseStudioMessage(ev, frame.current?.contentWindow, window.location.origin)
      if (!m) return
      if (m.type === 'mic-request') studioMic.current?.request(m.id)
      else if (m.type === 'mic-release') studioMic.current?.releaseId(m.id)
      else if (m.type === 'exit') { studioMic.current?.reset('closed'); onExit() }
      else { if (m.type === 'auth-required') studioMic.current?.reset('closed'); dispatch(m) }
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
      {st.status !== 'offline' && st.status !== 'auth' && (
        <iframe
          key={attempt}
          ref={frame}
          className={'cm-studio' + (st.status === 'ready' ? ' is-ready' : '')}
          title="Studio TeamLab"
          src={studioSrc(projectId)}
          allow="microphone; autoplay; fullscreen"
          onLoad={() => studioMic.current?.reset('reload')}
        />
      )}
    </div>
  )
}
