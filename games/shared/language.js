// The build puts English in the HTML, the rest get swapped in over data-i18n and data-i18n-label
function setupLanguage(languages, key, changed = () => {}) {
  const flagSrc = (code) => `/games/shared/flags/${code}.svg`
  // Games with options have the languages in there, the rest get a menu in the bar
  const row = document.getElementById("languages")

  // localStorage throws in some private modes, because of course it does
  const saved = (() => {
    try { return localStorage.getItem(key) } catch { return null }
  })()

  function detect() {
    for (const tag of navigator.languages ?? [navigator.language]) {
      const base = tag.toLowerCase().split("-")[0]
      // Nynorsk people will survive some Bokmål
      if (["nb", "nn", "no"].includes(base)) return "nb-no"
      if (base === "es") return "es-es"
      if (base === "en") return "en-gb"
    }
    return "en-gb"
  }

  function apply(code) {
    const words = languages[code]
    document.documentElement.lang = words.lang
    document.title = document.title.replace(/^.*?(?= - |$)/, words.title)
    document.querySelectorAll("[data-i18n]").forEach((el) => { el.textContent = words[el.dataset.i18n] })
    document.querySelectorAll("[data-i18n-label]").forEach((el) => {
      const label = words[el.dataset.i18nLabel]
      el.setAttribute("aria-label", label)
      if (el.title) el.title = label
    })
    show(code)
    changed(words)
  }

  function pick(code) {
    try { localStorage.setItem(key, code) } catch {}
    apply(code)
  }

  const show = row ? languageRow(row, languages, flagSrc, pick) : languageMenu(languages, flagSrc, pick)
  apply(languages[saved] ? saved : detect())
}

function flagImage(src) {
  const img = document.createElement("img")
  img.src = src
  img.alt = ""
  img.width = 22
  img.height = 22
  return img
}

// Both of these give back a function that marks the picked one
function languageRow(row, languages, flagSrc, pick) {
  for (const [code, words] of Object.entries(languages)) {
    const label = document.createElement("label")
    const input = document.createElement("input")
    input.type = "radio"
    input.name = "language"
    input.value = code
    input.addEventListener("change", () => pick(code))
    const name = document.createElement("span")
    name.lang = words.lang
    name.append(flagImage(flagSrc(code)), words.name)
    label.append(input, name)
    row.append(label)
  }
  return (code) => row.querySelectorAll("input").forEach((input) => { input.checked = input.value === code })
}

function languageMenu(languages, flagSrc, pick) {
  const wrap = document.getElementById("language")
  const button = document.getElementById("language-button")
  const menu = document.getElementById("language-menu")
  const flag = document.getElementById("language-flag")

  for (const [code, words] of Object.entries(languages)) {
    const li = document.createElement("li")
    li.setAttribute("role", "none")
    const item = document.createElement("button")
    item.type = "button"
    item.setAttribute("role", "menuitemradio")
    item.dataset.code = code
    const name = document.createElement("span")
    name.textContent = words.name
    name.lang = words.lang
    item.append(flagImage(flagSrc(code)), name)
    item.addEventListener("click", () => {
      pick(code)
      toggle(false)
      button.focus()
    })
    li.append(item)
    menu.append(li)
  }

  function toggle(open) {
    menu.hidden = !open
    button.setAttribute("aria-expanded", String(open))
    if (open) menu.querySelector("[aria-checked=true]")?.focus()
  }

  button.addEventListener("click", () => toggle(menu.hidden))
  document.addEventListener("pointerdown", (e) => {
    if (!menu.hidden && !wrap.contains(e.target)) toggle(false)
  })
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !menu.hidden) {
      toggle(false)
      button.focus()
    }
  })

  return (code) => {
    flag.src = flagSrc(code)
    menu.querySelectorAll("[role=menuitemradio]").forEach((item) => {
      item.setAttribute("aria-checked", String(item.dataset.code === code))
    })
  }
}
