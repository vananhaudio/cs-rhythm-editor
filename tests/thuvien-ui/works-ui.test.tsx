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

const { render, act, cleanup, fireEvent, within } = await import('@testing-library/react')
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
  : fn === 'my_music_caps' ? { manage: false }
  : [{ version_number: 1, is_current: true }] })

function show(workId: string | null) {
  const opened: string[] = []
  const view = render(<WorksPage rpc={rpc} chordLibrary={createMockChordLibrary()} loadBandNames={async () => ({})} loadProductNames={async () => ({})} workId={workId}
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
  assert.deepEqual(view.getAllByRole('heading', { level: 2 }).map(h => h.textContent), ['Bản nhạc MusicXML', 'Hợp âm', 'Nhịp Phách', 'Bản phối'])
  assert.ok(view.getByText(/Phiên bản 1/))
  assert.equal(view.queryByRole('button', { name: /Hợp âm chưa duyệt/ }), null)
  assert.equal(view.getByRole('link', { name: /Bản nhịp/ }).getAttribute('href'), '/nhipphach')
  fireEvent.click(view.getByRole('button', { name: /Bản gốc/ }))
  fireEvent.click(view.getByRole('button', { name: 'Tác phẩm' }))
  assert.deepEqual(opened, ['score:x1', 'back'])
  assert.equal(network, 0)
})

type Call = [string, Record<string, unknown>]
function showAdmin(workId: string | null, extra: Record<string, unknown> = {}) {
  const calls: Call[] = []
  const opened: string[] = []
  const admin = async (fn: string, args: Record<string, unknown>) => {
    calls.push([fn, args])
    if (fn in extra) return { error: null, data: extra[fn] }
    if (fn === 'my_music_caps') return { error: null, data: { manage: true } }
    if (fn === 'music_unlinked') return { error: null, data: [{ kind: 'musicxml', id: 'u1', title: 'Bài mới nạp', composer: null }] }
    if (fn === 'music_suggestions') return { error: null, data: { pairs: [] } }
    return rpc(fn)
  }
  const view = render(<WorksPage rpc={admin} chordLibrary={createMockChordLibrary()} loadBandNames={async () => ({})} loadProductNames={async () => ({})}
    workId={workId} onOpenWork={id => opened.push(id)} onBack={() => opened.push('back')} onOpenScore={() => {}} onOpenChord={() => {}} />)
  return { view, calls, opened }
}
const of = (calls: Call[], fn: string) => calls.filter(c => c[0] === fn).map(c => c[1])

test('không có quyền quản trị: không thấy công cụ nào, không gọi hàm quản trị', async () => {
  const { view } = show('w1')
  await settle()
  for (const name of ['Sửa', 'Lịch sử thay đổi', 'Tách tác phẩm…']) assert.equal(view.queryByRole('button', { name }), null, name)
  assert.equal(view.queryByRole('button', { name: /Thao tác với/ }), null)
})

test('Bản phối: có mục lọc, hiện trạng thái trống', async () => {
  const { view } = show(null)
  await settle()
  fireEvent.click(view.getByRole('button', { name: 'Bản phối' }))
  assert.ok(view.getByText('Chưa có bản phối.'))
  assert.ok(view.getByText('0 tác phẩm'))
})

test('sửa tên/tác giả: gửi đúng số hiệu chỉnh', async () => {
  const { view, calls } = showAdmin('w1', { music_work_get: { work_id: 'w1', title: 'Cũ', composer: 'A', revision: 3, products: [] }, music_work_update: {} })
  await settle()
  fireEvent.click(view.getByRole('button', { name: 'Sửa' }))
  fireEvent.change(view.getByLabelText('Tên tác phẩm'), { target: { value: ' Mới ' } })
  fireEvent.click(view.getByRole('button', { name: 'Lưu' }))
  await settle()
  assert.deepEqual(of(calls, 'music_work_update'), [{ p_work_id: 'w1', p_revision: 3, p_title: 'Mới', p_composer: 'A', p_other_titles: [], p_is_test: false, p_archived: false }])
})

