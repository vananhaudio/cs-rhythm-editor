// Edge Function: class-ai
// Trợ lý AI tư vấn tuyển sinh cho khách (ẩn danh) trên trang /class.
// Giữ khoá Anthropic + service_role ở server. Ghi toàn bộ hội thoại để thầy xem/huấn luyện.
// DEPLOY: Supabase Dashboard → Edge Functions → class-ai → BẬT "Verify JWT" = TẮT (anon gọi được).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { buildScheduleText } from './schedule.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const ANTHROPIC_API_KEY = Deno.env.get('ANTHROPIC_API_KEY')!

const MAX_MSG_LEN = 1200        // chặn tin nhắn quá dài
const MAX_SESSION_MSGS = 60     // chặn 1 phiên spam quá nhiều
const HISTORY = 20              // số tin gần nhất đưa vào ngữ cảnh

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const db = createClient(SUPABASE_URL, SERVICE_KEY)

// Lịch THẬT — đọc CÙNG NGUỒN với trang Class ở MỖI LƯỢT CHAT; dựng văn bản ở ./schedule.ts.
async function fetchScheduleText(): Promise<string> {
  try {
    const c = await db.from('class_schedule').select('id,code,name,schedule,start_date,end_date,status,weekday,start_time,duration_minutes,total_sessions,price,public_product,public_enroll').eq('is_active', true).order('sort_order')
    if (c.error) throw c.error
    // Chỉ lấy chặng/buổi của lớp còn mở — tránh chạm trần số dòng khi lớp cũ tích lại.
    const openIds = (c.data ?? []).filter((r) => !['completed', 'cancelled', 'merged', 'draft'].includes(r.status)).map((r) => r.id)
    const [st, se, pk] = await Promise.all([
      db.from('class_stages').select('class_id,stage_no,public_title,starts_on,ends_on').in('class_id', openIds),
      db.from('class_sessions').select('class_id,start_at,status').in('class_id', openIds),
      db.from('packages').select('name,config').in('package_code', ['CLASS_MONTHLY', 'CLASS_SIXMONTH']).eq('status', 'active'),
    ])
    return buildScheduleText(c.data ?? [], st.data ?? [], se.data ?? [], pk.data ?? [], new Date())
  } catch (e) {
    console.error('class-ai schedule', e)
    return '\n\nKHÔNG ĐỌC ĐƯỢC LỊCH LỚP lúc này: không nêu lịch, ngày khai giảng hay học phí; mời khách xem mục Lịch trên trang hoặc nhắn Zalo thầy.'
  }
}

// ── MỨC 1: Danh mục khoá học THẬT (công khai) — để Mira tư vấn đúng khoá/lộ trình ──
const TRACK_VI: Record<string, string> = { dem_hat: 'Đệm hát', tia_not: 'Tỉa nốt', nhac_ly: 'Nhạc lý', nhap_mon: 'Nhập môn', solo: 'Solo', cam_am: 'Cảm âm' }
const TEN_NANG_LUC: Record<string, string> = {
  NM: 'Nhập môn', DH1: 'Đệm hát 1', DH2: 'Đệm hát 2', DH3: 'Đệm hát 3', DHNC: 'Đệm hát nâng cao',
  TN1: 'Tỉa nốt 1', TN2: 'Tỉa nốt 2', TN3: 'Tỉa nốt 3', NL1: 'Nhạc lý 1', NL2: 'Nhạc lý 2', NL3: 'Nhạc lý 3', SOLO: 'Solo Guitar',
}
// Luật Hành trình 2027 (gọn) — để Mira tư vấn đúng lộ trình cho khách.
const HANHTRINH_RULES = `\n\n========== LỘ TRÌNH HÀNH TRÌNH 2027 (dùng để tư vấn lộ trình học) ==========
Bản đồ: NHẬP MÔN (free) → 3 nhánh ngang hàng: ĐỆM HÁT (1→2→3) · TỈA NỐT (1→2→3) · NHẠC LÝ (1→2→3) → ĐỆM HÁT NÂNG CAO → SOLO GUITAR.
Điều kiện học: học Đệm hát 2 cần xong Đệm hát 1 + Nhạc lý 1; Đệm hát 3 cần Đệm hát 2 + Nhạc lý 2; Tỉa nốt 2 cần Tỉa nốt 1 + Nhạc lý 1; Tỉa nốt 3 cần Tỉa nốt 2 + Nhạc lý 2. Nâng cao cần đủ Đệm 1-3 + Tỉa 1-3 + Nhạc lý 1-2. Solo cần Nâng cao.
Ai mới bắt đầu → khuyên học Nhập môn (miễn phí) trước, rồi chọn nhánh Đệm hát / Tỉa nốt (kèm Nhạc lý 1 làm nền).`
async function fetchCatalogText(): Promise<string> {
  try {
    const { data } = await db.from('edu_courses')
      .select('name,code,type,track,is_free,sort_order,status').order('sort_order')
    const cs = (data ?? []).filter((c: any) => (c.status ?? 'on') !== 'off')
    if (!cs.length) return ''
    const lines = cs.map((c: any) => {
      const nl = c.code && TEN_NANG_LUC[c.code] ? ` (${TEN_NANG_LUC[c.code]})` : ` [${TRACK_VI[c.track] ?? c.track ?? '—'}]`
      return `- ${c.code ? '[' + c.code + '] ' : ''}${c.name}${nl}${c.is_free ? ' · miễn phí' : ' · trả phí'}`
    })
    return `\n\n========== DANH MỤC KHOÁ HỌC THẬT (mã năng lực + tên) ==========\n${lines.join('\n')}\n\nDùng để tư vấn khoá/cấp độ theo lộ trình. Không bịa khoá ngoài danh sách.`
  } catch { return '' }
}

