import { defineConfig } from 'vite'
import { stripJsPdfEncryptionPlugin } from '../../../vite.jspdf'
// STRIP=1: như bản phát hành mới · STRIP=0: jsPDF nguyên bản (đúng như build 34)
export default defineConfig({
  root: new URL('.', import.meta.url).pathname,
  publicDir: false,
  plugins: process.env.STRIP === '1' ? [stripJsPdfEncryptionPlugin()] : [],
  build: { outDir: process.env.OUT, emptyOutDir: true, chunkSizeWarningLimit: 20000 },
  logLevel: 'error',
})
