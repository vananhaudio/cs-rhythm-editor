// Danh sách mật khẩu quá dễ đoán — dùng chung cho mọi màn đặt mật khẩu của Class.
const WEAK = new Set(['123456', '1234567', '12345678', '123456789', '1234567890', '111111', '000000', '123123', 'password', 'matkhau', 'abc123'])
export const MIN_PASSWORD = 8
export function passwordProblem(pw: string): string | null {
  if (pw !== pw.trim()) return 'Mật khẩu không được bắt đầu hoặc kết thúc bằng dấu cách.'
  if (pw.length < MIN_PASSWORD) return `Mật khẩu cần ít nhất ${MIN_PASSWORD} ký tự.`
  if (WEAK.has(pw.toLowerCase()) || /^(.)\1+$/.test(pw)) return 'Mật khẩu này quá dễ đoán, hãy chọn mật khẩu khác.'
  return null
}
