// PHÂN LOẠI URL của cổng Deep Linking — THUẦN, dùng cho toàn bộ TVA Guitar (không riêng TeamLab).
// LUẬT nằm ở MỘT chỗ: rules/deeplink-rules.json (app đọc ở đây; cổng Android đọc CÙNG file đó từ assets).
// THUẬT TOÁN có hai bản: file này và android/…/deeplink/LinkClassifier.java. Sửa một bản phải sửa bản kia;
// cả hai cùng chạy bộ ca tests/deeplink/shared/url-cases.json nên lệch là đỏ.
// Không dùng bộ phân tích URL của nền tảng: WHATWG URL và java.net.URI xử lý khác nhau (dấu "\", đoạn "..", ký tự lạ).
//
//  reject      không phải địa chỉ của hệ TVA Guitar / không đáng tin → KHÔNG BAO GIỜ mở lại
//  embed       trình phát nhúng → app bỏ qua (cổng Android trả về trình duyệt)
//  open        đích app hỗ trợ
//  invalid     đúng khu vực app hỗ trợ nhưng tham số hỏng
//  unsupported đúng máy chủ nhưng bản app này chưa có đích
// webUrl (mọi verdict trừ reject) LUÔN được dựng lại trên tên miền chính thức — không bao giờ là URL tuỳ ý.
import rules from './rules/deeplink-rules.json' with { type: 'json' }

export const LINK_RULES = rules
export type LinkVerdict =
  | { verdict: 'reject' }
  | { verdict: 'embed' | 'unsupported'; webUrl: string }
  | { verdict: 'invalid'; route: string; webUrl: string }
  | { verdict: 'open'; route: string; param: string; webUrl: string }

const REJECT: LinkVerdict = { verdict: 'reject' }
// Cấm ký tự điều khiển (C0, C1), khoảng trắng, \ và hai dấu xuống dòng Unicode (JS và Java coi chúng khác nhau trong regex)
const FORBIDDEN = /[\u0000-\u0020\u007f-\u009f\u2028\u2029\\]/
const SHAPE = /^([A-Za-z][A-Za-z0-9+.-]*):\/\/([^/?#]*)([^?#]*)(\?[^#]*)?(#.*)?$/
const asciiLower = (s: string) => s.replace(/[A-Z]/g, c => c.toLowerCase())
const percentAscii = (s: string) => s.replace(/%([0-7][0-9A-Fa-f])/g, (_, h) => String.fromCharCode(parseInt(h, 16)))

export function classifyLink(raw: unknown): LinkVerdict {
  if (typeof raw !== 'string' || !raw || raw.length > rules.maxLength || FORBIDDEN.test(raw)) return REJECT
  const origin = `https://${rules.host}`
  const schemePrefix = `${rules.appScheme}://${rules.appSchemeHost}/`
  const text = raw.startsWith(schemePrefix) ? `${origin}/${raw.slice(schemePrefix.length)}` : raw
  const m = SHAPE.exec(text)
  if (!m) return REJECT
  const authority = asciiLower(m[2])
  if (asciiLower(m[1]) !== 'https' || (authority !== rules.host && authority !== `${rules.host}:443`)) return REJECT
  const path = m[3] || '/'
  const query = m[4] ?? ''
  // Đoạn "." / ".." (kể cả viết %2e) sẽ bị trình duyệt gộp lại thành đường dẫn khác với đường dẫn đã kiểm.
  if (path.split('/').some(seg => { const d = seg.replace(/%2[Ee]/g, '.'); return d === '.' || d === '..' })) return REJECT
  const webUrl = origin + path + query + (m[5] ?? '')
  if (query.slice(1).split('&').some(pair => percentAscii(pair.split('=')[0]) === rules.embedParam)) return { verdict: 'embed', webUrl }
  const route = rules.routes.find(r => path.startsWith(r.pathPrefix))
  if (!route) return { verdict: 'unsupported', webUrl }
  const param = path.slice(route.pathPrefix.length).replace(/\/$/, '')
  const ok = param.length > 0 && param.length <= route.paramMaxLength && new RegExp(`^(?:${route.paramPattern})$`).test(param)
  return ok ? { verdict: 'open', route: route.id, param, webUrl } : { verdict: 'invalid', route: route.id, webUrl }
}
