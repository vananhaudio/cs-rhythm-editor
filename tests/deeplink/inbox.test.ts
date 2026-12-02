import { test } from 'node:test'
import assert from 'node:assert/strict'
import { startDeepLinkInbox, type LinkSource } from '../../src/deeplink/deepLinkInbox.ts'
import type { DeepLinkTarget } from '../../src/deeplink/resolveDeepLink.ts'

const A = 'https://class.vananhaudio.com/teamlab/song/bai-a'
const B = 'https://class.vananhaudio.com/teamlab/song/bai-b'
const tick = () => new Promise(r => setTimeout(r, 5))
const memory = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) } }
function fake(launch: string | null, retained?: string) {
  let cb: (u: string) => void = () => undefined
  let removed = 0
  const source: LinkSource = {
    onUrlOpen: async f => { cb = f; if (retained) f(retained); return { remove: () => { removed++ } } },
    getLaunchUrl: async () => launch,
  }
  return { source, emit: (u: string) => cb(u), removed: () => removed }
}
const slugs = (t: DeepLinkTarget[]) => t.map(x => (x.kind === 'publicSong' ? x.slug : x.kind))

test('app đang tắt: link khởi động mở đúng bài', async () => {
  const got: DeepLinkTarget[] = []
  startDeepLinkInbox(fake(A).source, memory(), t => got.push(t))
  await tick()
  assert.deepEqual(slugs(got), ['bai-a'])
})

test('app đang chạy: link mới mở đúng bài; bấm lại cùng link vẫn mở lại', async () => {
  const got: DeepLinkTarget[] = []
  const f = fake(null)
  startDeepLinkInbox(f.source, memory(), t => got.push(t))
  await tick()
  f.emit(A); f.emit(B); f.emit(A)
  assert.deepEqual(slugs(got), ['bai-a', 'bai-b', 'bai-a'])
})

test('webview tải lại: link khởi động cũ KHÔNG tự mở lại', async () => {
  const store = memory()
  const got: DeepLinkTarget[] = []
  startDeepLinkInbox(fake(A).source, store, t => got.push(t))
  await tick()
  startDeepLinkInbox(fake(A).source, store, t => got.push(t))
  await tick()
  assert.deepEqual(slugs(got), ['bai-a'])
})

test('Android: mở bằng A, nhận thêm B, tải lại → không quay về A', async () => {
  const store = memory()
  const got: DeepLinkTarget[] = []
  const f = fake(A, A)
  startDeepLinkInbox(f.source, store, t => got.push(t))
  await tick(); f.emit(B)
  startDeepLinkInbox(fake(A).source, store, t => got.push(t))
  await tick()
  assert.deepEqual(slugs(got), ['bai-a', 'bai-b'])
})

test('sự kiện giữ lại khác link khởi động → sự kiện thắng', async () => {
  const got: DeepLinkTarget[] = []
  startDeepLinkInbox(fake(A, B).source, memory(), t => got.push(t))
  await tick()
  assert.deepEqual(slugs(got), ['bai-b'])
})

test('link lạ bị bỏ qua; plugin lỗi / không có storage không làm hỏng gì; dừng thì gỡ listener', async () => {
  const got: DeepLinkTarget[] = []
  startDeepLinkInbox(fake('https://evil.com/teamlab/song/abc').source, null, t => got.push(t))
  startDeepLinkInbox({ onUrlOpen: async () => { throw new Error('x') }, getLaunchUrl: async () => { throw new Error('y') } }, null, t => got.push(t))
  const f = fake(null)
  const stop = startDeepLinkInbox(f.source, null, t => got.push(t))
  await tick(); stop(); f.emit(A)
  assert.deepEqual(got, [])
  assert.equal(f.removed(), 1)
})

test('link chưa hỗ trợ: hiện màn thoát đúng MỘT lần; webview tải lại không tự mở lại', async () => {
  const store = memory()
  const got: DeepLinkTarget[] = []
  const U = 'https://class.vananhaudio.com/me/chat'
  startDeepLinkInbox(fake(U, U).source, store, t => got.push(t))
  await tick()
  startDeepLinkInbox(fake(U).source, store, t => got.push(t))
  await tick()
  assert.deepEqual(got, [{ kind: 'fallback', reason: 'unsupported', webUrl: U }])
})
