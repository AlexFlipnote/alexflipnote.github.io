// Broken art beats an empty table
const ART_WAIT_MS = 3000

const loadedImages = []
function loadImage(src) {
  const image = new Image()
  image.src = src
  // Hold on to it, or the browser might throw it out again
  loadedImages.push(image)
  return image
}

// Phones showed half a deck while the art was loading, so the board stays hidden until all of it is here
async function showBoard(art) {
  await Promise.race([
    Promise.allSettled(art.map((src) => loadImage(src).decode())),
    new Promise((done) => setTimeout(done, ART_WAIT_MS))
  ])
  document.getElementById("board").classList.remove("loading")
}
