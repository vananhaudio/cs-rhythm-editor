// Nhật ký chẩn đoán KỸ THUẬT trên máy (vòng đệm 80 sự kiện, giữ trong bộ nhớ + sessionStorage). KHÔNG BAO GIỜ ghi nội dung người dùng:
// không lời nhắn, không nội dung tin, không tên, không email, không id đầy đủ — chỉ loại sự kiện, kết quả, bộ đếm và mã băm ngắn của id.
// Không gửi đi đâu cả; người dùng chủ động "Sao chép" ở Tài khoản & cài đặt → gửi cho Thầy khi cần tìm nguyên nhân (vd. thẻ chia sẻ không hiện trên iPhone).
const MAX = 80
const KEY = 'tva-diag-v1'
type Val = string | number | boolean | null
export type DiagEvent = { t: string; k: string; d?: Record<string, Val> }

let buf: DiagEvent[] | null = null
const FORBIDDEN = /^(body|note|text|title|name|email|message|msg|content|quote|summary)$/i

function load(): DiagEvent[] {
  if (buf) return buf
  try { buf = JSON.parse(sessionStorage.getItem(KEY) ?? '[]') as DiagEvent[] } catch { buf = [] }
  return buf
}
function save() { try { sessionStorage.setItem(KEY, JSON.stringify(buf)) } catch { /* bỏ qua */ } }

/** Mã băm ngắn, không đảo ngược được, của một id — đủ để đối chiếu hai sự kiện cùng đối tượng, không lộ id thật. */
export function shortId(id: string | null | undefined): string {
  let h = 5381
  for (const c of String(id ?? '')) h = ((h << 5) + h + c.charCodeAt(0)) >>> 0
  return h.toString(36).padStart(6, '0').slice(-6)
}

/** Ghi một sự kiện. Chỉ nhận giá trị nguyên thủy ngắn; khoá trùng tên "nội dung" bị loại. Không bao giờ ném lỗi. */
export function diag(kind: string, data?: Record<string, Val | undefined>): void {
  try {
    const d: Record<string, Val> = {}
    for (const [k, v] of Object.entries(data ?? {})) {
      if (v === undefined || FORBIDDEN.test(k)) continue
      d[k] = typeof v === 'string' ? v.slice(0, 60) : v
    }
    const b = load()
    b.push({ t: new Date().toISOString().slice(11, 23), k: kind, ...(Object.keys(d).length ? { d } : {}) })
    if (b.length > MAX) b.splice(0, b.length - MAX)
    save()
  } catch { /* chẩn đoán không được làm hỏng app */ }
}

export function diagDump(): string {
  const head = `TVA diag v1 · ${new Date().toISOString()} · ${typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 80) : ''}`
  return [head, ...load().map(e => `${e.t} ${e.k}${e.d ? ' ' + JSON.stringify(e.d) : ''}`)].join('\n')
}
export function diagClear(): void { buf = []; save() }
