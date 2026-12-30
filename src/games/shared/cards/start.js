// What goes in a variant:
//   id, cards, table     what it's called, how many cards, and the picture under them
//   options              its own options and their defaults
//   level(from)          the difficulty, out of the game or the options. Stats are kept for each one
//   newDeck(), deal(deck), changeLevel()
//   cardsTall, acrossSide, arrange(layout), spread(pile, list, layout), isBuried(pile, index, over)
//   topRow               the piles above each column, for the arrow keys
//   drawStock(), bestPlace(pile, index)
//   isStuck(board, current), progress(), goBack()
// And only if it needs them:
//   waste                a pile without a slot of its own
//   delay(pile, index)   how long a card waits before it moves
//   rendered(), started(), rightClick(), nags(), canTell(), tellStuck(), debug(...)
function startTable(picked) {
  variant = picked
  loadOptions()
  makeTable()
  measure()

  const saved = load("game", null)
  const restored = saved?.game?.piles?.flat().length === variant.cards
  if (restored) {
    ({ game, undos, moves, seconds, firstDeck } = saved)
    useCards(game.piles.flat())
    $("time").textContent = clock(seconds)
    resize()
    variant.started?.()
    lookIfStuck()
  } else start()

  showBoard([`${SHEETS}backs.webp`, variant.table, faceSheet()]).then(() => {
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
    closeDialogs()
    start()
  })
  // Localhost only, nice try
  if (["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)) window.debug = variant.debug
}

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

const closeDialogs = () => document.querySelectorAll("dialog[open]").forEach((dialog) => dialog.close())

// For debug(), doesn't touch your stats
function cheat(state) {
  closeDialogs()
  reset()
  game = { ...state, cheated: true }
  useCards(game.piles.flat())
  repaint()
  render()
  save()
  if (isWon(game)) win()
  else lookIfStuck()
}

// Grab the other sheets early, or the cards vanish for a bit when you change colours
addEventListener("load", () => {
  for (const { value } of form.elements.colours) {
    for (const size of ["", "-large"]) loadImage(`${SHEETS}cards-${value}${size}.webp`)
  }
})
