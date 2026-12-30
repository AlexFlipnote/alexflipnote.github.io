const SHEETS = "/games/solitaire/"
// Art pixels, the sheets are twice this
const ART = { w: 71, h: 95 }
const BACKS = 8
const SLOT_CELL = BACKS
const TURN_CELL = SLOT_CELL + 1
const SHEET_CELLS = SLOT_CELL + 2

const SAVE_KEY = "solitaire-game"
const OPTIONS_KEY = "solitaire-options"
const STATS_KEY = "solitaire-stats"
const UNDO_LIMIT = 300
const DOUBLE_TAP_MS = 350
const DRAG_START = 6
const MOVE_MS = 200
const FINISH_STEP_MS = 90
// Let the last card land before breaking the news
const STUCK_WAIT_MS = 700
// Boards to look at for the early warning. Looking at more barely finds anything extra
const EARLY_LIMIT = 5000
const CASCADE_STEP_MS = 3.5
// Below this you can't read shit, so use the large numbers
const LARGE_BELOW = 72

// We are going to use this shit a lot, jQuery style time lmao
const $ = (id) => document.getElementById(id)
const board = $("board")
const reduced = matchMedia("(prefers-reduced-motion: reduce)")

function load(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback } catch { return fallback }
}
function store(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch {}
}

const options = { draw: 3, colours: "classic", numbers: "auto", back: 0, early: false, ...load(OPTIONS_KEY, {}) }
// High contrast is gone, don't leave anyone with blank cards
if (options.colours === "contrast") options.colours = "classic"
const stats = load(STATS_KEY, {})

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

const slots = Array.from({ length: 13 }, (_, pile) => {
  const el = document.createElement("div")
  el.className = "slot"
  el.dataset.pile = pile
  if (pile !== WASTE) board.append(el)
  return el
})

const cards = Array.from({ length: 52 }, (_, card) => {
  const el = document.createElement("div")
  el.className = "card"
  const face = document.createElement("div")
  face.className = "face"
  el.append(face)
  board.append(el)
  return { el, face, card, pile: STOCK, index: 0, x: 0, y: 0, down: null, looks: null, turning: null, timer: 0 }
})

const hasLargeNumbers = () => options.numbers === "large" || (options.numbers === "auto" && layout.w < LARGE_BELOW)
const faceSheet = () => `${SHEETS}cards-${options.colours}${hasLargeNumbers() ? "-large" : ""}.webp`

function paint(c, down) {
  c.down = down
  const looks = down ? `back ${options.back}` : faceSheet()
  if (c.looks === looks) return
  c.looks = looks
  c.el.classList.toggle("down", down)
  const { style } = c.face
  style.backgroundImage = `url("${down ? `${SHEETS}backs.webp` : faceSheet()}")`
  style.backgroundPosition = down
    ? `${(options.back / (SHEET_CELLS - 1)) * 100}% 0`
    : `${(rankOf(c.card) / 12) * 100}% ${(suitOf(c.card) / 3) * 100}%`
}

function paintSlot(pile) {
  const { style } = slots[pile]
  const turn = pile === STOCK && game.piles[WASTE].length > 0
  style.backgroundPosition = `${((turn ? TURN_CELL : SLOT_CELL) / (SHEET_CELLS - 1)) * 100}% 0`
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
  const across = side ? 10 : 7
  const pad = Math.min(16, W * 0.012)
  // Four cards tall, otherwise it looks like a phone game on desktop
  const tallest = H / (side ? 2.75 : 4)
  const size = cardSize(Math.min((W - pad * 2) / (across + (across - 1) * 0.07), (tallest * ART.w) / ART.h))
  const { w, h } = size
  const gap = Math.min((W - pad * 2 - w * across) / (across - 1), w * 0.24)
  const left = (W - w * across - gap * (across - 1)) / 2
  const top = side ? 8 : Math.min(18, h * 0.12)
  const ratio = devicePixelRatio || 1
  // Whole screen pixels, or it goes blurry. Again
  const snap = (v) => Math.round(v * ratio) / ratio
  const col = (i) => snap(left + i * (w + gap))
  const row = (i) => snap(top + i * (h + Math.max(4, gap * 0.8)))

  const at = []
  if (side) {
    at[STOCK] = [col(0), row(0)]
    at[WASTE] = [col(0), row(1)]
    FOUNDATIONS.forEach((f, i) => { at[f] = [col(8 + (i % 2)), row(Math.floor(i / 2))] })
    COLUMNS.forEach((c, i) => { at[c] = [col(1 + i), row(0)] })
  } else {
    at[STOCK] = [col(0), row(0)]
    at[WASTE] = [col(1), row(0)]
    FOUNDATIONS.forEach((f, i) => { at[f] = [col(3 + i), row(0)] })
    COLUMNS.forEach((c, i) => { at[c] = [col(i), row(1)] })
  }
  layout = { ...size, W, H, gap, side, at, snap }
  board.style.setProperty("--w", `${w}px`)
  board.style.setProperty("--h", `${h}px`)
  board.style.setProperty("--rendering", size.even ? "pixelated" : "auto")
  slots.forEach((el, pile) => { el.style.transform = `translate(${at[pile][0]}px, ${at[pile][1]}px)` })
}

