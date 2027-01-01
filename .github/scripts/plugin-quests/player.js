let queue = [],
  seed = -1
function nextSeed() {
  if (!queue.length) {
    queue = [0, 1, 2, 3, 4]
    for (let j = 4; j > 0; j--) {
      const k = Math.floor(Math.random() * (j + 1))
      ;[queue[j], queue[k]] = [queue[k], queue[j]]
    }
    if (queue[4] === seed) [queue[4], queue[0]] = [queue[0], queue[4]]
  }
  return queue.pop()
}
seed = nextSeed()
const nav = document.querySelector("nav")
for (const name of ["Close-up", ...names, "Routes"]) {
  const button = document.createElement("button")
  button.textContent = name
  nav.append(button)
}
const box = document.querySelector("article"),
  buttons = document.querySelectorAll("nav button"),
  run = document.querySelector("#run"),
  seek = document.querySelector("input"),
  out = document.querySelector("output")
const routes = names.length
const routeDuration = Math.max(tracks.length, names.length) * 2
const surface = document.createElement("div")
box.append(surface)
let prev = null
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)")
seek.max = scenes.end - 0.01
let playing = !reducedMotion.matches,
  t = 0,
  n = 0,
  last = performance.now()
const enable = document.createElement("button")
enable.style.cssText = "position:absolute;left:44%;top:40%;width:43%;height:18%;padding:0;outline-offset:2px"
box.append(enable)
enable.onclick = (event) => {
  event.stopPropagation()
  playing = !reducedMotion.matches
  t = playing ? switchPress : scenes.enabled + 0.6
  controls()
  draw()
}
function draw() {
  const hideEnable = n < 0 || n === routes || t < scenes.ask + 0.7 || t >= switchPress
  if (hideEnable && document.activeElement === enable) run.focus({ preventScroll: true })
  enable.hidden = hideEnable
  if (!enable.hidden) enable.setAttribute("aria-label", "Enable " + buttons[n + 1].textContent + " in the demo")
  const { camera, svg } =
    n === routes
      ? quest(Math.floor(t / 2) % routes, t % 2, Math.floor(t / 2) % tracks.length)
      : quest(Math.max(n, 0), t, seed, n < 0)
  box.style.aspectRatio = n < 0 ? "34/33" : "2"
  box.style.maxWidth = n < 0 ? "440px" : "100%"
  box.style.margin = "auto"
  const current = camera ? world(camera.id) : null
  if (current !== prev) {
    prev?.remove()
    if (current) box.prepend(current)
    prev = current
  }
  if (camera) current.style.transform = `translate(${camera.x / 10}%,${camera.y / 5}%) scale(${camera.scale})`
  surface.innerHTML = svg
  seek.value = t
  out.textContent = t.toFixed(1) + "s"
}
function controls() {
  run.setAttribute("aria-label", playing ? "Pause" : "Play")
  run.innerHTML =
    '<svg width="18" height="18" viewBox="0 0 20 20" fill="currentColor"><path d="' +
    (playing ? "M4 2h4v16H4zM12 2h4v16h-4z" : "M4 2L18 10L4 18Z") +
    '"/></svg>'
  buttons.forEach((b, j) => b.setAttribute("aria-pressed", n + 1 === j))
}
function select(i) {
  if (i !== routes) seed = nextSeed()
  const duration = i === routes ? routeDuration : scenesOf(i).end
  seek.max = duration - 0.01
  n = i
  t = i < 0 ? 2.5 : 0
  seek.min = i < 0 ? 2.5 : 0
  playing = !reducedMotion.matches
  controls()
  draw()
}
buttons.forEach((b, j) => (b.onclick = () => select(j - 1)))
reducedMotion.onchange = () => {
  playing = false
  controls()
}
run.onclick = box.onclick = () => {
  playing = !playing
  controls()
}
seek.oninput = () => {
  playing = false
  t = +seek.value
  controls()
  draw()
}
function tick(now) {
  if (playing && !document.hidden) {
    t += Math.min(0.09, (now - last) / 1000)
    const duration = n === routes ? routeDuration : scenesOf(n).end
    if (t >= duration) select(n)
    else draw()
  }
  last = now
  requestAnimationFrame(tick)
}
draw()
controls()
requestAnimationFrame(tick)

// Prepare the other routes between visits, after the opening walk.
const prepare = window.requestIdleCallback ?? window.setTimeout
setTimeout(() => {
  for (const id of tracks.keys()) prepare(() => world(id))
}, 2100)
