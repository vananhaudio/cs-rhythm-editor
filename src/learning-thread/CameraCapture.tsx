// Chụp ảnh bằng CAMERA THẬT: màn xem trước trực tiếp → Chụp → xem ảnh vừa chụp → «Chụp lại» hoặc «Dùng ảnh này».
// Không có camera / chưa cấp quyền → lời hướng dẫn rõ + vẫn còn «Chọn ảnh». Tắt camera ngay khi đóng.
import { useEffect, useRef, useState } from 'react'
import { camErrorText, openCamera, snapFrame } from './mediaCapture'

export default function CameraCapture({ onUse, onClose }: { onUse: (f: File) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const stream = useRef<MediaStream | null>(null)
  const [state, setState] = useState<'opening' | 'live' | 'error'>('opening')
  const [error, setError] = useState<string | null>(null)
  const [shot, setShot] = useState<{ file: File; url: string } | null>(null)

  const stop = () => { stream.current?.getTracks().forEach(t => t.stop()); stream.current = null }
  const start = async () => {
    setState('opening'); setError(null)
    try {
      const s = await openCamera(); stream.current = s
      if (video.current) { video.current.srcObject = s; try { await video.current.play?.() } catch { /* autoplay đã bật; play() lỗi không chặn xem trước */ } }
      setState('live')
    } catch (e) { stop(); setError(camErrorText(e)); setState('error') }
  }
  useEffect(() => { void start(); return () => { stop() } }, [])   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (shot) URL.revokeObjectURL(shot.url) }, [shot])

  async function snap() {
    if (!video.current) return
    const f = await snapFrame(video.current)
    if (!f) { setError('Camera chưa sẵn sàng, thử lại sau một giây.'); return }
    setError(null); setShot({ file: f, url: URL.createObjectURL(f) })
  }
  const retake = () => { setShot(null) }
  const close = () => { stop(); onClose() }

  return (
    <div className="lt-cam" role="dialog" aria-modal="true" aria-label="Chụp ảnh" data-testid="lt-cam-dialog">
      <div className="lt-cam-box">
        {state === 'error'
          ? <p className="lt-error" role="alert" data-testid="lt-cam-error">{error}</p>
          : (
            <div className="lt-cam-stage">
              {/* video luôn mounted để giữ luồng; ảnh vừa chụp phủ lên */}
              <video ref={video} playsInline muted autoPlay data-testid="lt-cam-video" style={{ display: shot ? 'none' : 'block' }} />
              {shot && <img src={shot.url} alt="Ảnh vừa chụp" data-testid="lt-cam-shot" />}
              {state === 'opening' && <p className="lt-note" role="status">Đang mở camera…</p>}
            </div>
          )}
        {error && state !== 'error' && <p className="lt-error" role="alert">{error}</p>}
        <div className="lt-cam-btns">
          {state === 'error' && <button type="button" className="lt-btn" onClick={() => void start()}>Thử lại</button>}
          {state === 'live' && !shot && <button type="button" className="lt-btn is-primary" onClick={() => void snap()} data-testid="lt-cam-snap">📸 Chụp</button>}
          {shot && <>
            <button type="button" className="lt-btn" onClick={retake} data-testid="lt-cam-retake">Chụp lại</button>
            <button type="button" className="lt-btn is-primary" onClick={() => { stop(); onUse(shot.file) }} data-testid="lt-cam-use">Dùng ảnh này</button>
          </>}
          <button type="button" className="lt-btn is-ghost" onClick={close} data-testid="lt-cam-close">Đóng</button>
        </div>
      </div>
    </div>
  )
}