function places(pile) {
  const { w, h, H, gap, side, at, snap } = layout
  const [x, y] = at[pile]
  const list = game.piles[pile]
  if (pile === STOCK) return list.map((_, i) => [snap(x + Math.floor(i / 8) * 1.5), snap(y - Math.floor(i / 8) * 1.5)])
  if (pile === WASTE) {
    const first = list.length - game.fan
    // Three waste cards have to fit before the first foundation
    const step = side ? Math.min(h * 0.3, (H - y - h - 4) / 2) : Math.min(w * 0.45, (w + gap * 2) / 2 - 1)
    return list.map((_, i) => {
      const out = Math.max(0, i - first) * step
      return side ? [x, snap(y + out)] : [snap(x + out), y]
    })
  }
  if (pile < COLUMNS[0]) return list.map(() => [x, y])

  const down = game.down[pile - COLUMNS[0]]
  const up = Math.max(0, list.length - down - 1)
  const room = H - y - h - 6
  const wanted = down * h * 0.12 + up * h * 0.31
  // Long columns get squished, face down cards first since nobody reads those
  let downStep = h * 0.12
  let upStep = h * 0.31
  if (wanted > room) {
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
  const over = list.filter((card) => !flown.has(card)).length - 1 - index
  if (pile === STOCK) return over > 0 && index % 8 !== 7
  if (pile === WASTE) return over > game.fan + 3
  return pile < COLUMNS[0] && over > 3
}

function render({ delay = () => 0 } = {}) {
  game.piles.forEach((list, pile) => {
    if (pile !== WASTE) paintSlot(pile)
    const spots = places(pile)
    let raised = false
    list.forEach((card, index) => {
      const c = cards[card]
      const [x, y] = spots[index]
      const moved = Math.abs(c.x - x) + Math.abs(c.y - y) > 0.5
      // Lift the cards on top of a moving one too, or it covers the ones that stayed put
      raised ||= moved
      const wait = delay(pile, index)
      const resting = isBuried(pile, index) ? "hidden" : ""
      c.pile = pile
      c.index = index
      c.el.style.visibility = moved && !flown.has(card) ? "" : resting
      c.el.classList.remove("dragging")
      c.el.classList.toggle("top-of-stock", pile === STOCK)
      c.el.style.transitionDelay = `${wait}ms`
      clearTimeout(c.timer)
      // Clicks go through a moving card, so you can spam the deck
      c.el.style.pointerEvents = moved ? "none" : ""
      if (raised) {
        c.el.style.zIndex = 100 + index
        c.timer = setTimeout(() => {
          c.el.style.zIndex = index
          // Check again, the win animation might've stolen it by now
          c.el.style.visibility = isBuried(c.pile, c.index) ? "hidden" : ""
          c.el.style.pointerEvents = ""
          c.el.style.transitionDelay = ""
        }, MOVE_MS + wait)
      } else c.el.style.zIndex = index
      put(c, x, y)
      flip(c, isDown(game, pile, index), wait)
    })
  })
  drawRings()
  $("moves").textContent = moves
  $("undo").disabled = !undos.length || busy || isWon(game)
  $("hint").disabled = busy || isWon(game)
  $("pause").disabled = isWon(game)
  $("finish").hidden = busy || !canFinish(game)
  $("hint").hidden = !$("finish").hidden
}

function repaint() {
  game.piles.forEach((list, pile) => list.forEach((card, index) => paint(cards[card], isDown(game, pile, index))))
}

function drawRings() {
  board.querySelectorAll(".ring").forEach((el) => el.classList.remove("ring", "hinted"))
  if (selected) for (const card of game.piles[selected.pile].slice(selected.index)) cards[card].el.classList.add("ring")
  if (cursor) {
    cursor.index = Math.min(cursor.index, game.piles[cursor.pile].length - 1)
    elementAt(cursor.pile, cursor.index).classList.add("ring")
  }
}

const elementAt = (pile, index) => (index >= 0 && game.piles[pile].length ? cards[game.piles[pile][index]].el : slots[pile === WASTE ? STOCK : pile])

// Playing

const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`

function save() {
  store(SAVE_KEY, isWon(game) || gameOver ? null : { game, undos, moves, seconds, firstDeck })
}

// Another tab might've saved a better time since, so look again or we wipe it
function statsFor(draw) {
  Object.assign(stats, load(STATS_KEY, {}))
  return (stats[draw] ??= { played: 0, won: 0, best: null })
}

// Anything in here is one undo
function step(change) {
  const before = copy(game)
  if (change() === false) return false
  if (moves === 0 && !undos.length && !game.cheated) {
    statsFor(game.draw).played++
    store(STATS_KEY, stats)
  }
  // They went back and tried something else, so they get told again
  if (options.early && undone) toldStuck = false
  undone = false
  gameOver = false
  undos.push(before)
  if (undos.length > UNDO_LIMIT) undos.shift()
  moves++
  selected = null
  render()
  save()
  if (isWon(game)) win()
  else lookIfStuck()
  return true
}

function play(from, index, to) {
  const card = game.piles[from][index]
  if (!canMove(game, from, index, to)) return false
  step(() => move(game, from, index, to))
  say(t("moved", { card: nameOf(card), place: pileName(to) }))
  return true
}

function drawStock() {
  if (busy || isWon(game)) return
  const turned = !game.piles[STOCK].length
  if (!step(() => drawCards(game))) return
  say(turned ? t("turned") : nameOf(last(game.piles[WASTE])))
}

function undo() {
  if (!undos.length || busy || isWon(game)) return
  game = undos.pop()
  undone = true
  gameOver = false
  moves++
  selected = null
  render()
  save()
  lookIfStuck()
  say(t("undone"))
}

// Stuck

let looking = false
let lookAgain = false
let toldAt = 0
// Only nag once
let toldStuck = false
let undone = false
// Leave now and you come back to a new game. Not with the early warning, that one lets you keep playing
let gameOver = false

// In small bites so nothing stutters. Undefined if it stopped early
async function inBites(search, wanted = () => true) {
  while (wanted()) {
    const pause = performance.now() + 6
    while (performance.now() < pause) {
      const { done, value } = search.next()
      if (done) return value
    }
    await wait(0)
  }
}

// Moving doesn't cancel it, or fast players never get told. It just looks again after
async function lookIfStuck(after = STUCK_WAIT_MS) {
  lookAgain = true
  if (looking) return
  looking = true
  while (lookAgain) {
    lookAgain = false
    await wait(after)
    await look()
  }
  looking = false
}

async function look() {
  if (isWon(game) || document.querySelector("dialog[open]")) return
  const playing = game
  const { early } = options
  const board = copy(game)
  // Moves change the same game, only undo and new games swap it out. So if this board is stuck, the ones after it are too
  const current = () => game === playing && options.early === early
  // Telling everyone early only confused people, so you have to ask for it
  let stuck = early && (await inBites(searchWin(board, EARLY_LIMIT), current)) === false
  if (!stuck && current() && !findHint(board)) stuck = await inBites(searchStuck(board), current)
  // Don't pop up while they're holding a card
  while (stuck && current() && (press || busy)) await wait(50)
  if (!current()) return
  // The early search can give up, so not finding anything doesn't mean you're saved
  if (!stuck && !early) toldStuck = false
  if (!stuck || toldStuck) return
  // No spoilers, let them see for themselves that the deck is useless
  if (!early && !sawDeck(game, undos)) return
  if (document.querySelector("dialog[open]")) return
  toldStuck = true
  gameOver = !options.early
  save()
  $("stuck-keep").hidden = !options.early
  // Not over yet with the early warning, so no score
  $("stuck-score").hidden = options.early
  $("stuck-time").textContent = clock(seconds)
  $("stuck-moves").textContent = moves
  $("stuck-top").textContent = `${FOUNDATIONS.reduce((sum, f) => sum + game.piles[f].length, 0)}/52`
  toldAt = performance.now()
  $("stuck-dialog").showModal()
}

// Boards we already sent them back to
const wentBackTo = new Set()

// Undo until it can be won again
async function goBack() {
  const playing = game
  busy = true
  const to = await inBites(searchBack(undos, EARLY_LIMIT, wentBackTo), () => game === playing)
  if (game !== playing) return
  busy = false
  if (to >= 0) {
    wentBackTo.add(boardKey(boardOf(undos[to]), undos[to].draw))
    moves += undos.length - to
    game = undos[to]
    undos.length = to
    selected = null
    toldStuck = false
    undone = false
    save()
    say(t("undone"))
  }
  render()
}

function sendAway(pile, index) {
  if (!canLift(game, pile, index)) return false
  const up = foundationFor(game, pile, index)
  if (up !== undefined) return play(pile, index, up)
  if (FOUNDATIONS.includes(pile)) return false
  // Empty columns last, and stop moving kings back and forth between them for no reason
  const to = COLUMNS.filter((c) => canMove(game, pile, index, c)).sort((a, b) => game.piles[b].length - game.piles[a].length)[0]
  if (to === undefined || (index === 0 && pile >= COLUMNS[0] && !game.piles[to].length)) return false
  return play(pile, index, to)
}

const wait = (ms) => new Promise((done) => setTimeout(done, ms))

// With draw, it plays the stock too until it's won
async function sendAll(withStock = false) {
  if (busy || isWon(game) || !(nextUp(game) || withStock)) return
  const playing = game
  busy = true
  while (game === playing && !isWon(game)) {
    const up = nextUp(game)
    if (up) step(() => move(game, ...up))
    else if (!withStock || !step(() => drawCards(game))) break
    await wait(reduced.matches ? 0 : FINISH_STEP_MS)
  }
  if (game !== playing) return
  busy = false
  render()
}

let plan = new Map()

async function hint() {
  if (busy || isWon(game)) return
  let found = plan.get(planKey(game)) ?? findHint(game)
  if (!found) {
    const [playing, before] = [game, moves]
    const current = () => game === playing && moves === before && !busy
    const better = await inBites(searchPlan(copy(game)), current)
    if (!current() || press || document.querySelector("dialog[open]")) return
    if (better) plan = better
    found = plan.get(planKey(game))
  }
  if (!found) {
    found = lastResort(game)
    // Tell them again if it really is over
    if (toldStuck || !found) {
      toldStuck = false
      lookIfStuck(0)
    }
    if (!found) return
  }
  selected = null
  cursor = null
  drawRings()
  const els = found === "draw"
    ? [elementAt(STOCK, game.piles[STOCK].length - 1)]
    : [...game.piles[found[0]].slice(found[1]).map((card) => cards[card].el), elementAt(found[2], game.piles[found[2]].length - 1)]
  void board.offsetWidth
  els.forEach((el) => el.classList.add("ring", "hinted"))
  clearTimeout(hint.timer)
  hint.timer = setTimeout(drawRings, 1700)
  say(found === "draw" ? t("tryDeck") : t("tryMove", { card: nameOf(game.piles[found[0]][found[1]]), place: pileName(found[2]) }))
}

// Finding a good deck can take half a second on an old phone, so have the next one ready
let spareDeck = null
let findingSpare = false

async function findSpare() {
  if (spareDeck || findingSpare) return
  findingSpare = true
  // Let the cards land first
  await wait(1000)
  spareDeck = await inBites(searchDeck())
  findingSpare = false
}

function newDeck() {
  let deck = spareDeck
  spareDeck = null
  // Too fast for us, find one right now
  for (const search = searchDeck(); !deck;) deck = search.next().value
  return deck
}

function start(deck = newDeck()) {
  stopCascade()
  busy = false
  firstDeck = deck
  game = deal(deck, options.draw)
  gameOver = false
  undos = []
  moves = 0
  seconds = 0
  selected = null
  cursor = null
  $("time").textContent = clock(0)
  const [x, y] = layout.at[STOCK]
  board.classList.add("still")
  for (const c of cards) {
    c.turning?.cancel()
    paint(c, true)
    put(c, x, y)
  }
  void board.offsetWidth
  board.classList.remove("still")
  render({ delay: (pile, index) => (pile >= COLUMNS[0] && !reduced.matches ? (index * 7 + pile - COLUMNS[0]) * 18 : 0) })
  save()
  toldStuck = false
  undone = false
  wentBackTo.clear()
  plan.clear()
  lookIfStuck()
  findSpare()
}

function askNew() {
  if (!undos.length || isWon(game)) return start()
  if (!document.querySelector("dialog[open]")) $("new-dialog").showModal()
}

function pause() {
  if (isWon(game) || document.querySelector("dialog[open]")) return
  $("pause-time").textContent = clock(seconds)
  $("pause-moves").textContent = moves
  $("pause-dialog").showModal()
}

// Only pausing stops it, since that hides the cards. The rest would be free time to think
setInterval(() => {
  if (!undos.length || isWon(game) || document.hidden || $("pause-dialog").open || $("stuck-dialog").open) return
  seconds++
  $("time").textContent = clock(seconds)
}, 1000)

// Words

const pileName = (pile) => (pile >= COLUMNS[0] ? t("column", { n: pile - COLUMNS[0] + 1 }) : t(pile === STOCK ? "deck" : pile === WASTE ? "drawn" : "theTop"))

function say(text) { $("live").textContent = sentence(text) }

// Mouse and touch

let press = null
let lastTap = { card: null, time: 0 }

function tap(pile, index, card, time) {
  const again = card !== null && lastTap.card === card && time - lastTap.time < DOUBLE_TAP_MS
  lastTap = { card: again ? null : card, time }
  if (pile === STOCK) return drawStock()
  if (again && canLift(game, pile, index)) {
    selected = null
    if (!sendAway(pile, index)) drawRings()
    return
  }
  choose(pile, index)
}

function choose(pile, index) {
  if (selected && selected.pile !== pile && play(selected.pile, selected.index, pile)) return
  const same = selected && selected.pile === pile && selected.index === index
  selected = !same && canLift(game, pile, index) ? { pile, index } : null
  drawRings()
  if (selected) say(t("pickedUp", { card: nameOf(game.piles[pile][index]) }))
}

board.addEventListener("pointerdown", (e) => {
  if (e.button !== 0 || press || busy || isWon(game)) return
  cursor = null
  const el = e.target.closest(".card, .slot")
  if (!el) {
    selected = null
    return drawRings()
  }
  const c = cards.find((c) => c.el === el)
  const pile = c ? c.pile : Number(el.dataset.pile)
  const index = c ? c.index : -1
  press = { id: e.pointerId, x: e.clientX, y: e.clientY, pile, index, card: c?.card ?? null, held: null }
  board.setPointerCapture(e.pointerId)
})

board.addEventListener("pointermove", (e) => {
  if (e.pointerId !== press?.id) return
  const dx = e.clientX - press.x
  const dy = e.clientY - press.y
  if (!press.held) {
    if (Math.hypot(dx, dy) < DRAG_START || !canLift(game, press.pile, press.index)) return
    selected = null
    drawRings()
    press.held = game.piles[press.pile].slice(press.index).map((card, i) => {
      const c = cards[card]
      clearTimeout(c.timer)
      c.el.classList.add("dragging")
      c.el.style.transitionDelay = ""
      c.el.style.zIndex = 200 + i
      return { c, x: c.x, y: c.y }
    })
  }
  for (const { c, x, y } of press.held) put(c, x + dx, y + dy)
})

// Whichever pile you're covering the most
function dropTarget({ pile, index, held }) {
  const { w, h, at } = layout
  const { x, y } = held[0].c
  let best = { area: 0 }
  for (const to of [...FOUNDATIONS, ...COLUMNS]) {
    if (!canMove(game, pile, index, to)) continue
    const spot = last(places(to)) ?? at[to]
    const area = Math.max(0, w - Math.abs(x - spot[0])) * Math.max(0, h * 1.3 - Math.abs(y - spot[1]))
    if (area > best.area) best = { area, to }
  }
  return best.to
}

function release(e) {
  if (e.pointerId !== press?.id) return
  const done = press
  press = null
  if (!done.held) {
    if (e.type === "pointerup") tap(done.pile, done.index, done.card, e.timeStamp)
    return
  }
  const to = e.type === "pointerup" ? dropTarget(done) : undefined
  if (to === undefined || !play(done.pile, done.index, to)) render()
}

board.addEventListener("pointerup", release)
board.addEventListener("pointercancel", release)

// Right click sends everything up, like on Windows. Long press on phones lands here too, thanks for that
board.addEventListener("contextmenu", (e) => {
  e.preventDefault()
  if (e.pointerType !== "touch" && !press) sendAll()
})

// Keyboard

function moveCursor(key) {
  const row = [STOCK, WASTE, null, ...FOUNDATIONS]
  const top = (pile) => game.piles[pile].length - 1
  if (!cursor) return (cursor = { pile: COLUMNS[0], index: top(COLUMNS[0]) })
  const { pile, index } = cursor
  const inColumns = pile >= COLUMNS[0]
  if (key === "ArrowLeft" || key === "ArrowRight") {
    const line = inColumns ? COLUMNS : row.filter((p) => p !== null)
    const next = line[(line.indexOf(pile) + (key === "ArrowLeft" ? line.length - 1 : 1)) % line.length]
    cursor = { pile: next, index: top(next) }
  } else if (key === "ArrowUp" && inColumns) {
    if (index > game.down[pile - COLUMNS[0]]) cursor.index--
    else {
      const above = row[pile - COLUMNS[0]] ?? WASTE
      cursor = { pile: above, index: top(above) }
    }
  } else if (key === "ArrowDown") {
    if (!inColumns) {
      const below = COLUMNS[row.indexOf(pile)]
      cursor = { pile: below, index: top(below) }
    } else if (index < top(pile)) cursor.index++
  }
}

const KEYS = {
  d: drawStock,
  " ": drawStock,
  u: undo,
  z: undo,
  h: hint,
  n: askNew,
  p: pause,
  a: () => sendAll(),
  f: () => cursor && sendAway(cursor.pile, cursor.index),
  escape: () => {
    if (skipCascade) return skipCascade()
    selected = null
    cursor = null
    drawRings()
  },
  enter: () => {
    if (!cursor) return
    if (cursor.pile === STOCK) return drawStock()
    choose(cursor.pile, cursor.index)
    cursor.index = game.piles[cursor.pile].length - 1
    drawRings()
  }
}

document.addEventListener("keydown", (e) => {
  if (e.altKey || document.querySelector("dialog[open]") || press || !$("language-menu").hidden) return
  const key = e.key.toLowerCase()
  if (e.ctrlKey || e.metaKey) {
    if (key !== "z" || e.shiftKey) return
  } else if ((key === "enter" || key === " ") && e.target.closest?.("button")) return
  if (e.key.startsWith("Arrow")) {
    if (busy || isWon(game)) return
    moveCursor(e.key)
    drawRings()
    const card = game.piles[cursor.pile][cursor.index]
    const place = pileName(cursor.pile)
    say(card === undefined ? t("emptyPlace", { place }) : cursor.pile === STOCK ? place : t("cardAt", { card: nameOf(card), place }))
  } else if (KEYS[key]) {
    if (busy && key !== "n" && key !== "p") return
    KEYS[key]()
  } else return
  e.preventDefault()
})

// Winning

let skipCascade = null
let redrawCascade = null

function win() {
  const record = statsFor(game.draw)
  const best = !game.cheated && (record.best === null || seconds < record.best)
  if (!game.cheated) {
    record.won++
    if (best) record.best = seconds
    store(STATS_KEY, stats)
  }
  $("win-time").textContent = clock(seconds)
  $("win-moves").textContent = moves
  $("win-best").textContent = record.best === null ? "-" : clock(record.best)
  // The first win is always the fastest, so that's not much of a record
  $("win-record").hidden = !best || record.won < 2
  const won = game
  setTimeout(() => {
    if (game !== won) return
    if (reduced.matches) $("win-dialog").showModal()
    else cascade()
  }, MOVE_MS + 150)
}

// The Windows one! Kings first, bouncing off the table
function cascade() {
  const canvas = $("cascade")
  const g = canvas.getContext("2d")
  const queue = []
  for (let rank = 12; rank >= 0; rank--) for (const f of FOUNDATIONS) queue.push([f, rank])
  // Remember every damn card drawn, since resizing a canvas wipes it
  const prints = []
  let sheet = null
  let view = null
  let flying = null
  let frame = 0
  let before = null

  // Stored as parts of the screen, so they still fit after a resize
  function fit() {
    const ratio = devicePixelRatio || 1
    const table = board.getBoundingClientRect()
    canvas.width = innerWidth * ratio
    canvas.height = innerHeight * ratio
    g.imageSmoothingEnabled = !layout.even
    // Far enough apart to see the number in the corner
    const [cornerX, cornerY] = hasLargeNumbers() ? [33, 30] : [17, 18]
    view = { ratio, width: innerWidth, top: table.top, left: table.left, drop: table.height - layout.h, gapX: (layout.w * cornerX) / ART.w, gapY: (layout.h * cornerY) / ART.h }
  }

  function print({ card, x, y }) {
    const { ratio, width, top, drop } = view
    g.drawImage(sheet, rankOf(card) * ART.w * 2, suitOf(card) * ART.h * 2, ART.w * 2, ART.h * 2, Math.round(x * width * ratio), Math.round((top + y * drop) * ratio), Math.round(layout.w * ratio), Math.round(layout.h * ratio))
  }

  function launch() {
    const [f, rank] = queue.shift()
    const card = game.piles[f][rank]
    flown.add(card)
    cards[card].el.style.visibility = "hidden"
    if (rank) cards[game.piles[f][rank - 1]].el.style.visibility = ""
    const speed = (layout.w * (0.03 + Math.random() * 0.035)) / view.width
    flying = {
      card,
      x: (view.left + layout.at[f][0]) / view.width,
      y: layout.at[f][1] / view.drop,
      vx: Math.random() < 0.65 ? -speed : speed,
      vy: (-layout.h * Math.random() * 0.03) / view.drop,
      printed: null
    }
  }

  // False once we're out of cards
  function advance() {
    if (!flying) {
      if (!queue.length) return false
      launch()
    }
    const c = flying
    const { width, drop, gapX, gapY } = view
    if (!c.printed || Math.abs(c.x - c.printed.x) * width >= gapX || Math.abs(c.y - c.printed.y) * drop >= gapY) {
      c.printed = { card: c.card, x: c.x, y: c.y }
      prints.push(c.printed)
      print(c.printed)
    }
    c.vy += (layout.h * 0.0035) / drop
    c.x += c.vx
    c.y += c.vy
    if (c.y > 1) {
      c.y = 1
      c.vy *= -0.8
    }
    if (c.x < -layout.w / width || c.x > 1) flying = null
    return true
  }

  // Resizing can swap to the large numbers, which is a whole other sheet. Yes, mid animation
  function loadSheet(then) {
    const image = new Image()
    image.onload = () => {
      if (!redrawCascade) return
      sheet = image
      then()
    }
    image.src = faceSheet()
  }

  function finish() {
    cancelAnimationFrame(frame)
    skipCascade = null
    $("skip").hidden = true
    $("win-dialog").showModal()
  }

  function tick(now) {
    // Use the clock, not everyone has 60 Hz. No catching up after being in another tab
    const steps = Math.min(12, Math.round((now - (before ?? now)) / CASCADE_STEP_MS))
    if (steps || before === null) before = now
    for (let i = 0; i < steps; i++) if (!advance()) return finish()
    frame = requestAnimationFrame(tick)
  }

  // A bit per frame, or old phones just die
  function rush() {
    const until = performance.now() + 8
    while (performance.now() < until) if (!advance()) return finish()
    frame = requestAnimationFrame(rush)
  }

  skipCascade = () => {
    if (!sheet) return
    cancelAnimationFrame(frame)
    $("skip").hidden = true
    rush()
  }
  const redraw = () => {
    fit()
    prints.forEach(print)
  }
  redrawCascade = () => {
    if (!sheet) return fit()
    redraw()
    if (!sheet.src.endsWith(faceSheet())) loadSheet(redraw)
  }
  stopCascade.now = () => cancelAnimationFrame(frame)
  $("skip").hidden = false
  canvas.hidden = false
  fit()
  loadSheet(() => { frame = requestAnimationFrame(tick) })
}

function stopCascade() {
  stopCascade.now?.()
  skipCascade = null
  redrawCascade = null
  flown.clear()
  $("skip").hidden = true
  $("cascade").hidden = true
}

// Everything sent up, except the last few if you want some left
function winningPiles(left) {
  const piles = Array.from({ length: 13 }, () => [])
  for (let i = 0; i < 52; i++) {
    const card = (i % 4) * 13 + Math.floor(i / 4)
    piles[i < 52 - left ? FOUNDATIONS[i % 4] : COLUMNS[51 - i]].push(card)
  }
  return piles
}

// Up to 5 is done, the 6s are buried, and kings and 10s in front don't fit on anything
function losingPiles() {
  const piles = Array.from({ length: 13 }, () => [])
  const front = [12, 9, 25, 22, 38, 35, 51]
  for (let i = 0; i < 52; i++) {
    const card = (i % 4) * 13 + Math.floor(i / 4)
    if (i < 20) piles[FOUNDATIONS[i % 4]].push(card)
    else if (!front.includes(card)) piles[COLUMNS[i % 7]].push(card)
  }
  front.forEach((card, i) => piles[COLUMNS[i]].push(card))
  return piles
}

// Localhost only, nice try. debug("win"), debug("win", 3) leaves three cards, debug("lose"). Doesn't touch your stats
if (["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)) window.debug = (what, left = 0) => {
  if (!["win", "lose"].includes(what)) return 'debug("win"), debug("win", 3) or debug("lose")'
  const lose = what === "lose"
  const count = Math.max(0, Math.min(COLUMNS.length, Math.floor(left) || 0))
  document.querySelectorAll("dialog[open]").forEach((dialog) => dialog.close())
  stopCascade()
  const piles = lose ? losingPiles() : winningPiles(count)
  game = { piles, down: COLUMNS.map((c) => (lose ? piles[c].length - 1 : 0)), fan: 0, draw: options.draw, cheated: true }
  gameOver = false
  undos = []
  selected = null
  cursor = null
  busy = false
  toldStuck = false
  render()
  save()
  if (isWon(game)) win()
  if (lose) lookIfStuck()
  return lose ? "Oh no, anyway" : count ? `${count} to go` : "You cheater!"
}

// Buttons and options

$("new").addEventListener("click", askNew)
$("skip").addEventListener("click", () => skipCascade?.())
$("win-dialog").addEventListener("close", () => {
  const { returnValue } = $("win-dialog")
  $("win-dialog").returnValue = ""
  if (returnValue === "again") start()
})
$("undo").addEventListener("click", undo)
$("hint").addEventListener("click", hint)
$("finish").addEventListener("click", () => sendAll(true))
$("pause").addEventListener("click", pause)
$("pause-dialog").addEventListener("keydown", (e) => {
  if (e.key.toLowerCase() !== "p" || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
  e.preventDefault()
  // Or it goes on to the document and pauses again
  e.stopPropagation()
  $("pause-dialog").close()
})
$("help").addEventListener("click", () => {
  showExamples()
  $("help-dialog").showModal()
  // It remembers where you scrolled to last time
  $("help-dialog").querySelector(".dialog-body").scrollTop = 0
})
$("settings").addEventListener("click", () => {
  showOptions()
  $("settings-dialog").showModal()
  $("options").scrollTop = 0
})
$("new-dialog").addEventListener("close", () => {
  const { returnValue } = $("new-dialog")
  $("new-dialog").returnValue = ""
  if (returnValue === "new") start()
  if (returnValue === "same") start(firstDeck)
})
// It can pop up mid click now, don't let that one pick a button
$("stuck-dialog").addEventListener("submit", (e) => {
  if (performance.now() - toldAt < 500) e.preventDefault()
})
$("stuck-dialog").addEventListener("close", () => {
  const { returnValue } = $("stuck-dialog")
  $("stuck-dialog").returnValue = ""
  if (returnValue === "back") goBack()
  if (returnValue === "new") start()
  if (returnValue === "same") start(firstDeck)
})

// Not the stuck one, you have to pick something there
document.querySelectorAll("dialog:not(#stuck-dialog)").forEach((dialog) => {
  // It doesn't look while one is open, and they might've just asked for the early warning
  dialog.addEventListener("close", () => lookIfStuck())
  dialog.addEventListener("click", (e) => {
    const r = dialog.getBoundingClientRect()
    const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom
    if (e.target === dialog && !inside) dialog.close()
  })
})

const form = $("options")

for (let i = 0; i < BACKS; i++) {
  const label = document.createElement("label")
  const input = document.createElement("input")
  input.type = "radio"
  input.name = "back"
  input.value = i
  const back = document.createElement("span")
  back.style.backgroundPosition = `${(i / (SHEET_CELLS - 1)) * 100}% 0`
  label.append(input, back)
  $("backs").append(label)
}

function picture(card, sheet = faceSheet()) {
  const el = document.createElement("span")
  el.style.backgroundImage = `url("${sheet}")`
  el.style.backgroundPosition = `${(rankOf(card) / 12) * 100}% ${(suitOf(card) / 3) * 100}%`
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
  for (const key of ["draw", "early", "colours", "numbers", "back"]) form.elements[key].value = String(options[key])
  form.elements.back.forEach((input, i) => input.setAttribute("aria-label", words.backs[i]))
  $("draw-note").hidden = game.draw === options.draw || isWon(game)
  $("preview").replaceChildren(...[[0, 0], [1, 11], [2, 6], [3, 12], [0, 9], [1, 10]].map(([suit, rank]) => picture(suit * 13 + rank)))
  const { played, won, best } = statsFor(options.draw)
  const text = t(options.draw === 3 ? "statsThree" : "statsOne", { won, played })
  $("stats").textContent = played ? `${best === null ? text : t("statsBest", { stats: text, time: clock(best) })}.` : ""
}

form.addEventListener("change", () => {
  options.draw = Number(form.elements.draw.value)
  options.early = form.elements.early.value === "true"
  options.colours = form.elements.colours.value
  options.numbers = form.elements.numbers.value
  options.back = Number(form.elements.back.value)
  store(OPTIONS_KEY, options)
  if (!undos.length) {
    game.draw = options.draw
    save()
  }
  repaint()
  showOptions()
})

function resize() {
  // Put held cards back first, or they jump
  press = null
  measure()
  repaint()
  board.classList.add("still")
  render()
  void board.offsetWidth
  board.classList.remove("still")
  redrawCascade?.()
}

measure()
const saved = load(SAVE_KEY, null)
const restored = saved?.game?.piles?.flat().length === 52
if (restored) {
  ({ game, undos, moves, seconds, firstDeck } = saved)
  $("time").textContent = clock(seconds)
  resize()
  lookIfStuck()
  findSpare()
} else start()

showBoard(["backs.webp", "grass.webp"].map((file) => SHEETS + file).concat(faceSheet())).then(() => {
  // Nobody saw the first deal, so do it again
  if (!restored && !undos.length) start(firstDeck)
})

new ResizeObserver(() => {
  if (board.clientWidth !== layout.W || board.clientHeight !== layout.H) resize()
}).observe(board)
addEventListener("pagehide", save)
// The back button can bring the whole page back as it was, game over and all
addEventListener("pageshow", (e) => {
  if (!e.persisted || !gameOver) return
  document.querySelectorAll("dialog[open]").forEach((dialog) => dialog.close())
  start()
})

// Grab the other sheets early, or the cards vanish for a bit when you change colours
addEventListener("load", () => {
  for (const { value } of form.elements.colours) {
    for (const size of ["", "-large"]) loadImage(`${SHEETS}cards-${value}${size}.webp`)
  }
})
