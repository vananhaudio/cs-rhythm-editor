// Liên kết tên miền ↔ app (Universal Links / App Links): file tĩnh trên class.vananhaudio.com.
// HAI LOẠI TEST, đừng lẫn:
//  · Ở file này = MÔ PHỎNG/tĩnh (chạy mọi nơi). KHÔNG chứng minh iOS/Android mở app.
//  · tests/deeplink/os/*.sh = CƠ CHẾ THẬT của hệ điều hành (cần Simulator / máy ảo / thiết bị). Xem tests/deeplink/os/README.md.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'

const read = (p: string) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8')
const AASA = 'public/.well-known/apple-app-site-association'
const LINKS = 'public/.well-known/assetlinks.json'

type Component = { '/': string; '?'?: Record<string, string>; exclude?: boolean }

/** Mô phỏng quy tắc khớp của Apple cho đúng các mẫu đang dùng: luật ĐẦU TIÊN khớp thắng; `*` = 0+ ký tự, `?` = 1 ký tự; query thiếu = chuỗi rỗng. */
function opensApp(url: string): boolean {
  const u = new URL(url)
  const glob = (p: string, v: string) => new RegExp('^' + p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$').test(v)
  const comps = JSON.parse(read(AASA)).applinks.details[0].components as Component[]
  const hit = comps.find(c => glob(c['/'], u.pathname) && Object.entries(c['?'] ?? {}).every(([k, p]) => glob(p, u.searchParams.get(k) ?? '')))
  return !!hit && !hit.exclude
}

const ORIGIN = 'https://class.vananhaudio.com'

test('AASA: đúng một app, đúng Team ID + bundle id', () => {
  const j = JSON.parse(read(AASA))
  assert.equal(j.applinks.details.length, 1)
  assert.deepEqual(j.applinks.details[0].appIDs, ['S6ASX8GP62.com.vananhaudio.guitar'])
})

test('[mô phỏng] AASA: chỉ link bài hát và link phòng Studio mở app (kể cả khi Zalo/Facebook thêm tham số)', () => {
  for (const p of ['/teamlab/song/mua-thu-cho-em-1a093', '/teamlab/song/abc?fbclid=xyz', '/teamlab/song/abc?zarsrc=30', '/teamlab/band/x/room/studio/00000000-0000-0000-0000-000000000000']) {
    assert.equal(opensApp(ORIGIN + p), true, p)
  }
})

test('[mô phỏng] AASA: trình phát nhúng và mọi khu vực khác KHÔNG mở app', () => {
  for (const p of [
    '/teamlab/song/abc?embed=1', '/teamlab/song/abc?x=1&embed=1', '/teamlab/song/', '/teamlab/song', '/teamlab/song/abc/extra',
    '/teamlab/', '/teamlab/band/la-mua-thu-87e06', '/teamlab/band/x/room',
    '/', '/me', '/me/chat', '/start', '/admin', '/solo01',
  ]) assert.equal(opensApp(ORIGIN + p), false, p)
})

// Bộ khớp opensApp ở trên chỉ là MÔ PHỎNG và đã từng đạt trong khi iOS thật làm khác: luật loại "/teamlab/song/*/*"
// khiến iOS 18 (máy ảo, 30/11/2026, đối chứng từng luật) loại cả "/teamlab/song/<slug>" → không link nào mở app.
// Vì vậy chốt đúng bộ luật đã chạy thử trên iOS. Đổi luật → phải thử lại bằng mở link thật trên iOS rồi mới sửa chốt này.
test('AASA: đúng bộ luật đã thử trên iOS', () => {
  const comps = JSON.parse(read(AASA)).applinks.details[0].components as Component[]
  assert.deepEqual(comps.map(c => [c['/'], c['?'] ?? null, !!c.exclude]), [
    ['/teamlab/song/*', { embed: '?*' }, true],
    ['/teamlab/song/?*/?*', null, true],
    ['/teamlab/song/?*', null, false],
    ['/teamlab/band/*', { embed: '?*' }, true],
    ['/teamlab/band/?*/room/studio/?*', null, false],
  ])
})

// CHỐT: sửa bất kỳ byte nào của AASA → đỏ, cho tới khi chạy lại test trên iOS thật (script tự ghi lại mã băm khi 8/8 đạt).
test('AASA đang ở repo đúng là bản đã qua test trên iOS', () => {
  const rec = JSON.parse(read('tests/deeplink/os-verified.json')).ios
  assert.equal(createHash('sha256').update(read(AASA)).digest('hex'), rec.aasaSha256,
    'AASA đã đổi mà chưa thử trên iOS: bash tests/deeplink/os/ios-universal-links.sh (tests/deeplink/os/README.md)')
})

test('Netlify phục vụ AASA dạng JSON; Edge Function OG không chạm /.well-known', () => {
  assert.match(read('netlify.toml'), /for = "\/\.well-known\/apple-app-site-association"\s*\n\s*\[headers\.values\]\s*\n\s*Content-Type = "application\/json"/)
  assert.match(read('netlify/edge-functions/og.ts'), /'\/\.well-known\/\*'/)
})

test('assetlinks.json (khi đã có SHA-256 App signing): đúng package, vân tay đúng dạng', { skip: !existsSync(new URL('../../' + LINKS, import.meta.url)) && 'chờ SHA-256 App signing từ Play Console' }, () => {
  const j = JSON.parse(read(LINKS))
  assert.equal(j.length, 1)
  assert.deepEqual(j[0].relation, ['delegate_permission/common.handle_all_urls'])
  assert.equal(j[0].target.package_name, 'com.vananhaudio.guitar')
  assert.ok(j[0].target.sha256_cert_fingerprints.length >= 1)
  for (const f of j[0].target.sha256_cert_fingerprints) assert.match(f, /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/)
})
