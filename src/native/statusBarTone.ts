// Chọn màu chữ thanh trạng thái theo NỀN THỰC TẾ nằm sau nó — phần luật thuần (không DOM, không plugin).
export type Rgba = [number, number, number, number]   // r,g,b: 0–255 · a: 0–1
/** 'dark-text' = chữ/biểu tượng TỐI (nền sáng) · 'light-text' = chữ/biểu tượng SÁNG (nền tối) */
export type Tone = 'dark-text' | 'light-text'

/** Chồng các lớp nền theo thứ tự TRÊN → DƯỚI; phần còn trong suốt coi như nền trắng của cửa sổ. */
export function composite(layers: Rgba[]): [number, number, number] {
  let r = 0, g = 0, b = 0, seen = 0
  for (const [lr, lg, lb, la] of layers) {
    const w = (1 - seen) * Math.min(1, Math.max(0, la))
    r += lr * w; g += lg * w; b += lb * w; seen += w
    if (seen >= 0.995) break
  }
  const rest = 1 - seen
  return [r + 255 * rest, g + 255 * rest, b + 255 * rest]
}

export function luminance([r, g, b]: [number, number, number]): number {
  const lin = (v: number) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

/**
 * Hệ điều hành chỉ cho MỘT màu chữ cho cả thanh → chọn màu có độ tương phản XẤU NHẤT cao hơn,
 * tính trên mọi điểm lấy mẫu (phía giờ và phía pin).
 */
export function pickTone(points: [number, number, number][]): Tone {
  if (!points.length) return 'dark-text'
  const ls = points.map(luminance)
  const worstBlack = Math.min(...ls.map(l => (l + 0.05) / 0.05))
  const worstWhite = Math.min(...ls.map(l => 1.05 / (l + 0.05)))
  return worstBlack >= worstWhite ? 'dark-text' : 'light-text'
}

/** Lấy các màu trong một chuỗi gradient đã tính (computed style) rồi lấy trung bình. */
export function averageGradient(image: string, parse: (css: string) => Rgba | null): Rgba | null {
  if (!image.includes('gradient(')) return null
  const found = image.match(/(?:rgba?|hsla?|oklch|oklab|lab|lch|color)\([^()]*\)|#[0-9a-fA-F]{3,8}\b/g) ?? []
  const colors = found.map(parse).filter((c): c is Rgba => !!c)
  if (!colors.length) return null
  const sum = colors.reduce<Rgba>((s, c) => [s[0] + c[0], s[1] + c[1], s[2] + c[2], s[3] + c[3]], [0, 0, 0, 0])
  return sum.map(v => v / colors.length) as Rgba
}
