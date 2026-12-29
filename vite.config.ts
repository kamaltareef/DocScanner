import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'favicon.svg', 'apple-touch-icon-180x180.png'],
      workbox: {
        // Precache the app and the pdf.js worker (.mjs) so the tools work offline.
        globPatterns: ['**/*.{js,mjs,css,html,ico,png,svg,webmanifest}'],
        // pdf.js data files are fetched only for PDFs that need them; cache them on first use.
        // The share image is only read by other apps, so phones needn't download it.
        globIgnores: ['pdfjs/**', 'share-image.png'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/pdfjs/'),
            handler: 'CacheFirst',
            options: { cacheName: 'pdfjs-assets', expiration: { maxEntries: 300 } },
          },
        ],
      },
      manifest: {
        name: 'DocScan',
        short_name: 'DocScan',
        description: 'Scan documents and convert images and PDFs, all on your device.',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#f8fafc',
        theme_color: '#0f766e',
        lang: 'he',
        dir: 'rtl',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  build: {
    // The PDF libraries (~900 kB) and the PowerPoint renderer with its chart
    // library (~1.2 MB) only load on the tool screens that use them.
    chunkSizeWarningLimit: 1300,
  },
  define: {
    __APP_VERSION__: JSON.stringify(process.env.npm_package_version),
  },
  server: {
    // Lets a phone on the same Wi-Fi open the dev server.
    host: true,
  },
})
