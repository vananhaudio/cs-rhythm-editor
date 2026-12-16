// Hồi quy 16/12: «Chụp ảnh» phải mở CAMERA THẬT (không phải ô chọn tệp) và ghi âm phải đo được tín hiệu.
// Camera/micro THẬT của Mac mini: scripts/nop-bai/kiem-thiet-bi-that.mjs (không chạy trong Node).
import './composer-dom-setup'
import { test, afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { render, cleanup, fireEvent, waitFor } from '@testing-library/react'
import CameraCapture from '../../src/learning-thread/CameraCapture'
import MediaPicker from '../../src/learning-thread/MediaPicker'
import { SILENT_RMS, WAV_RATE, camErrorText, encodeWav, levelOfRms, micErrorText, pickRecorderType, rmsOf } from '../../src/learning-thread/mediaCapture'
void React
afterEach(() => { cleanup(); delete (navigator as unknown as { mediaDevices?: unknown }).mediaDevices })
const setMedia = (gum: () => Promise<unknown>) => Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: gum, enumerateDevices: async () => [] } })
const err = (name: string) => () => Promise.reject(Object.assign(new Error(name), { name }))

test('WAV: tiêu đề RIFF/PCM16 mono đúng, độ dài khớp, mẫu giữ nguyên dấu', () => {
  const ab = encodeWav(new Float32Array([0, 0.5, -0.5, 1, -1]), WAV_RATE); const v = new DataView(ab)
  assert.equal(String.fromCharCode(v.getUint8(0), v.getUint8(1), v.getUint8(2), v.getUint8(3)), 'RIFF')
  assert.equal(String.fromCharCode(v.getUint8(8), v.getUint8(9), v.getUint8(10), v.getUint8(11)), 'WAVE')
  assert.equal(v.getUint16(20, true), 1); assert.equal(v.getUint16(22, true), 1); assert.equal(v.getUint32(24, true), WAV_RATE); assert.equal(v.getUint16(34, true), 16)
  assert.equal(ab.byteLength, 44 + 10); assert.equal(v.getUint32(40, true), 10); assert.equal(v.getUint32(4, true), 36 + 10)
  assert.ok(v.getInt16(46, true) > 16000 && v.getInt16(48, true) < -16000 && v.getInt16(50, true) === 32767 && v.getInt16(52, true) === -32768)
  assert.ok(encodeWav(new Float32Array(WAV_RATE * 300), WAV_RATE).byteLength < 20 * 1024 * 1024, '5 phút WAV 22,05 kHz dưới trần 20 MB')
})
test('mức tín hiệu: RMS đúng, thang dB đơn điệu, im lặng dưới ngưỡng, tiếng thường trên ngưỡng', () => {
  assert.equal(rmsOf(new Float32Array(100)), 0)
  assert.ok(Math.abs(rmsOf(new Float32Array(100).fill(0.5)) - 0.5) < 1e-6)
  assert.equal(levelOfRms(0), 0); assert.ok(levelOfRms(0.01) < levelOfRms(0.1) && levelOfRms(0.1) < levelOfRms(0.5) && levelOfRms(1) === 1)
  assert.ok(0.0032 < SILENT_RMS, 'micro AudioBox không cắm mic (đo thực tế ≈ -50 dB) bị coi là im lặng')
  assert.ok(0.04 > SILENT_RMS, 'tiếng phòng yên tĩnh (≈ -27 dB) KHÔNG bị coi là im lặng')
})
test('lỗi camera/micro: tiếng Việt, chỉ đường sang chọn tệp', () => {
  assert.match(camErrorText({ name: 'NotAllowedError' }), /quyền.*camera.*Chọn ảnh/s)
  assert.match(camErrorText({ name: 'NotFoundError' }), /không có camera.*Chọn ảnh/s)
  assert.match(camErrorText({ name: 'NotReadableError' }), /đang được ứng dụng khác dùng/)
  assert.match(micErrorText({ name: 'NotFoundError' }), /Không tìm thấy micro/)
  assert.equal(pickRecorderType(), undefined)   // Node không có MediaRecorder → không bịa định dạng
})
test('CameraCapture: bị từ chối quyền → báo rõ + Thử lại + Đóng, không chụp được', async () => {
  setMedia(err('NotAllowedError')); let closed = 0
  const r = render(<CameraCapture onUse={() => assert.fail('không được dùng ảnh')} onClose={() => closed++} />)
  await waitFor(() => assert.ok(r.getByTestId('lt-cam-error')))
  assert.match(r.getByTestId('lt-cam-error').textContent ?? '', /quyền/)
  assert.equal(r.queryByTestId('lt-cam-snap'), null)
  fireEvent.click(r.getByTestId('lt-cam-close')); assert.equal(closed, 1)
})
test('CameraCapture: thiết bị không có camera → báo «không có camera»', async () => {
  setMedia(err('NotFoundError'))
  const r = render(<CameraCapture onUse={() => {}} onClose={() => {}} />)
  await waitFor(() => assert.match(r.getByTestId('lt-cam-error').textContent ?? '', /không có camera/))
})
test('CameraCapture: mở camera → có màn xem trước + nút Chụp; đóng thì TẮT camera', async () => {
  let stopped = 0
  const track = { stop: () => { stopped++ }, readyState: 'live', label: 'cam' }
  setMedia(async () => ({ getTracks: () => [track], getVideoTracks: () => [track] }))
  const r = render(<CameraCapture onUse={() => {}} onClose={() => {}} />)
  await waitFor(() => assert.ok(r.getByTestId('lt-cam-snap')))
  assert.ok(r.getByTestId('lt-cam-video'))
  fireEvent.click(r.getByTestId('lt-cam-close')); assert.ok(stopped >= 1, 'camera phải được tắt')
})
test('MediaPicker: «Chụp ảnh» với camera là NÚT mở khung camera (không phải ô chọn tệp); «Chọn ảnh» vẫn là ô chọn tệp', async () => {
  setMedia(async () => ({ getTracks: () => [], getVideoTracks: () => [{ stop() {}, label: 'cam' }] }))
  const r = render(<MediaPicker allow={{ image: true, audio: false }} files={[]} usedSlots={[]} onAdd={() => {}} onRemove={() => {}} />)
  const cam = r.getByTestId('lt-cam'); assert.equal(cam.tagName, 'BUTTON')
  assert.equal((r.getByTestId('lt-pick-img') as HTMLInputElement).type, 'file')
  assert.equal(r.container.querySelector('input[capture]'), null)
  fireEvent.click(cam); await waitFor(() => assert.ok(r.getByTestId('lt-cam-dialog')))
})
test('MediaPicker: không mở được camera bằng trình duyệt (máy không hỗ trợ) → dùng ô chọn tệp camera hệ thống như cũ', () => {
  const r = render(<MediaPicker allow={{ image: true, audio: false }} files={[]} usedSlots={[]} onAdd={() => {}} onRemove={() => {}} />)
  const cam = r.getByTestId('lt-cam') as HTMLInputElement
  assert.equal(cam.tagName, 'INPUT'); assert.equal(cam.getAttribute('capture'), 'environment')
})
void beforeEach
