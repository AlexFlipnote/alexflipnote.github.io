// Laid out as the solved square on an 8 by 8 grid, halved to the 4 by 4 square the game works in
const PIECES = [
  { points: [[0, 0], [4, 0], [2, 2]] },
  { points: [[5.5, 0], [8, 0], [8, 2.5]] },
  { points: [[2, 2], [4, 0], [5.5, 0], [8, 2.5], [5.25, 5.25]] },
  { points: [[0, 0], [5.25, 5.25], [3.5, 7], [0, 3.5]] },
  { points: [[0, 3.5], [4.5, 8], [0, 8]] },
  { points: [[3.5, 7], [8, 2.5], [8, 8], [4.5, 8]] }
].map((piece) => ({ ...piece, points: piece.points.map(([x, y]) => [x / 2, y / 2]) }))

// Average seam width in square units. Overlaps get less room, a looser limit lets a mirrored piece pass
const TOLERANCE = { gap: 0.2, overlap: 0.1, aspect: 1.07 }
const ROTATE_STEP = 15
// How far apart, in square units, a piece's corners may want to move when snapping. Swapped triangles are 0.12 off
const SHAPE_SLACK = 0.04
const SQUARE_FILL = 0.8
const SNAP_MS = 220
const SLIDE_MS = 650
// How much smaller the solved square gets on its way to the middle
const SHRINK = 0.1
const SPARKS = 36
const TWINKLES = 22
const COLOURS = ["#14bae4", "#d4af37", "#fff3d6"]
const DOUBLE_TAP_MS = 350
const STEPS = 360 / ROTATE_STEP
// How many rotate steps a flip is worth when scoring a scramble
const FLIP_COST = 4

function signedArea(pts) {
  let sum = 0
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i]
    const [x2, y2] = pts[(i + 1) % pts.length]
    sum += x1 * y2 - x2 * y1
  }
  return sum / 2
}

function centroid(pts) {
  const area = signedArea(pts)
  let cx = 0
  let cy = 0
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i]
    const [x2, y2] = pts[(i + 1) % pts.length]
    const cross = x1 * y2 - x2 * y1
    cx += (x1 + x2) * cross
    cy += (y1 + y2) * cross
  }
  return [cx / (6 * area), cy / (6 * area)]
}

function positive(pts) {
  return signedArea(pts) < 0 ? [...pts].reverse() : pts
}

function cross(o, a, b) {
  return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
}

function convexHull(points) {
  const pts = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const half = (list) => {
    const out = []
    for (const p of list) {
      while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop()
      out.push(p)
    }
    out.pop()
    return out
  }
  return [...half(pts), ...half([...pts].reverse())]
}

// The smallest rectangle around a convex hull lies along one of its edges
function minRect(hull) {
  let best = { area: Infinity, w: 0, h: 0 }
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i]
    const b = hull[(i + 1) % hull.length]
    const len = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (len < 1e-9) continue
    const ux = (b[0] - a[0]) / len
    const uy = (b[1] - a[1]) / len
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity
    for (const [x, y] of hull) {
      const u = x * ux + y * uy
      const v = -x * uy + y * ux
      minU = Math.min(minU, u); maxU = Math.max(maxU, u)
      minV = Math.min(minV, v); maxV = Math.max(maxV, v)
    }
    const w = maxU - minU
    const h = maxV - minV
    if (w * h < best.area) {
      const cu = (minU + maxU) / 2
      const cv = (minV + maxV) / 2
      best = { area: w * h, w, h, angle: Math.atan2(uy, ux), cx: cu * ux - cv * uy, cy: cu * uy + cv * ux }
    }
  }
  return best
}

// Sutherland-Hodgman, needs both polygons convex with positive area
function clipConvex(subject, clip) {
  let out = subject
  for (let i = 0; i < clip.length && out.length; i++) {
    const a = clip[i]
    const b = clip[(i + 1) % clip.length]
    const input = out
    out = []
    for (let j = 0; j < input.length; j++) {
      const p = input[j]
      const q = input[(j + 1) % input.length]
      const cp = cross(a, b, p)
      const cq = cross(a, b, q)
      if (cp >= 0) out.push(p)
      if ((cp >= 0) !== (cq >= 0)) {
        const t = cp / (cp - cq)
        out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t])
      }
    }
  }
  return out
}

function overlapArea(a, b) {
  const clipped = clipConvex(positive(a), positive(b))
  return clipped.length < 3 ? 0 : Math.abs(signedArea(clipped))
}

