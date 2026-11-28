import test from 'node:test'
import assert from 'node:assert/strict'
import { averageGradient, composite, pickTone, type Rgba } from '../../src/native/statusBarTone.ts'

const rgb = (hex: string): [number, number, number] => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]
const both = (hex: string) => [rgb(hex), rgb(hex)]

test('nền sáng của app → chữ tối', () => {
  for (const c of ['#FFFFFF', '#F2F2F7', '#F0F2F5', '#F2EEE7']) assert.equal(pickTone(both(c)), 'dark-text', c)
})
test('nền tối do thiết kế (Hợp âm, Tap Nhịp, BMS, luyện tập, GuitarBoard) → chữ sáng', () => {
  for (const c of ['#030B15', '#0D0F14', '#141720', '#131823', '#0A0A0F', '#14532D', '#4338CA', '#000000']) assert.equal(pickTone(both(c)), 'light-text', c)
})
test('hai phía khác nhau → chọn màu có phía xấu nhất đỡ hơn', () => {
  assert.equal(pickTone([rgb('#FFFFFF'), rgb('#E0E0E0')]), 'dark-text')
  assert.equal(pickTone([rgb('#101010'), rgb('#4338CA')]), 'light-text')
})
test('không có mẫu → chữ tối (nền mặc định trắng)', () => assert.equal(pickTone([]), 'dark-text'))
test('lớp phủ mờ trên nền trắng vẫn là nền sáng; phủ đậm thành nền tối', () => {
  const white: Rgba = [255, 255, 255, 1]
  assert.equal(pickTone([composite([[0, 0, 0, 0.28], white])]), 'dark-text')
  assert.equal(pickTone([composite([[0, 0, 0, 0.8], white])]), 'light-text')
})
test('lớp trên đục che hẳn lớp dưới; trong suốt hoàn toàn → trắng', () => {
  assert.deepEqual(composite([[10, 20, 30, 1], [255, 0, 0, 1]]), [10, 20, 30])
  assert.deepEqual(composite([[0, 0, 0, 0]]), [255, 255, 255])
})
test('gradient: lấy trung bình các điểm màu; không phải gradient → bỏ qua', () => {
  const parse = (c: string): Rgba | null => { const m = c.match(/[\d.]+/g)?.map(Number); return m ? [m[0], m[1], m[2], m[3] ?? 1] : null }
  assert.deepEqual(averageGradient('linear-gradient(135deg, rgb(0, 0, 0) 0%, rgb(100, 50, 200) 100%)', parse), [50, 25, 100, 1])
  assert.equal(averageGradient('url("a.png")', parse), null)
  assert.equal(averageGradient('none', parse), null)
})
