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
}

// Are you actually fucked, or just bad at this? Tries every move until a card flips or the game can be won.
// If it says stuck, you're stuck. Too much to try and it says false.
// It's a generator so old phones get to breathe in between
function* searchStuck(state, limit = 5000) {
  const start = {
    columns: COLUMNS.map((pile, i) => ({ down: state.down[i], up: state.piles[pile].slice(state.down[i]) })),
    tops: [0, 1, 2, 3].map((suit) => state.piles[FOUNDATIONS.find((f) => state.piles[f].length && suitOf(state.piles[f][0]) === suit)]?.length ?? 0),
    // Waste and stock as one long line, turned over up to at
    deck: [...state.piles[WASTE], ...[...state.piles[STOCK]].reverse()],
    at: state.piles[WASTE].length
  }
  const hidden = state.down.some(Boolean)
  const seen = new Set()
  const todo = [start]
  const add = (from, change) => {
    const next = { columns: [...from.columns], tops: [...from.tops], deck: from.deck, at: from.at }
    change(next)
    // Same columns in another order is the same shit, don't check it twice. Same for the deck if turning it over gets you there
    const at = next.at === next.deck.length || next.at % state.draw === 0 ? 0 : next.at
    const key = `${next.columns.map((c) => `${c.down}:${c.up}`).sort().join("|")}/${next.tops}/${next.deck}/${at}`
    if (seen.has(key)) return
    seen.add(key)
    todo.push(next)
  }
  const goesUp = (s, card) => s.tops[suitOf(card)] === rankOf(card)
  const fits = (card, { up }) => (up.length ? isRed(last(up)) !== isRed(card) && rankOf(card) === rankOf(last(up)) - 1 : rankOf(card) === 12)
  const take = (s, i, index) => { s.columns[i] = { down: s.columns[i].down, up: s.columns[i].up.slice(0, index) } }
  const give = (s, i, cards) => { s.columns[i] = { down: s.columns[i].down, up: [...s.columns[i].up, ...cards] } }

  while (todo.length) {
    if (seen.size > limit) return false
    if (seen.size % 64 === 0) yield
    const s = todo.pop()
    if (!hidden && !s.deck.length) return false
    const targets = (card) => {
      const all = s.columns.flatMap((column, i) => (fits(card, column) ? [i] : []))
      return rankOf(card) === 12 ? all.slice(0, 1) : all
    }

    // Nothing needs this card anymore, send it up and move on. Check all four suits, or it cries stuck too early
    const safe = s.columns.findIndex(({ up }) => {
      const card = last(up)
      return card !== undefined && goesUp(s, card) && s.tops.every((top) => top >= rankOf(card) - 1)
    })
    if (safe >= 0) {
      const { down, up } = s.columns[safe]
      if (down && up.length === 1) return false
      add(s, (n) => { n.tops[suitOf(last(up))]++; take(n, safe, up.length - 1) })
      continue
    }

    for (let i = 0; i < 7; i++) {
      const { down, up } = s.columns[i]
      for (let index = 0; index < up.length; index++) {
        const card = up[index]
        const top = index === up.length - 1 && goesUp(s, card)
        const to = targets(card)
        if (index === 0 && down && (top || to.length)) return false
        if (top) add(s, (n) => { n.tops[suitOf(card)]++; take(n, i, index) })
        if (index === 0 && rankOf(card) === 12) continue
        for (const j of to) add(s, (n) => { take(n, i, index); give(n, j, up.slice(index)) })
      }
    }
    for (let suit = 0; suit < 4; suit++) {
      if (!s.tops[suit]) continue
      const card = suit * 13 + s.tops[suit] - 1
      for (const j of targets(card)) add(s, (n) => { n.tops[suit]--; give(n, j, [card]) })
    }
    const stops = new Set([s.at])
    for (const from of [s.at, 0]) for (let at = from; at < s.deck.length;) stops.add(at = Math.min(at + state.draw, s.deck.length))
    for (const at of stops) {
      if (!at) continue
      const card = s.deck[at - 1]
      const play = (change) => add(s, (n) => { n.deck = s.deck.filter((_, i) => i !== at - 1); n.at = at - 1; change(n) })
      if (goesUp(s, card)) play((n) => { n.tops[suitOf(card)]++ })
      for (const j of targets(card)) play((n) => give(n, j, [card]))
    }
  }
  return true
}
