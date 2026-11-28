import fs from "fs"

const read = (file) => JSON.parse(fs.readFileSync(new URL(`../data/${file}`, import.meta.url), "utf8"))
const projects = read("projects.json")
const bots = read("bots.json")

export const sources = ["data/projects.json", "data/bots.json"]

/** Where a URL lives, without the protocol or a trailing slash. */
const where = (link) => {
  const url = new URL(link)
  return `${url.hostname}${url.pathname}`.replace(/\/$/, "")
}

/** The homepage's bots and projects with where they live. */
export default () => ({
  bots: bots.map((bot) => ({ ...bot, where: where(bot.url) })),
  cards: projects.map((project) => ({ ...project, where: where(project.url) })),
  projectCount: projects.length
})
