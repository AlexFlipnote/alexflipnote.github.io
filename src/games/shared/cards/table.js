// Everything you see on the table. The game itself is in rules.js, and script.js hands over a variant with whatever
// it does differently, see start.js for what goes in there
const SHEETS = "/games/shared/cards/"
// Art pixels, the sheets are twice this
const ART = { w: 71, h: 95 }
const BACKS = 8
const SLOT_CELL = BACKS
const TURN_CELL = SLOT_CELL + 1
const SHEET_CELLS = SLOT_CELL + 2

const MOVE_MS = 200
// Below this you can't read shit, so use the large numbers
const LARGE_BELOW = 72

// We are going to use this shit a lot, jQuery style time lmao
const $ = (id) => document.getElementById(id)
const board = $("board")
const reduced = matchMedia("(prefers-reduced-motion: reduce)")
const isDialogOpen = () => Boolean(document.querySelector("dialog[open]"))

let variant
let game
let undos = []
let moves = 0
let seconds = 0
let firstDeck
let selected = null
let cursor = null
let busy = false
let layout

// Cards

const slots = []
const pool = []
// Same ones as in the pool, but by card
let cards = []

function makeTable() {
  for (let pile = 0; pile <= last(COLUMNS); pile++) {
    const el = document.createElement("div")
    el.className = "slot"
    el.dataset.pile = pile
    if (pile !== variant.waste) board.append(el)
    slots.push(el)
  }
  for (let i = 0; i < variant.cards; i++) {
    const el = document.createElement("div")
    el.className = "card"
    const face = document.createElement("div")
    face.className = "face"
    el.append(face)
    board.append(el)
    pool.push({ el, face, card: i, pile: STOCK, index: 0, x: 0, y: 0, down: null, looks: null, turning: null, timer: 0, landing: 0 })
  }
}

function useCards(list) {
  cards = []
  pool.forEach((c, i) => {
    c.card = list[i]
    cards[c.card] = c
  })
}

const hasLargeNumbers = () => options.numbers === "large" || (options.numbers === "auto" && layout.w < LARGE_BELOW)
const faceSheet = () => `${SHEETS}cards-${options.colours}${hasLargeNumbers() ? "-large" : ""}.webp`
const facePosition = (card) => `${(rankOf(card) / 12) * 100}% ${(suitOf(card) / 3) * 100}%`
const backPosition = (cell) => `${(cell / (SHEET_CELLS - 1)) * 100}% 0`

function paint(c, down) {
  c.down = down
  const looks = down ? `back ${options.back}` : `${c.card} ${faceSheet()}`
  if (c.looks === looks) return
  c.looks = looks
  c.el.classList.toggle("down", down)
  c.face.style.backgroundImage = `url("${down ? `${SHEETS}backs.webp` : faceSheet()}")`
  c.face.style.backgroundPosition = down ? backPosition(options.back) : facePosition(c.card)
}

function paintSlot(pile) {
  const turn = pile === STOCK && variant.waste !== undefined && game.piles[variant.waste].length > 0
  slots[pile].style.backgroundPosition = backPosition(turn ? TURN_CELL : SLOT_CELL)
}

// Layout

// Whole pixels if it's close enough, blurry pixel art makes me sad
function cardSize(widest) {
  const ratio = devicePixelRatio || 1
  const scale = (widest * ratio) / ART.w
  const whole = Math.floor(scale)
  const even = whole >= 1 && whole / scale > (widest < 80 ? 0.9 : 0.74)
  const w = even ? (whole * ART.w) / ratio : widest
  return { w, h: (w * ART.h) / ART.w, even }
}

function measure() {
  const W = board.clientWidth
  const H = board.clientHeight
  // Sideways phones have no height at all, so the deck and foundations go on the sides
  const side = H < 480 && W > H * 1.3
  const across = side ? variant.acrossSide : COLUMNS.length
  // Ten columns on a phone need every pixel they can get
  const cramped = !side && W / across < 45
  const pad = Math.min(16, W * (cramped ? 0.006 : 0.012))
  const tallest = H / (side ? 2.75 : variant.cardsTall)
  const size = cardSize(Math.min((W - pad * 2) / (across + (across - 1) * (cramped ? 0.03 : 0.07)), (tallest * ART.w) / ART.h))
  const { w, h } = size
  const gap = Math.min((W - pad * 2 - w * across) / (across - 1), w * 0.24)
  const left = (W - w * across - gap * (across - 1)) / 2
  const top = side ? 8 : Math.min(18, h * 0.12)
  const ratio = devicePixelRatio || 1
  // Whole screen pixels, or it goes blurry. Again
  const snap = (v) => Math.round(v * ratio) / ratio
  const col = (i) => snap(left + i * (w + gap))
  const row = (i) => snap(top + i * (h + Math.max(4, gap * 0.8)))

  layout = { ...size, W, H, gap, side, cramped, snap }
  const at = variant.arrange({ ...layout, top, col, row })
  COLUMNS.forEach((c, i) => { at[c] = side ? [col(1 + i), row(0)] : [col(i), row(1)] })
  layout.at = at
  board.style.setProperty("--w", `${w}px`)
  board.style.setProperty("--h", `${h}px`)
  board.style.setProperty("--rendering", size.even ? "pixelated" : "auto")
  slots.forEach((el, pile) => { el.style.transform = `translate(${at[pile][0]}px, ${at[pile][1]}px)` })
}

