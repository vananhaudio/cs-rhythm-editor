// SUBMISSION_RUBRIC_V1 (đợt 3) — giao diện: luật tiêu chí, nhập điểm của Thầy, thẻ kết quả. Điểm/quyền/lịch sử thật ở máy chủ: scripts/test-submission-rubric-db.sh.
import './composer-dom-setup'
import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { render, cleanup, fireEvent, waitFor } from '@testing-library/react'
import type { CheckpointSection, RubricCriterion } from '../../src/lesson/lessonTypes'
import { checkpointProblems, rubricProblems, rubricTotal } from '../../src/lesson/checkpoint'
import { checkScores, fmtScore, parseScoreInput, toGrade } from '../../src/learning-thread/gradeModel'
import { GradeCard } from '../../src/learning-thread/ThreadView'
import TeacherComposer from '../../src/learning-thread/TeacherComposer'
import StudentComposer from '../../src/learning-thread/StudentComposer'
void React
afterEach(() => cleanup())

const R: RubricCriterion[] = [{ id: 'nhip', ten: 'Đều nhịp', diem: 4 }, { id: 'hop', ten: 'Chuyển hợp âm', diem: 3 }, { id: 'cam', ten: 'Cảm xúc', diem: 3, goiY: 'Có dynamics' }]
const CP = (over: Partial<CheckpointSection> = {}): CheckpointSection => ({ kind: 'checkpoint', id: '3.1', title: 'Thực hành', required: true, accepts: ['text'], rubric: R, ...over })

test('khai báo tiêu chí trong giáo trình: hợp lệ / các lỗi bị chặn khi xuất bản', () => {
  assert.deepEqual(checkpointProblems([CP()]), [])
  assert.equal(rubricTotal(R), 10)
  assert.match(rubricProblems([]).join('|'), /1–10/)
  assert.match(rubricProblems(Array.from({ length: 11 }, (_, i) => ({ id: 'a' + i, ten: 'x', diem: 1 }))).join('|'), /1–10/)
  assert.match(rubricProblems([{ id: 'a', ten: 'A', diem: 0 }]).join('|'), /1–100/)
  assert.match(rubricProblems([{ id: 'a', ten: 'A', diem: 2.5 }]).join('|'), /số nguyên/)
  assert.match(rubricProblems([{ id: 'a', ten: 'A', diem: 1 }, { id: 'a', ten: 'B', diem: 1 }]).join('|'), /trùng/)
  assert.match(rubricProblems([{ id: 'bad id!', ten: 'A', diem: 1 }]).join('|'), /id không hợp lệ/)
  assert.match(rubricProblems([{ id: 'a', ten: '  ', diem: 1 }]).join('|'), /thiếu tên/)
  assert.match(checkpointProblems([CP({ accepts: ['quiz'], quiz: { mode: 'single', question: 'q', options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }] } })]).join('|'), /không dùng rubric/)
})

test('nhập điểm: «3,5» = «3.5»; kiểm 0..tối đa, bước 0,5, đủ mọi tiêu chí hoặc bỏ trống cả bộ', () => {
  assert.equal(parseScoreInput('3,5'), 3.5); assert.equal(parseScoreInput(' 4 '), 4); assert.equal(parseScoreInput(''), null); assert.equal(parseScoreInput('abc'), null); assert.equal(parseScoreInput('-1'), null)
  assert.equal(fmtScore(8.5), '8,5'); assert.equal(fmtScore(10), '10')
  assert.deepEqual(checkScores(R, {}), { state: 'none' })
  assert.deepEqual(checkScores(R, { nhip: '', hop: '  ' }), { state: 'none' })
  assert.deepEqual(checkScores(R, { nhip: '3', hop: '2,5', cam: '3' }), { state: 'ok', scores: { nhip: 3, hop: 2.5, cam: 3 }, total: 8.5, max: 10 })
  const inc = checkScores(R, { nhip: '3' }); assert.equal(inc.state, 'incomplete'); assert.deepEqual((inc as { missing: string[] }).missing, ['Chuyển hợp âm', 'Cảm xúc'])
  assert.match((checkScores(R, { nhip: '5', hop: '1', cam: '1' }) as { message: string }).message, /tối đa 4/)
  assert.match((checkScores(R, { nhip: '3.3', hop: '1', cam: '1' }) as { message: string }).message, /bước 0,5/)
  assert.match((checkScores(R, { nhip: 'x', hop: '1', cam: '1' }) as { message: string }).message, /nhập số điểm/)
})

test('toGrade: bỏ dòng hỏng; số dạng chuỗi từ numeric của PostgreSQL vẫn đọc được', () => {
  assert.equal(toGrade({ id: 'g' }), null)
  const g = toGrade({ id: 'g1', response_event_id: 'e2', submission_event_id: 'e1', rubric: [{ id: 'a', ten: 'A', diem: 4 }], scores: { a: '3.5' }, total: '3.5', max_total: '4.0', comment: 'ok', verdict: 'pass', created_at: 't' })!
  assert.deepEqual([g.total, g.maxTotal, g.scores.a, g.verdict], [3.5, 4, 3.5, 'pass'])
})

