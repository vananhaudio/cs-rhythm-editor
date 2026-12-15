// EXAM_ATTEMPTS_V1 — phía giao diện: quy tắc khối, bộ chuyển dữ liệu, ExamQuestion (KHÔNG MẤT LƯỢT vì lỗi kỹ thuật), ExamSummary, ExamResults.
// Chấm điểm/khoá lượt/quyền THẬT ở máy chủ: scripts/test-exam-attempts-db.sh.
import './composer-dom-setup'
import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { render, cleanup, fireEvent, waitFor, act } from '@testing-library/react'
import type { CheckpointSection } from '../../src/lesson/lessonTypes'
import { checkpointProblems, examOf, quizOf, completionProblems } from '../../src/lesson/checkpoint'
import { isUnsure, toExamItem, toExamResults, toExamState, type ExamItem, type Result } from '../../src/classLearning/examApi'
import ExamQuestion from '../../src/class-social/classes/ExamQuestion'
import ExamResults from '../../src/class-social/classes/ExamResults'
import { ExamSummary } from '../../src/class-social/classes/examScore'
void React
afterEach(() => cleanup())

const Q = (over: Partial<CheckpointSection> = {}): CheckpointSection => ({
  kind: 'checkpoint', id: '1.4', title: 'Câu 1', required: false, accepts: ['exam'], exam: { no: 1, points: 2 },
  quiz: { mode: 'single', question: 'Nghe và chọn?', options: [{ id: 'A', text: 'Phương án A' }, { id: 'B', text: 'Phương án B' }], hint: 'Gợi ý' },
  ...over,
})
const item = (over: Partial<ExamItem> = {}): ExamItem => ({ checkpointId: '1.4', correct: true, score: 2, maxScore: 2, attemptNo: 1, choices: ['B'], answeredAt: '2026-12-15T10:00:00Z', ...over })

test('loại nộp «exam»: hợp lệ khi có điểm; app cũ không nhận (không phải quiz); câu có điểm mà thiếu exam bị chặn xuất bản', () => {
  assert.deepEqual(checkpointProblems([Q()]), [])
  assert.ok(quizOf(Q()) && examOf(Q()))
  assert.equal(examOf(Q({ accepts: ['quiz'] })), null)               // trắc nghiệm thường không phải câu kiểm tra
  assert.equal(examOf(Q({ exam: undefined })), null)
  assert.match(checkpointProblems([Q({ exam: undefined })]).join('|'), /thiếu exam\.points/)
  assert.match(checkpointProblems([Q({ exam: { no: 1, points: 0 } })]).join('|'), /thiếu exam\.points/)
  assert.match(checkpointProblems([Q({ accepts: ['exam', 'text'] })]).join('|'), /không trộn/)
  assert.match(checkpointProblems([Q({ accepts: ['quiz'] })]).join('|'), /thiếu 'exam' — app cũ sẽ cho làm nhiều lần/)
  assert.deepEqual(completionProblems([Q()], { checkpointMode: false, sessionNo: 1 }), [])   // không bắt buộc → không ảnh hưởng đường hoàn thành
})