function perimeter(pts) {
  return pts.reduce((sum, [x, y], i) => {
    const [nx, ny] = pts[(i + 1) % pts.length]
    return sum + Math.hypot(nx - x, ny - y)
  }, 0)
}

function evaluate(polys) {
  const total = polys.reduce((sum, p) => sum + Math.abs(signedArea(p)), 0)
  // Every edge that isn't the square's outline is shared by two pieces
  const seams = (polys.reduce((sum, p) => sum + perimeter(p), 0) - 4 * Math.sqrt(total)) / 2
  const allowed = (width) => (seams * width) / total
  let overlap = 0
  for (let i = 0; i < polys.length; i++) {
    for (let j = i + 1; j < polys.length; j++) overlap += overlapArea(polys[i], polys[j])
  }
  const rect = minRect(convexHull(polys.flat()))
  const aspect = Math.max(rect.w, rect.h) / Math.min(rect.w, rect.h)
  const gap = (rect.area - (total - overlap)) / total
  overlap /= total
  const solved = gap <= allowed(TOLERANCE.gap) && overlap <= allowed(TOLERANCE.overlap) && aspect <= TOLERANCE.aspect
  return { solved, gap, overlap, aspect }
}

// Tries every turn and mirror of the solution, as the square can be built in any of them.
// Null when it was built some other way than PIECES, like with two pieces swapped
function snapTargets(polys) {
  const rect = minRect(convexHull(polys.flat()))
  // Pieces only turn in steps, so the square's sides do too
  const step = (ROTATE_STEP * Math.PI) / 180
  const turn = Math.round(rect.angle / step) * step
  let best = null
  for (let quarter = 0; quarter < 4; quarter++) {
    for (const mirror of [1, -1]) {
      const angle = turn + (quarter * Math.PI) / 2
      const c = Math.cos(angle)
      const s = Math.sin(angle)
      const place = ([x, y]) => {
        const lx = (x - 2) * mirror
        const ly = y - 2
        return [rect.cx + lx * c - ly * s, rect.cy + lx * s + ly * c]
      }
      let score = 0
      const moves = []
      for (let i = 0; i < polys.length && score < Infinity; i++) {
        const target = PIECES[i].points.map(place)
        const pulls = polys[i].map(([x, y]) => {
          const [tx, ty] = target.reduce((a, b) => (Math.hypot(a[0] - x, a[1] - y) <= Math.hypot(b[0] - x, b[1] - y) ? a : b))
          return [tx - x, ty - y]
        })
        const far = Math.max(...pulls.map(([dx, dy]) => Math.hypot(dx, dy)))
        const move = [pulls.reduce((sum, p) => sum + p[0], 0) / pulls.length, pulls.reduce((sum, p) => sum + p[1], 0) / pulls.length]
        // The right piece only needs sliding, so every corner moves alike. A similar piece in the wrong spot doesn't
        const misfit = Math.max(...pulls.map(([dx, dy]) => Math.hypot(dx - move[0], dy - move[1])))
        if (far > 0.6 || misfit > SHAPE_SLACK) score = Infinity
        score += far
        moves.push(move)
      }
      if (score < (best?.score ?? Infinity)) best = { score, moves, mirror, cx: rect.cx, cy: rect.cy, angle: turn }
    }
  }
  return best
}

// The turn in steps that makes a piece look like its mirror image, null when no turn does
function mirrorTurn(local) {
  const mirrored = local.map(([x, y]) => [-x, y])
  for (let k = 0; k < STEPS; k++) {
    const rad = (k * ROTATE_STEP * Math.PI) / 180
    const c = Math.cos(rad)
    const s = Math.sin(rad)
    const turned = local.map(([x, y]) => [x * c - y * s, x * s + y * c])
    if (mirrored.every(([mx, my]) => turned.some(([tx, ty]) => Math.hypot(mx - tx, my - ty) < 1e-6))) return k
  }
  return null
}

function stepsApart(steps) {
  const d = ((steps % STEPS) + STEPS) % STEPS
  return Math.min(d, STEPS - d)
}

// The fewest rotates and flips needed to line every piece up, across every way the square can be built
function effort(states, mirrors) {
  let least = Infinity
  for (const side of [1, -1]) {
    for (let turn = 0; turn < STEPS; turn++) {
      let sum = 0
      states.forEach((state, i) => {
        const mirror = mirrors[i]
        // Flipped, a symmetric piece is the same as the unflipped one turned, so it never needs a flip
        if (mirror !== null) {
          const own = state.flip === 1 ? state.turn : state.turn + mirror
          sum += stepsApart(own - (side === 1 ? turn : turn + mirror))
        } else if (state.flip === side) {
          sum += stepsApart(state.turn - turn)
        } else {
          sum += FLIP_COST + stepsApart(-state.turn - turn)
        }
      })
      least = Math.min(least, sum)
    }
  }
  return least
}

