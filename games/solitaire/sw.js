const GAME = "solitaire"
const VERSION = "75bafd83"
const FILES = ["/games/solitaire/","/static/css/modesta.css?v=2f482ca6","/games/shared/style.css?v=e4a43e76","/games/solitaire/logo.png?v=1","/games/solitaire/style.css?v=adfa5391","/games/shared/offline.js?v=c6ee1317","/games/shared/language.js?v=f801ea98","/games/solitaire/i18n.js?v=ff703d0a","/games/solitaire/rules.js?v=9ea9561a","/games/solitaire/script.js?v=c5e7230a","/games/solitaire/backs.webp","/games/solitaire/cards-classic-large.webp","/games/solitaire/cards-classic.webp","/games/solitaire/cards-contrast-large.webp","/games/solitaire/cards-contrast.webp","/games/solitaire/cards-standard-large.webp","/games/solitaire/cards-standard.webp","/games/solitaire/grass.webp","/games/shared/flags/en-gb.svg","/games/shared/flags/es-es.svg","/games/shared/flags/nb-no.svg"]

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
