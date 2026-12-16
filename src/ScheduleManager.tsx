// Tab "🗓 Lịch lớp" trong /admin — quản lý lịch lớp học (thay Google Sheet).
// Mỗi lớp gắn NHIỀU khoá (tick) + 1 nhóm Zalo → nền tảng cho đăng ký 1-chạm.
import { useEffect, useState, type CSSProperties } from 'react'
import ClassJoinCode from './admin/ClassJoinCode'
import { PRODUCTS, type PublicProductKey } from './class-content'
import { supabase } from './supabase'
import { buildClassCode, dangLop, soFromClassCode } from './hanhtrinh'
import { generateSessions, isOpenEnded, realEndDate, realStartDate, scheduleRangeText, scheduleText, fmtDMY, progressInfo, WEEKDAYS, STATUS, statusInfo, type SessionRow } from './journey/sessions'
import { planSessionSync, type StoredSession } from './journey/sessionSync'
import CalendarWeek from './journey/CalendarWeek'
import EntityImageField from './EntityImageField'
import ScheduleDashboard from './journey/ScheduleDashboard'
import JourneyMap from './journey/JourneyMap'
import DemandsBoard from './journey/DemandsBoard'
import OffersBoard from './journey/OffersBoard'
import MiraPlanner from './journey/MiraPlanner'
import AiAssistant from './AiAssistant'
import TopicBoard from './journey/TopicBoard'

// Nhãn bậc thực hành Class 2.0 (hiển thị)
const STAGE_LABEL: Record<string, string> = {
  co_ban: 'Cơ bản',
  phat_trien: 'Phát triển',
  nang_cao: 'Nâng cao',
}

const S = {
  accent: '#2D6A4F', accentLight: '#E9F3EC', surface: '#FFFFFF', bg: '#F4F4F5',
  text1: '#18181B', text2: '#52525B', text3: '#A1A1AA', border: '#E4E4E7',
  ok: '#16A34A', okBg: '#F0FDF4', err: '#DC2626',
}
const SECTIONS = [
  { v: 'upcoming', l: 'Sắp khai giảng' },
  { v: 'active', l: 'Đang học' },
  { v: 'smallgroup', l: 'Nhóm nhỏ' },
  { v: 'oneonone', l: '1 kèm 1' },
]

interface Cls {
  id: string; code: string | null; name: string; section: string
  schedule: string | null; start_text: string | null; duration: string | null; price: string | null
  course_ids: string[]; main_course_id: string | null; group_id: string | null; zoom_url: string | null
  sort_order: number; is_active: boolean
  // ── Journey OS: lịch thật ──
  start_date: string | null; weekday: number | null; start_time: string | null
  duration_minutes: number; total_sessions: number; end_date: string | null; status: string
  // ── HT2027: chương trình (nghỉ giữa chặng + mã chương trình + múi giờ) ──
  program_code: string | null; breaks_after: number[] | null; timezone: string | null
  // ── Class 2.0: nhóm THỰC HÀNH (hiện trên /azz) ──
  show_on_practice_schedule: boolean; stage: string | null; practice_type: string | null; metadata: Record<string, unknown>
  // ── Tuyển sinh public (09/2026): cohort thuộc sản phẩm nào + đang tuyển không ──
  public_product: PublicProductKey | null; public_enroll: boolean
  // ── Ảnh bìa lớp (entity_cover_v1): trống → ảnh khoá chính; thẻ chia sẻ cùng đọc ──
  cover_url: string | null
}
interface Course { id: string; name: string; code: string | null }
interface Grp { id: string; name: string; code: string | null; group_type: string; zalo_url: string | null; is_active?: boolean }
// Nhóm thành viên CANONICAL của lớp (RPC admin_class_member_summary — cùng nguồn Social/App, docs/CLASS-MEMBERSHIP-CANONICAL.md)
interface MemberSummary { class_id: string; group_id: string | null; member_count: number; curriculum_access_count: number }
const LIVE = (status: string | null | undefined) => !['cancelled', 'merged', 'completed', 'draft'].includes(status ?? '')

const blank = (): Cls => ({
  id: '', code: '', name: '', section: 'upcoming', schedule: '', start_text: '', duration: '8 buổi · mỗi buổi 90 phút',
  price: '990k', course_ids: [], main_course_id: null, group_id: null, zoom_url: '', sort_order: 0, is_active: true,
  start_date: null, weekday: null, start_time: '19:00', duration_minutes: 90, total_sessions: 8, end_date: null, status: 'upcoming',
  program_code: null, breaks_after: null, timezone: 'Asia/Ho_Chi_Minh',
  stage: null, practice_type: null, metadata: {},
  show_on_practice_schedule: false,
  public_product: null, public_enroll: false,
  cover_url: null,
})

