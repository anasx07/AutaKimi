import { resolve } from 'path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const desktopRoot = resolve(__dirname, '../desktop')

export default defineConfig({
  root: resolve(desktopRoot, 'src/renderer'),
  resolve: {
    alias: {
      '@renderer': resolve(desktopRoot, 'src/renderer/src'),
      '@common': resolve(__dirname, '../../packages/sdk/src'),
      '@autakimi/sdk': resolve(__dirname, '../../packages/sdk/src'),
      '@mobile': resolve(desktopRoot, 'src/mobile')
    }
  },
  server: {
    port: 5173,
    strictPort: true
  },
  build: {
    outDir: resolve(desktopRoot, 'out/renderer'),
    emptyOutDir: true
  },
  plugins: [react()]
})
