// Turns the deck in tools/images into the cards, and draws the tables and logos of the card games. Swap them out for your own if you want.
// Needs ffmpeg: node tools/cards.js
import { execFileSync } from "child_process"
import path from "path"
import { fileURLToPath } from "url"
import { hex, mod } from "./pixels.js"

const SOURCE = fileURLToPath(new URL("images/", import.meta.url))
const OUT = fileURLToPath(new URL("../src/games/", import.meta.url))

// Art pixels
const W = 71
const H = 95
const PAPER = [255, 255, 255, 255]
const EDGE = [176, 186, 200, 255]

const image = (w, h) => ({ w, h, d: Buffer.alloc(w * h * 4) })
const get = (img, x, y) => (x < 0 || y < 0 || x >= img.w || y >= img.h ? [0, 0, 0, 0] : [...img.d.subarray((y * img.w + x) * 4, (y * img.w + x) * 4 + 4)])
const set = (img, x, y, c) => { if (x >= 0 && y >= 0 && x < img.w && y < img.h) img.d.set(c, (y * img.w + x) * 4) }

// The sheets are 2x, so take every other pixel
function load(file) {
  const [w, h] = execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=width,height", "-of", "csv=p=0", file]).toString().trim().split(",").map(Number)
  const raw = execFileSync("ffmpeg", ["-v", "error", "-i", file, "-f", "rawvideo", "-pix_fmt", "rgba", "-"], { maxBuffer: 1e9 })
  const big = { w, h, d: raw }
  const img = image(w / 2, h / 2)
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) set(img, x, y, get(big, x * 2, y * 2))
  return img
}

const WEBP = ["-pix_fmt", "bgra", "-c:v", "libwebp", "-lossless", "1", "-compression_level", "6", "-quality", "100"]

