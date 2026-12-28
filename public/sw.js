/* Mitti service worker: caches the whole game so it opens and plays offline. */
const VERSION = 'mitti-v3'
const SHELL = `${VERSION}-shell`
const ASSETS = `${VERSION}-assets`
const FONTS = `${VERSION}-fonts`
const SHELL_URLS = [
  '/',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/apple-touch-icon.png',
]
const HASHED_ASSET = /(?:\.\/|\/assets\/)([A-Za-z0-9_.-]+-[A-Za-z0-9_-]{8}\.(?:js|css))/g

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const shell = await caches.open(SHELL)
      const assets = await caches.open(ASSETS)
      await Promise.allSettled(
        SHELL_URLS.map(async (url) => {
          const res = await fetch(url, { cache: 'reload' })
          if (res.ok) await shell.put(url, res)
        }),
      )

      // Walk the asset graph from the cached HTML so the lazy game engine and worker are offline-ready too.
      const seen = new Set()
      const queue = []
      const enqueue = (text) => {
        for (const match of text.matchAll(HASHED_ASSET)) {
          const url = `/assets/${match[1]}`
          if (seen.has(url)) continue
          seen.add(url)
          queue.push(url)
        }
      }
      const page = await shell.match('/')
      if (page) enqueue(await page.text())
      while (queue.length > 0) {
        const batch = queue.splice(0, 8)
        await Promise.allSettled(
          batch.map(async (url) => {
            const cached = await assets.match(url)
            const res = cached ?? (await fetch(url))
            if (!res.ok) return
            if (!cached) await assets.put(url, res.clone())
            const type = res.headers.get('content-type') ?? ''
            if (type.includes('javascript') || type.includes('text/css')) enqueue(await res.clone().text())
          }),
        )
      }
      await self.skipWaiting()
    })(),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([SHELL, ASSETS, FONTS])
      const keys = await caches.keys()
      await Promise.all(
        keys.filter((key) => key.startsWith('mitti-') && !keep.has(key)).map((key) => caches.delete(key)),
      )
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)

  if (req.mode === 'navigate') {
    event.respondWith(networkFirst(req))
    return
  }
  if (url.origin === self.location.origin) {
    if (url.pathname.startsWith('/assets/')) {
      event.respondWith(cacheFirst(req, ASSETS))
      return
    }
    if (url.pathname !== '/sw.js') {
      event.respondWith(cacheFirst(req, SHELL))
    }
    return
  }
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    staleWhileRevalidate(event, FONTS)
  }
})

async function networkFirst(req) {
  const cache = await caches.open(SHELL)
  try {
    const res = await fetch(req)
    if (res.ok) await cache.put('/', res.clone())
    return res
  } catch {
    const cached = await cache.match('/', { ignoreSearch: true })
    if (cached) return cached
    return new Response('Mitti is offline right now. You need an internet connection the first time you play.', {
      status: 503,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    })
  }
}

async function cacheFirst(req, cacheName) {
  const cache = await caches.open(cacheName)
  const cached = await cache.match(req)
  if (cached) return cached
  const res = await fetch(req)
  if (res.ok) await cache.put(req, res.clone())
  return res
}

function staleWhileRevalidate(event, cacheName) {
  const req = event.request
  event.respondWith(
    (async () => {
      const cache = await caches.open(cacheName)
      const cached = await cache.match(req)
      const network = fetch(req).then(async (res) => {
        if (res.ok || res.type === 'opaque') await cache.put(req, res.clone())
        return res
      })
      if (cached) {
        event.waitUntil(network.catch(() => undefined))
        return cached
      }
      return network
    })(),
  )
}
