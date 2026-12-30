import fs from "fs"
import { escapeHtml } from "mothwing"
import vm from "vm"

// They're plain browser scripts with nothing to import, so run every i18n.js on the page and grab what's inside
function englishIn(html) {
  const files = [...html.matchAll(/<x-js src="\/(games\/[\w/]+\/i18n\.js)"/g)].map((match) => match[1])
  const code = files.map((file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), "utf8")).join("\n")
  return vm.runInNewContext(`${code}\nLANGUAGES["en-gb"]`, { setupLanguage() {} })
}

// Puts the English from i18n.js in the game pages, so I don't have to write everything twice
export default function fillEnglish(html, { source }) {
  if (!/^games[\\/]\w+\.html$/.test(source) || !html.includes("data-i18n")) return html

  const words = englishIn(html)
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
