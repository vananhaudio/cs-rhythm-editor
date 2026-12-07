// Phụ lục: các phần liền nhau có cờ appendix được gom vào MỘT <details> mặc định thu gọn; phần bắt buộc nằm ngoài; chuẩn giáo trình bỏ qua phụ lục.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import LessonDocument from '../../src/lesson/LessonDocument.tsx'
import { solo01Problems } from '../../src/lesson/curriculumStandard.ts'
import type { LessonDoc, LessonSection } from '../../src/lesson/lessonTypes.ts'

const S = (title: string, extra: object = {}): LessonSection => ({ kind: 'study', title, blocks: [{ b: 'p', text: 'nội dung ' + title }], ...extra }) as LessonSection
const doc = (sections: LessonSection[]): LessonDoc => ({
  meta: { programCode: 'DH2_T12', programName: 'Đệm hát 2', sessionNo: 2, title: 'Cấu trúc', stageLabel: '' } as LessonDoc['meta'],
  sections,
})
const html = (d: LessonDoc) => renderToStaticMarkup(createElement(LessonDocument, { doc: d }))

test('phụ lục gom vào một khung thu gọn; phần bắt buộc nằm ngoài khung', () => {
  const out = html(doc([S('BATBUOC1'), S('BATBUOC2'), S('PL1', { appendix: true }), S('PL2', { appendix: true })]))
  assert.equal((out.match(/<details/g) ?? []).length, 1)
  assert.doesNotMatch(out, /<details[^>]*\bopen\b/)
  const d0 = out.indexOf('<details'), d1 = out.indexOf('</details>')
  for (const t of ['PL1', 'PL2']) assert.ok(out.indexOf(t) > d0 && out.indexOf(t) < d1, t + ' trong khung')
  for (const t of ['BATBUOC1', 'BATBUOC2']) assert.ok(out.indexOf(t) < d0, t + ' ngoài khung')
  assert.match(out, /Phụ lục · chuyên sâu/)
})
test('không có phụ lục thì không có khung (buổi cũ giữ nguyên)', () => {
  assert.doesNotMatch(html(doc([S('A'), S('B')])), /<details/)
})
test('chuẩn giáo trình không tính phụ lục (đuôi buổi vẫn là bài tập → checklist → ghi chú)', () => {
  const tail: LessonSection[] = [
    { kind: 'objectives', items: ['x'] } as LessonSection,
    { kind: 'assignment', items: [{ label: 'a', text: 'b' }] } as LessonSection,
    { kind: 'checklist', items: ['c'] } as LessonSection,
    { kind: 'studentNotes' } as LessonSection,
  ]
  const noAppx = solo01Problems(tail, 2)
  assert.deepEqual(solo01Problems([...tail, S('PL', { appendix: true })], 2), noAppx)
})
