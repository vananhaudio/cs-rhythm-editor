// L7 — gợi ý mở/tải app: MẶC ĐỊNH TẮT, bật riêng từng kho theo phiên bản đã phát hành, tham số thử chỉ chạy trên preview.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ENV_KEYS, atLeast, injectAppPrompt, isPreviewHost, promptData, readPromptConfig, type PromptConfig } from '../../netlify/app-prompt/appPrompt.ts'
import { APP_PROMPT_CLIENT } from '../../netlify/app-prompt/client.ts'
import ogTeamlab from '../../netlify/edge-functions/og-teamlab.ts'
import { resetShareMemo } from '../../netlify/og/adapter.ts'
import { LINK_RULES } from '../../src/deeplink/classifyLink.ts'

const SHELL = readFileSync(new URL('./fixtures-html/teamlab-shell.html', import.meta.url), 'utf8')
const SLUG = 'mua-thu-cho-em-1a093'
const PROD = `https://class.vananhaudio.com/teamlab/song/${SLUG}`
const PREVIEW = `https://deploy-preview-1--class-vananhaudio.netlify.app/teamlab/song/${SLUG}`
const OFF: PromptConfig = { ios: null, android: null }
const BOTH: PromptConfig = { ios: '1.8.0', android: '1.8.0' }
const envOf = (o: Record<string, string>) => (k: string) => o[k]
const cfg = (url: string, env: Record<string, string> = {}) => readPromptConfig(new URL(url), envOf(env))

test('mặc định TẮT: không biến môi trường → HTML trả về ĐÚNG từng byte', () => {
  assert.deepEqual(cfg(PROD), OFF)
  assert.deepEqual(cfg(PREVIEW), OFF)
  assert.equal(injectAppPrompt(SHELL, new URL(PROD), OFF), SHELL)
})

test('tham số thử KHÔNG có tác dụng trên production hay tên miền lạ', () => {
  assert.deepEqual(cfg(`${PROD}?app_prompt=ios,android`), OFF)
  for (const host of ['timming.vananhaudio.com', 'class-vananhaudio.netlify.app', 'class.vananhaudio.com.evil.com', 'a--b.netlify.app.evil.com']) {
    assert.deepEqual(cfg(`https://${host}/teamlab/song/${SLUG}?app_prompt=ios,android`, { [ENV_KEYS.ios]: '9.9.9' }), OFF, host)
    assert.equal(isPreviewHost(host), false, host)
  }
})

test('preview: thử riêng từng nền tảng; "off" tắt được kể cả khi biến môi trường đang bật', () => {
  assert.deepEqual(cfg(`${PREVIEW}?app_prompt=ios`), { ios: '*', android: null })
  assert.deepEqual(cfg(`${PREVIEW}?app_prompt=android`), { ios: null, android: '*' })
  assert.deepEqual(cfg(`${PREVIEW}?app_prompt=off`, { [ENV_KEYS.ios]: '1.8.0' }), OFF)
})

test('production: bật độc lập theo phiên bản ĐÃ PHÁT HÀNH; bản cũ hơn route.since hoặc giá trị sai dạng = tắt', () => {
  assert.equal(LINK_RULES.routes[0].since, '1.8.0')
  for (const r of LINK_RULES.routes) assert.match(r.since, /^\d+\.\d+\.\d+$/, r.id)
  assert.ok(promptData(new URL(PROD), cfg(PROD, { [ENV_KEYS.ios]: '1.8.0' }))?.ios)
  assert.equal(promptData(new URL(PROD), cfg(PROD, { [ENV_KEYS.ios]: '1.8.0' }))?.android, null)
  assert.equal(promptData(new URL(PROD), cfg(PROD, { [ENV_KEYS.android]: '2.0.0' }))?.ios, null)
  for (const bad of ['1.7.0', '1.7.9', '0.9.0', '1', '1.8', 'true', '*', 'on', '', ' ']) {
    assert.equal(promptData(new URL(PROD), cfg(PROD, { [ENV_KEYS.ios]: bad, [ENV_KEYS.android]: bad })), null, JSON.stringify(bad))
  }
  assert.ok(atLeast('1.10.0', '1.8.0') && atLeast('2.0.0', '1.8.0') && !atLeast('1.8.0', '1.8.1'))
})

test('chỉ gợi ý trang app mở được: dùng CHUNG bộ phân loại với app (nhúng, ?classapp, trang khác → không)', () => {
  const none = [`/teamlab/song/${SLUG}?embed=1`, `/teamlab/song/${SLUG}?classapp=1`, '/teamlab/', '/teamlab/band/abc', `/teamlab/band/abc/room/studio/x`, '/me', '/', '/teamlab/song/', '/teamlab/song/SaiSlug', `/teamlab/song/${SLUG}/them`]
  for (const path of none) {
    const url = new URL('https://class.vananhaudio.com' + path)
    assert.equal(promptData(url, BOTH), null, path)
    assert.equal(injectAppPrompt(SHELL, url, BOTH), SHELL, path)
  }
})

