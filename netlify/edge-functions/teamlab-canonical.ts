// MBO 05.1 / 05.4 — /teamlab/* được proxy từ site TeamLab; phản hồi ra ngoài mang header `Link: …; rel="canonical"` trỏ sang
// timming.vananhaudio.com (tên miền CHÍNH của site Netlify Class). Địa chỉ chính thức của TeamLab là class.vananhaudio.com → thay header này.
// Khu cần đăng nhập (Phòng thu, phòng của Band) thêm noindex. CHỈ sửa header của tài liệu HTML; nội dung và tệp tĩnh giữ nguyên.
// Chưa xác minh được trên Netlify thật (Netlify có thể gắn thêm header sau hàm này) → kiểm trên bản xem trước trước khi phát hành.
const ORIGIN = 'https://class.vananhaudio.com'
const PRIVATE = /^\/teamlab\/(phongthu|band\/[^/]+\/room)(\/|$)/

export function teamlabHeaders(path: string, headers: Headers): Headers {
  const out = new Headers(headers)
  const p = path === '/teamlab' || path === '/teamlab/index.html' ? '/teamlab/' : path
  out.set('link', `<${ORIGIN}${p}>; rel="canonical"`)
  if (PRIVATE.test(path)) out.set('x-robots-tag', 'noindex, nofollow')
  return out
}

export default async function handler(req: Request, context: { next: () => Promise<Response> }) {
  const res = await context.next()
  if (!(res.headers.get('content-type') || '').includes('text/html')) return res
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: teamlabHeaders(new URL(req.url).pathname, res.headers) })
}

export const config = {
  path: ['/teamlab', '/teamlab/*'],
  excludedPath: ['/teamlab/assets/*', '/teamlab/soundfonts/*'],
  onError: 'bypass',
}
