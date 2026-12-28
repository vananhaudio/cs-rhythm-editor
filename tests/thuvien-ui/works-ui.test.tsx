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
const imported: unknown[][] = []
const fakeImport = async (...args: unknown[]) => { imported.push(args); return { id: 'new1', title: String(args[1]), composer: null, created_at: '' } }
const XML = '<?xml version="1.0"?><score-partwise><part-list><score-part id="P1"><part-name>P</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions></attributes><note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration></note></measure></part></score-partwise>'
async function chooseFile(input: Element) {
  const file = { name: 'bai.musicxml', text: async () => XML }
  Object.defineProperty(input, 'files', { configurable: true, value: [file] })
  fireEvent.change(input)
  await settle()
}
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
    loadBands={async () => ({ admin: true, bands: [] })} onNewChord={id => opened.push('new-chord:' + id)} onEditChord={id => opened.push('edit-chord:' + id)} importXml={fakeImport}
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
    loadBands={async () => ({ admin: true, bands: [] })} onNewChord={id => opened.push('new-chord:' + id)} onEditChord={id => opened.push('edit-chord:' + id)} importXml={fakeImport}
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

test('nạp trong tác phẩm: bản nhạc MỚI đi qua đường nạp cũ rồi gắn; hợp âm mới mở trình soạn', async () => {
  const { view, calls, opened } = showAdmin('w1', { music_link: {} })
  await settle()
  fireEvent.click(view.getByRole('button', { name: 'Bài hợp âm mới…' }))
  assert.deepEqual(opened, ['new-chord:w1'])
  fireEvent.click(view.getByRole('button', { name: 'Bản nhạc MusicXML mới…' }))
  await settle()
  await chooseFile(view.getByLabelText(/Tệp MusicXML/))
  fireEvent.click(view.getByRole('button', { name: 'Thêm bản nhạc mới' }))
  await settle()
  assert.equal(imported.length, 1)
  assert.deepEqual(of(calls, 'music_link'), [{ p_work_id: 'w1', p_kind: 'musicxml', p_product_id: 'new1' }])
  assert.equal(of(calls, 'music_xml_publish').length, 0, 'sản phẩm mới không đụng phiên bản của bản khác')
})

test('thêm phiên bản: gửi đúng bản nền, không nạp sản phẩm mới', async () => {
  imported.length = 0
  const { view, calls } = showAdmin('w1', { my_music_caps: { manage: true, publish: true }, music_xml_publish: { version_number: 2, created: true },
    music_xml_version_list: [{ version_id: 'v1', version_number: 1, is_current: true }] })
  await settle()
  fireEvent.click(view.getByRole('button', { name: 'Thao tác với Bản gốc' }))
  fireEvent.click(view.getByRole('button', { name: 'Phiên bản…' }))
  await settle()
  await chooseFile(view.getByLabelText(/Tệp MusicXML/))
  fireEvent.click(view.getByRole('button', { name: 'Thêm phiên bản mới' }))
  await settle()
  assert.deepEqual(of(calls, 'music_xml_publish'), [{ p_musicxml_id: 'x1', p_base_version_id: 'v1', p_musicxml_text: XML, p_note: null }])
  assert.equal(imported.length, 0)
  assert.equal(of(calls, 'music_link').length, 0)
  assert.ok(view.getByText('Đã thêm phiên bản 2.'))
})

test('khung: bật "Tác phẩm" thì không còn sidebar, đường dẫn cũ nằm trong menu ⋯; tắt thì giữ nguyên', async () => {
  const { default: Shell } = await import('../../src/thuvien/ThuVienShell')
  const went: string[] = []
  const shell = (showWorks: boolean) => render(<Shell showWorks={showWorks} active="works" onNavigate={id => went.push(id)} session={{ status: 'loading' } as never}><p>nội dung</p></Shell>)
  const on = shell(true)
  assert.equal(on.container.querySelector('.cs-sidebar'), null)
  assert.equal(on.queryByRole('button', { name: 'Mở menu' }), null)
  fireEvent.click(on.getByRole('button', { name: 'Công cụ thư viện' }))
  assert.deepEqual(on.getAllByRole('menuitem').map(i => i.textContent),
    ['Danh sách bài hát có hợp âm', 'Danh sách bản nhạc MusicXML', 'Nạp hợp âm mới', 'Nạp bản nhạc mới', 'Nâng cao'])
  fireEvent.click(on.getByRole('menuitem', { name: 'Danh sách bản nhạc MusicXML' }))
  assert.deepEqual(went, ['musicxml'])
  cleanup()
  const off = shell(false)
  assert.ok(off.container.querySelector('.cs-sidebar'))
  assert.equal(off.queryByRole('button', { name: 'Công cụ thư viện' }), null)
})