test('hợp nhất: chọn đích, xem trước rồi mới gọi', async () => {
  const { view, calls, opened } = showAdmin('w1', { music_merge: {} })
  await settle()
  fireEvent.click(view.getByRole('button', { name: 'Hợp nhất vào tác phẩm khác…' }))
  await settle()
  const dialog = () => within(view.getByRole('dialog'))
  assert.equal(dialog().queryByRole('button', { name: /Thành Phố Buồn/ }), null, 'không tự hợp nhất vào chính nó')
  fireEvent.click(dialog().getByRole('button', { name: /Phố Xa/ }))
  assert.equal(of(calls, 'music_merge').length, 0)
  fireEvent.click(dialog().getByRole('button', { name: 'Hợp nhất' }))
  await settle()
  assert.deepEqual(of(calls, 'music_merge'), [{ p_source: 'w1', p_target: 'w2' }])
  assert.deepEqual(opened, ['w2'])
})

test('lịch sử: đợt thiết lập hàng loạt không có nút hoàn tác; thao tác thường phải bấm hai lần', async () => {
  const item = { work_id: 'w1', musicxml_id: 'x1' }
  const { view, calls } = showAdmin('w1', { music_undo: {}, music_history: [
    { batch: 1, at: '2026-12-24T13:22:00Z', entity: 'work', op: 'INSERT', before: null, after: { id: 'w1', title: 'Thành Phố Buồn' } },
    { batch: 1, at: '2026-12-24T13:22:00Z', entity: 'item', op: 'INSERT', before: null, after: item },
    { batch: 2, at: '2026-12-24T14:00:00Z', entity: 'item', op: 'DELETE', before: item, after: null }] })
  await settle()
  fireEvent.click(view.getByRole('button', { name: 'Lịch sử thay đổi' }))
  await settle()
  assert.ok(view.getByText(/Thiết lập ban đầu/))
  assert.ok(view.getByText('Gỡ bản nhạc “Bản gốc”'))
  assert.equal(view.getAllByRole('button', { name: 'Hoàn tác' }).length, 1)
  fireEvent.click(view.getByRole('button', { name: 'Hoàn tác' }))
  assert.equal(of(calls, 'music_undo').length, 0)
  fireEvent.click(view.getByRole('button', { name: 'Bấm lần nữa để hoàn tác' }))
  await settle()
  assert.deepEqual(of(calls, 'music_undo'), [{ p_batch: 2 }])
})

test('hàng chờ: tạo tác phẩm rồi gắn; gắn lỗi thì hoàn tác việc tạo', async () => {
  const { view, calls } = showAdmin(null, { music_work_create: { work_id: 'n1', batch: 9 }, music_link: {} })
  await settle()
  fireEvent.click(view.getByRole('button', { name: /Chưa xếp vào tác phẩm/ }))
  await settle()
  fireEvent.click(view.getByRole('button', { name: 'Tạo mới' }))
  await settle()
  assert.deepEqual(of(calls, 'music_link'), [{ p_work_id: 'n1', p_kind: 'musicxml', p_product_id: 'u1' }])
  assert.equal(of(calls, 'music_undo').length, 0)
  const { createAndLink, splitWork } = await import('../../src/thuvien/worksAdmin')
  const seen: string[] = []
  const failing = async (fn: string) => { seen.push(fn); return fn === 'music_work_create' ? { data: { work_id: 'n', batch: 5 }, error: null }
    : fn === 'music_undo' ? { data: {}, error: null } : { data: null, error: { message: 'MUSIC_FORBIDDEN' } } }
  const f = { title: 'T', composer: '', otherTitles: [], isTest: false }
  await assert.rejects(createAndLink(failing, f, { kind: 'musicxml', id: 'u' }))
  await assert.rejects(splitWork(failing, f, [{ kind: 'musicxml', id: 'u' }]))
  assert.deepEqual(seen, ['music_work_create', 'music_link', 'music_undo', 'music_work_create', 'music_move', 'music_undo'])
})
