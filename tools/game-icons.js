// Makes the home screen icons from each game's logo.
// Needs sharp: npm install --no-save sharp && node tools/game-icons.js
import path from "path"
import { fileURLToPath } from "url"
import sharp from "sharp"
import games from "../src/data/games.js"

const SRC = fileURLToPath(new URL("../src/", import.meta.url))
const CLEAR = { r: 0, g: 0, b: 0, alpha: 0 }

async function save({ id, logo }, name, size, art, background = CLEAR) {
  const file = path.join(SRC, logo.split("?")[0])
  // PNG logos are 64px art at 4x, so shrink them back first to stay sharp
  const source = file.endsWith(".svg") ? sharp(file, { density: 72 * art / 64 }) : sharp(await sharp(file).resize(64, 64, { kernel: "nearest" }).toBuffer())
  const input = await source.resize(art, art, { kernel: file.endsWith(".svg") ? "lanczos3" : "nearest" }).png().toBuffer()
  await sharp({ create: { width: size, height: size, channels: 4, background } })
    .composite([{ input }])
    .png({ compressionLevel: 9 })
    .toFile(path.join(SRC, "games", id, name))
}

for (const game of games) {
  await save(game, "icon-192.png", 192, 192)
  await save(game, "icon-512.png", 512, 512)
  // Android crops this one however it likes, hence the padding
  await save(game, "icon-maskable-512.png", 512, 320, game.colour)
  await save(game, "icon-apple-180.png", 180, 128, game.colour)
}
