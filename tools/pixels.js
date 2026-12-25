// Needs ffmpeg
import { execFileSync } from "child_process"
import { fileURLToPath } from "url"

export const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)).concat(255)
export const mod = (a, n) => ((a % n) + n) % n

// Random, but the same random every time
export const randomFrom = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32
}

export function save(w, h, pixels, file) {
  const out = fileURLToPath(new URL(`../src/games/${file}`, import.meta.url))
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${w}x${h}`, "-i", "-", "-pix_fmt", "bgra", "-c:v", "libwebp", "-lossless", "1", "-compression_level", "6", "-quality", "100", out], { input: pixels })
}
