// TeamLab Public Song — adapter + edge function og-teamlab (chỉ /teamlab/song/*). DB/fetch giả đúng dạng RPC thật.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { resolveShare } from '../../netlify/og/registry.ts'
import { renderShareMeta } from '../../netlify/og/render.ts'
import ogTeamlab from '../../netlify/edge-functions/og-teamlab.ts'
import { resetShareMemo } from '../../netlify/og/adapter.ts'
import { INDEX, mockCtx, ORIGIN, tag, title, type Db } from './fixtures.ts'

const SHELL = readFileSync(new URL('./fixtures-html/teamlab-shell.html', import.meta.url), 'utf8')   // HTML production của TeamLab (/teamlab/song/* trả shell này)
const read = (p: string) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8')
const STORAGE = 'https://wojmdilyflffvdtpovmq.supabase.co/storage/v1/object/public/teamlab-team-avatars'
const PID = '3098cc4c-41cf-4617-8716-a3290d3eaad6'
const COVER = `${PID}/cover-1791205085438-5cvpnrsj.jpg`
const AVATAR = `${PID}/1791132763562-udhitj29.jpg`
const SLUG = 'mua-thu-cho-em-1a093'
const payload = (o: Record<string, unknown> = {}) => ({
  slug: SLUG, title: 'Mùa thu cho em', published_at: '2026-10-06T03:07:15+00:00', band: { name: 'Lá Mùa Thu 1' },
  project: { name: 'Lá Mùa Thu', cover_path: COVER, avatar_path: AVATAR }, contributors: [{ name: 'An', role_key: 'vocal' }], ...o,
})
const dbWith = (fn: (b: Record<string, unknown>) => unknown): Db => ({ tables: { edu_tools: [] }, rpc: { teamlab_public_song: fn } })
const published = dbWith(b => (b.p_slug === SLUG ? payload() : null))   // wrong slug VÀ bài đã gỡ đều là NULL từ RPC

async function share(path: string, html = SHELL, ctx = mockCtx(published)) {
  const r = await resolveShare(new URL(ORIGIN + path), ctx)
  const out = renderShareMeta(html, r.meta, r.canonicalUrl)
  return { r, out, t: title(out), d: tag(out, 'og:description'), img: tag(out, 'og:image'), url: tag(out, 'og:url'), ty: tag(out, 'og:type') }
}

test('đã xuất bản: title "Tên bài · Band", mô tả, ảnh cover, og:url canonical, twitter:* — trên HTML TeamLab thật và trên HTML Class', async () => {
  for (const html of [SHELL, INDEX]) {
    const o = await share(`/teamlab/song/${SLUG}`, html)
    assert.equal(o.r.note, 'teamlab-song:public')
    assert.equal(o.t, 'Mùa thu cho em · Lá Mùa Thu 1')
    assert.equal(tag(o.out, 'og:title'), 'Mùa thu cho em · Lá Mùa Thu 1'); assert.equal(tag(o.out, 'twitter:title'), 'Mùa thu cho em · Lá Mùa Thu 1')
    assert.equal(o.d, 'Nghe bản thu của Lá Mùa Thu trên TeamLab.'); assert.equal(tag(o.out, 'twitter:description'), o.d); assert.equal(tag(o.out, 'description'), o.d)
    assert.equal(o.img, `${STORAGE}/${COVER}`); assert.equal(tag(o.out, 'twitter:image'), o.img)
    assert.equal(o.url, `${ORIGIN}/teamlab/song/${SLUG}`)
    assert.equal(tag(o.out, 'twitter:card'), 'summary_large_image')
    assert.doesNotMatch(o.out, /og:image:(width|height)/)   // cover 1920×720 không phải 1200×630
  }
  assert.equal((await share(`/teamlab/song/${SLUG}/`)).url, `${ORIGIN}/teamlab/song/${SLUG}`)   // gạch chéo cuối bỏ
})

