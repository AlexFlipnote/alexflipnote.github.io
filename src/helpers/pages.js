import fs from "fs"

const decode = (text) => text.replaceAll("&amp;", "&").replaceAll("&quot;", "\"").replaceAll("&#39;", "'")

// Title and description out of <x-seo>, or the old school tags if there isn't one
function about(html, name) {
  const seo = html.match(/<x-seo\s[^>]*>/)?.[0] ?? ""
  const attr = (key) => seo.match(new RegExp(`${key}="([^"]*)"`))?.[1]
  const title = attr("title") ?? html.match(/<title>([^<]*)<\/title>/)?.[1] ?? name
  const description = attr("description") ?? html.match(/<meta content="([^"]*)" name="description"/)?.[1] ?? ""
  return { title: decode(title), description: decode(description) }
}

// Every page in a folder, except its index
export const listPages = (folder) => fs.readdirSync(folder)
  .filter((file) => file.endsWith(".html") && file !== "index.html")
  .sort()
  .map((file) => {
    const id = file.replace(/\.html$/, "")
    return { id, ...about(fs.readFileSync(new URL(file, folder), "utf8"), id) }
  })
