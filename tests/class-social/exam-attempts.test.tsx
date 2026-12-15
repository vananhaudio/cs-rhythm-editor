// EXAM_ATTEMPTS_V1 — phía giao diện: quy tắc khối, bộ chuyển dữ liệu, ExamQuestion (làm lại không giới hạn; KHÔNG MẤT/TẠO THỪA LƯỢT vì lỗi kỹ thuật), ExamSummary, ExamResults.
// Chấm điểm/khoá lượt/quyền THẬT ở máy chủ: scripts/test-exam-attempts-db.sh.
import './composer-dom-setup'
import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { render, cleanup, fireEvent, waitFor, act } from '@testing-library/react'
import type { CheckpointSection } from '../../src/lesson/lessonTypes'
import { checkpointProblems, examOf, quizOf, completionProblems } from '../../src/lesson/checkpoint'
import { isUnsure, newRequestId, toExamItem, toExamResults, toExamState, type ExamItem, type Result } from '../../src/classLearning/examApi'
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
const item = (over: Partial<ExamItem> = {}): ExamItem => ({ checkpointId: '1.4', correct: true, score: 2, maxScore: 2, attemptNo: 1, choices: ['B'], answeredAt: '2026-12-15T10:00:00Z', requestId: 'r1', ...over })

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
const mk = (over: Record<string, unknown> = {}) => ({ cpId: 'c1', quiz: Q().quiz!, points: 2, saved: null as ExamItem | null | undefined, onAnswer: async () => ok(item()), onReconcile: noop, ...over })

test('newRequestId: uuid v4 hợp lệ, không trùng (kể cả khi thiếu crypto.randomUUID)', () => {
  const re = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
  assert.match(newRequestId(), re)
  assert.notEqual(newRequestId(), newRequestId())
  const g = globalThis as { crypto?: unknown }; const old = g.crypto
  Object.defineProperty(globalThis, 'crypto', { configurable: true, value: {} })
  try { assert.match(newRequestId(), re) } finally { Object.defineProperty(globalThis, 'crypto', { configurable: true, value: old }) }
})

test('đang tải kết quả từ máy chủ → chưa cho chọn; chưa làm → có «Xác nhận» và nhắc làm lại nhiều lần', () => {
  const a = render(<ExamQuestion {...mk({ saved: undefined })} />)
  assert.match(a.container.textContent ?? '', /Đang tải kết quả/); assert.equal(a.container.querySelectorAll('input').length, 0)
  cleanup()
  const b = render(<ExamQuestion {...mk()} />)
  assert.match(b.container.textContent ?? '', /làm lại nhiều lần\. Điểm là của lượt làm gần nhất \(2 điểm\)/)
  assert.equal((b.getByText('Xác nhận') as HTMLButtonElement).disabled, true)   // chưa chọn gì
  assert.equal(b.queryByText('Hủy'), null)
})

test('chọn → Xác nhận → gửi ĐÚNG MỘT lần (kèm requestId), hiện điểm, khoá lựa chọn, có «Làm lại»; bấm đúp không gửi hai lần', async () => {
  const calls: [string[], string][] = []; let release!: (r: Result<ExamItem>) => void
  const onAnswer = (c: string[], rid: string) => { calls.push([c, rid]); return new Promise<Result<ExamItem>>(res => { release = res }) }
  const ui = render(<ExamQuestion {...mk({ onAnswer })} />)
  pick(ui, 'Phương án B')
  const btn = ui.getByText('Xác nhận') as HTMLButtonElement
  fireEvent.click(btn); fireEvent.click(btn)
  assert.equal(calls.length, 1); assert.deepEqual(calls[0][0], ['B']); assert.match(calls[0][1], /^[0-9a-f-]{36}$/)
  release(ok(item({ requestId: calls[0][1] })))
  await waitFor(() => assert.match(ui.container.textContent ?? '', /Đúng · 2\/2 điểm/))
  assert.equal(ui.queryByText('Xác nhận'), null)
  assert.equal(ui.container.querySelector('fieldset')!.disabled, true)
  assert.ok(ui.getByText('Làm lại'))
  assert.match(ui.container.textContent ?? '', /đã lưu trong tài khoản/)
})

