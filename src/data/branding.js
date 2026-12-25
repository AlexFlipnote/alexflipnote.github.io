// First format is the one shown, the rest are downloads
const image = (name, label, formats = ["png"]) => ({ name, label, src: `${name}.${formats[0]}`, formats })

const XELA_SEASONS = {
  xela_winter: "Winter",
  xela_spring: "Spring",
  xela_summer: "Summer",
  xela_autumn: "Autumn",
  xela_default: "Default",
  xela_halloween: "Halloween",
  xela_christmas: "Christmas",
  xela_birthday: "Birthday",
  xela_easter: "Easter",
  xela_newyear: "New Year",
  xela_pride: "Pride",
  xela_stpatricks: "St. Patrick's",
  xela_valentines: "Valentine's"
}

const xela = Object.entries(XELA_SEASONS).map(([name, season]) => image(name, `xelA: ${season}`))

export default {
  avatars: [image("avatar_full", "Full body"), image("avatar", "1:1 avatar version")],
  xela
}
