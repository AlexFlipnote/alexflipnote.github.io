const GAME = "solitaire"
const VERSION = "c3d48581"
const FILES = {"/games/solitaire/":"c8e992988565","/games/solitaire/logo.png?v=1":"791d62539df2","/games/solitaire/style.css?v=68e51a31":"48e9a5119394","/games/shared/offline.js?v=f1eb794b":"32ce4a511922","/games/shared/loading.js?v=edede0ae":"b9d74e43b673","/games/shared/language.js?v=a54424ee":"ce37576a00d2","/games/shared/cards/i18n.js?v=57bbadab":"7044a8094dc4","/games/shared/cards/deck.js?v=c725c794":"b0142fb24936","/games/shared/cards/table.js?v=9f0603ca":"b8c119f55fa3","/games/shared/cards/play.js?v=b6eb0dae":"f742bb4d1f6e","/games/shared/cards/controls.js?v=a0932d7d":"2a2d832dcce0","/games/shared/cards/options.js?v=4b1ad867":"09f32038eb5b","/games/shared/cards/cascade.js?v=88ca7b7d":"3d92a045293d","/games/shared/cards/start.js?v=9f930708":"33f9c49981d7","/games/solitaire/i18n.js?v=8d9776dc":"5a64975af1f7","/games/solitaire/rules.js?v=827c3b14":"270cfff5a2e2","/games/solitaire/script.js?v=beccf87b":"8e20ea7c6ecb","/games/solitaire/grass.webp":"73e39dd52fa9","/games/shared/cards/backs.webp":"b0699f6abc60","/games/shared/cards/cards-classic-large.webp":"0655387eb819","/games/shared/cards/cards-classic.webp":"836a04a4210d","/games/shared/cards/cards-standard-large.webp":"e649b62be347","/games/shared/cards/cards-standard.webp":"6f5fb7e7348c","/games/shared/flags/en-gb.svg":"5ff2f32ed690","/games/shared/flags/es-es.svg":"f8cf69e4d0d2","/games/shared/flags/nb-no.svg":"b757b0ce5e13","/games/shared/icons/close.svg":"a008ae3bdae1","/games/shared/icons/help.svg":"b86192722a49","/games/shared/icons/pause.svg":"479383388126","/games/shared/icons/settings.svg":"7cd07c1eafe8"}

// apps.js puts GAME, VERSION and FILES on top, with a hash of what's in each file
const PREFIX = `${GAME}-`
const CACHE = PREFIX + VERSION
// Bad signal shouldn't mean staring at a black screen
const PATIENCE_MS = 400

async function hashOf(response) {
  const hash = await crypto.subtle.digest("SHA-256", await response.arrayBuffer())
  return Array.from(new Uint8Array(hash, 0, 6), (byte) => byte.toString(16).padStart(2, "0")).join("")
}

// Most files are here already, from the last version, another game or the page that just loaded them
async function findCopy(url) {
  const places = (await caches.keys()).map((cacheName) => () => caches.match(url, { cacheName }))
  places.push(() => fetch(url, { cache: "only-if-cached", mode: "same-origin" }).catch(() => {}))
  for (const look of places) {
    const copy = await look()
    // Never trust the name, only what's in it
    if (copy?.ok && await hashOf(copy.clone()) === FILES[url]) return copy
  }
}

async function download(url) {
  // Cloudflare hoards old files for hours, a new ?v= gets past it
  const response = await fetch(`${url.split("?")[0]}?v=${VERSION}`, { cache: "reload" })
  if (!response.ok) throw new Error(`${url} gave a ${response.status}`)
  return response
}

const save = async (cache, url) => cache.put(url, await findCopy(url) ?? await download(url))

self.addEventListener("install", (event) => {
  self.skipWaiting()
  event.waitUntil((async () => {
    // An old page asking for an old version, or a cache handing out the wrong one. Keep what we have
    const wanted = new URL(location).searchParams.get("v")
    if (wanted && wanted !== VERSION) throw new Error(`Wanted ${wanted}, got ${VERSION}`)
    const cache = await caches.open(CACHE)
    await Promise.all(Object.keys(FILES).map((url) => save(cache, url)))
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

// Pages of this same version, their art is never old either
const ours = new Map()

// Network first, the saved copy is for when you're offline or it's taking forever
self.addEventListener("fetch", (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== "GET" || url.origin !== location.origin) return

  const isPage = request.mode === "navigate"
  const answer = (async () => {
    const cache = await caches.open(CACHE)
    const saved = await cache.match(isPage ? `/games/${GAME}/` : request)
    // A new file gets a new ?v=, so these are never old
    if (saved && (url.searchParams.has("v") || (!isPage && await ours.get(event.clientId)))) return saved
    const fresh = fetch(request, { cache: "no-cache" })
    if (!saved) return fresh
    return Promise.race([
      fresh.catch(() => saved),
      new Promise((done) => setTimeout(done, PATIENCE_MS, saved))
    ])
  })()
  // Before respondWith, that one eats the response
  if (isPage) {
    ours.set(event.resultingClientId, answer.then((page) => page.clone().text())
      .then((html) => html.includes(`data-version="${VERSION}"`), () => false))
  }
  event.respondWith(answer)
})