test('ảnh: cover → ảnh đại diện Team → ảnh mặc định TeamLab; khoá sai dạng (chống path lạ) bị bỏ qua', async () => {
  const img = async (project: Record<string, unknown>) =>
    (await share(`/teamlab/song/${SLUG}`, SHELL, mockCtx(dbWith(() => payload({ project: { name: 'Lá Mùa Thu', ...project } }))))).img
  assert.equal(await img({ cover_path: COVER, avatar_path: AVATAR }), `${STORAGE}/${COVER}`)
  assert.equal(await img({ cover_path: null, avatar_path: AVATAR }), `${STORAGE}/${AVATAR}`)
  assert.equal(await img({ cover_path: null, avatar_path: null }), `${ORIGIN}/teamlab/og-image.png`)
  assert.equal(await img({ cover_path: '../../etc/x.jpg', avatar_path: null }), `${ORIGIN}/teamlab/og-image.png`)
  assert.equal(await img({ cover_path: AVATAR, avatar_path: null }), `${ORIGIN}/teamlab/og-image.png`)   // khoá ảnh đại diện KHÔNG được dùng làm cover
  assert.equal(await img({ cover_path: 'https://evil.example/x.jpg', avatar_path: 'javascript:alert(1)' }), `${ORIGIN}/teamlab/og-image.png`)
})

test('không có Band → dùng tên Team; không có cả hai → "TeamLab"', async () => {
  const t = async (o: Record<string, unknown>) => (await share(`/teamlab/song/${SLUG}`, SHELL, mockCtx(dbWith(() => payload(o))))).t
  assert.equal(await t({ band: null }), 'Mùa thu cho em · Lá Mùa Thu')
  assert.equal(await t({ band: null, project: { name: '' } }), 'Mùa thu cho em · TeamLab')
})

test('PRIVACY: slug sai / bài chưa xuất bản / đã gỡ (RPC NULL) → CÙNG thẻ mặc định TeamLab, không chữ nào của bài', async () => {
  const wrong = await share('/teamlab/song/sai-slug-abcde'), gone = await share('/teamlab/song/mua-thu-cho-em-2-0400d')
  for (const o of [wrong, gone]) {
    assert.equal(o.r.note, 'teamlab-song:not_found'); assert.equal(o.r.meta, null)
    assert.equal(o.t, title(SHELL)); assert.equal(o.d, tag(SHELL, 'og:description')); assert.equal(o.img, tag(SHELL, 'og:image'))
    assert.doesNotMatch(o.out, /Mùa thu|Lá Mùa Thu/)
  }
  // Hai kết quả chỉ khác og:url (đúng URL được mở)
  assert.equal(wrong.out.replace(wrong.url!, 'U'), gone.out.replace(gone.url!, 'U'))
})

test('slug sai dạng / đường dẫn khác → adapter TeamLab KHÔNG nhận, KHÔNG gọi RPC TeamLab (thẻ mặc định)', async () => {
  const log: string[] = []
  for (const p of ['/teamlab/song', '/teamlab/song/', '/teamlab/song/Mua-Thu', '/teamlab/song/a/b', '/teamlab/song/a b', `/teamlab/song/${'a'.repeat(61)}`, '/teamlab', '/teamlab/project/x', '/teamlab/songs/x']) {
    const o = await share(p, SHELL, mockCtx(published, { log }))
    assert.equal(o.r.type, 'page', p); assert.equal(o.r.meta, null)
  }
  assert.deepEqual(log.filter(l => l.includes('teamlab')), [])   // (đường dẫn một đoạn có thể tới adapter tool — không liên quan TeamLab)
})

test('RPC chỉ nhận p_slug; lỗi DB → throw (edge fail closed, không metadata dở dang)', async () => {
  const seen: Record<string, unknown>[] = []
  await share(`/teamlab/song/${SLUG}`, SHELL, mockCtx(dbWith(b => { seen.push(b); return payload() })))
  assert.deepEqual(seen, [{ p_slug: SLUG }])
  await assert.rejects(resolveShare(new URL(`${ORIGIN}/teamlab/song/${SLUG}`), mockCtx(published, { fail: true })))
})

