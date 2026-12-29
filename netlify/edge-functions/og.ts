// ── Netlify Edge Function: Universal OG — thẻ chia sẻ cho MỌI URL của Class ──
// SPA: crawler Zalo/Facebook/iMessage chỉ đọc HTML thô. Hàm chạy ở CDN trên mọi trang HTML:
//   URL → registry (netlify/og/registry.ts) → resource adapter → ShareMeta → renderer → index.html
// Không resource / private / not_found / lỗi / quá giờ → thẻ mặc định Class, og:url vẫn đúng URL.
// SEO: trang Class có <link rel="canonical"> = đúng URL đang phục vụ (renderClassPage). TeamLab dùng chung lõi
// (shareHandler) nhưng truyền renderShareMeta → HTML TeamLab không có canonical.
// Người và crawler nhận CÙNG HTML (không đoán User-Agent); SPA chạy như cũ. Không có danh sách URL ở đây:
// thêm loại resource = thêm adapter; route mới phải được phân loại ở netlify/og/routes.ts (test bắt).
// Header chẩn đoán: x-og-fn.

import type { Ctx } from '../og/adapter.ts'
import { resolveShare } from '../og/registry.ts'
import type { ShareMeta } from '../og/contract.ts'
import { canonicalUrl, renderClassPage } from '../og/render.ts'
import { injectAppPrompt, readPromptConfig } from '../app-prompt/appPrompt.ts'

const SUPA = 'https://wojmdilyflffvdtpovmq.supabase.co'
const ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Indvam1kaWx5ZmxmZnZkdHBvdm1xIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzkyNjk0OTYsImV4cCI6MjA5NDg0NTQ5Nn0.JxlY5iqBTK3q5BYnF1MgY8A5zS3R5okrD8uddsEFavY'
const HEADERS = { apikey: ANON, Authorization: `Bearer ${ANON}`, 'content-type': 'application/json' }
const FETCH_TIMEOUT_MS = 1500
const TOTAL_TIMEOUT_MS = 2500

async function call(path: string, init?: RequestInit): Promise<unknown> {
  const r = await fetch(`${SUPA}${path}`, { ...init, headers: HEADERS, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) })
  if (!r.ok) throw new Error('db-' + r.status)
  return r.json()
}

function withNote(res: Response, note: string, body?: string): Response {
  const h = new Headers(res.headers)
  h.set('x-og-fn', note)
  if (body === undefined) return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h })
  h.set('content-type', 'text/html; charset=utf-8')
  h.delete('content-length')
  return new Response(body, { status: res.status, headers: h })
}

// Facebook (và vài crawler khác) gửi `Range: bytes=0-…` → origin/proxy trả 206 → trước đây bị 'skip' và crawler nhận HTML mặc định.
// Chỉ với route HTML (path không có đuôi file) mới bỏ Range/If-Range để nhận 200 đầy đủ; file tĩnh/media/API giữ nguyên Range.
const hasFileExtension = (pathname: string) => /\.[^/]+$/.test(pathname)
function nextRequest(req: Request): Request | undefined {
  if (req.method !== 'GET' || !req.headers.has('range') || hasFileExtension(new URL(req.url).pathname)) return undefined
  const headers = new Headers(req.headers)
  headers.delete('range')
  headers.delete('if-range')
  return new Request(req, { headers })
}

const env = (key: string) => (globalThis as { Netlify?: { env: { get: (k: string) => string | undefined } } }).Netlify?.env.get(key)
function withAppPrompt(html: string, url: URL): string {
  try { return injectAppPrompt(html, url, readPromptConfig(url, env)) } catch { return html }
}

type Render = (html: string, meta: ShareMeta | null, canonical: string) => string
type EdgeContext = { next: (request?: Request) => Promise<Response> }

export default function handler(req: Request, context: EdgeContext) {
  return shareHandler(req, context, (html, meta, canonical) => renderClassPage(html, meta, preferClassHost(canonical)))
}

// class.vananhaudio.com là tên miền chính thức. timming.* (tên miền nháp, sắp ngừng) phục vụ CÙNG bundle: trang trùng
// nội dung → canonical + og:url về class. Trừ '/' và /me* — hai chỗ nội dung đổi theo host (AppRouter onClass,
// resolveMeRoute isSocialHost) nên không phải bản trùng. TeamLab không qua hàm này.
const CLASS_HOST = 'class.vananhaudio.com'
const DRAFT_HOSTS = ['timming.vananhaudio.com']

export function preferClassHost(canonical: string): string {
  const u = new URL(canonical)
  const p = u.pathname
  if (!DRAFT_HOSTS.includes(u.host) || p === '/' || p === '/me' || p.startsWith('/me/')) return canonical
  u.host = CLASS_HOST
  return u.toString()
}

/** Lõi chung Class + TeamLab; `render` do từng site chọn (Class: + canonical; TeamLab: chỉ thẻ chia sẻ). */
export async function shareHandler(req: Request, context: EdgeContext, render: Render) {
  const forwarded = nextRequest(req)
  const res = forwarded ? await context.next(forwarded) : await context.next()
  const ct = res.headers.get('content-type') || ''
  if (req.method !== 'GET' || res.status !== 200 || !ct.includes('text/html')) return withNote(res, 'skip')

  const url = new URL(req.url)
  let html: string
  try {
    html = await res.text()
  } catch {
    return withNote(res, 'error:read')
  }
  const ctx: Ctx = {
    origin: url.origin,
    get: path => call(path),
    rpc: (fn, body) => call(`/rest/v1/rpc/${fn}`, { method: 'POST', body: JSON.stringify(body) }),
    now: () => Date.now(),
  }
  try {
    const r = await Promise.race([
      resolveShare(url, ctx),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), TOTAL_TIMEOUT_MS)),
    ])
    const page = render(html, r.meta, r.canonicalUrl)
    // Gợi ý mở/tải app (MẶC ĐỊNH TẮT): chỉ cho tài nguyên công khai đã xác định được; lỗi → giữ trang như cũ.
    return withNote(res, r.note, r.meta ? withAppPrompt(page, url) : page)
  } catch (e) {
    // fail closed: thẻ mặc định Class, chỉ sửa og:url về đúng URL được chia sẻ
    const fallback = canonicalUrl(url.origin, url.pathname)
    return withNote(res, 'error:' + (e instanceof Error ? e.message.slice(0, 40) : 'unknown'), render(html, null, fallback))
  }
}

// Mọi trang, trừ site khác được proxy qua _redirects (routes.ts kind 'proxy' — test đối chiếu) và file tĩnh.
export const config = {
  path: '/*',
  excludedPath: [
    '/teamlab', '/teamlab/*', '/azz', '/azz/*', '/khobaigiang', '/khobaigiang/*', '/login', '/login/*',
    '/api', '/api/*', '/_next', '/_next/*', '/privacy', '/privacy/*', '/tvaprivacy', '/tvaprivacy/*', '/phongthu', '/phongthu/*', '/phongthu.html', '/assets/*', '/.well-known/*',
  ],
  onError: 'bypass',
}
