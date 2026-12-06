import test from 'node:test'
import assert from 'node:assert/strict'
import { coalesce, _pendingCount } from '../../src/class-social/swr/inflight.ts'

test('3 yêu cầu đồng thời cùng khoá → server chỉ bị gọi 1 lần, cả 3 nhận cùng kết quả', async () => {
  let calls = 0
  const run = () => new Promise<number>(r => setTimeout(() => { calls++; r(42) }, 20))
  const out = await Promise.all([coalesce('k', run), coalesce('k', run), coalesce('k', run)])
  assert.deepEqual(out, [42, 42, 42]); assert.equal(calls, 1); assert.equal(_pendingCount(), 0)
})
test('không có TTL: yêu cầu SAU khi xong luôn gọi server lại (dữ liệu không cũ hơn)', async () => {
  let calls = 0
  const run = async () => ++calls
  assert.equal(await coalesce('k2', run), 1)
  assert.equal(await coalesce('k2', run), 2)
})
test('khoá khác nhau không gộp (lớp A ≠ lớp B)', async () => {
  let calls = 0
  const run = async () => { calls++; await new Promise(r => setTimeout(r, 10)); return calls }
  await Promise.all([coalesce('class:A:learning', run), coalesce('class:B:learning', run)])
  assert.equal(calls, 2)
})
test('lỗi được chia sẻ nhưng khoá được giải phóng → thử lại được', async () => {
  let calls = 0
  const bad = async () => { calls++; throw new Error('x') }
  await assert.rejects(Promise.all([coalesce('e', bad), coalesce('e', bad)]))
  assert.equal(calls, 1); assert.equal(_pendingCount(), 0)
  assert.equal(await coalesce('e', async () => 'ok'), 'ok')
})
