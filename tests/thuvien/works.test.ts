import { test } from 'node:test'
import assert from 'node:assert/strict'
import { filterWorks, getWork, groupProducts, searchWorks, summaryOf, versionLabel, worksEnabled, xmlVersionInfo } from '../../src/thuvien/works.ts'
import type { Rpc } from '../../src/thuvien/works.ts'
import { activeNavItem, musicXmlUrl, sectionUrl, workIdFromSearch, worksFromSearch, worksUrl } from '../../src/thuvien/sections.ts'

const rpc = (data: unknown, seen: unknown[] = []): Rpc => async (fn, args) => { seen.push([fn, args]); return { data, error: null } }
const fail: Rpc = async () => ({ data: null, error: { message: 'MUSIC_FORBIDDEN' } })
const at = (path: string) => `https://x.test${path}`

test('tìm tác phẩm: gửi từ khoá đã cắt, đọc số đếm, lọc theo loại, tóm tắt', async () => {
  const seen: unknown[] = []
  const { total, rows } = await searchWorks(rpc({ total: 2, items: [
    { work_id: 'a', title: 'A', composer: '', musicxml: 2, chord_sheet: 1, working: 0 },
    { work_id: 'b', title: 'B', composer: 'X', musicxml: 0, chord_sheet: 0, working: 1 }] }, seen), '  a ')
  assert.equal(total, 2)
  assert.deepEqual(seen[0], ['music_work_search', { p_query: 'a', p_limit: 200 }])
  assert.equal(rows[0].composer, null)
  assert.deepEqual(filterWorks(rows, 'chord_sheet').map(r => r.workId), ['a'])
  assert.deepEqual(filterWorks(rows, 'nhipphach').map(r => r.workId), ['b'])
  assert.equal(filterWorks(rows, 'all').length, 2)
  assert.equal(summaryOf(rows[0]), '2 bản nhạc · 1 hợp âm')
  await assert.rejects(searchWorks(fail, ''), /MUSIC_FORBIDDEN/)
})

test('chi tiết: nhóm theo loại, thứ tự bản nhạc → hợp âm → Nhịp Phách, không bịa nhóm rỗng', async () => {
  const work = await getWork(rpc({ work_id: 'w', title: 'T', composer: null, other_titles: [], products: [
    { kind: 'nhipphach', id: 'n', title: 'N' }, { kind: 'musicxml', id: 'm', title: 'M', band_id: 'band', current_version_id: 'v' }] }), 'w')
  assert.deepEqual(groupProducts(work.products).map(g => g.kind), ['musicxml', 'nhipphach'])
  assert.equal(work.products[1].bandId, 'band')
})

test('phiên bản bản nhạc', async () => {
  const info = await xmlVersionInfo(rpc([{ version_number: 1, is_current: false }, { version_number: 2, is_current: true }]), 'm')
  assert.equal(versionLabel(info), 'Phiên bản 2 (có 2 phiên bản)')
  assert.equal(versionLabel({ number: 1, total: 1 }), 'Phiên bản 1')
  assert.equal(versionLabel(undefined), null)
})

test('cờ tính năng: tắt mặc định, bật bằng DB hoặc biến build của bản xem trước', () => {
  assert.equal(worksEnabled(undefined, null), false)
  assert.equal(worksEnabled('0', { config: {} }), false)
  assert.equal(worksEnabled(undefined, { config: { works_ui: true } }), true)
  assert.equal(worksEnabled(undefined, { config: { works_ui: 'true' } }), false)
  assert.equal(worksEnabled(undefined, { enabled: true } as never), false, 'bật công cụ không bật giao diện')
  assert.equal(worksEnabled('1', null), true)
})

test('địa chỉ: khu Tác phẩm không đụng địa chỉ cũ', () => {
  assert.equal(worksFromSearch(''), true)
  for (const old of ['?bai=1', '?muc=hopam', '?nap=nhac', '?muc=nhac']) assert.equal(worksFromSearch(old), false, old)
  assert.equal(worksUrl(at('/thuvien?muc=hopam&xem=v'), 'w'), '/thuvien?muc=tacpham&tp=w')
  assert.equal(workIdFromSearch('?muc=tacpham&tp=w'), 'w')
  assert.equal(musicXmlUrl(at('/thuvien?muc=tacpham&tp=w'), 's'), '/thuvien?muc=nhac&bai=s')
  assert.equal(sectionUrl(at('/thuvien?muc=tacpham&tp=w'), 'chords'), '/thuvien?muc=hopam')
  assert.equal(activeNavItem('?muc=nhac'), 'musicxml')
})
