import React from 'react'
import test from 'node:test'
import assert from 'node:assert/strict'
import { renderToStaticMarkup } from 'react-dom/server'
import LinkedText from '../../src/learning-thread/LinkedText'

const html = (text: string) => renderToStaticMarkup(<p><LinkedText text={text} /></p>)

test('link https trong bài trả bấm mở được, dấu câu cuối không dính vào link', () => {
  const out = html('Ảnh phôi: https://drive.google.com/file/d/abc_123/view?usp=sharing.')
  assert.match(out, /href="https:\/\/drive\.google\.com\/file\/d\/abc_123\/view\?usp=sharing"/)
  assert.match(out, /<\/a>\./)
})
test('chỉ https thành link; javascript:, http: và thẻ HTML chỉ là chữ', () => {
  const out = html('javascript:alert(1) http://a.vn <img src=x onerror=alert(1)> data:text/html,x')
  assert.doesNotMatch(out, /<a |<img /)
})
test('dấu nháy không thoát được ra khỏi thuộc tính', () => {
  const out = html('https://a.vn/"onmouseover="alert(1)')
  assert.match(out, /href="https:\/\/a\.vn\/"/)
  assert.doesNotMatch(out, /<a [^>]*onmouseover/)
})
test('chữ thường giữ nguyên', () => {
  assert.equal(html('Em gửi bài ạ'), '<p>Em gửi bài ạ</p>')
})
