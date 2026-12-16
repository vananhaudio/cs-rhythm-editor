// BẢN THỬ «nộp bài dùng chung — đợt 2+3» — build TĨNH, RIÊNG, ra thư mục ngoài git. KHÔNG phải production.
// Mọi import src/supabase.ts bị thay bằng máy chủ GIẢ chạy trong trình duyệt; trang có CSP chặn mọi kết nối ra ngoài.
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve, join } from 'node:path'
import { homedir } from 'node:os'

const HERE = import.meta.dirname
const REPO = resolve(HERE, '../../..')
const REAL = join(REPO, 'src/supabase.ts')
export default defineConfig({
  root: HERE, base: './', publicDir: false,
  plugins: [react(), {
    name: 'supabase-gia', enforce: 'pre',
    async resolveId(source, importer, options) {
      if (!/(^|\/)supabase(\.ts)?$/.test(source) || !importer) return null
      const r = await this.resolve(source, importer, { ...options, skipSelf: true })
      return r?.id === REAL ? join(HERE, 'supabase-gia.ts') : null
    },
  }],
  optimizeDeps: { exclude: ['lucide-react'] },
  server: { fs: { allow: [REPO] } },
  build: { outDir: join(homedir(), 'Projects/nop-bai-dot23-work/xem-truoc'), emptyOutDir: true, chunkSizeWarningLimit: 20000 },
})
