import { resolve } from 'path'
import { createRequire } from 'module'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from 'tailwindcss'
import autoprefixer from 'autoprefixer'

const require = createRequire(import.meta.url)
const desktopRoot = resolve(__dirname, '../desktop')
const desktopTailwind = require(resolve(desktopRoot, 'tailwind.config.js'))

export default defineConfig({
  root: resolve(desktopRoot, 'src/renderer'),
  css: {
    postcss: {
      plugins: [
        tailwindcss({
          ...desktopTailwind,
          content: [
            resolve(desktopRoot, 'src/renderer/index.html'),
            resolve(desktopRoot, 'src/renderer/src/**/*.{js,ts,jsx,tsx}')
          ]
        }),
        autoprefixer()
      ]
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
