import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  base: './',
  optimizeDeps: { exclude: ['onnxruntime-web', 'zxing-wasm'], include: ['tesseract.js'] },
  server: { watch: { ignored: ['**/ml/**', '**/android/**'] } }, // the Python environment has tens of thousands of files
  build: { chunkSizeWarningLimit: 700 },
})
