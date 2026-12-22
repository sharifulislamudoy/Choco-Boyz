import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { ABOUT, googleCode, scriptJson, siteData, siteUrl } from './server/site.js'

const server = { target: 'http://localhost:8787', changeOrigin: false }
const api = { '/api': server, '/photos': server, '/sitemap.xml': server }

/** Search engine tags, structured data and robots.txt, with the real address filled in at build time. */
function search(): Plugin {
  const site = siteUrl()
  const code = googleCode()
  if (process.env.GOOGLE_SITE_VERIFICATION && !code) console.warn('GOOGLE_SITE_VERIFICATION does not look right. Paste the code from the HTML tag method.')
  const property = (name: string, content: string) => ({ tag: 'meta', attrs: { property: name, content }, injectTo: 'head' as const })
  const named = (name: string, content: string) => ({ tag: 'meta', attrs: { name, content }, injectTo: 'head' as const })
  return {
    name: 'search',
    transformIndexHtml: (html) => ({
      html: html.replaceAll('%ABOUT%', ABOUT),
      tags: [
        ...(code ? [named('google-site-verification', code)] : []),
        named('robots', 'index,follow,max-image-preview:large'),
        { tag: 'link', attrs: { rel: 'canonical', href: `${site}/` }, injectTo: 'head' },
        property('og:site_name', 'Choco Boyz'), property('og:type', 'website'), property('og:url', `${site}/`),
        property('og:title', 'Choco Boyz | Friday Cricket'), property('og:description', ABOUT),
        property('og:image', `${site}/og.jpg`), property('og:image:width', '1200'), property('og:image:height', '630'), property('og:image:alt', 'Choco Boyz cricket'),
        named('twitter:card', 'summary_large_image'),
        { tag: 'script', attrs: { type: 'application/ld+json' }, children: scriptJson(siteData(site)), injectTo: 'head' },
      ],
    }),
    generateBundle() {
      // Nothing is blocked: Google needs the scripts and /api to see the page.
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: `User-agent: *\nAllow: /\n\nSitemap: ${site}/sitemap.xml\n` })
    },
  }
}

export default defineConfig({
  server: { proxy: api },
  preview: { proxy: api },
  build: { chunkSizeWarningLimit: 1200 },
  plugins: [
    react(),
    search(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['favicon.png', 'apple-touch-icon.png', 'brand/*.webp'],
      manifest: {
        id: '/',
        name: 'Choco Boyz Cricket',
        short_name: 'Choco Boyz',
        description: 'Friday cricket: ball-by-ball scoring, rankings and match moments.',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#000000',
        theme_color: '#000000',
        categories: ['sports'],
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [{ name: 'Start Match', url: '/start', icons: [{ src: '/icon-192.png', sizes: '192x192' }] }],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,woff2}'],
        // The 3D hero is decoration: it is fetched when used, not during installation.
        globIgnores: ['**/Ball3D-*.js', '**/*vietnamese*'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//, /^\/photos/, /^\/sitemap\.xml/, /^\/robots\.txt/],
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          { urlPattern: /\/assets\/Ball3D-.*\.js$/, handler: 'CacheFirst', options: { cacheName: 'hero-3d', expiration: { maxEntries: 2 } } },
          { urlPattern: /\/film\/.*\.webp$/, handler: 'StaleWhileRevalidate', options: { cacheName: 'film', expiration: { maxEntries: 12 } } },
          {
            urlPattern: /^https:\/\/res\.cloudinary\.com\/.*/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'photos',
              expiration: { maxEntries: 150, maxAgeSeconds: 60 * 60 * 24 * 90, purgeOnQuotaError: true },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
})
