// Chạy ĐÚNG hai hàm xuất PDF của app trong trình duyệt thật, gửi kết quả về máy chủ thử.
import { exportLessonPdf } from '../../../src/lesson/lessonPdf'
import { createAnnotatedScoreRenderer } from '../../../src/musicxml-beats/renderer/verovioAdapter'
import { exportScorePDF } from '../../../src/musicxml-beats/renderer/printExport'

const SCORES = ['short', 'whole-note', 'whole-measure-rest', 'syncopation', 'pickup-quarter', 'lyrics-harmony', 'two-lyrics', 'long-a4', 'page-bottom']
const b64 = async (b: Blob) => await new Promise<string>(r => { const f = new FileReader(); f.onload = () => r(String(f.result).split(',')[1]); f.readAsDataURL(b) })
const send = (name: string, body: unknown) => fetch('/result/' + name, { method: 'POST', body: JSON.stringify(body) })

async function lesson() {
  const saved: Blob[] = []
  const make = URL.createObjectURL.bind(URL)
  URL.createObjectURL = (o: Blob | MediaSource) => { if (o instanceof Blob && o.type !== 'text/css') saved.push(o); return make(o) }
  HTMLAnchorElement.prototype.click = function () {}
  const root = document.createElement('div')
  root.style.cssText = 'width:794px;font-family:Arial;color:#18181b;background:#fff;padding:12px'
  root.innerHTML = '<h1>Giáo trình thử — Buổi 02</h1>' + Array.from({ length: 14 }, (_, i) => `<div class="lsn-piece" style="border:1px solid #ddd;padding:10px;margin:10px 0"><h2>Phần ${i + 1}: Đọc nhịp và đệm hát</h2><p>Luyện tập đều tay, giữ phách ổn định. Thầy Văn Anh Guitar — tiếng Việt đủ dấu: ắ ằ ẳ ẵ ặ.</p><ul><li>Mục tiêu một</li><li>Mục tiêu hai</li></ul><ol><li>Bước một</li><li>Bước hai</li></ol><div class="lsn-score-host"><svg width="600" height="90" xmlns="http://www.w3.org/2000/svg">${[0, 1, 2, 3, 4].map(l => `<line x1="0" x2="600" y1="${20 + l * 12}" y2="${20 + l * 12}" stroke="#000"/>`).join('')}<circle cx="${80 + i * 20}" cy="44" r="7" fill="#000"/></svg></div></div>`).join('')
  document.body.append(root)
  const before = saved.length
  await exportLessonPdf(root, 'bai-hoc.pdf')
  await new Promise(r => setTimeout(r, 500))
  const pdfs = saved.slice(before).filter(b => b.type.includes('pdf') || b.size > 1000)
  if (!pdfs.length) throw new Error('exportLessonPdf không tạo tệp nào')
  root.remove(); URL.createObjectURL = make
  await send('lesson', { pdf: await b64(pdfs[pdfs.length - 1]) })
}
async function scores() {
  const renderer = await createAnnotatedScoreRenderer()
  for (const name of SCORES) {
    const xml = await (await fetch(`/fixtures/${name}.musicxml`)).text()
    const score = renderer.render(xml)
    await send('score-' + name, { pdf: await b64(await exportScorePDF(score)), pages: score.pages.length })
  }
}
;(async () => {
  try { await lesson(); await scores(); await send('done', { ok: true }) }
  catch (e) { await send('done', { ok: false, error: String((e as Error)?.stack ?? e) }) }
})()
