import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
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

test('MBO 05.4: trang Phòng thu — canonical, og:url, dữ liệu cấu trúc, sitemap cùng MỘT địa chỉ; không bị chặn lập chỉ mục', () => {
  const read = (p: string) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8')
  const html = read('public/phongthu.html'), url = 'https://class.vananhaudio.com/phongthu'
  assert.equal(html.match(/rel="canonical" href="([^"]+)"/)![1], url)
  assert.equal(html.match(/property="og:url" content="([^"]+)"/)![1], url)
  assert.equal(JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1]).url, url)
  assert.ok(read('public/sitemap.xml').includes(`<loc>${url}</loc>`))
  assert.match(html, /<title>Phòng thu âm thầy Văn Anh/)
  assert.doesNotMatch(html, /noindex/)
  assert.doesNotMatch(read('public/robots.txt'), /Disallow: \/(phongthu|teamlab)/)   // trang riêng dùng noindex, máy tìm kiếm phải đọc được header đó
})

test('/phongthu: có phiên → vào thẳng Phòng thu; khách → ở lại trang giới thiệu', () => {
  const html = readFileSync(new URL('../../public/phongthu.html', import.meta.url), 'utf8')
  const script = html.match(/<script>([\s\S]*?)<\/script>/)![1]
  const run = (cookie: string) => { let to = ''; new Function('document', 'location', script)({ cookie }, { replace: (u: string) => { to = u } }); return to }
  for (const c of ['sb-wojmdilyflffvdtpovmq-auth-token=base64-abc', 'a=1; sb-wojmdilyflffvdtpovmq-auth-token.0=xyz']) assert.equal(run(c), '/teamlab/phongthu', c)
  for (const c of ['', 'a=1', 'sb-wojmdilyflffvdtpovmq-auth-token-code-verifier=x']) assert.equal(run(c), '', c)
})
