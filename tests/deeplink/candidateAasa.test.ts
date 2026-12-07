// Ứng viên AASA phòng Studio (CHƯA BẬT). Mô phỏng/tĩnh — KHÔNG thay cho thử trên iOS thật (tests/deeplink/os/README.md).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { classifyLink } from '../../src/deeplink/classifyLink.ts'

const read = (p: string) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8')
type C = { '/': string; '?'?: Record<string, string>; exclude?: boolean }
const comps = (p: string) => JSON.parse(read(p)).applinks.details[0].components as C[]
const glob = (p: string, v: string) => new RegExp('^' + p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$').test(v)
const opens = (cs: C[], url: string) => {
  const u = new URL(url)
  const hit = cs.find(c => glob(c['/'], u.pathname) && Object.entries(c['?'] ?? {}).every(([k, p]) => glob(p, u.searchParams.get(k) ?? '')))
  return !!hit && !hit.exclude
}
const O = 'https://class.vananhaudio.com'
const ROOM = '/teamlab/band/la-mua-thu-87e06/room/studio/4b735293-3259-4b4e-b1ce-393dbd0ed699'
const CAND = 'tests/deeplink/candidates/aasa-studio-room.json'
const LIVE = 'public/.well-known/apple-app-site-association'

test('ứng viên: giữ nguyên các luật bài hát, chỉ THÊM đúng một luật phòng ở cuối', () => {
  const live = comps(LIVE), cand = comps(CAND)
  assert.deepEqual(cand.slice(0, live.length), live)
  assert.equal(cand.length, live.length + 1)
})
test('ứng viên: link phòng mở app; bài hát vẫn mở app như cũ', () => {
  const cs = comps(CAND)
  assert.equal(opens(cs, O + ROOM), true)
  assert.equal(opens(cs, O + ROOM + '?zarsrc=30&fbclid=x'), true)
  assert.equal(opens(cs, O + '/teamlab/song/mua-thu-cho-em-1a093'), true)
  assert.equal(opens(cs, O + '/teamlab/song/abc?embed=1'), false)
})
test('ứng viên: đường dẫn khác KHÔNG mở app', () => {
  const cs = comps(CAND)
  for (const p of ['/teamlab/band/la-mua-thu-87e06', '/teamlab/band/x/room/studio/', '/teamlab/band/x/room/studio/not-a-uuid',
    ROOM + '/extra', '/teamlab/band/x/room/other/4b735293-3259-4b4e-b1ce-393dbd0ed699', '/me/chat', '/'])
    assert.equal(opens(cs, O + p), false, p)
})
test('ứng viên khớp luật ứng dụng: mọi link ứng viên mở được cũng là `open` với classifyLink', () => {
  assert.equal(classifyLink(O + ROOM).verdict, 'open')
})
test('production CHƯA bật: AASA hiện hành không mở link phòng, luật vẫn associated:false', () => {
  assert.equal(opens(comps(LIVE), O + ROOM), false)
  assert.match(read('src/deeplink/rules/deeplink-rules.json'), /"id": "studioRoom"[^\n]*"associated": false/)
})
