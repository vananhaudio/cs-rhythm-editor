// SUBMISSION_MEDIA_V1 (đợt 2) — phía giao diện: luật giới hạn, đường dẫn tệp, tương thích accepts, hiển thị tệp cho Thầy/học sinh.
// Nộp thật / quyền / chống trùng ở máy chủ: scripts/test-submission-media-db.sh. Camera/micro/tải lên trình duyệt thật: scripts/nop-bai/kiem-dot2.mjs.
import './composer-dom-setup'
import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { render, cleanup, fireEvent } from '@testing-library/react'
import type { CheckpointSection } from '../../src/lesson/lessonTypes'
import { checkpointProblems, submitModes } from '../../src/lesson/checkpoint'
import { MAX_AUDIO_BYTES, MAX_AUDIO_MS, MAX_IMAGES, checkPick, filesPayload, fitEdge, freeSlot, isAlreadyUploaded, kindOfMime, mediaKindsOf, normalizeMime, pathOf, summaryLine, type DraftFile } from '../../src/learning-thread/mediaModel'
import { toAttachment } from '../../src/learning-thread/mediaApi'
import { Attachments } from '../../src/learning-thread/ThreadView'
import MediaPicker from '../../src/learning-thread/MediaPicker'
import { ltErrorText } from '../../src/learning-thread/ltModel'
void React
afterEach(() => cleanup())

const ALL = { image: true, audio: true }
const df = (kind: 'image' | 'audio', slot: number, over: Partial<DraftFile> = {}): DraftFile => ({
  id: `f${slot}`, kind, blob: new Blob(['x']), mime: kind === 'image' ? 'image/jpeg' : 'audio/mp4', ext: kind === 'image' ? 'jpg' : 'm4a', size: 1000, name: 'x',
  durationMs: kind === 'audio' ? 61000 : null, width: kind === 'image' ? 1500 : null, height: kind === 'image' ? 2000 : null, slot, uploaded: false, previewUrl: 'blob:x', ...over,
})
const CP = (over: Partial<CheckpointSection> = {}): CheckpointSection => ({ kind: 'checkpoint', id: 'M.1', title: 'Nộp ảnh', required: true, accepts: ['text', 'image', 'audio'], ...over })

test('mime: bỏ ;codecs, suy từ đuôi khi trình duyệt không khai', () => {
  assert.equal(normalizeMime('audio/webm;codecs=opus'), 'audio/webm')
  assert.equal(normalizeMime('', 'bai.M4A'), 'audio/mp4')
  assert.equal(normalizeMime('application/octet-stream', 'a.mp3'), 'audio/mpeg')
  assert.equal(kindOfMime('image/png'), 'image'); assert.equal(kindOfMime('audio/ogg'), 'audio'); assert.equal(kindOfMime('video/mp4'), null)
  assert.deepEqual(mediaKindsOf(['text', 'image']), { image: true, audio: false })
  assert.deepEqual(mediaKindsOf(undefined), { image: false, audio: false })
})

test('giới hạn: tối đa 5 ảnh · ảnh ≤ 10 MB · âm thanh ≤ 20 MB và ≤ 5 phút · đúng loại bài nhận', () => {
  const five = Array.from({ length: MAX_IMAGES }, (_, i) => df('image', i))
  assert.equal(checkPick({ mime: 'image/jpeg', size: 5000 }, five.slice(0, 4), ALL), null)
  assert.match(checkPick({ mime: 'image/jpeg', size: 5000 }, five, ALL)!, /tối đa 5 ảnh/)
  assert.match(checkPick({ mime: 'image/jpeg', size: 10 * 1048576 + 1 }, [], ALL)!, /10 MB/)
  assert.match(checkPick({ mime: 'audio/mp4', size: MAX_AUDIO_BYTES + 1 }, [], ALL)!, /20 MB/)
  assert.match(checkPick({ mime: 'audio/mp4', size: 1000, durationMs: MAX_AUDIO_MS + 5000 }, [], ALL)!, /5 phút/)
  assert.equal(checkPick({ mime: 'audio/mp4', size: 1000, durationMs: MAX_AUDIO_MS }, [], ALL), null)
  assert.match(checkPick({ mime: 'image/jpeg', size: 10 }, [], { image: false, audio: true })!, /không nhận ảnh/)
  assert.match(checkPick({ mime: 'audio/mp4', size: 10 }, [], { image: true, audio: false })!, /không nhận âm thanh/)
  assert.match(checkPick({ mime: 'video/mp4', size: 10 }, [], ALL)!, /chưa hỗ trợ/)
  assert.match(checkPick({ mime: 'image/png', size: 0 }, [], ALL)!, /rỗng/)
})

test('tên tệp trong kho: slot trống thấp nhất, đường dẫn {uid}/{request}/{slot}.{đuôi}, ảnh xếp trước âm thanh', () => {
  assert.equal(freeSlot([0, 1, 3]), 2); assert.equal(freeSlot([]), 0); assert.equal(freeSlot([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]), null)
  assert.equal(pathOf('u1', 'r1', { slot: 3, ext: 'm4a' }), 'u1/r1/3.m4a')
  const p = filesPayload('u1', 'r1', [df('audio', 4), df('image', 1), df('image', 0)])
  assert.deepEqual(p.map(x => x.path), ['u1/r1/1.jpg', 'u1/r1/0.jpg', 'u1/r1/4.m4a'])
  assert.equal(p[2].duration_ms, 61000); assert.equal(p[0].width, 1500)
  assert.equal(filesPayload('u1', 'r1', [df('audio', 0, { durationMs: 999999 })])[0].duration_ms, MAX_AUDIO_MS)   // không bao giờ khai quá trần
  assert.equal(summaryLine([df('image', 0), df('image', 1), df('audio', 2)]), '2 ảnh và 1 bản ghi âm')
  assert.deepEqual(fitEdge(4000, 3000), { w: 2000, h: 1500 }); assert.deepEqual(fitEdge(800, 600), { w: 800, h: 600 })
  assert.equal(isAlreadyUploaded({ message: 'The resource already exists' }), true); assert.equal(isAlreadyUploaded({ statusCode: '409' }), true)
  assert.equal(isAlreadyUploaded({ message: 'Failed to fetch' }), false)
})

