const CASCADE_STEP_MS = 3.5

let skipCascade = null
let redrawCascade = null

function win() {
  const record = statsFor(variant.level(game))
  const best = !game.cheated && (record.best === null || seconds < record.best)
  if (!game.cheated) {
    record.won++
    if (best) record.best = seconds
    store("stats", stats)
  }
  $("win-time").textContent = clock(seconds)
  $("win-moves").textContent = moves
  $("win-best").textContent = record.best === null ? "-" : clock(record.best)
  // The first win is always the fastest, so that's not much of a record
  $("win-record").hidden = !best || record.won < 2
  const won = game
  const landed = Math.max(...pool.map((c) => c.landing)) - performance.now()
  setTimeout(() => {
    if (game !== won) return
    if (reduced.matches) $("win-dialog").showModal()
    else cascade()
  }, Math.max(0, landed) + 150)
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
