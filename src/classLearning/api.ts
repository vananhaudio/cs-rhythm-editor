// ── Lớp đang học — truy vấn Supabase (mọi quyền do RLS ở DB quyết) ──
import type { supabase } from '../supabase'
import type { LessonSection } from '../lesson/lessonTypes'
import { parseSections, type ClassRow, type ContentState, type SessionRow, type StageRow } from './outline'
import type { UnlockPolicy } from './progress'
import type { ContentCache } from './contentCache'

export type Db = Pick<typeof supabase, 'from' | 'rpc'>

const CLASS_COLS = 'id,code,name,status,start_date'
const STAGE_COLS = 'id,class_id,stage_no,public_title,summary,from_session,to_session,starts_on,ends_on'
const SESSION_COLS = 'id,session_number,event_type,status,start_at,end_at,title,stage_id'

const fail = (e: { message: string } | null) => { if (e) throw new Error(e.message) }

/**
 * Lớp mà người dùng đang là thành viên — LUẬT CANONICAL ở server (RPC my_class_memberships:
 * class_schedule.cohort_group_id → edu_group_members active; bỏ lớp huỷ/gộp/nháp). Client không tự join nhóm.
 * Đây chỉ là danh sách để hiển thị — giáo trình buổi nào đọc được vẫn do RLS của
 * class_lesson_content quyết (cần thêm quyền Giáo trình + published).
 */
export async function fetchMyClasses(db: Db): Promise<ClassRow[]> {
  const mem = await db.rpc('my_class_memberships')
  fail(mem.error)
  const classIds = [...new Set(((mem.data ?? []) as { class_id: string }[]).map(m => m.class_id))]
  if (!classIds.length) return []
  const cls = await db.from('class_schedule').select(CLASS_COLS).in('id', classIds).order('start_date')
  fail(cls.error)
  return (cls.data ?? []) as ClassRow[]
}

export interface ClassOutlineData { stages: StageRow[]; sessions: SessionRow[]; contents: ContentState[] }

/** Chặng + buổi của lớp, cùng trạng thái giáo trình của các buổi mà RLS cho phép thấy. */
export async function fetchClassOutline(db: Db, classId: string): Promise<ClassOutlineData> {
  const [st, se] = await Promise.all([
    db.from('class_stages').select(STAGE_COLS).eq('class_id', classId).order('stage_no'),
    db.from('class_sessions').select(SESSION_COLS).eq('class_id', classId).order('start_at'),
  ])
  fail(st.error); fail(se.error)
  const sessions = (se.data ?? []) as SessionRow[]
  const lessonIds = sessions.filter(s => s.event_type === 'lesson').map(s => s.id)
  let contents: ContentState[] = []
  if (lessonIds.length) {
    // CLASS_PERF_V3: server trả đúng tập hàng mà RLS sẽ trả, nhưng tính một lượt cho cả lớp (RLS gọi hàm cho TỪNG buổi).
    // Chưa có RPC (chưa migration) → quay về đọc qua RLS như cũ. Quyền vẫn do server quyết.
    const r = await db.rpc('class_outline_content', { p_class: classId })
    if (!r.error) {
      contents = (r.data ?? []) as ContentState[]
    } else if (r.error.code === 'PGRST202' || (r.status === 404 && /class_outline_content/.test(r.error.message ?? ''))) {
      const c = await db.from('class_lesson_content').select('session_id,status').in('session_id', lessonIds)
      fail(c.error)
      contents = (c.data ?? []) as ContentState[]
    } else fail(r.error)
  }
  return { stages: (st.data ?? []) as StageRow[], sessions, contents }
}

/**
 * Lớp đang ở CHẾ ĐỘ BÀI TRẢ? (cùng luật class_learning_state: có ≥ 1 khối checkpoint trong giáo án ĐÃ xuất bản của lớp).
 * Chỉ đọc; Admin dùng để biết có áp luật "buổi phải có bài trả bắt buộc" không. Lỗi/không rõ → false (không chặn thêm).
 */