test('bộ chuyển dữ liệu máy chủ → giao diện; lỗi mạng/5xx = KHÔNG CHẮC (phải đối chiếu), lỗi LT_*/4xx = chắc chắn chưa tốn lượt', () => {
  const st = toExamState({ items: [{ checkpoint_id: '1.4', correct: true, score: '2.00', max_score: 2, attempt_no: 1, choices: ['B'], answered_at: 't' }, null, { nope: 1 }], total: 2, max_total: 4 })
  assert.deepEqual(st.items.map(i => [i.checkpointId, i.score, i.maxScore, i.choices]), [['1.4', 2, 2, ['B']]])
  assert.equal(st.total, 2); assert.equal(st.maxTotal, 4)
  assert.deepEqual(toExamState(null), { items: [], total: 0, maxTotal: 0 })
  assert.equal(toExamItem({ correct: true }), null)
  const rs = toExamResults([{ learner_id: 'u1', name: 'An', total: 3, max_total: 5, items: [{ checkpoint_id: '1.4', score: 3, max_score: 5, correct: true }] }, { name: 'thiếu id' }])
  assert.equal(rs.length, 1); assert.equal(rs[0].items[0].checkpointId, '1.4')
  assert.equal(isUnsure({ message: 'Failed to fetch' }), true)
  assert.equal(isUnsure({ message: '', status: 502 }), true)
  assert.equal(isUnsure({ message: '', status: 408 }), true)
  assert.equal(isUnsure(null), true)
  assert.equal(isUnsure({ message: 'LT_SESSION_LOCKED' }), false)
  assert.equal(isUnsure({ message: 'x', status: 403 }), false)
})

const noop = async () => undefined
const ok = (v: ExamItem): Result<ExamItem> => ({ ok: true, value: v })
const pick = (ui: ReturnType<typeof render>, text: string) => fireEvent.click(ui.getByLabelText(new RegExp(text)))

test('đang tải kết quả từ máy chủ → chưa cho chọn; chưa làm → có «Xác nhận» và nhắc chỉ tính lần đầu', () => {
  const a = render(<ExamQuestion cpId="c1" quiz={Q().quiz!} points={2} saved={undefined} onAnswer={async () => ok(item())} onReconcile={noop} />)
  assert.match(a.container.textContent ?? '', /Đang tải kết quả/); assert.equal(a.container.querySelectorAll('input').length, 0)
  cleanup()
  const b = render(<ExamQuestion cpId="c1" quiz={Q().quiz!} points={2} saved={null} onAnswer={async () => ok(item())} onReconcile={noop} />)
  assert.match(b.container.textContent ?? '', /chỉ tính lần xác nhận đầu tiên \(2 điểm\)/)
  assert.equal((b.getByText('Xác nhận') as HTMLButtonElement).disabled, true)   // chưa chọn gì
})

test('chọn → Xác nhận → gửi ĐÚNG MỘT lần, hiện điểm, khoá lựa chọn, hết nút; bấm đúp không gửi hai lần', async () => {
  let calls: string[][] = [], release!: (r: Result<ExamItem>) => void
  const onAnswer = (c: string[]) => { calls.push(c); return new Promise<Result<ExamItem>>(res => { release = res }) }
  const ui = render(<ExamQuestion cpId="c1" quiz={Q().quiz!} points={2} saved={null} onAnswer={onAnswer} onReconcile={noop} />)
  pick(ui, 'Phương án B')
  const btn = ui.getByText('Xác nhận') as HTMLButtonElement
  fireEvent.click(btn); fireEvent.click(btn)
  assert.equal(calls.length, 1); assert.deepEqual(calls[0], ['B'])
  release(ok(item()))
  await waitFor(() => assert.match(ui.container.textContent ?? '', /Đúng · 2\/2 điểm/))
  assert.equal(ui.queryByText('Xác nhận'), null)
  assert.equal(ui.container.querySelector('fieldset')!.disabled, true)
  assert.match(ui.container.textContent ?? '', /đã lưu trong tài khoản/)
})

test('đã có kết quả (làm ở máy khác / lần trước): hiện đúng lần chọn ĐẦU, sai thì 0 điểm + gợi ý, KHÔNG có cách chọn lại', () => {
  const ui = render(<ExamQuestion cpId="c1" quiz={Q().quiz!} points={2} saved={item({ correct: false, score: 0, choices: ['A'] })} onAnswer={async () => ok(item())} onReconcile={noop} />)
  assert.match(ui.container.textContent ?? '', /Chưa đúng · 0\/2 điểm/); assert.match(ui.container.textContent ?? '', /Gợi ý/)
  assert.equal((ui.getByLabelText(/Phương án A/) as HTMLInputElement).checked, true)
  assert.equal(ui.container.querySelector('fieldset')!.disabled, true)
  assert.equal(ui.queryByText('Xác nhận'), null); assert.equal(ui.queryByText(/Thử lại/), null)
})

