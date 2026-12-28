// Just the rules, nothing on screen. A card is suit * 13 + rank, ace is 0.
// Suits go hearts, clubs, diamonds, spades, because that's how the sheet was drawn
const STOCK = 0
const WASTE = 1
const FOUNDATIONS = [2, 3, 4, 5]
const COLUMNS = [6, 7, 8, 9, 10, 11, 12]

const rankOf = (card) => card % 13
const suitOf = (card) => Math.floor(card / 13)
const isRed = (card) => suitOf(card) % 2 === 0
const last = (list) => list[list.length - 1]

function shuffled() {
  const deck = Array.from({ length: 52 }, (_, i) => i)
  for (let i = 51; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]]
  }
  return deck
}

function deal(deck, draw) {
  const rest = [...deck]
  const piles = Array.from({ length: 13 }, () => [])
  COLUMNS.forEach((pile, i) => { piles[pile] = rest.splice(-(i + 1)) })
  piles[STOCK] = rest
  // down = face down cards per column, fan = waste cards spread out
  return { piles, down: COLUMNS.map((_, i) => i), fan: 0, draw }
}

const copy = (state) => ({ ...state, piles: state.piles.map((p) => [...p]), down: [...state.down] })

const isDown = (state, pile, index) => pile === STOCK || (pile >= COLUMNS[0] && index < state.down[pile - COLUMNS[0]])

function canLift(state, pile, index) {
  const cards = state.piles[pile]
  if (pile === STOCK || index < 0 || index >= cards.length || isDown(state, pile, index)) return false
  return pile >= COLUMNS[0] || index === cards.length - 1
}

function canPlace(state, card, count, to) {
  const top = last(state.piles[to])
  if (FOUNDATIONS.includes(to)) {
    if (count !== 1) return false
    return top === undefined ? rankOf(card) === 0 : suitOf(top) === suitOf(card) && rankOf(card) === rankOf(top) + 1
  }
  if (to < COLUMNS[0]) return false
  return top === undefined ? rankOf(card) === 12 : isRed(top) !== isRed(card) && rankOf(card) === rankOf(top) - 1
}

function canMove(state, from, index, to) {
  return from !== to && canLift(state, from, index) && canPlace(state, state.piles[from][index], state.piles[from].length - index, to)
}

function move(state, from, index, to) {
  state.piles[to].push(...state.piles[from].splice(index))
  if (from === WASTE) state.fan = Math.max(1, state.fan - 1)
  const column = from - COLUMNS[0]
  if (column >= 0 && state.down[column] > 0) state.down[column] = Math.min(state.down[column], state.piles[from].length - 1)
}

function drawCards(state) {
  const stock = state.piles[STOCK]
  const waste = state.piles[WASTE]
  if (!stock.length && !waste.length) return false
  if (stock.length) {
    state.fan = Math.min(state.draw, stock.length)
    for (let i = 0; i < state.fan; i++) waste.push(stock.pop())
  } else {
    stock.push(...waste.reverse())
    state.piles[WASTE] = []
    state.fan = 0
  }
  return true
}

const isWon = (state) => FOUNDATIONS.every((f) => state.piles[f].length === 13)

const foundationFor = (state, from, index) => FOUNDATIONS.find((f) => canMove(state, from, index, f))

function nextUp(state) {
  for (const from of [...COLUMNS, WASTE]) {
    const index = state.piles[from].length - 1
    const to = foundationFor(state, from, index)
    if (to !== undefined) return [from, index, to]
  }
}

function canFinish(state) {
  if (isWon(state) || state.down.some(Boolean)) return false
  const s = copy(state)
  // Twice through the stock with nothing to show for it, give up
  for (let idle = 0; idle < 60;) {
    const up = nextUp(s)
    if (up) {
      move(s, ...up)
      idle = 0
    } else if (drawCards(s)) idle++
    else break
  }
  return isWon(s)
}

