// MÀN HÌNH TRONG APP trên Android thật/máy ảo: màn thoát, "Mở trên web" không lặp, Back, không mở lại link cũ, không có trình duyệt.
// Cần APK DEBUG đã cài (WebView gỡ lỗi được).  node tests/deeplink/os/android-in-app.mjs [thư-mục-lưu-ảnh]
// Trạng thái xác minh bị ÉP (APK debug) → chỉ chứng minh định tuyến + giao diện, KHÔNG chứng minh xác minh tên miền.
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'

const ADB = process.env.ADB || `${process.env.HOME}/Library/Android/sdk/platform-tools/adb`
const P = 'com.vananhaudio.guitar', HOST = 'class.vananhaudio.com', O = `https://${HOST}`
const SONG = 'mua-thu-cho-em-1a093', SHOTS = process.argv[2]
const adb = (...a) => execFileSync(ADB, a, { encoding: 'utf8', maxBuffer: 64e6 })
const sh = cmd => adb('shell', cmd)
const sleep = ms => new Promise(r => setTimeout(r, ms))
const top = () => /topResumedActivity=.* u0 ([^/ }]+)/.exec(sh('dumpsys activity activities'))?.[1] ?? ''
const gateRuns = () => (adb('logcat', '-d', '-b', 'main,system,events').match(new RegExp(`START u0 .*cmp=${P}/\\.deeplink\\.LinkGateActivity`, 'g')) ?? []).length
const verify = () => sh(`pm set-app-links --package ${P} 1 ${HOST}`)
const home = () => sh('input keyevent KEYCODE_HOME')
const back = () => sh('input keyevent KEYCODE_BACK')
const view = (url, extra = '') => { verify(); sh(`am start -a android.intent.action.VIEW -c android.intent.category.BROWSABLE ${extra} -d '${url}'`) }
const gate = (url, extra = '') => view(url, `-n ${P}/.deeplink.LinkGateActivity ${extra}`)
const launcher = () => sh(`am start -n ${P}/.MainActivity -a android.intent.action.MAIN -c android.intent.category.LAUNCHER`)
const stop = () => { sh(`am force-stop ${P}`) }
const shot = name => { if (SHOTS) writeFileSync(`${SHOTS}/${name}.png`, execFileSync(ADB, ['exec-out', 'screencap', '-p'], { maxBuffer: 64e6 })) }

