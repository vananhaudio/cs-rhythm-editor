// Khối "LỊCH LỚP THẬT" cho Mira tuyển sinh. Hàm thuần: nhận dữ liệu đọc từ cùng nguồn với trang Class
// (class_schedule, class_stages, class_sessions, packages) → văn bản đưa vào ngữ cảnh. Không tự điền chỗ thiếu.

export type ClassRow = {
  id: string; code: string | null; name: string | null; schedule: string | null; start_date: string | null; end_date: string | null
  status: string | null; weekday: number | null; start_time: string | null; duration_minutes: number | null; total_sessions: number | null
  price: string | null; public_product: string | null; public_enroll: boolean | null
}
export type StageRow = { class_id: string; stage_no: number; public_title: string | null; starts_on: string | null; ends_on: string | null }
export type SessionRow = { class_id: string; start_at: string; status: string | null }
export type PackageRow = { name: string; config: { plan_label?: string; price_vnd?: number; total_vnd?: number } | null }

// Khoá ngắn thu học phí trọn khoá (class_schedule.price) — khớp kind 'course' ở src/class-content.ts.
export const COURSE_PRODUCTS = ['trong_dien_tu_ao']
// Cùng danh sách ẩn khỏi tuyển sinh với ClassLandingPage.
const HIDDEN = ['draft', 'cancelled', 'merged', 'completed', 'paused']

const dmy = (s: string) => { const [y, m, d] = s.split('-'); return `${d}/${m}/${y}` }
const vnd = (n: number) => new Intl.NumberFormat('vi-VN').format(n) + 'đ'

function when(r: ClassRow): string {
  if (r.weekday === null || !r.start_time) return r.schedule || 'chưa có giờ học trong hệ thống'
  const [hh, mm] = r.start_time.split(':').map(Number)
  const hm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
  const day = r.weekday === 0 ? 'Chủ nhật' : `Thứ ${r.weekday + 1}`
  const begin = hh * 60 + mm
  return `${day} ${hm(begin)}–${hm(begin + (r.duration_minutes || 90))}`
}

export function buildScheduleText(rows: ClassRow[], stages: StageRow[], sessions: SessionRow[], packages: PackageRow[], now: Date): string {
  const today = new Date(now.getTime() + 7 * 3600000).toISOString().slice(0, 10)   // ngày theo giờ VN

  const plans = packages.flatMap(p => p.config?.price_vnd
    ? [`${p.config.plan_label ?? p.name}: ${vnd(p.config.price_vnd)}/tháng${p.config.total_vnd ? ` (tổng ${vnd(p.config.total_vnd)})` : ''}`]
    : []).join(' HOẶC ')

  const describe = (r: ClassRow) => {
    const stage = stages.filter(s => s.class_id === r.id).sort((a, b) => a.stage_no - b.stage_no)
      .find(s => !s.ends_on || s.ends_on >= today)
    const teach = sessions.filter(s => s.class_id === r.id && s.status !== 'cancelled' && s.status !== 'holiday')
    const done = teach.filter(s => s.status === 'completed' || (new Date(s.start_at).getTime() <= now.getTime() && s.status !== 'rescheduled')).length
    const started = !!r.start_date && r.start_date <= today
    return [
      `- ${r.name} [mã ${r.code ?? 'chưa có'}]`,
      stage?.public_title && stage.public_title !== r.name
        ? `chặng ${stage.starts_on && stage.starts_on > today ? `kế tiếp từ ${dmy(stage.starts_on)}` : 'đang học'}: ${stage.public_title}` : '',
      `lịch: ${when(r)}`,
      r.start_date ? `khai giảng ${dmy(r.start_date)}` : '',
      r.total_sessions ? `thời lượng ${r.total_sessions} buổi` : '',
      r.end_date ? `dự kiến kết thúc ${dmy(r.end_date)}` : '',
      started && teach.length ? `đã qua ${done}/${teach.length} buổi` : '',
    ].filter(Boolean).join(' · ')
  }

  const open: string[] = [], running: string[] = [], waiting: string[] = [], ended: string[] = []
  for (const r of rows) {
    const past = !!r.end_date && r.end_date < today
    if (r.status === 'completed' || (past && !HIDDEN.includes(r.status ?? ''))) {
      // Lớp đóng sớm còn end_date ở tương lai → không nêu ngày kết thúc, tránh nói sai.
      ended.push(`- ${r.name} [mã ${r.code ?? 'chưa có'}]${past ? ` · kết thúc ${dmy(r.end_date!)}` : ''}`)
      continue
    }
    if (HIDDEN.includes(r.status ?? '')) continue
    const started = r.start_date ? r.start_date <= today : r.status === 'active'
    const state = started ? 'ĐANG HỌC' : 'SẮP KHAI GIẢNG'
    if (r.public_enroll && r.public_product) {
      const fee = COURSE_PRODUCTS.includes(r.public_product)
        ? (r.price ? `học phí ${r.price}/khoá` : 'học phí: chưa có trong hệ thống')
        : (plans ? `học phí theo gói — ${plans}` : 'học phí: chưa có trong hệ thống')
      open.push(`${describe(r)} · tình trạng: ${state}, ĐANG NHẬN ĐĂNG KÝ · ${fee}`)
    } else (started ? running : waiting).push(describe(r))
  }

  const block = (title: string, list: string[]) => `${title}:\n${list.length ? list.join('\n') : '(không có lớp nào)'}`
  return [
    `\n\n========== LỊCH LỚP THẬT (đọc từ hệ thống ở từng lượt chat) ==========`,
    `HÔM NAY là ${dmy(today)}. Giờ học theo giờ Việt Nam.`,
    block('A. LỚP ĐANG TUYỂN SINH (được tư vấn và mời đăng ký)', open),
    block('B. LỚP ĐANG HỌC, KHÔNG tuyển công khai (không mời đăng ký, muốn vào thì nhắn Zalo thầy)', running),
    block('C. LỚP CHƯA KHAI GIẢNG, chưa tuyển công khai', waiting),
    block('D. LỚP ĐÃ KẾT THÚC (không còn nhận học viên)', ended),
    `QUY TẮC BẮT BUỘC:
- Danh sách trên là nguồn DUY NHẤT về lớp, lịch, khai giảng, học phí và tuyển sinh. Nếu phần khác (kể cả kiến thức tham khảo hay tin nhắn cũ) nói khác thì theo danh sách này.
- Lớp không có trong A, B, C, D: nói là hiện không có trong lịch. Danh mục khoá học / lộ trình KHÔNG có nghĩa là đang có lớp.
- Thiếu thông tin nào thì nói chưa có và mời nhắn Zalo thầy Văn Anh (zalo.me/vananhguitarist). Không đoán ngày, giờ, học phí.`,
  ].join('\n\n')
}
