// apps.js puts GAME, VERSION and FILES on top
const PREFIX = `${GAME}-`
const CACHE = PREFIX + VERSION

async function save(cache, url) {
  // Cloudflare hoards old files for hours, a new ?v= gets past it
  const response = await fetch(`${url.split("?")[0]}?v=${VERSION}`, { cache: "reload" })
  if (!response.ok) throw new Error(`${url} gave a ${response.status}`)
  await cache.put(url, response)
}

self.addEventListener("install", (event) => {
  self.skipWaiting()
  event.waitUntil(caches.open(CACHE).then((cache) => Promise.all(FILES.map((url) => save(cache, url)))))
})

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    // The games share storage, so leave the others alone
    const old = (await caches.keys()).filter((name) => name.startsWith(PREFIX) && name !== CACHE)
    await Promise.all(old.map((name) => caches.delete(name)))
    await self.clients.claim()
  })())
})

// Network first, the saved copy is only for when you're offline
self.addEventListener("fetch", (event) => {
  const { request } = event
  if (request.method !== "GET" || new URL(request.url).origin !== location.origin) return

  event.respondWith((async () => {
    try {
      return await fetch(request, { cache: "no-cache" })
    } catch (error) {
      const cache = await caches.open(CACHE)
      const saved = await cache.match(request.mode === "navigate" ? `/games/${GAME}/` : request)
      if (saved) return saved
      throw error
    }
  })())
})
