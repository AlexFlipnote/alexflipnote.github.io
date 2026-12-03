// Laid out as the solved 4 by 4 square
const PIECES = [
  { points: [[0, 0], [2, 0], [1, 1]] },
  { points: [[3, 0], [4, 0], [4, 1]] },
  { points: [[1, 1], [2, 0], [3, 0], [4, 1], [2.5, 2.5]] },
  { points: [[0, 0], [2.5, 2.5], [1.625, 3.375], [0, 1.75]], wood: "plank" },
  { points: [[0, 1.75], [2.25, 4], [0, 4]] },
  { points: [[1.625, 3.375], [4, 1], [4, 4], [2.25, 4]] }
]

// Average seam width in square units. Overlaps get less room, a looser limit lets a mirrored piece pass
const TOLERANCE = { gap: 0.2, overlap: 0.1, aspect: 1.07 }
const ROTATE_STEP = 15
const SQUARE_FILL = 0.8
const SNAP_MS = 220
const SPARKS = 36
const TWINKLES = 22
const COLOURS = ["#14bae4", "#d4af37", "#fff3d6"]
const DOUBLE_TAP_MS = 350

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
// Null when it was built some other way than PIECES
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
        if (far > 0.6) score = Infinity
        score += far
        moves.push([pulls.reduce((sum, p) => sum + p[0], 0) / pulls.length, pulls.reduce((sum, p) => sum + p[1], 0) / pulls.length])
      }
      if (score < (best?.score ?? Infinity)) best = { score, moves, cx: rect.cx, cy: rect.cy, angle: turn }
    }
  }
  return best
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
  let view = { w: 1, h: 1, top: 0 }
  let grab = null
  let lastTap = null
  let active = null
  let solved = false
  let startedAt = null
  let timerId = null
  let wheelAcc = 0
  let checkId = null
  // Bumped each round, so a celebration still animating stops when a new round starts
  let celebration = 0
  let stars = null
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)")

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
    poly.setAttribute("fill", def.wood === "plank" ? "url(#wood-plank)" : "url(#wood)")
    body.appendChild(poly)
    wrap.append(shadow, body)
    layer.appendChild(wrap)
    return { local, wrap, shadow, body, x: 0, y: 0, angle: 0, flip: 1, squash: 1, lifted: false }
  })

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
    const [dx, dy] = piece.lifted ? [0.08, 0.16] : [0.03, 0.05]
    piece.body.setAttribute("transform", `translate(${piece.x} ${piece.y}) ${shape}`)
    piece.shadow.setAttribute("transform", `translate(${piece.x + dx} ${piece.y + dy}) ${shape}`)
  }

  function lift(piece, lifted) {
    piece.lifted = lifted
    piece.wrap.classList.toggle("lifted", lifted)
    render(piece)
  }

  function clamp(piece) {
    piece.x = Math.min(Math.max(piece.x, 0.3), view.w - 0.3)
    piece.y = Math.min(Math.max(piece.y, view.top * 0.5), view.h - 0.3)
  }

  function normalise(angle) {
    return ((angle % 360) + 540) % 360 - 180
  }

  function resize() {
    const w = window.innerWidth
    const h = window.innerHeight
    const header = document.querySelector(".bar").offsetHeight
    scale = (Math.min(w, h - header) * SQUARE_FILL) / 4
    view = { w: w / scale, h: h / scale, top: header / scale }
    svg.setAttribute("viewBox", `0 0 ${view.w} ${view.h}`)
    // Clamping would pull a solved square apart
    if (!solved) pieces.forEach((p) => { clamp(p); render(p) })
    if (stars) twinkle(JSON.parse(stars.dataset.square), 0)
  }

  function fit(piece) {
    const pts = world(piece)
    const pad = 0.1
    const minX = Math.min(...pts.map((p) => p[0]))
    const maxX = Math.max(...pts.map((p) => p[0]))
    const minY = Math.min(...pts.map((p) => p[1]))
    const maxY = Math.max(...pts.map((p) => p[1]))
    piece.x += Math.max(0, pad - minX) - Math.max(0, maxX - (view.w - pad))
    piece.y += Math.max(0, view.top + pad - minY) - Math.max(0, maxY - (view.h - pad))
  }

  function shuffle() {
    clearCelebration()
    // Biggest first, so the small ones fill whatever space is left
    const order = [...pieces].sort((a, b) => Math.abs(signedArea(b.local)) - Math.abs(signedArea(a.local)))
    const placed = []
    for (const piece of order) {
      piece.squash = 1
      let best = null
      for (let attempt = 0; attempt < 300; attempt++) {
        piece.x = Math.random() * view.w
        piece.y = view.top + Math.random() * (view.h - view.top)
        piece.angle = normalise(Math.floor(Math.random() * 24) * ROTATE_STEP)
        piece.flip = Math.random() < 0.5 ? 1 : -1
        fit(piece)
        const poly = world(piece)
        const covered = placed.reduce((sum, other) => sum + overlapArea(poly, other), 0)
        if (!best || covered < best.covered) best = { covered, x: piece.x, y: piece.y, angle: piece.angle, flip: piece.flip }
        if (covered === 0 && attempt > 20) break
      }
      Object.assign(piece, { x: best.x, y: best.y, angle: best.angle, flip: best.flip })
      placed.push(world(piece))
      render(piece)
    }
    solved = false
    startedAt = null
    clearInterval(timerId)
    timerEl.textContent = "0:00"
    svg.classList.remove("solved")
    winEl.classList.add("hidden")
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
    if (!evaluate(polys).solved) return
    solved = true
    clearInterval(timerId)
    const time = formatTime(performance.now() - (startedAt ?? performance.now()))
    timerEl.textContent = time
    winTime.textContent = time
    svg.classList.add("solved")
    winEl.classList.remove("hidden")

    const snap = snapTargets(polys)
    const rect = minRect(convexHull(polys.flat()))
    const square = snap ?? { cx: rect.cx, cy: rect.cy, angle: rect.angle }
    const run = ++celebration
    if (!snap || reducedMotion.matches) {
      snap?.moves.forEach(([dx, dy], i) => { pieces[i].x += dx; pieces[i].y += dy; render(pieces[i]) })
      if (!reducedMotion.matches) celebrate(square, run)
      return
    }
    const from = pieces.map((p) => [p.x, p.y])
    const began = performance.now()
    const slide = (now) => {
      if (run !== celebration) return
      const t = Math.min((now - began) / SNAP_MS, 1)
      const ease = 1 - (1 - t) ** 3
      pieces.forEach((p, i) => {
        p.x = from[i][0] + snap.moves[i][0] * ease
        p.y = from[i][1] + snap.moves[i][1] * ease
        render(p)
      })
      if (t < 1) requestAnimationFrame(slide)
      else celebrate(square, run)
    }
    requestAnimationFrame(slide)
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
    svg.querySelector("defs").appendChild(clip)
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

    const began = performance.now()
    const animate = (now) => {
      if (run !== celebration) return
      const t = now - began
      const pop = Math.min(t / 450, 1)
      const size = 1 + 0.045 * Math.sin(pop * Math.PI)
      layer.setAttribute("transform", `translate(${cx} ${cy}) scale(${size}) translate(${-cx} ${-cy})`)
      const sweep = Math.min(Math.max((t - 120) / 900, 0), 1)
      band.setAttribute("x", -4.5 + sweep * 7.4)
      if (t < 1100) requestAnimationFrame(animate)
    }
    requestAnimationFrame(animate)

    const burst = overlay({ cx, cy })
    const half = 2 * scale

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
    stars.dataset.square = JSON.stringify(square)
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
    active = piece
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

  document.addEventListener("keydown", (e) => {
    if (!active || solved || e.ctrlKey || e.metaKey || e.altKey || helpDialog.open) return
    const key = e.key.toLowerCase()
    if (key === "r") rotate(active, e.shiftKey ? -ROTATE_STEP : ROTATE_STEP)
    else if (key === "f") flip(active)
  })

  const helpDialog = document.getElementById("help-dialog")
  document.getElementById("help").addEventListener("click", () => helpDialog.showModal())
  // Backdrop clicks land on the dialog itself
  helpDialog.addEventListener("click", (e) => {
    const r = helpDialog.getBoundingClientRect()
    const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom
    if (!inside) helpDialog.close()
  })

  document.getElementById("shuffle").addEventListener("click", shuffle)
  document.getElementById("again").addEventListener("click", shuffle)
  window.addEventListener("resize", resize)

  resize()
  shuffle()
}
