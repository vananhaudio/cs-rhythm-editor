// Gỡ phần ĐẶT MẬT KHẨU / MÃ HOÁ PDF của jsPDF (MD5 + RC4 tự cài) khỏi mọi bản build.
// App không dùng tính năng này; gỡ đi để gói ứng dụng KHÔNG CHỨA mã hoá nào ngoài mã của hệ điều hành
// (cơ sở khai báo ITSAppUsesNonExemptEncryption = false). Kiểm lại gói: scripts/check-no-bundled-crypto.py.
// Nguyên tắc: SAI THÌ DỪNG — jsPDF đổi khiến một điểm cắt không khớp đúng một lần → build lỗi.
import { fileURLToPath } from 'node:url'

const BLOCKED = 'TVA: PDF password protection is not included in this build'

/** Bản ES chưa nén của jsPDF — chỉ bản này mới cắt được theo mốc ổn định (Vite tự nén lại). */
export const JSPDF_SOURCE = fileURLToPath(new URL('./node_modules/jspdf/dist/jspdf.es.js', import.meta.url))

function once(code: string, find: string, what: string): number {
  const i = code.indexOf(find)
  if (i < 0 || code.indexOf(find, i + 1) >= 0) throw new Error(`strip-jspdf-encryption: mốc "${what}" không khớp đúng một lần — kiểm lại jsPDF trước khi phát hành`)
  return i
}
function replaceBetween(code: string, from: string, to: string, insert: string, what: string): string {
  const a = once(code, from, `${what} (đầu)`), b = once(code, to, `${what} (cuối)`)
  if (b <= a) throw new Error(`strip-jspdf-encryption: mốc "${what}" sai thứ tự`)
  return code.slice(0, a) + insert + code.slice(b)
}
const replaceOnce = (code: string, find: string, insert: string, what: string) => {
  const i = once(code, find, what)
  return code.slice(0, i) + insert + code.slice(i + find.length)
}

export function stripJsPdfEncryption(source: string): string {
  let code = source.replace(/\r\n/g, '\n')
  // 1) khối MD5 + RC4 + PDFSecurity (liền nhau, chỉ phục vụ mã hoá)
  code = replaceBetween(code,
    '/**\n * @license\n * Joseph Myers does not specify',
    '/**\n * Convert string to `PDF Name Object`.',
    '', 'khối MD5/RC4/PDFSecurity')
  // 2) tuỳ chọn { encryption } → báo lỗi rõ ràng, không bao giờ âm thầm tạo PDF không mật khẩu
  code = replaceBetween(code,
    '    encryptionOptions = options.encryption || null;\n',
    '    userUnit = typeof options.userUnit === "number"',
    `    if (options.encryption) throw new Error("${BLOCKED}");\n`, 'tuỳ chọn encryption')
  // 3) nơi duy nhất khởi tạo bộ mã hoá
  code = replaceOnce(code,
    '      encryption = new PDFSecurity(encryptionOptions.userPermissions, encryptionOptions.userPassword, encryptionOptions.ownerPassword, fileId);\n',
    `      throw new Error("${BLOCKED}");\n`, 'khởi tạo PDFSecurity')
  // 4) từ điển /Encrypt trong tệp PDF
  code = replaceBetween(code,
    '  var putEncryptionDict = function putEncryptionDict() {\n',
    '  var putFontDict = function putFontDict() {\n',
    `  var putEncryptionDict = function putEncryptionDict() {\n    throw new Error("${BLOCKED}");\n  };\n`, 'từ điển Encrypt')
  code = replaceOnce(code, '      out("/Encrypt " + encryption.oid + " 0 R");\n', `      throw new Error("${BLOCKED}");\n`, 'tham chiếu /Encrypt')
  const live = code.replace(/\/\*[\s\S]*?\*\//g, '')   // chú thích tài liệu của jsDoc không phải mã chạy
  if (/PDFSecurity|md5Bin|md5cycle|\brc4\(|\/Filter \/Standard|ownerPassword/.test(live)) throw new Error('strip-jspdf-encryption: còn sót mã mã hoá sau khi cắt')
  return code
}

export function stripJsPdfEncryptionPlugin() {
  let seen = false, used = false
  return {
    name: 'strip-jspdf-encryption',
    enforce: 'pre' as const,
    resolveId(id: string) {
      if (id === 'jspdf') { used = true; return JSPDF_SOURCE }
      return null
    },
    transform(code: string, id: string) {
      if (id.split('?')[0] !== JSPDF_SOURCE) return null
      seen = true
      return { code: stripJsPdfEncryption(code), map: null }
    },
    buildEnd() {
      // có nạp jspdf mà không đi qua bước cắt → dừng
      if (used && !seen) throw new Error('strip-jspdf-encryption: jsPDF được nạp nhưng không qua bước cắt')
    },
  }
}
