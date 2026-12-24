import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { policyPage } from './src/data/policy.js'

// Static copy of the privacy policy for the app stores.
const privacyPage = { name: 'privacy-page', generateBundle() { this.emitFile({ type: 'asset', fileName: 'privacy.html', source: policyPage() }) } }

export default defineConfig({
  plugins: [react(), privacyPage],
  base: './',
  optimizeDeps: { exclude: ['onnxruntime-web', 'zxing-wasm'], include: ['tesseract.js'] },
  server: { watch: { ignored: ['**/ml/**', '**/android/**'] } }, // the Python environment has tens of thousands of files
  build: { chunkSizeWarningLimit: 700 },
})