// Climbs towards the turns and flips that take the most work to undo, picking at random between equally bad ones
function scramble(mirrors) {
  const random = () => ({ flip: Math.random() < 0.5 ? 1 : -1, turn: Math.floor(Math.random() * STEPS) })
  let best = null
  for (let restart = 0; restart < 6; restart++) {
    let states = mirrors.map(random)
    for (let round = 0; round < 24; round++) {
      const i = Math.floor(Math.random() * states.length)
      let top = -1
      let options = []
      for (const flip of [1, -1]) {
        for (let turn = 0; turn < STEPS; turn++) {
          const next = [...states]
          next[i] = { flip, turn }
          const score = effort(next, mirrors)
          if (score > top) { top = score; options = [] }
          if (score === top) options.push(next)
        }
      }
      states = options[Math.floor(Math.random() * options.length)]
    }
    const score = effort(states, mirrors)
    if (!best || score > best.score) best = { score, states }
  }
  return best.states
}

// Wood grain drawn once and shared by every piece. It tiles seamlessly, so each piece can show it at any angle and offset
const GRAIN = { size: 6, px: 1024, light: [214, 160, 104], dark: [150, 96, 52] }

function hash(x, y, px, py) {
  x = ((x % px) + px) % px
  y = ((y % py) + py) % py
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return n - Math.floor(n)
}

// Repeats every px by py cells, which is what lets the texture tile without seams
function noise(x, y, px, py) {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  const sx = fx * fx * (3 - 2 * fx)
  const sy = fy * fy * (3 - 2 * fy)
  const h = (a, b) => hash(a, b, px, py)
  const top = h(ix, iy) + (h(ix + 1, iy) - h(ix, iy)) * sx
  const bottom = h(ix, iy + 1) + (h(ix + 1, iy + 1) - h(ix, iy + 1)) * sx
  return top + (bottom - top) * sy
}

function woodTexture() {
  const { px, light, dark } = GRAIN
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = px
  const ctx = canvas.getContext("2d")
  const image = ctx.createImageData(px, px)
  for (let y = 0; y < px; y++) {
    for (let x = 0; x < px; x++) {
      const u = x / px
      const v = y / px
      // Rings run along the board, bent by slow noise so they wander like real grain
      const warp = noise(u * 3, v * 6, 3, 6) * 1.6 + noise(u * 9, v * 18, 9, 18) * 0.25
      const ring = (v * 14 + warp) % 1
      const band = Math.pow(Math.abs(ring * 2 - 1), 3)
      // Thin fibres stretched along the grain
      const fibre = noise(u * 40, v * 600, 40, 600) * 0.35
      const t = Math.min(1, band * 0.7 + fibre)
      const i = (y * px + x) * 4
      for (let c = 0; c < 3; c++) image.data[i + c] = light[c] + (dark[c] - light[c]) * t
      image.data[i + 3] = 255
    }
  }
  ctx.putImageData(image, 0, 0)
  return canvas.toDataURL()
}

start()