test('KHÔNG MẤT LƯỢT: gửi đứt mạng nhưng máy chủ ĐÃ nhận → tự đối chiếu và hiện kết quả đã lưu (không bắt làm lại)', async () => {
  let calls = 0
  const ui = render(<ExamQuestion cpId="c1" quiz={Q().quiz!} points={2} saved={null}
    onAnswer={async () => { calls++; return { ok: false, message: 'Không có kết nối mạng.', unsure: true } }}
    onReconcile={async () => item({ choices: ['B'] })} />)
  pick(ui, 'Phương án B'); fireEvent.click(ui.getByText('Xác nhận'))
  await waitFor(() => assert.match(ui.container.textContent ?? '', /Đúng · 2\/2 điểm/))
  assert.equal(calls, 1)
})

test('KHÔNG MẤT LƯỢT: gửi đứt mạng và máy chủ CHƯA nhận → báo lượt chưa bị tính, bấm Xác nhận lại được và thành công', async () => {
  let calls = 0
  const ui = render(<ExamQuestion cpId="c1" quiz={Q().quiz!} points={2} saved={null}
    onAnswer={async () => { calls++; return calls === 1 ? { ok: false, message: 'mạng', unsure: true } : ok(item()) }}
    onReconcile={async () => null} />)
  pick(ui, 'Phương án B'); fireEvent.click(ui.getByText('Xác nhận'))
  await waitFor(() => assert.match(ui.container.textContent ?? '', /CHƯA bị tính/))
  const btn = ui.getByText('Xác nhận') as HTMLButtonElement
  assert.equal(btn.disabled, false)
  fireEvent.click(btn)
  await waitFor(() => assert.match(ui.container.textContent ?? '', /Đúng · 2\/2 điểm/))
  assert.equal(calls, 2)
})

test('không hỏi lại được máy chủ sau lỗi → báo rõ, vẫn cho bấm lại (máy chủ trả kết quả đã lưu nếu đã nhận, không trừ thêm)', async () => {
  const ui = render(<ExamQuestion cpId="c1" quiz={Q().quiz!} points={2} saved={null}
    onAnswer={async () => ({ ok: false, message: 'mạng', unsure: true })} onReconcile={async () => undefined} />)
  pick(ui, 'Phương án A'); fireEvent.click(ui.getByText('Xác nhận'))
  await waitFor(() => assert.match(ui.container.textContent ?? '', /không bị tính lại/))
  assert.equal((ui.getByText('Xác nhận') as HTMLButtonElement).disabled, false)
})

test('máy chủ từ chối chắc chắn (buổi khoá…) → hiện lý do, không đối chiếu, lựa chọn còn nguyên', async () => {
  let reconciled = 0
  const ui = render(<ExamQuestion cpId="c1" quiz={Q().quiz!} points={2} saved={null}
    onAnswer={async () => ({ ok: false, message: 'Buổi này chưa mở.' })} onReconcile={async () => { reconciled++; return null }} />)
  pick(ui, 'Phương án B'); fireEvent.click(ui.getByText('Xác nhận'))
  await waitFor(() => assert.match(ui.container.textContent ?? '', /Buổi này chưa mở/))
  assert.equal(reconciled, 0); assert.equal((ui.getByLabelText(/Phương án B/) as HTMLInputElement).checked, true)
})