test('GradeCard: điểm từng tiêu chí + tổng (bản chụp lúc chấm)', () => {
  const g = toGrade({ id: 'g1', response_event_id: 'e2', rubric: R, scores: { nhip: 3, hop: 2.5, cam: 3 }, total: 8.5, max_total: 10 })!
  const r = render(<GradeCard g={g} />)
  assert.ok(r.getByText('Đều nhịp')); assert.ok(r.getByRole('group', { name: /8,5 trên 10/ }))
  assert.match(r.container.textContent ?? '', /Tổng điểm8,5\/10/)
})

test('TeacherComposer có tiêu chí: tổng tự cộng; chưa đủ điểm thì báo thiếu; đủ điểm KHÔNG cần gõ nhận xét; gửi qua lt_grade', async () => {
  const calls: unknown[] = []; let responded = 0
  const grade = async (i: unknown) => { calls.push(i); return { ok: true as const, value: { eventId: 'e', total: 8.5, maxTotal: 10 } } }
  const respond = async () => { responded++; return { ok: true as const, value: { eventId: 'e' } } }
  let sent = 0
  const r = render(<TeacherComposer threadId="t1" events={[{ authorRole: 'student', kind: 'submission' }]} allowKho={false} onSent={() => { sent++ }} rubric={R} grade={grade as never} respond={respond as never} />)
  const send = r.getByText('Gửi phản hồi') as HTMLButtonElement
  assert.equal(send.disabled, true)                                           // chưa có chữ, chưa có điểm
  fireEvent.change(r.getByTestId('lt-pt-nhip'), { target: { value: '3' } })
  assert.equal(send.disabled, true)                                           // mới chấm dở, chưa có chữ → chưa gửi được
  fireEvent.change(r.getByLabelText(/Nhận xét/), { target: { value: 'Tạm' } })
  fireEvent.click(send)
  assert.match((await r.findByRole('alert')).textContent ?? '', /Còn thiếu điểm: Chuyển hợp âm, Cảm xúc/)
  assert.equal(calls.length, 0)
  fireEvent.change(r.getByTestId('lt-pt-hop'), { target: { value: '2,5' } }); fireEvent.change(r.getByTestId('lt-pt-cam'), { target: { value: '3' } })
  assert.equal(r.getByTestId('lt-total').textContent, '8,5')
  fireEvent.change(r.getByLabelText(/Nhận xét/), { target: { value: '' } })   // đủ điểm → không cần chữ
  fireEvent.click(r.getByText('Đạt'))
  await waitFor(() => assert.equal(sent, 1))
  assert.deepEqual(calls, [{ threadId: 't1', scores: { nhip: 3, hop: 2.5, cam: 3 }, body: '', verdict: 'pass', mediaUrl: '', tagIds: [], resources: [] }])
  assert.equal(responded, 0)
  assert.equal((r.getByTestId('lt-pt-nhip') as HTMLInputElement).value, '')   // ô điểm sạch sau khi gửi
})

test('TeacherComposer: «Cho đủ điểm» một chạm; để trống mọi ô = đường cũ (lt_respond, bắt buộc có nhận xét)', async () => {
  const calls: unknown[] = []; let responded: unknown[] = []
  const grade = async (i: unknown) => { calls.push(i); return { ok: true as const, value: { eventId: 'e', total: 10, maxTotal: 10 } } }
  const respond = async (i: unknown) => { responded.push(i); return { ok: true as const, value: { eventId: 'e' } } }
  const r = render(<TeacherComposer threadId="t1" events={[{ authorRole: 'student', kind: 'submission' }]} allowKho={false} onSent={() => {}} rubric={R} grade={grade as never} respond={respond as never} />)
  fireEvent.click(r.getByText('Cho đủ điểm'))
  assert.equal(r.getByTestId('lt-total').textContent, '10')
  fireEvent.click(r.getByText('Xoá điểm'))
  assert.equal(r.getByTestId('lt-total').textContent, '—')
  fireEvent.change(r.getByLabelText(/Nhận xét/), { target: { value: 'Nhận xét thường' } })
  fireEvent.click(r.getByText('Cần làm lại'))
  await waitFor(() => assert.equal(responded.length, 1))
  assert.equal(calls.length, 0)
})

test('TeacherComposer KHÔNG có tiêu chí: giao diện và hành vi như trước (không khung chấm)', () => {
  const r = render(<TeacherComposer threadId="t1" events={[]} allowKho={false} onSent={() => {}} />)
  assert.equal(r.queryByText('Chấm theo tiêu chí'), null)
})

test('StudentComposer hiện tiêu chí để học sinh biết trước Thầy chấm theo gì', () => {
  const r = render(<StudentComposer lessonId="x" kinds={['submission']} initialKind="submission" isNewThread={false} onSent={() => {}} rubric={R} />)
  assert.ok(r.getByLabelText('Tiêu chí chấm')); assert.match(r.container.textContent ?? '', /3 tiêu chí \(10 điểm\)/); assert.match(r.container.textContent ?? '', /Cảm xúc — 3 điểm · Có dynamics/)
})