// Hint as [from, index, to], or "draw"
function findHint(state) {
  const columnMove = (from, index) => COLUMNS.find((to) => canMove(state, from, index, to))
  // Aces and twos have no business in the columns
  const up = nextUp(state)
  if (up && rankOf(state.piles[up[0]][up[1]]) < 2) return up

  // Whole runs only, and only if it flips a card or frees a column
  const byDown = [...COLUMNS].sort((a, b) => state.down[b - COLUMNS[0]] - state.down[a - COLUMNS[0]])
  for (const from of byDown) {
    const index = state.down[from - COLUMNS[0]]
    const card = state.piles[from][index]
    if (card === undefined || (index === 0 && rankOf(card) === 12)) continue
    const to = columnMove(from, index)
    if (to !== undefined) return [from, index, to]
  }
  if (up) return up
  const waste = state.piles[WASTE].length - 1
  if (waste >= 0) {
    const to = columnMove(WASTE, waste)
    if (to !== undefined) return [WASTE, waste, to]
  }

  for (const from of COLUMNS) {
    for (let index = state.down[from - COLUMNS[0]] + 1; index < state.piles[from].length; index++) {
      const to = columnMove(from, index)
      if (to === undefined) continue
      const after = copy(state)
      move(after, from, index, to)
      if (foundationFor(after, from, index - 1) !== undefined) return [from, index, to]
    }
  }

  const s = copy(state)
  for (let i = 0; i < 60 && drawCards(s); i++) {
    const index = s.piles[WASTE].length - 1
    if (index >= 0 && [...FOUNDATIONS, ...COLUMNS].some((to) => canMove(s, WASTE, index, to))) return "draw"
  }

  // Sometimes a card has to come back down from the top, but only bother if that flips something
  for (const from of FOUNDATIONS) {
    const index = state.piles[from].length - 1
    for (const to of COLUMNS) {
      if (!canMove(state, from, index, to)) continue
      const after = copy(state)
      move(after, from, index, to)
      if (COLUMNS.some((c) => state.down[c - COLUMNS[0]] && canMove(after, c, state.down[c - COLUMNS[0]], to))) return [from, index, to]
    }
  }
}

// Nothing good left, so the deck, or any move at all if that's empty too. Undefined means there's really nothing
function lastResort(state) {
  if (state.piles[STOCK].length || state.piles[WASTE].length) return "draw"
  for (const from of [...COLUMNS, ...FOUNDATIONS]) {
    for (let index = 0; index < state.piles[from].length; index++) {
      // Kings that already have their own column can stay there
      if (index === 0 && from >= COLUMNS[0] && rankOf(state.piles[from][0]) === 12) continue
      const to = COLUMNS.find((c) => canMove(state, from, index, c))
      if (to !== undefined) return [from, index, to]
    }
  }
}

// Cards as text, one character each. Way above the counts, so the two can't be mixed up
const textOf = (cards) => String.fromCharCode(...cards.map((card) => card + 100))

// Moves only touch a column or two, so each one carries its own bit of the key instead of making it all over again
const columnOf = (down, up) => ({ down, up, key: String.fromCharCode(down.length) + textOf(up) })

// The board as the searches want it. Waste and stock are one long line, turned over up to at
function boardOf(state) {
  const deck = [...state.piles[WASTE], ...[...state.piles[STOCK]].reverse()]
  return {
    columns: COLUMNS.map((pile, i) => columnOf(state.piles[pile].slice(0, state.down[i]), state.piles[pile].slice(state.down[i]))),
    tops: [0, 1, 2, 3].map((suit) => state.piles[FOUNDATIONS.find((f) => state.piles[f].length && suitOf(state.piles[f][0]) === suit)]?.length ?? 0),
    deck,
    deckKey: textOf(deck),
    at: state.piles[WASTE].length,
    flipped: false
  }
}

// Same columns in another order is the same shit, don't check it twice. Same for the deck if turning it over gets you there
function boardKey({ columns, tops, deck, deckKey, at }, draw) {
  const from = at === deck.length || at % draw === 0 ? 0 : at
  return columns.map((c) => c.key).sort().join("") + String.fromCharCode(tops[0], tops[1], tops[2], tops[3], from) + deckKey
}

// Nothing face down and no deck left, the rest plays itself
const isSolved = (s) => !s.deck.length && s.columns.every((c) => !c.down.length)

// How big the waste can get by only drawing, this lap and the ones after
function stopsFrom(at, size, draw) {
  const stops = new Set([at])
  for (const from of [at, 0]) for (let next = from; next < size;) stops.add(next = Math.min(next + draw, size))
  return stops
}

