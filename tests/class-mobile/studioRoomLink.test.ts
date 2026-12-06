// Link phòng Studio trong app: đích chờ (qua đăng nhập, hết hạn, một lần), URL Studio đúng phòng, nối dây khung.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { PENDING_KEY, PENDING_TTL_MS, clearPending, hasPending, setPending, takePending } from '../../src/deeplink/pendingDestination'
import { studioSrc } from '../../src/class-mobile/studioBridge'
import { resolveDeepLink } from '../../src/deeplink/resolveDeepLink'

const code = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) } }
const TID = '973e2ee9-0f61-4184-8c51-333b5488c3f4'
const PID = '11111111-2222-3333-4444-555555555555'
const D = { kind: 'studioRoom' as const, slug: 'la-mua-thu-87e06', teamId: TID }

test('link thật từ Zalo → đích studioRoom (slug + teamId); tvaguitar:// cùng kết quả; link Band thường → màn thoát', () => {
  const p = `/teamlab/band/la-mua-thu-87e06/room/studio/${TID}`
  assert.deepEqual(resolveDeepLink(`https://class.vananhaudio.com${p}`), D)
  assert.deepEqual(resolveDeepLink(`tvaguitar://open${p}`), D)
  assert.equal(resolveDeepLink(`https://class.vananhaudio.com${p}?embed=1`), null)
  assert.equal(resolveDeepLink('https://class.vananhaudio.com/teamlab/band/la-mua-thu-87e06')?.kind, 'fallback')
})

test('đích chờ: lưu → lấy ĐÚNG MỘT LẦN; hết 30 phút → bỏ; hỏng/lạ → bỏ; link mới đè link cũ', () => {
  const s = mem()
  assert.equal(setPending(s, D, 1000), true)
  assert.equal(hasPending(s), true)
  assert.deepEqual(takePending(s, 1000 + 5000), D)
  assert.equal(takePending(s, 1000 + 5000), null, 'dùng một lần')
  setPending(s, D, 0)
  assert.equal(takePending(s, PENDING_TTL_MS + 1), null, 'quá hạn')
  setPending(s, D, 0); setPending(s, { ...D, teamId: '00000000-0000-0000-0000-000000000000' }, 10)
  assert.equal(takePending(s, 20)?.teamId, '00000000-0000-0000-0000-000000000000', 'đè')
  for (const bad of ['{', '[]', '{"kind":"x"}', JSON.stringify({ ...D, slug: 'A b', at: 1 }), JSON.stringify({ ...D, teamId: 'x', at: 1 })]) { s.setItem(PENDING_KEY, bad); assert.equal(takePending(s, 2), null, bad) }
  setPending(s, D, 0); clearPending(s); assert.equal(hasPending(s), false)
  assert.equal(setPending(null, D), false); assert.equal(takePending(null), null)
  assert.equal(setPending(s, { ...D, slug: '../x' }), false, 'không nhận dạng lạ')
})

test('studioSrc: có phòng → hash #/project/<pid>/team/<tid>; id lạ không bao giờ ghép vào URL', () => {
  assert.equal(studioSrc(PID, TID), `/teamlab/index.html?classapp=1#/project/${PID}/team/${TID}`)
  assert.equal(studioSrc(PID), `/teamlab/index.html?classapp=1#/project/${PID}`)
  assert.equal(studioSrc(null, TID), '/teamlab/index.html?classapp=1')
  assert.equal(studioSrc(PID, 'x"><script>'), `/teamlab/index.html?classapp=1#/project/${PID}`)
})

test('nối dây: DeepLinkHost chuyển đích cần đăng nhập vào đích chờ (không mở lớp phủ); khung nhận; đổi phòng cùng Team dựng lại iframe', () => {
  const host = code('src/deeplink/DeepLinkHost.tsx')
  assert.match(host, /target\.kind === 'studioRoom'[\s\S]*setPending\(/)
  const shell = code('src/class-mobile/MobileShell.tsx')
  assert.match(shell, /useStudioRoomLink\(/)
  assert.match(shell, /key=\{`\$\{view\.projectId \?\? 'home'\}:\$\{view\.teamId \?\? ''\}`\}/)
  const hook = code('src/class-mobile/useStudioRoomLink.ts')
  assert.match(hook, /inStudioRef\.current\(\)/, 'đang ở Studio → không đổi phòng')
  assert.doesNotMatch(hook, /console\./)
})
