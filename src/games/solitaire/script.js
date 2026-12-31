const FINISH_STEP_MS = 90
// Boards to look at for the early warning. Looking at more barely finds anything extra
const EARLY_LIMIT = 5000

function drawFromDeck() {
  const turned = !game.piles[STOCK].length
  if (!step(() => drawCards(game))) return
  say(turned ? t("turned") : nameOf(last(game.piles[WASTE])))
}

function bestPlace(pile, index) {
  const up = foundationFor(game, pile, index)
  if (up !== undefined || FOUNDATIONS.includes(pile)) return up
  // Empty columns last, and stop moving kings back and forth between them for no reason
  const to = COLUMNS.filter((c) => canMove(game, pile, index, c)).sort((a, b) => game.piles[b].length - game.piles[a].length)[0]
  if (to !== undefined && (index || pile < COLUMNS[0] || game.piles[to].length)) return to
}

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
    // Paused, or about to start over
    while (isDialogOpen()) await wait(50)
  }
  if (game !== playing) return
  busy = false
  render()
}

KEYS.a = () => sendAll()
$("finish").addEventListener("click", () => sendAll(true))

function showFinish() {
  $("finish").hidden = busy || !canFinish(game)
  $("hint").hidden = !$("finish").hidden
}

// Stuck

async function isStuck(board, playing) {
  const { early } = options
  const current = () => playing() && options.early === early
  // Telling everyone early only confused people, so you have to ask for it
  let stuck = early && (await inBites(searchWin(board, EARLY_LIMIT), current)) === false
  if (!stuck && current() && !findHint(board)) stuck = await inBites(searchStuck(board), current)
  if (!current()) return
  // The early search can give up, so then it's only a maybe
  return stuck || (early ? undefined : false)
}

// Not with the early warning, that one lets you keep playing
function tellStuck() {
  gameOver = !options.early
  $("stuck-keep").hidden = !options.early
  $("stuck-score").hidden = options.early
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

// Layout

function arrange({ side, col, row }) {
  const at = []
  at[STOCK] = [col(0), row(0)]
  at[WASTE] = side ? [col(0), row(1)] : [col(1), row(0)]
  FOUNDATIONS.forEach((f, i) => { at[f] = side ? [col(8 + (i % 2)), row(Math.floor(i / 2))] : [col(3 + i), row(0)] })
  return at
}

function spread(pile, list, { w, h, H, gap, side, at }) {
  if (pile === STOCK) return (i) => [Math.floor(i / 8) * 1.5, Math.floor(i / 8) * -1.5]
  if (pile !== WASTE) return
  const first = list.length - game.fan
  // Three waste cards have to fit before the first foundation
  const step = side ? Math.min(h * 0.3, (H - at[WASTE][1] - h - 4) / 2) : Math.min(w * 0.45, (w + gap * 2) / 2 - 1)
  return (i) => {
    const out = Math.max(0, i - first) * step
    return side ? [0, out] : [out, 0]
  }
}

function isBuriedHere(pile, index, over) {
  if (pile === STOCK) return over > 0 && index % 8 !== 7
  if (pile === WASTE) return over > game.fan + 3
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

// debug("win"), debug("win", 3) leaves three cards, debug("lose")
function debugWith(what, left = 0) {
  if (!["win", "lose"].includes(what)) return 'debug("win"), debug("win", 3) or debug("lose")'
  const lose = what === "lose"
  const count = Math.max(0, Math.min(COLUMNS.length, Math.floor(left) || 0))
  const piles = lose ? losingPiles() : winningPiles(count)
  cheat({ piles, down: COLUMNS.map((c) => (lose ? piles[c].length - 1 : 0)), fan: 0, draw: options.draw })
  return lose ? "Oh no, anyway" : count ? `${count} to go` : "You cheater!"
}

startTable({
  id: "solitaire",
  cards: 52,
  table: "/games/solitaire/grass.webp",
  options: { draw: 3, early: false },
  level: ({ draw }) => draw,
  newDeck,
  deal: (deck) => deal(deck, options.draw),
  // Nothing to deal again, it only changes how many you draw
  changeLevel() {
    game.draw = options.draw
    save()
  },

  // Four cards tall, otherwise it looks like a phone game on desktop
  cardsTall: 4,
  acrossSide: 10,
  arrange,
  spread,
  isBuried: isBuriedHere,
  topRow: [STOCK, WASTE, null, ...FOUNDATIONS],
  waste: WASTE,

  drawStock: drawFromDeck,
  bestPlace,
  // Like on Windows
  rightClick: () => sendAll(),
  rendered: showFinish,
  started() {
    wentBackTo.clear()
    findSpare()
  },

  isStuck,
  nags: () => options.early,
  // No spoilers, let them see for themselves that the deck is useless
  canTell: () => options.early || sawDeck(game, undos),
  tellStuck,
  progress: () => `${FOUNDATIONS.reduce((sum, f) => sum + game.piles[f].length, 0)}/52`,
  goBack,
  debug: debugWith
})
