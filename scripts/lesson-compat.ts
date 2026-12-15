/**
 * Kiểm TƯƠNG THÍCH giáo trình ↔ app (dùng trong quy trình phát hành, chỉ ĐỌC).
 * Cho biết mỗi buổi đã xuất bản cần "mức hiển thị" nào (src/lesson/rendererLevel.ts) và buổi nào vượt mức app đang ở kho.
 *
 *   python3 ~/Projects/cs-prod-db-infra/scripts/prod-db.py query <(echo "select coalesce(json_agg(json_build_object(
 *     'id',c.session_id,'title',n.title,'blocks',c.blocks)),'[]')::text from public.class_lesson_content c
 *     join public.class_sessions n on n.id=c.session_id where c.status='published';") | npx tsx scripts/lesson-compat.ts --app-level 1
 *
 * --app-level N : mức của bản app ĐANG Ở KHO (mặc định = RENDERER_LEVEL của bản build này). Thoát mã 1 nếu có buổi vượt mức.
 * Đầu vào có thể là đầu ra psql (lấy ô JSON) hoặc JSON thuần.
 */
import { RENDERER_LEVEL, requiredLevel, sectionLevel } from '../src/lesson/rendererLevel.ts'
import type { LessonSection } from '../src/lesson/lessonTypes.ts'

export type Row = { id: string; title?: string; blocks: LessonSection[] }

export function parseInput(text: string): Row[] {
  const a = text.indexOf('[')
  const b = text.lastIndexOf(']')
  if (a < 0 || b < a) throw new Error('không thấy mảng JSON trong đầu vào')
  return JSON.parse(text.slice(a, b + 1)) as Row[]
}

export function report(rows: Row[], appLevel: number) {
  return rows.map((r) => {
    const sections = Array.isArray(r.blocks) ? r.blocks : []
    const need = requiredLevel(sections)
    const over = sections.map((s, i) => ({ i, kind: (s as { kind: string }).kind, level: sectionLevel(s) })).filter((x) => x.level > appLevel)
    return { id: r.id, title: r.title ?? '', need, over, ok: need <= appLevel }
  })
}

async function main() {
  const args = process.argv.slice(2)
  const k = args.indexOf('--app-level')
  const appLevel = k >= 0 ? Number(args[k + 1]) : RENDERER_LEVEL
  if (!Number.isFinite(appLevel)) throw new Error('--app-level phải là số')
  let text = ''
  for await (const c of process.stdin) text += c
  const out = report(parseInput(text), appLevel)
  for (const o of out) console.log(`${o.ok ? 'ĐỦ ' : 'VƯỢT'} mức cần ${o.need === Infinity ? '∞ (loại lạ)' : o.need} / app ${appLevel} · ${o.title || o.id}${o.over.length ? ` · phần ${o.over.map((x) => `#${x.i}:${x.kind}`).join(', ')}` : ''}`)
  const bad = out.filter((o) => !o.ok).length
  console.log(`\n${out.length} buổi đã xuất bản · ${bad} buổi cần app mức > ${appLevel}`)
  process.exit(bad ? 1 : 0)
}
if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e.message); process.exit(2) })
