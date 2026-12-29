// vite.config.js (Version 3.7 - Build Version Emission for PWA Auto-Update)
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const BUILD_ID = `${(process.env.VERCEL_GIT_COMMIT_SHA || 'local').slice(0, 8)}-${Date.now()}`

function emitBuildVersionPlugin() {
  return {
    name: 'emit-build-version',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify({
          buildId: BUILD_ID,
          builtAt: new Date().toISOString(),
        }),
      })
    },
  }
}

// https://vitejs.dev/config/
export default defineConfig({
  define: {
    __BUILD_ID__: JSON.stringify(BUILD_ID),
  },
  plugins: [
    react(),
    tailwindcss(), // <-- 保留您原有的 tailwindcss 插件
    emitBuildVersionPlugin(),
    /*
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'apple-touch-icon.png'],
      manifest: {
        name: 'BCKLAS Squash Team',
        short_name: '正覺壁球',
        description: '正覺壁球校隊管理系統',
        theme_color: '#ffffff',
        background_color: '#ffffff',
        display: 'standalone',
        icons: [
          {
            src: '/pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png'
          },
          {
            src: '/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable'
          }
        ]
      }
    })
    */
  ],
  // 👇 以下是為了解決 React Flow (Zustand) 編譯報錯新增的核心設定
  resolve: {
    // 強制 Vite 在打包時只使用唯一版本的套件，防止模組多重載入導致 undefined
    dedupe: ['react', 'react-dom', 'zustand']
  },
  build: {
    commonjsOptions: {
      // 允許 Vite 處理 CJS/ESM 混合模組，確保打包時能正確讀取 React 的 Hook
      transformMixedEsModules: true,
    },
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined
          if (id.includes('firebase')) return 'vendor-firebase'
          if (id.includes('three')) return 'vendor-three'
          if (id.includes('recharts') || id.includes('d3-')) return 'vendor-charts'
          if (id.includes('jspdf') || id.includes('html-to-image')) return 'vendor-export'
          if (id.includes('@mediapipe')) return 'vendor-mediapipe'
          if (id.includes('@xyflow')) return 'vendor-xyflow'
          if (id.includes('react-big-calendar') || id.includes('dayjs')) return 'vendor-calendar'
          if (id.includes('react-dom') || id.includes('react-router') || id.includes('/react/')) return 'vendor-react'
          return undefined
        },
      },
    },
  }
})
