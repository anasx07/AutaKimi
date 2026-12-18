import { resolve } from 'path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from 'tailwindcss'
import autoprefixer from 'autoprefixer'

const desktopRoot = resolve(__dirname, '../desktop')

export default defineConfig({
  root: resolve(desktopRoot, 'src/renderer'),
  css: {
    postcss: {
      plugins: [tailwindcss(resolve(desktopRoot, 'tailwind.config.js')), autoprefixer()]
    }
  },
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
