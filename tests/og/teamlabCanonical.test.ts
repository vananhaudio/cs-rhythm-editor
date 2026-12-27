import { test } from 'node:test'
import assert from 'node:assert/strict'
import handler, { teamlabHeaders } from '../../netlify/edge-functions/teamlab-canonical.ts'

const upstream = () => new Headers({ 'content-type': 'text/html; charset=UTF-8', link: '<https://timming.vananhaudio.com/teamlab/>; rel="canonical"' })

test('canonical luôn là class.vananhaudio.com, đúng đường dẫn', () => {
  for (const [path, want] of [['/teamlab', '/teamlab/'], ['/teamlab/', '/teamlab/'], ['/teamlab/index.html', '/teamlab/'], ['/teamlab/song/ly-cay-bong-1', '/teamlab/song/ly-cay-bong-1']])
    assert.equal(teamlabHeaders(path, upstream()).get('link'), `<https://class.vananhaudio.com${want}>; rel="canonical"`, path)
})
test('chỉ khu cần đăng nhập bị noindex; trang công khai giữ nguyên', () => {
  for (const p of ['/teamlab/phongthu', '/teamlab/phongthu/', '/teamlab/band/x/room', '/teamlab/band/x/room/studio/abc']) assert.equal(teamlabHeaders(p, upstream()).get('x-robots-tag'), 'noindex, nofollow', p)
  for (const p of ['/teamlab/', '/teamlab/song/abc', '/teamlab/band/x', '/teamlab/band/room-moi']) assert.equal(teamlabHeaders(p, upstream()).get('x-robots-tag'), null, p)
})
test('không đụng tệp không phải HTML', async () => {
  const js = new Response('x', { headers: { 'content-type': 'text/javascript', link: 'giu-nguyen' } })
  assert.equal((await handler(new Request('https://class.vananhaudio.com/teamlab/a.js'), { next: async () => js })).headers.get('link'), 'giu-nguyen')
})
