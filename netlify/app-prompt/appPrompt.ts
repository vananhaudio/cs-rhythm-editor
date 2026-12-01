// L7 — GỢI Ý MỞ / TẢI APP TVA Guitar trên web. THÀNH PHẦN DÙNG CHUNG cho toàn bộ TVA Guitar, không riêng TeamLab.
//
// Trang nào được gợi ý: đúng những trang app MỞ ĐƯỢC theo src/deeplink/rules/deeplink-rules.json (cùng bộ phân loại với app).
// Thêm chức năng mới = thêm một dòng route có "since" (phiên bản app đầu tiên mở được nó); ở đây không phải sửa gì.
//
// MẶC ĐỊNH TẮT. Bật riêng từng nền tảng bằng phiên bản ĐÃ CÔNG KHAI THẬT trên kho (biến môi trường Netlify):
//   APP_PROMPT_IOS_RELEASED=1.8.0        (App Store)
//   APP_PROMPT_ANDROID_RELEASED=1.8.0    (Google Play)
// Route chỉ được gợi ý khi phiên bản đã phát hành >= route.since. Thiếu / sai dạng = tắt. Đổi biến cần deploy lại.
// CHỈ trên bản xem trước (…--<site>.netlify.app hoặc localhost): thêm ?app_prompt=ios,android | ios | android | off để thử.
//
// HTML giống nhau cho người và crawler (không đoán User-Agent ở máy chủ); đoán trình duyệt nằm trong script phía trình duyệt.
import { LINK_RULES, classifyLink } from '../../src/deeplink/classifyLink.ts'
import { APP_PROMPT_CLIENT } from './client.ts'

export type Platform = 'ios' | 'android'
/** Phiên bản đã phát hành trên từng kho; null = tắt. '*' chỉ do tham số thử trên preview tạo ra. */
export type PromptConfig = Record<Platform, string | null>
export const ENV_KEYS: Record<Platform, string> = { ios: 'APP_PROMPT_IOS_RELEASED', android: 'APP_PROMPT_ANDROID_RELEASED' }
export const PREVIEW_PARAM = 'app_prompt'
const OFF: PromptConfig = { ios: null, android: null }
const VERSION = /^(\d{1,4})\.(\d{1,4})\.(\d{1,4})$/

export const isPreviewHost = (host: string) => /^[a-z0-9-]+--[a-z0-9-]+\.netlify\.app$/.test(host) || host === 'localhost' || host === '127.0.0.1'

export function atLeast(released: string, since: string): boolean {
  if (released === '*') return true
  const a = VERSION.exec(released), b = VERSION.exec(since)
  if (!a || !b) return false
  for (let i = 1; i <= 3; i++) if (+a[i] !== +b[i]) return +a[i] > +b[i]
  return true
}

export function readPromptConfig(url: URL, env: (key: string) => string | undefined): PromptConfig {
  const preview = isPreviewHost(url.hostname)
  if (!preview && url.hostname !== LINK_RULES.host) return OFF
  if (preview) {
    const forced = url.searchParams.get(PREVIEW_PARAM)
    if (forced !== null) {
      const list = forced.split(',')
      return { ios: list.includes('ios') ? '*' : null, android: list.includes('android') ? '*' : null }
    }
  }
  const read = (p: Platform) => { const v = env(ENV_KEYS[p])?.trim(); return v && VERSION.test(v) ? v : null }
  return { ios: read('ios'), android: read('android') }
}

export interface PromptData {
  path: string
  ios: { open: string; store: string } | null
  android: { open: string; store: string } | null
}

/** null = trang này không gợi ý (app không mở được, bản nhúng, hoặc mọi nền tảng đang tắt). */
export function promptData(url: URL, config: PromptConfig): PromptData | null {
  if (!config.ios && !config.android) return null
  if (url.searchParams.has('classapp')) return null
  // Bản xem trước khác tên miền → phân loại theo cùng đường dẫn trên tên miền chính thức.
  const link = classifyLink(`https://${LINK_RULES.host}${url.pathname}${url.search}`)
  if (link.verdict !== 'open') return null
  const route = LINK_RULES.routes.find(r => r.id === link.route)
  if (!route) return null
  const on = (p: Platform) => { const v = config[p]; return !!v && atLeast(v, route.since) }
  if (!on('ios') && !on('android')) return null
  const path = new URL(link.webUrl).pathname
  const { stores, appScheme, appSchemeHost } = LINK_RULES
  return {
    path,
    ios: on('ios') ? { open: `${appScheme}://${appSchemeHost}${path}`, store: stores.iosUrl } : null,
    // intent://: có app hỗ trợ → mở app; chưa có (kể cả bản cũ chưa nhận scheme) → Google Play. Chỉ chạy khi người dùng chạm.
    android: on('android') ? { open: `intent://${appSchemeHost}${path}#Intent;scheme=${appScheme};package=${stores.androidPackage};S.browser_fallback_url=${encodeURIComponent(stores.androidUrl)};end`, store: stores.androidUrl } : null,
  }
}

// Nhúng JSON vào <script>: thoát '<' (chặn </script>) và hai dấu xuống dòng Unicode.
const LINE_SEPARATORS = new RegExp('[' + String.fromCharCode(0x2028, 0x2029) + ']', 'g')
const jsonForScript = (v: unknown) => JSON.stringify(v).replace(/</g, () => String.fromCharCode(92) + 'u003c')
  .replace(LINE_SEPARATORS, c => String.fromCharCode(92) + 'u' + c.charCodeAt(0).toString(16))

/** Gắn gợi ý vào HTML. Tắt / không áp dụng → trả ĐÚNG chuỗi cũ. */
export function injectAppPrompt(html: string, url: URL, config: PromptConfig): string {
  const data = promptData(url, config)
  if (!data || !/<\/head>/i.test(html) || !/<\/body>/i.test(html)) return html
  let out = html
  if (data.ios) {
    // Smart App Banner của Apple: Safari tự vẽ, tự biết đã cài app hay chưa.
    const banner = `<meta name="apple-itunes-app" content="app-id=${LINK_RULES.stores.iosAppId}, app-argument=https://${LINK_RULES.host}${data.path}">`
    out = out.replace(/<\/head>/i, () => `  ${banner}\n  </head>`)
  }
  const script = `<script data-tva-app-prompt>(${APP_PROMPT_CLIENT})(${jsonForScript(data)})</script>`
  const at = out.toLowerCase().lastIndexOf('</body>')
  return out.slice(0, at) + `  ${script}\n  ` + out.slice(at)
}
