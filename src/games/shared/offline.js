const update = document.getElementById("update")
const versionOf = (worker) => new URL(worker.scriptURL).searchParams.get("v")

// The Update button leaves a ?v= behind
if (location.search.startsWith("?v=")) history.replaceState(null, "", location.pathname)

// This page only knows its own version, so ask for a fresh one. helpers/apps.js puts the version in there
async function checkForUpdate() {
  const response = await fetch(`${location.pathname}?fresh=${Date.now()}`, { cache: "no-store" })
  const version = (await response.text()).match(/data-version="(\w+)"/)?.[1]
  if (response.ok && version) await navigator.serviceWorker.register(`sw.js?v=${version}`)
}

if (navigator.serviceWorker) {
  const check = () => checkForUpdate().catch(() => {})
  // The first time it downloads everything, so let the game load before that
  if (navigator.serviceWorker.controller) check()
  else addEventListener("load", check)
  // Phones just wake the app up again instead of reloading it
  document.addEventListener("visibilitychange", () => { if (!document.hidden) check() })

  // Everything is downloaded by now, but the page might've been new already
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    const { controller } = navigator.serviceWorker
    const version = controller && versionOf(controller)
    update.hidden = !version || version === update.dataset.version
  })
}

// With a ?v= the worker opens the saved page, a normal reload could still get an old one
document.getElementById("update-now").addEventListener("click", () => {
  const { controller } = navigator.serviceWorker
  location.replace(`?v=${(controller && versionOf(controller)) ?? ""}`)
})
document.getElementById("update-later").addEventListener("click", () => { update.hidden = true })
