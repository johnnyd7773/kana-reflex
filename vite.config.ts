import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import basicSsl from '@vitejs/plugin-basic-ssl'
import { qrPlugin } from './scripts/qr-plugin.ts'

// 跨來源隔離讓 WASM 可以用多執行緒，手機上推論才夠快
const headers = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
}

export default defineConfig(({ mode }) => ({
  base: './',
  // 手機只有在 HTTPS 下才能使用麥克風
  plugins: [react(), ...(mode === 'phone' ? [basicSsl(), qrPlugin()] : [])],
  server: { headers },
  preview: { headers },
  build: { emptyOutDir: false }, // 由 scripts/clean.mjs 清除
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['onnxruntime-web'] },
}))
