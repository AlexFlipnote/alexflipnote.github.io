// What the card games agree on. A card is suit * 13 + rank, ace is 0, and more of the same card are 52 apart.
// Suits go hearts, clubs, diamonds, spades, because that's how the sheet was drawn.
// STOCK, FOUNDATIONS, COLUMNS, canLift and canPlace come from each game's rules.js
const rankOf = (card) => card % 13
const suitOf = (card) => Math.floor(card / 13) % 4
const isRed = (card) => suitOf(card) % 2 === 0
const last = (list) => list[list.length - 1]

function shuffled(cards) {
  const deck = [...cards]
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]]
  }
  return deck
}

const copy = (state) => ({ ...state, piles: state.piles.map((p) => [...p]), down: [...state.down] })

// down = face down cards per column
const isDown = (state, pile, index) => pile === STOCK || (pile >= COLUMNS[0] && index < state.down[pile - COLUMNS[0]])

function canMove(state, from, index, to) {
  return from !== to && canLift(state, from, index) && canPlace(state, state.piles[from][index], state.piles[from].length - index, to)
}

function flipLast(state, pile) {
  const column = pile - COLUMNS[0]
  if (column >= 0 && state.down[column] > 0) state.down[column] = Math.min(state.down[column], state.piles[pile].length - 1)
}

function moveCards(state, from, index, to) {
  state.piles[to].push(...state.piles[from].splice(index))
  flipLast(state, from)
}

const isWon = (state) => FOUNDATIONS.every((f) => state.piles[f].length === 13)

// Face down counts too, or an old plan kicks in again after it already flipped the card
const planKey = ({ piles, down }) => `${piles.join("|")}/${down}`
