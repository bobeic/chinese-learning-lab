/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// Served from https://bobeic.github.io/<repo name>/ in production. The Pages workflow
// passes BASE_PATH from the repo name, so renaming the repo doesn't break the site.
const base = process.env.BASE_PATH ?? (process.env.NODE_ENV === 'production' ? '/language-learning-lab/' : '/')

export default defineConfig({
  base,
  // Shown on the Progress tab, so you can tell which version you have.
  define: { __BUILD_TIME__: JSON.stringify(new Date().toISOString()) },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Language Learning Lab',
        short_name: 'Language Lab',
        description: 'Flashcards for Chinese reading and handwriting, and Dutch speaking',
        theme_color: '#b8322a',
        background_color: '#faf7f2',
        display: 'standalone',
        start_url: '.',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
      },
      workbox: {
        // App, word lists and HSK 1-4 stroke data are all stored for offline use.
        globPatterns: ['**/*.{js,css,html,svg,png,json}'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        runtimeCaching: [
          {
            // Stroke data for characters outside HSK 1-4 (your own words).
            urlPattern: /^https:\/\/cdn\.jsdelivr\.net\/npm\/hanzi-writer-data/,
            handler: 'CacheFirst',
            options: { cacheName: 'strokes-cdn', expiration: { maxEntries: 2000 } },
          },
        ],
      },
    }),
  ],
  test: { environment: 'node' },
})
