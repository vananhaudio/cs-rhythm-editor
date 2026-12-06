// Cổng chặn chung: màn có ô nhập NẰM TRONG lớp phủ cố định phải dùng cơ chế bàn phím chung (useVisualViewportBox).
// Lý do: app không có plugin Keyboard ⇒ WKWebView không co khung ⇒ lớp phủ `fixed` bị bàn phím che/nhảy khi gõ (build 39→40).
// File mới có ô nhập + lớp phủ mà quên cơ chế → test đỏ, buộc dùng hook (hoặc khai vào KHONG_AP_DUNG kèm lý do).
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'

const SRC = new URL('../../src/', import.meta.url).pathname
const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(join(d, e.name)) : e.name.endsWith('.tsx') ? [join(d, e.name)] : [])
const rel = (p: string) => p.slice(SRC.length)

const NHAP = /<textarea|<input\b(?![^>]*type=["'](?:file|radio|checkbox|range|hidden|button)["'])|<select\b/
const LOP_PHU = /position:\s*['"]fixed['"]|role="dialog"|aria-modal|\.(?:rp-overlay|cs-composer-modal|cs-media-dialog)\b/

/** Chưa áp dụng — mỗi mục có lý do. Thêm màn học viên/di động vào đây là SAI: hãy dùng useVisualViewportBox. */
const ADMIN = 'Công cụ soạn thảo của Thầy/admin, dùng trên máy tính — không thuộc luồng iPhone của học viên'
const PROOF = 'Trang chứng minh/kỹ thuật nội bộ, không phát cho học viên'
const FULL = 'Trang/công cụ TOÀN MÀN HÌNH của học viên (không phải hộp thoại): đổi sang vùng nhìn thấy làm đổi bố cục (vd. quy tắc FlowPlayer 100dvh không cuộn) ⇒ cần quyết định riêng + thử máy thật; báo Owner 06/12'
export const KHONG_AP_DUNG: Record<string, string> = {
  'ClassAiAdmin.tsx': ADMIN,
  'CourseEditorContent.tsx': ADMIN,
  'CourseEditorPage.tsx': ADMIN,
  'FlowInlineEditor.tsx': ADMIN,
  'FlowManager.tsx': ADMIN,
  'GpEditor.tsx': ADMIN,
  'GroupManager.tsx': ADMIN,
  'ImportPage.tsx': ADMIN,
  'RichEditor.tsx': ADMIN,
  'SongBuilderPage.tsx': ADMIN,
  'SongList.tsx': ADMIN,
  'StudentList.tsx': ADMIN,
  'YouTubeSyncPage.tsx': ADMIN,
  'admin/ClassCurriculumEditor.tsx': ADMIN,
  'thuvien/ChordLineEditor.tsx': ADMIN,
  'thuvien/ChordLyricsModal.tsx': ADMIN,
  'rhythm-scroll-viewer/proof/AnchoredProofPage.tsx': PROOF,
  'rhythm-scroll-viewer/proof/RhythmScrollProofPage.tsx': PROOF,
  'FlowPlayer.tsx': FULL,
  'TapMode.tsx': FULL,
  'TapWithSong.tsx': FULL,
  'SubscriptionPage.tsx': FULL,
}

test('mọi file có ô nhập + lớp phủ cố định đều dùng useVisualViewportBox (hoặc có lý do không áp dụng)', () => {
  const thieu: string[] = []
  for (const f of walk(SRC)) {
    const s = readFileSync(f, 'utf8')
    if (!NHAP.test(s) || !LOP_PHU.test(s)) continue
    if (/useVisualViewportBox/.test(s)) continue
    if (rel(f) in KHONG_AP_DUNG) continue
    thieu.push(rel(f))
  }
  assert.deepEqual(thieu, [], `Các file này có ô nhập trong lớp phủ nhưng chưa dùng useVisualViewportBox:\n  ${thieu.join('\n  ')}`)
})

test('mục KHONG_AP_DUNG còn đúng: file tồn tại và vẫn chưa dùng hook (không để mục thừa)', () => {
  for (const k of Object.keys(KHONG_AP_DUNG)) {
    const s = readFileSync(join(SRC, k), 'utf8')
    assert.ok(!/useVisualViewportBox/.test(s), `${k} đã dùng hook — bỏ khỏi KHONG_AP_DUNG`)
  }
})