test('CHIA SẺ RIÊNG (visibility=shared): vẫn có thẻ xem trước cho Zalo/Messenger + robots noindex; bài đã xuất bản KHÔNG có noindex', async () => {
  const TOKEN = 'ban-tinh-cuoi-6-0123456789abcdef0123456789abcdef01234567'
  const sharedDb = dbWith(b => (b.p_slug === TOKEN ? payload({ slug: TOKEN, title: 'bản tình cuối 6', visibility: 'shared' }) : null))
  for (const html of [SHELL, INDEX]) {
    const o = await share(`/teamlab/song/${TOKEN}`, html, mockCtx(sharedDb))
    assert.equal(o.r.note, 'teamlab-song:public')
    assert.equal(o.t, 'bản tình cuối 6 · Lá Mùa Thu 1'); assert.equal(o.img, `${STORAGE}/${COVER}`); assert.equal(o.url, `${ORIGIN}/teamlab/song/${TOKEN}`)
    assert.equal(tag(o.out, 'twitter:card'), 'summary_large_image')
    assert.equal((o.out.match(/<meta\s+name="robots"/gi) ?? []).length, 1)            // đúng một thẻ robots (không nhân đôi)
    assert.match(o.out, /<meta name="robots" content="noindex, nofollow" \/>/)
  }
  // Bài đã xuất bản (có/không có trường visibility) → không noindex
  for (const extra of [{}, { visibility: 'published' }]) {
    const o = await share(`/teamlab/song/${SLUG}`, SHELL, mockCtx(dbWith(() => payload(extra))))
    assert.doesNotMatch(o.out, /noindex/)
  }
  // Link đã thu hồi (RPC NULL) → thẻ mặc định, không noindex lẫn không chữ nào của bài
  const gone = await share(`/teamlab/song/${TOKEN}`, SHELL, mockCtx(dbWith(() => null)))
  assert.equal(gone.r.note, 'teamlab-song:not_found'); assert.doesNotMatch(gone.out, /bản tình cuối|Lá Mùa Thu/)
  // Thẻ robots có sẵn trong HTML được THAY, không nhân đôi
  const withRobots = SHELL.replace('</head>', '<meta name="robots" content="index, follow" /></head>')
  const o2 = await share(`/teamlab/song/${TOKEN}`, withRobots, mockCtx(sharedDb))
  assert.equal((o2.out.match(/<meta\s+name="robots"/gi) ?? []).length, 1); assert.doesNotMatch(o2.out, /index, follow/)
})

// ── edge function og-teamlab: fetch giả (không mạng) ──
const FB = 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)'
const CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'
async function edge(ua: string | null, slug = SLUG, opts: { method?: string; rpc?: () => unknown; fail?: boolean } = {}) {
  resetShareMemo()
  const calls: string[] = []
  const realFetch = globalThis.fetch
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    calls.push(String(input))
    if (opts.fail) throw new Error('network')
    return new Response(JSON.stringify(opts.rpc ? opts.rpc() : slug === SLUG ? payload() : null), { status: 200, headers: { 'content-type': 'application/json' } })
  }) as typeof fetch
  let nextCalls = 0
  const upstream = new Response(SHELL, { status: 200, headers: { 'content-type': 'text/html; charset=UTF-8' } })
  try {
    const headers = new Headers(); if (ua !== null) headers.set('user-agent', ua)
    const res = await ogTeamlab(new Request(`${ORIGIN}/teamlab/song/${slug}`, { method: opts.method ?? 'GET', headers }), { next: async () => { nextCalls++; return upstream } })
    return { res, upstream, calls, nextCalls, html: await res.clone().text() }
  } finally { globalThis.fetch = realFetch }
}