// ── MBO 02: bản phối ──
const arrList = [{ id: 'a1', name: 'Bản phối 1', archived: false, versions: [
  { id: '11111111-0000-4000-8000-000000000001', number: 1, parent_id: null, source_title: 'Bản gốc', source_version_number: 1, created_at: '2026-12-24T10:00:00Z' },
  { id: '11111111-0000-4000-8000-000000000002', number: 2, parent_id: '11111111-0000-4000-8000-000000000001', source_title: 'Bản gốc', source_version_number: 1, created_at: '2026-12-24T11:00:00Z' }] },
  { id: 'a2', name: 'Bản đã cất', archived: true, versions: [] }]
function arrRpc(manage: boolean, reply: { data: unknown; error: { message: string } | null }, calls: string[] = []) {
  return async (fn: string) => {
    calls.push(fn)
    if (fn === 'my_music_caps') return { error: null, data: { manage, publish: false } }
    if (fn === 'music_arr_list') return reply
    if (fn === 'music_arr_counts') return { error: reply.error, data: reply.error ? null : { w2: 1 } }
    if (fn === 'music_unlinked' || fn === 'music_suggestions') return { error: null, data: [] }
    return rpc(fn)
  }
}
const showWith = (fake: ReturnType<typeof arrRpc>, workId: string | null) => render(<WorksPage rpc={fake} chordLibrary={createMockChordLibrary()} loadBandNames={async () => ({})}
  loadProductNames={async () => ({})} workId={workId} loadBands={async () => ({ admin: true, bands: [] })} onNewChord={() => {}} onEditChord={() => {}}
  onOpenWork={() => {}} onBack={() => {}} onOpenScore={() => {}} onOpenChord={() => {}} />)

test('Bản phối: quản trị thấy bản phối, mở đúng phiên bản bằng Music Composer; bản đã cất ẩn', async () => {
  const view = showWith(arrRpc(true, { data: arrList, error: null }), 'w1')
  await settle()
  const link = view.getByRole('link', { name: 'Mở Bản phối 1 V2 bằng Music Composer' }) as HTMLAnchorElement
  assert.equal(link.href, 'http://127.0.0.1:4640/?mo=11111111-0000-4000-8000-000000000002')
  assert.equal(view.queryByText('Bản đã cất'), null)
  fireEvent.click(view.getByRole('button', { name: 'Xem cả 2 phiên bản' }))
  assert.ok(view.getByRole('link', { name: 'Mở Bản phối 1 V1 bằng Music Composer' }))
})

test('Bản phối: bộ lọc đếm theo tác phẩm', async () => {
  const view = showWith(arrRpc(true, { data: arrList, error: null }), null)
  await settle()
  fireEvent.click(view.getByRole('button', { name: 'Bản phối' }))
  assert.ok(view.getByText('1 tác phẩm'))
  assert.ok(view.getByText('Phố Xa'))
})

test('Bản phối: chưa migration thì trang giữ như cũ', async () => {
  const view = showWith(arrRpc(true, { data: null, error: { message: 'Could not find the function public.music_arr_list(p_work_id) in the schema cache' } }), 'w1')
  await settle()
  assert.ok(view.getByText('Chưa có bản phối.'))
  assert.equal(view.queryByRole('alert'), null)
})

test('Bản phối: không có quyền quản trị thì không gọi hàm bản phối', async () => {
  const calls: string[] = []
  const view = showWith(arrRpc(false, { data: arrList, error: null }, calls), 'w1')
  await settle()
  assert.ok(view.getByText('Chưa có bản phối.'))
  assert.equal(calls.filter(c => c.startsWith('music_arr')).length, 0)
})

test('địa chỉ Music Composer chỉ nhận địa chỉ trên máy', async () => {
  const { composerUrlOf, COMPOSER_URL } = await import('../../src/thuvien/arrangements')
  assert.equal(composerUrlOf('http://localhost:4600/'), 'http://localhost:4600')
  for (const bad of ['https://xau.example/', 'http://127.0.0.1.xau.example:80', 'javascript:alert(1)', 5]) assert.equal(composerUrlOf(bad), COMPOSER_URL)
})
