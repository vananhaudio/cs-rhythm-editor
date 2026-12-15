// Cầu chia sẻ gốc: chỉ https, chỉ title/text/url; huỷ → AbortError (mã web coi là "đã huỷ", không báo lỗi)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nativeShare, sanitizeShare } from '../../src/lib/nativeShare.ts'

test('sanitizeShare: chỉ nhận https; bỏ trường lạ; cắt độ dài', () => {
  assert.deepEqual(sanitizeShare({ title: 'Mùa thu', url: 'https://class.vananhaudio.com/teamlab/song/a-1' }), { title: 'Mùa thu', url: 'https://class.vananhaudio.com/teamlab/song/a-1' })
  assert.equal(sanitizeShare({ url: 'capacitor://localhost/x' }), null)
  assert.equal(sanitizeShare({ url: 'http://class.vananhaudio.com/' }), null)
  assert.equal(sanitizeShare({ url: 'javascript:alert(1)' }), null)
  assert.equal(sanitizeShare({ title: 'x'.repeat(500), url: 'https://a.b/' })!.title!.length, 200)
  assert.equal(sanitizeShare({ ...({ files: [1] } as object), url: 'https://a.b/' } as never)!.hasOwnProperty('files'), false)
})

test('nativeShare: gọi plugin với dữ liệu đã làm sạch; huỷ → AbortError; lỗi khác giữ nguyên', async () => {
  const calls: unknown[] = []
  await nativeShare({ title: 't', url: 'https://class.vananhaudio.com/teamlab/song/a-1' }, { share: async o => { calls.push(o); return { activityType: '' } } })
  assert.deepEqual(calls, [{ title: 't', url: 'https://class.vananhaudio.com/teamlab/song/a-1', dialogTitle: 'Chia sẻ' }])
  await assert.rejects(nativeShare({ url: 'https://a.b/' }, { share: async () => { throw new Error('Share canceled') } }), { name: 'AbortError' })
  await assert.rejects(nativeShare({ url: 'https://a.b/' }, { share: async () => { throw new Error('boom') } }), { message: 'boom' })
  await assert.rejects(nativeShare({ url: 'file:///x' }, { share: async () => ({ activityType: '' }) }), TypeError)
})
