// Bộ ca DÙNG CHUNG: cổng Android (LinkClassifierTest.java) chạy đúng file này → hai bản thuật toán không thể lệch âm thầm.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { classifyLink, LINK_RULES } from '../../src/deeplink/classifyLink.ts'
import { DEEP_LINK_TARGETS, resolveDeepLink } from '../../src/deeplink/resolveDeepLink.ts'

type Case = { url: string; verdict: string; route?: string; param?: string; webUrl?: string }
const cases = (JSON.parse(readFileSync(new URL('./shared/url-cases.json', import.meta.url), 'utf8')) as { cases: Case[] }).cases

test('classifyLink đúng với mọi ca dùng chung', () => {
  assert.ok(cases.length > 50)
  for (const { url, ...want } of cases) assert.deepEqual(classifyLink(url), want, JSON.stringify(url))
})

test('đường thoát an toàn: mọi địa chỉ "mở trên web" đều nằm trên tên miền chính thức (kiểm bằng bộ phân tích của trình duyệt)', () => {
  for (const c of cases) {
    const r = classifyLink(c.url)
    if (r.verdict === 'reject') continue
    const u = new URL(r.webUrl)
    assert.deepEqual([u.protocol, u.host, u.username, u.password], ['https:', LINK_RULES.host, '', ''], c.url)
  }
})

test('mỗi đích trong bộ luật có đúng một màn trong app, và mỗi đích có ca kiểm', () => {
  const ids = LINK_RULES.routes.map(r => r.id).sort()
  assert.deepEqual(Object.keys(DEEP_LINK_TARGETS).sort(), ids)
  for (const id of ids) assert.ok(cases.some(c => c.verdict === 'open' && c.route === id), id)
})

test('hành vi trong app theo từng loại: bỏ qua / mở đích / màn thoát — không có nhánh im lặng nào khác', () => {
  for (const c of cases) {
    const t = resolveDeepLink(c.url)
    if (c.verdict === 'reject' || c.verdict === 'embed') assert.equal(t, null, c.url)
    else if (c.verdict === 'open' && c.route === 'studioRoom') {
      const m = /^(.+)\/room\/studio\/(.+)$/.exec(c.param!)!
      assert.deepEqual(t, { kind: 'studioRoom', slug: m[1], teamId: m[2] }, c.url)
    } else if (c.verdict === 'open') assert.deepEqual(t, { kind: 'publicSong', slug: c.param }, c.url)
    else assert.deepEqual(t, { kind: 'fallback', reason: c.verdict, webUrl: c.webUrl }, c.url)
  }
  for (const v of [null, undefined, 5, {}]) assert.equal(resolveDeepLink(v), null)
})