test('đã có kết quả (làm ở máy khác / lần trước): hiện lượt gần nhất, sai thì có gợi ý, và luôn có «Làm lại» (không cần Thầy mở)', () => {
  const ui = render(<ExamQuestion {...mk({ saved: item({ correct: false, score: 0, choices: ['A'], attemptNo: 3 }) })} />)
  assert.match(ui.container.textContent ?? '', /Chưa đúng · 0\/2 điểm \(lượt 3\)/); assert.match(ui.container.textContent ?? '', /Gợi ý/)
  assert.equal((ui.getByLabelText(/Phương án A/) as HTMLInputElement).checked, true)
  assert.equal(ui.container.querySelector('fieldset')!.disabled, true)
  assert.equal(ui.queryByText('Xác nhận'), null); assert.ok(ui.getByText('Làm lại'))
})

test('LÀM LẠI: bấm «Làm lại» → chọn lại được, điểm cũ GIỮ NGUYÊN tới khi lượt mới được lưu; nộp → điểm đổi sang lượt mới; có thể làm tiếp nữa', async () => {
  const rids: string[] = []
  let n = 1
  const onAnswer = async (_c: string[], rid: string) => { rids.push(rid); n++; return ok(item({ correct: n % 2 === 1, score: n % 2 === 1 ? 2 : 0, attemptNo: n, choices: ['A'], requestId: rid })) }
  const ui = render(<ExamQuestion {...mk({ saved: item({ attemptNo: 1 }), onAnswer })} />)
  assert.match(ui.container.textContent ?? '', /Đúng · 2\/2 điểm/)
  fireEvent.click(ui.getByText('Làm lại'))
  assert.equal(ui.container.querySelector('fieldset')!.disabled, false)
  assert.equal((ui.getByLabelText(/Phương án B/) as HTMLInputElement).checked, false)   // lượt mới: chưa chọn gì
  assert.match(ui.container.textContent ?? '', /Điểm hiện tại \(lượt 1\): Đúng · 2\/2 — giữ nguyên/)
  pick(ui, 'Phương án A'); fireEvent.click(ui.getByText('Xác nhận'))
  await waitFor(() => assert.match(ui.container.textContent ?? '', /Chưa đúng · 0\/2 điểm \(lượt 2\)/))
  fireEvent.click(ui.getByText('Làm lại')); pick(ui, 'Phương án A'); fireEvent.click(ui.getByText('Xác nhận'))
  await waitFor(() => assert.match(ui.container.textContent ?? '', /Đúng · 2\/2 điểm \(lượt 3\)/))
  assert.equal(rids.length, 2); assert.notEqual(rids[0], rids[1])              // MỖI lượt một mã riêng
})

test('«Làm lại» rồi «Hủy» → quay về kết quả cũ, không gửi gì', () => {
  let calls = 0
  const ui = render(<ExamQuestion {...mk({ saved: item(), onAnswer: async () => { calls++; return ok(item()) } })} />)
  fireEvent.click(ui.getByText('Làm lại')); pick(ui, 'Phương án A'); fireEvent.click(ui.getByText('Hủy'))
  assert.match(ui.container.textContent ?? '', /Đúng · 2\/2 điểm/); assert.equal(calls, 0)
  assert.equal(ui.container.querySelector('fieldset')!.disabled, true)
})

test('KHÔNG MẤT LƯỢT: gửi đứt mạng nhưng máy chủ ĐÃ nhận (lượt gần nhất mang đúng requestId) → hiện kết quả đã lưu, không bắt làm lại', async () => {
  let sent = ''
  const ui = render(<ExamQuestion {...mk({
    onAnswer: async (_c: string[], rid: string) => { sent = rid; return { ok: false, message: 'Không có kết nối mạng.', unsure: true } },
    onReconcile: async () => item({ requestId: sent }),
  })} />)
  pick(ui, 'Phương án B'); fireEvent.click(ui.getByText('Xác nhận'))
  await waitFor(() => assert.match(ui.container.textContent ?? '', /Đúng · 2\/2 điểm/))
})

