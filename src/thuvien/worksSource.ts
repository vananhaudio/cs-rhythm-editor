// Nối "Tác phẩm" với Supabase. Tách riêng để works.ts / WorksPage test được không cần mạng.
import { worksEnabled } from './works.ts'
import type { Rpc } from './works.ts'

const client = async () => (await import('../supabase.ts')).supabase

export const worksRpc: Rpc = async (fn, args) => (await client()).rpc(fn, args)

export async function loadWorksFlag(): Promise<boolean> {
  const preview = import.meta.env?.VITE_MUSIC_WORKS
  if (worksEnabled(preview, null)) return true
  const { data } = await (await client()).from('edu_tools').select('enabled').eq('id', 'music_library').maybeSingle()
  return worksEnabled(preview, data)
}

export async function loadBandNames(ids: string[]): Promise<Record<string, string>> {
  const { data, error } = await (await client()).from('teamlab_bands').select('id,name').in('id', ids)
  if (error) throw new Error(error.message)
  return Object.fromEntries((data ?? []).map(row => [String(row.id), String(row.name ?? '').trim()]))
}
