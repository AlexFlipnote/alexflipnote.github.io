import { defineConfig } from "mothwing"
import writeApps from "./src/helpers/apps.js"

export default defineConfig({
  domain: "alexflipnote.dev",
  exclude: ["docs", "helpers"],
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
    "static/css/custom.scss": "static/css/custom.css",
    "static/css/games.scss": "static/css/games.css",
    "games/shared/style.scss": "games/shared/style.css",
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
  after: [writeApps]
})
