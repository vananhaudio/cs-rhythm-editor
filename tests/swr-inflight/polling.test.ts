import test from 'node:test'
import assert from 'node:assert/strict'
// polling.ts dùng document/window → dựng giả tối thiểu cho Node
const g = globalThis as any
g.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} }
g.window = { addEventListener() {}, removeEventListener() {} }
const { startPolling } = await import('../../src/class-social/chat/polling.ts')
const wait = (ms: number) => new Promise(r => setTimeout(r, ms))

test('không opts: chạy NGAY (hành vi cũ)', async () => {
  let n = 0; const stop = startPolling(async () => { n++; return true }, 1000)
  await wait(20); stop(); assert.equal(n, 1)
})
test('startDelayMs: chưa chạy trước hạn, chạy sau hạn; stop trước hạn thì không chạy', async () => {
  let n = 0; const stop = startPolling(async () => { n++; return true }, 1000, { startDelayMs: 60 })
  await wait(20); assert.equal(n, 0); await wait(80); assert.equal(n, 1); stop()
  let m = 0; const s2 = startPolling(async () => { m++; return true }, 1000, { startDelayMs: 50 }); s2(); await wait(90); assert.equal(m, 0)
})
test('jitter nằm trong ±20% và rnd=0.5 giữ nguyên chu kỳ', async () => {
  const seen: number[] = []; const orig = globalThis.setTimeout
  ;(globalThis as any).setTimeout = (fn: any, ms: number) => { seen.push(ms); return orig(fn, 0) }
  let n = 0; const stop = startPolling(async () => (++n < 4), 1000, { jitter: 0.2, rnd: () => 0.5 })
  await new Promise(r => orig(r, 30)); stop(); (globalThis as any).setTimeout = orig
  assert.deepEqual(seen.slice(0, 3), [1000, 1000, 1000])   // rnd=0.5 → hệ số 1.0; sau lỗi mới lùi nhịp (backoff giữ nguyên)
})

test('jitter 20% với rnd cực trị cho 800 / 1200', async () => {
  for (const [r, want] of [[0, 800], [1, 1200]] as const) {
    const seen: number[] = []; const orig = globalThis.setTimeout
    ;(globalThis as any).setTimeout = (fn: any, ms: number) => { seen.push(ms); return orig(fn, 0) }
    const stop = startPolling(async () => true, 1000, { jitter: 0.2, rnd: () => r })
    await new Promise(x => orig(x, 20)); stop(); (globalThis as any).setTimeout = orig
    assert.equal(seen[0], want)
  }
})