export async function fetchClassCheckpointMode(db: Db, classId: string): Promise<boolean> {
  const se = await db.from('class_sessions').select('id').eq('class_id', classId).eq('event_type', 'lesson')
  if (se.error || !se.data?.length) return false
  const c = await db.from('class_lesson_content').select('session_id')
    .in('session_id', (se.data as { id: string }[]).map(x => x.id)).eq('status', 'published')
    .filter('blocks', 'cs', '[{"kind":"checkpoint"}]').limit(1)
  return !c.error && (c.data?.length ?? 0) > 0
}

/**
 * Chính sách mở khoá của lớp (CLASS_UNLOCK_POLICY_V1). Cột chưa có (chưa migration) hoặc lỗi → 'sequential' (an toàn: giữ luật chặt).
 * Admin dùng để biết có áp luật "buổi phải có bài trả bắt buộc" không (chỉ cần khi khoá tuần tự).
 */
export async function fetchClassUnlockPolicy(db: Db, classId: string): Promise<UnlockPolicy> {
  const r = await db.from('class_schedule').select('unlock_policy').eq('id', classId).maybeSingle()
  return !r.error && (r.data as { unlock_policy?: string } | null)?.unlock_policy === 'open' ? 'open' : 'sequential'
}

// ── Ghi (Admin / teacher). RLS: class_stages, class_sessions, class_lesson_content chỉ teacher ghi. ──

export async function createStage(db: Db, classId: string, row: Omit<StageRow, 'id' | 'class_id'>): Promise<StageRow> {
  const r = await db.from('class_stages').insert({ class_id: classId, ...row }).select(STAGE_COLS).single()
  fail(r.error)
  return r.data as StageRow
}

export async function updateStage(db: Db, stageId: number, patch: Partial<Omit<StageRow, 'id' | 'class_id'>>): Promise<void> {
  const r = await db.from('class_stages').update(patch).eq('id', stageId).select('id')
  fail(r.error)
  if (!r.data?.length) throw new Error('Không cập nhật được chặng (không có quyền hoặc chặng đã bị xoá).')
}

/** DB chặn xoá nếu còn buổi gắn stage_id (FK RESTRICT) — gỡ buổi trước. */
export async function deleteStage(db: Db, stageId: number): Promise<void> {
  const r = await db.from('class_stages').delete().eq('id', stageId).select('id')
  fail(r.error)
  if (!r.data?.length) throw new Error('Không xoá được chặng.')
}

/** Gắn (hoặc gỡ khi stageId=null) một buổi lesson vào chặng — chỉ đổi stage_id, giữ nguyên ID buổi. */
export async function assignSessionStage(db: Db, sessionId: string, stageId: number | null): Promise<void> {
  const r = await db.from('class_sessions').update({ stage_id: stageId }).eq('id', sessionId).eq('event_type', 'lesson').select('id')
  fail(r.error)
  if (!r.data?.length) throw new Error('Không gắn được buổi vào chặng.')
}

/** Gắn nhiều buổi lesson vào một chặng trong một request. */
export async function assignSessionsStage(db: Db, sessionIds: string[], stageId: number): Promise<void> {
  if (!sessionIds.length) return
  const r = await db.from('class_sessions').update({ stage_id: stageId }).in('id', sessionIds).eq('event_type', 'lesson').select('id')
  fail(r.error)
  if ((r.data?.length ?? 0) !== sessionIds.length) throw new Error('Không gắn được đủ buổi vào chặng.')
}

export async function saveSessionContent(db: Db, sessionId: string, sections: LessonSection[],
  status: ContentState['status']): Promise<void> {
  if (status === 'published' && !sections.length) throw new Error('Không thể xuất bản giáo trình trống.')
  const r = await db.from('class_lesson_content')
    .upsert({ session_id: sessionId, status, blocks: sections }, { onConflict: 'session_id' }).select('session_id')
  fail(r.error)
  if (!r.data?.length) throw new Error('Không lưu được giáo trình.')
}