test('dữ liệu đúng: Smart App Banner + link mở/tải; tham số trang không lọt vào link mở app', () => {
  const url = new URL(`${PROD}/?utm=zalo&x=%3C/script%3E#frag`)
  const d = promptData(url, BOTH)!
  assert.equal(d.ios!.open, `tvaguitar://open/teamlab/song/${SLUG}/`)
  assert.equal(d.ios!.store, 'https://apps.apple.com/vn/app/id6776205968')
  assert.equal(d.android!.open, `intent://open/teamlab/song/${SLUG}/#Intent;scheme=tvaguitar;package=com.vananhaudio.guitar;S.browser_fallback_url=https%3A%2F%2Fplay.google.com%2Fstore%2Fapps%2Fdetails%3Fid%3Dcom.vananhaudio.guitar;end`)
  const out = injectAppPrompt(SHELL, url, BOTH)
  assert.ok(out.includes(`<meta name="apple-itunes-app" content="app-id=6776205968, app-argument=https://class.vananhaudio.com/teamlab/song/${SLUG}/">`))
  assert.equal((out.match(/data-tva-app-prompt/g) ?? []).length, 1)
  assert.doesNotMatch(out, /utm=zalo|frag"/)
  // Chỉ THÊM: bỏ hai đoạn vừa gắn đi phải ra đúng HTML gốc
  assert.equal(out.replace(/ {2}<meta name="apple-itunes-app"[^>]*>\n {2}/, '').replace(/ {2}<script data-tva-app-prompt>[\s\S]*?<\/script>\n {2}/, ''), SHELL)
  assert.ok(!injectAppPrompt(SHELL, url, { ios: null, android: '1.8.0' }).includes('apple-itunes-app'))
})

test('mọi thông tin kho/scheme lấy từ MỘT file luật; app dùng cùng file', () => {
  const src = readFileSync(new URL('../../netlify/app-prompt/appPrompt.ts', import.meta.url), 'utf8') + APP_PROMPT_CLIENT
  for (const literal of ['6776205968', 'com.vananhaudio.guitar', 'tvaguitar:', '/teamlab/', 'publicSong']) assert.ok(!src.includes(literal), literal)
  assert.match(readFileSync(new URL('../../src/deeplink/LinkFallback.tsx', import.meta.url), 'utf8'), /LINK_RULES\.stores\.iosUrl/)
})

test('script trình duyệt là JS hợp lệ và KHÔNG tự chuyển trang', () => {
  assert.doesNotThrow(() => new Function(`return (${APP_PROMPT_CLIENT})`))
  assert.doesNotMatch(APP_PROMPT_CLIENT, /location\s*(\.href)?\s*=[^=]|location\.(assign|replace)|window\.open|\.click\(\)|setTimeout|setInterval/)
})

test('edge function thật: tắt → không dấu vết; preview + tham số → có gợi ý; bài không tồn tại → không gợi ý', async () => {
  const realFetch = globalThis.fetch
  let found = true
  globalThis.fetch = (async () => new Response(JSON.stringify(found ? { slug: SLUG, title: 'Mùa thu cho em', published_at: '2026-10-06T03:07:15+00:00', band: null, project: { name: 'Lá Mùa Thu' }, contributors: [] } : null), { headers: { 'content-type': 'application/json' } })) as typeof fetch
  const run = async (url: string) => { resetShareMemo(); return (await ogTeamlab(new Request(url), { next: async () => new Response(SHELL, { headers: { 'content-type': 'text/html' } }) })).text() }
  try {
    for (const url of [PROD, PREVIEW, `${PROD}?app_prompt=ios,android`]) assert.doesNotMatch(await run(url), /apple-itunes-app|tva-app-prompt/, url)
    const on = await run(`${PREVIEW}?app_prompt=ios,android`)
    assert.match(on, /apple-itunes-app/); assert.match(on, /data-tva-app-prompt/); assert.match(on, /Mùa thu cho em/)
    found = false
    assert.doesNotMatch(await run(`${PREVIEW}?app_prompt=ios,android`), /apple-itunes-app|data-tva-app-prompt/)
    // Biến môi trường kiểu Netlify
    found = true
    ;(globalThis as Record<string, unknown>).Netlify = { env: { get: (k: string) => (k === ENV_KEYS.ios ? '1.8.0' : undefined) } }
    const prod = await run(PROD)
    assert.match(prod, /apple-itunes-app/); assert.doesNotMatch(prod, /intent:\/\//)
  } finally { globalThis.fetch = realFetch; delete (globalThis as Record<string, unknown>).Netlify }
})
