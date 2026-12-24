// Thư viện theo tác phẩm (MBO 01 – M4.1) — giao diện (jsdom), RPC giả: không gọi mạng.
import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import React from 'react'

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://x.test/thuvien' })
Object.defineProperties(globalThis, {
  window: { configurable: true, value: dom.window },
  document: { configurable: true, value: dom.window.document },
  navigator: { configurable: true, value: dom.window.navigator },
  HTMLElement: { configurable: true, value: dom.window.HTMLElement },
  IS_REACT_ACT_ENVIRONMENT: { configurable: true, writable: true, value: true },
})
let network = 0
globalThis.fetch = (() => { network += 1; return Promise.reject(new Error('không được gọi mạng')) }) as typeof fetch

const { render, act, cleanup, fireEvent } = await import('@testing-library/react')
const { default: WorksPage } = await import('../../src/thuvien/WorksPage')
const { createMockChordLibrary } = await import('../../src/thuvien/chordLibrary')
void React
afterEach(() => cleanup())
const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 300)) })

const rpc = async (fn: string) => ({ error: null, data:
  fn === 'music_work_search' ? { total: 2, items: [
    { work_id: 'w1', title: 'Thành Phố Buồn', composer: 'Lam Phương', musicxml: 3, chord_sheet: 2, working: 0 },
    { work_id: 'w2', title: 'Phố Xa', composer: null, musicxml: 0, chord_sheet: 0, working: 1 }] }
  : fn === 'music_work_get' ? { work_id: 'w1', title: 'Thành Phố Buồn', composer: 'Lam Phương', other_titles: [], products: [
    { kind: 'musicxml', id: 'x1', title: 'Bản gốc', composer: 'Lam Phương' },
    { kind: 'chord_sheet', id: 's1', title: 'Hợp âm chưa duyệt' },
    { kind: 'nhipphach', id: 'n1', title: 'Bản nhịp' }] }
  : [{ version_number: 1, is_current: true }] })

function show(workId: string | null) {
  const opened: string[] = []
  const view = render(<WorksPage rpc={rpc} chordLibrary={createMockChordLibrary()} loadBandNames={async () => ({})} workId={workId}
    onOpenWork={id => opened.push('work:' + id)} onBack={() => opened.push('back')} onOpenScore={id => opened.push('score:' + id)} onOpenChord={id => opened.push('chord:' + id)} />)
  return { view, opened }
}

test('danh sách: hiện tác phẩm, lọc theo loại, bấm mở tác phẩm', async () => {
  const { view, opened } = show(null)
  await settle()
  assert.ok(view.getByText('2 tác phẩm'))
  assert.ok(view.getByText('3 bản nhạc · 2 hợp âm', { exact: false }))
  fireEvent.click(view.getByRole('button', { name: 'Nhịp Phách' }))
  assert.equal(view.queryByText('Thành Phố Buồn'), null)
  assert.ok(view.getByText('1 tác phẩm'))
  fireEvent.click(view.getByRole('button', { name: /Phố Xa/ }))
  assert.deepEqual(opened, ['work:w2'])
  assert.equal(network, 0)
})

test('chi tiết: ba nhóm sản phẩm, mở bản nhạc; bài chưa duyệt không mở được; Nhịp Phách là liên kết', async () => {
  const { view, opened } = show('w1')
  await settle()
  assert.deepEqual(view.getAllByRole('heading', { level: 2 }).map(h => h.textContent), ['Bản nhạc MusicXML', 'Hợp âm', 'Nhịp Phách'])
  assert.ok(view.getByText(/Phiên bản 1/))
  assert.equal(view.queryByRole('button', { name: /Hợp âm chưa duyệt/ }), null)
  assert.equal(view.getByRole('link', { name: /Bản nhịp/ }).getAttribute('href'), '/nhipphach')
  fireEvent.click(view.getByRole('button', { name: /Bản gốc/ }))
  fireEvent.click(view.getByRole('button', { name: 'Tác phẩm' }))
  assert.deepEqual(opened, ['score:x1', 'back'])
  assert.equal(network, 0)
})
