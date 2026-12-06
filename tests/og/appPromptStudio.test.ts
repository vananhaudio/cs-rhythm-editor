// L7 cho link phòng Studio: thanh gợi ý chỉ hiện khi bản app ĐÃ CÔNG KHAI có phiên bản >= since của route (1.8.1); 1.8.0 công khai → vẫn tắt.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { injectAppPrompt, promptData, readPromptConfig } from '../../netlify/app-prompt/appPrompt.ts'
import { readFileSync } from 'node:fs'

const SHELL = readFileSync(new URL('./fixtures-html/teamlab-shell.html', import.meta.url), 'utf8')
const ROOM = '/teamlab/band/la-mua-thu-87e06/room/studio/973e2ee9-0f61-4184-8c51-333b5488c3f4'
const PROD = `https://class.vananhaudio.com${ROOM}`
const cfg = (url: string, env: Record<string, string> = {}) => readPromptConfig(new URL(url), k => env[k])

test('link phòng Studio: 1.8.0 công khai → KHÔNG gợi ý (bản đó chưa mở được phòng)', () => {
  assert.equal(promptData(new URL(PROD), cfg(PROD, { APP_PROMPT_IOS_RELEASED: '1.8.0' })), null)
  assert.equal(injectAppPrompt(SHELL, new URL(PROD), cfg(PROD, { APP_PROMPT_IOS_RELEASED: '1.8.0' })), SHELL)
})

test('link phòng Studio: 1.8.1 công khai → iOS có nút Mở (tvaguitar://open/<đúng đường dẫn>) + Tải; Android độc lập', () => {
  const d = promptData(new URL(PROD), cfg(PROD, { APP_PROMPT_IOS_RELEASED: '1.8.1' }))
  assert.equal(d?.path, ROOM)
  assert.equal(d?.ios?.open, `tvaguitar://open${ROOM}`)
  assert.equal(d?.android, null)
  const html = injectAppPrompt(SHELL, new URL(PROD), cfg(PROD, { APP_PROMPT_IOS_RELEASED: '1.8.1' }))
  assert.match(html, /apple-itunes-app/)
  assert.match(html, /data-tva-app-prompt/)
})

test('link phòng: không gợi ý khi nhúng/trong app, trang Band thường, link hỏng; có tham số Zalo vẫn gợi ý', () => {
  const on = { APP_PROMPT_IOS_RELEASED: '1.8.1' }
  for (const p of [`${PROD}?embed=1`, `${PROD}?classapp=1`, 'https://class.vananhaudio.com/teamlab/band/la-mua-thu-87e06', 'https://class.vananhaudio.com/teamlab/band/la-mua-thu-87e06/room', `${PROD.replace('973e2ee9-0f61-4184-8c51-333b5488c3f4', 'khong-phai-uuid')}`])
    assert.equal(promptData(new URL(p), cfg(p, on)), null, p)
  assert.ok(promptData(new URL(`${PROD}?zarsrc=30&utm_source=zalo`), cfg(PROD, on))?.ios)
})

test('preview thử được cả hai nền tảng cho link phòng', () => {
  const u = `https://deploy-preview-1--class-vananhaudio.netlify.app${ROOM}?app_prompt=ios,android`
  const d = promptData(new URL(u), cfg(u))
  assert.ok(d?.ios && d?.android)
  assert.match(d!.android!.open, /^intent:\/\/open\/teamlab\/band\//)
})

// Đường đầy đủ qua edge function thật của TeamLab: người dùng chia sẻ link phòng qua Zalo → trang web có thanh Mở/Tải app (khi bật), nếu Team công khai.
import ogTeamlab from '../../netlify/edge-functions/og-teamlab.ts'
import { resetShareMemo } from '../../netlify/og/adapter.ts'

test('edge function thật: link phòng Studio của Team công khai → có Smart App Banner + thanh Mở/Tải khi 1.8.1 đã công khai; Team không công khai → không', async () => {
  const realFetch = globalThis.fetch
  let reply: unknown = { title: 'Lá mùa thu', song_slug: null, published: false, project: { name: 'Lá Mùa Thu', slug: 'la-mua-thu-87e06' } }
  globalThis.fetch = (async () => new Response(JSON.stringify(reply), { headers: { 'content-type': 'application/json' } })) as typeof fetch
  const run = async (url: string) => { resetShareMemo(); return (await ogTeamlab(new Request(url), { next: async () => new Response(SHELL, { headers: { 'content-type': 'text/html' } }) })).text() }
  try {
    const preview = `https://deploy-preview-1--class-vananhaudio.netlify.app${ROOM}?app_prompt=ios,android`
    const on = await run(preview)
    assert.match(on, /apple-itunes-app/); assert.match(on, /data-tva-app-prompt/); assert.match(on, new RegExp(`tvaguitar://open${ROOM}`))
    ;(globalThis as Record<string, unknown>).Netlify = { env: { get: (k: string) => (k === 'APP_PROMPT_IOS_RELEASED' ? '1.8.0' : undefined) } }
    assert.doesNotMatch(await run(PROD), /apple-itunes-app|data-tva-app-prompt/, '1.8.0 công khai → chưa gợi ý phòng')
    ;(globalThis as Record<string, unknown>).Netlify = { env: { get: (k: string) => (k === 'APP_PROMPT_IOS_RELEASED' ? '1.8.1' : undefined) } }
    assert.match(await run(PROD), /apple-itunes-app/)
    reply = null
    assert.doesNotMatch(await run(PROD), /apple-itunes-app|data-tva-app-prompt/, 'Team không công khai/không có → không gợi ý')
  } finally { globalThis.fetch = realFetch; delete (globalThis as Record<string, unknown>).Netlify }
})
