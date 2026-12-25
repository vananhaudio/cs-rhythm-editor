// Nối "Tác phẩm" với Supabase. Tách riêng để works.ts / WorksPage test được không cần mạng.
import { composerUrlOf } from './arrangements.ts'
import { worksEnabled } from './works.ts'
import type { Rpc } from './works.ts'

const client = async () => (await import('../supabase.ts')).supabase

export const worksRpc: Rpc = async (fn, args) => (await client()).rpc(fn, args)

export async function loadWorksFlag(): Promise<boolean> {
  const preview = import.meta.env?.VITE_MUSIC_WORKS
  if (worksEnabled(preview, null)) return true
  const { data } = await (await client()).from('edu_tools').select('config').eq('id', 'music_library').maybeSingle()
  return worksEnabled(preview, data)
}

export async function loadComposerUrl(): Promise<string> {
  const { data } = await (await client()).from('edu_tools').select('config').eq('id', 'music_library').maybeSingle()
  return composerUrlOf((data?.config as { composer_url?: unknown } | null | undefined)?.composer_url)
}

export async function loadBandNames(ids: string[]): Promise<Record<string, string>> {
  const { data, error } = await (await client()).from('teamlab_bands').select('id,name').in('id', ids)
  if (error) throw new Error(error.message)
  return Object.fromEntries((data ?? []).map(row => [String(row.id), String(row.name ?? '').trim()]))
}

/** Tên sản phẩm (cho lịch sử thay đổi). RLS/RPC quyết thấy được gì; thiếu tên thì lịch sử chỉ ghi loại. */
export async function loadProductNames(): Promise<Record<string, string>> {
  const supabase = await client()
  const [xml, chords, np] = await Promise.all([
    supabase.from('musicxml_library').select('id,title').limit(1000),
    supabase.rpc('chord_sheet_search', { p_query: '', p_limit: 50 }),
    supabase.from('nhipphach_scores').select('id,title').limit(1000),
  ])
  const names: Record<string, string> = {}
  for (const row of [...(xml.data ?? []), ...(np.data ?? [])]) names[String(row.id)] = String(row.title)
  for (const row of (chords.data ?? []) as Record<string, unknown>[]) names[String(row.sheet_id)] = String(row.title)
  return names
}
