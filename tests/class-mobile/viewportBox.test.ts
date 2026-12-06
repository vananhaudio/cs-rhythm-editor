// Sheet có ô nhập bám vùng nhìn thấy thật (visualViewport) — nguyên nhân "giao diện nhảy khi gõ" trên iPhone (app không có plugin Keyboard).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { viewportBox } from '../../src/lib/useVisualViewportBox'

const code = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')

test('viewportBox: lấy offsetTop/height của visualViewport; thiếu → innerHeight', () => {
  assert.deepEqual(viewportBox({ height: 351.4, offsetTop: 96.6 }, 844), { top: 97, height: 351 })
  assert.deepEqual(viewportBox(null, 844), { top: 0, height: 844 })
  assert.deepEqual(viewportBox({ height: 0, offsetTop: -5 }, 844), { top: 0, height: 844 })
  assert.deepEqual(viewportBox({ height: NaN, offsetTop: NaN }, 700), { top: 0, height: 700 })
})

test('Mọi sheet có ô nhập dùng hook; lớp phủ không còn inset:0 bám layout viewport', () => {
  for (const f of ['src/share/ShareToFriendSheet.tsx', 'src/share/ShareNoteComposer.tsx', 'src/share/ShareSheet.tsx', 'src/class-safety/ReportSheet.tsx', 'src/learning-thread/LearningThreadSheet.tsx'])
    assert.match(code(f), /useVisualViewportBox\(\)/, f)
  for (const f of ['src/share/ShareToFriendSheet.tsx', 'src/share/ShareNoteComposer.tsx', 'src/share/ShareSheet.tsx'])
    assert.doesNotMatch(code(f), /overlay: \{ position: 'fixed', inset: 0/, f)
  assert.match(code('src/class-safety/safety.css'), /\.csafe-layer \{[^}]*top: var\(--vv-top/s)
  assert.match(code('src/learning-thread/learningThread.css'), /\.lt-sheet \{ position: fixed; left: 0; right: 0; top: var\(--vv-top/)
})

test('Danh sách bạn bè có cơ sở chiều cao cố định khi có ô tìm (lọc không làm thẻ đổi chiều cao)', () => {
  assert.match(code('src/share/ShareToFriendSheet.tsx'), /flex: state\.friends\.length > 8 \? '1 1 300px'/)
})
