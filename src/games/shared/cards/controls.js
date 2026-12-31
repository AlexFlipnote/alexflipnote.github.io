const DOUBLE_TAP_MS = 350
const DRAG_START = 6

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
  if (e.button !== 0 || (press && press.pile !== STOCK) || busy || isWon(game)) return
  cursor = null
  const el = e.target.closest(".card, .slot")
  if (!el) {
    selected = null
    return drawRings()
  }
  const c = pool.find((c) => c.el === el)
  const pile = c ? c.pile : Number(el.dataset.pile)
  const index = c ? c.index : -1
  // Two thumbs on the deck, don't lose the first one just because the second came down
  if (press) drawStock()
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
  // Barely moved, so they changed their mind. The next column is only a few pixels away on phones
  if (Math.hypot(x - held[0].x, y - held[0].y) < w / 4) return
  let best = { area: 0 }
  for (const to of [...FOUNDATIONS, ...COLUMNS]) {
    if (!canMove(game, pile, index, to)) continue
    const spot = last(places(to)) ?? at[to]
    // Anywhere on a long column is fine, not just the last card
    const off = Math.max(at[to][1] - y, y - spot[1], 0)
    const area = Math.max(0, w - Math.abs(x - spot[0])) * Math.max(0, h * 1.3 - off)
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

// Long press on phones lands here too, thanks for that
board.addEventListener("contextmenu", (e) => {
  e.preventDefault()
  if (e.pointerType !== "touch" && !press) variant.rightClick?.()
})

// Keyboard

function moveCursor(key) {
  const row = variant.topRow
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
      const column = pile - COLUMNS[0]
      const above = row[column] ?? row[column - 1]
      cursor = { pile: above, index: top(above) }
    }
  } else if (key === "ArrowDown") {
    if (!inColumns) {
      const below = COLUMNS[row.indexOf(pile)]
      cursor = { pile: below, index: top(below) }
    } else if (index < top(pile)) cursor.index++
  }
}

// Games can add their own
const KEYS = {
  d: drawStock,
  " ": drawStock,
  u: undo,
  z: undo,
  h: hint,
  n: askNew,
  p: pause,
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
  if (e.altKey || isDialogOpen() || press) return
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

// Buttons and dialogs

// Or Space after clicking Undo undoes again, instead of drawing
document.querySelector(".bar").addEventListener("mousedown", (e) => e.preventDefault())
$("new").addEventListener("click", askNew)
$("undo").addEventListener("click", undo)
$("hint").addEventListener("click", hint)
$("pause").addEventListener("click", pause)
$("skip").addEventListener("click", () => skipCascade?.())

// Forget what they picked, or closing it with Escape next time picks it again
function onPick(id, picks) {
  const dialog = $(id)
  dialog.addEventListener("close", () => {
    const { returnValue } = dialog
    dialog.returnValue = ""
    picks[returnValue]?.()
  })
}
const newGame = () => start()
const sameGame = () => start(firstDeck)
onPick("win-dialog", { again: newGame })
onPick("new-dialog", { new: newGame, same: sameGame })
onPick("stuck-dialog", { new: newGame, same: sameGame, back: () => variant.goBack() })

// Close comes in late, so it might be open again already
$("pause-dialog").addEventListener("close", (e) => board.classList.toggle("no-peeking", e.target.open))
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
// It can pop up mid click now, don't let that one pick a button
$("stuck-dialog").addEventListener("submit", (e) => {
  if (performance.now() - toldAt < 500) e.preventDefault()
})

// Not the stuck one, you have to pick something there
document.querySelectorAll("dialog:not(#stuck-dialog)").forEach((dialog) => {
  // It doesn't look while one is open, and the options might've changed what to look for
  dialog.addEventListener("close", () => lookIfStuck())
  dialog.addEventListener("click", (e) => {
    const r = dialog.getBoundingClientRect()
    const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom
    if (e.target === dialog && !inside) dialog.close()
  })
})