test('edge: KHÔNG phụ thuộc User-Agent — người thường / crawler bất kỳ / UA lạ / không UA đều nhận cùng OG, đúng một RPC', async () => {
  for (const ua of [CHROME, FB, 'Mozilla/5.0 something-unknown', 'Viber', 'Mozilla/5.0 (compatible; Applebot/0.1)', 'Skype', 'Line/12', '', null]) {
    const e = await edge(ua)
    assert.equal(e.nextCalls, 1, String(ua)); assert.equal(e.calls.length, 1, String(ua)); assert.equal(e.res.headers.get('x-og-fn'), 'teamlab-song:public', String(ua))
    assert.equal(title(e.html), 'Mùa thu cho em · Lá Mùa Thu 1', String(ua)); assert.equal(tag(e.html, 'og:url'), `${ORIGIN}/teamlab/song/${SLUG}`, String(ua))
  }
})

test('edge: gọi RPC một lần (chỉ p_slug) và nhận HTML có OG đúng; header x-og-fn', async () => {
  const e = await edge(FB)
  assert.equal(e.nextCalls, 1); assert.equal(e.calls.length, 1); assert.match(e.calls[0], /\/rest\/v1\/rpc\/teamlab_public_song$/)
  assert.equal(e.res.headers.get('x-og-fn'), 'teamlab-song:public')
  assert.equal(title(e.html), 'Mùa thu cho em · Lá Mùa Thu 1'); assert.equal(tag(e.html, 'og:image'), `${STORAGE}/${COVER}`)
  assert.equal(tag(e.html, 'og:url'), `${ORIGIN}/teamlab/song/${SLUG}`); assert.match(e.html, /<script type="module"/)   // SPA giữ nguyên
})

test('edge: slug sai / đã gỡ → thẻ TeamLab mặc định; RPC lỗi → fail closed; POST bỏ qua', async () => {
  const w = await edge(FB, 'sai-slug-abcde')
  assert.equal(w.res.headers.get('x-og-fn'), 'teamlab-song:not_found'); assert.equal(title(w.html), title(SHELL)); assert.doesNotMatch(w.html, /Mùa thu/)
  const f = await edge(FB, SLUG, { fail: true })
  assert.match(f.res.headers.get('x-og-fn') ?? '', /^error:/); assert.equal(title(f.html), title(SHELL)); assert.equal(f.res.status, 200)
  const p = await edge(FB, SLUG, { method: 'POST' })
  assert.equal(p.res.headers.get('x-og-fn'), 'skip'); assert.deepEqual(p.calls, [])
})

test('cấu hình: og-teamlab CHỈ /teamlab/song/* + /teamlab/band/*; og.ts vẫn loại trừ /teamlab/* và không nhắc /teamlab/song; edge function thứ ba duy nhất là teamlab-canonical (chỉ sửa header)', () => {
  const t = read('netlify/edge-functions/og-teamlab.ts')
  assert.doesNotMatch(t, /excludedPath/)
  assert.deepEqual([...t.matchAll(/path: ('[^']+'|\[[^\]]*\])/g)].map(m => m[1]), ["['/teamlab/song/*', '/teamlab/band/*']"])   // đúng HAI đường dẫn, không rộng hơn
  const og = read('netlify/edge-functions/og.ts')
  const excluded = [...og.slice(og.indexOf('excludedPath')).matchAll(/'(\/[^']*)'/g)].map(m => m[1])
  assert.ok(excluded.includes('/teamlab') && excluded.includes('/teamlab/*')); assert.ok(!excluded.some(e => e.startsWith('/teamlab/song') || e.startsWith('/teamlab/band')))
  assert.match(og, /path: '\/\*'/)
  assert.deepEqual(readdirSync(new URL('../../netlify/edge-functions/', import.meta.url)).sort(), ['og-teamlab.ts', 'og.ts', 'teamlab-canonical.ts'])
  // Không còn cổng User-Agent: mọi request đi thẳng qua Universal OG (og.ts)
  assert.doesNotMatch(t.replace(/^\s*\/\/.*$/gm, ''), /user-agent|isSocialCrawler|crawler/i)   // chỉ kiểm code, không kiểm comment
  assert.equal(existsSync(new URL('../../netlify/og/crawler.ts', import.meta.url)), false)
})