test('tương thích: bài nhận ảnh/âm thanh PHẢI kèm text (app cũ + luật cũ của máy chủ); accepts cũ không đổi nghĩa', () => {
  assert.deepEqual(checkpointProblems([CP()]), [])
  assert.match(checkpointProblems([CP({ accepts: ['image'] })]).join('|'), /PHẢI có cả 'text'/)
  assert.match(checkpointProblems([CP({ accepts: ['video_link', 'audio'] })]).join('|'), /PHẢI có cả 'text'/)
  assert.deepEqual(submitModes(CP()), { text: true, video: false, image: true, audio: true, supported: true })
  assert.deepEqual(submitModes(CP({ accepts: ['text', 'video_link'] })), { text: true, video: true, image: false, audio: false, supported: true })
  assert.deepEqual(submitModes(CP({ accepts: undefined })), { text: true, video: true, image: false, audio: false, supported: true })
  assert.equal(submitModes(CP({ accepts: ['image'] })).image, false)   // chưa kèm text → không bật (an toàn)
})

test('lỗi máy chủ → lời tiếng Việt dễ hiểu', () => {
  assert.match(ltErrorText({ message: 'LT_MEDIA_COUNT' }), /5 ảnh/)
  assert.match(ltErrorText({ message: 'LT_MEDIA_DURATION' }), /5 phút/)
  assert.match(ltErrorText({ message: 'LT_MEDIA_NOT_ACCEPTED' }), /không nhận/)
})

test('toAttachment: bỏ dòng hỏng, giữ số liệu', () => {
  assert.equal(toAttachment({ id: 'a' }, null), null)
  const a = toAttachment({ id: 'a', event_id: 'e', kind: 'audio', mime: 'audio/mp4', size_bytes: 10, duration_ms: 5000, position: 2 }, 'http://x')!
  assert.deepEqual([a.kind, a.durationMs, a.url, a.position], ['audio', 5000, 'http://x', 2])
})

test('Attachments: ảnh bấm phóng to + Đóng; âm thanh có trình phát; tệp chưa ký được → báo gọn, không vỡ trang', () => {
  const items = [
    toAttachment({ id: 'i1', event_id: 'e', kind: 'image', mime: 'image/jpeg', size_bytes: 1, position: 0 }, 'http://x/1.jpg')!,
    toAttachment({ id: 'i2', event_id: 'e', kind: 'image', mime: 'image/jpeg', size_bytes: 1, position: 1 }, null)!,
    toAttachment({ id: 'a1', event_id: 'e', kind: 'audio', mime: 'audio/mp4', size_bytes: 1, position: 2, duration_ms: 65000 }, 'http://x/a.m4a')!,
  ]
  const { container, getByLabelText, queryByRole, getByText } = render(<Attachments items={items} />)
  assert.equal(container.querySelectorAll('audio').length, 1)
  assert.ok(getByText(/Ảnh 2: chưa tải được/))
  fireEvent.click(getByLabelText('Xem ảnh 1 to hơn'))
  assert.ok(queryByRole('dialog'))
  fireEvent.click(getByText('Đóng'))
  assert.equal(queryByRole('dialog'), null)
  assert.equal(render(<Attachments items={[]} />).container.innerHTML, '')
})

test('MediaPicker: chỉ hiện nút theo loại bài nhận; thay/xoá/nghe lại; hết 5 ảnh thì khoá nút thêm ảnh', () => {
  const removed: string[] = []
  const imgs = Array.from({ length: 5 }, (_, i) => df('image', i, { uploaded: i === 0 }))
  const r = render(<MediaPicker allow={ALL} files={[...imgs, df('audio', 5)]} usedSlots={[0, 1, 2, 3, 4, 5]} onAdd={() => {}} onRemove={f => removed.push(f.id)} />)
  assert.ok(r.getByText(/Chụp ảnh/)); assert.ok(r.getByText(/Chọn tệp âm thanh|Đổi tệp âm thanh/))
  assert.equal((r.getByTestId('lt-cam') as HTMLInputElement).disabled, true)         // đủ 5 ảnh
  assert.equal((r.getByTestId('lt-pick-img') as HTMLInputElement).disabled, true)
  assert.equal(r.container.querySelectorAll('audio').length, 1)                      // nghe lại được
  assert.ok(r.getByText(/đã tải lên/))                                               // tệp đã lên kho được ghi nhận (retry không tải lại)
  fireEvent.click(r.getByLabelText('Xoá ảnh 2')); fireEvent.click(r.getByLabelText('Xoá bản ghi âm'))
  assert.deepEqual(removed, ['f1', 'f5'])
  cleanup()
  const only = render(<MediaPicker allow={{ image: true, audio: false }} files={[]} usedSlots={[]} onAdd={() => {}} onRemove={() => {}} />)
  assert.equal(only.queryByTestId('lt-pick-audio'), null); assert.equal(only.queryByTestId('lt-rec'), null); assert.ok(only.getByTestId('lt-cam'))
})
