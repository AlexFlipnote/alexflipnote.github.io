import { execFileSync } from "child_process"
import { listPages } from "../helpers/pages.js"

const SRC = new URL("../", import.meta.url)

// The last commit that touched each game, so fixing a typo in the docs doesn't look like a new version
function versionOf(id) {
  const files = [`games/${id}`, "games/shared", `pages/games/${id}.html`, "partials/head-games.html", "partials/update.html"]
  try {
    return execFileSync("git", ["log", "-1", "--format=%h (%cs)", "--", ...files], { cwd: SRC, encoding: "utf8" }).trim() || "unknown"
  } catch {
    return "unknown"
  }
}

export default Object.fromEntries(listPages(new URL("pages/games/", SRC)).map(({ id }) => [id, versionOf(id)]))
