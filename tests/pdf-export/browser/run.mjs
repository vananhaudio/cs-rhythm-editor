// So hai chức năng xuất PDF giữa jsPDF nguyên bản và bản đã gỡ mã hoá.  node tests/pdf-export/browser/run.mjs [thư-mục-kết-quả]
import { execFileSync, spawn } from 'node:child_process'
import http from 'node:http'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, extname } from 'node:path'
const ROOT = resolve(import.meta.dirname, '../../..')
const OUT = resolve(process.argv[2] ?? mkdtempSync(join(tmpdir(), 'tva-pdf-')))
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const MIME = { '.js': 'text/javascript', '.html': 'text/html', '.wasm': 'application/wasm', '.css': 'text/css' }

async function run(strip) {
  const dist = join(OUT, `dist-${strip}`), results = {}
  execFileSync('npx', ['vite', 'build', '--config', 'tests/pdf-export/browser/vite.config.ts'], { cwd: ROOT, env: { ...process.env, STRIP: String(strip), OUT: dist }, stdio: 'inherit' })
  let finish
  const done = new Promise(r => (finish = r))
  const server = http.createServer((req, res) => {
    const path = decodeURIComponent(req.url.split('?')[0])
    if (req.method === 'POST') {
      let body = ''; req.on('data', d => (body += d)); req.on('end', () => { const name = path.split('/').pop(); const v = JSON.parse(body); if (name === 'done') finish(v); else results[name] = v; res.end('ok') }); return
    }
    const file = path.startsWith('/fixtures/') ? join(ROOT, 'tests/musicxml-export', path) : path.startsWith('/font/') ? join(ROOT, 'public', path) : join(dist, path === '/' ? 'index.html' : path)
    if (!existsSync(file)) { res.writeHead(404); return res.end() }
    res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' }); res.end(readFileSync(file))
  })
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--window-size=900,1200', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'tva-chrome-'))}`, `http://127.0.0.1:${server.address().port}/`], { stdio: 'ignore' })
  const timer = setTimeout(() => finish({ ok: false, error: 'quá 240 giây' }), 240000)
  const status = await done
  clearTimeout(timer); chrome.kill(); server.close()
  if (!status.ok) throw new Error(`STRIP=${strip}: ${status.error}`)
  return results
}
// ngày tạo và mã tệp là ngẫu nhiên theo từng lần xuất → chuẩn hoá trước khi so
const normalize = b => Buffer.from(b.toString('latin1').replace(/\/CreationDate \([^)]*\)/g, '/CreationDate (X)').replace(/\/ID \[ ?<[0-9A-Fa-f]+> <[0-9A-Fa-f]+> ?\]/g, '/ID [X]'), 'latin1')
const A = await run(0), B = await run(1)
mkdirSync(OUT, { recursive: true })
let bad = 0
console.log('tệp'.padEnd(26), 'trang', ' byte gốc', ' byte mới', 'giống', 'mã hoá')
for (const name of Object.keys(A)) {
  const a = Buffer.from(A[name].pdf, 'base64'), b = Buffer.from(B[name]?.pdf ?? '', 'base64')
  writeFileSync(join(OUT, `${name}.goc.pdf`), a); writeFileSync(join(OUT, `${name}.moi.pdf`), b)
  const pages = (b.toString('latin1').match(/\/Type \/Page\b(?!s)/g) ?? []).length
  const same = b.length > 1000 && normalize(a).equals(normalize(b)), enc = /\/Encrypt\b|\/Filter \/Standard/.test(b.toString('latin1'))
  if (!same || enc || !pages || b.subarray(0, 5).toString() !== '%PDF-') bad++
  console.log(name.padEnd(26), String(pages).padStart(4), String(a.length).padStart(10), String(b.length).padStart(9), same ? ' CÓ ' : ' KHÔNG', enc ? ' CÓ' : ' không')
}
console.log(`${Object.keys(A).length} tệp · lệch/lỗi: ${bad} · kết quả ở ${OUT}`)
process.exit(bad || Object.keys(A).length !== 10 ? 1 : 0)
