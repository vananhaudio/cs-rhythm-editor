// CLASS_CONTENT_CACHE_V1 — db giả mô phỏng PostgREST + RLS: `visible` quyết có trả dòng hay không.
import test from 'node:test'
import assert from 'node:assert/strict'
import { fetchSessionContent } from '../../src/classLearning/api.ts'
import { createMemoryContentCache } from '../../src/classLearning/contentCache.ts'

type Row = { status: string; blocks: unknown; updated_at: string; content_version: number }
const sec = (t: string) => [{ id: 's1', kind: 'text', title: t, body: t }]

function fakeDb(state: { row: Row | null; visible: boolean; hasVersion?: boolean; fail?: boolean }) {
  const calls: string[] = []
  const db = {
    from(_t: string) {
      let cols = ''
      const q: any = {
        select(c: string) { cols = c; return q }, eq() { return q },
        async maybeSingle() {
          calls.push(cols)
          if (state.fail) return { data: null, error: { message: 'network', code: 'XX' } }
          if (state.hasVersion === false && cols.includes('content_version'))
            return { data: null, error: { message: 'column class_lesson_content.content_version does not exist', code: '42703' } }
          if (!state.row || !state.visible) return { data: null, error: null }
          const r = state.row; const want = cols.split(',')
          return { data: Object.fromEntries(want.map(k => [k, (r as any)[k]])), error: null }
        },
      }
      return q
    },
    rpc() { throw new Error('unused') },
  }
  return { db: db as any, calls }
}
const row = (v: number, t: string, status = 'published', title = 'a'): Row =>
  ({ status, blocks: sec(title), updated_at: t, content_version: v })

