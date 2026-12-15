// MÁY CHỦ GIẢ cho bản thử đợt 2+3: mô phỏng đúng HÌNH DẠNG dữ liệu và các luật chính của
//   db/submission_media_v1_setup.sql (kho riêng tư, nộp chống trùng, giới hạn, ẩn/hiện) và db/submission_rubric_v1_setup.sql (chấm theo tiêu chí).
// Luật THẬT và quyền thật được kiểm ở PostgreSQL tạm (scripts/test-submission-{media,rubric}-db.sh). Tất cả nằm trong bộ nhớ tab này.
export const SUPABASE_URL = 'http://xem-truoc.invalid'
export const SUPABASE_ANON_KEY = 'xem-truoc'
export const SUPABASE_PROJECT_REF = 'xem-truoc'
export const SUPABASE_AUTH_STORAGE_KEY = 'xem-truoc-auth'
export const IS_NATIVE_CAPACITOR = false

export const CLASS_ID = '00000000-0000-4000-8000-0000000000d2'
export const USER_ID = '00000000-0000-4000-8000-000000000001'
export const TEACHER_ID = '00000000-0000-4000-8000-0000000000aa'
const SESSION_ID = '00000000-0000-4000-8000-000000000101'

type Fail = '' | 'upload' | 'truoc' | 'sau'
let role: 'student' | 'teacher' = 'student'
let fail: Fail = ''
export const getRole = () => role
export const setRole = (r: 'student' | 'teacher') => { role = r }
export const getFail = () => fail
export const setFail = (f: Fail) => { fail = f }

// ── Giáo trình thử: Buổi 1 với 2 bài trả ──
const RUBRIC = [
  { id: 'nhip', ten: 'Đều nhịp', diem: 4, goiY: 'Giữ phách ổn định suốt bài' },
  { id: 'hop', ten: 'Chuyển hợp âm', diem: 3 },
  { id: 'cam', ten: 'Cảm xúc', diem: 3 },
]
const BLOCKS = [
  { kind: 'objectives', items: ['Đệm hát một đoạn ngắn với tiết tấu đã học', 'Gửi ảnh bản nhạc đã ghi chú hoặc bản thu âm cho Thầy'] },
  { kind: 'checkpoint', id: '1.1', title: 'Thực hành đệm hát', prompt: 'Thu âm đoạn đệm hát 1 phút (hoặc chụp bản nhạc em đã ghi chú) rồi gửi cho Thầy.', required: true, accepts: ['text', 'image', 'audio'], rubric: RUBRIC },
  { kind: 'checkpoint', id: '1.2', title: 'Ghi chú ngắn', prompt: 'Viết vài dòng em thấy khó nhất ở buổi này.', required: false, accepts: ['text', 'video_link'] },
]
type Cp = { id: string; title: string; accepts: string[]; required: boolean }
const CPS: Cp[] = BLOCKS.filter(b => b.kind === 'checkpoint').map(b => b as unknown as Cp)

// ── Kho dữ liệu trong bộ nhớ ──
type Obj = { blob: Blob; mime: string; size: number }
type Att = { id: string; thread_id: string; event_id: string; request_id: string; position: number; kind: 'image' | 'audio'; mime: string; size_bytes: number; duration_ms: number | null; width: number | null; height: number | null; path: string }
type Ev = { id: string; seq: number; kind: 'submission' | 'teacher_feedback'; verdict: 'pass' | 'retry' | null; author_role: 'student' | 'teacher'; body: string; created_at: string; hidden: boolean }
type Th = { id: string; cp: string; visibility: 'class' | 'private'; status: string; passed_at: string | null; events: Ev[] }
type Grade = { id: string; submission_event_id: string; response_event_id: string; rubric: unknown; scores: Record<string, number>; total: number; max_total: number; comment: string; verdict: 'pass' | 'retry' | null; created_at: string }
let objects = new Map<string, Obj>()
let submitted = new Map<string, { thread_id: string; event_id: string; file_count: number }>()
let attachments: Att[] = []
let threads: Th[] = []
let grades: (Grade & { thread_id: string })[] = []
let uidSeq = 0
const nid = () => `00000000-0000-4000-9000-${String(++uidSeq).padStart(12, '0')}`
export const resetAll = () => { objects = new Map(); submitted = new Map(); attachments = []; threads = []; grades = []; fail = '' }
export const allThreadIds = () => threads.map(t => ({ id: t.id, label: `Bài ${t.cp} · Học sinh thử · ${t.events.filter(e => e.author_role === 'student').length} lượt nộp` }))
const now = () => new Date().toISOString()
const uid = () => (role === 'teacher' ? TEACHER_ID : USER_ID)

