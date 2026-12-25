// The panic button, bins the saved files and then itself
self.addEventListener("install", () => self.skipWaiting())
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const saved = (await caches.keys()).filter((name) => name.startsWith(`${GAME}-`))
    await Promise.all(saved.map((name) => caches.delete(name)))
    await self.registration.unregister()
  })())
})