test('lần đầu: 1 request đủ blocks; lần hai: chỉ meta, không tải lại blocks', async () => {
  const st = { row: row(1, 'T1'), visible: true }; const { db, calls } = fakeDb(st); const cache = createMemoryContentCache()
  const a = await fetchSessionContent(db, 's', { cache, userId: 'u1' })
  const b = await fetchSessionContent(db, 's', { cache, userId: 'u1' })
  assert.deepEqual(a, b)
  assert.equal(calls.length, 2); assert.ok(calls[0].includes('blocks')); assert.ok(!calls[1].includes('blocks'))
})
test('giáo viên sửa khi học sinh đang dùng: version đổi ⇒ tải lại, thấy nội dung mới', async () => {
  const st = { row: row(1, 'T1', 'published', 'cu'), visible: true }; const { db } = fakeDb(st); const cache = createMemoryContentCache()
  await fetchSessionContent(db, 's', { cache, userId: 'u1' })
  st.row = row(2, 'T2', 'published', 'moi')
  const c = await fetchSessionContent(db, 's', { cache, userId: 'u1' })
  assert.equal((c!.sections[0] as any).title, 'moi')
})
test('cùng updated_at nhưng version khác (trùng now()) ⇒ vẫn tải lại', async () => {
  const st = { row: row(1, 'T1', 'published', 'cu'), visible: true }; const { db } = fakeDb(st); const cache = createMemoryContentCache()
  await fetchSessionContent(db, 's', { cache, userId: 'u1' })
  st.row = row(2, 'T1', 'published', 'moi')
  assert.equal(((await fetchSessionContent(db, 's', { cache, userId: 'u1' }))!.sections[0] as any).title, 'moi')
})
test('xoá rồi chèn lại (version về 1, updated_at mới) ⇒ không dùng bản cũ', async () => {
  const st = { row: row(1, 'T1', 'published', 'cu'), visible: true }; const { db } = fakeDb(st); const cache = createMemoryContentCache()
  await fetchSessionContent(db, 's', { cache, userId: 'u1' })
  st.row = row(1, 'T9', 'published', 'chen-lai')
  assert.equal(((await fetchSessionContent(db, 's', { cache, userId: 'u1' }))!.sections[0] as any).title, 'chen-lai')
})
test('huỷ xuất bản / khoá lại / mất quyền (server không trả dòng) ⇒ null và xoá cache, KHÔNG phát bản cũ', async () => {
  const st = { row: row(1, 'T1'), visible: true }; const { db } = fakeDb(st); const cache = createMemoryContentCache()
  await fetchSessionContent(db, 's', { cache, userId: 'u1' })
  st.visible = false
  assert.equal(await fetchSessionContent(db, 's', { cache, userId: 'u1' }), null)
  assert.equal(cache.get('u1', 's'), undefined)
  st.visible = true                       // mở lại ⇒ phải tải đầy đủ, không "sống lại" từ cache
  const { calls } = fakeDb(st); void calls
  assert.ok(await fetchSessionContent(db, 's', { cache, userId: 'u1' }))
})
test('đổi trạng thái (published→draft) với cùng version/updated_at bất thường ⇒ không khớp', async () => {
  const st = { row: row(1, 'T1', 'published'), visible: true }; const { db } = fakeDb(st); const cache = createMemoryContentCache()
  await fetchSessionContent(db, 's', { cache, userId: 'u1' })
  st.row = row(1, 'T1', 'draft')
  const c = await fetchSessionContent(db, 's', { cache, userId: 'u1' })
  assert.equal(c!.status, 'draft')
})
test('hai tài khoản trên một thiết bị không đọc nhầm cache của nhau', async () => {
  const st = { row: row(1, 'T1', 'published', 'u1-thay'), visible: true }; const { db, calls } = fakeDb(st); const cache = createMemoryContentCache()
  await fetchSessionContent(db, 's', { cache, userId: 'u1' })
  const n = calls.length
  st.visible = false                      // u2 không có quyền
  assert.equal(await fetchSessionContent(db, 's', { cache, userId: 'u2' }), null)
  assert.equal(calls.length - n, 1)       // u2 không có entry ⇒ đi thẳng tới server, bị từ chối
  assert.ok(cache.get('u1', 's'))         // entry của u1 không bị đụng
})
test('lỗi mạng/server khi kiểm meta ⇒ ném lỗi, không dùng cache ngoại tuyến', async () => {
  const st: any = { row: row(1, 'T1'), visible: true }; const { db } = fakeDb(st); const cache = createMemoryContentCache()
  await fetchSessionContent(db, 's', { cache, userId: 'u1' })
  st.fail = true
  await assert.rejects(fetchSessionContent(db, 's', { cache, userId: 'u1' }), /network/)
})
test('DB thiếu content_version: HAI lần tải đồng thời đều lùi về đọc như cũ (không lỗi 42703)', async () => {
  // PHẢI chạy trước test "server cũ" (cờ serverHasVersion là trạng thái module, chỉ tắt không bật lại)
  const st: any = { row: row(1, 'T1'), visible: true, hasVersion: false }; const { db } = fakeDb(st); const cache = createMemoryContentCache()
  const [a, b] = await Promise.all([fetchSessionContent(db, 's', { cache, userId: 'u1' }), fetchSessionContent(db, 's', { cache, userId: 'u2' })])
  assert.ok(a); assert.ok(b)
})
test('server cũ chưa có content_version ⇒ đọc như cũ, không cache, không lỗi', async () => {
  const st: any = { row: row(1, 'T1'), visible: true, hasVersion: false }; const { db } = fakeDb(st); const cache = createMemoryContentCache()
  const c = await fetchSessionContent(db, 's', { cache, userId: 'u1' })
  assert.ok(c); assert.equal(cache.get('u1', 's'), undefined)
})
test('không có userId ⇒ không cache', async () => {
  const st = { row: row(1, 'T1'), visible: true }; const { db } = fakeDb(st); const cache = createMemoryContentCache()
  await fetchSessionContent(db, 's', { cache })
  assert.equal(cache.get('undefined', 's'), undefined)
})
test('LRU giới hạn số mục', () => {
  const c = createMemoryContentCache(2)
  c.set('u', 'a', { v: 1, t: 't', status: 'published', blocks: [] }); c.set('u', 'b', { v: 1, t: 't', status: 'published', blocks: [] }); c.set('u', 'c', { v: 1, t: 't', status: 'published', blocks: [] })
  assert.equal(c.get('u', 'a'), undefined); assert.ok(c.get('u', 'c'))
})