const ok = (data: unknown) => ({ data, error: null, status: 200 })
const err = (m: string) => ({ data: null, error: { message: m }, status: 400 })
const netFail = { data: null, error: { message: 'Failed to fetch' }, status: 0 }
const EXT_OK: Record<string, [string, string[]]> = { jpg: ['image', ['image/jpeg']], jpeg: ['image', ['image/jpeg']], png: ['image', ['image/png']], webp: ['image', ['image/webp']], m4a: ['audio', ['audio/mp4', 'audio/x-m4a']], mp4: ['audio', ['audio/mp4']], mp3: ['audio', ['audio/mpeg']], wav: ['audio', ['audio/wav']], webm: ['audio', ['audio/webm']], ogg: ['audio', ['audio/ogg']], aac: ['audio', ['audio/aac']] }

function submitMedia(a: Record<string, any>) {
  if (role === 'teacher') return err('LT_TEACHER_CANNOT_SUBMIT')
  const rid = a.p_request_id as string
  if (!rid) return err('LT_BAD_REQUEST')
  const prev = submitted.get(rid)
  if (prev) return ok({ thread_id: prev.thread_id, event_id: prev.event_id, file_count: prev.file_count, duplicate: true })
  const files = (a.p_files ?? []) as { path: string; kind: 'image' | 'audio'; mime: string; size_bytes: number; duration_ms?: number; width?: number; height?: number }[]
  if (!Array.isArray(files) || files.length < 1 || files.length > 6) return err('LT_MEDIA_COUNT')
  const cp = CPS.find(c => c.id === a.p_checkpoint_id); if (!cp) return err('LT_CHECKPOINT_NOT_FOUND')
  let imgs = 0, aud = 0
  for (const f of files) {
    const m = new RegExp(`^${USER_ID}/${rid}/[0-9]\\.([a-z0-9]+)$`).exec(f.path); if (!m) return err('LT_MEDIA_PATH')
    const [k, mimes] = EXT_OK[m[1]] ?? []; if (k !== f.kind || !mimes.includes(f.mime)) return err('LT_MEDIA_TYPE')
    if (f.size_bytes > (f.kind === 'image' ? 10485760 : 20971520)) return err('LT_MEDIA_SIZE')
    if (f.duration_ms != null && f.duration_ms > 305000) return err('LT_MEDIA_DURATION')
    f.kind === 'image' ? imgs++ : aud++
  }
  if (imgs > 5 || aud > 1) return err('LT_MEDIA_COUNT')
  if ((imgs && !cp.accepts.includes('image')) || (aud && !cp.accepts.includes('audio'))) return err('LT_MEDIA_NOT_ACCEPTED')
  for (const f of files) { const o = objects.get(f.path); if (!o) return err('LT_MEDIA_MISSING'); if (o.size !== f.size_bytes) return err('LT_MEDIA_MISMATCH') }
  if ([...objects.keys()].filter(p => p.startsWith(`${USER_ID}/${rid}/`)).length !== files.length) return err('LT_MEDIA_STRAY')
  const body = String(a.p_body ?? '').trim() || 'Đã gửi ' + [imgs ? `${imgs} ảnh` : '', aud ? '1 bản ghi âm' : ''].filter(Boolean).join(' và ')
  const t = threadFor(cp.id, a.p_visibility)
  const e = addEvent(t, 'submission', 'student', body, null)
  files.forEach((f, i) => attachments.push({ id: nid(), thread_id: t.id, event_id: e.id, request_id: rid, position: i, kind: f.kind, mime: f.mime, size_bytes: f.size_bytes, duration_ms: f.duration_ms ?? null, width: f.width ?? null, height: f.height ?? null, path: f.path }))
  submitted.set(rid, { thread_id: t.id, event_id: e.id, file_count: files.length })
  return ok({ thread_id: t.id, event_id: e.id, file_count: files.length, duplicate: false })
}
function threadFor(cp: string, vis?: string | null): Th {
  let t = threads.find(x => x.cp === cp)
  if (!t) { t = { id: nid(), cp, visibility: vis === 'private' ? 'private' : 'class', status: 'waiting_teacher', passed_at: null, events: [] }; threads.push(t) }
  return t
}
function addEvent(t: Th, kind: Ev['kind'], authorRole: Ev['author_role'], body: string, verdict: Ev['verdict']): Ev {
  const e: Ev = { id: nid(), seq: t.events.length + 1, kind, verdict, author_role: authorRole, body, created_at: now(), hidden: false }
  t.events.push(e)
  t.status = authorRole === 'student' ? 'waiting_teacher' : verdict === 'pass' ? 'passed' : verdict === 'retry' ? 'needs_retry' : 'teacher_responded'
  if (verdict === 'pass') t.passed_at = t.passed_at ?? now()
  return e
}
function detail(t: Th) {
  return {
    id: t.id, content_key: `C:DEMO:1:${t.cp}`, lesson_id: null, course_id: null,
    identity: { lesson: { title: `Bài trả ${t.cp} · ${CPS.find(c => c.id === t.cp)?.title}`, lesson_type: 'checkpoint' }, module: { name: 'DEMO · Buổi 01' }, course: { code: 'DEMO', name: 'Đệm hát (bản thử)' }, class: { code: 'DEMO.T1', name: 'Lớp thử', stage: 'co_ban' } },
    visibility: t.visibility, status: t.status, passed_at: t.passed_at, created_at: t.events[0]?.created_at, last_event_at: t.events.at(-1)?.created_at, event_count: t.events.length,
    archived_at: null, is_hidden: false, is_mine: role === 'student', can_respond: role === 'teacher',
    content_kind: 'program_checkpoint', program_code: 'DEMO', session_no: 1, checkpoint_id: t.cp, class_schedule_id: CLASS_ID,
    learner: { user_id: USER_ID, name: 'Học sinh thử' }, passed_by: t.passed_at ? { user_id: TEACHER_ID, name: 'Thầy' } : null,
    events: t.events.filter(e => !e.hidden || role === 'teacher').map(e => ({
      id: e.id, seq: e.seq, kind: e.kind, verdict: e.verdict, author_role: e.author_role,
      author: { user_id: e.author_role === 'teacher' ? TEACHER_ID : USER_ID, name: e.author_role === 'teacher' ? 'Thầy' : 'Học sinh thử' },
      body: e.body, tags: [], resources: [], is_hidden: e.hidden, created_at: e.created_at,
    })),
  }
}
const findThread = (id: string) => threads.find(t => t.id === id)
function canSeeThread(t: Th) { return role === 'teacher' || true /* học sinh thử là chủ; bạn cùng lớp không có trong bản thử */ }