export default function ScheduleManager() {
  const [rows, setRows] = useState<Cls[]>([])
  const [courses, setCourses] = useState<Course[]>([])
  const [groups, setGroups] = useState<Grp[]>([])
  const [summary, setSummary] = useState<Record<string, MemberSummary>>({})
  const [form, setForm] = useState<Cls | null>(null)   // null = không mở form
  const [soKhoa, setSoKhoa] = useState('')             // số khoá (biến đổi) → ghép mã lớp
  const [zaloUrl, setZaloUrl] = useState('')           // link nhóm Zalo (nhóm ≡ mã lớp)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [sessById, setSessById] = useState<Record<string, SessionRow[]>>({})  // buổi theo lớp
  const [view, setView] = useState<'list' | 'calendar' | 'journey' | 'demands' | 'offers' | 'mira' | 'dashboard' | 'topics'>('list')
  const [demandCount, setDemandCount] = useState(0)  // nhu cầu đang chờ (badge tab)
  const [topicCount, setTopicCount] = useState(0)    // chủ đề hỗ trợ đang chờ (badge tab)

  const load = async () => {
    const { data } = await supabase.from('class_schedule').select('*').order('sort_order').order('created_at')
    setRows((data ?? []) as Cls[])
    supabase.rpc('admin_class_member_summary').then(({ data: sm }) => setSummary(Object.fromEntries(((sm ?? []) as MemberSummary[]).map(r => [r.class_id, r]))))
    const { data: sess } = await supabase.from('class_sessions').select('class_id,session_number,start_at,status,event_type')
    const map: Record<string, SessionRow[]> = {}
    for (const s of (sess ?? []) as any[]) (map[s.class_id] ??= []).push(s)
    setSessById(map)
  }
  useEffect(() => {
    load()
    supabase.from('edu_courses').select('id,name,code').order('sort_order').then(({ data }) => setCourses((data ?? []) as Course[]))
    supabase.from('edu_groups').select('id,name,code,group_type,zalo_url,is_active').order('name').then(({ data }) => setGroups((data ?? []) as Grp[]))
  }, [])
  // đếm nhu cầu đang chờ (badge tab) — làm mới khi đổi tab để phản ánh thay đổi
  useEffect(() => {
    supabase.from('class_demands').select('id', { count: 'exact', head: true }).eq('status', 'waiting').then(({ count }) => setDemandCount(count ?? 0))
    supabase.from('practice_topic_interests').select('id', { count: 'exact', head: true }).eq('status', 'new').then(({ count }) => setTopicCount(count ?? 0))
  }, [view])

  const mainCode = () => courses.find(c => c.id === form?.main_course_id)?.code ?? null   // mã năng lực khoá chính
  const maLop = () => buildClassCode(mainCode(), soKhoa) ?? (form?.code || '')            // mã lớp = DH2.KD16

  const set = (patch: Partial<Cls>) => setForm(f => f ? { ...f, ...patch } : f)
  const toggleCourse = (id: string) => setForm(f => {
    if (!f) return f
    const has = f.course_ids.includes(id)
    const course_ids = has ? f.course_ids.filter(x => x !== id) : [...f.course_ids, id]
    // bỏ tick khoá đang là "chính" → gỡ chính; tick khoá đầu tiên → tự làm chính
    let main_course_id = f.main_course_id
    if (has && main_course_id === id) main_course_id = null
    if (!has && !main_course_id) main_course_id = id
    return { ...f, course_ids, main_course_id }
  })

  const save = async () => {
    if (!form || !form.name.trim()) { setMsg('Nhập tên lớp trước nhé.'); return }
    setBusy(true); setMsg('')
    const code = maLop().trim() || null
    // CHUẨN MÃ: lớp năng lực (có dạng lớp) BẮT BUỘC có mã lớp → chặn lưu thiếu Số khoá (tránh lệch nhóm↔lịch)
    const nl = mainCode()
    if (nl && dangLop(nl) && !code) {
      setBusy(false); setMsg(`Lớp năng lực ${nl} cần nhập "Số khoá" để sinh mã lớp (nhóm Zalo ≡ mã lớp). Xem docs/QUY-TAC-MA.md.`); return
    }
    // NHÓM THÀNH VIÊN CANONICAL (cohort_group_id; group_id chỉ là bản sao). Lớp ĐÃ có nhóm → giữ đúng nhóm Admin chọn,
    // KHÔNG dò lại theo mã (mã nhóm có thể khác mã lớp, vd nhóm HT2027 của lớp HT2027.TH01). docs/CLASS-MEMBERSHIP-CANONICAL.md
    const linkedGroup = form.group_id ? groups.find(g => g.id === form.group_id) : null
    if (form.group_id && !linkedGroup) {
      setBusy(false); setMsg('Không xác minh được nhóm đang gắn với lớp. Tải lại trước khi lưu lịch.'); return
    }
    let group_id = form.group_id || null
    if (linkedGroup) {
      if (linkedGroup.group_type !== 'class' && (zaloUrl.trim() || null) !== (linkedGroup.zalo_url || null)) {
        const { error: updateGroupError } = await supabase.from('edu_groups').update({ zalo_url: zaloUrl.trim() || null }).eq('id', linkedGroup.id)
        if (updateGroupError) { setBusy(false); setMsg('Cập nhật link nhóm Zalo lỗi: ' + updateGroupError.message); return }
      }
    } else if (code) {
      // Lớp CHƯA có nhóm: dùng nhóm Zalo mang đúng mã lớp nếu đã có, không thì tạo mới — rồi hiện rõ ở dòng "Nhóm thành viên".
      const { data: exist, error: groupError } = await supabase.from('edu_groups').select('id,group_type').ilike('code', code).limit(1)
      if (groupError) { setBusy(false); setMsg('Không kiểm tra được nhóm của lớp: ' + groupError.message); return }
      if (exist?.[0]?.id) {
        if (exist[0].group_type !== 'class') {
          const { error: updateGroupError } = await supabase.from('edu_groups').update({ is_active: true, zalo_url: zaloUrl.trim() || null }).eq('id', exist[0].id)
          if (updateGroupError) { setBusy(false); setMsg('Cập nhật nhóm Zalo lỗi: ' + updateGroupError.message); return }
        }
        group_id = exist[0].id
      } else {
        const { data: g, error: gErr } = await supabase.from('edu_groups')
          .insert({ code, name: code, group_type: 'zalo', is_active: true, zalo_url: zaloUrl.trim() || null })
          .select('id').single()
        if (gErr) { setBusy(false); setMsg('Tạo nhóm Zalo lỗi: ' + gErr.message); return }
        group_id = g?.id ?? group_id
      }
    }
    // Khoá chính: ưu tiên ★ đã chọn; nếu chưa, lấy khoá đầu KHÔNG PHẢI NM (NM không làm khoá chính)
    const nonNM = form.course_ids.find(id => courses.find(c => c.id === id)?.code !== 'NM')
    // Lịch nghỉ/lock chung → engine bỏ qua các ngày này (nghỉ lễ, Tết, ngày admin khóa)
    const { data: offRows } = await supabase.from('class_off_days').select('off_date').eq('is_active', true)
    const skipDates = ((offRows ?? []) as { off_date: string }[]).map(r => r.off_date)
    // Sinh buổi từ ngày/giờ thật → tính ngày kết thúc; gợi ý text lịch cũ nếu thầy chưa nhập tay
    // Lớp dài hạn (total_sessions = 0, vd Gen Z — Z2): KHÔNG sinh buổi, KHÔNG end_date giả
    const openEnded = isOpenEnded(form.total_sessions)
    const sessions = openEnded ? [] : generateSessions(form.start_date, form.weekday, form.start_time, form.duration_minutes, form.total_sessions, {
      breaksAfter: form.breaks_after ?? undefined,
      skipDates,
    })
    const rec: any = {
      code, name: form.name.trim(), section: form.section,
      // 3 field HIỂN THỊ tự derive từ CANONICAL schedule — KHÔNG nhập tay, KHÔNG lấy từ sessions
      // (sessions là dữ liệu DERIVED — không dùng quay ngược làm nguồn cho legacy fields)
      schedule: (openEnded ? scheduleRangeText(form.weekday, form.start_time, form.duration_minutes) : scheduleText(form.weekday, form.start_time)) || form.schedule || null,
      start_text: form.start_date ? fmtDMY(form.start_date) : (form.start_text || null),
      duration: openEnded ? `Hàng tuần · mỗi buổi ${form.duration_minutes || 90} phút · không giới hạn số buổi` : `${form.total_sessions || 8} buổi · mỗi buổi ${form.duration_minutes || 90} phút`,
      price: form.price?.trim() || null,
      course_ids: form.course_ids, main_course_id: form.main_course_id || nonNM || form.course_ids[0] || null,
      group_id, zoom_url: form.zoom_url?.trim() || null,
      sort_order: form.sort_order || 0, is_active: form.is_active,
      start_date: openEnded ? (form.start_date || null) : (realStartDate(sessions) || form.start_date || null),
      weekday: form.weekday, start_time: form.start_time || null,
      duration_minutes: form.duration_minutes || 90, total_sessions: openEnded ? 0 : (form.total_sessions || 8),
      end_date: openEnded ? null : realEndDate(sessions), status: form.status || 'upcoming',
      program_code: form.program_code?.trim() || null,
      breaks_after: form.breaks_after?.length ? form.breaks_after : null,
      timezone: form.timezone || 'Asia/Ho_Chi_Minh',
      // Nhóm thực hành Class 2.0 — show_on_practice_schedule là CỜ hiển thị (public /azz);
      // stage/practice_type chỉ là mô tả sư phạm, ĐỘC LẬP với cờ.
      show_on_practice_schedule: form.show_on_practice_schedule,
      stage: form.stage || null,
      practice_type: form.practice_type?.trim() || null,
      metadata: form.metadata || {},
      // Tuyển sinh public: không có sản phẩm thì không thể đang tuyển
      public_product: form.public_product || null,
      public_enroll: !!form.public_product && !!form.public_enroll,
      cover_url: form.cover_url || null,
    }
    let classId = form.id
    if (form.id) {
      const { error } = await supabase.from('class_schedule').update(rec).eq('id', form.id)
      if (error) { setBusy(false); setMsg('Lưu lỗi: ' + error.message); return }
    } else {
      const { data: ins, error } = await supabase.from('class_schedule').insert(rec).select('id').single()
      if (error) { setBusy(false); setMsg('Lưu lỗi: ' + error.message); return }
      classId = ins!.id
    }
    // Đồng bộ theo (class_id, session_number): giữ ID, trạng thái do người quản lý
    // quyết định, title/note và các trường ngoài lịch. Không xóa để rebuild.
    if (classId && sessions.length) {
      const { data: current, error: readError } = await supabase.from('class_sessions')
        .select('id,session_number,event_type,status,start_at,end_at,title,note').eq('class_id', classId)
      if (readError) { setBusy(false); setMsg('Đọc buổi lỗi: ' + readError.message); return }
      let plan
      try { plan = planSessionSync((current ?? []) as StoredSession[], sessions) }
      catch (e) { setBusy(false); setMsg('Lịch buổi không hợp lệ: ' + (e instanceof Error ? e.message : String(e))); return }
      for (const change of plan.updates) {
        const { error } = await supabase.from('class_sessions').update(change.patch)
          .eq('id', change.id).eq('status', change.expectedStatus)
        if (error) { setBusy(false); setMsg('Cập nhật buổi lỗi: ' + error.message); return }
      }
      for (const item of plan.inserts) {
        const { error } = await supabase.from('class_sessions').insert({ class_id: classId, ...item })
        if (error) { setBusy(false); setMsg('Thêm buổi lỗi: ' + error.message); return }
      }
    }
    setBusy(false)
    setForm(null)
    supabase.from('edu_groups').select('id,name,code,group_type,zalo_url,is_active').order('name').then(({ data }) => setGroups((data ?? []) as Grp[]))
    load()
  }
  const del = async (r: Cls) => {
    if (!confirm(`Xoá lớp "${r.name}"?`)) return
    const { error } = await supabase.from('class_schedule').delete().eq('id', r.id)
    if (error) { alert('Xoá lỗi: ' + error.message); return }
    load()
  }

  const inp: CSSProperties = { width: '100%', padding: '9px 12px', border: `1px solid ${S.border}`, borderRadius: 8, fontSize: 14, fontFamily: 'inherit', boxSizing: 'border-box' }
  const lbl: CSSProperties = { fontSize: 12, fontWeight: 700, color: S.text2, marginBottom: 4, display: 'block' }
  const courseNames = (ids: string[]) => ids.map(id => courses.find(c => c.id === id)?.name).filter(Boolean)
  const groupName = (id: string | null) => groups.find(g => g.id === id)?.name

  // Dữ liệu gọn cho Calendar/Dashboard/Journey
  const classLite = rows.map(r => {
    const mc = courses.find(c => c.id === r.main_course_id)
    return {
      id: r.id, code: r.code, name: r.name, status: r.status, total_sessions: r.total_sessions,
      mainCourseName: mc?.name ?? null, mainCourseCode: mc?.code ?? null, is_active: r.is_active,
    }
  })
  const TABS: { v: typeof view; l: string }[] = [
    { v: 'list', l: '📋 Danh sách' }, { v: 'calendar', l: '📅 Lịch' },
    { v: 'journey', l: '🗺 Bản đồ' }, { v: 'demands', l: '📥 Nhu cầu' },
    { v: 'topics', l: '🧩 Chủ đề hỗ trợ' },
    { v: 'offers', l: '🎁 Ưu đãi' }, { v: 'mira', l: '🧭 Mira' }, { v: 'dashboard', l: '📊 Chỉ số' },
  ]

  // Từ bảng nhu cầu → mở form lớp NHÁP với khoá chính đã chọn sẵn
  const createDraftFor = (code: string) => {
    const c = courses.find(cc => (cc.code || '').toUpperCase() === code.toUpperCase())
    const b = blank()
    setForm({ ...b, status: 'draft', section: 'upcoming', course_ids: c ? [c.id] : [], main_course_id: c?.id ?? null })
    setSoKhoa(''); setZaloUrl(''); setView('list')
  }

  return (
    <div style={{ minHeight: '100%', background: S.bg, fontFamily: '"Inter", system-ui, sans-serif' }}>
      <div style={{ padding: '16px 24px', borderBottom: `1px solid ${S.border}`, background: S.surface, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div>
          <div style={{ fontSize: 16, fontWeight: 700, color: S.text1 }}>Lớp & lịch</div>
          <div style={{ fontSize: 13, color: S.text3, marginTop: 2 }}>Mỗi lớp gắn sẵn khoá học + nhóm Zalo — set 1 lần, đăng ký tự chảy.</div>
        </div>
        {!form && <button onClick={() => { setForm(blank()); setSoKhoa(''); setZaloUrl(''); setView('list') }} style={{ background: S.accent, color: '#fff', border: 'none', borderRadius: 8, padding: '9px 18px', fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>＋ Thêm lớp</button>}
      </div>

      {/* Thanh tab: Danh sách / Lịch tuần / Chỉ số */}
      {!form && (
        <div style={{ display: 'flex', gap: 4, padding: '10px 24px 0', borderBottom: `1px solid ${S.border}`, background: S.surface, overflowX: 'auto' }}>
          {TABS.map(t => (
            <button key={t.v} onClick={() => setView(t.v)}
              style={{ padding: '8px 16px', border: 'none', borderBottom: `2px solid ${view === t.v ? S.accent : 'transparent'}`, background: 'transparent', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13.5, fontWeight: view === t.v ? 700 : 500, color: view === t.v ? S.accent : S.text2, whiteSpace: 'nowrap', flexShrink: 0 }}>
              {t.l}
              {t.v === 'demands' && demandCount > 0 && (
                <span style={{ marginLeft: 6, fontSize: 11, fontWeight: 800, color: '#fff', background: S.accent, borderRadius: 9, padding: '1px 7px' }}>{demandCount}</span>
              )}
              {t.v === 'topics' && topicCount > 0 && (
                <span style={{ marginLeft: 6, fontSize: 11, fontWeight: 800, color: '#fff', background: '#7C3AED', borderRadius: 9, padding: '1px 7px' }}>{topicCount}</span>
              )}
            </button>
          ))}
        </div>
      )}

      <div style={{ maxWidth: view === 'list' || form ? 860 : 1100, margin: '0 auto', padding: '20px 24px' }}>
        {!form && view === 'dashboard' && <ScheduleDashboard classes={classLite} sessById={sessById} />}
        {!form && view === 'calendar' && <CalendarWeek classes={classLite} sessById={sessById} onChanged={load} />}
        {!form && view === 'journey' && <JourneyMap courses={courses} classes={classLite} sessById={sessById} />}
        {!form && view === 'demands' && <DemandsBoard courses={courses} onCreateDraft={createDraftFor} />}
        {!form && view === 'topics' && <TopicBoard />}
        {!form && view === 'offers' && <OffersBoard courses={courses} />}
        {!form && view === 'mira' && (<>
          {/* Chat với Mira — nói chuyện là xếp được lịch: Mira đề xuất lớp → thầy duyệt → tự tạo lớp + buổi + nhóm Zalo */}
          <div style={{ background: S.surface, border: `1px solid ${S.border}`, borderRadius: 12, height: 460, overflow: 'hidden', marginBottom: 18, display: 'flex', flexDirection: 'column' }}>
            <div style={{ padding: '10px 16px', borderBottom: `1px solid ${S.border}`, fontSize: 14, fontWeight: 800, color: S.text1 }}>
              💬 Chat với Mira để xếp lịch <span style={{ fontWeight: 500, color: S.text3, fontSize: 12.5 }}>— nói năng lực · số khoá · ngày · thứ+giờ, Mira đề xuất, thầy duyệt là lớp + buổi + nhóm Zalo tự tạo</span>
            </div>
            <div style={{ flex: 1, minHeight: 0 }}>
              <AiAssistant embedded onDone={load} seedExamples={[
                'Mở lớp DH1 khoá 18, thứ 3 19h, khai giảng 4/8',
                'Xếp lớp TN3 khoá 12, thứ 5 20h30, khai giảng đầu tháng 9',
                'Mở 2 lớp cùng lúc: DH2 khoá 17 thứ 4 19h KG 5/8, và TN1 khoá 5 thứ 6 19h KG 7/8',
                'Tuần này còn khung giờ tối nào trống để mở lớp mới?',
              ]} />
            </div>
          </div>
          <MiraPlanner courses={courses} classes={classLite} sessById={sessById} onCreateDraft={createDraftFor} onGoTab={setView} />
        </>)}
        {(form || view === 'list') && (<>

        {msg && <div style={{ background: '#FEF2F2', color: S.err, border: '1px solid #FECACA', borderRadius: 8, padding: '9px 14px', fontSize: 13, marginBottom: 14 }}>⚠ {msg}</div>}

        {/* FORM thêm/sửa */}
        {form && (
          <div style={{ background: S.surface, border: `1.5px solid ${S.accent}`, borderRadius: 12, padding: 18, marginBottom: 20 }}>
            <div style={{ fontSize: 15, fontWeight: 800, color: S.text1, marginBottom: 10 }}>{form.id ? 'Sửa lớp' : 'Lớp mới'}</div>
            {(() => {
              const nl = mainCode(); const ml = buildClassCode(nl, soKhoa)
              return (
                <div style={{ background: nl ? S.accentLight : '#FEF9C3', borderRadius: 10, padding: '8px 12px', marginBottom: 14, fontSize: 13.5 }}>
                  {nl
                    ? <>Mã năng lực: <b>{nl}</b> · dạng lớp <b>{dangLop(nl) ?? '—'}</b> → Mã lớp: <b style={{ color: S.accent, fontSize: 15 }}>{ml ?? '(nhập số khoá)'}</b>{ml && <span style={{ color: S.text3 }}> · nhóm Zalo ≡ {ml}</span>}</>
                    : <span style={{ color: '#854D0E' }}>⚠ Chọn <b>khoá chính (★)</b> ở dưới để tự sinh mã lớp. (Khoá chính chưa có mã năng lực thì mã lớp để trống — gõ tay được.)</span>}
                </div>
              )
            })()}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              {mainCode() && dangLop(mainCode()!)
                ? <div><label style={lbl}>Số khoá (khoá thứ mấy)</label><input style={inp} value={soKhoa} onChange={e => setSoKhoa(e.target.value.replace(/\D/g, ''))} placeholder="16" inputMode="numeric" /></div>
                : <div><label style={lbl}>Mã lớp (lớp ngoài hệ năng lực — vd Z3)</label>
                    {/* docs/QUY-TAC-MA.md: IN HOA, không dấu cách; nhóm Zalo ≡ mã lớp (lưu sẽ tự tạo/khớp nhóm cùng mã) */}
                    <input style={inp} value={form.code ?? ''} onChange={e => set({ code: e.target.value.toUpperCase().replace(/\s+/g, '') })} placeholder="Z3" /></div>}
              <div><label style={lbl}>Khối</label>
                <select style={inp} value={form.section} onChange={e => set({ section: e.target.value })}>
                  {SECTIONS.map(s => <option key={s.v} value={s.v}>{s.l}</option>)}
                </select>
              </div>
              <div style={{ gridColumn: '1 / 3' }}><label style={lbl}>Tên lớp *</label><input style={inp} value={form.name} onChange={e => set({ name: e.target.value })} placeholder="Khởi đầu đam mê – Đệm hát TĐ1" /></div>
              <div><label style={lbl}>Học phí</label><input style={inp} value={form.price ?? ''} onChange={e => set({ price: e.target.value })} placeholder="990k / Combo" /></div>
              <div><label style={lbl}>Link Zoom (tuỳ chọn)</label><input style={inp} value={form.zoom_url ?? ''} onChange={e => set({ zoom_url: e.target.value })} placeholder="https://zoom.us/j/..." /></div>
              <div style={{ gridColumn: '1 / 3' }}>
                <EntityImageField value={form.cover_url ?? null} prefix={`class-${form.id || 'new'}`} label="Ảnh lớp (tuỳ chọn)"
                  hint="Trống = dùng ảnh khoá chính. Dùng khi chia sẻ link lớp/buổi. Bấm Lưu để áp dụng."
                  onChange={url => set({ cover_url: url })} />
              </div>

              {/* ── TUYỂN SINH PUBLIC (class.vananhaudio.com) — tách khỏi lịch vận hành ── */}
              <div style={{ gridColumn: '1 / 3', border: `1px solid ${S.border}`, borderRadius: 10, padding: 12, background: '#F5F3FF' }}>
                <div style={{ fontSize: 13.5, fontWeight: 800, color: S.text1 }}>📣 Tuyển sinh trên trang Class</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 8, alignItems: 'end' }}>
                  <div><label style={lbl}>Sản phẩm public</label>
                    <select style={inp} value={form.public_product ?? ''} onChange={e => {
                      const v = (e.target.value || null) as PublicProductKey | null
                      set(v ? { public_product: v } : { public_product: null, public_enroll: false })
                    }}>
                      <option value="">— không thuộc sản phẩm public —</option>
                      {(Object.keys(PRODUCTS) as PublicProductKey[]).map(k => (
                        <option key={k} value={k}>{PRODUCTS[k].title}{PRODUCTS[k].legacy ? ' (cũ)' : PRODUCTS[k].kind === 'entry' ? ' · lớp cửa vào' : PRODUCTS[k].kind === 'course' ? ' · khoá ngắn' : ' · lớp chính'}</option>
                      ))}
                    </select>
                  </div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: form.public_product ? 'pointer' : 'not-allowed', fontSize: 13.5, fontWeight: 700, color: form.public_product ? S.text1 : S.text3, paddingBottom: 9 }}>
                    <input type="checkbox" disabled={!form.public_product} checked={!!form.public_product && form.public_enroll}
                      onChange={e => set({ public_enroll: e.target.checked })} style={{ cursor: 'inherit' }} />
                    Đang tuyển (hiện trên trang Class)
                  </label>
                </div>
                <div style={{ fontSize: 12, color: S.text3, marginTop: 6 }}>Trang Class chỉ hiện cohort có tick "Đang tuyển"; mỗi sản phẩm lấy cohort khai giảng gần nhất chưa kết thúc. Hết vòng 4 buổi → tạo cohort mới, tick "Đang tuyển"; cohort cũ tự rơi khỏi trang khi hết hạn. Lớp đang học không bị ảnh hưởng.</div>
              </div>

              {/* ── NHÓM THỰC HÀNH Class 2.0 (hiện trên /azz) ── */}
              <div style={{ gridColumn: '1 / 3', border: `1px solid ${S.border}`, borderRadius: 10, padding: 12, background: '#FAFAFA' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13.5, fontWeight: 800, color: S.text1 }}>
                  <input type="checkbox" checked={form.show_on_practice_schedule} onChange={e => set({ show_on_practice_schedule: e.target.checked })} style={{ cursor: 'pointer' }} />
                  🎸 Hiển thị trong lịch thực hành Class
                </label>
                <div style={{ fontSize: 12, color: S.text3, marginTop: 3 }}>Bật → nhóm này xuất hiện trên /azz (lịch thực hành công khai). KHÔNG seed lịch — Admin tự bật/tạo.</div>
                {form.show_on_practice_schedule && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 10 }}>
                    <div><label style={lbl}>Bậc (stage — sư phạm)</label>
                      <select style={inp} value={form.stage ?? ''} onChange={e => set({ stage: e.target.value || null })}>
                        <option value="">— chọn bậc —</option>
                        <option value="co_ban">Cơ bản</option>
                        <option value="phat_trien">Phát triển</option>
                        <option value="nang_cao">Nâng cao</option>
                      </select>
                    </div>
                    <div><label style={lbl}>Loại thực hành (practice type)</label>
                      <input style={inp} value={form.practice_type ?? ''} onChange={e => set({ practice_type: e.target.value })} list="practice-types" placeholder="tia_not / dem_hat / nang_cao…" />
                      <datalist id="practice-types">
                        <option value="tia_not" /><option value="dem_hat" /><option value="cam_am" /><option value="solo" /><option value="nhac_ly" /><option value="tong_hop" /><option value="nang_cao" />
                      </datalist>
                    </div>
                  </div>
                )}
                <div style={{ fontSize: 12, color: S.text3, marginTop: 8 }}>Thứ trong tuần, bậc và cờ hiển thị là các khái niệm ĐỘC LẬP. Nhóm chương trình (vd HT2027) muốn dùng chung cho Class: chỉ cần bật cờ này + chọn bậc — KHÔNG tạo nhóm/buổi trùng.</div>
              </div>

              {/* ── LỊCH HỌC — source of truth duy nhất (tự sinh buổi, tự derive hiển thị) ── */}
              <div style={{ gridColumn: '1 / 3', border: `1px solid ${S.border}`, borderRadius: 10, padding: 12, background: '#FAFAFA' }}>
                <div style={{ fontSize: 12.5, fontWeight: 800, color: S.text2, marginBottom: 10 }}>📅 Lịch học <span style={{ fontWeight: 500, color: S.text3 }}>(nhập 1 lần — hiển thị trên /class và các trang khác tự đồng bộ)</span></div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
                  <div><label style={lbl}>Ngày bắt đầu</label><input type="date" style={inp} value={form.start_date ?? ''} onChange={e => set({ start_date: e.target.value || null })} /></div>
                  <div><label style={lbl}>Thứ (buổi/tuần)</label>
                    <select style={inp} value={form.weekday ?? ''} onChange={e => set({ weekday: e.target.value === '' ? null : +e.target.value })}>
                      <option value="">— chọn —</option>
                      {WEEKDAYS.map((w, i) => <option key={i} value={i}>{i === 0 ? 'Chủ nhật' : `Thứ ${i + 1}`}</option>)}
                    </select>
                  </div>
                  <div><label style={lbl}>Giờ bắt đầu</label><input type="time" style={inp} value={form.start_time ?? ''} onChange={e => set({ start_time: e.target.value || null })} /></div>
                  <div><label style={lbl}>Số buổi</label>
                    {isOpenEnded(form.total_sessions)
                      ? <div style={{ ...inp, background: S.accentLight, color: S.accent, fontWeight: 700 }}>Không giới hạn</div>
                      : <input type="number" min={1} style={inp} value={form.total_sessions} onChange={e => set({ total_sessions: +e.target.value || 8 })} />}
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6, fontSize: 12.5, color: S.text2, cursor: 'pointer' }}>
                      <input type="checkbox" checked={isOpenEnded(form.total_sessions)} onChange={e => set({ total_sessions: e.target.checked ? 0 : 8 })} />
                      Lớp dài hạn · không giới hạn số buổi
                    </label>
                  </div>
                  <div><label style={lbl}>Phút / buổi</label><input type="number" min={15} step={15} style={inp} value={form.duration_minutes} onChange={e => set({ duration_minutes: +e.target.value || 90 })} /></div>
                  <div><label style={lbl}>Trạng thái</label>
                    <select style={inp} value={form.status} onChange={e => set({ status: e.target.value })}>
                      {STATUS.map(s => <option key={s.v} value={s.v}>{s.l}</option>)}
                    </select>
                  </div>
                  <div><label style={lbl}>Nghỉ sau buổi (vd 8,16,24,32)</label>
                    <input style={inp} value={form.breaks_after?.join(',') ?? ''} onChange={e => set({ breaks_after: e.target.value.split(',').map(x => parseInt(x.trim(), 10)).filter(n => Number.isFinite(n) && n > 0) })} placeholder="8,16,24,32 — trống = không nghỉ" />
                  </div>
                  <div><label style={lbl}>Mã chương trình</label>
                    <input style={inp} value={form.program_code ?? ''} onChange={e => set({ program_code: e.target.value.trim() || null })} placeholder="HT2027 — trống = lớp thường" />
                  </div>
                </div>
                {(() => {
                  if (isOpenEnded(form.total_sessions)) {
                    const txt = scheduleRangeText(form.weekday, form.start_time, form.duration_minutes)
                    return <div style={{ fontSize: 13, color: S.text2, marginTop: 10 }}>
                      {txt ? <><b style={{ color: S.accent }}>{txt}</b> · hàng tuần · </> : 'Nhập thứ + giờ để xem lịch. '}
                      không giới hạn số buổi · không có ngày kết thúc (không sinh buổi)
                    </div>
                  }
                  const ss = generateSessions(form.start_date, form.weekday, form.start_time, form.duration_minutes, form.total_sessions, { breaksAfter: form.breaks_after ?? undefined })
                  if (!ss.length) return <div style={{ fontSize: 12.5, color: S.text3, marginTop: 10 }}>Nhập ngày bắt đầu + thứ + giờ để xem lịch sinh ra.</div>
                  const breaks = ss.filter(x => x.event_type === 'break').length
                  return (
                    <div style={{ fontSize: 13, color: S.text2, marginTop: 10 }}>
                      <b style={{ color: S.accent }}>{scheduleText(form.weekday, form.start_time)}</b> · {form.total_sessions} buổi · {form.duration_minutes} phút · từ <b>{fmtDMY(realStartDate(ss))}</b> → kết thúc <b>{fmtDMY(realEndDate(ss))}</b>{breaks ? ` · nghỉ giữa chặng ${breaks} tuần` : ''}
                      <div style={{ fontSize: 12, color: S.text3, marginTop: 4 }}>
                        Buổi 1: {fmtDMY(realStartDate(ss))} · Buổi cuối: {fmtDMY(realEndDate(ss))} — giá trị hiển thị (Lịch / Khai giảng / Thời lượng) tự đồng bộ từ đây.
                      </div>
                    </div>
                  )
                })()}
              </div>

              <div style={{ gridColumn: '1 / 3' }}>
                <label style={lbl}>👥 Nhóm thành viên của lớp (canonical — App, Social, Admin, Giáo trình cùng đọc nhóm này)</label>
                <select style={inp} value={form.group_id ?? ''} onChange={e => {
                  const id = e.target.value || null
                  if (form.id && form.group_id && id !== form.group_id && !window.confirm('Đổi nhóm thành viên: học sinh của lớp sẽ là thành viên của nhóm MỚI (nhóm cũ không bị xoá). Tiếp tục?')) return
                  set({ group_id: id }); setZaloUrl(groups.find(g => g.id === id)?.zalo_url ?? '')
                }}>
                  <option value="">{maLop() ? `(chưa có — lưu sẽ tạo/khớp nhóm Zalo mã ${maLop()})` : '(chưa có nhóm)'}</option>
                  {groups.filter(g => g.group_type !== 'facebook' && (g.is_active !== false || g.id === form.group_id)).map(g =>
                    <option key={g.id} value={g.id}>{g.name}{g.code && g.code !== g.name ? ` · ${g.code}` : ''}{g.group_type === 'class' ? ' · nhóm lớp' : ' · Zalo'}{g.is_active === false ? ' · đã ngừng' : ''}</option>)}
                </select>
                {groups.find(g => g.id === form.group_id)?.group_type === 'class'
                  ? <div style={{ fontSize: 12, color: S.text3, marginTop: 6 }}>Nhóm lớp: thêm/bỏ học sinh và bật Giáo trình trong mục Lớp học.</div>
                  : <div style={{ marginTop: 8 }}><label style={lbl}>💬 Link nhóm Zalo của nhóm này</label>
                      <input style={inp} value={zaloUrl} onChange={e => setZaloUrl(e.target.value)} placeholder="https://zalo.me/g/..." /></div>}
              </div>
              <div><label style={lbl}>Thứ tự · Hiển thị</label>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input style={{ ...inp, width: 80 }} type="number" value={form.sort_order} onChange={e => set({ sort_order: +e.target.value || 0 })} />
                  <label style={{ fontSize: 13, display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
                    <input type="checkbox" checked={form.is_active} onChange={e => set({ is_active: e.target.checked })} /> Đang bật
                  </label>
                </div>
              </div>

              <div style={{ gridColumn: '1 / 3' }}>
                <label style={lbl}>🎓 Khoá học lớp này mở (tick nhiều khoá · chọn ★ khoá CHÍNH để hiện trên trang)</label>
                <div style={{ border: `1px solid ${S.border}`, borderRadius: 8, maxHeight: 220, overflowY: 'auto' }}>
                  {courses.map((c, i) => {
                    const on = form.course_ids.includes(c.id)
                    const main = form.main_course_id === c.id
                    return (
                      <div key={c.id} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '8px 12px', fontSize: 13.5, borderTop: i ? `1px solid ${S.border}` : 'none', background: on ? S.accentLight : 'transparent' }}>
                        <input type="checkbox" checked={on} onChange={() => toggleCourse(c.id)} style={{ cursor: 'pointer' }} />
                        {c.code && <span style={{ fontSize: 11, fontWeight: 800, color: '#2D6A4F', background: S.accentLight, borderRadius: 5, padding: '1px 6px', flexShrink: 0 }}>{c.code}</span>}
                        <span style={{ flex: 1, color: c.code ? S.text1 : S.text3 }}>{c.name}{!c.code && ' (ngoài hành trình)'}</span>
                        {on && (
                          <button type="button" onClick={() => set({ main_course_id: c.id })}
                            style={{ background: main ? '#FEF3C7' : '#fff', border: `1px solid ${main ? '#F59E0B' : S.border}`, color: main ? '#B45309' : S.text3, borderRadius: 6, padding: '3px 9px', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
                            {main ? '★ Khoá chính' : '☆ Đặt chính'}
                          </button>
                        )}
                      </div>
                    )
                  })}
                </div>
                <div style={{ fontSize: 12, color: S.text3, marginTop: 4 }}>Đã chọn {form.course_ids.length} khoá · khoá chính = {courses.find(c => c.id === form.main_course_id)?.name ?? '(chưa chọn — mặc định khoá đầu)'}</div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
              <button onClick={save} disabled={busy} style={{ background: busy ? S.text3 : S.accent, color: '#fff', border: 'none', borderRadius: 8, padding: '9px 20px', fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>{busy ? 'Đang lưu…' : '💾 Lưu lớp'}</button>
              <button onClick={() => { setForm(null); setMsg('') }} style={{ background: '#fff', color: S.text2, border: `1px solid ${S.border}`, borderRadius: 8, padding: '9px 20px', fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>Huỷ</button>
            </div>
          </div>
        )}

        {/* DANH SÁCH lớp */}
        {rows.length === 0 && !form ? (
          <div style={{ textAlign: 'center', color: S.text3, padding: 40 }}>Chưa có lớp nào. Bấm "＋ Thêm lớp" để tạo.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {rows.map(r => (
              <div key={r.id} style={{ background: S.surface, border: `1px solid ${S.border}`, borderRadius: 12, padding: '14px 16px', opacity: r.is_active ? 1 : 0.55 }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 15, fontWeight: 700, color: S.text1, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span><span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: statusInfo(r.status).c, marginRight: 7 }} />{r.code && <span style={{ color: S.accent, marginRight: 6 }}>{r.code}</span>}{r.name}</span>
                      {(() => {
                        const ss = sessById[r.id] ?? []
                        if (!ss.length) return null
                        const pi = progressInfo(ss)
                        return <span style={{ fontSize: 11.5, fontWeight: 700, color: S.accent, background: S.accentLight, borderRadius: 5, padding: '1px 7px' }}>buổi {Math.min(pi.current || 0, pi.total)}/{pi.total}</span>
                      })()}
                      <span style={{ fontSize: 11, fontWeight: 600, color: statusInfo(r.status).c }}>{statusInfo(r.status).l}</span>
                      {!r.is_active && <span style={{ fontSize: 11, color: S.text3, fontWeight: 500 }}>· ẩn</span>}
                      {LIVE(r.status) && !r.group_id && (
                        <span style={{ fontSize: 11, fontWeight: 800, color: '#B45309', background: '#FEF3C7', borderRadius: 5, padding: '1px 7px' }}>⚠ Chưa có nhóm thành viên</span>
                      )}
                      {LIVE(r.status) && r.group_id && summary[r.id]?.member_count === 0 && (
                        <span style={{ fontSize: 11, fontWeight: 800, color: '#B45309', background: '#FEF3C7', borderRadius: 5, padding: '1px 7px' }}>⚠ Nhóm thành viên 0 học sinh</span>
                      )}
                      {r.public_enroll && !groups.find(g => g.id === r.group_id)?.zalo_url && (
                        <span style={{ fontSize: 11, fontWeight: 800, color: '#B45309', background: '#FEF3C7', borderRadius: 5, padding: '1px 7px' }}>⚠ Nhóm chưa có link Zalo</span>
                      )}
                      {r.public_enroll && r.public_product && (
                        <span style={{ fontSize: 11, fontWeight: 800, color: '#4338CA', background: '#E0E7FF', borderRadius: 5, padding: '1px 7px' }}>📣 Đang tuyển · {PRODUCTS[r.public_product]?.title ?? r.public_product}</span>
                      )}
                      {r.show_on_practice_schedule && (
                        <span style={{ fontSize: 11, fontWeight: 800, color: '#7C3AED', background: '#F3E8FF', borderRadius: 5, padding: '1px 7px' }}>🎸 Lịch thực hành{r.stage ? ` · ${STAGE_LABEL[r.stage]}` : ''}{r.practice_type ? ` · ${r.practice_type}` : ''}</span>
                      )}
                    </div>
                    <div style={{ fontSize: 13, color: S.text2, marginTop: 3 }}>
                      {SECTIONS.find(s => s.v === r.section)?.l}{r.schedule ? ` · ${r.schedule}` : ''}{r.start_text ? ` · KG ${r.start_text}` : ''}{r.end_date ? ` → KT ${fmtDMY(r.end_date)}` : ''}{r.price ? ` · ${r.price}` : ''}
                    </div>
                    <div style={{ fontSize: 12.5, color: S.text3, marginTop: 5, display: 'flex', flexWrap: 'wrap', gap: '2px 10px' }}>
                      <span>👥 Nhóm thành viên: {groupName(r.group_id) ?? <em>chưa có</em>}{summary[r.id] ? <> · <b style={{ color: S.text1 }}>{summary[r.id].member_count} học sinh</b>{summary[r.id].curriculum_access_count > 0 ? ` · Giáo trình bật ${summary[r.id].curriculum_access_count}` : ''}</> : null}</span>
                      <span>🎓 {courseNames(r.course_ids).length ? courseNames(r.course_ids).join(', ') : <em>chưa gắn khoá</em>}</span>
                      {r.group_id && LIVE(r.status) && <ClassJoinCode client={supabase} classId={r.id} />}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                    <button onClick={() => { setForm({ ...r, code: r.code ?? '', schedule: r.schedule ?? '', start_text: r.start_text ?? '', duration: r.duration ?? '', price: r.price ?? '', zoom_url: r.zoom_url ?? '', course_ids: r.course_ids ?? [] }); setSoKhoa(soFromClassCode(r.code)); setZaloUrl(groups.find(g => g.id === r.group_id)?.zalo_url ?? '') }} style={{ background: S.accentLight, color: S.accent, border: 'none', borderRadius: 7, padding: '6px 12px', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>Sửa</button>
                    <button onClick={() => del(r)} style={{ background: '#fff', color: S.err, border: `1px solid ${S.border}`, borderRadius: 7, padding: '6px 12px', fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' }}>Xoá</button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
        </>)}
      </div>
    </div>
  )
}