async function web(expression) {
  const pid = sh(`pidof ${P}`).trim()
  adb('forward', 'tcp:9444', `localabstract:webview_devtools_remote_${pid}`)
  const list = await (await fetch('http://127.0.0.1:9444/json/list')).json()
  const page = list.find(t => t.type === 'page' && t.url.startsWith('https://localhost'))
  const ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j })
  const m = await new Promise(r => { ws.onmessage = e => { const d = JSON.parse(e.data); if (d.id === 1) r(d) }; ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true, userGesture: true } })) })
  ws.close()
  return m.result?.result?.value
}
const state = () => web(`(()=>{const d=document.querySelector('.dl-screen');return {screen:d?d.innerText:null,web:d?.querySelector('a.dl-btn')?.href??null,store:d?.querySelector('a.dl-link')?.href??null,app:(document.getElementById('root')?.innerText||'').trim().length,url:location.href}})()`)
const tap = sel => web(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return false;e.click();return true})()`)
async function until(fn, ms = 25000) { const end = Date.now() + ms; let v; while (Date.now() < end) { try { v = await fn(); if (v) return v } catch { /* WebView chưa sẵn sàng */ } await sleep(1000) } return v }
const screenState = () => until(async () => { const s = await state(); return s?.screen ? s : null })
const normalApp = () => until(async () => { const s = await state(); return s && !s.screen && s.app > 20 ? s : null })

let failed = 0
const check = (name, ok, info = '') => { console.log(`${ok ? 'ĐẠT' : 'LỖI'}  ${name}${ok ? '' : '  ' + JSON.stringify(info)}`); if (!ok) failed++ }

// 1) Link bài hợp lệ, app đang tắt
stop(); home(); view(`${O}/teamlab/song/${SONG}`); await sleep(5000)
let s = await until(async () => { const x = await state(); return x?.screen && !/Đang mở bài hát/.test(x.screen) ? x : null })
check('link bài (app tắt): mở màn bài, có tên bài', !!s?.screen && /Sao chép liên kết/.test(s.screen), s)
shot('1-bai-hat')
back(); s = await normalApp()
check('Back: đóng màn bài, app còn nội dung (không trắng), vẫn ở trong app', !!s && top() === P, { s, top: top() })

// 2) Tải lại webview và mở lại bằng biểu tượng: không tự mở lại link cũ
await web('location.reload(), true'); await sleep(6000); s = await state()
check('tải lại webview: link cũ KHÔNG tự mở lại', !!s && !s.screen && s.app > 20, s)
stop(); launcher(); await sleep(7000); s = await state()
check('tắt hẳn rồi mở bằng biểu tượng: không có màn link', !!s && !s.screen && s.app > 20, s)

// 3) Chưa hỗ trợ (tvaguitar://, app đang chạy) → màn thoát; chỉ ra web khi CHẠM
home(); view('tvaguitar://open/me/chat'); s = await screenState()
check('chưa hỗ trợ: màn thoát + Mở trên web đúng địa chỉ + lối cập nhật', /chưa mở được/.test(s?.screen ?? '') && s.web === `${O}/me/chat` && /play\.google\.com/.test(s.store ?? ''), s)
await sleep(4000); check('không tự chuyển ra web khi chưa chạm', top() === P, top())
shot('2-chua-ho-tro')
sh('pm clear com.android.chrome'); adb('logcat', '-c'); verify(); await tap('.dl-screen a.dl-btn'); await sleep(10000)
check('chạm Mở trên web → ra trình duyệt, ở yên đó', /chrome/.test(top()) && gateRuns() === 0, { top: top(), gate: gateRuns() })

// 4) Ca dễ LẶP nhất: địa chỉ "mở trên web" nằm TRONG bộ lọc của app → hệ điều hành đưa lại cho cổng
stop(); sh('pm clear com.android.chrome'); home(); view('tvaguitar://open/teamlab/song/SaiSlug'); s = await screenState()
check('link hỏng (app tắt): màn thoát, không có nút cập nhật', /không đúng hoặc đã hỏng/.test(s?.screen ?? '') && s.web === `${O}/teamlab/song/SaiSlug` && !s.store, s)
shot('3-link-hong')
adb('logcat', '-c'); verify(); await tap('.dl-screen a.dl-btn'); await sleep(12000)
const runs = gateRuns()
check('Mở trên web (địa chỉ thuộc bộ lọc): kết thúc ở trình duyệt, cổng chạy tối đa 1 lần → KHÔNG LẶP', /chrome/.test(top()) && runs <= 1, { top: top(), runs })
console.log(`      (lần này hệ điều hành đưa lại cho cổng ${runs} lần)`)
launcher(); await sleep(4000); s = await state()
check('quay lại app: còn màn thoát hoặc app thường, không trắng', !!s && (!!s.screen || s.app > 20), s)
await tap('.dl-screen .dl-close'); s = await normalApp()
check('Đóng → về app, không trắng', !!s, s)

// 5) Hệ thống phát lại link cũ (mở từ ứng dụng gần đây)
for (const [label, running] of [['app tắt', false], ['app chạy', true]]) {
  stop(); if (running) { launcher(); await sleep(6000) } home()
  gate(`${O}/teamlab/song/${SONG}`, '-f 0x10100000'); await sleep(8000); s = await state()
  check(`phát lại từ "gần đây" (${label}): mở app thường, không mở lại link`, top() === P && !!s && !s.screen && s.app > 20, { top: top(), s })
}

// 6) Địa chỉ không tin cậy gọi thẳng vào cổng → mở app thường, KHÔNG mở trình duyệt
for (const bad of ['https://evil.com/teamlab/song/abc', 'https://class.vananhaudio.com.evil.com/x', 'http://class.vananhaudio.com/me', 'https://class.vananhaudio.com@evil.com/x']) {
  stop(); sh('pm clear com.android.chrome'); home(); adb('logcat', '-c'); gate(bad); await sleep(6000)
  const opened = /cmp=com\.android\.chrome/.test(adb('logcat', '-d', '-b', 'main,system,events'))
  s = await until(state, 8000)
  check(`không tin cậy ${bad}: ở app, không mở trình duyệt`, top() === P && !opened && !!s && !s.screen, { top: top(), opened })
}

// 7) Không có trình duyệt nào → thoát an toàn
try {
  sh('pm disable-user --user 0 com.android.chrome')
  for (const path of [`/teamlab/song/${SONG}?embed=1`, '/teamlab/song/SaiSlug', '/me/chat']) {
    stop(); home(); adb('logcat', '-c'); gate(O + path); await sleep(8000)
    s = await until(state, 8000); const n = gateRuns(); const crash = adb('logcat', '-d', '-b', 'crash').includes(P)
    check(`không có trình duyệt ${path}: mở app thường, không lặp, không văng, không trắng`, top() === P && n === 1 && !crash && !!s && s.app > 20, { top: top(), n, crash, s })
  }
} finally { sh('pm enable com.android.chrome') }

console.log(`Android ${sh('getprop ro.build.version.release').trim()} · ${failed ? failed + ' ca LỖI' : 'tất cả ĐẠT'}`)
process.exit(failed ? 1 : 0)
