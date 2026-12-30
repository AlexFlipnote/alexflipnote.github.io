import { defineConfig } from "mothwing"
import writeApps from "./src/helpers/apps.js"
import fillEnglish from "./src/helpers/english.js"

export default defineConfig({
  domain: "alexflipnote.dev",
  exclude: ["docs", "helpers", "scss"],
  redirects: {
    "/docs/getting_started_with_scss/": "/docs/",
    "/playground/": "/games/",
    "/playground/alexspin/": "/games/",
    "/playground/ffxiv_timer/": "https://ffxiv.watch/",
    "/playground/hexclock/": "/games/",
    "/playground/keepscreenon/": "/games/",
    "/playground/spooky/": "/games/",
    "/playground/squarepuzzle/": "/games/squarepuzzle/"
  },
  sass: {
    "scss/index.scss": "static/css/index.css",
    "scss/games.scss": "static/css/games.css",
    "games/solitaire/style.scss": "games/solitaire/style.css",
    "games/squarepuzzle/style.scss": "games/squarepuzzle/style.css"
  },
  seo: {
    siteName: "AlexFlipnote",
    locale: "en_GB",
    image: { src: "/static/images/branding/avatar.png", width: 500, height: 500, alt: "AlexFlipnote's avatar" }
  },
  minify: true,
  sitemap: true,
  activeLinks: true,
  robots: true,
  cname: true,
  rerender: ["games/shared/cards/i18n.js", "games/solitaire/i18n.js", "games/squarepuzzle/i18n.js"],
  transforms: [fillEnglish],
  after: [writeApps]
})