test('đề có âm thanh mà âm thanh KHÔNG tải được → không cho Xác nhận (chưa nghe được thì chưa bị tính lượt); tải lại được thì mở khoá', async () => {
  const listeners: Record<string, () => void>[] = []
  class FakeAudio {
    l: Record<string, () => void> = {}; preload = ''
    constructor() { listeners.push(this.l) }
    addEventListener(e: string, f: () => void) { this.l[e] = f }
    removeAttribute() {} load() {}
    set src(_: string) {}
  }
  ;(globalThis as { Audio?: unknown }).Audio = FakeAudio
  try {
    const quiz = { ...Q().quiz!, audio: 'tai-nguyen/kt-cau-1.m4a' }
    const ui = render(<ExamQuestion cpId="c1" quiz={quiz} points={2} saved={null} onAnswer={async () => ok(item())} onReconcile={noop} />)
    assert.match(ui.container.textContent ?? '', /Đang tải âm thanh/)
    pick(ui, 'Phương án B')
    assert.equal((ui.getByText('Xác nhận') as HTMLButtonElement).disabled, true)
    act(() => { listeners[listeners.length - 1].error() })
    await waitFor(() => assert.match(ui.container.textContent ?? '', /Chưa tải được âm thanh/))
    assert.equal((ui.getByText('Xác nhận') as HTMLButtonElement).disabled, true)
    fireEvent.click(ui.getByText('Tải lại âm thanh'))
    await waitFor(() => assert.ok(listeners.length >= 2))
    act(() => { listeners[listeners.length - 1].loadedmetadata() })
    await waitFor(() => assert.equal((ui.getByText('Xác nhận') as HTMLButtonElement).disabled, false))
  } finally { delete (globalThis as { Audio?: unknown }).Audio }
})

test('ExamSummary lấy điểm từ máy chủ: đang tải / không tải được / đủ số', () => {
  const cau = [{ id: '1.4', so: 1, points: 2 }, { id: '1.5', so: 2, points: 2 }]
  assert.match(render(<ExamSummary cau={cau} toiDaThay={6} state={undefined} />).container.textContent ?? '', /Đang tải điểm/); cleanup()
  assert.match(render(<ExamSummary cau={cau} toiDaThay={6} state={null} />).container.textContent ?? '', /Chưa tải được điểm/); cleanup()
  const st = toExamState({ items: [{ checkpoint_id: '1.4', score: 2, max_score: 2, correct: true, attempt_no: 1, choices: ['B'] }], total: 2, max_total: 2 })
  const t = render(<ExamSummary cau={cau} toiDaThay={6} state={st} />).container.textContent ?? ''
  assert.match(t, /Câu 1: 2\/2 · Câu 2: chưa làm · Tạm tính 2\/4 điểm\. Câu 3 \(6 điểm\) chờ Thầy chấm/)
})

const att = (no: number, over: Record<string, unknown> = {}) => ({ attempt_no: no, choices: ['B'], correct: true, score: 2, max_score: 2, answered_at: '2026-12-15T10:00:00Z', voided_at: null, ...over })
const raw = (items: unknown[], over: Record<string, unknown> = {}) => [{ learner_id: 'u1', name: 'Học viên An', total: 2, max_total: 4, items, ...over }]
const itemRaw = (over: Record<string, unknown> = {}) => ({ checkpoint_id: '1.4', reopened: false, correct: true, score: 2, max_score: 2, attempt_no: 1, answered_at: '2026-12-15T10:00:00Z',
  options: [{ id: 'A', text: 'Phương án A' }, { id: 'B', text: 'Phương án B' }], attempts: [att(1)], ...over })

test('bộ chuyển lịch sử: lượt, đáp án, nhãn lựa chọn, reopened; bỏ rác', () => {
  const rs = toExamResults(raw([itemRaw({ attempts: [att(2), att(1, { choices: ['A'], correct: false, score: 0, voided_at: '2026-12-15T11:00:00Z' }), null, 5] })]))
  const it = rs[0].items[0]
  assert.equal(it.reopened, false); assert.equal(it.attempts.length, 2)
  assert.deepEqual(it.attempts.map(a => [a.attemptNo, a.choices, a.voidedAt]), [[2, ['B'], null], [1, ['A'], '2026-12-15T11:00:00Z']])
  assert.deepEqual(it.options.map(o => o.text), ['Phương án A', 'Phương án B'])
  assert.equal(toExamResults(raw([itemRaw({ reopened: true })]))[0].items[0].reopened, true)
})

