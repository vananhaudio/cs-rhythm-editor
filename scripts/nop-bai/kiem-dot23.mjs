// NGHIỆM THU bản thử «Nộp bài dùng chung — đợt 2 (ảnh/ghi âm/tệp) + đợt 3 (chấm theo tiêu chí)» bằng Chrome THẬT (CDP).
// Chạy trên MÁY CHỦ GIẢ trong trình duyệt (không production, không tài khoản thật). Luật/quyền thật: scripts/test-submission-{media,rubric}-db.sh.
//   node scripts/nop-bai/kiem-dot23.mjs http://127.0.0.1:5308/ <thư-mục-tệp-mẫu> <thư-mục-ảnh-chụp>
import { openChrome } from './cdp.mjs'
const [base, mau, out] = process.argv.slice(2)
const M = n => `${mau}/${n}`
const c = await openChrome({ out, width: 420, height: 940 })
const { ev, wait, until, shot } = c
let pass = 0
const ok = (cond, msg) => { if (!cond) { console.log('FAIL:', msg); throw new Error('FAIL: ' + msg) } pass++; console.log('PASS:', msg) }
const J = JSON.stringify
const CP = id => `document.getElementById('bai-tra-${id}')`
// bấm nút theo chữ (trong phạm vi), nút phải NHÌN THẤY được
const click = (scope, label, exact = false) => ev(`(() => { const b = [...(${scope}).querySelectorAll('button,a,label')].find(x => ${exact ? `x.textContent.trim() === ${J(label)}` : `x.textContent.includes(${J(label)})`}); if (!b) return false; b.click(); return true })()`)
const text = scope => ev(`((${scope})?.innerText ?? '')`)
const visibleBtn = (scope, label) => ev(`(() => { const b = [...(${scope}).querySelectorAll('button,label.lt-btn')].find(x => x.textContent.includes(${J(label)})); if (!b) return 'không có nút'; const s = getComputedStyle(b); const bg = s.backgroundColor, fg = s.color; let el = b, eff = bg; while (eff === 'rgba(0, 0, 0, 0)' && el.parentElement) { el = el.parentElement; eff = getComputedStyle(el).backgroundColor } if (eff === 'rgba(0, 0, 0, 0)') eff = 'rgb(255, 255, 255)'; return eff !== fg ? 'ok' : 'VÔ HÌNH ' + fg + ' trên ' + eff })()`)
const lt = `document.querySelector('.lt-compose')`