function save(img, name, scale = 1) {
  const big = image(img.w * scale, img.h * scale)
  for (let y = 0; y < big.h; y++) for (let x = 0; x < big.w; x++) set(big, x, y, get(img, Math.floor(x / scale), Math.floor(y / scale)))
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${big.w}x${big.h}`, "-i", "-", ...(name.endsWith(".png") ? [] : WEBP), path.join(OUT, name)], { input: big.d })
}

function crop(img, x0, y0, w, h) {
  const out = image(w, h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) set(out, x, y, get(img, x0 + x, y0 + y))
  return out
}

function trim(img) {
  let [x0, y0, x1, y1] = [img.w, img.h, -1, -1]
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) if (get(img, x, y)[3]) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y) }
  return crop(img, x0, y0, x1 - x0 + 1, y1 - y0 + 1)
}

function draw(to, img, ox, oy, scale = 1, inside = () => true) {
  for (let y = 0; y < img.h * scale; y++) for (let x = 0; x < img.w * scale; x++) {
    const c = get(img, Math.floor(x / scale), Math.floor(y / scale))
    if (c[3] && inside(ox + x, oy + y)) set(to, ox + x, oy + y, c)
  }
}

// Corners are cut in steps, no rounded nonsense
function inCard(x, y, inset = 0) {
  const dx = Math.min(x - 1, W - 2 - x) - inset
  const dy = Math.min(y - 1, H - 2 - y) - inset
  if (dx < 0 || dy < 0) return false
  const cut = Math.max(0, 3 - inset)
  return dx + dy >= cut
}

function paper() {
  const card = image(W, H)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (inCard(x, y)) set(card, x, y, inCard(x, y, 1) ? PAPER : EDGE)
  return card
}

const sheets = { standard: load(path.join(SOURCE, "8BitDeck.png")) }

// The king of clubs is missing half an eye and some hair, poor bastard. The king of hearts has spares
for (const sheet of Object.values(sheets)) {
  const [x0, hearts, clubs] = [11 * W, 0, H]
  for (let y = 52; y < 60; y++) for (let x = 38; x < 52; x++) {
    if (!get(sheet, x0 + x, hearts + y)[3] || get(sheet, x0 + x, clubs + y)[3]) continue
    // This deck fades from top to bottom, so grab the colour from the same row
    const from = Array.from({ length: W }, (_, i) => get(sheet, x0 + i, clubs + y)).find((c) => c[3])
    set(sheet, x0 + x, clubs + y, from)
  }
}

// Plain red and black, the one you get by default
const pale = (c) => c[3] && Math.min(c[0], c[1], c[2]) > 170
// The red hats have no pattern, so borrow it from the clubs. Diamonds sit 2 pixels lower, and that king 1 to the left, of course
const hat = (suit, column, x, y) => get(sheets.standard, x + (suit === 2 && column === 11 ? 1 : 0), H + (y % H) - suit)
sheets.classic = image(sheets.standard.w, sheets.standard.h)
for (let y = 0; y < sheets.classic.h; y++) for (let x = 0; x < sheets.classic.w; x++) {
  const c = get(sheets.standard, x, y)
  if (!c[3]) continue
  const [suit, column] = [Math.floor(y / H), Math.floor(x / W)]
  const red = suit % 2 === 0
  const from = red && column >= 9 && column <= 11 ? hat(suit, column, x, y) : c
  set(sheets.classic, x, y, pale(from) ? from : hex(red ? "#d3202c" : "#23262d"))
}

// The sheet goes 2 to ace, I go ace to king. Took way too long to notice
const column = (rank) => (rank + 12) % 13
const cell = (sheet, suit, rank) => crop(sheet, column(rank) * W, suit * H, W, H)

// Only the character, without the number and suit in the corners
function portrait(sheet, suit, rank) {
  const art = cell(sheet, suit, rank)
  const two = cell(sheet, suit, 1)
  const clear = (x, y) => set(art, x, y, [0, 0, 0, 0])
  for (let y = 0; y < 20; y++) for (let x = 0; x < 15; x++) {
    clear(x, y)
    clear(W - 1 - x, H - 1 - y)
  }
  // The pips are a pixel off on SOME of the cards. Not all of them, just some. So now we have to go looking for the damn things
  for (const [x0, y0] of [[0, 20], [W - 15, H - 30]]) {
    const pip = []
    for (let y = y0; y < y0 + 10; y++) for (let x = x0; x < x0 + 15; x++) if (get(two, x, y)[3]) pip.push([x, y])
    let best = { hits: -1 }
    for (let dy = -3; dy <= 3; dy++) for (let dx = -4; dx <= 4; dx++) {
      const hits = pip.filter(([x, y]) => get(art, x + dx, y + dy)[3]).length - (Math.abs(dx) + Math.abs(dy)) / 100
      if (hits > best.hits) best = { hits, dx, dy }
    }
    for (const [x, y] of pip) clear(x + best.dx, y + best.dy)
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const corner = (x < 16 && y < 32) || (x > W - 17 && y > H - 33)
    if (!corner || !get(art, x, y)[3]) continue
    const speck = [[x, y]]
    for (const [px, py] of speck) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const [nx, ny] = [px + dx, py + dy]
      if (speck.length < 9 && get(art, nx, ny)[3] && !speck.some(([sx, sy]) => sx === nx && sy === ny)) speck.push([nx, ny])
    }
    if (speck.length < 9) speck.forEach(([sx, sy]) => clear(sx, sy))
  }
  return art
}

for (const [name, sheet] of Object.entries(sheets)) {
  const normal = image(W * 13, H * 4)
  const large = image(W * 13, H * 4)
  for (let suit = 0; suit < 4; suit++) for (let rank = 0; rank < 13; rank++) {
    const face = cell(sheet, suit, rank)
    const card = paper()
    draw(card, face, 0, 0)
    draw(normal, card, rank * W, suit * H)

    const big = paper()
    const inside = (x, y) => inCard(x, y, 1)
    const number = trim(crop(face, 0, 0, 16, 20))
    const pip = trim(crop(cell(sheet, suit, 1), 0, 20, 15, 10))
    draw(big, number, 5, 4, 2)
    draw(big, pip, W - 5 - pip.w * 2, 7, 2)
    if (rank > 0 && rank < 10) {
      const middle = trim(crop(cell(sheet, suit, 2), 20, 38, 31, 20))
      draw(big, middle, Math.round((W - middle.w * 3) / 2), 63 - Math.round(middle.h * 1.5), 3)
    } else {
      draw(big, portrait(sheet, suit, rank), 0, rank ? 22 : 17, 1, (x, y) => inside(x, y) && y > 29)
    }
    draw(large, big, rank * W, suit * H)
  }
  save(normal, `shared/cards/cards-${name}.webp`, 2)
  save(large, `shared/cards/cards-${name}-large.webp`, 2)
}

// Fill the faces with white, or the pattern shines through and it looks cursed
function solid(art) {
  const pad = crop(art, -2, -2, art.w + 4, art.h + 4)
  const outside = new Set()
  const queue = [[0, 0]]
  while (queue.length) {
    const [x, y] = queue.pop()
    const key = y * pad.w + x
    if (x < 0 || y < 0 || x >= pad.w || y >= pad.h || outside.has(key) || get(pad, x, y)[3]) continue
    outside.add(key)
    queue.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1])
  }
  const out = image(pad.w, pad.h)
  for (let y = 0; y < pad.h; y++) for (let x = 0; x < pad.w; x++) {
    const c = get(pad, x, y)
    if (c[3]) set(out, x, y, c)
    else if (!outside.has(y * pad.w + x)) set(out, x, y, PAPER)
    else if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => get(pad, x + dx, y + dy)[3])) set(out, x, y, PAPER)
  }
  return out
}

const cx = (W - 1) / 2
const cy = (H - 1) / 2
const STARS = [[12, 14, 1], [24, 9, 0], [37, 13, 0], [50, 10, 1], [60, 19, 0], [9, 27, 0], [20, 20, 0], [57, 32, 0], [8, 45, 1], [62, 50, 1], [10, 62, 0], [16, 76, 1], [27, 84, 0], [23, 72, 0], [38, 78, 1], [50, 85, 0], [56, 74, 1], [62, 64, 0], [46, 74, 0], [9, 86, 0], [30, 17, 1], [61, 86, 0]]
const PATTERNS = {
  lattice: (x, y) => mod(x - cx + y - cy, 8) === 0 || mod(x - cx - y + cy, 8) === 0,
  argyle: (x, y) => mod(Math.floor((x + y - 3) / 8) + Math.floor((x - y + 99) / 8), 2) === 0,
  dots: (x, y) => mod(x - 1, 6) < 2 && mod(y + 3 * mod(Math.floor((x - 1) / 6), 2), 6) < 2,
  scales: (x, y) => {
    const row = Math.floor(y / 5)
    const dx = mod(x + (row % 2) * 5, 10) - 4.5
    return Math.abs(Math.hypot(dx, mod(y, 5)) - 4.6) < 0.6
  },
  rays: (x, y) => mod(Math.floor((Math.atan2(y - cy, x - cx) / Math.PI) * 12 + 100), 2) === 0,
  stars: (x, y) => STARS.some(([sx, sy, big]) => Math.abs(x - sx) + Math.abs(y - sy) <= big),
  waves: (x, y) => mod(y + Math.round(2 * Math.sin((x / 14) * Math.PI * 2)), 6) < 2,
  checks: (x, y) => mod(Math.floor((x - 5) / 5) + Math.floor((y - 5) / 5), 2) === 0
}

const BACKS = [
  { pattern: "lattice", base: "#d8414f", line: "#ee7d83", suit: 0 },
  { pattern: "scales", base: "#2f7f6b", line: "#58ad92", suit: 1 },
  { pattern: "rays", base: "#ee8a3c", line: "#f7a85a", suit: 2 },
  { pattern: "stars", base: "#343b63", line: "#e9dfa8", suit: 3 },
  { pattern: "waves", base: "#2f7fc4", line: "#5ba6e0", suit: 1 },
  { pattern: "argyle", base: "#c95f8d", line: "#dd83aa", suit: 0 },
  { pattern: "dots", base: "#7a58b0", line: "#a98ad6", suit: 3 },
  { pattern: "checks", base: "#4a5560", line: "#5f6c78", suit: 2 }
]

const extras = image(W * (BACKS.length + 2), H)
BACKS.forEach(({ pattern, base, line, suit }, i) => {
  const card = paper()
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!inCard(x, y, 4)) continue
    set(card, x, y, hex(inCard(x, y, 5) && !inCard(x, y, 6) ? line : PATTERNS[pattern](x, y) && inCard(x, y, 6) ? line : base))
  }
  const head = solid(trim(portrait(sheets.standard, suit, 0)))
  draw(card, head, Math.round((W - head.w) / 2), Math.round((H - head.h) / 2))
  draw(extras, card, i * W, 0)
})

// Empty slot, and the one with the arrow
for (const [i, arrow] of [[BACKS.length, false], [BACKS.length + 1, true]]) {
  const slot = image(W, H)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!inCard(x, y)) continue
    set(slot, x, y, inCard(x, y, 2) ? [0, 40, 10, 50] : [225, 255, 215, 120])
    if (!arrow) continue
    const r = Math.hypot(x - cx, y - cy)
    const turn = Math.atan2(y - cy, x - cx)
    const head = x >= cx + 6 && x <= cx + 20 && y >= cy - 9 && y <= cy - 2 && Math.abs(x - (cx + 13)) <= cy - 2 - y
    if ((r > 10.5 && r < 15.5 && !(turn > -0.75 && turn < 0.1)) || head) set(slot, x, y, [225, 255, 215, 190])
  }
  draw(extras, slot, i * W, 0)
}
save(extras, "shared/cards/backs.webp", 2)

// Logos. Thick lines or they turn to mush as a favicon

const INK = hex("#1e223c")
function blankLogo() {
  const logo = image(64, 64)
  for (let y = 0; y < 64; y++) for (let x = 0; x < 48; x++) {
    const [dx, dy] = [Math.min(x, 47 - x), Math.min(y, 63 - y)]
    if (dx + dy >= 3) set(logo, 8 + x, y, dx < 2 || dy < 2 || dx + dy < 5 ? INK : PAPER)
  }
  return logo
}

// Just the ace of hearts
const logo = blankLogo()
draw(logo, trim(crop(cell(sheets.standard, 0, 0), 0, 0, 16, 20)), 13, 5, 2)
draw(logo, trim(crop(cell(sheets.standard, 0, 2), 20, 38, 31, 20)), 18, 29, 3)
save(logo, "solitaire/logo.png", 4)

// Grass, basically Windows XP

let seed = 1995
const random = () => ((seed = Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x9e3779b9 | 0) >>> 0) / 2 ** 32
const SIZE = 128
const TABLES = {
  "solitaire/grass.webp": ["#2c7a35", "#2f8039", "#29732f", "#34883e"]
}

function meadow(colours) {
  seed = 1995
  const grass = image(SIZE, SIZE)
  const BLADES = colours.map(hex)
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) set(grass, x, y, BLADES[0])
  // Patches first, then tufts. It wraps around, touch grass forever
  const put = (x, y, c) => set(grass, mod(x, SIZE), mod(y, SIZE), c)
  for (let i = 0; i < 26; i++) {
    const [px, py, r, c] = [random() * SIZE, random() * SIZE, 5 + random() * 11, BLADES[1 + Math.floor(random() * 2)]]
    for (let y = -r; y < r; y++) for (let x = -r; x < r; x++) if (Math.hypot(x, y * 1.5) + random() * 4 < r) put(Math.round(px + x), Math.round(py + y), c)
  }
  for (let i = 0; i < 230; i++) {
    const [x, y] = [Math.floor(random() * SIZE), Math.floor(random() * SIZE)]
    const c = BLADES[random() < 0.55 ? 3 : 2]
    const tall = random() < 0.5
    put(x, y, c); put(x, y - 1, c)
    if (tall) put(x, y - 2, c)
    put(x - 1, y - (tall ? 2 : 1), c)
    if (random() < 0.6) put(x + 2, y, c), put(x + 2, y - 1, c), put(x + 3, y - 2, c)
  }
  return grass
}

for (const [file, colours] of Object.entries(TABLES)) save(meadow(colours), file)
