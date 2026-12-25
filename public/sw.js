/* sloemo portfolio — offline service worker
   Caches the app shell so an offline reload still boots the app
   (which then shows the custom 404 page via navigator.onLine). */
const CACHE = 'sloemo-v4'

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(['/']))
      .then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (req.headers.has('range')) return // video seeks need the network
  if (url.origin !== location.origin) return // skip fonts and analytics
  if (url.pathname.startsWith('/api/')) return // Bob's brain is never answered from the cache

  if (req.mode === 'navigate') {
    // network first; offline → cached shell (the app boots and shows 404)
    e.respondWith(
      fetch(req)
        .then((res) => {
          // only the app shell goes under '/'; other navigations (e.g. the
          // resume pdf) must not overwrite the offline shell cache
          if (url.pathname === '/') {
            const copy = res.clone()
            caches.open(CACHE).then((c) => c.put('/', copy))
          }
          return res
        })
        .catch(() => caches.match('/'))
    )
    return
  }

  // static assets: cache-first, then network + cache
  e.respondWith(
    caches.match(req).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone()
            caches.open(CACHE).then((c) => c.put(req, copy))
          }
          return res
        })
    )
  )
})