function places(pile) {
  const { h, H, cramped, at, snap } = layout
  const [x, y] = at[pile]
  const list = game.piles[pile]
  if (pile < COLUMNS[0]) {
    const spread = variant.spread(pile, list, layout)
    return list.map((_, i) => {
      const [dx, dy] = spread?.(i) ?? [0, 0]
      return [snap(x + dx), snap(y + dy)]
    })
  }

  const down = game.down[pile - COLUMNS[0]]
  const up = Math.max(0, list.length - down - 1)
  const room = H - y - h - 6
  // Small cards have the whole screen below them, so spread them out more
  let downStep = h * (cramped ? 0.2 : 0.12)
  let upStep = h * (cramped ? 0.5 : 0.31)
  // Long columns get squished, face down cards first since nobody reads those
  if (down * downStep + up * upStep > room) {
    downStep = Math.max(3, Math.min(downStep, (room - up * upStep) / (down || 1)))
    if (up) upStep = Math.min(upStep, (room - down * downStep) / up)
  }
  return list.map((_, i) => [x, snap(y + Math.min(i, down) * downStep + Math.max(0, i - down) * upStep)])
}

function put(c, x, y) {
  c.x = x
  c.y = y
  c.el.style.transform = `translate(${x}px, ${y}px)`
}

function flip(c, down, delay = 0) {
  if (c.down === down) return
  if (c.down === null || reduced.matches) return paint(c, down)
  c.down = down
  const half = { duration: MOVE_MS / 2, easing: "linear" }
  c.turning = c.face.animate([{ transform: "none" }, { transform: "scaleX(0)" }], { ...half, delay })
  c.turning.finished.then(() => {
    paint(c, c.down)
    c.turning = c.face.animate([{ transform: "scaleX(0)" }, { transform: "none" }], half)
  }, () => {})
}

// Already launched by the win animation
const flown = new Set()

// Fully covered, so don't bother drawing it. Not while things on top are still moving
function isBuried(pile, index) {
  const list = game.piles[pile]
  if (flown.has(list[index])) return true
  if (pile >= COLUMNS[0]) return false
  // Timers can be a hair early
  const now = performance.now() + 20
  const over = list.slice(index + 1).filter((card) => !flown.has(card) && cards[card].landing <= now).length
  return variant.isBuried(pile, index, over) ?? over > 3
}

function render(delay = variant.delay ?? (() => 0)) {
  // Everything goes back to its pile, so whatever they were holding isn't in their hand anymore
  press = null
  const now = performance.now()
  game.piles.forEach((list, pile) => {
    if (pile !== variant.waste) paintSlot(pile)
    const spots = places(pile)
    let raised = false
    list.forEach((card, index) => {
      const c = cards[card]
      const [x, y] = spots[index]
      const moved = Math.abs(c.x - x) + Math.abs(c.y - y) > 0.5
      const wait = moved ? delay(pile, index) : 0
      if (moved) {
        c.landing = now + wait + MOVE_MS
        c.el.style.transitionDelay = `${wait}ms`
      }
      const moving = c.landing > now
      if (!moving) c.el.style.transitionDelay = ""
      // Lift the cards on top of a moving one too, or it covers the ones that stayed put
      raised ||= moving
      c.pile = pile
      c.index = index
      c.el.classList.remove("dragging")
      c.el.classList.toggle("top-of-stock", pile === STOCK)
      clearTimeout(c.timer)
      // Clicks go through a moving card, so you can spam the deck
      c.el.style.pointerEvents = moving ? "none" : ""
      if (raised) {
        c.el.style.zIndex = 100 + index
        c.timer = setTimeout(() => {
          c.el.style.zIndex = index
          // Check again, the win animation might've stolen it by now
          c.el.style.visibility = isBuried(c.pile, c.index) ? "hidden" : ""
          c.el.style.pointerEvents = ""
          c.el.style.transitionDelay = ""
        }, Math.max(MOVE_MS, c.landing - now))
      } else c.el.style.zIndex = index
      put(c, x, y)
      flip(c, isDown(game, pile, index), wait)
    })
  })
  for (const c of pool) c.el.style.visibility = isBuried(c.pile, c.index) && (c.landing <= now || flown.has(c.card)) ? "hidden" : ""
  drawRings()
  $("moves").textContent = moves
  $("undo").disabled = !undos.length || busy || isWon(game)
  $("hint").disabled = busy || isWon(game)
  $("pause").disabled = isWon(game)
  variant.rendered?.()
}

function repaint() {
  game.piles.forEach((list, pile) => list.forEach((card, index) => paint(cards[card], isDown(game, pile, index))))
}

const elementAt = (pile, index) => (index >= 0 && game.piles[pile].length ? cards[game.piles[pile][index]].el : slots[pile === variant.waste ? STOCK : pile])

function drawRings() {
  board.querySelectorAll(".ring").forEach((el) => el.classList.remove("ring", "hinted"))
  if (selected) for (const card of game.piles[selected.pile].slice(selected.index)) cards[card].el.classList.add("ring")
  if (cursor) {
    // Only columns have more than the front card to pick, and nothing face down
    const top = game.piles[cursor.pile].length - 1
    cursor.index = cursor.pile < COLUMNS[0] ? top : Math.min(Math.max(cursor.index, game.down[cursor.pile - COLUMNS[0]]), top)
    elementAt(cursor.pile, cursor.index).classList.add("ring")
  }
}

let blinking = 0

function blink(els) {
  selected = null
  drawRings()
  // Hide the cursor for a bit, but don't lose it, or keyboard players start over at the first column
  board.querySelectorAll(".ring").forEach((el) => el.classList.remove("ring"))
  void board.offsetWidth
  els.forEach((el) => el.classList.add("ring", "hinted"))
  clearTimeout(blinking)
  blinking = setTimeout(drawRings, 1700)
}
