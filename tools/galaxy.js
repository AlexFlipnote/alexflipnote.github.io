// Makes the galaxy behind the games page. Needs ffmpeg: node tools/galaxy.js
import { hex, mod, randomFrom, save } from "./pixels.js"

const random = randomFrom(77)
const smooth = (t) => t * t * (3 - 2 * t)
const clamp = (t) => Math.min(1, Math.max(0, t))

// Noise that wraps around, so no ugly seams
function clouds(columns, rows, octaves) {
  const layers = Array.from({ length: octaves }, (_, i) => {
    const [c, r] = [columns << i, rows << i]
    return { c, r, values: Array.from({ length: c * r }, random) }
  })
  return (u, v) => {
    let [sum, total] = [0, 0]
    layers.forEach(({ c, r, values }, i) => {
      const [x, y] = [mod(u, 1) * c, mod(v, 1) * r]
      const [x0, y0] = [Math.floor(x), Math.floor(y)]
      const at = (dx, dy) => values[mod(y0 + dy, r) * c + mod(x0 + dx, c)]
      const [tx, ty] = [smooth(x - x0), smooth(y - y0)]
      const top = at(0, 0) + (at(1, 0) - at(0, 0)) * tx
      const bottom = at(0, 1) + (at(1, 1) - at(0, 1)) * tx
      sum += (top + (bottom - top) * ty) / 2 ** i
      total += 1 / 2 ** i
    })
    return sum / total
  }
}

// Everything around #14bae4, because I'm predictable

const W = 640
const H = 360
const RASPBERRY = ["#04060a", "#050a10", "#061019", "#071824", "#082331", "#093041", "#0b4054"].map(hex)
const NAVY = ["#04060a", "#060810", "#080c1a", "#0a1226", "#0d1932", "#11213f", "#162b4e"].map(hex)
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
const warp = clouds(3, 2, 3)
const shape = clouds(5, 3, 5)
const hue = clouds(3, 2, 3)

const galaxy = Buffer.alloc(W * H * 4)
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const [u, v] = [x / W, y / H]
  const bend = (warp(u, v) - 0.5) * 0.7
  const band = 0.5 + 0.5 * Math.cos((u + v + bend) * Math.PI * 2)
  const light = clamp((shape(u + bend * 0.2, v) - 0.3) * 2) * (0.25 + 0.75 * band ** 1.5)
  const dither = (BAYER[(y % 4) * 4 + (x % 4)] + 0.5) / 16
  const ramp = (hue(u, v) - 0.5) * 5 + 0.5 > dither ? RASPBERRY : NAVY
  galaxy.set(ramp[Math.min(ramp.length - 1, Math.floor(light * (ramp.length - 1) + dither))], (y * W + x) * 4)
}
for (let i = 0; i < 420; i++) {
  const at = (Math.floor(random() * H) * W + Math.floor(random() * W)) * 4
  galaxy.set(hex(["#23404d", "#36606f", "#5f93a4"][Math.floor(random() ** 2 * 3)]), at)
}
save(W, H, galaxy, "shared/galaxy.webp")

// Three sizes, so they never line up the same way

const COLOURS = ["#ffffff", "#b9ecfa", "#62d3f0", "#14bae4"].map(hex)
const LAYERS = [{ size: 211, dots: 14, small: 5, big: 1 }, { size: 257, dots: 18, small: 6, big: 2 }, { size: 307, dots: 22, small: 8, big: 2 }]
LAYERS.forEach(({ size, dots, small, big }, i) => {
  const pixels = Buffer.alloc(size * size * 4)
  const star = (reach) => {
    const [cx, cy] = [Math.floor(random() * size), Math.floor(random() * size)]
    const [r, g, b] = COLOURS[Math.floor(random() * COLOURS.length)]
    const put = (dx, dy, alpha) => pixels.set([r, g, b, alpha], (mod(cy + dy, size) * size + mod(cx + dx, size)) * 4)
    for (let d = reach; d > 0; d--) for (const [dx, dy] of [[d, 0], [-d, 0], [0, d], [0, -d]]) put(dx, dy, Math.round(230 * (1 - d / (reach + 1))))
    if (reach > 2) for (const [dx, dy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) put(dx, dy, 90)
    put(0, 0, 255)
  }
  for (let n = 0; n < dots; n++) star(0)
  for (let n = 0; n < small; n++) star(1)
  for (let n = 0; n < big; n++) star(3)
  save(size, size, pixels, `shared/stars-${i + 1}.webp`)
})
