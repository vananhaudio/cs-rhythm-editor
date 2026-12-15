/** Chuẩn "mức hiển thị" giáo trình ↔ app (src/lesson/rendererLevel.ts). */
import React from 'react'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import LessonDocument from '../../src/lesson/LessonDocument.tsx'
import { RENDERER_LEVEL, STUDY_BLOCK_LEVEL, studyBlockLevel, sectionLevel, requiredLevel, NEED_UPDATE_TEXT } from '../../src/lesson/rendererLevel.ts'
import { parseInput, report } from '../../scripts/lesson-compat.ts'

const study = (...blocks: unknown[]) => ({ kind: 'study', title: 't', blocks }) as never

test('mọi loại khối study đều có mức, và không mức nào vượt RENDERER_LEVEL', () => {
  const src = readFileSync('src/lesson/lessonTypes.ts', 'utf8')
  const kinds = [...src.matchAll(/\{ b: '(\w+)'/g)].map((m) => m[1])
  assert.ok(kinds.length >= 11)
  for (const k of new Set(kinds)) assert.ok(k in STUDY_BLOCK_LEVEL, `loại khối '${k}' chưa khai mức trong rendererLevel.ts`)
  for (const [k, v] of Object.entries(STUDY_BLOCK_LEVEL)) assert.ok(v >= 1 && v <= RENDERER_LEVEL, k)
})

test('mức của khối và phần', () => {
  assert.equal(studyBlockLevel({ b: 'p' }), 1)
  assert.equal(studyBlockLevel({ b: 'drums' }), 2)
  assert.equal(studyBlockLevel({ b: 'download' }), 1)
  assert.equal(studyBlockLevel({ b: 'download', player: true }), 2)
  assert.equal(studyBlockLevel({ b: 'loai-la-hoan-toan' }), Infinity)
  assert.equal(sectionLevel(study({ b: 'p', text: 'x' })), 1)
  assert.equal(sectionLevel(study({ b: 'p' }, { b: 'listen' })), 2)
  assert.equal(sectionLevel({ kind: 'checkpoint', id: '1.1', accepts: ['exam'] } as never), 2)
  assert.equal(sectionLevel({ kind: 'checkpoint', id: '1.1', accepts: ['text'] } as never), 1)
  assert.equal(sectionLevel({ kind: 'phan-moi' } as never), Infinity)
  assert.equal(requiredLevel([]), 1)
})

test('khối study lạ hiện dòng báo, không bỏ lặng', () => {
  const doc = { meta: { programCode: 'X', programName: 'X', sessionNo: 1, title: 'T' }, sections: [study({ b: 'p', text: 'Xin chào' }, { b: 'khoi-moi-cua-tuong-lai' })] } as never
  const html = renderToStaticMarkup(<LessonDocument doc={doc} />)
  assert.ok(html.includes('Xin chào'))
  assert.ok(html.includes(NEED_UPDATE_TEXT.slice(0, 40)))
})

test('công cụ quét: đầu ra psql + so với mức app ở kho', () => {
  const rows = [
    { id: 'a', title: 'Cũ', blocks: [study({ b: 'p', text: 'x' })] },
    { id: 'b', title: 'Mới', blocks: [study({ b: 'listen', label: 'l', src: 'https://x' })] },
  ]
  const psql = ` coalesce \n------\n ${JSON.stringify(rows)}\n(1 row)\n`
  const r1 = report(parseInput(psql), 1)
  assert.deepEqual(r1.map((x) => x.ok), [true, false])
  assert.equal(r1[1].over[0].kind, 'study')
  assert.deepEqual(report(parseInput(psql), RENDERER_LEVEL).map((x) => x.ok), [true, true])
})
