// Hộp thoại/sheet có ô nhập: bám VÙNG NHÌN THẤY THẬT (visualViewport), không bám layout viewport.
//
// Nguyên nhân gốc của "giao diện nhảy lên xuống khi gõ" trên iPhone (app không dùng plugin Keyboard ⇒ WKWebView KHÔNG co khung khi bàn phím mở):
//   • lớp phủ `position: fixed; inset: 0` + thẻ neo đáy bám layout viewport (không co) ⇒ đáy thẻ nằm DƯỚI bàn phím; iOS tự cuộn trang để lộ
//     con trỏ, và mỗi lần nội dung thẻ đổi chiều cao (lọc danh sách khi gõ) iOS lại cuộn bù ⇒ nhảy;
//   • trang nền vẫn cuộn được/đổi chiều cao (thanh Tab ẩn khi bàn phím mở) ⇒ offset cuộn đổi giữa lúc gõ.
// Cơ chế chung: khi có sheet mở, công bố `--vv-top`/`--vv-h` (vị trí + chiều cao vùng nhìn thấy) lên :root; lớp phủ dùng
// `top: var(--vv-top,0px); height: var(--vv-h,100%)` ⇒ lớp phủ LUÔN đúng bằng vùng nhìn thấy, thẻ neo đáy luôn nằm trên bàn phím,
// dù iOS cuộn hay không. Đồng thời khoá cuộn trang nền. Đếm tham chiếu: nhiều sheet cùng mở vẫn đúng.
import { useEffect } from 'react'

export type ViewportBox = { top: number; height: number }

/** Pure — dùng để test. vv thiếu (trình duyệt cũ) → toàn bộ innerHeight. */
export function viewportBox(vv: { height: number; offsetTop: number } | null | undefined, innerHeight: number): ViewportBox {
  const h = vv && Number.isFinite(vv.height) && vv.height > 0 ? vv.height : innerHeight
  const t = vv && Number.isFinite(vv.offsetTop) ? vv.offsetTop : 0
  return { top: Math.max(0, Math.round(t)), height: Math.max(0, Math.round(h)) }
}

let users = 0
let teardown: (() => void) | null = null

function attach(): () => void {
  const root = document.documentElement
  const vv = window.visualViewport ?? null
  let raf = 0
  const write = () => {
    raf = 0
    const b = viewportBox(vv, window.innerHeight)
    root.style.setProperty('--vv-top', `${b.top}px`)
    root.style.setProperty('--vv-h', `${b.height}px`)
  }
  const schedule = () => { if (!raf) raf = window.requestAnimationFrame(write) }
  write()
  vv?.addEventListener('resize', schedule)
  vv?.addEventListener('scroll', schedule)
  window.addEventListener('resize', schedule)
  const prevOverflow = document.body.style.overflow
  document.body.style.overflow = 'hidden'   // trang nền không cuộn phía sau sheet
  return () => {
    if (raf) window.cancelAnimationFrame(raf)
    vv?.removeEventListener('resize', schedule)
    vv?.removeEventListener('scroll', schedule)
    window.removeEventListener('resize', schedule)
    root.style.removeProperty('--vv-top')
    root.style.removeProperty('--vv-h')
    document.body.style.overflow = prevOverflow
  }
}

export function useVisualViewportBox(active = true): void {
  useEffect(() => {
    if (!active || typeof document === 'undefined') return
    if (users++ === 0) teardown = attach()
    return () => { if (--users === 0) { teardown?.(); teardown = null } }
  }, [active])
}

/** Style dùng chung cho lớp phủ toàn màn hình của sheet có ô nhập. */
export const VV_OVERLAY = { position: 'fixed', left: 0, right: 0, top: 'var(--vv-top, 0px)', height: 'var(--vv-h, 100%)' } as const
