// Chỉ chạy trong app native: giữ giờ, pin, sóng luôn đọc được trên mọi màn (sáng cũng như tối do thiết kế).
import { SystemBars, SystemBarType, SystemBarsStyle } from '@capacitor/core'
import { averageGradient, composite, pickTone, type Rgba, type Tone } from './statusBarTone'

const MIN_GAP_MS = 150
const cache = new Map<string, Rgba | null>()
let ctx: CanvasRenderingContext2D | null = null

/** Đổi MỌI cú pháp màu CSS (rgb, oklch, color()…) về RGBA bằng chính trình duyệt. */
function parseColor(css: string): Rgba | null {
  const hit = cache.get(css)
  if (hit !== undefined) return hit
  let out: Rgba | null = null
  ctx ??= Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })
  if (ctx) {
    ctx.clearRect(0, 0, 1, 1)
    ctx.fillStyle = 'rgba(0,0,0,0)'
    ctx.fillStyle = css
    ctx.fillRect(0, 0, 1, 1)
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data
    out = [r, g, b, a / 255]
  }
  if (cache.size > 500) cache.clear()
  cache.set(css, out)
  return out
}

function layersAt(x: number, y: number): Rgba[] {
  const stack = document.elementsFromPoint(x, y)
  for (const root of [document.body, document.documentElement]) if (!stack.includes(root)) stack.push(root)
  const layers: Rgba[] = []
  for (const el of stack) {
    let opacity = 1
    for (let n: Element | null = el; n; n = n.parentElement) opacity *= Number(getComputedStyle(n).opacity || 1)
    if (opacity < 0.02) continue
    const s = getComputedStyle(el)
    // ảnh gradient nằm TRÊN màu nền của cùng phần tử
    for (const c of [averageGradient(s.backgroundImage, parseColor), parseColor(s.backgroundColor)]) {
      if (c && c[3] > 0) layers.push([c[0], c[1], c[2], c[3] * opacity])
    }
    if (layers.some(l => l[3] >= 0.995)) break
  }
  return layers
}

/** probe cao bằng vùng thanh trạng thái mà trang web đang vẽ bên dưới. 0 = hệ điều hành tự vẽ nền thanh (Android cũ). */
function currentTone(probe: HTMLElement): Tone {
  const top = probe.offsetHeight
  if (top <= 0) return 'dark-text'   // nền thanh là màu cửa sổ native (trắng — xem styles.xml)
  const y = Math.max(2, Math.round(top / 2))
  return pickTone([0.12, 0.88].map(f => composite(layersAt(Math.round(window.innerWidth * f), y))))
}

export function startStatusBarSync(): () => void {
  const probe = document.createElement('div')
  probe.setAttribute('aria-hidden', 'true')
  probe.style.cssText = 'position:fixed;top:0;left:0;width:0;visibility:hidden;pointer-events:none;height:var(--safe-area-inset-top, env(safe-area-inset-top, 0px))'
  document.body.appendChild(probe)

  let applied: Tone | null = null
  let timer = 0, settle = 0, last = 0
  const apply = () => {
    timer = 0; last = performance.now()
    try {
      const tone = currentTone(probe)
      if (tone === applied) return
      applied = tone
      // SystemBarsStyle.Light = nội dung TỐI cho nền sáng · Dark = nội dung SÁNG cho nền tối
      void SystemBars.setStyle({ style: tone === 'dark-text' ? SystemBarsStyle.Light : SystemBarsStyle.Dark, bar: SystemBarType.StatusBar })
        .catch(() => { applied = null })
    } catch { /* không đọc được nền → giữ nguyên, không bao giờ làm hỏng màn hình */ }
  }
  const schedule = () => {
    if (!timer) timer = window.setTimeout(apply, Math.max(30, MIN_GAP_MS - (performance.now() - last)))
    // lượt chốt sau khi hiệu ứng chuyển màn / tải trễ kết thúc
    window.clearTimeout(settle)
    settle = window.setTimeout(apply, 600)
  }

  const observer = new MutationObserver(schedule)
  observer.observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['style', 'class', 'hidden', 'open'] })
  const events = ['scroll', 'resize', 'orientationchange', 'popstate', 'transitionend', 'animationend', 'load', 'visibilitychange'] as const
  for (const e of events) window.addEventListener(e, schedule, { capture: true, passive: true })
  const slow = window.setInterval(schedule, 2000)   // ảnh/phông tải muộn không phát sự kiện nào ở trên
  schedule()

  return () => {
    observer.disconnect(); window.clearTimeout(timer); window.clearTimeout(settle); window.clearInterval(slow)
    for (const e of events) window.removeEventListener(e, schedule, { capture: true })
    probe.remove()
  }
}
