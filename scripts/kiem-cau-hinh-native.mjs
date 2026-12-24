// Chốt cấu hình trước khi build app (vite --mode native): thiếu biến bắt buộc → dừng build.
// Sự cố 24/12/2026: thiếu VITE_CHORD_LIBRARY_BACKEND=rpc → phần hợp âm trong app bị tắt. Không in giá trị nào ra màn hình.
import { loadEnv } from 'vite'

const REQUIRED = { VITE_CHORD_LIBRARY_BACKEND: 'rpc' }
const env = loadEnv('native', process.argv[2] ?? process.cwd(), 'VITE_')   // gồm cả biến đặt ở môi trường chạy
const wrong = Object.entries(REQUIRED).filter(([name, value]) => env[name] !== value)
if (wrong.length) {
  console.error('Build app DỪNG — thiếu cấu hình: ' + wrong.map(([n, v]) => `${n}=${v}`).join(', '))
  process.exit(1)
}
console.log('Cấu hình build app: đủ.')