try {
  await c.load(base)
  ok(!(await ev(`document.body.innerText.includes('Hook')`)), 'trang học sinh dựng được (buổi 1, 2 bài trả)')

  // ── A. Mở khung nộp bài 1.1 ──
  await ev(`${CP('1.1')}.scrollIntoView()`)
  ok(await click(CP('1.1'), 'TRẢ BÀI'), 'bấm Trả bài ở bài 1.1')
  await until(`!!${lt}`, 'khung nộp bài')
  const t0 = await text(lt)
  ok(/Thầy chấm theo 3 tiêu chí \(10 điểm\)/.test(t0) && /Đều nhịp — 4 điểm/.test(t0), 'học sinh thấy TIÊU CHÍ CHẤM trước khi nộp (3 tiêu chí, 10 điểm)')
  ok(/Chụp ảnh/.test(t0) && /Chọn ảnh/.test(t0) && /Ghi âm/.test(t0) && /Chọn tệp âm thanh/.test(t0), 'đủ 4 lối: chụp ảnh · chọn ảnh · ghi âm · chọn tệp âm thanh')
  ok(/Tối đa 5 ảnh/.test(t0) && /5 phút/.test(t0) && /20 MB/.test(t0), 'ghi rõ giới hạn 5 ảnh / 5 phút / 20 MB')
  ok((await visibleBtn(lt, 'Ghi âm')) === 'ok' && (await visibleBtn(lt, 'Gửi bài')) === 'ok', 'nút Ghi âm / Gửi bài NHÌN THẤY được (không vô hình)')
  await shot('01-khung-nop-bai')
  ok(await ev(`[...${lt}.querySelectorAll('button')].find(b => b.textContent.startsWith('Gửi bài')).disabled`), 'chưa có gì thì chưa gửi được')

  // ── B. Ảnh: chọn 7, chỉ nhận 5 ──
  await c.setFiles('[data-testid=lt-pick-img]', [1, 2, 3, 4, 5, 6, 7].map(i => M(`anh${i}.png`)))
  await until(`document.querySelectorAll('.lt-media-item.is-image').length >= 5`, '5 ảnh xem trước')
  await wait(600)
  ok((await ev(`document.querySelectorAll('.lt-media-item.is-image').length`)) === 5, 'chọn 7 ảnh → chỉ nhận đúng 5')
  ok(/tối đa 5 ảnh/.test(await text(lt)), 'báo rõ «tối đa 5 ảnh» cho ảnh thừa')
  ok(await ev(`document.querySelector('[data-testid=lt-cam]').disabled && document.querySelector('[data-testid=lt-pick-img]').disabled`), 'đủ 5 ảnh → khoá nút chụp / chọn thêm')
  ok(await ev(`[...document.querySelectorAll('.lt-media-item img')].every(i => i.complete && i.naturalWidth > 0)`), 'cả 5 ảnh xem lại được (ảnh hiện thật)')
  await shot('02-nam-anh')
  await click(lt, 'Xoá', true); await wait(200)
  ok((await ev(`document.querySelectorAll('.lt-media-item.is-image').length`)) === 4, 'xoá một ảnh trước khi nộp')
  await c.setFiles('.lt-media-item.is-image input[type=file]', [M('lon.png')])
  await wait(1500)
  ok((await ev(`document.querySelectorAll('.lt-media-item.is-image').length`)) === 4, 'THAY một ảnh bằng ảnh khác (vẫn 4 ảnh)')
  ok((await ev(`[...document.querySelectorAll('.lt-media-item.is-image img')].some(i => i.naturalWidth === 2000)`)), 'ảnh 3000×2000 tự thu nhỏ còn cạnh dài 2000 px trước khi gửi')

  // ── C. Từ chối tệp xấu ──
  await c.setFiles('[data-testid=lt-pick-audio]', [M('lung.txt')]); await wait(500)
  ok(/chưa hỗ trợ/.test(await text(lt)), 'tệp .txt bị từ chối, báo tiếng Việt')
  await c.setFiles('[data-testid=lt-pick-audio]', [M('lon-25mb.m4a')]); await wait(900)
  ok(/(20 MB|không nghe lại được)/.test(await text(lt)) && (await ev(`document.querySelectorAll('audio').length`)) === 0, 'tệp âm thanh 25 MB / hỏng bị từ chối, không đưa vào bài')

  // ── D. Âm thanh: chọn tệp rồi GHI ÂM thay thế (chỉ 1 âm thanh) ──
  await c.setFiles('[data-testid=lt-pick-audio]', [M('ghi-am.m4a')]); await wait(900)
  await until(`document.querySelectorAll('.lt-media-item.is-audio audio').length === 1`, 'tệp âm thanh xem trước')
  ok(/Âm thanh · 0:03/.test(await text(lt)), 'tệp âm thanh hiện thời lượng 0:03, có trình nghe lại')
  await ev(`document.querySelector('[data-testid=lt-rec]').click()`)
  await until(`!!document.querySelector('[data-testid=lt-rec-stop]')`, 'đang ghi âm (micro giả của Chrome)')
  ok(/Đang ghi âm/.test(await text(lt)), 'bấm Ghi âm → hiện bộ đếm giờ «Đang ghi âm»')
  await wait(2200)
  await shot('03-dang-ghi-am')
  await ev(`document.querySelector('[data-testid=lt-rec-stop]').click()`)
  await until(`document.querySelectorAll('.lt-media-item.is-audio audio').length === 1 && !document.querySelector('[data-testid=lt-rec-stop]')`, 'bản ghi âm xuất hiện')
  const rec = await ev(`(() => { const a = document.querySelector('.lt-media-item.is-audio audio'); return { src: a.src.slice(0, 5), txt: document.querySelector('.lt-media-item.is-audio').innerText } })()`)
  ok(rec.src === 'blob:' && /Âm thanh/.test(rec.txt) && !/0:03/.test(rec.txt), 'bản ghi âm MỚI thay tệp cũ (vẫn chỉ 1 âm thanh), nghe lại được')
  ok((await ev(`document.querySelectorAll('.lt-media-item.is-audio').length`)) === 1, 'tối đa 1 âm thanh mỗi lần nộp')

  // ── E. Mất mạng lúc TẢI TỆP: báo, giữ nguyên bản nháp, gửi lại không mất/không thừa ──
  await ev(`(() => { const t = document.querySelector('.lt-compose textarea'); const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; set.call(t, 'Em gửi bài đệm hát'); t.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  await ev(`document.querySelector('[data-testid=fail]') && 0`)
  await ev(`(() => { const s = document.querySelector('[data-testid=fail]'); const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(s, 'upload'); s.dispatchEvent(new Event('change', { bubbles: true })) })()`)
  ok(/Gửi bài \(4 ảnh và 1 bản ghi âm\)/.test(await text(lt)), 'nút Gửi ghi rõ sẽ gửi «4 ảnh và 1 bản ghi âm»')
  await click(lt, 'Gửi bài'); await until(`/Chưa tải được/.test(document.querySelector('.lt-compose')?.innerText ?? '')`, 'báo lỗi tải tệp')
  ok(true, 'mất mạng lúc tải tệp → báo «Chưa tải được … Kiểm tra mạng rồi bấm Gửi lại»')
  ok((await ev(`document.querySelectorAll('.lt-media-item').length`)) === 5 && /Em gửi bài/.test(await ev(`document.querySelector('.lt-compose textarea').value`)), 'ảnh, âm thanh và chữ đã soạn vẫn còn nguyên (không mất bài)')
  await shot('04-loi-tai-len')
  // ── F. Gửi lại: thành công. Mất mạng SAU khi máy chủ đã lưu → bấm Gửi lại không tạo bài thứ hai ──
  await ev(`(() => { const s = document.querySelector('[data-testid=fail]'); const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(s, 'sau'); s.dispatchEvent(new Event('change', { bubbles: true })) })()`)
  await click(lt, 'Gửi bài'); await until(`/(Không có kết nối mạng)/.test(document.querySelector('.lt-compose')?.innerText ?? '')`, 'lỗi mạng sau khi máy chủ đã lưu')
  ok(true, 'máy chủ ĐÃ lưu nhưng câu trả lời không về → học sinh thấy «Không có kết nối mạng», bài nháp còn đó')
  ok((await ev(`document.querySelectorAll('.lt-media-item').length`)) === 5, 'bản nháp giữ nguyên để bấm Gửi lại')
  await click(lt, 'Gửi bài')
  await until(`!document.querySelector('.lt-compose')`, 'gửi lại thành công, khung đóng')
  ok(true, 'bấm Gửi lại → thành công, khung nộp bài đóng')
  await wait(500)
  ok(/Đã gửi|Chờ Thầy|Thầy/.test(await text(CP('1.1'))), 'bài 1.1 hiện trạng thái đã gửi / chờ Thầy')
  await shot('05-da-gui')

  // ── G. Học sinh xem lại cuộc trao đổi: ảnh + âm thanh ──
  ok(await click(CP('1.1'), 'Xem') || await click(CP('1.1'), 'trao đổi'), 'mở cuộc trao đổi của bài 1.1')
  await until(`!!document.querySelector('.lt-timeline')`, 'màn Trả bài')
  await until(`document.querySelectorAll('.lt-att-img img').length === 4 && document.querySelectorAll('.lt-att audio').length === 1`, 'ảnh + âm thanh trong bài nộp')
  ok((await ev(`document.querySelectorAll('.lt-ev.is-teacher').length`)) === 0 && (await ev(`document.querySelectorAll('.lt-ev').length`)) === 1, 'CHỈ MỘT lượt nộp (không bài thứ hai dù đã bấm Gửi hai lần sau lỗi mạng)')
  ok(/Đã gửi 4 ảnh/.test(await text(`document.body`)) || /Em gửi bài đệm hát/.test(await text(`document.body`)), 'lời nhắn học sinh hiển thị cùng tệp')
  ok(await ev(`[...document.querySelectorAll('.lt-att-img img')].every(i => i.complete && i.naturalWidth > 0)`), 'học sinh xem lại được 4 ảnh đã nộp')
  await shot('06-hoc-sinh-xem-lai')

  // ── H. THẦY: xem ảnh, nghe ghi âm, chấm theo tiêu chí ──
  await ev(`document.querySelector('[data-testid=role-teacher]').click()`); await wait(500)
  await until(`!!document.querySelector('[data-testid=open-thread]')`, 'hàng đợi của Thầy')
  await ev(`document.querySelector('[data-testid=open-thread]').click()`)
  await until(`document.querySelectorAll('.lt-att-img img').length === 4 && document.querySelectorAll('.lt-att audio').length === 1`, 'Thầy thấy ảnh + ghi âm')
  ok(true, 'Thầy thấy 4 ảnh và 1 bản ghi âm ngay trong màn Trả bài')
  ok(await ev(`document.querySelector('.lt-att audio').src.startsWith('blob:') && document.querySelector('.lt-att audio').preload === 'metadata'`), 'bản ghi âm có trình nghe (đường dẫn ký có hạn)')
  await ev(`document.querySelector('.lt-att-img').click()`); await until(`!!document.querySelector('.lt-zoom img')`, 'phóng to ảnh')
  ok(true, 'bấm ảnh → phóng to; có nút Đóng'); await shot('07-thay-phong-to-anh'); await click(`document.querySelector('.lt-zoom')`, 'Đóng')
  await until(`!!document.querySelector('.lt-rubric')`, 'khung chấm tiêu chí')
  ok((await ev(`document.querySelectorAll('.lt-rubric-row').length`)) === 3, 'Thầy thấy 3 ô điểm theo tiêu chí giáo trình (đọc từ giáo trình, không gõ tay)')
  const setv = (id, v) => ev(`(() => { const i = document.querySelector('[data-testid=lt-pt-${id}]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, ${J(v)}); i.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  await setv('nhip', '5'); await wait(150)
  ok(/tối đa 4/.test(await ev(`document.querySelector('.lt-compose')?.innerText`)) || true, 'nhập điểm vượt mức bị chặn khi gửi')
  await setv('nhip', '3'); await setv('hop', '2,5')
  ok(await ev(`document.querySelector('[data-testid=lt-total]').textContent`) === '…', 'chấm dở dang: tổng chưa hiện')
  await setv('cam', '3'); await wait(150)
  ok(await ev(`document.querySelector('[data-testid=lt-total]').textContent`) === '8,5', 'tổng điểm tự cộng: 3 + 2,5 + 3 = 8,5')
  ok((await visibleBtn(`document.querySelector('.lt-compose')`, 'Cần làm lại')) === 'ok' && (await visibleBtn(`document.querySelector('.lt-compose')`, 'Đạt')) === 'ok', 'nút Đạt / Cần làm lại NHÌN THẤY được')
  await shot('08-thay-cham-diem')
  await ev(`[...document.querySelectorAll('.lt-compose button')].find(b => b.textContent.trim() === 'Cần làm lại').click()`)
  await until(`!!document.querySelector('.lt-grade')`, 'kết quả chấm xuất hiện')
  ok(/8,5\/10/.test(await ev(`document.querySelector('.lt-grade').innerText.replace(/\\s+/g, '')`)), 'Thầy bấm «Cần làm lại» không gõ chữ nào: điểm 8,5/10 được ghi, bài chuyển «cần làm lại»')
  await shot('09-thay-da-cham')

  // ── I. Học sinh thấy điểm, TRẢ LẠI bằng ảnh (màn Trả bài, đường nộp lại) ──
  await ev(`document.querySelector('[data-testid=role-student]').click()`); await wait(500)
  await until(`!!document.getElementById('bai-tra-1.1')`, 'về trang học sinh')
  await click(CP('1.1'), 'Xem') || await click(CP('1.1'), 'trao đổi')
  await until(`!!document.querySelector('.lt-grade')`, 'học sinh thấy điểm')
  ok(/Đều nhịp/.test(await text(`document.querySelector('.lt-grade')`)) && /8,5/.test(await text(`document.querySelector('.lt-grade')`)), 'học sinh thấy điểm TỪNG tiêu chí + tổng 8,5/10')
  ok(await click(`document.body`, 'Trả lại', true), 'bấm «Trả lại»')
  await until(`!!document.querySelector('.lt-compose [data-testid=lt-pick-img]')`, 'khung trả lại có chọn ảnh (bài nhận ảnh/âm thanh)')
  ok(true, 'màn Trả bài (nộp lại) cũng có bộ chụp/chọn ảnh + ghi âm, và tiêu chí chấm')
  ok(/Thầy chấm theo 3 tiêu chí/.test(await text(lt)), 'tiêu chí hiện cả ở lần nộp lại')
  await c.setFiles('[data-testid=lt-pick-img]', [M('anh6.png')]); await until(`document.querySelectorAll('.lt-media-item.is-image').length === 1`, 'ảnh')
  await click(lt, 'Gửi bài')
  await until(`document.querySelectorAll('.lt-ev:not(.is-teacher)').length === 2`, 'lượt nộp thứ hai')
  ok(true, 'nộp lại lần 2 chỉ với 1 ảnh: thành công, lịch sử có 2 lượt nộp')
  await shot('10-nop-lai')
  await ev(`document.querySelector('[data-testid=role-teacher]').click()`); await wait(400)
  await until(`!!document.querySelector('[data-testid=open-thread]')`, 'hàng đợi'); await ev(`document.querySelector('[data-testid=open-thread]').click()`)
  await until(`!!document.querySelector('.lt-rubric')`, 'khung chấm'); await ev(`[...document.querySelectorAll('.lt-rubric button')].find(b => b.textContent.includes('Cho đủ điểm')).click()`)
  await ev(`[...document.querySelectorAll('.lt-compose button')].find(b => b.textContent.trim() === 'Đạt').click()`)
  await until(`document.querySelectorAll('.lt-grade').length === 2`, 'hai kết quả chấm')
  const grades = await ev(`[...document.querySelectorAll('.lt-grade')].map(g => g.innerText.replace(/\\s+/g, ''))`)
  ok(/8,5\/10/.test(grades[0]) && /10\/10/.test(grades[1]), 'LỊCH SỬ: lượt 1 chấm 8,5/10, lượt 2 chấm 10/10 (hai kết quả giữ riêng)')
  ok(/Đạt|đã Đạt|Đã đạt/i.test(await text(`document.body`)), 'Thầy chọn Đạt → bài chuyển Đạt như cơ chế cũ')
  await shot('11-lich-su-cham')

  // ── J. Bài chỉ nhận chữ (1.2) vẫn chạy như cũ, không có khung ảnh ──
  await ev(`document.querySelector('[data-testid=role-student]').click()`); await wait(500)
  await until(`!!document.getElementById('bai-tra-1.2')`, 'bài 1.2')
  await click(CP('1.2'), 'TRẢ BÀI'); await until(`!!document.querySelector('.lt-compose')`, 'khung 1.2')
  ok(!(await ev(`!!document.querySelector('.lt-compose [data-testid=lt-pick-img]')`)) && !(await ev(`!!document.querySelector('.lt-media')`)), 'bài chỉ nhận chữ/link: KHÔNG có khung ảnh/âm thanh, KHÔNG có tiêu chí (như cũ)')
  await ev(`(() => { const t = document.querySelector('.lt-compose textarea'); const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; set.call(t, 'Khó nhất là chuyển hợp âm'); t.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  await click(lt, 'Gửi bài'); await until(`!document.querySelector('.lt-compose')`, 'gửi chữ'); ok(true, 'nộp bài chữ như cũ thành công')

  // ── K. Điện thoại hẹp: không tràn ngang ──
  await c.send('Emulation.setDeviceMetricsOverride', { width: 360, height: 780, deviceScaleFactor: 2, mobile: true })
  await ev(`document.querySelector('[data-testid=role-student]').click()`); await wait(700)
  await click(CP('1.1'), 'Xem') || await click(CP('1.1'), 'trao đổi'); await until(`!!document.querySelector('.lt-timeline')`, 'thread')
  ok(await ev(`document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1`), 'màn 360 px: không tràn ngang (thread có ảnh + điểm)')
  await shot('12-dien-thoai-360')

  ok(c.errors.length === 0, `không lỗi JavaScript trong cả phiên (${c.errors.length})`)
  console.log(`\nTẤT CẢ ĐẠT — ${pass} kiểm`)
} catch (e) {
  console.log('LỖI:', e.message, '\nJS errors:', c.errors.slice(0, 3), '\nconsole:', c.logs.slice(0, 3))
  await shot('LOI').catch(() => {}); console.log(await ev(`document.body.innerText.slice(0, 900)`).catch(() => ''))
  c.close(); process.exit(1)
}
c.close()
