// Build replaces this ID with the package version and public asset digest.
// Only these public resources can enter Cache Storage. Never cache the library,
// the launch POST, API traffic, previews, installed app code or documents.
const prefix = 'artifacts-lab-public-'
const generation = prefix + '__LAB_PUBLIC_REVISION__'
const assets = new Set([
  '/offline.html',
  '/offline.css',
  '/offline.js',
  '/guide',
  '/guide.js',
  '/guide.css',
  '/0.ogg',
  '/5.ogg',
  '/9.ogg',
  '/lab-192.png',
  '/lab-512.png',
  '/lab-maskable.png',
  '/manifest.webmanifest',
])
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(generation)
      await cache.addAll(
        [...assets].map(
          (path) => new Request(path, { cache: 'no-store', credentials: 'omit', redirect: 'error' }),
        ),
      )
      await self.skipWaiting()
    })(),
  )
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith(prefix) && key !== generation) await caches.delete(key)
      }
      await self.clients.claim()
    })(),
  )
})

// Chromium requests partial media even for the first play. Cache only whole
// files, then answer a single byte range locally for seeking in offline lessons.
async function audio(response, range) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(range)
  if (!match || (!match[1] && !match[2])) return response
  const body = await response.arrayBuffer()
  const size = body.byteLength
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]))
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1
  if (start > end || start >= size)
    return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + size } })
  const headers = new Headers(response.headers)
  headers.set('Content-Range', 'bytes ' + start + '-' + end + '/' + size)
  headers.set('Content-Length', String(end - start + 1))
  headers.set('Accept-Ranges', 'bytes')
  return new Response(body.slice(start, end + 1), { status: 206, headers })
}

self.addEventListener('notificationclick', (event) => {
  if (event.notification.tag !== 'lab-attention') return
  event.notification.close()
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window' })
      const lab = windows.find((client) => new URL(client.url).pathname === '/')
      if (lab) {
        await lab.focus()
        lab.postMessage('lab:activity')
      } else await self.clients.openWindow('/#Activity')
    })(),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const { pathname, search, origin } = new URL(request.url)
  if (origin !== self.location.origin || search) return
  const navigation = request.mode === 'navigate' && request.destination === 'document'
  const library = navigation && (pathname === '/' || /^\/app\/[a-f0-9-]{36}$/.test(pathname))
  if (!library && !assets.has(pathname)) return
  event.respondWith(
    (async () => {
      // Always use the current server for live pages. A real error response
      // (including 401, 403 or 429) is never replaced with the offline page.
      if (library || pathname === '/guide' || pathname === '/manifest.webmanifest') {
        try {
          return await fetch(request)
        } catch {
          const fallback = await caches.match(library ? '/offline.html' : pathname, {
            cacheName: generation,
          })
          return fallback || Response.error()
        }
      }
      const cached = await caches.match(pathname, { cacheName: generation })
      const range = request.headers.get('Range')
      if (cached && range && pathname.endsWith('.ogg')) return audio(cached, range)
      return cached || fetch(request)
    })(),
  )
})
