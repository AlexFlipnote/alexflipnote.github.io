import { createHash } from "crypto"
import fs from "fs"
import { asset } from "mothwing"
import path from "path"
import games from "../data/games.js"

// Panic button, set to false and deploy if the offline stuff ever goes to shit
const OFFLINE = true

const icon = (id, size, purpose) => ({
  src: `/games/${id}/icon-${purpose === "maskable" ? "maskable-" : ""}${size}.png`,
  sizes: `${size}x${size}`,
  type: "image/png",
  purpose
})

const manifest = ({ id, title, description, colour }) => ({
  id: `/games/${id}/`,
  name: title,
  short_name: title,
  description,
  lang: "en",
  start_url: `/games/${id}/`,
  scope: `/games/${id}/`,
  display: "standalone",
  theme_color: colour,
  background_color: colour,
  categories: ["games"],
  icons: [icon(id, 192, "any"), icon(id, 512, "any"), icon(id, 512, "maskable")]
})

function filesFor(out, id) {
  const html = fs.readFileSync(path.join(out, "games", id, "index.html"), "utf8")
  const linked = [...html.matchAll(/<(?:script|link)\s[^>]*?(?:src|href)="(\/[^"]+\.(?:js|css|png|svg)(?:\?[^"]*)?)"/g)].map((match) => match[1])
  // The card games share their deck, the rest have no use for it
  const deck = html.includes("/games/shared/cards/") ? ["games/shared/cards"] : []
  const art = [`games/${id}`, ...deck, "games/shared/flags", "games/shared/icons"].flatMap((folder) => fs.readdirSync(path.join(out, folder))
    .filter((file) => /\.(webp|png|svg)$/.test(file))
    .map((file) => `/${folder}/${file}`))

  const files = new Map([[`/games/${id}/`, `/games/${id}/`]])
  for (const url of [...linked, ...art]) {
    const file = url.split("?")[0]
    // No need for the home screen icons offline
    if (!/\/icon-[^/]*\.png$/.test(file) && !files.has(file)) files.set(file, url)
  }
  return files
}

// mothwing only hashes the JS and CSS links, this covers the page and art too
export default function writeApps({ site }) {
  const worker = fs.readFileSync(new URL(`./${OFFLINE ? "worker" : "worker-off"}.js`, import.meta.url), "utf8")

  for (const game of games) {
    const folder = path.join(site.out, "games", game.id)
    fs.writeFileSync(path.join(folder, "app.webmanifest"), JSON.stringify(manifest(game)))

    const files = filesFor(site.out, game.id)
    const urls = [...files.values()]
    const read = (file) => fs.readFileSync(path.join(site.out, file.endsWith("/") ? `${file}index.html` : file))
    const built = [...files.keys()].map(read)
    const version = asset("sw.js", Buffer.concat([Buffer.from(worker + urls), ...built])).url.split("?v=")[1]
    // offline.js looks for this one to know if there's an update
    const page = path.join(folder, "index.html")
    fs.writeFileSync(page, fs.readFileSync(page, "utf8").replace(/data-version(="")?(?=[\s>])/, `data-version="${version}"`))

    // So the worker only downloads what changed. After the version is in the page, or that one never matches
    const hashes = Object.fromEntries([...files].map(([file, url]) => [url, createHash("sha256").update(read(file)).digest("hex").slice(0, 12)]))
    const settings = { GAME: game.id, VERSION: version, FILES: hashes }
    const constants = Object.entries(settings).map(([key, value]) => `const ${key} = ${JSON.stringify(value)}\n`).join("")
    fs.writeFileSync(path.join(folder, "sw.js"), `${constants}\n${worker}`)
  }

  // The Solitaire people already have looks for the cards in the old folder, and shows nothing if they are gone.
  // Can go once everyone has a newer one
  const cards = path.join(site.out, "games/shared/cards")
  for (const file of fs.readdirSync(cards).filter((name) => name.endsWith(".webp"))) fs.copyFileSync(path.join(cards, file), path.join(site.out, "games/solitaire", file))
}
