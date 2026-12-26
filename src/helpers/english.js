import fs from "fs"
import { escapeHtml } from "mothwing"
import vm from "vm"

// i18n.js is a plain browser script with nothing to import, so run it and grab what's inside
function englishFor(id) {
  const code = fs.readFileSync(new URL(`../games/${id}/i18n.js`, import.meta.url), "utf8")
  return vm.runInNewContext(`${code}\nLANGUAGES["en-gb"]`, { setupLanguage() {} })
}

// Puts the English from i18n.js in the game pages, so I don't have to write everything twice
export default function fillEnglish(html, { source }) {
  const id = source.match(/^games[\\/](\w+)\.html$/)?.[1]
  if (!id || !html.includes("data-i18n")) return html

  const words = englishFor(id)
  const word = (key) => {
    if (typeof words[key] !== "string") throw new Error(`${source}: no English for "${key}" in i18n.js`)
    return escapeHtml(words[key])
  }
  return html
    .replace(/(<[^>]*\sdata-i18n="([^"]*)"[^>]*>)[^<]*/g, (_, tag, key) => tag + word(key))
    .replace(/<[^>]*\sdata-i18n-label="([^"]*)"[^>]*>/g, (tag, key) => tag
      .replace(/ title(?=[\s>])/, () => ` title="${word(key)}"`)
      .replace(/data-i18n-label="[^"]*"/, (attr) => `${attr} aria-label="${word(key)}"`))
}