function grade(a: Record<string, any>) {
  if (role !== 'teacher') return err('LT_TEACHER_ONLY')
  const t = findThread(a.p_thread_id); if (!t) return err('LT_NOT_FOUND')
  const scores = a.p_scores as Record<string, number>
  if (!scores || typeof scores !== 'object' || Array.isArray(scores)) return err('LT_BAD_SCORES')
  let total = 0, max = 0
  if (Object.keys(scores).length !== RUBRIC.length) return err('LT_BAD_SCORES')
  for (const c of RUBRIC) {
    const v = scores[c.id]
    if (typeof v !== 'number' || v < 0 || v > c.diem || (v * 2) % 1 !== 0) return err('LT_BAD_SCORES')
    total += v; max += c.diem
  }
  const sub = [...t.events].reverse().find(e => e.author_role === 'student' && !e.hidden); if (!sub) return err('LT_NO_SUBMISSION')
  const body = String(a.p_body ?? '').trim()
  const e = addEvent(t, 'teacher_feedback', 'teacher', body || `Đã chấm: ${total}/${max} điểm.`, a.p_verdict ?? null)
  const g = { id: nid(), thread_id: t.id, submission_event_id: sub.id, response_event_id: e.id, rubric: RUBRIC.map(({ id, ten, diem }) => ({ id, ten, diem })), scores: { ...scores }, total, max_total: max, comment: body, verdict: (a.p_verdict ?? null) as 'pass' | 'retry' | null, created_at: now() }
  grades.push(g)
  return ok({ grade_id: g.id, event_id: e.id, total, max_total: max, duplicate: false })
}

