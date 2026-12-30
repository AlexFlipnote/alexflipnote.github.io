// The game adds its own to these
const DEFAULTS = { colours: "classic", numbers: "auto", back: 0 }
const options = {}
const form = $("options")

function loadOptions() {
  Object.assign(DEFAULTS, variant.options)
  Object.assign(options, DEFAULTS, load("options", {}))
  // High contrast is gone, don't leave anyone with blank cards
  if (options.colours === "contrast") options.colours = "classic"
}

for (let i = 0; i < BACKS; i++) {
  const label = document.createElement("label")
  const input = document.createElement("input")
  input.type = "radio"
  input.name = "back"
  input.value = i
  const back = document.createElement("span")
  back.style.backgroundPosition = backPosition(i)
  label.append(input, back)
  $("backs").append(label)
}

function picture(card, sheet = faceSheet()) {
  const el = document.createElement("span")
  el.style.backgroundImage = `url("${sheet}")`
  el.style.backgroundPosition = facePosition(card)
  return el
}

// Always the large numbers, nobody can read the normal ones this small
function showExamples() {
  const sheet = `${SHEETS}cards-${options.colours}-large.webp`
  document.querySelectorAll(".example").forEach((el) => {
    el.replaceChildren(...el.dataset.cards.split(" ").map((card) => picture(Number(card), sheet)))
  })
}

function showOptions() {
  for (const key of Object.keys(DEFAULTS)) form.elements[key].value = String(options[key])
  form.elements.back.forEach((input, i) => input.setAttribute("aria-label", words.backs[i]))
  $("next-game").hidden = variant.level(game) === variant.level(options) || isWon(game)
  $("preview").replaceChildren(...[[0, 0], [1, 11], [2, 6], [3, 12], [0, 9], [1, 10]].map(([suit, rank]) => picture(suit * 13 + rank)))
  const { played, won, best } = statsFor(variant.level(options))
  const text = t(`stats${variant.level(options)}`, { won, played })
  $("stats").textContent = played ? `${best === null ? text : t("statsBest", { stats: text, time: clock(best) })}.` : ""
}

form.addEventListener("change", () => {
  // Radio buttons only know text
  for (const [key, like] of Object.entries(DEFAULTS)) {
    const { value } = form.elements[key]
    options[key] = typeof like === "number" ? Number(value) : typeof like === "boolean" ? value === "true" : value
  }
  store("options", options)
  if (!undos.length && variant.level(game) !== variant.level(options)) variant.changeLevel()
  repaint()
  showOptions()
})
