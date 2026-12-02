// Hỏi trạng thái một bài ĐÃ XUẤT BẢN trước khi nạp trình phát — để báo đúng "đã gỡ" / "mất mạng" bằng giao diện của app
// (iframe khác origin không cho app biết bên trong lỗi gì).
// CỐ Ý không dùng Supabase client của app: chỉ khoá ẩn danh + RPC công khai teamlab_public_song, KHÔNG BAO GIỜ gửi phiên đăng nhập.
import { isSongSlug } from './resolveDeepLink'

export type SongInfo = { title: string; teamName: string; coverUrl: string | null }
export type SongLookup = { status: 'ok'; song: SongInfo } | { status: 'gone' } | { status: 'error' }

export const LOOKUP_TIMEOUT_MS = 12000
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const COVER_RE = new RegExp(`^${UUID}/cover-[A-Za-z0-9._-]{1,74}\\.jpg$`)
const str = (v: unknown) => (typeof v === 'string' ? v : '')

export function toSongLookup(slug: string, raw: unknown, supabaseUrl: string): SongLookup {
  if (raw === null) return { status: 'gone' }   // RPC trả NULL: slug lạ / chưa xuất bản / đã gỡ (không phân biệt)
  const d = raw as { slug?: unknown; title?: unknown; band?: { name?: unknown } | null; project?: { name?: unknown; cover_path?: unknown } | null } | undefined
  const title = str(d?.title)
  if (!d || d.slug !== slug || !title) return { status: 'error' }
  const cover = str(d.project?.cover_path)
  return {
    status: 'ok',
    song: {
      title,
      teamName: str(d.band?.name) || str(d.project?.name),
      coverUrl: COVER_RE.test(cover) ? `${supabaseUrl}/storage/v1/object/public/teamlab-team-avatars/${cover}` : null,
    },
  }
}

export async function lookupPublicSong(
  slug: string, env: { supabaseUrl: string; anonKey: string; fetch?: typeof fetch; timeoutMs?: number },
): Promise<SongLookup> {
  if (!isSongSlug(slug)) return { status: 'gone' }
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), env.timeoutMs ?? LOOKUP_TIMEOUT_MS)
  try {
    const res = await (env.fetch ?? fetch)(`${env.supabaseUrl}/rest/v1/rpc/teamlab_public_song`, {
      method: 'POST',
      headers: { apikey: env.anonKey, Authorization: `Bearer ${env.anonKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({ p_slug: slug }),
      signal: ctl.signal,
    })
    if (!res.ok) return { status: 'error' }
    return toSongLookup(slug, await res.json(), env.supabaseUrl)
  } catch {
    return { status: 'error' }
  } finally {
    clearTimeout(timer)
  }
}
