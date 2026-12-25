import fs from "fs"
import { listPages } from "../helpers/pages.js"

const PAGES = new URL("../pages/games/", import.meta.url)

// Logo and colour get nicked from each page's <head>, so I only write them once
export default listPages(PAGES).map((game) => {
  const html = fs.readFileSync(new URL(`${game.id}.html`, PAGES), "utf8")
  return {
    ...game,
    logo: html.match(/<link rel="icon"[^>]* href="([^"]*)"/)?.[1] ?? "/static/images/favicon.ico",
    colour: html.match(/<meta name="theme-color" content="([^"]*)"/)?.[1] ?? "#35251b"
  }
})