test('KHÔNG TẠO THỪA LƯỢT: gửi đứt mạng và máy chủ CHƯA nhận → báo lượt chưa ghi, nộp lại dùng CÙNG requestId', async () => {
  const rids: string[] = []
  const ui = render(<ExamQuestion {...mk({
    onAnswer: async (_c: string[], rid: string) => { rids.push(rid); return rids.length === 1 ? { ok: false, message: 'mạng', unsure: true } as Result<ExamItem> : ok(item({ requestId: rid })) },
    onReconcile: async () => null,
  })} />)
  pick(ui, 'Phương án B'); fireEvent.click(ui.getByText('Xác nhận'))
  await waitFor(() => assert.match(ui.container.textContent ?? '', /CHƯA được ghi/))
  const btn = ui.getByText('Xác nhận') as HTMLButtonElement
  assert.equal(btn.disabled, false)
  fireEvent.click(btn)
  await waitFor(() => assert.match(ui.container.textContent ?? '', /Đúng · 2\/2 điểm/))
  assert.equal(rids.length, 2); assert.equal(rids[0], rids[1])
})

test('KHÔNG MẤT ĐIỂM CŨ: làm lại gặp lỗi mạng, máy chủ chưa nhận (lượt gần nhất vẫn là lượt cũ) → báo điểm cũ vẫn giữ', async () => {
  const ui = render(<ExamQuestion {...mk({
    saved: item({ attemptNo: 1, requestId: 'cu' }),
    onAnswer: async () => ({ ok: false, message: 'mạng', unsure: true }), onReconcile: async () => item({ attemptNo: 1, requestId: 'cu' }),
  })} />)
  fireEvent.click(ui.getByText('Làm lại')); pick(ui, 'Phương án A'); fireEvent.click(ui.getByText('Xác nhận'))
  await waitFor(() => assert.match(ui.container.textContent ?? '', /điểm cũ của bạn vẫn giữ nguyên/))
  assert.match(ui.container.textContent ?? '', /Điểm hiện tại \(lượt 1\): Đúng · 2\/2/)
})

test('không hỏi lại được máy chủ sau lỗi → báo rõ, vẫn cho bấm lại (cùng requestId nên không tính hai lần)', async () => {
  const ui = render(<ExamQuestion {...mk({ onAnswer: async () => ({ ok: false, message: 'mạng', unsure: true }), onReconcile: async () => undefined })} />)
  pick(ui, 'Phương án A'); fireEvent.click(ui.getByText('Xác nhận'))
  await waitFor(() => assert.match(ui.container.textContent ?? '', /không bị tính hai lần/))
  assert.equal((ui.getByText('Xác nhận') as HTMLButtonElement).disabled, false)
})

test('máy chủ từ chối chắc chắn (buổi khoá…) → hiện lý do, không đối chiếu, lựa chọn còn nguyên', async () => {
  let reconciled = 0
  const ui = render(<ExamQuestion {...mk({ onAnswer: async () => ({ ok: false, message: 'Buổi này chưa mở.' }), onReconcile: async () => { reconciled++; return null } })} />)
  pick(ui, 'Phương án B'); fireEvent.click(ui.getByText('Xác nhận'))
  await waitFor(() => assert.match(ui.container.textContent ?? '', /Buổi này chưa mở/))
  assert.equal(reconciled, 0); assert.equal((ui.getByLabelText(/Phương án B/) as HTMLInputElement).checked, true)
})

