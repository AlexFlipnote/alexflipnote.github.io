import fs from "fs"
import path from "path"
import { fileURLToPath } from "url"
import { asset } from "mothwing"
import { Marked } from "marked"

const DOCS = fileURLToPath(new URL("../docs/", import.meta.url))
const WPM = 200

// Either docs/<id>.md, or docs/<id>/index.md if it has images and such
const ENTRIES = fs.readdirSync(DOCS, { withFileTypes: true }).flatMap((entry) => {
  if (entry.isFile() && entry.name.endsWith(".md")) return [{ id: entry.name.slice(0, -3), file: entry.name, files: [] }]

  const folder = path.join(DOCS, entry.name)
  if (!entry.isDirectory() || !fs.existsSync(path.join(folder, "index.md"))) return []
  const files = fs.readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((file) => file.isFile())
    .map((file) => path.relative(folder, path.join(file.parentPath, file.name)).replaceAll("\\", "/"))
    .filter((file) => file !== "index.md")
  return [{ id: entry.name, file: `${entry.name}/index.md`, files }]
}).sort((a, b) => a.id.localeCompare(b.id))

export const sources = ENTRIES.flatMap(({ id, file, files }) => [`docs/${file}`, ...files.map((name) => `docs/${id}/${name}`)])

// "./images/a b.png" -> "images/a b.png"
const localPath = (href) => decodeURI(href.replace(/^\.\//, ""))

const markdown = (assets) => new Marked({
  renderer: {
    // "## Title {#id}" gives the heading an id and a link to itself. Old habit from Parsedown Extra
    heading({ tokens, depth }) {
      const html = this.parser.parseInline(tokens)
      const [, text, id] = html.match(/^(.*?)\s*\{#([^}\s]+)\}$/) ?? [, html]
      return id
        ? `<h${depth} id="${id}"><a class="heading-link" href="#${id}">${text}</a></h${depth}>\n`
        : `<h${depth}>${text}</h${depth}>\n`
    }
  },
  // Point images and links at the doc's own files
  walkTokens(token) {
    if (token.type !== "image" && token.type !== "link") return
    const file = assets.get(localPath(token.href))
    if (file) token.href = file.url
  }
})

// The "key: value" stuff between the --- lines. No, I'm not adding a YAML parser for this
function frontMatter(text) {
  const [, head = "", body = text] = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/) ?? []
  const meta = Object.fromEntries(head.split(/\r?\n/).filter(Boolean).map((line) => {
    const at = line.indexOf(":")
    return [line.slice(0, at).trim(), line.slice(at + 1).trim()]
  }))
  return { meta, body }
}

const format = (date, options) => date.toLocaleDateString("en-GB", { ...options, timeZone: "UTC" })

function readingTime(text) {
  const words = text.replace(/<[^>]*>/g, " ").split(/\s+/).filter(Boolean).length
  const minutes = Math.round(words / WPM)
  return minutes < 1 ? "a couple of secs" : `${minutes} min read`
}

export default () => {
  const docs = ENTRIES.map(({ id, file, files }) => {
    const assets = new Map(files.map((name) => [name, asset(`docs/${id}/${name}`, fs.readFileSync(path.join(DOCS, id, name)))]))
    const { meta, body } = frontMatter(fs.readFileSync(path.join(DOCS, file), "utf8"))
    const html = markdown(assets).parse(body, { async: false })
    const date = new Date(meta.date)
    return {
      id,
      title: meta.title,
      description: meta.description,
      author: meta.author ?? "Guest",
      // Hidden still works if you have the link, it's just not listed anywhere
      hidden: meta.hidden === "true",
      date,
      dateText: format(date, { day: "2-digit", month: "short", year: "numeric" }),
      listDate: format(date, { day: "numeric", month: "long", year: "numeric" }),
      month: format(date, { month: "long", year: "numeric" }),
      listId: meta.title.toLowerCase().replaceAll(" ", "-"),
      readingTime: readingTime(`${meta.title} ${meta.description} ${html}`),
      html,
      assets: [...assets.values()],
      sources: [`docs/${file}`, ...files.map((name) => `docs/${id}/${name}`)]
    }
  }).sort((a, b) => b.date.getTime() - a.date.getTime())

  return {
    list: docs,
    months: [...Map.groupBy(docs.filter((doc) => !doc.hidden), (doc) => doc.month)].map(([month, list]) => ({ month, docs: list }))
  }
}
