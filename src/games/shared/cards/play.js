// Moves, undo, the clock, hints and finding out you're stuck
const UNDO_LIMIT = 300
// Let the last card land before breaking the news
const STUCK_WAIT_MS = 700

const wait = (ms) => new Promise((done) => setTimeout(done, ms))
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`

function load(key, fallback) {
  try { return JSON.parse(localStorage.getItem(`${variant.id}-${key}`)) ?? fallback } catch { return fallback }
}
function store(key, value) {
  try { localStorage.setItem(`${variant.id}-${key}`, JSON.stringify(value)) } catch {}
}

// 300 whole boards is a lot to write on every move, so an undo is saved as what's different from the board after it.
// Those never change, so each one is only worked out once
const diffs = new WeakMap()

const numbersIn = (state) => Object.keys(state).filter((key) => typeof state[key] === "number")
const listsOf = (state) => [...state.piles, state.down, numbersIn(state).map((key) => state[key])]

// For every list that changed: which one, how much of it stays, how much is new, and the new part.
// One character each, starting after ! since that ends every undo. Cards are where they are on the board after,
// their own numbers go too high for that
function diffOf(before, after) {
  const cards = after.piles.flat()
  const now = listsOf(after)
  let text = ""
  listsOf(before).forEach((list, i) => {
    let same = 0
    while (same < list.length && list[same] === now[i][same]) same++
    if (same === list.length && same === now[i].length) return
    const added = list.slice(same).map((value) => (i < before.piles.length ? cards.indexOf(value) : value))
    text += String.fromCharCode(...[i, same, added.length, ...added].map((n) => n + 35))
  })
  return `${text}!`
}

function boardBefore(after, diff) {
  const cards = after.piles.flat()
  const lists = listsOf(after)
  const codes = Array.from(diff, (letter) => letter.charCodeAt(0) - 35)
  while (codes.length) {
    const [i, same, count] = codes.splice(0, 3)
    const added = codes.splice(0, count).map((n) => (i < after.piles.length ? cards[n] : n))
    lists[i] = [...lists[i].slice(0, same), ...added]
  }
  const numbers = lists.pop()
  const before = { ...after, down: [...lists.pop()], piles: lists.map((list) => [...list]) }
  numbersIn(after).forEach((key, i) => { before[key] = numbers[i] })
  return before
}

// Another tab played on since we last saved, so don't put our old game over it when we close
let savedElsewhere = false
addEventListener("storage", (e) => {
  if (e.key === `${variant.id}-game`) savedElsewhere = true
})

function save() {
  savedElsewhere = false
  if (isWon(game) || gameOver) return store("game", null)
  const history = undos.map((board, i) => {
    let diff = diffs.get(board)
    if (diff === undefined) diffs.set(board, diff = diffOf(board, undos[i + 1] ?? game))
    return diff
  }).join("")
  // An old version might still open this one, and it wants a list
  store("game", { game, undos: [], history, moves, seconds, firstDeck })
}

function isBoard({ piles, down }) {
  const list = piles.flat()
  return piles.length === last(COLUMNS) + 1 && down.length === COLUMNS.length
    && list.length === variant.cards && new Set(list).size === variant.cards && list.every((card) => Number.isInteger(card) && card >= 0)
    && down.every((count, i) => count >= 0 && count <= piles[COLUMNS[i]].length)
}

// False if there's nothing to go back to, or it's broken
function restore() {
  try {
    const saved = load("game", null)
    // Older saves have whole boards in undos
    const boards = [...saved.undos, saved.game]
    for (const diff of saved.history?.split("!").slice(0, -1).reverse() ?? []) {
      const board = boardBefore(boards[0], diff)
      diffs.set(board, `${diff}!`)
      boards.unshift(board)
    }
    if (!boards.every(isBoard) || !(variant.level(saved.game) > 0) || !Number.isInteger(saved.moves) || !Number.isInteger(saved.seconds)) return false
    if (saved.firstDeck && !isBoard(variant.deal(saved.firstDeck))) return false
    game = boards.pop()
    undos = boards;
    ({ moves, seconds, firstDeck } = saved)
    return true
  } catch {
    return false
  }
}

const stats = {}

// Another tab might've saved a better time since, so look again or we wipe it
function statsFor(level) {
  Object.assign(stats, load("stats", {}))
  return (stats[level] ??= { played: 0, won: 0, best: null })
}

// Playing

// Anything in here is one undo
function step(change, delay) {
  const before = copy(game)
  if (change() === false) return false
  if (moves === 0 && !undos.length && !game.cheated) {
    statsFor(variant.level(game)).played++
    store("stats", stats)
  }
  // They went back and tried something else, so they get told again
  if (undone && variant.nags?.()) toldStuck = false
  undone = false
  gameOver = false
  undos.push(before)
  if (undos.length > UNDO_LIMIT) undos.shift()
  moves++
  selected = null
  render(delay)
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
  if (!busy && !isWon(game)) variant.drawStock()
}

function sendAway(pile, index) {
  if (!canLift(game, pile, index)) return false
  const to = variant.bestPlace(pile, index)
  return to !== undefined && play(pile, index, to)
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

function reset() {
  stopCascade()
  busy = false
  gameOver = false
  undos = []
  selected = null
  cursor = null
  toldStuck = false
  undone = false
  plan.clear()
}

function start(deck = variant.newDeck()) {
  reset()
  firstDeck = deck
  game = variant.deal(deck)
  moves = 0
  seconds = 0
  $("time").textContent = clock(0)
  useCards(deck)
  const [x, y] = layout.at[STOCK]
  board.classList.add("still")
  for (const c of pool) {
    c.turning?.cancel()
    paint(c, true)
    put(c, x, y)
  }
  void board.offsetWidth
  board.classList.remove("still")
  render((pile, index) => (pile >= COLUMNS[0] && !reduced.matches ? (index * COLUMNS.length + pile - COLUMNS[0]) * 18 : 0))
  save()
  variant.started?.()
  lookIfStuck()
}

function askNew() {
  if (!undos.length || isWon(game)) return start()
  if (!isDialogOpen()) $("new-dialog").showModal()
}

function pause() {
  if (isWon(game) || isDialogOpen()) return
  $("pause-time").textContent = clock(seconds)
  $("pause-moves").textContent = moves
  board.classList.add("no-peeking")
  $("pause-dialog").showModal()
}

// Only pausing stops it, since that hides the cards. The rest would be free time to think
setInterval(() => {
  if (!undos.length || isWon(game) || document.hidden || $("pause-dialog").open || $("stuck-dialog").open) return
  seconds++
  $("time").textContent = clock(seconds)
}, 1000)

// Words

const pileName = (pile) => (pile >= COLUMNS[0] ? t("column", { n: pile - COLUMNS[0] + 1 }) : t(pile === STOCK ? "deck" : pile === variant.waste ? "drawn" : "theTop"))

function say(text) { $("live").textContent = sentence(text) }

// Stuck

let looking = false
let lookAgain = false
let toldAt = 0
// Only nag once
let toldStuck = false
let undone = false
// Leave now and you come back to a new game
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
  if (isWon(game) || isDialogOpen()) return
  const playing = game
  // Moves change the same game, only undo and new games swap it out. So if this board is stuck, the ones after it are too
  const current = () => game === playing
  const stuck = await variant.isStuck(copy(game), current)
  // Don't pop up while they're holding a card
  while (stuck && current() && (press || busy)) await wait(50)
  if (!current()) return
  // Undefined is a maybe, so that doesn't mean you're saved
  if (stuck === false) toldStuck = false
  if (!stuck || toldStuck || isDialogOpen()) return
  if (variant.canTell && !variant.canTell()) return
  toldStuck = true
  variant.tellStuck?.()
  save()
  $("stuck-time").textContent = clock(seconds)
  $("stuck-moves").textContent = moves
  $("stuck-top").textContent = variant.progress()
  toldAt = performance.now()
  $("stuck-dialog").showModal()
}

// Hints. A plan has one for every step, or you'd get told to put it right back

const plan = new Map()

async function hint() {
  if (busy || isWon(game)) return
  if (!plan.has(planKey(game))) {
    const [playing, before] = [game, moves]
    const current = () => game === playing && moves === before && !busy
    const better = await inBites(searchPlan(copy(game)), current)
    if (!current() || press || isDialogOpen()) return
    better?.forEach((found, key) => plan.set(key, found))
  }
  let found = plan.get(planKey(game))
  if (!found) {
    found = lastResort(game)
    // Tell them again if it really is over
    if (toldStuck || !found) {
      toldStuck = false
      lookIfStuck(0)
    }
    if (!found) return
  }
  if (found === "draw") {
    blink([elementAt(STOCK, game.piles[STOCK].length - 1)])
    say(t("tryDeck"))
    return
  }
  const [from, index, to] = found
  blink([...game.piles[from].slice(index).map((card) => cards[card].el), elementAt(to, game.piles[to].length - 1)])
  say(t("tryMove", { card: nameOf(game.piles[from][index]), place: pileName(to) }))
}
