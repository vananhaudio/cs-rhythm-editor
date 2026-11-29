// Sinh public/.well-known/assetlinks.json (Android App Links) từ SHA-256 của khoá APP SIGNING.
// Lấy ở Play Console → app → Test and release → App integrity → Play app signing → "App signing key certificate".
// KHÔNG dùng "Upload key certificate": máy người dùng nhận bản do Google ký lại, dùng khoá upload thì App Links không xác minh được.
//   node scripts/make-assetlinks.mjs AA:BB:…:FF
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const FINGERPRINT_RE = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/
const prints = process.argv.slice(2).map(s => s.trim().toUpperCase())
if (!prints.length || !prints.every(p => FINGERPRINT_RE.test(p))) {
  console.error('Cần ít nhất một SHA-256 dạng AA:BB:…:FF (32 byte).')
  process.exit(1)
}
const body = [{
  relation: ['delegate_permission/common.handle_all_urls'],
  target: { namespace: 'android_app', package_name: 'com.vananhaudio.guitar', sha256_cert_fingerprints: prints },
}]
const dir = fileURLToPath(new URL('../public/.well-known/', import.meta.url))
mkdirSync(dir, { recursive: true })
writeFileSync(dir + 'assetlinks.json', JSON.stringify(body, null, 2) + '\n')
console.log('Đã ghi public/.well-known/assetlinks.json')
