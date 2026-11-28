import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { crc32, deflateSync } from 'node:zlib'
import { join, dirname } from 'node:path'
import { JSPDF_SOURCE, stripJsPdfEncryption } from '../../vite.jspdf.ts'

const original = readFileSync(JSPDF_SOURCE, 'utf8')
const stripped = stripJsPdfEncryption(original)
const tmp = join(dirname(JSPDF_SOURCE), `.tva-test-${process.pid}.mjs`)   // cạnh bản gốc để import tương đối giải được
const tmpOrig = tmp.replace('.mjs', '-orig.mjs')
let A: any, B: any
before(async () => {
  writeFileSync(tmpOrig, original); writeFileSync(tmp, stripped)
  A = (await import(pathToFileURL(tmpOrig).href)).jsPDF
  B = (await import(pathToFileURL(tmp).href)).jsPDF
})
after(() => { rmSync(tmp, { force: true }); rmSync(tmpOrig, { force: true }) })

const FORBIDDEN = [/PDFSecurity/, /md5Bin|md5cycle|md5blk/, /\brc4\(/, /\/Filter \/Standard/, /ownerPassword/, /Joseph Myers/]

test('mã sau khi cắt không còn MD5, RC4, PDFSecurity, từ điển /Encrypt (bản gốc thì có — đối chứng)', () => {
  const live = stripped.replace(/\/\*[\s\S]*?\*\//g, '')
  for (const p of FORBIDDEN) { assert.match(original, p); assert.doesNotMatch(p.source === 'Joseph Myers' ? stripped : live, p) }
})

// đúng phông mà chức năng xuất bản nhạc nhúng vào PDF
const fontSource = readFileSync(new URL('../../src/musicxml-beats/renderer/fontData.ts', import.meta.url), 'utf8')
const font = fontSource.match(/[A-Za-z0-9+/]{5000,}={0,2}/)?.[0] ?? ''

// PNG 8×8 hợp lệ tạo tại chỗ
function makePng(w = 8, h = 8): string {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8)
    out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body) >>> 0, out.length - 4)
    return out
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2
  const rows = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) rows.set([x * 30, y * 30, 120], y * (w * 3 + 1) + 1 + x * 3)
  return 'data:image/png;base64,' + Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]).toString('base64')
}
const PNG = makePng()

function draw(Ctor: any, opts: object) {
  assert.ok(font.length > 5000, 'không đọc được phông nhúng')
  const d = new Ctor(opts)
  d.setCreationDate(new Date(Date.UTC(2026, 0, 1)))
  d.setFileId('0123456789ABCDEF0123456789ABCDEF')
  d.addFileToVFS('t.ttf', font); d.addFont('t.ttf', 'T', 'normal'); d.setFont('T', 'normal')
  d.text('Thầy Văn Anh — Đọc nhịp & phách 1 2 3 4', 10, 20)
  d.addImage(PNG, 'PNG', 10, 30, 40, 40)
  d.line(10, 80, 100, 80); d.rect(10, 90, 50, 20)
  d.addPage(); d.setFontSize(9); d.setTextColor(120); d.text('2 / 2', 105, 290, { align: 'center' })
  d.setProperties({ title: 'Bài học', author: 'TVA' })
  return Buffer.from(d.output('arraybuffer'))
}

for (const [name, opts] of [
  ['giáo trình (lessonPdf)', { unit: 'mm', format: 'a4', compress: true }],
  ['bản nhạc (printExport)', { unit: 'mm', format: [210, 297], orientation: 'portrait', compress: true, putOnlyUsedFonts: true }],
  ['không nén', { unit: 'mm', format: 'a4', compress: false }],
] as const) {
  test(`PDF ${name}: bản đã cắt giống bản gốc TỪNG BYTE`, () => {
    const a = draw(A, structuredClone(opts) as object), b = draw(B, structuredClone(opts) as object)
    assert.ok(a.length > 1000)
    assert.equal(b.length, a.length)
    assert.ok(a.equals(b))
    assert.doesNotMatch(b.toString('latin1'), /\/Encrypt\b|\/Filter \/Standard/)
  })
}

test('đòi đặt mật khẩu: bản gốc tạo PDF mã hoá (đối chứng), bản đã cắt BÁO LỖI — không âm thầm tạo PDF không khoá', () => {
  const enc = () => ({ encryption: { userPassword: 'a', ownerPassword: 'b', userPermissions: ['print'] } })
  assert.match(new A(enc()).output(), /\/Encrypt\b/)
  assert.throws(() => new B(enc()), /not included in this build/)
})

test('jsPDF đổi nội dung làm lệch mốc → dừng, không cắt nửa vời', () => {
  assert.throws(() => stripJsPdfEncryption(original.replace('var putEncryptionDict', 'var putEncDict')), /không khớp đúng một lần/)
  assert.throws(() => stripJsPdfEncryption(original + '\n    encryptionOptions = options.encryption || null;\n'), /không khớp đúng một lần/)
})
