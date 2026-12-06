// Vòng lặp polling THUẦN (không mạng/supabase) — tách riêng để test được trong Node.
export type Unsubscribe = () => void

export const POLL_MS = { unread: 30_000, list: 15_000, conversation: 4_000, maxBackoff: 60_000 } as const

/** Vòng lặp polling dùng chung. tick trả true = thành công. Trả về hàm dừng. */
/** CLASS_PERF_V1 — tuỳ chọn CHO POLLING NỀN (huy hiệu): hoãn lần chạy đầu để việc học được ưu tiên, và nhiễu ±jitter chu kỳ để máy khách không đồng bộ.
 *  Không truyền opts = hành vi cũ y nguyên. `rnd` để test. */
export type PollOpts = { startDelayMs?: number; jitter?: number; rnd?: () => number }

export function startPolling(tick: () => Promise<boolean>, everyMs: number, opts: PollOpts = {}): Unsubscribe {
  const rnd = opts.rnd ?? Math.random
  const jit = (ms: number) => opts.jitter ? Math.max(0, Math.round(ms * (1 + (rnd() * 2 - 1) * opts.jitter))) : ms
  let stopped = false
  let timer: ReturnType<typeof setTimeout> | null = null
  let running = false
  let delay = everyMs
  const visible = () => typeof document === 'undefined' || document.visibilityState !== 'hidden'
  const clear = () => { if (timer) { clearTimeout(timer); timer = null } }
  const schedule = () => { clear(); if (!stopped && visible()) timer = setTimeout(run, jit(delay)) }
  const run = async () => {
    clear()
    if (stopped || running || !visible()) return
    running = true
    const ok = await tick().catch(() => false)
    running = false
    delay = ok ? everyMs : Math.min(delay * 2, POLL_MS.maxBackoff)
    schedule()
  }
  const wake = () => { if (visible()) { delay = everyMs; void run() } else clear() }
  document.addEventListener('visibilitychange', wake)
  window.addEventListener('focus', wake)
  if (opts.startDelayMs && opts.startDelayMs > 0) timer = setTimeout(run, jit(opts.startDelayMs)); else void run()
  return () => {
    stopped = true
    clear()
    document.removeEventListener('visibilitychange', wake)
    window.removeEventListener('focus', wake)
  }
}

