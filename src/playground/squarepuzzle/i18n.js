// English is written into the page itself, the others swap in over it
const LANGUAGES = {
  "en-gb": {
    name: "English",
    lang: "en",
    title: "Square Puzzle",
    howToPlay: "How to play",
    resetTimer: "Reset timer",
    shuffle: "Shuffle",
    solved: "Solved!",
    madeIn: "Square made in",
    playAgain: "Play again",
    resetTitle: "Reset?",
    resetText: "Are you sure you want to reset? The timer goes back to 0:00 and the pieces get shuffled.",
    cancel: "Cancel",
    reset: "Reset",
    goal: "Fit all six pieces together into one square.",
    ruleSquare: "It has to be a square, not a rectangle",
    ruleEvery: "Every piece has to be used",
    ruleTurn: "Pieces can be rotated and flipped however you like",
    ruleGaps: "There can't be any gaps",
    ruleOverlap: "Pieces can't overlap each other",
    controls: "Controls",
    move: "Move",
    rotate: "Rotate",
    flip: "Flip",
    drag: "Drag a piece",
    rotateMouse: "Scroll over it, or press R",
    flipMouse: "Double-click it, or press F",
    rotateTouch: "Twist it with two fingers",
    flipTouch: "Double-tap it",
    gotIt: "Got it",
    language: "Language"
  },
  "nb-no": {
    name: "Norsk",
    lang: "nb",
    title: "Kvadratpuslespill",
    howToPlay: "Slik spiller du",
    resetTimer: "Nullstill tiden",
    shuffle: "Bland",
    solved: "Løst!",
    madeIn: "Kvadrat laget på",
    playAgain: "Spill igjen",
    resetTitle: "Nullstille?",
    resetText: "Er du sikker på at du vil nullstille? Tiden går tilbake til 0:00 og brikkene blandes.",
    cancel: "Avbryt",
    reset: "Nullstill",
    goal: "Sett sammen alle de seks brikkene til ett kvadrat.",
    ruleSquare: "Det må være et kvadrat, ikke et rektangel",
    ruleEvery: "Alle brikkene må brukes",
    ruleTurn: "Brikkene kan roteres og snus akkurat som du vil",
    ruleGaps: "Det kan ikke være noen hull",
    ruleOverlap: "Brikkene kan ikke overlappe hverandre",
    controls: "Kontroller",
    move: "Flytt",
    rotate: "Roter",
    flip: "Snu",
    drag: "Dra en brikke",
    rotateMouse: "Scroll over den, eller trykk R",
    flipMouse: "Dobbeltklikk på den, eller trykk F",
    rotateTouch: "Vri den med to fingre",
    flipTouch: "Dobbelttrykk på den",
    gotIt: "Skjønner",
    language: "Språk"
  },
  "es-es": {
    name: "Español",
    lang: "es",
    title: "Puzle cuadrado",
    howToPlay: "Cómo jugar",
    resetTimer: "Reiniciar el tiempo",
    shuffle: "Mezclar",
    solved: "¡Resuelto!",
    madeIn: "Cuadrado hecho en",
    playAgain: "Jugar otra vez",
    resetTitle: "¿Reiniciar?",
    resetText: "¿Seguro que quieres reiniciar? El tiempo vuelve a 0:00 y las piezas se vuelven a mezclar.",
    cancel: "Cancelar",
    reset: "Reiniciar",
    goal: "Junta las seis piezas para formar un cuadrado.",
    ruleSquare: "Tiene que ser un cuadrado, no un rectángulo",
    ruleEvery: "Hay que usar todas las piezas",
    ruleTurn: "Puedes girar y voltear las piezas como quieras",
    ruleGaps: "No puede quedar ningún hueco",
    ruleOverlap: "Las piezas no pueden solaparse",
    controls: "Controles",
    move: "Mover",
    rotate: "Girar",
    flip: "Voltear",
    drag: "Arrastra una pieza",
    rotateMouse: "Usa la rueda del ratón sobre ella, o pulsa R",
    flipMouse: "Haz doble clic en ella, o pulsa F",
    rotateTouch: "Gírala con dos dedos",
    flipTouch: "Tócala dos veces",
    gotIt: "Entendido",
    language: "Idioma"
  }
}

const LANGUAGE_KEY = "squarepuzzle-language"

setupLanguage()

function setupLanguage() {
  const wrap = document.getElementById("language")
  const button = document.getElementById("language-button")
  const menu = document.getElementById("language-menu")
  const flag = document.getElementById("language-flag")
  const flagSrc = (code) => `/playground/squarepuzzle/flags/${code}.svg`

  // Storage throws in some private modes
  const saved = (() => {
    try { return localStorage.getItem(LANGUAGE_KEY) } catch { return null }
  })()

  function detect() {
    for (const tag of navigator.languages ?? [navigator.language]) {
      const base = tag.toLowerCase().split("-")[0]
      // Nynorsk and plain "no" read Bokmål fine
      if (["nb", "nn", "no"].includes(base)) return "nb-no"
      if (base === "es") return "es-es"
      if (base === "en") return "en-gb"
    }
    return "en-gb"
  }

  function apply(code) {
    const words = LANGUAGES[code]
    document.documentElement.lang = words.lang
    document.title = document.title.replace(/^.*?(?= - |$)/, words.title)
    document.querySelectorAll("[data-i18n]").forEach((el) => { el.textContent = words[el.dataset.i18n] })
    document.querySelectorAll("[data-i18n-label]").forEach((el) => el.setAttribute("aria-label", words[el.dataset.i18nLabel]))
    flag.src = flagSrc(code)
    menu.querySelectorAll("[role=menuitemradio]").forEach((item) => {
      item.setAttribute("aria-checked", String(item.dataset.code === code))
    })
  }

  for (const [code, words] of Object.entries(LANGUAGES)) {
    const li = document.createElement("li")
    li.setAttribute("role", "none")
    const item = document.createElement("button")
    item.type = "button"
    item.setAttribute("role", "menuitemradio")
    item.dataset.code = code
    const img = document.createElement("img")
    img.src = flagSrc(code)
    img.alt = ""
    img.width = 22
    img.height = 22
    const name = document.createElement("span")
    name.textContent = words.name
    name.lang = words.lang
    item.append(img, name)
    item.addEventListener("click", () => {
      try { localStorage.setItem(LANGUAGE_KEY, code) } catch {}
      apply(code)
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

  apply(LANGUAGES[saved] ? saved : detect())
}
