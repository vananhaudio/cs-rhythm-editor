// Slug công khai của Team → id Team (project), để mở phòng Studio từ link. Đọc bảng `projects` (SELECT cho authenticated — RLS hiện có, không đổi;
// app đã đọc bảng này ở myBandsApi). Chỉ Team công khai có đường dẫn slug (cùng điều kiện teamlab_public_band).
export type RoomLookup = { ok: true; projectId: string } | { ok: false; reason: 'not_found' | 'error' }

const db = () => import('../supabase').then(m => m.supabase)

export async function lookupProjectBySlug(slug: string): Promise<RoomLookup> {
  try {
    const sb = await db()
    const r = await sb.from('projects').select('id').eq('public_slug', slug).eq('is_public', true).eq('show_on_teamlab_home', true).limit(1)
    if (r.error) return { ok: false, reason: 'error' }
    const id = (r.data?.[0] as { id?: unknown } | undefined)?.id
    return typeof id === 'string' && id ? { ok: true, projectId: id } : { ok: false, reason: 'not_found' }
  } catch { return { ok: false, reason: 'error' } }
}