test('đề có âm thanh mà âm thanh KHÔNG tải được → không cho Xác nhận; tải lại được thì mở khoá; áp dụng cả khi LÀM LẠI', async () => {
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
    const ui = render(<ExamQuestion {...mk({ quiz })} />)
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
    // làm lại: âm thanh được kiểm lại
    cleanup(); listeners.length = 0
    const again = render(<ExamQuestion {...mk({ quiz, saved: item() })} />)
    assert.equal(listeners.length, 0)                                      // đang xem kết quả → không tải âm thanh
    fireEvent.click(again.getByText('Làm lại'))
    await waitFor(() => assert.ok(listeners.length >= 1))                  // vào lượt mới → kiểm âm thanh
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

const att = (no: number, over: Record<string, unknown> = {}) => ({ attempt_no: no, choices: ['B'], correct: true, score: 2, max_score: 2, answered_at: '2026-12-15T10:00:00Z', ...over })
const raw = (items: unknown[], over: Record<string, unknown> = {}) => [{ learner_id: 'u1', name: 'Học viên An', total: 2, max_total: 4, items, ...over }]
const itemRaw = (over: Record<string, unknown> = {}) => ({ checkpoint_id: '1.4', correct: true, score: 2, max_score: 2, attempt_no: 1, answered_at: '2026-12-15T10:00:00Z',
  options: [{ id: 'A', text: 'Phương án A' }, { id: 'B', text: 'Phương án B' }], attempts: [att(1)], ...over })

test('bộ chuyển lịch sử: mọi lượt, đáp án, nhãn lựa chọn; bỏ rác', () => {
  const rs = toExamResults(raw([itemRaw({ attempt_no: 2, attempts: [att(2), att(1, { choices: ['A'], correct: false, score: 0 }), null, 5] })]))
  const it = rs[0].items[0]
  assert.equal(it.attempts.length, 2); assert.equal(it.attemptNo, 2)
  assert.deepEqual(it.attempts.map(a => [a.attemptNo, a.choices, a.correct]), [[2, ['B'], true], [1, ['A'], false]])
  assert.deepEqual(it.options.map(o => o.text), ['Phương án A', 'Phương án B'])
  assert.equal(toExamState({ items: [{ checkpoint_id: '1.4', request_id: 'abc', attempt_no: 2, score: 2, max_score: 2, correct: true }] }).items[0].requestId, 'abc')
})

const api = (rows: () => unknown[]) => ({ fetch: async () => ({ ok: true as const, value: toExamResults(rows()) }) })

test('Thầy: mặc định gọn (điểm lượt gần nhất), bấm «Lịch sử bài làm» mới thấy mọi lượt: thời gian, đáp án, điểm; KHÔNG có nút «Mở lại»', async () => {
  const hist = [att(3, { choices: ['A'], correct: false, score: 0 }), att(2), att(1, { choices: ['A'], correct: false, score: 0 })]
  const ui = render(<ExamResults classId="c" sessionNo={1} labelOf={{ '1.4': 'Câu 1' }} api={api(() => raw([itemRaw({ attempt_no: 3, score: 0, correct: false, attempts: hist })], { total: 0 })) as never} />)
  await waitFor(() => assert.match(ui.container.textContent ?? '', /Học viên An — 0\/4 điểm tự chấm \(lượt gần nhất\)/))
  assert.match(ui.container.textContent ?? '', /Câu 1: 0\/2 · lượt 3/)
  const det = ui.container.querySelector('.cs-exam-history') as HTMLDetailsElement
  assert.equal(det.open, false)                                   // mặc định đóng
  assert.match(ui.getByText(/Lịch sử bài làm \(3 lượt\)/).textContent ?? '', /3 lượt/)
  det.open = true
  const t = det.textContent ?? ''
  assert.match(t, /Lượt 3 · nộp .* · chọn: Phương án A · Chưa đúng 0\/2 · gần nhất/)
  assert.match(t, /Lượt 2 · nộp .* · chọn: Phương án B · Đúng 2\/2/)
  assert.match(t, /Lượt 1 · nộp .* · chọn: Phương án A · Chưa đúng 0\/2/)
  assert.equal(ui.queryByText('Mở lại'), null)
})

test('Giao diện học sinh KHÔNG có lịch sử của người khác: ExamQuestion không có thẻ lịch sử / điểm cả lớp', () => {
  const ui = render(<ExamQuestion {...mk({ saved: item() })} />)
  assert.equal(ui.container.querySelector('details'), null)
  assert.doesNotMatch(ui.container.textContent ?? '', /Lịch sử|cả lớp/)
})
