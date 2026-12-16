// Học phí trọn khoá của khoá ngắn: class_schedule.price ('396.000đ') → dòng hiển thị + số tiền chuyển khoản.
export function courseFee(price: string | null, sessions: number | null): { fee?: string; feeVnd?: number } {
  const digits = /^\s*(\d{1,3}(?:\.\d{3})+|\d+)\s*đ?\s*$/.exec(price ?? '')?.[1]
  if (!digits) return {}
  const feeVnd = Number(digits.replaceAll('.', ''))
  const label = `${new Intl.NumberFormat('vi-VN').format(feeVnd)}đ/khoá`
  return { fee: sessions ? `${sessions} buổi · ${label}` : label, feeVnd }
}