function teacherApi(rows: () => unknown[], log: unknown[]) {
  return {
    fetch: async () => ({ ok: true as const, value: toExamResults(rows()) }),
    reopen: async (i: unknown) => { log.push(i); return { ok: true as const, value: null } },
  }
}

test('Thầy: mặc định gọn (điểm gần nhất), bấm «Lịch sử bài làm» mới thấy các lượt: thời gian, đáp án, điểm', async () => {
  const hist = [att(2), att(1, { choices: ['A'], correct: false, score: 0, voided_at: '2026-12-15T11:00:00Z' })]
  const ui = render(<ExamResults classId="c" sessionNo={1} labelOf={{ '1.4': 'Câu 1' }} api={teacherApi(() => raw([itemRaw({ attempt_no: 2, attempts: hist })]), []) as never} />)
  await waitFor(() => assert.match(ui.container.textContent ?? '', /Học viên An — 2\/4 điểm tự chấm/))
  const det = ui.container.querySelector('.cs-exam-history') as HTMLDetailsElement
  assert.equal(det.open, false)                                   // mặc định đóng
  assert.match(ui.getByText(/Lịch sử bài làm \(2 lượt\)/).textContent ?? '', /2 lượt/)
  fireEvent.click(ui.getByText(/Lịch sử bài làm/)); det.open = true
  const t = det.textContent ?? ''
  assert.match(t, /Lượt 2 · nộp .* · chọn: Phương án B · Đúng 2\/2 · đang hiệu lực/)
  assert.match(t, /Lượt 1 · nộp .* · chọn: Phương án A · Chưa đúng 0\/2 · đã mở lại/)
})

test('Thầy «Mở lại» → kết quả cũ GIỮ NGUYÊN (hiện «đã mở lại — chờ làm lại»), hết nút Mở lại, lịch sử còn', async () => {
  let reopened = false; const log: unknown[] = []
  const rows = () => raw(reopened
    ? [itemRaw({ reopened: true, attempts: [att(1, { voided_at: '2026-12-15T11:00:00Z' })] })]
    : [itemRaw()], reopened ? { total: 0, max_total: 0 } : {})
  const api = { fetch: async () => ({ ok: true as const, value: toExamResults(rows()) }), reopen: async (i: unknown) => { log.push(i); reopened = true; return { ok: true as const, value: null } } }
  const ui = render(<ExamResults classId="c" sessionNo={1} labelOf={{ '1.4': 'Câu 1' }} api={api as never} />)
  await waitFor(() => assert.ok(ui.getByText('Mở lại')))
  fireEvent.click(ui.getByText('Mở lại'))
  await waitFor(() => assert.match(ui.container.textContent ?? '', /đã mở lại — chờ làm lại \(lượt trước 2\/2\)/))
  assert.equal(ui.queryByText('Mở lại'), null)
  assert.match(ui.container.textContent ?? '', /Lịch sử bài làm \(1 lượt\)/)
  assert.deepEqual(log, [{ learnerId: 'u1', classId: 'c', sessionNo: 1, checkpointId: '1.4' }])
})

test('Giao diện học sinh KHÔNG có lịch sử / điểm của người khác: ExamQuestion không nhận dữ liệu lịch sử', () => {
  const ui = render(<ExamQuestion cpId="c1" quiz={Q().quiz!} points={2} saved={item()} onAnswer={async () => ok(item())} onReconcile={noop} />)
  assert.equal(ui.container.querySelector('details'), null)
  assert.doesNotMatch(ui.container.textContent ?? '', /Lịch sử|Lượt \d/)
})