function respond(a: Record<string, any>) {
  if (role !== 'teacher') return err('LT_TEACHER_ONLY')
  const t = findThread(a.p_thread_id); if (!t) return err('LT_NOT_FOUND')
  return ok(addEvent(t, 'teacher_feedback', 'teacher', String(a.p_body ?? ''), a.p_verdict ?? null).id)
}

function learningState() {
  return {
    enabled: true, program_code: 'DEMO', class_code: 'DEMO.T1', class_name: 'Lớp thử (bản thử)', role: role === 'teacher' ? 'teacher' : 'learner', unlock_policy: 'open', pace_days: 7, server_now: now(),
    sessions: [{
      session_id: SESSION_ID, session_no: 1, title: 'Buổi 1 · Đệm hát đầu tiên', stage_no: 1, stage_title: 'Khởi động', published: true, opened_at: now(), completed_at: null,
      checkpoints: CPS.map(c => {
        const t = threads.find(x => x.cp === c.id)
        return { id: c.id, title: c.title, required: c.required, accepts: c.accepts,
          thread: t ? { id: t.id, status: t.status, visibility: t.visibility, passed_at: t.passed_at, last_event_at: t.events.at(-1)?.created_at ?? null } : null }
      }),
    }],
  }
}

async function rpc(name: string, a: Record<string, any> = {}) {
  switch (name) {
    case 'class_learning_state': return ok(learningState())
    case 'social_class_detail': return ok({ id: CLASS_ID, code: 'DEMO.T1', name: 'Lớp thử (bản thử)', status: 'upcoming', program_code: 'DEMO', teachers: [], member_count: 0, is_member: true, can_view_members: false })
    case 'lt_submit_checkpoint': {
      if (role === 'teacher') return err('LT_TEACHER_CANNOT_SUBMIT')
      const cp = CPS.find(c => c.id === a.p_checkpoint_id); if (!cp) return err('LT_CHECKPOINT_NOT_FOUND')
      if (!String(a.p_body ?? '').trim() && !a.p_media_url) return err('LT_EMPTY')
      if (fail === 'truoc') { fail = ''; return netFail }
      const t = threadFor(cp.id, a.p_visibility); addEvent(t, 'submission', 'student', String(a.p_body).trim(), null)
      return ok(t.id)
    }
    case 'lt_submit_media': {
      if (fail === 'truoc') { fail = ''; return netFail }
      const r = submitMedia(a)
      if (fail === 'sau' && !r.error) { fail = ''; return netFail }                       // máy chủ ĐÃ lưu nhưng câu trả lời không về
      return r
    }
    case 'lt_detail': { const t = findThread(a.p_thread_id); return t && canSeeThread(t) ? ok(detail(t)) : err('LT_NOT_FOUND') }
    case 'lt_attachments': {
      const t = findThread(a.p_thread_id); if (!t) return err('LT_NOT_FOUND')
      const hidden = new Set(t.events.filter(e => e.hidden).map(e => e.id))
      return ok(attachments.filter(x => x.thread_id === t.id && (role === 'teacher' || !hidden.has(x.event_id))).sort((x, y) => x.position - y.position))
    }
    case 'lt_grade': return grade(a)
    case 'lt_grades': { const t = findThread(a.p_thread_id); return t ? ok(grades.filter(g => g.thread_id === t.id)) : err('LT_NOT_FOUND') }
    case 'lt_respond': return respond(a)
    case 'lt_lessons_state': return ok([])
    case 'submissions_prepare_account_deletion': return ok({ ok: true })
  }
  return { data: null, error: { message: 'Bản thử không có chức năng này.', code: 'PREVIEW' }, status: 400 }
}

