// Giữ giá trị MỚI NHẤT của một callback/prop trong ref — để effect "chạy một lần" (lấy focus khi mở, nghe phím Esc…) không phải
// khai báo callback đó ở dependency. Callback inline của nơi gọi đổi danh tính mỗi lần render; nếu để nó ở dependency, effect chạy lại
// và (với hộp thoại) CƯỚP focus về nút Đóng mỗi lần khung cha render lại — trong khung Class Mobile, bàn phím mở/đóng làm khung cha
// render lại ⇒ ô nhập (vd. "Tìm bạn bè") vừa chạm đã mất focus, bàn phím tắt, không gõ được. Một chỗ duy nhất, mọi hộp thoại dùng chung.
import { useLayoutEffect, useRef, type MutableRefObject } from 'react'

export function useLatest<T>(value: T): MutableRefObject<T> {
  const ref = useRef(value)
  useLayoutEffect(() => { ref.current = value })
  return ref
}
