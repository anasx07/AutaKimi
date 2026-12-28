import { resolve } from 'path'
import { createRequire } from 'module'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from 'tailwindcss'
import autoprefixer from 'autoprefixer'

const require = createRequire(import.meta.url)
const tailwindConfig = require(resolve(__dirname, 'tailwind.config.js'))

export default defineConfig({
  root: resolve(__dirname, 'src/renderer'),
  css: {
    postcss: {
      plugins: [
        tailwindcss({
          ...tailwindConfig,
          content: [
            resolve(__dirname, 'src/renderer/index.html'),
            resolve(__dirname, 'src/renderer/src/**/*.{js,ts,jsx,tsx}')
          ]
        }),
        autoprefixer()
      ]
    }
  },
  resolve: {
    alias: [
      { find: '@renderer', replacement: resolve(__dirname, 'src/renderer/src') },
      { find: '@common', replacement: resolve(__dirname, '../../packages/sdk/src') },
      { find: '@autakimi/sdk', replacement: resolve(__dirname, '../../packages/sdk/src') },
      {
        find: /^\.\/localFileInterceptor(\.ts)?$/,
        replacement: resolve(__dirname, '../../packages/sdk/src/services/localFileInterceptor.native.ts')
      }
    ]
  },
  server: {
    port: 5173,
    strictPort: true
  },
  build: {
    outDir: resolve(__dirname, 'out/renderer'),
    emptyOutDir: true
  },
  plugins: [react()]
})