// Looked at everything the deck has to offer since the last real move?
function sawDeck(state, undos) {
  const same = ({ piles }) => piles.every((pile, i) => i === STOCK || i === WASTE || pile.length === state.piles[i].length)
  const seen = new Set([0, state.piles[WASTE].length])
  for (let i = undos.length - 1; i >= 0 && same(undos[i]); i--) seen.add(undos[i].piles[WASTE].length)
  return [...stopsFrom(state.piles[WASTE].length, state.piles[STOCK].length + state.piles[WASTE].length, state.draw)].every((at) => seen.has(at))
}

// Like .with(), but that one is too new for old phones
function swapped(list, i, value) {
  const next = list.slice()
  next[i] = value
  return next
}

// Every board you can get to from this one, roughly worst to best
function nextBoards(s, draw) {
  const { columns, tops, deck, deckKey, at } = s
  const found = []
  const add = (columns, tops, flipped = false) => found.push({ columns, tops, deck, deckKey, at, flipped })
  const addPlayed = (n, columns, tops) => found.push({ columns, tops, deck: deck.filter((_, i) => i !== n), deckKey: deckKey.slice(0, n) + deckKey.slice(n + 1), at: n, flipped: false })

  const goesUp = (card) => tops[suitOf(card)] === rankOf(card)
  const count = (suit, by) => swapped(tops, suit, tops[suit] + by)
  const give = (to, i, cards) => swapped(to, i, columnOf(to[i].down, [...to[i].up, ...cards]))
  const flips = (i, index) => !index && columns[i].down.length > 0
  const take = (i, index) => {
    const { down, up } = columns[i]
    return swapped(columns, i, flips(i, index) ? columnOf(down.slice(0, -1), [last(down)]) : columnOf(down, up.slice(0, index)))
  }
  const targets = (card) => {
    const all = []
    for (let i = 0; i < 7; i++) {
      const { up } = columns[i]
      if (!up.length) {
        if (rankOf(card) === 12) return [i]
      } else if (rankOf(last(up)) === rankOf(card) + 1 && isRed(last(up)) !== isRed(card)) all.push(i)
    }
    return all
  }

  // Nothing needs this card anymore, send it up and move on. Check all four suits, or it cries stuck too early
  const safe = columns.findIndex(({ up }) => up.length && goesUp(last(up)) && tops.every((top) => top >= rankOf(last(up)) - 1))
  if (safe >= 0) {
    const { up } = columns[safe]
    add(take(safe, up.length - 1), count(suitOf(last(up)), 1), flips(safe, up.length - 1))
    return found
  }

  for (let suit = 0; suit < 4; suit++) {
    if (!tops[suit]) continue
    const card = suit * 13 + tops[suit] - 1
    for (const j of targets(card)) add(give(columns, j, [card]), count(suit, -1))
  }
  for (const stop of stopsFrom(at, deck.length, draw)) {
    if (!stop) continue
    const card = deck[stop - 1]
    for (const j of targets(card)) addPlayed(stop - 1, give(columns, j, [card]), tops)
    if (goesUp(card)) addPlayed(stop - 1, columns, count(suitOf(card), 1))
  }
  columns.forEach(({ down, up }, i) => up.forEach((card, index) => {
    // A king that's already at the bottom has nowhere better to be
    if (index || down.length || rankOf(card) !== 12) {
      for (const j of targets(card)) add(give(take(i, index), j, up.slice(index)), tops, flips(i, index))
    }
    if (index === up.length - 1 && goesUp(card)) add(take(i, index), count(suitOf(card), 1), flips(i, index))
  }))
  return found
}

// Are you actually fucked, or just bad at this? Tries every move until a card flips or the game can be won.
// If it says stuck, you're stuck. Too much to try and it says false.
// It's a generator so old phones get to breathe in between
function* searchStuck(state, limit = 30000) {
  const todo = [boardOf(state)]
  const seen = new Set()
  while (todo.length) {
    if (seen.size > limit) return false
    yield
    const s = todo.pop()
    if (isSolved(s)) return false
    for (const next of nextBoards(s, state.draw)) {
      if (next.flipped) return false
      const key = boardKey(next, state.draw)
      if (seen.has(key)) continue
      seen.add(key)
      todo.push(next)
    }
  }
  return true
}

