// PHIẾU THỰC HÀNH: bài có khối này không còn nút "Lưu PDF" cả bài; mọi bài khác giữ nguyên.
import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import LessonDocument from '../../src/lesson/LessonDocument'
import type { LessonDoc, StudyBlock } from '../../src/lesson/lessonTypes'

const bai = (blocks: StudyBlock[]): LessonDoc => ({
  meta: { programCode: 'X1', programName: 'Thử', sessionNo: 1, title: 'Thử' },
  sections: [{ kind: 'study', title: 'Tài liệu', blocks }],
})
const tep: StudyBlock = { b: 'download', title: 'Tệp', label: 'Tải tệp', href: 'https://example.com/a.pdf' }
const html = (d: LessonDoc) => renderToStaticMarkup(<LessonDocument doc={d} embedded />)

test('bài thường (kể cả có tệp tải) vẫn có nút Lưu PDF', () => {
  assert.match(html(bai([tep])), /Lưu PDF<\/button>/)
})
test('bài có phiếu thực hành: ẩn Lưu PDF, nút tải phiếu vẫn còn', () => {
  const out = html(bai([{ ...tep, label: 'Tải phiếu thực hành', worksheet: true } as StudyBlock]))
  assert.doesNotMatch(out, /Lưu PDF<\/button>/)
  assert.match(out, /Tải phiếu thực hành<\/a>/)
})
