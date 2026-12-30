import { execFileSync } from "child_process"
import fs from "fs"
import { listPages } from "../helpers/pages.js"

const SRC = new URL("../", import.meta.url)

// Only the ones that use them, or a new Solitaire would look like a new Square Puzzle too
const CARDS = ["games/shared/cards", "partials/cards"]

// The last commit that touched each game, so fixing a typo in the docs doesn't look like a new version
function versionOf(id) {
  const page = `pages/games/${id}.html`
  const usesCards = fs.readFileSync(new URL(page, SRC), "utf8").includes("partials/cards/")
  const files = [`games/${id}`, "games/shared", page, "partials/head-games.html", "partials/update.html", ...CARDS.map((path) => usesCards ? path : `:(exclude)${path}`)]
  try {
    return execFileSync("git", ["log", "-1", "--format=%h (%cs)", "--", ...files], { cwd: SRC, encoding: "utf8" }).trim() || "unknown"
  } catch {
    return "unknown"
  }
}

export default Object.fromEntries(listPages(new URL("pages/games/", SRC)).map(({ id }) => [id, versionOf(id)]))