// Face down counts too, or an old plan kicks in again after it already flipped the card
const planKey = ({ piles, down }) => `${piles.join("|")}/${down}`

// For when findHint sees nothing but a few moves together would flip a card or get one more up.
// Gives a hint for each step, or findHint would just tell you to put it right back. Undefined if too much to try
function* searchPlan(state, limit = 5000) {
  const onTop = ({ tops }) => tops[0] + tops[1] + tops[2] + tops[3]
  const start = boardOf(state)
  const todo = [{ board: start, before: null }]
  const seen = new Set([boardKey(start, state.draw)])
  for (let i = 0; i < todo.length && seen.size <= limit; i++) {
    yield
    for (const board of nextBoards(todo[i].board, state.draw)) {
      const key = boardKey(board, state.draw)
      if (seen.has(key)) continue
      seen.add(key)
      const step = { board, key, before: todo[i] }
      if (board.flipped || isSolved(board) || onTop(board) > onTop(start)) return planTo(state, step)
      todo.push(step)
    }
  }
}

// The searches only know boards, so play it for real to find out which moves they were
function planTo(state, end) {
  const keys = []
  for (let step = end; step.before; step = step.before) keys.unshift(step.key)
  const plan = new Map()
  const s = copy(state)
  for (const key of keys) {
    let found
    for (let draws = 0; draws < 60; draws++) {
      found = moveTo(s, key)
      if (found) break
      plan.set(planKey(s), "draw")
      if (!drawCards(s)) return
    }
    if (!found) return
    plan.set(planKey(s), found)
    move(s, ...found)
  }
  return plan
}

function moveTo(state, key) {
  for (const from of [WASTE, ...FOUNDATIONS, ...COLUMNS]) {
    for (let index = 0; index < state.piles[from].length; index++) {
      for (const to of [...FOUNDATIONS, ...COLUMNS]) {
        if (!canMove(state, from, index, to)) continue
        const after = copy(state)
        move(after, from, index, to)
        if (boardKey(boardOf(after), state.draw) === key) return [from, index, to]
      }
    }
  }
}

// Always the most promising board first. True means it can be won, false means it can't, undefined means it gave up looking
function* searchWin(state, limit = 1000) {
  const score = ({ columns, tops, deck }) => 2 * (tops[0] + tops[1] + tops[2] + tops[3] - deck.length) - 5 * columns.reduce((sum, c) => sum + c.down.length, 0)
  const LOWEST = 2 * 24 + 5 * 21
  const todo = [[boardOf(state)]]
  const seen = new Set()
  let best = 0
  while (seen.size <= limit) {
    yield
    while (best >= 0 && !todo[best]?.length) best--
    if (best < 0) return false
    const s = todo[best].pop()
    if (isSolved(s)) return true
    for (const next of nextBoards(s, state.draw)) {
      const key = boardKey(next, state.draw)
      if (seen.has(key)) continue
      seen.add(key)
      const at = score(next) + LOWEST
      ;(todo[at] ??= []).push(next)
      best = Math.max(best, at)
    }
  }
}

// The newest board that can still be won, or -1. It once went back 66 moves looking for one it was sure about,
// so after a few maybes it takes the newest of those. Tried are the ones that already turned out bad
function* searchBack(boards, limit, tried = new Set()) {
  let maybes = []
  for (let i = boards.length - 1; i >= 0 && maybes.length < 5; i--) {
    const winnable = yield* searchWin(boards[i], limit)
    if (winnable) return i
    // Lost here means everything after it was lost too
    if (winnable === false) maybes = []
    else if (!tried.has(boardKey(boardOf(boards[i]), boards[i].draw))) maybes.push(i)
  }
  return maybes[0] ?? -1
}

// Most random deals are miserable, so shuffle until there's one you can win.
// Always checked with three cards, since drawing one can do everything drawing three can
function* searchDeck() {
  let deck
  do deck = shuffled()
  while (!(yield* searchWin(deal(deck, 3))))
  return deck
}
