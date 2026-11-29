import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resolveDeepLink } from '../../src/deeplink/resolveDeepLink.ts'

const song = (slug: string) => ({ kind: 'publicSong' as const, slug })
const O = 'https://class.vananhaudio.com'

test('link bài hát hợp lệ → đúng bài (kể cả tham số Zalo/Facebook, dấu / cuối, #)', () => {
  for (const u of [
    `${O}/teamlab/song/mua-thu-cho-em-1a093`, `${O}/teamlab/song/mua-thu-cho-em-1a093/`,
    `${O}/teamlab/song/mua-thu-cho-em-1a093?fbclid=IwAR0&zarsrc=30`, `${O}/teamlab/song/mua-thu-cho-em-1a093#x`,
    'HTTPS://CLASS.VANANHAUDIO.COM/teamlab/song/mua-thu-cho-em-1a093', 'tvaguitar://open/teamlab/song/mua-thu-cho-em-1a093',
  ]) assert.deepEqual(resolveDeepLink(u), song('mua-thu-cho-em-1a093'), u)
})

test('trình phát nhúng KHÔNG bao giờ mở màn (chống vòng lặp)', () => {
  for (const u of [`${O}/teamlab/song/abc?embed=1`, `${O}/teamlab/song/abc?a=1&embed=0`, `${O}/teamlab/song/abc?embed`, 'tvaguitar://open/teamlab/song/abc?embed=1']) {
    assert.equal(resolveDeepLink(u), null, u)
  }
})

test('đúng khu vực bài hát nhưng link hỏng → "không hợp lệ", không đoán bài', () => {
  for (const u of [
    `${O}/teamlab/song/`, `${O}/teamlab/song/ABC`, `${O}/teamlab/song/a%20b`, `${O}/teamlab/song/abc/extra`, `${O}/teamlab/song/abc//`,
    `${O}/teamlab/song/-abc`, `${O}/teamlab/song/${'a'.repeat(61)}`, `${O}/teamlab/song/%2e%2e%2fadmin`, 'tvaguitar://open/teamlab/song/<script>',
  ]) assert.deepEqual(resolveDeepLink(u), { kind: 'invalid' }, u)
})

test('mọi thứ khác bị bỏ qua: máy chủ lạ, khu vực riêng tư, scheme lạ', () => {
  for (const u of [
    'http://class.vananhaudio.com/teamlab/song/abc', 'https://evil.com/teamlab/song/abc', 'https://class.vananhaudio.com.evil.com/teamlab/song/abc',
    'https://evil.com@class.vananhaudio.com/teamlab/song/abc', 'https://class.vananhaudio.com@evil.com/teamlab/song/abc', 'https://class.vananhaudio.com:8443/teamlab/song/abc',
    'https://timming.vananhaudio.com/teamlab/song/abc', `${O}/`, `${O}/me`, `${O}/me/chat`, `${O}/admin`, `${O}/start?return=/admin`,
    `${O}/teamlab/`, `${O}/teamlab/band/x`, `${O}/teamlab/band/x/room/studio/00000000-0000-0000-0000-000000000000`,
    `${O}/teamlab/#/project/a/team/b`, `${O}/teamlab/song`, `${O}/teamlab/song/../../admin`,
    'tvaguitar://open/admin', 'tvaguitar://open/me', 'tvaguitar://teamlab/song/abc', 'tvaguitar:teamlab/song/abc',
    'javascript:alert(1)', 'file:///etc/passwd', 'capacitor://localhost/admin', 'https://localhost/admin', '/teamlab/song/abc', '', 'x'.repeat(3000),
  ]) assert.equal(resolveDeepLink(u), null, u)
  for (const v of [null, undefined, 5, {}]) assert.equal(resolveDeepLink(v), null)
})
