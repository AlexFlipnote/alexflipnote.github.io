const GAME = "solitaire"
const VERSION = "78afb018"
const FILES = ["/games/solitaire/","/games/solitaire/logo.png?v=1","/games/solitaire/style.css?v=62b49dba","/games/shared/offline.js?v=85280bc1","/games/shared/loading.js?v=edede0ae","/games/shared/language.js?v=a54424ee","/games/solitaire/i18n.js?v=800e1796","/games/solitaire/rules.js?v=664a9c66","/games/solitaire/script.js?v=a19af1c5","/games/solitaire/backs.webp","/games/solitaire/cards-classic-large.webp","/games/solitaire/cards-classic.webp","/games/solitaire/cards-standard-large.webp","/games/solitaire/cards-standard.webp","/games/solitaire/grass.webp","/games/shared/flags/en-gb.svg","/games/shared/flags/es-es.svg","/games/shared/flags/nb-no.svg","/games/shared/icons/close.svg","/games/shared/icons/help.svg","/games/shared/icons/pause.svg","/games/shared/icons/settings.svg"]

// apps.js puts GAME, VERSION and FILES on top
const PREFIX = `${GAME}-`
const CACHE = PREFIX + VERSION
// Bad signal shouldn't mean staring at a black screen
const PATIENCE_MS = 400

async function save(cache, url) {
  // Cloudflare hoards old files for hours, a new ?v= gets past it
  const response = await fetch(`${url.split("?")[0]}?v=${VERSION}`, { cache: "reload" })
  if (!response.ok) throw new Error(`${url} gave a ${response.status}`)
  await cache.put(url, response)
}

self.addEventListener("install", (event) => {
  self.skipWaiting()
  event.waitUntil((async () => {
    // An old page asking for an old version, or a cache handing out the wrong one. Keep what we have
    const wanted = new URL(location).searchParams.get("v")
    if (wanted && wanted !== VERSION) throw new Error(`Wanted ${wanted}, got ${VERSION}`)
    const cache = await caches.open(CACHE)
    await Promise.all(FILES.map((url) => save(cache, url)))
  })())
})

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    // The games share storage, so leave the others alone
    const old = (await caches.keys()).filter((name) => name.startsWith(PREFIX) && name !== CACHE)
    await Promise.all(old.map((name) => caches.delete(name)))
    await self.clients.claim()
  })())
})

// Network first, the saved copy is for when you're offline or it's taking forever
self.addEventListener("fetch", (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== "GET" || url.origin !== location.origin) return

  event.respondWith((async () => {
    const cache = await caches.open(CACHE)
    const saved = await cache.match(request.mode === "navigate" ? `/games/${GAME}/` : request)
    // A new file gets a new ?v=, so these are never old
    if (saved && url.searchParams.has("v")) return saved
    const fresh = fetch(request, { cache: "no-cache" })
    if (!saved) return fresh
    return Promise.race([
      fresh.catch(() => saved),
      new Promise((done) => setTimeout(done, PATIENCE_MS, saved))
    ])
  })())
})