// ── SHOP: Catalogue sản phẩm thật từ shop.vananhaudio.com — để Mira tư vấn đàn, phụ kiện ──
const INSTRUMENT_VI: Record<string, string> = {
  guitar: 'Đàn Guitar', classic_guitar: 'Guitar Classic', acoustic_guitar: 'Guitar Acoustic',
  electric_guitar: 'Guitar Điện', bass: 'Guitar Bass', ukulele: 'Ukulele',
  piano: 'Piano', keyboard: 'Keyboard/Organ', drum: 'Trống',
  accessory: 'Phụ kiện', audio: 'Âm thanh/Tai nghe', other: 'Khác',
}
const fmt = (n: number) => new Intl.NumberFormat('vi-VN').format(n) + 'đ'

// Trích xuất ngân sách từ tin nhắn (vd: "3 triệu" → [2000000, 4000000])
function extractBudget(msg: string): [number, number] | null {
  const t = msg.toLowerCase()
  const m = t.match(/(\d+[\.\,]?\d*)\s*(triệu|tr|trieu|triêụ|M|m|k|củ)/)
  if (!m) return null
  let v = parseFloat(m[1].replace(/,/g, '.'))
  if (m[2] === 'k') v = v * 1000
  else if (m[2] !== 'm' && m[2] !== 'M') v = v * 1000000 // triệu, tr, củ, etc
  if (v < 10000) v = v * 1000000 // plain number like "3" → 3tr
  if (v < 100000) return null // too small
  return [Math.max(0, v * 0.5), v * 1.5] // range: 50%-150% of budget
}

async function fetchShopText(message: string): Promise<string> {
  const BUY_INTENT = /\bmua\b|\bbán\b|\bgiá\b|bao nhiêu tiền|\bhàng\b|\bhàng hoá\b|nguồn hàng|mặt hàng|\bsản phẩm\b|\bcatalogue\b|\btư vấn đàn\b|\bchọn đàn\b|cây đàn|\bphụ kiện\b|dây đàn|pick|capo|EQ |pickup|khóa đàn|bao đàn|case đàn|chân kê|tai nghe|ampli|cần mua|\bđàn\b|guitar|ukulele|piano|organ|keyboard|trống|loa|\bmẫu\b|gợi ý|recommend|tư vấn|\dmẫu|mẫu nào|loại nào|option|hàng có sẵn|mới nhất|shop có|bên mình có|cửa hàng|cấp quyền|dữ liệu hàng|kiểm tra hàng|danh sách/
  // Luôn nạp nếu có số tiền: "2 triệu", "3tr", "500k", "1 củ"
  const hasMoney = /\d+[\.\,]?\d*\s*(triệu|tr|k|củ|ngàn|nghìn|m$|triêụ)/i.test(message)
  if (!BUY_INTENT.test(message.toLowerCase()) && !hasMoney) return ''

  try {
    const budget = extractBudget(message)
    let query = db.from('shop_products')
      .select('name,brand,instrument_type,public_price,sale_price,in_stock,card_note,fit_for')
      .eq('status', 'published')
      .eq('in_stock', true)
      .order('instrument_type')
      .order('public_price', { ascending: true })

    // Lọc theo ngân sách nếu có
    if (budget) {
      query = query.gte('public_price', budget[0]).lte('public_price', budget[1])
    }
    const { data: products } = await query.limit(30)
    if (!products?.length) return ''

    // Gom theo instrument_type
    const groups: Record<string, any[]> = {}
    for (const p of products as any[]) {
      const t = p.instrument_type || 'other'
      ;(groups[t] ??= []).push(p)
    }

    const lines: string[] = [`Tổng ${products.length} sản phẩm${budget ? ` trong tầm ${fmt(budget[0])}–${fmt(budget[1])}` : ''}:`]
    for (const [type, items] of Object.entries(groups)) {
      const label = INSTRUMENT_VI[type] || type
      lines.push(`\n${label}:`)
      for (const p of items) {
        const sp = p.sale_price ? `${fmt(p.sale_price)} (KM, gốc ${fmt(p.public_price)})` : fmt(p.public_price)
        const fit = p.fit_for && Array.isArray(p.fit_for) ? p.fit_for.slice(0, 2).join('; ') : ''
        const note = p.card_note ? ` · ${p.card_note}` : ''
        lines.push(`- [${p.brand}] ${p.name} — ${sp}${fit ? ` | ${fit}` : ''}${note}`)
      }
    }
    return `\n\n${lines.join('\n')}`
  } catch { return '' }
}

