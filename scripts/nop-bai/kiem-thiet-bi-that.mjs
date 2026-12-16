// Kiểm CAMERA + MICRO THẬT của Mac mini (KHÔNG dùng thiết bị giả) trên bản thử: chụp ảnh bằng camera thật, ghi âm bằng micro thật,
// đo tín hiệu trong bản ghi (Chrome + ffmpeg), nghe lại, Thầy nhận ĐÚNG bản ghi học sinh nộp (so SHA-256 + đo lại tín hiệu).
//   node scripts/nop-bai/kiem-thiet-bi-that.mjs http://127.0.0.1:5308/ <thư-mục-ảnh/âm-thanh-kết-quả>
import { writeFileSync, mkdirSync } from 'node:fs'
import { execFileSync, spawn } from 'node:child_process'
import { openChrome } from './cdp.mjs'
const [base, out] = process.argv.slice(2); mkdirSync(out, { recursive: true })
const origin = new URL(base).origin
const c = await openChrome({ out, port: 9361, width: 900, height: 1000, fakeMedia: false, extra: ['--use-fake-ui-for-media-stream'] })
const { ev, wait, until, shot, send } = c
let pass = 0
const ok = (cond, msg) => { if (!cond) { console.log('FAIL:', msg); throw new Error('FAIL: ' + msg) } pass++; console.log('PASS:', msg) }
const note = m => console.log('  ·', m)
const J = JSON.stringify
const CP = `document.getElementById('bai-tra-1.1')`
const lt = `document.querySelector('.lt-compose')`
const clickText = (scope, label) => ev(`(() => { const b = [...(${scope}).querySelectorAll('button')].find(x => x.textContent.includes(${J(label)})); if (!b) return false; b.click(); return true })()`)
const openComposer = async () => { await ev(`${CP}.scrollIntoView()`); await clickText(CP, 'TRẢ BÀI'); await until(`!!${lt}`, 'khung nộp bài') }
const setSelect = (sel, val) => ev(`(() => { const s = document.querySelector(${J(sel)}); const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(s, ${J(val)}); s.dispatchEvent(new Event('change', { bubbles: true })) })()`)
const imgStats = `(() => { const i = document.querySelector('[data-testid=lt-cam-shot]'); const c = document.createElement('canvas'); c.width = 64; c.height = 48; const x = c.getContext('2d'); x.drawImage(i, 0, 0, 64, 48); const d = x.getImageData(0, 0, 64, 48).data; let s = 0, q = 0, n = d.length / 4; for (let k = 0; k < d.length; k += 4) { const l = (d[k] + d[k + 1] + d[k + 2]) / 3; s += l; q += l * l } const m = s / n; return { w: i.naturalWidth, h: i.naturalHeight, mean: Math.round(m), sd: Math.round(Math.sqrt(q / n - m * m)) } })()`
const blobStats = src => `(async () => { const r = await fetch(${src}); const ab = await r.arrayBuffer(); const h = await crypto.subtle.digest('SHA-256', ab); const sha = [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
  let rms = null, dur = null; try { const ctx = new AudioContext(); const buf = await ctx.decodeAudioData(ab.slice(0)); dur = buf.duration; const d = buf.getChannelData(0); let s = 0; for (let i = 0; i < d.length; i++) s += d[i] * d[i]; rms = Math.sqrt(s / d.length) } catch (e) { rms = 'decode-fail ' + e.message }
  let b64 = ''; const u = new Uint8Array(ab); for (let i = 0; i < u.length; i += 32768) b64 += String.fromCharCode.apply(null, u.subarray(i, i + 32768));
  return { size: ab.byteLength, type: r.headers.get('content-type'), sha, rms, dur, b64: btoa(b64) } })()`
