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
    emptyOutDir: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined
          if (id.includes('/hls.js/') || id.includes('\\hls.js\\')) return 'vendor-hls'
          if (id.includes('/framer-motion/') || id.includes('\\framer-motion\\')) return 'vendor-motion'
          if (id.includes('/lucide-react/') || id.includes('\\lucide-react\\')) return 'vendor-icons'
          if (id.includes('/@tanstack/') || id.includes('\\@tanstack\\')) return 'vendor-query'
          if (
            id.includes('/react/') ||
            id.includes('\\react\\') ||
            id.includes('/react-dom/') ||
            id.includes('\\react-dom\\') ||
            id.includes('/react-router') ||
            id.includes('\\react-router')
          ) {
            return 'vendor-react'
          }
          return undefined
        }
      }
    }
  },
  plugins: [react()]
})
