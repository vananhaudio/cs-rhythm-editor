import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildScheduleText, type ClassRow } from '../../supabase/functions/class-ai/schedule.ts'

const base: ClassRow = { id: '1', code: 'X', name: 'X', schedule: null, start_date: '2026-12-02', end_date: '2027-06-09', status: 'upcoming', weekday: 3, start_time: '20:30:00', duration_minutes: 90, total_sessions: 24, price: '2376k', public_product: 'dem_hat_nang_cao', public_enroll: true }
const rows: ClassRow[] = [
  { ...base, id: 'a', code: 'DH2.T4', name: 'Đệm hát 2' },
  { ...base, id: 'b', code: 'TRONG.T6', name: 'Trống điện tử ảo', weekday: 5, start_date: '2027-01-08', end_date: '2027-01-29', total_sessions: 4, price: '396.000đ', public_product: 'trong_dien_tu_ao' },
  { ...base, id: 'c', code: 'HT2026.TH01', name: 'Hành trình 2026', status: 'completed', end_date: '2027-09-26', public_enroll: false },
  { ...base, id: 'd', code: 'HUY', name: 'Lớp đã huỷ', status: 'cancelled' },
]
const packs = [{ name: 'm', config: { plan_label: 'Theo tháng', price_vnd: 499000 } }]
const out = buildScheduleText(rows, [], [], packs, new Date('2026-12-16T03:00:00Z'))
const section = (letter: string) => out.split(`\n\n${letter}. `)[1].split('\n\n')[0]

test('lớp đang tuyển: tên, mã, giờ, khai giảng, học phí đúng loại', () => {
  assert.match(section('A'), /Đệm hát 2 \[mã DH2\.T4\] · lịch: Thứ 4 20:30–22:00 · khai giảng 02\/12\/2026.*Theo tháng: 499\.000đ\/tháng/)
  assert.match(section('A'), /Trống điện tử ảo.*Thứ 6 20:30–22:00.*08\/01\/2027 · thời lượng 4 buổi.*SẮP KHAI GIẢNG.*học phí 396\.000đ\/khoá/)
  assert.doesNotMatch(section('A'), /2376k/)
})
test('lớp đã kết thúc nêu ở D, không nêu ngày kết thúc tương lai; lớp huỷ không xuất hiện', () => {
  assert.match(section('D'), /Hành trình 2026/)
  assert.doesNotMatch(section('D'), /2027/)
  assert.doesNotMatch(out, /Lớp đã huỷ/)
})

test('dữ liệu Class đổi thì văn bản đổi theo, không cần sửa mã', () => {
  const changed = rows.map(r => r.code === 'TRONG.T6' ? { ...r, price: '450.000đ', start_date: '2027-01-15', weekday: 6 } : r.code === 'DH2.T4' ? { ...r, status: 'completed' } : r)
  const next = buildScheduleText(changed, [], [], packs, new Date('2026-12-16T03:00:00Z'))
  assert.match(next, /Thứ 7 20:30–22:00 · khai giảng 15\/01\/2027.*450\.000đ\/khoá/)
  assert.match(next.split('\n\nD. ')[1], /Đệm hát 2/)
})