// ── Kho tệp giả (cùng hình dạng supabase.storage.from()) ──
const storage = {
  from: (bucket: string) => ({
    upload: async (path: string, blob: Blob, opts?: { contentType?: string }) => {
      if (bucket !== 'submissions') return { data: null, error: { message: 'bucket lạ' } }
      if (fail === 'upload') { fail = ''; return { data: null, error: { message: 'Failed to fetch' } } }
      if (objects.has(path)) return { data: null, error: { message: 'The resource already exists', statusCode: '409' } }
      const [, req] = path.split('/'); if (submitted.has(req)) return { data: null, error: { message: 'new row violates row-level security policy' } }
      if ([...objects.keys()].filter(p => p.startsWith(path.split('/').slice(0, 2).join('/') + '/')).length >= 6) return { data: null, error: { message: 'một lần nộp tối đa 6 tệp' } }
      objects.set(path, { blob, mime: opts?.contentType ?? blob.type, size: blob.size })
      return { data: { path }, error: null }
    },
    remove: async (paths: string[]) => {
      for (const p of paths) { const req = p.split('/')[1]; if (!submitted.has(req)) objects.delete(p) }
      return { data: [], error: null }
    },
    createSignedUrls: async (paths: string[]) => ({ data: paths.map(p => ({ path: p, error: null, signedUrl: objects.has(p) ? URL.createObjectURL(objects.get(p)!.blob) : '' })), error: null }),
    list: async (prefix: string) => {
      const seen = new Set<string>(); for (const p of objects.keys()) if (p.startsWith(prefix + '/')) seen.add(p.slice(prefix.length + 1).split('/')[0])
      return { data: [...seen].map(name => ({ name })), error: null }
    },
    getPublicUrl: () => ({ data: { publicUrl: '' } }),
  }),
}

type Row = Record<string, unknown>
function table(name: string): Row[] {
  if (name === 'class_stages') return [{ id: 1, class_id: CLASS_ID, stage_no: 1, public_title: 'Khởi động', summary: null, from_session: 1, to_session: 1, starts_on: null, ends_on: null }]
  if (name === 'class_sessions') return [{ id: SESSION_ID, class_id: CLASS_ID, session_number: 1, event_type: 'lesson', status: 'scheduled', start_at: '2027-01-02T13:30:00Z', end_at: null, title: 'Buổi 1 · Đệm hát đầu tiên', stage_id: 1 }]
  if (name === 'class_lesson_content') return [{ session_id: SESSION_ID, status: 'published', blocks: BLOCKS, updated_at: '2026-12-15T00:00:00Z' }]
  return []
}
function from(name: string) {
  let rows = table(name); let single = false
  const q: Record<string, unknown> = { then(okf: (v: unknown) => unknown, bad?: (e: unknown) => unknown) { return Promise.resolve({ data: single ? rows[0] ?? null : rows, error: null, count: rows.length }).then(okf, bad) } }
  const chain = (fn: (...x: never[]) => void) => (...x: never[]) => { fn(...x); return proxy }
  const methods: Record<string, unknown> = {
    eq: chain(((k: string, v: unknown) => { rows = rows.filter(r => !(k in r) || r[k] === v) }) as never),
    in: chain(((k: string, v: unknown[]) => { rows = rows.filter(r => !(k in r) || v.includes(r[k])) }) as never),
    maybeSingle: chain(() => { single = true }), single: chain(() => { single = true }),
  }
  const proxy: any = new Proxy(q, { get: (t, p: string) => (p in t ? (t as any)[p] : p in methods ? methods[p] : () => proxy) })
  return proxy
}
const channel: any = new Proxy({}, { get: (_t, p) => (p === 'then' ? undefined : () => channel) })
export const supabase: any = {
  rpc, from, storage,
  auth: {
    getUser: async () => ({ data: { user: { id: uid(), email: 'xem-truoc@example.invalid', user_metadata: {} } }, error: null }),
    getSession: async () => ({ data: { session: { user: { id: uid() }, access_token: 'xem-truoc', expires_at: 4102444800 } }, error: null }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), signOut: async () => ({ error: null }),
  },
  channel: () => channel, removeChannel: () => {},
  functions: { invoke: async () => ({ data: null, error: { message: 'xem trước' } }) },
}