function start() {
  const NS = "http://www.w3.org/2000/svg"
  const svg = document.getElementById("board")
  const layer = document.getElementById("pieces")
  const timerEl = document.getElementById("timer")
  const winEl = document.getElementById("win")
  const winTime = document.getElementById("win-time")

  let scale = 1
  // The whole board, plus the edges pieces stay inside of, clear of the header and any notch or home bar
  let view = { w: 1, h: 1, top: 0, left: 0, right: 1, bottom: 1 }
  const safeArea = document.createElement("div")
  safeArea.className = "safe-area"
  document.body.append(safeArea)
  let grab = null
  let lastTap = null
  // Last mouse position, so keys act on whatever piece is under the cursor
  let mouse = null
  let solved = false
  let startedAt = null
  let timerId = null
  let wheelAcc = 0
  let checkId = null
  // Bumped each round, so a celebration still animating stops when a new round starts
  let celebration = 0
  let stars = null
  // Where the solved square came to rest, so a resize can keep it centred
  let landed = null
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)")
  const defs = svg.querySelector("defs")
  const grain = woodTexture()

  const pieces = PIECES.map((def, index) => {
    const [cx, cy] = centroid(def.points)
    const local = def.points.map(([x, y]) => [x - cx, y - cy])
    const wrap = document.createElementNS(NS, "g")
    wrap.classList.add("piece")
    wrap.dataset.index = index
    const points = local.map((p) => p.join(",")).join(" ")
    // Stacked copies with widening edges fake a blur, a real SVG blur filter stutters on slower phones
    const shadow = document.createElementNS(NS, "g")
    shadow.classList.add("shadow")
    for (let i = 0; i < 3; i++) {
      const copy = document.createElementNS(NS, "polygon")
      copy.setAttribute("points", points)
      shadow.appendChild(copy)
    }
    const body = document.createElementNS(NS, "g")
    const poly = document.createElementNS(NS, "polygon")
    poly.classList.add("wood")
    poly.setAttribute("points", points)
    // In the piece's own space, so the grain turns and flips along with it
    const pattern = document.createElementNS(NS, "pattern")
    pattern.id = `wood-${index}`
    pattern.setAttribute("patternUnits", "userSpaceOnUse")
    pattern.setAttribute("width", GRAIN.size)
    pattern.setAttribute("height", GRAIN.size)
    const image = document.createElementNS(NS, "image")
    image.setAttribute("href", grain)
    image.setAttribute("width", GRAIN.size)
    image.setAttribute("height", GRAIN.size)
    pattern.appendChild(image)
    defs.appendChild(pattern)
    poly.setAttribute("fill", `url(#wood-${index})`)
    body.appendChild(poly)
    wrap.append(shadow, body)
    layer.appendChild(wrap)
    return { local, wrap, shadow, body, pattern, x: 0, y: 0, angle: 0, flip: 1, squash: 1, lifted: false }
  })
  const mirrors = pieces.map((p) => mirrorTurn(p.local))

  function world(piece) {
    const rad = (piece.angle * Math.PI) / 180
    const c = Math.cos(rad)
    const s = Math.sin(rad)
    return piece.local.map(([lx, ly]) => {
      const fx = lx * piece.flip
      return [piece.x + fx * c - ly * s, piece.y + fx * s + ly * c]
    })
  }

  function render(piece) {
    const shape = `scale(${piece.squash} 1) rotate(${piece.angle}) scale(${piece.flip} 1)`
    // Centred under the piece, so its edges are just as easy to see on every side
    const place = `translate(${piece.x} ${piece.y}) ${shape}`
    piece.body.setAttribute("transform", place)
    piece.shadow.setAttribute("transform", place)
  }

  function lift(piece, lifted) {
    piece.lifted = lifted
    piece.wrap.classList.toggle("lifted", lifted)
    render(piece)
  }

  function clamp(piece) {
    piece.x = Math.min(Math.max(piece.x, view.left + 0.3), view.right - 0.3)
    piece.y = Math.min(Math.max(piece.y, view.top * 0.5), view.bottom - 0.3)
  }

  function normalise(angle) {
    return ((angle % 360) + 540) % 360 - 180
  }

  function resize() {
    const w = window.innerWidth
    const h = window.innerHeight
    const header = document.querySelector(".bar").offsetHeight
    const inset = getComputedStyle(safeArea)
    const left = parseFloat(inset.paddingLeft) || 0
    const right = parseFloat(inset.paddingRight) || 0
    const bottom = parseFloat(inset.paddingBottom) || 0
    scale = (Math.min(w - left - right, h - header - bottom) * SQUARE_FILL) / 4
    view = { w: w / scale, h: h / scale, top: header / scale, left: left / scale, right: (w - right) / scale, bottom: (h - bottom) / scale }
    svg.setAttribute("viewBox", `0 0 ${view.w} ${view.h}`)
    // Clamping would pull a solved square apart
    if (!solved) pieces.forEach((p) => { clamp(p); render(p) })
    if (landed) {
      const centre = middle()
      pieces.forEach((p) => { p.x += centre.cx - landed.cx; p.y += centre.cy - landed.cy; render(p) })
      landed = centre
      if (stars) twinkle(landed, 0)
    }
  }

  // Middle of the screen, nudged up off the win card in the corner if they'd meet, and never under the header
  function middle() {
    const cx = (view.left + view.right) / 2
    let cy = view.bottom / 2
    const card = winEl.getBoundingClientRect()
    // Measured while still hidden, when it sits a little lower, hence the extra room
    if (card.right / scale > cx - 2.1) cy = Math.min(cy, (card.top - 16) / scale - 2.1)
    return { cx, cy: Math.max(cy, view.top + 2.1), angle: 0 }
  }

  // Grain at any angle, not just the steps pieces turn in, so lining it up across pieces gives nothing away
  function regrain(piece) {
    const { pattern } = piece
    pattern.setAttribute("x", Math.random() * GRAIN.size)
    pattern.setAttribute("y", Math.random() * GRAIN.size)
    pattern.setAttribute("patternTransform", `rotate(${Math.random() * 360})`)
  }

  function fit(piece) {
    const pts = world(piece)
    const pad = 0.1
    const minX = Math.min(...pts.map((p) => p[0]))
    const maxX = Math.max(...pts.map((p) => p[0]))
    const minY = Math.min(...pts.map((p) => p[1]))
    const maxY = Math.max(...pts.map((p) => p[1]))
    piece.x += Math.max(0, view.left + pad - minX) - Math.max(0, maxX - (view.right - pad))
    piece.y += Math.max(0, view.top + pad - minY) - Math.max(0, maxY - (view.bottom - pad))
  }

  function shuffle() {
    clearCelebration()
    // A solved round is over, so shuffling starts a new one
    if (solved) resetTimer()
    scramble(mirrors).forEach((state, i) => {
      pieces[i].angle = normalise(state.turn * ROTATE_STEP)
      pieces[i].flip = state.flip
    })
    pieces.forEach(regrain)
    // Biggest first, so the small ones fill whatever space is left
    const order = [...pieces].sort((a, b) => Math.abs(signedArea(b.local)) - Math.abs(signedArea(a.local)))
    const placed = []
    for (const piece of order) {
      piece.squash = 1
      let best = null
      for (let attempt = 0; attempt < 300; attempt++) {
        piece.x = view.left + Math.random() * (view.right - view.left)
        piece.y = view.top + Math.random() * (view.bottom - view.top)
        fit(piece)
        const poly = world(piece)
        const covered = placed.reduce((sum, other) => sum + overlapArea(poly, other), 0)
        if (!best || covered < best.covered) best = { covered, x: piece.x, y: piece.y }
        if (covered === 0 && attempt > 20) break
      }
      Object.assign(piece, { x: best.x, y: best.y })
      placed.push(world(piece))
      render(piece)
    }
    solved = false
    svg.classList.remove("solved")
    timerEl.classList.remove("solved")
    winEl.classList.remove("shown")
  }

  function resetTimer() {
    startedAt = null
    clearInterval(timerId)
    timerEl.textContent = "0:00"
  }

  function restart() {
    resetTimer()
    shuffle()
  }

  function formatTime(ms) {
    const total = Math.floor(ms / 1000)
    const m = Math.floor(total / 60)
    const s = String(total % 60).padStart(2, "0")
    return `${m}:${s}`
  }

  function startTimer() {
    if (startedAt || solved) return
    startedAt = performance.now()
    timerId = setInterval(() => { timerEl.textContent = formatTime(performance.now() - startedAt) }, 250)
  }

  function check() {
    // Releasing the piece checks again
    if (solved || grab) return
    const polys = pieces.map(world)
    if (!evaluate(polys).solved || !aligned()) return
    const snap = snapTargets(polys)
    // A one-sided piece laid upside down only leaves thin seams, too small for evaluate to catch
    // Swapped look-alike pieces pass evaluate too, so the build has to match PIECES
    if (!snap || pieces.some((p, i) => mirrors[i] === null && p.flip !== snap.mirror)) return
    solved = true
    clearInterval(timerId)
    const time = formatTime(performance.now() - (startedAt ?? performance.now()))
    timerEl.textContent = time
    winTime.textContent = time
    svg.classList.add("solved")
    timerEl.classList.add("solved")

    finish(snap, ++celebration)
  }

  // Every edge runs straight or at 45 degrees, so a piece turned a step off can't be part of the square
  function aligned() {
    const base = pieces[0].angle
    return pieces.every((p) => (((Math.round(p.angle - base) % 45) + 45) % 45) === 0)
  }

  // Resolves when done, or never if a new round started meanwhile
  function tween(ms, run, frame) {
    return new Promise((resolve) => {
      const began = performance.now()
      const step = (now) => {
        if (run !== celebration) return
        const t = Math.min((now - began) / ms, 1)
        frame(t, now - began)
        if (t < 1) requestAnimationFrame(step)
        else resolve()
      }
      requestAnimationFrame(step)
    })
  }

  // Squashes and stretches the whole square around its middle
  function pose({ cx, cy }, sx, sy) {
    layer.setAttribute("transform", `translate(${cx} ${cy}) scale(${sx} ${sy}) translate(${-cx} ${-cy})`)
  }

  // Moves the square as one, part of the way from where it was built to where it lands
  function carry(start, from, to, turn, p) {
    const cx = from.cx + (to.cx - from.cx) * p
    const cy = from.cy + (to.cy - from.cy) * p
    const rad = turn * p
    const c = Math.cos(rad)
    const s = Math.sin(rad)
    pieces.forEach((piece, i) => {
      const ox = start[i].x - from.cx
      const oy = start[i].y - from.cy
      piece.x = cx + ox * c - oy * s
      piece.y = cy + ox * s + oy * c
      piece.angle = start[i].angle + (rad * 180) / Math.PI
      render(piece)
    })
    return { cx, cy }
  }

  async function finish(square, run) {
    // Straightens to whichever side is closest to upright
    const quarter = Math.PI / 2
    const turn = Math.round(square.angle / quarter) * quarter - square.angle
    const to = middle()
    const snapped = pieces.map((p, i) => ({
      x: p.x + square.moves[i][0],
      y: p.y + square.moves[i][1],
      angle: p.angle
    }))

    if (reducedMotion.matches) {
      carry(snapped, square, to, turn, 1)
      landed = to
      winEl.classList.add("shown")
      return
    }

    // Locks in
    const from = pieces.map((p) => [p.x, p.y])
    await tween(SNAP_MS, run, (t) => {
      const ease = 1 - (1 - t) ** 3
      pieces.forEach((p, i) => {
        p.x = from[i][0] + (snapped[i].x - from[i][0]) * ease
        p.y = from[i][1] + (snapped[i].y - from[i][1]) * ease
        render(p)
      })
    })

    // Slides to the middle, shrinking a little and turning upright on the way
    await tween(SLIDE_MS, run, (t) => {
      const p = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2
      const at = carry(snapped, square, to, turn, p)
      const size = 1 - SHRINK * p
      pose(at, size, size)
    })
    pieces.forEach((p) => { p.angle = normalise(Math.round(p.angle)); render(p) })
    landed = to
    celebrate(to, run)
    winEl.classList.add("shown")
  }

  function celebrate({ cx, cy, angle }, run) {
    const deg = (angle * 180) / Math.PI

    // Clipped so the shine only falls on the wood
    const clip = document.createElementNS(NS, "clipPath")
    clip.id = "shine-clip"
    for (const piece of pieces) {
      const poly = document.createElementNS(NS, "polygon")
      poly.setAttribute("points", world(piece).map((p) => p.join(",")).join(" "))
      clip.appendChild(poly)
    }
    defs.appendChild(clip)
    const shine = document.createElementNS(NS, "g")
    shine.classList.add("shine")
    shine.setAttribute("clip-path", "url(#shine-clip)")
    const turned = document.createElementNS(NS, "g")
    turned.setAttribute("transform", `translate(${cx} ${cy}) rotate(${deg + 30})`)
    const band = document.createElementNS(NS, "rect")
    band.setAttribute("y", -4)
    band.setAttribute("width", 1.6)
    band.setAttribute("height", 8)
    band.setAttribute("fill", "url(#shine)")
    turned.appendChild(band)
    shine.appendChild(turned)
    layer.appendChild(shine)

    // Springs back from its shrunk size, overshooting a little before it settles, while the shine sweeps over
    tween(1100, run, (_, ms) => {
      const size = 1 - SHRINK * Math.exp(-ms / 180) * Math.cos(ms / 60)
      pose({ cx, cy }, size, size)
      const sweep = Math.min(Math.max((ms - 120) / 900, 0), 1)
      band.setAttribute("x", -4.5 + sweep * 7.4)
    }).then(() => layer.removeAttribute("transform"))

    const burst = overlay({ cx, cy })
    const half = 2 * scale

    // Outlines that ripple out from where it landed
    COLOURS.slice(0, 2).forEach((colour, i) => {
      const ring = document.createElement("span")
      ring.className = "ring"
      ring.style.cssText = [
        `--size: ${half * 2}px`,
        `--angle: ${deg}deg`,
        `--colour: ${colour}`,
        `--delay: ${i * 110}ms`
      ].join(";")
      burst.append(ring)
    })

    for (let i = 0; i < SPARKS; i++) {
      const a = ((i + Math.random() * 0.6) / SPARKS) * Math.PI * 2
      const edge = half / Math.max(Math.abs(Math.sin(a - angle)), Math.abs(Math.cos(a - angle)))
      const size = Math.min(Math.max(scale * (0.07 + Math.random() * 0.07), 5), 16)
      const spark = document.createElement("span")
      spark.className = "spark"
      spark.style.cssText = [
        `--angle: ${(a * 180) / Math.PI}deg`,
        `--start: ${edge}px`,
        `--reach: ${edge + scale * (0.5 + Math.random() * 1.1)}px`,
        `--size: ${size}px`,
        `--delay: ${Math.random() * 120}ms`,
        `--duration: ${700 + Math.random() * 400}ms`,
        `--colour: ${COLOURS[i % COLOURS.length]}`
      ].join(";")
      burst.append(spark)
    }
    setTimeout(() => burst.remove(), 1500)

    twinkle({ cx, cy, angle }, 150)
  }

  function overlay({ cx, cy }) {
    const el = document.createElement("div")
    el.className = "celebration"
    el.setAttribute("aria-hidden", "true")
    const rect = svg.getBoundingClientRect()
    el.style.left = `${rect.left + cx * scale}px`
    el.style.top = `${rect.top + cy * scale}px`
    document.body.append(el)
    return el
  }

  function twinkle(square, after) {
    stars?.remove()
    stars = overlay(square)
    const half = 2 * scale
    const place = (star) => {
      const along = (Math.random() * 2 - 1) * half
      const out = half + (Math.random() * 0.35 - 0.1) * scale
      const side = Math.floor(Math.random() * 4) * (Math.PI / 2) + square.angle
      star.style.setProperty("--x", `${along * Math.cos(side) - out * Math.sin(side)}px`)
      star.style.setProperty("--y", `${along * Math.sin(side) + out * Math.cos(side)}px`)
      star.style.setProperty("--size", `${scale * (0.2 + Math.random() * 0.25)}px`)
    }
    for (let i = 0; i < TWINKLES; i++) {
      const star = document.createElement("span")
      star.className = "twinkle"
      const period = 1600 + Math.random() * 1400
      star.style.setProperty("--period", `${period}ms`)
      star.style.setProperty("--delay", `${after + Math.random() * period}ms`)
      star.style.setProperty("--colour", COLOURS[(i + 1) % COLOURS.length])
      place(star)
      // Moves while hidden, so each twinkle shows up somewhere new
      star.addEventListener("animationiteration", () => place(star))
      stars.append(star)
    }
  }

  function clearCelebration() {
    celebration++
    stars = null
    landed = null
    layer.removeAttribute("transform")
    layer.querySelector(".shine")?.remove()
    document.getElementById("shine-clip")?.remove()
    document.querySelectorAll(".celebration").forEach((el) => el.remove())
  }

  function checkSoon() {
    clearTimeout(checkId)
    checkId = setTimeout(check, 250)
  }

  function raise(piece) {
    layer.appendChild(piece.wrap)
  }

  function rotate(piece, degrees) {
    piece.angle = normalise(piece.angle + degrees)
    render(piece)
    startTimer()
    checkSoon()
  }

  function flip(piece) {
    if (piece.flipping) return
    piece.flipping = true
    startTimer()
    const from = performance.now()
    const step = (now) => {
      const t = Math.min((now - from) / 180, 1)
      piece.squash = Math.cos(t * Math.PI)
      if (t < 1) {
        render(piece)
        requestAnimationFrame(step)
        return
      }
      piece.squash = 1
      piece.flip *= -1
      piece.angle = normalise(-piece.angle)
      piece.flipping = false
      render(piece)
      check()
    }
    requestAnimationFrame(step)
  }

  function toUnits(e) {
    const rect = svg.getBoundingClientRect()
    return { x: (e.clientX - rect.left) / scale, y: (e.clientY - rect.top) / scale }
  }

  function pieceFrom(target) {
    const el = target.closest?.(".piece")
    return el ? pieces[el.dataset.index] : null
  }

  svg.addEventListener("pointerdown", (e) => {
    if (solved || (e.pointerType === "mouse" && e.button !== 0)) return
    // A second finger anywhere turns the drag into a twist
    if (grab) {
      if (grab.pointers.size < 2) {
        grab.pointers.set(e.pointerId, toUnits(e))
        grab.moved = true
        grab.twist = 0
        svg.setPointerCapture(e.pointerId)
      }
      return
    }
    const piece = pieceFrom(e.target)
    if (!piece) return
    e.preventDefault()
    grab = {
      piece,
      pointers: new Map([[e.pointerId, toUnits(e)]]),
      downAt: performance.now(),
      downX: e.clientX,
      downY: e.clientY,
      moved: false,
      twist: 0
    }
    svg.setPointerCapture(e.pointerId)
    raise(piece)
    lift(piece, true)
    startTimer()
  })

  svg.addEventListener("pointermove", (e) => {
    if (!grab || !grab.pointers.has(e.pointerId)) return
    const before = [...grab.pointers.values()]
    grab.pointers.set(e.pointerId, toUnits(e))
    const after = [...grab.pointers.values()]
    if (!grab.moved && Math.hypot(e.clientX - grab.downX, e.clientY - grab.downY) > 6) grab.moved = true

    const piece = grab.piece
    let from = before[0]
    let to = after[0]
    if (after.length === 2) {
      // Builds up so it turns in the same steps as the scroll wheel
      const turn = Math.atan2(after[1].y - after[0].y, after[1].x - after[0].x) - Math.atan2(before[1].y - before[0].y, before[1].x - before[0].x)
      grab.twist += normalise((turn * 180) / Math.PI)
      const steps = Math.round(grab.twist / ROTATE_STEP)
      if (steps) {
        piece.angle = normalise(piece.angle + steps * ROTATE_STEP)
        grab.twist -= steps * ROTATE_STEP
      }
      from = { x: (before[0].x + before[1].x) / 2, y: (before[0].y + before[1].y) / 2 }
      to = { x: (after[0].x + after[1].x) / 2, y: (after[0].y + after[1].y) / 2 }
    }
    piece.x += to.x - from.x
    piece.y += to.y - from.y
    clamp(piece)
    render(piece)
  })

  function release(e) {
    if (!grab || !grab.pointers.has(e.pointerId)) return
    grab.pointers.delete(e.pointerId)
    if (grab.pointers.size) return

    const { piece, moved, downAt } = grab
    const now = performance.now()
    grab = null
    lift(piece, false)

    const tap = e.type === "pointerup" && !moved && now - downAt < 300
    if (!tap) {
      lastTap = null
      check()
      return
    }
    if (lastTap?.piece === piece && now - lastTap.time < DOUBLE_TAP_MS) {
      lastTap = null
      flip(piece)
      return
    }
    lastTap = { piece, time: now }
  }

  svg.addEventListener("pointerup", release)
  svg.addEventListener("pointercancel", release)
  svg.addEventListener("contextmenu", (e) => e.preventDefault())

  svg.addEventListener("wheel", (e) => {
    const piece = pieceFrom(e.target) ?? grab?.piece
    if (!piece || solved) return
    e.preventDefault()
    const delta = e.deltaY || e.deltaX
    // Mouse wheels turn a step per notch, trackpads build up to one
    if (e.deltaMode !== 0 || Math.abs(delta) >= 50) {
      wheelAcc = 0
      rotate(piece, Math.sign(delta) * ROTATE_STEP)
      return
    }
    wheelAcc += delta
    if (Math.abs(wheelAcc) < 40) return
    rotate(piece, Math.sign(wheelAcc) * ROTATE_STEP)
    wheelAcc = 0
  }, { passive: false })

  document.addEventListener("pointermove", (e) => {
    if (e.pointerType === "mouse") mouse = { x: e.clientX, y: e.clientY }
  })
  document.documentElement.addEventListener("mouseleave", () => (mouse = null))

  document.addEventListener("keydown", (e) => {
    if (solved || e.ctrlKey || e.metaKey || e.altKey || document.querySelector("dialog[open]")) return
    // Looked up on the spot, pieces may have moved under a still cursor
    const piece = grab?.piece ?? (mouse && pieceFrom(document.elementFromPoint(mouse.x, mouse.y)))
    if (!piece) return
    const key = e.key.toLowerCase()
    if (key === "r") rotate(piece, e.shiftKey ? -ROTATE_STEP : ROTATE_STEP)
    else if (key === "f") flip(piece)
  })

  const helpDialog = document.getElementById("help-dialog")
  const resetDialog = document.getElementById("reset-dialog")
  document.getElementById("help").addEventListener("click", () => helpDialog.showModal())
  timerEl.addEventListener("click", () => {
    // Escape and backdrop clicks keep the last answer, so it's cleared first
    resetDialog.returnValue = ""
    resetDialog.showModal()
  })
  for (const dialog of [helpDialog, resetDialog]) {
    // Backdrop clicks land on the dialog itself
    dialog.addEventListener("click", (e) => {
      const r = dialog.getBoundingClientRect()
      const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom
      if (!inside) dialog.close()
    })
  }
  resetDialog.addEventListener("close", () => {
    if (resetDialog.returnValue === "reset") restart()
  })

  document.getElementById("shuffle").addEventListener("click", shuffle)
  document.getElementById("again").addEventListener("click", restart)
  window.addEventListener("resize", resize)

  resize()
  shuffle()
}
