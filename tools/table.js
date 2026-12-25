// Makes the planks under Square Puzzle. Needs ffmpeg: node tools/table.js
import { hex, mod, randomFrom, save } from "./pixels.js"

const random = randomFrom(4)
const SIZE = 128
const PLANK = 32
const BOARDS = ["#443023", "#473226", "#412d21", "#463125"].map(hex)
const [DARK, LIGHT, GAP, EDGE] = ["#3b291e", "#4f382a", "#2b1d14", "#543c2d"].map(hex)
const table = Buffer.alloc(SIZE * SIZE * 4)
const put = (x, y, c) => table.set(c, (mod(y, SIZE) * SIZE + mod(x, SIZE)) * 4)

for (let row = 0; row < SIZE / PLANK; row++) {
  const top = row * PLANK
  for (let y = 0; y < PLANK; y++) for (let x = 0; x < SIZE; x++) put(x, top + y, y === 0 ? GAP : y === 1 ? EDGE : BOARDS[row])
  // Grain, wobbles a bit so it doesn't look like a barcode
  for (let i = 0; i < 16; i++) {
    let y = 4 + Math.floor(random() * (PLANK - 7))
    const [start, length, c] = [Math.floor(random() * SIZE), 10 + Math.floor(random() * 44), random() < 0.65 ? DARK : LIGHT]
    for (let x = 0; x < length; x++) {
      if (random() < 0.06) y = Math.min(PLANK - 3, Math.max(3, y + (random() < 0.5 ? 1 : -1)))
      put(start + x, top + y, c)
    }
  }
  // Nails, very important
  const joint = 20 + row * 52
  for (let y = 0; y < PLANK; y++) put(joint, top + y, GAP), y && put(joint + 1, top + y, EDGE)
  for (const x of [joint - 5, joint + 6]) for (const y of [7, PLANK - 7]) put(x, top + y, GAP), put(x + 1, top + y, GAP), put(x, top + y + 1, GAP), put(x + 1, top + y + 1, DARK)
}
save(SIZE, SIZE, table, "squarepuzzle/table.webp")