const ff = (file) => { const o = execFileSync('ffmpeg', ['-hide_banner', '-i', file, '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) ; return o }
const volume = file => { try { execFileSync('ffmpeg', ['-hide_banner', '-i', file, '-af', 'volumedetect', '-f', 'null', '-'], { stdio: ['ignore', 'pipe', 'pipe'] }) } catch {} ; const r = require_run(file); return r }
function require_run(file) { const r = execFileSync('sh', ['-c', `ffmpeg -hide_banner -i "${file}" -af volumedetect -f null - 2>&1 | grep -E "mean_volume|max_volume|Duration|Audio:" || true`], { encoding: 'utf8' }); return r.trim().replace(/\s+/g, ' ') }

try {
  if (process.env.FORCE_WEBM) { await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { const o = MediaRecorder.isTypeSupported.bind(MediaRecorder); MediaRecorder.isTypeSupported = t => !/mp4/.test(t) && o(t) })()` }); console.log('· CHẾ ĐỘ ÉP WEBM/OPUS (giả lập Chrome Android / máy không ghi được MP4) → phải đổi sang WAV') }
  await send('Browser.grantPermissions', { origin, permissions: ['audioCapture', 'videoCapture'] })
  await c.load(base); await openComposer()

  // ── CAMERA THẬT ──
  console.log('── Camera thật (1080P USB Camera)')
  ok(await ev(`!document.querySelector('input[data-testid=lt-cam]')`), '«Chụp ảnh» KHÔNG còn là ô chọn tệp (tách khỏi «Chọn ảnh»)')
  await ev(`document.querySelector('[data-testid=lt-cam]').click()`)
  await until(`!!document.querySelector('[data-testid=lt-cam-dialog]')`, 'cửa sổ camera')
  await until(`(document.querySelector('[data-testid=lt-cam-video]')?.videoWidth ?? 0) > 0`, 'camera thật phát hình (videoWidth > 0)', 15000)
  const vs = await ev(`(() => { const v = document.querySelector('[data-testid=lt-cam-video]'); return { w: v.videoWidth, h: v.videoHeight, live: v.srcObject?.getVideoTracks()[0]?.readyState, label: v.srcObject?.getVideoTracks()[0]?.label } })()`)
  note(`camera: ${vs.label} · ${vs.w}×${vs.h}`)
  ok(vs.w > 0 && vs.live === 'live', 'màn xem trước trực tiếp từ camera thật đang chạy')
  await wait(1200); await shot('c1-xem-truoc-camera')
  ok(!(await ev(`!!document.querySelector('[data-testid=lt-cam-use]')`)), 'khi xem trước chưa có nút «Dùng ảnh này»; có nút Chụp')
  await ev(`document.querySelector('[data-testid=lt-cam-snap]').click()`)
  await until(`!!document.querySelector('[data-testid=lt-cam-shot]')`, 'ảnh vừa chụp')
  const st = await ev(imgStats); note(`ảnh chụp: ${st.w}×${st.h}, độ sáng TB ${st.mean}, độ lệch chuẩn ${st.sd}`)
  ok(st.w >= 640 && st.sd > 3, 'ảnh chụp là ảnh thật từ camera (đúng kích thước, không phải khung đen/trống)')
  await shot('c2-vua-chup')
  ok(await ev(`!!document.querySelector('[data-testid=lt-cam-retake]') && !!document.querySelector('[data-testid=lt-cam-use]')`), 'sau khi chụp có «Chụp lại» và «Dùng ảnh này»')
  await ev(`document.querySelector('[data-testid=lt-cam-retake]').click()`)
  await until(`getComputedStyle(document.querySelector('[data-testid=lt-cam-video]')).display !== 'none' && !document.querySelector('[data-testid=lt-cam-shot]')`, 'quay lại xem trước')
  ok(true, '«Chụp lại» quay về màn xem trước, camera vẫn chạy')
  await ev(`document.querySelector('[data-testid=lt-cam-snap]').click()`); await until(`!!document.querySelector('[data-testid=lt-cam-shot]')`, 'chụp lần 2')
  await ev(`document.querySelector('[data-testid=lt-cam-use]').click()`)
  await until(`document.querySelectorAll('.lt-media-item.is-image img').length === 1 && !document.querySelector('[data-testid=lt-cam-dialog]')`, 'ảnh vào bài nộp')
  ok(await ev(`document.querySelector('.lt-media-item.is-image img').naturalWidth > 0`), '«Dùng ảnh này» → ảnh chụp vào bài nộp (xem lại được), cửa sổ camera đóng')
  await shot('c3-anh-trong-bai')
  ok(!(await ev(`!!document.querySelector('input[type=file][capture]')`)), 'không có ô chọn tệp «capture» nào bị mở thay camera')
  // «Chọn ảnh» vẫn là chọn tệp
  ok(await ev(`document.querySelector('[data-testid=lt-pick-img]').type === 'file'`), '«Chọn ảnh» là ô chọn tệp như cũ')

  // ── Không có quyền / không có camera ──
  await ev(`(() => { window.__gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); navigator.mediaDevices.getUserMedia = () => Promise.reject(Object.assign(new Error('x'), { name: 'NotAllowedError' })) })()`)   // giả lập người dùng bấm Chặn
  await ev(`document.querySelector('[data-testid=lt-cam]').click()`)
  await until(`!!document.querySelector('[data-testid=lt-cam-error]')`, 'báo lỗi camera bị từ chối')
  const e1 = await ev(`document.querySelector('[data-testid=lt-cam-error]').innerText`); note(e1)
  ok(/quyền|camera/i.test(e1) && /Chọn ảnh/.test(e1), 'từ chối quyền camera → hướng dẫn rõ + chỉ sang «Chọn ảnh»')
  await ev(`document.querySelector('[data-testid=lt-cam-close]').click()`)
  await ev(`(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(Object.assign(new Error('x'), { name: 'NotFoundError' })) })()`)
  await ev(`document.querySelector('[data-testid=lt-cam]').click()`); await until(`!!document.querySelector('[data-testid=lt-cam-error]')`, 'báo không có camera')
  ok(/không có camera/i.test(await ev(`document.querySelector('[data-testid=lt-cam-error]').innerText`)), 'thiết bị không có camera → báo «không có camera» + «Chọn ảnh»')
  await shot('c4-khong-co-camera')
  await ev(`document.querySelector('[data-testid=lt-cam-close]').click()`)
  ok(c.errors.length === 0, 'camera: không lỗi JavaScript')
  await c.load(base)   // sạch quyền/giả lập
  await send('Browser.grantPermissions', { origin, permissions: ['audioCapture', 'videoCapture'] })
  await c.load(base); await openComposer()

  // ── MICRO THẬT ──
  console.log('── Micro thật')
  await ev(`document.querySelector('[data-testid=lt-rec]').click()`)     // lần đầu để cấp quyền → có nhãn micro
  await until(`!!document.querySelector('[data-testid=lt-rec-stop]')`, 'ghi âm bằng micro mặc định')
  await wait(3200)
  const quietDefault = await ev(`!!document.querySelector('[data-testid=lt-quiet]')`)
  const lvDef = await ev(`document.querySelector('[data-testid=lt-meter]').dataset.level`)
  note(`micro mặc định: ${await ev(`document.querySelector('.lt-rec-mic').innerText`)} · mức đo ${lvDef} · cảnh báo «chưa nghe thấy tiếng»: ${quietDefault}`)
  await ev(`document.querySelector('[data-testid=lt-rec-stop]').click()`)
  await until(`document.querySelectorAll('.lt-media-item.is-audio audio').length === 1`, 'bản ghi mặc định')
  const silentShown = await ev(`!!document.querySelector('[data-testid=lt-silent]')`)
  note(`bản ghi bằng micro mặc định: báo im lặng = ${silentShown}`)
  await shot('m1-mac-dinh')
  const mics = await ev(`[...document.querySelectorAll('[data-testid=lt-mic] option')].map(o => [o.value, o.textContent])`)
  note('danh sách micro: ' + mics.map(m => m[1]).join(' | '))
  ok(mics.length >= 3, 'có ô chọn micro (Mac mini có nhiều micro: AudioBox, camera USB, Zoom…)')
  const cam = mics.find(m => /USB Camera/i.test(m[1]))
  ok(!!cam, 'thấy micro của camera USB (thiết bị thật có tín hiệu)')

  // ghi bằng micro thật có tín hiệu, đồng thời phát tiếng ra loa để mic nghe
  await setSelect('[data-testid=lt-mic]', cam[0])
  await ev(`document.querySelector('[data-testid=lt-rec]').click()`)
  await until(`!!document.querySelector('[data-testid=lt-rec-stop]')`, 'ghi âm micro camera')
  // phát giọng đọc ra loa của máy trong lúc ghi (không chặn), đồng thời đo thanh mức
  const talk = spawn('sh', ['-c', 'for i in 1 2; do say -a 78 -v Linh "Em chào Thầy, đây là bài đệm hát của em" 2>/dev/null || say -a 78 "hello teacher this is my practice"; done'], { stdio: 'ignore' })
  let maxLevel = 0
  for (let i = 0; i < 40; i++) { maxLevel = Math.max(maxLevel, Number(await ev(`document.querySelector('[data-testid=lt-meter]').dataset.level`))); await wait(100) }
  talk.kill()
  const micName = await ev(`document.querySelector('.lt-rec-mic').innerText`)
  await shot('m2-dang-ghi')
  note(`${micName} · mức tín hiệu cao nhất trên thanh đo: ${maxLevel}`)
  ok(/USB Camera/i.test(micName), 'giao diện nói rõ đang thu bằng micro nào')
  ok(maxLevel > 0.15, `thanh đo mức âm thanh NHÚC NHÍCH theo tín hiệu thật (cao nhất ${maxLevel})`)
  await ev(`document.querySelector('[data-testid=lt-rec-stop]').click()`)
  await until(`document.querySelectorAll('.lt-media-item.is-audio audio').length === 1 && !document.querySelector('[data-testid=lt-rec-stop]')`, 'bản ghi xuất hiện', 15000)
  ok(!(await ev(`!!document.querySelector('[data-testid=lt-silent]')`)), 'bản ghi có tiếng → KHÔNG hiện cảnh báo im lặng')
  const s1 = await ev(blobStats(`document.querySelector('.lt-media-item.is-audio audio').src`))
  writeFileSync(`${out}/ban-ghi-hoc-sinh.${/wav/.test(s1.type) ? 'wav' : /mp4|m4a/.test(s1.type) ? 'm4a' : 'webm'}`, Buffer.from(s1.b64, 'base64'))
  const file = `${out}/ban-ghi-hoc-sinh.${/wav/.test(s1.type) ? 'wav' : /mp4|m4a/.test(s1.type) ? 'm4a' : 'webm'}`
  note(`bản ghi: ${s1.type} · ${s1.size} B · ${s1.dur?.toFixed?.(2)} s · RMS (Chrome giải mã) ${typeof s1.rms === 'number' ? s1.rms.toFixed(4) : s1.rms}`)
  const vol = require_run(file); note('ffmpeg: ' + vol)
  ok(process.env.FORCE_WEBM ? /wav/.test(s1.type) : /mp4/.test(s1.type), `định dạng nộp là ${s1.type} (${process.env.FORCE_WEBM ? 'WebM/Opus đã đổi sang WAV' : 'M4A/AAC'} — phát được trên Chrome, Safari, iPhone, Android)`)
  ok(typeof s1.rms === 'number' && s1.rms > 0.005, `bản ghi CÓ tín hiệu (RMS ${typeof s1.rms === 'number' ? s1.rms.toFixed(4) : '?'} > 0,005)`)
  const mean = Number((/mean_volume: (-?[\d.]+) dB/.exec(vol) ?? [])[1]); const mx = Number((/max_volume: (-?[\d.]+) dB/.exec(vol) ?? [])[1])
  ok(mean > -50 && mx > -30, `ffmpeg độc lập xác nhận có tiếng trong tệp (mean ${mean} dB, max ${mx} dB)`)
  ok(s1.dur > 2, 'thời lượng bản ghi hợp lý (> 2 s)')

  // nghe lại: phát thật
  const play = await ev(`(async () => { const a = document.querySelector('.lt-media-item.is-audio audio'); a.volume = 0.05; await a.play(); await new Promise(r => setTimeout(r, 1300)); const r = { t: a.currentTime, paused: a.paused, err: a.error?.code ?? null, muted: a.muted, vol: a.volume, dur: a.duration }; a.pause(); return r })()`)
  note(`phát lại: currentTime ${play.t.toFixed(2)}s, lỗi ${play.err}, muted ${play.muted}, volume ${play.vol}`)
  ok(play.t > 0.8 && play.err === null && !play.muted, 'bấm phát: trình nghe chạy thật (thời gian tiến, không lỗi, không tắt tiếng)')
  await shot('m3-nghe-lai')

  // ── Nộp rồi Thầy nghe CHÍNH bản ghi đó ──
  console.log('── Nộp → Thầy nghe')
  await ev(`(() => { const t = document.querySelector('.lt-compose textarea'); const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; set.call(t, 'Em gửi bản ghi'); t.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  await clickText(lt, 'Gửi bài'); await until(`!document.querySelector('.lt-compose')`, 'gửi xong')
  await ev(`document.querySelector('[data-testid=role-teacher]').click()`); await wait(500)
  await until(`!!document.querySelector('[data-testid=open-thread]')`, 'hàng đợi'); await ev(`document.querySelector('[data-testid=open-thread]').click()`)
  await until(`document.querySelectorAll('.lt-att audio').length === 1`, 'Thầy thấy trình nghe')
  const s2 = await ev(blobStats(`document.querySelector('.lt-att audio').src`))
  note(`Thầy nhận: ${s2.type || '(blob)'} · ${s2.size} B · SHA ${s2.sha.slice(0, 16)}… · RMS ${typeof s2.rms === 'number' ? s2.rms.toFixed(4) : s2.rms}`)
  ok(s2.sha === s1.sha && s2.size === s1.size, 'Thầy nhận ĐÚNG từng byte bản ghi học sinh đã nghe lại (SHA-256 trùng)')
  ok(typeof s2.rms === 'number' && Math.abs(s2.rms - s1.rms) < 1e-6 && s2.rms > 0.005, `phía Thầy giải mã ra cùng tín hiệu (RMS ${s2.rms?.toFixed?.(4)})`)
  const play2 = await ev(`(async () => { const a = document.querySelector('.lt-att audio'); a.volume = 0.05; await a.play(); await new Promise(r => setTimeout(r, 1300)); const r = { t: a.currentTime, err: a.error?.code ?? null }; a.pause(); return r })()`)
  ok(play2.t > 0.8 && play2.err === null, 'Thầy bấm phát: chạy thật')
  await shot('m4-thay-nghe')
  ok(c.errors.length === 0, `không lỗi JavaScript (${c.errors.length})`)
  console.log(`\nTẤT CẢ ĐẠT — ${pass} kiểm (thiết bị thật)`)
} catch (e) {
  console.log('LỖI:', e.message, '\nJS errors:', c.errors.slice(0, 3)); await shot('LOI').catch(() => {}); console.log(await ev(`document.body.innerText.slice(0, 700)`).catch(() => '')); c.close(); process.exit(1)
}
c.close()