// ── MỨC 2: Hồ sơ RIÊNG của học sinh ĐANG ĐĂNG NHẬP — xác thực token, chỉ đọc dữ liệu của chính họ ──
async function fetchStudentText(authHeader: string): Promise<string> {
  try {
    const token = (authHeader || '').replace(/^Bearer\s+/i, '').trim()
    if (!token) return ''
    const { data: ures } = await db.auth.getUser(token)   // xác thực: token giả → null
    const uid = ures?.user?.id
    if (!uid) return ''                                   // không đăng nhập → bỏ qua (chỉ mức 1)
    const { data: stu } = await db.from('edu_students')
      .select('id,full_name,display_name,level').eq('user_id', uid).maybeSingle()
    if (!stu) return ''
    const sid = (stu as any).id
    const [{ data: enr }, { data: acc }, { data: xp }] = await Promise.all([
      db.from('edu_enrollments').select('course:edu_courses(id,name,is_free,sort_order)').eq('student_id', sid).eq('is_active', true),
      db.from('edu_course_access').select('course_id').eq('student_id', sid).eq('active', true),
      db.from('student_xp_log').select('xp').eq('student_id', sid),
    ])
    const accSet = new Set((acc ?? []).map((a: any) => a.course_id))
    const courses = (enr ?? []).map((e: any) => e.course).filter(Boolean)
      .sort((a: any, b: any) => (a.sort_order ?? 99) - (b.sort_order ?? 99))
    const opened = courses.filter((c: any) => c.is_free !== false || accSet.has(c.id)).map((c: any) => c.name)
    const locked = courses.filter((c: any) => c.is_free === false && !accSet.has(c.id)).map((c: any) => c.name)
    const totalXP = (xp ?? []).reduce((s: number, r: any) => s + (r.xp ?? 0), 0)
    const nm = (stu as any).display_name || (stu as any).full_name || 'bạn'
    return `\n\n========== HỒ SƠ HỌC SINH ĐANG ĐĂNG NHẬP (CHỈ của người này) ==========\n`
      + `- Tên: ${nm}\n- Trình độ: ${(stu as any).level ?? 'mới bắt đầu'}\n`
      + `- Khoá ĐÃ MỞ: ${opened.join(', ') || '(chưa có)'}\n`
      + `- Khoá CHƯA MỞ (cần đăng ký để mở): ${locked.join(', ') || '(không)'}\n`
      + `- Tổng điểm XP: ${totalXP}\n`
      + `QUY TẮC: Dùng hồ sơ này để đồng hành cá nhân — gọi tên, khen tiến độ, gợi ý khoá/bài KẾ TIẾP theo lộ trình, nhắc khoá chưa mở thì đăng ký ở mục Lịch để thầy duyệt. TUYỆT ĐỐI không bịa, không nói về học sinh khác.`
  } catch { return '' }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)

  let body: { sessionId?: string; message?: string }
  try { body = await req.json() } catch { return json({ error: 'Body không hợp lệ' }, 400) }

  const message = (body.message || '').trim()
  if (!message) return json({ error: 'Thiếu nội dung' }, 400)
  if (message.length > MAX_MSG_LEN) return json({ error: 'Tin nhắn quá dài' }, 400)

  // Cấu hình AI
  const { data: cfg } = await db.from('class_ai_config').select('*').eq('id', 1).single()
  if (cfg && cfg.enabled === false) {
    return json({ reply: 'Hiện trợ lý đang tạm nghỉ. Bạn vui lòng nhắn Zalo thầy Văn Anh (zalo.me/vananhguitarist) để được hỗ trợ nhé.', sessionId: body.sessionId ?? null })
  }
  const model = cfg?.model || 'claude-sonnet-4-6'
  const persona = cfg?.persona || 'Bạn là trợ lý tư vấn của Văn Anh Audio — tư vấn khoá học guitar VÀ sản phẩm nhạc cụ. Trả lời tiếng Việt, ngắn gọn, thân thiện. Không chắc thì mời khách nhắn Zalo thầy Văn Anh (zalo.me/vananhguitarist).'

  // Phiên: tạo mới nếu chưa có
  let sessionId = body.sessionId || ''
  if (!sessionId) {
    const { data: s } = await db.from('class_chat_sessions').insert({}).select('id').single()
    sessionId = s?.id
  }
  if (!sessionId) return json({ error: 'Không tạo được phiên' }, 500)

  // Lịch sử + chặn spam
  const { data: hist, count } = await db.from('class_chat_messages')
    .select('role,content', { count: 'exact' })
    .eq('session_id', sessionId).order('created_at', { ascending: true })
  if ((count ?? 0) > MAX_SESSION_MSGS) {
    return json({ reply: 'Cuộc trò chuyện đã khá dài. Để được hỗ trợ kỹ hơn, bạn nhắn Zalo thầy Văn Anh (zalo.me/vananhguitarist) nhé!', sessionId })
  }

  // Ghi tin của khách
  await db.from('class_chat_messages').insert({ session_id: sessionId, role: 'user', content: message })

  // Kiến thức huấn luyện (thầy nạp)
  const { data: kn } = await db.from('class_ai_knowledge').select('title,content').eq('enabled', true).order('order_index')
  const knowledge = (kn ?? []).map((k) => `### ${k.title}\n${k.content}`).join('\n\n')
  // Dữ liệu sống: lịch + danh mục khoá (luôn tải) + shop (khi khách hỏi mua sắm)
  const shopText = await fetchShopText(message)
  const [scheduleText, catalogText, studentText] = await Promise.all([
    fetchScheduleText(),
    fetchCatalogText(),
    fetchStudentText(req.headers.get('Authorization') || ''),
  ])
  // Shop data lên đầu để Mira thấy ngay (nếu có)
  const system = persona
    + (shopText ? `\n\n>>> DỮ LIỆU SẢN PHẨM SHOP (đã cấp quyền truy cập) <<<${shopText}` : '')
    + (knowledge ? `\n\n========== KIẾN THỨC THAM KHẢO ==========\n${knowledge}` : '')
    + HANHTRINH_RULES + catalogText + scheduleText + studentText

  // Dựng messages cho Anthropic (role: user / assistant)
  const recent = (hist ?? []).slice(-HISTORY)
  const aiMessages = [...recent.map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', content: m.content })),
    { role: 'user', content: message }]

  let reply = ''
  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model, max_tokens: 1000, system, messages: aiMessages }),
    })
    if (!res.ok) {
      const t = await res.text()
      console.error('Anthropic error', res.status, t)
      reply = 'Xin lỗi, trợ lý đang bận một chút. Bạn thử lại hoặc nhắn Zalo thầy Văn Anh (zalo.me/vananhguitarist) nhé.'
    } else {
      const data = await res.json()
      reply = (data.content ?? []).filter((b: any) => b.type === 'text').map((b: any) => b.text).join('').trim()
        || 'Bạn có thể nói rõ hơn một chút không?'
    }
  } catch (e) {
    console.error('class-ai exception', e)
    reply = 'Xin lỗi, có lỗi kết nối. Bạn nhắn Zalo thầy Văn Anh (zalo.me/vananhguitarist) giúp mình nhé.'
  }

  // Ghi tin của AI + cập nhật phiên
  await db.from('class_chat_messages').insert({ session_id: sessionId, role: 'ai', content: reply })
  await db.from('class_chat_sessions').update({ last_at: new Date().toISOString() }).eq('id', sessionId)

  // Debug: kèm thông tin shop data đã nạp (chỉ khi request có debug=true)
  const debug = (body as any).debug === true
  const resBody: any = { reply, sessionId }
  if (debug) {
    const spCount = (shopText.match(/\n- \[/g) || []).length
    resBody._debug = { shopLoaded: shopText.length > 0, productCount: spCount }
  }
  return json(resBody)
})