export async function deleteSessionContent(db: Db, sessionId: string): Promise<void> {
  const r = await db.from('class_lesson_content').delete().eq('session_id', sessionId).select('session_id')
  fail(r.error)
}

export interface SessionContent { status: ContentState['status']; sections: LessonSection[]; updated_at: string }

interface ContentRow { status: ContentState['status']; blocks: unknown; updated_at: string; content_version?: number }
const isMissingColumn = (e: { code?: string; message: string } | null) => !!e && (e.code === '42703' || /content_version/.test(e.message))
let serverHasVersion = true   // false khi DB chưa có migration CLASS_PERF_V3b ⇒ quay về đọc như cũ, không cache

const toContent = (row: ContentRow): SessionContent => {
  const parsed = parseSections(row.blocks)
  if (!parsed.ok) throw new Error(parsed.error)
  return { status: row.status, sections: parsed.sections, updated_at: row.updated_at }
}

/**
 * Giáo trình một buổi; null = không có hoặc không được đọc (RLS trả 0 hàng).
 * `opts.cache`: bỏ qua việc tải lại `blocks` khi bản đã nhớ còn khớp (content_version, updated_at, status).
 * Quyền vẫn do server quyết MỖI LẦN: cache chỉ được dùng sau khi server trả dòng meta của buổi này.
 */
export async function fetchSessionContent(
  db: Db, sessionId: string, opts?: { cache?: ContentCache; userId?: string },
): Promise<SessionContent | null> {
  const cache = serverHasVersion ? opts?.cache : undefined
  let uid = opts?.userId
  if (cache && !uid) uid = (await (db as unknown as AuthDb).auth?.getSession?.())?.data?.session?.user?.id
  const useCache = !!(cache && uid)

  const fetchFull = async (): Promise<ContentRow | null> => {
    const withVersion = serverHasVersion   // chốt TRƯỚC khi gửi: hai lần tải đồng thời cùng gặp 42703 đều phải lùi
    const cols = withVersion ? 'status,blocks,updated_at,content_version' : 'status,blocks,updated_at'
    const r = await db.from('class_lesson_content').select(cols).eq('session_id', sessionId).maybeSingle()
    if (r.error && withVersion && isMissingColumn(r.error)) { serverHasVersion = false; return fetchFull() }
    fail(r.error)
    return (r.data as unknown as ContentRow | null) ?? null
  }

  if (useCache) {
    const hit = cache!.get(uid!, sessionId)
    if (hit) {
      const m = await db.from('class_lesson_content').select('status,updated_at,content_version').eq('session_id', sessionId).maybeSingle()
      if (m.error && isMissingColumn(m.error)) { serverHasVersion = false; cache!.clear() }
      else {
        fail(m.error)
        const meta = m.data as unknown as Omit<ContentRow, 'blocks'> | null
        if (!meta) { cache!.delete(uid!, sessionId); return null }   // server không cho xem (khoá lại / huỷ xuất bản / mất quyền)
        if (meta.content_version === hit.v && meta.updated_at === hit.t && meta.status === hit.status)
          return toContent({ status: hit.status as ContentState['status'], blocks: hit.blocks, updated_at: hit.t })
      }
    }
  }
  const row = await fetchFull()
  if (!row) { if (useCache) cache!.delete(uid!, sessionId); return null }
  const out = toContent(row)   // lỗi định dạng ⇒ ném, KHÔNG nhớ
  if (useCache && typeof row.content_version === 'number') cache!.set(uid!, sessionId, { v: row.content_version, t: row.updated_at, status: row.status, blocks: row.blocks })
  return out
}

type AuthDb = { auth?: { getSession?: () => Promise<{ data?: { session?: { user?: { id?: string } } | null } }> } }
