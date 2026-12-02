import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { lookupPublicSong } from '../../src/deeplink/publicSongLookup.ts'

const SUPA = 'https://x.supabase.co'
const ID = 'caa564dd-ece3-4be1-ba97-646920f7f2f6'
const reply = (body: unknown, status = 200) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch
const env = (f: typeof fetch) => ({ supabaseUrl: SUPA, anonKey: 'ANON', fetch: f })

test('chỉ gửi khoá ẩn danh tới đúng một RPC công khai', async () => {
  const calls: [string, RequestInit][] = []
  await lookupPublicSong('abc', env((async (u: string, i: RequestInit) => { calls.push([u, i]); return new Response('null') }) as unknown as typeof fetch))
  assert.equal(calls.length, 1)
  assert.equal(calls[0][0], `${SUPA}/rest/v1/rpc/teamlab_public_song`)
  assert.deepEqual(calls[0][1].headers, { apikey: 'ANON', Authorization: 'Bearer ANON', 'content-type': 'application/json' })
  assert.equal(calls[0][1].body, '{"p_slug":"abc"}')
  assert.equal(calls[0][1].credentials, undefined)
})

test('có bài / đã gỡ / lỗi mạng / máy chủ lỗi / quá giờ / dữ liệu lạ', async () => {
  const ok = await lookupPublicSong('abc', env(reply({ slug: 'abc', title: 'T', band: null, project: { name: 'N', cover_path: `${ID}/cover-1.jpg` } })))
  assert.deepEqual(ok, { status: 'ok', song: { title: 'T', teamName: 'N', coverUrl: `${SUPA}/storage/v1/object/public/teamlab-team-avatars/${ID}/cover-1.jpg` } })
  assert.deepEqual(await lookupPublicSong('abc', env(reply(null))), { status: 'gone' })
  assert.deepEqual(await lookupPublicSong('abc', env(reply({}, 500))), { status: 'error' })
  assert.deepEqual(await lookupPublicSong('abc', env((async () => { throw new TypeError('offline') }) as typeof fetch)), { status: 'error' })
  const hang = ((_: string, i: RequestInit) => new Promise((_r, rej) => i.signal!.addEventListener('abort', () => rej(new Error('abort'))))) as unknown as typeof fetch
  assert.deepEqual(await lookupPublicSong('abc', { ...env(hang), timeoutMs: 20 }), { status: 'error' })
  assert.deepEqual(await lookupPublicSong('abc', env(reply({ slug: 'khac', title: 'T' }))), { status: 'error' })
  const bad = await lookupPublicSong('abc', env(reply({ slug: 'abc', title: 'T', project: { cover_path: '../../x' } })))
  assert.equal(bad.status === 'ok' && bad.song.coverUrl, null)
})

test('lớp Deep Linking không dùng Supabase client / phiên đăng nhập, không điều hướng sang khu vực khác', () => {
  const dir = new URL('../../src/deeplink/', import.meta.url)
  for (const f of readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter(x => /\.(ts|tsx|json|css)$/.test(x))) {
    const s = readFileSync(new URL(f, dir), 'utf8').replace(/^\s*\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')
    assert.doesNotMatch(s, /\bsupabase\.|useClassSession|signIn|getSession|MobileShell|location\.(assign|replace|href)|window\.open|history\.pushState/, f)
    for (const m of s.matchAll(/import\s*\{([^}]*)\}\s*from\s*'\.\.\/supabase'/g)) assert.deepEqual(m[1].split(',').map(x => x.trim()).sort(), ['SUPABASE_ANON_KEY', 'SUPABASE_URL'], f)
  }
  const screen = readFileSync(new URL('PublicSongScreen.tsx', dir), 'utf8')
  assert.match(screen, /FRAME_SANDBOX = 'allow-scripts allow-same-origin'/)
  assert.match(screen, /sandbox=\{FRAME_SANDBOX\}/)
})
