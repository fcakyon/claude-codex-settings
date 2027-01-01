const names = ["Humanize", "QA", "Zendriver", "Simplify", "Code Review", "GitHub Dev", "Capture"]
// One clock for the story, mascot, player and exporter. Each scene opens with its action and then holds to be read.
const scenes = { task: 2, problem: 4.2, ask: 6.4, enabled: 8.55, find: 10.2, fix: 12.5, result: 14.8, end: 17.4 }
const switchPress = scenes.enabled - 0.35
// Capture records two whole takes and replays them side by side, so its last scenes run longer.
const takes = { ...scenes, fix: 13.2, result: 16.3, end: 20.2, sealDelay: 2.6 }
const scenesOf = (i) => (names[i] === "Capture" ? takes : scenes)
const captionCues = new Map(
  [scenes, takes].map((timing) => {
    const { task, problem, ask, enabled, find, fix, result } = timing
    return [timing, [task, problem, ask, enabled, find, fix, result]]
  }),
)
const captions = [
  [
    "AI writes the release notes.",
    "Bro, it’s dark mode.",
    "Catch the AI slop before it ships.",
    "Humanize flags the hype and the dash.",
    "The agent rewrites the note.",
    "Dark mode. In Settings. Done.",
  ],
  [
    "The ticket fits on desktop.",
    "Half the QR code is missing on mobile.",
    "Test the ticket at phone size.",
    "QA finds 96px of overflow.",
    "The agent fixes the layout.",
    "QA retest passed. Full code visible.",
  ],
  [
    "Find riding boots in size 42.",
    "The store blocks Playwright.",
    "Try a different browser driver.",
    "Zendriver retries in Chrome.",
    "The product page opens.",
    "Size 42 is in stock.",
  ],
  [
    "Three pages show the same price.",
    "The agent wrote the same code 3 times.",
    "Clean up before you commit.",
    "Four reviews run. One finds the copies.",
    "The agent merges them into one helper.",
    "Same price. 33 fewer lines.",
  ],
  [
    "Orders from 50 should ship free.",
    "An order of exactly 50 still pays.",
    "Review the code before you merge.",
    "Code Review spots the wrong sign.",
    "The agent fixes the edge case.",
    "Orders of 50 now ship free.",
  ],
  [
    "The agent fixes a double save.",
    "Nothing shows it was tested.",
    "Ask every commit for proof.",
    "GitHub Dev blocks the commit.",
    "The agent tests the Save button.",
    "The test result is in the commit.",
  ],
  [
    "The agent fixes lost team invites.",
    "Both screenshots look the same.",
    "Show reviewers the whole journey.",
    "Capture films the reload. Mia is gone.",
    "Same steps after the fix. Mia stays.",
    "Both videos play in the pull request.",
  ],
].map(([task, problem, ask, find, fix, result], i) => [
  task,
  problem,
  ask,
  names[i] + " plugin enabled",
  find,
  fix,
  result,
])
const quest = (i, t, v, closeUp = false) => {
  const timing = scenesOf(i)
  const { task, problem, ask, enabled, find, fix, result, sealDelay = 0.9 } = timing
  const captionStarts = captionCues.get(timing)
  const map = t < task

  const phase = t / task
  const h = Math.max(0, Math.min(1, (phase - 0.02) / 0.91))
  const ramp = 0.16
  const u =
    (h < ramp ? (h * h) / (2 * ramp) : h > 1 - ramp ? 1 - ramp - (1 - h) ** 2 / (2 * ramp) : h - ramp / 2) / (1 - ramp)
  const pace = Math.min(h / ramp, 1, (1 - h) / ramp)
  const gait = 8 * Math.PI * u

  const K = "#301e17",
    B = "#fff0cb",
    R = "#b13523",
    A = "#ffcf54",
    P = "#315a46",
    Y = "#efac25"
  const { sin, cos, PI } = Math,
    cl = (x) => Math.max(0, Math.min(1, x)),
    p = (x, d) => cl((t - x) / d),
    out = (x, d) => 1 - (1 - p(x, d)) ** 3,
    io = (x, d) => 0.5 - 0.5 * cos(PI * p(x, d))
  const n = (v) => +v.toFixed(2)
  const g = (x, y, s, k = 1, a = 0, l = k) =>
    `<g transform="translate(${n(x)} ${n(y)}) rotate(${n(a)}) scale(${n(k)} ${n(l)})">${s}</g>`
  const r = (x, y, w, h, c, rad = 0) =>
    `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${c}" rx="${rad}"/>`
  const d = (v, c, b = "none", z = 0) =>
    `<path d="${v}" fill="${c}" stroke="${b}" stroke-width="${z}" stroke-linecap="round" stroke-linejoin="round"/>`
  const fade = (k, s) => (k <= 0 ? "" : k >= 1 ? s : `<g opacity="${n(k)}">${s}</g>`)
  // Things settle onto the page. Stamps and seals press down into it.
  const rise = (x, y, s, at, k = 1, a = 0) => fade(out(at, 0.35), g(x, y + 12 * (1 - out(at, 0.35)), s, k, a))
  const press = (x, y, s, at, k = 1, a = 0) => fade(p(at, 0.1), g(x, y, s, k * (1.3 - 0.3 * out(at, 0.24)), a))
  const cir = (x, y, a, c) => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(a)}" fill="${c}"/>`
  const width = (str, size) => [...str].reduce((w, ch) => w + ((glyphs[ch][0] - 27) * size) / 2048, 0)
  function label(x, y, str, size, c = K, anchor = "middle", written = 1, max = 545) {
    const w = width(str, size)
    const k = Math.min(1, max / (w || 1))
    let dx = anchor === "start" ? 0 : -w / 2
    let shapes = ""
    for (const [j, ch] of [...str].entries()) {
      const [advance, shape] = glyphs[ch]
      // Fresh ink soaks in over a few letters, so writing flows at any frame rate.
      const wet = cl((written * (str.length + 4) - j) / 4)
      if (shape && wet)
        shapes +=
          "<path " +
          (wet < 1 ? 'opacity="' + n(wet) + '" ' : "") +
          'transform="translate(' +
          n(dx) +
          " 0) scale(" +
          size / 2048 +
          " " +
          -size / 2048 +
          ')" d="' +
          shape +
          '"/>'
      dx += ((advance - 27) * size) / 2048
    }
    return (
      '<g aria-label="' +
      str +
      '" fill="' +
      c +
      '" transform="translate(' +
      x +
      " " +
      y +
      ") scale(" +
      n(k) +
      ')">' +
      shapes +
      "</g>"
    )
  }

  const burst = (x, y, k, c, spin = 0) => g(x, y, d("M0 -30Q2 -2 27 0Q2 2 0 30Q-2 2 -27 0Q-2 -2 0 -30", c), k, spin)
  const stroke = (s, c, w) => d(s, "none", c, w)
  const ink = "#442715",
    paper = "#ebd39e",
    light = "#fff1c6",
    moss = "#778354",
    rust = "#913624",
    sea = "#86a8a0"
  const L = (x, y, w, z, c = ink) => label(x, y, w, z, c, "middle", 1, y === 469 ? 906 : 545)
  const tree =
    stroke("M0 0V-20m-9 21h17", ink, 2) +
    d("M-13 -6L-5 -19H-10L-4 -29H-8L0 -48L8 -29H4L10 -19H5L13 -6Z", moss, ink, 1.9) +
    d("M0 -40L0 -7L11 -7L4 -17H7L2 -25Z", "#3d5439")
  const peak =
    d("M-70 0L-47 -26L-40 -29L-5 -91L11 -78L36 -31L50 -26L72 -4L33 -10L9 -3L-15 -12L-42 -4Z", "#c99460", ink, 2.5) +
    d("M-67 -2L-39 -27L-5 -89L-10 -55L-5 -43L-23 -17L-41 -7Z", paper) +
    d("M-24 -55L-5 -89L10 -77L22 -53L5 -64L1 -54L-10 -68Z", light, ink, 1.4) +
    stroke("M-6 -48l23 29M0 -49l27 31M9 -48l30 32M20 -46l18 22M-32 -20l-16 11M-24 -25l-14 13", ink, 1.5)
  const tower =
    r(-17, -51, 34, 56, light) +
    d("M0 -51H17V5H0Z", "#bb8852") +
    stroke("M-17 4V-50H17V4M0 -55V-99", ink, 3) +
    d("M-23 -49L0 -90L22 -49Z", rust, ink, 3) +
    r(-5, -38, 8, 17, ink, 3) +
    d("M1 -100L32 -94L1 -86Z", rust, ink, 1.6)
  const keep = () =>
    g(-32, -23, tower, 0.8) +
    g(10, -29, tower, 1.1) +
    g(43, -5, tower, 0.76) +
    d("M-63 -36H-51V-26H-39V-36H-28V-26H-15V-36H-4V-26H9V-36H21V-26H32V-36H43V-26H54V-36H63V5H-63Z", light, ink, 3) +
    d("M-10 5V-11Q0 -26 10 -11V5Z", ink) +
    stroke("M-72 5H72M-53 10H36M-39 15H54M-40 -18H-32M28 -6H38", ink, 2)
  const defs =
    '<defs><radialGradient id="parch"><stop stop-color="#faeac3"/><stop offset=".68" stop-color="#ebd19a"/><stop offset="1" stop-color="#b7884e"/></radialGradient><pattern id="grain" width="37" height="31" patternUnits="userSpaceOnUse"><path d="M2 6l4 1M13 28l2 -1M22 9h2M29 18l6 -1M9 22h1" stroke="#5f3718" stroke-width=".8" opacity=".17"/></pattern></defs>'
  const seal = (X, Y, z) =>
    g(
      X,
      Y,
      d("M-22 13L-31 57L-12 45L-2 61L5 16M3 15L13 57L23 44L39 49L23 9", "#852119", ink, 3) +
        cir(0, 0, 34, ink) +
        cir(0, 0, 31, "#ba4128") +
        cir(0, 0, 24, "#81231c") +
        d("M-14 11Q0 -12 14 11Q14 17 0 14Q-14 17 -14 11Z", light) +
        cir(-13, -4, 4, light) +
        cir(-4, -11, 4, light) +
        cir(6, -11, 4, light) +
        cir(15, -4, 4, light),
      z,
      -10,
    )
  const check = (x, y, z, k, c, w) => {
    const a = cl(k * 2.6),
      b = cl((k - 0.385) / 0.615)
    return k <= 0
      ? ""
      : g(
          x,
          y,
          stroke(`M-10 0L${n(-10 + 7 * a)} ${n(8 * a)}` + (b ? `L${n(-3 + 15 * b)} ${n(8 - 16 * b)}` : ""), c, w),
          z,
        )
  }
  // The same gold coin is the switch knob and then the badge on the ribbon.
  const coin = (x, y, z, on) =>
    g(
      x,
      y,
      cir(0, 0, 24, ink) +
        cir(0, 0, 21, "#ffce52") +
        fade(1 - on * 2, stroke("M-6 -7L2 0L-6 7M3 -7L11 0L3 7", ink, 2.8)) +
        check(0, 0, 1, on * 2 - 1, "#134e38", 5),
      z,
    )
  const ribbon = (x, y, w, h, v, c = rust) =>
    g(
      x,
      y,
      d(
        "M-27 4L7 10H" +
          (w - 7) +
          "L" +
          (w + 27) +
          " 4L" +
          (w + 11) +
          " 30L" +
          (w + 28) +
          " 59L" +
          (w - 10) +
          " 53H7L-26 59L-11 29Z",
        c,
        ink,
        3,
      ) +
        r(0, 0, w, h, ink, 3) +
        r(3, 3, w - 6, h - 6, c, 3) +
        stroke("M8 8H" + (w - 8) + "M8 " + (h - 8) + "H" + (w - 8), brassColor, 1.6) +
        // Long names shift left so the check badge never covers them.
        (width(v, 34) > 160
          ? label(101, h / 2 + 12, v, 34, light, "middle", 1, 176)
          : L(w / 2, h / 2 + 12, v, 34, light)),
    )
  const brassColor = "#eab358"
  const mill = () =>
    g(-42, -5, tower, 0.7) +
    d("M-28 6L-16 -75L24 -75L41 6Z", light, ink, 3) +
    d("M-27 -74L4 -109L37 -74Z", rust, ink, 3) +
    r(0, -18, 14, 23, ink) +
    stroke("M-64 6H60M-40 12H27", ink, 2) +
    g(
      4,
      -59,
      Array.from({ length: 4 }, (_, j) =>
        g(
          0,
          0,
          stroke("M0 0V-60", ink, 3) +
            d("M1 -16V-62H14V-26Z", paper, ink, 2) +
            stroke("M1 -54H13M1 -47H13M1 -40H13M1 -33H10", ink, 1.2),
          1,
          j * 90,
        ),
      ).join("") + cir(0, 0, 7, rust),
      1,
      20 + (map ? phase : t / 3) * 80,
    )
  const beacon = () =>
    d("M-63 3L-49 -13L-25 -24H37L64 3Z", "#b18a56", ink, 3) +
    d("M-25 -12L-13 -85H13L25 -12Z", light, ink, 3) +
    d("M-18 -59L16 -78L20 -53L-21 -32Z", rust, ink, 2) +
    r(-19, -92, 38, 10, ink) +
    r(-13, -113, 26, 22, Y) +
    d("M-19 -113L0 -129L19 -113Z", rust, ink, 2) +
    stroke(
      "M-13 -114V-91M13 -114V-91M-65 9H67M-45 15H27M-40 -95L-27 -99M26 -99L46 -94M25 -105L49 -109M-46 -110L-26 -105",
      ink,
      2,
    )
  const forge = () =>
    r(22, -92, 20, 60, "#b18a56") +
    stroke("M22 -40V-92H42V-34M18 -94H46", ink, 3) +
    d("M-48 5V-36H48V5Z", light, ink, 3) +
    d("M-60 -33L-36 -72H36L60 -33Z", rust, ink, 3) +
    d("M-32 5V-12Q-17 -30 -2 -12V5Z", ink) +
    d("M-25 5Q-24 -8 -16 -14Q-10 -5 -9 5Z", Y) +
    d("M12 -18H43Q40 -9 31 -8V0H38V5H17V0H24V-8Q16 -9 12 -18Z", "#6d6a66", ink, 2) +
    stroke("M-66 6H66M-38 -52H30M-46 -43H42M32 -102Q24 -112 34 -120T32 -138", ink, 2)
  const dome = () =>
    d("M-44 5V-42H44V5Z", light, ink, 3) +
    d("M-50 -42Q-46 -96 0 -98Q46 -96 50 -42Z", sea, ink, 3) +
    d("M-2 -97L20 -93L34 -42H8Z", ink) +
    g(18, -66, r(-12, -9, 62, 18, ink, 3) + r(-9, -6, 56, 12, Y, 2) + r(44, -12, 9, 24, ink, 2), 1, -34) +
    d("M-10 5V-14Q0 -28 10 -14V5Z", ink) +
    stroke("M-62 6H62M-46 14H32M-34 -26H-22M22 -26H34M-38 -58Q-32 -80 -14 -87", ink, 2)
  const gatehouse = () =>
    g(-42, -2, tower, 0.95) +
    g(42, -2, tower, 0.95) +
    d("M-30 5V-56H-19V-47H-8V-56H8V-47H19V-56H30V5Z", light, ink, 3) +
    d("M-19 5V-18Q0 -42 19 -18V5Z", ink) +
    stroke("M-10 5V-25M0 5V-29M10 5V-25M-18 -14H18M-18 -4H18", "#c49a5c", 2.4) +
    stroke("M-68 7H68M-44 15H30", ink, 2)
  const pavilion = () =>
    d("M-58 5L-48 -46H48L58 5Z", light, ink, 3) +
    d("M-36 5L-30 -46H-10L-12 5ZM12 5L10 -46H30L36 5Z", rust) +
    d(
      "M-62 -42L0 -98L62 -42Q50 -30 41 -42Q31 -30 21 -42Q10 -30 0 -42Q-10 -30 -21 -42Q-31 -30 -41 -42Q-50 -30 -62 -42Z",
      Y,
      ink,
      3,
    ) +
    d("M-10 5L0 -26L10 5Z", ink) +
    stroke("M0 -98V-122M-68 6H68M-40 14H34", ink, 3) +
    d("M1 -123L30 -115L1 -107Z", rust, ink, 1.6)
  const site = [mill, keep, beacon, forge, dome, gatehouse, pavilion][i]
  let s = defs + r(0, 0, 1000, 500, "url(#parch)")
  if (!map) {
    const drift = 22 * sin(t * 0.41)
    s += cir(187, 159, 90, "#fff1be") + cir(187, 159, 83, "#f8e3a8")
    for (let j = 0; j < 9; j++) s += g(j * 147 - 51 - drift, 124 + 37 * sin(8 * j), peak, 1.03 + 0.33 * sin(j))
    s += d("M-10 202Q170 96 369 202T1005 132V460H-10Z", "#b2ae79", ink, 2)
    s += g(274 - drift, 210, site(), 0.95)
    s += d("M-10 301Q175 154 473 238T1008 200V454H-10Z", "#97a475", ink, 2)
    for (let j = 0; j < 18; j++) s += g(7 + j * 65 - drift, 262 + 48 * sin(j * 2), tree, 1.4 + 0.4 * sin(j * 23))
    s +=
      d("M-5 337Q110 282 320 339T1008 314V455H-5Z", "#b2ab70", ink, 3) +
      d("M-10 402Q110 337 445 383T1010 326V465H-10Z", "#dcbc82", ink, 2)
    for (let j = 0; j < 48; j++)
      s += g(j * 23 - 40, 334 + ((j * 41) % 84), stroke("M-5 1L5 -1M11 0L14 0", "#856837", 1.5), 0.6 + (j % 4) * 0.25)
    for (const x0 of [23, 44, 955, 986]) s += g(x0, 384, tree, x0 % 2 ? 2.3 : 1.6)
    for (let j = 0; j < 3; j++)
      s += g(130 + 33 * j + t * 6, 125 + 18 * sin(j * 11), stroke("M-12 -4Q-3 -5 0 1Q4 -6 13 -6", ink, 2), 0.7)
  }
  function rocket(x, y, z, a) {
    return g(
      x,
      y,
      d("M-10 10L-14 30L0 23L14 30L10 10Z", R) +
        d("M-8 18L-17 21L-14 6L0 -3L14 6L17 21L8 18Z", "#2764e0") +
        d("M0 -24Q-17 -10 -8 17H8Q17 -10 0 -24Z", "#ccd9ee", K, 1.8) +
        d("M-9 -10Q-6 -20 0 -24Q6 -20 9 -10Z", R) +
        cir(0, 1, 6, "#2c5cd2") +
        cir(-1, 0, 3, "#93e3fc") +
        d("M-4 19L0 34L4 19Z", Y),
      z,
      a,
    )
  }
  const pointer = (x, y, k) => g(x, y, d("M0 0V60L15 45L28 72L45 64L31 38H55Z", B, K, 5), k, -9)
  function board() {
    const open = io(task, 0.55)
    const before = (at) => 1 - p(at, 0.22)
    const title = (x) => L(300, 44, x, 37, rust)
    const swap = (a, b, at) => fade(before(at), title(a)) + fade(p(at + 0.18, 0.22), title(b))
    let u =
      d("M0 0H603L611 296L579 308L536 302L492 309L373 301L316 306L214 303L140 310L119 305L0 310Z", "#a8804d", ink, 4) +
      r(1, 4, 600, 294, "url(#parch)") +
      r(11, 12, 578, 276, light, 2)
    u +=
      stroke("M15 60H590M20 65H585", rust, 2) +
      [
        () => title("Release notes"),
        () => swap("Festival ticket", "Mobile · 390 px", problem + 0.05),
        () => swap("Playwright · Chrome", "Zendriver · Chrome", find + 0.05),
        () => title("One price, three pages"),
        () => title("Free shipping from 50"),
        () => title("Commit message"),
        () =>
          fade(before(find) + p(result + 0.18, 0.22), title("Pull request")) +
          fade(p(find + 0.18, 0.22) * before(fix), title("Recording before")) +
          fade(p(fix + 0.18, 0.22) * before(result), title("Recording after")),
      ][i]()
    const tick = (x, y, at) => rise(x, y, cir(0, 0, 31, P) + check(0, 0, 1.45, p(at + 0.1, 0.3), B, 5.5), at)
    const stamp = (x, y, str, w, at, c = rust, a = -5) =>
      press(x, y, r(-w / 2, -28, w, 56, c, 4) + r(4 - w / 2, -24, w - 8, 48, light, 2) + L(0, 11, str, 33, c), at, 1, a)
    const query = (x, y, k) =>
      g(x, y, stroke("M-13 -14Q-12 -29 2 -29Q17 -28 16 -14Q15 -5 1 1V9", R, 9) + cir(1, 25, 6, R), k)
    const blank = (x, y, w, h) =>
      `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="#f3dcb0" stroke="${R}" stroke-width="4" stroke-dasharray="13 10"/>`
    if (i === 3) {
      const z = io(fix + 0.25, 0.95),
        mix = (a, b) => a + (b - a) * z,
        code = r(-74, -33, 148, 66, K, 5) + stroke("M-60 -18H-8M-46 -3H34M-46 12H14", B, 6) + stroke("M4 -18H48", A, 6)
      let prices = ""
      if (z > 0) u += stroke("M112 172V218H200M496 172V218H408M304 172V190", P, 6 * z)
      for (const [j, page] of ["Cart", "Email", "Receipt"].entries()) {
        const at = task + 0.4 + 0.18 * j,
          copied = problem + 0.15 + 0.2 * j
        u += rise(
          112 + 192 * j,
          76,
          r(-88, 0, 176, mix(168, 98), ink, 8) + r(-85, 3, 170, mix(162, 92), paper, 6) + label(0, 33, page, 31),
          at,
        )
        const twin = out(copied, 0.25) * (1 - z)
        u += fade(
          before(fix + 1.4),
          rise(
            mix(112 + 192 * j, 304),
            mix(154, 218),
            (twin ? r(-74 - 6 * twin, -33 - 6 * twin, 148 + 12 * twin, 66 + 12 * twin, R, 8) : "") + code,
            at + 0.3,
          ),
        )
        if (j) u += fade(before(fix), stamp(112 + 192 * j, 156, "COPY", 124, copied))
        prices += rise(
          112 + 192 * j,
          76 + mix(139, 68),
          d("M-60 0L-42 -21H60V21H-42Z", Y, ink, 3) + cir(-43, 0, 4, ink) + label(8, 11, "12.50", 32),
          at,
        )
      }
      u += prices
      u += rise(
        304,
        218,
        r(-106, -28, 212, 56, ink, 8) + r(-103, -25, 206, 50, P, 6) + label(0, 11, "One helper", 34, B),
        fix + 1.2,
      )
      const less = io(result + 0.1, 0.6)
      u += fade(
        p(task + 1.1, 0.3) * before(find) + p(fix + 0.3, 0.3),
        label(304, 282, Math.round(54 - 33 * less) + " new lines", 33, less > 0.5 ? P : t > problem + 0.15 ? R : K),
      )
      // Four reviews. Three come back clean, and the one that found the copies says its name.
      for (let j = 0; j < 4; j++) {
        const at = find + 0.2 + 0.12 * j,
          hit = j ? 0 : p(find + 1.2, 0.25)
        u += fade(
          before(fix),
          j
            ? rise(
                318 + 76 * (j - 1),
                266,
                cir(0, 0, 22, ink) + cir(0, 0, 18, P) + check(0, 0, 0.95, p(at + 0.45, 0.3), B, 5),
                at,
              )
            : rise(
                206,
                266,
                r(-64, -22, 128, 44, ink, 22) +
                  fade(hit, r(-64, -22, 128, 44, R, 22)) +
                  label(0, 11, "Reuse", 32, light),
                at,
              ),
        )
      }
    } else if (i === 4) {
      const fixed = io(fix + 0.35, 0.5),
        free = p(result + 0.1, 0.25),
        signX = 74 + width("if total ", 50) + 24
      u += r(22, 76, 564, 76, K, 7) + r(22, 76, 38, 76, P, 7) + stroke("M41 104V124M31 114H51", B, 5)
      u += fade(p(find + 0.9, 0.2), r(signX - 25, 84, 50, 60, R, 6)) + fade(fixed, r(signX - 25, 84, 50, 60, P, 6))
      u +=
        label(74, 131, "if total", 50, B, "start") +
        g(signX, 114 - 6 * fixed, stroke("M-12 -13L13 0L-12 13", A, 6)) +
        (fixed ? stroke("M" + (signX - 12) + " 133H" + n(signX - 12 + 25 * fixed), A, 6) : "") +
        label(signX + 38, 131, "50", 50, B, "start")
      for (const [j, sum] of ["49", "50", "51"].entries()) {
        const edge = j === 1
        u += rise(
          112 + 168 * j,
          201,
          (edge ? fade(p(problem + 0.1, 0.3) * (1 - free), r(-62, -45, 124, 130, "#f0a68c", 8)) : "") +
            (edge ? fade(free, r(-62, -45, 124, 130, "#c3cb94", 8)) : "") +
            r(-48, -37, 96, 76, ink, 5) +
            r(-45, -34, 90, 70, "#c98f52", 3) +
            r(-45, -34, 90, 13, "#dcaa64", 3) +
            r(-8, -34, 16, 13, rust) +
            r(-32, -15, 64, 43, light, 3) +
            label(0, 19, sum, 40) +
            (edge
              ? fade(1 - 2 * free, label(0, 74, "pays 5", 35, t > problem + 0.2 ? R : K)) +
                fade(2 * free - 1, label(0, 74, "free", 35, P))
              : label(0, 74, j ? "free" : "pays 5", 35, j ? P : K)),
          task + 0.45 + 0.2 * j,
        )
      }
      u += fade(before(fix), stamp(474, 114, "Confirmed", 186, find + 1.1, rust, -4))
      u += stamp(474, 114, "Fixed", 130, fix + 1, P, -4)
      if (t > find) {
        const go = io(find + 0.15, 0.75)
        u += fade(
          p(find + 0.05, 0.2) * before(fix),
          g(
            90 + (signX - 90) * go,
            114 - 14 * sin(PI * go),
            stroke("M27 27L58 58", K, 19) +
              stroke("M29 29L57 57", Y, 10) +
              '<circle r="36" fill="#fff6d52e" stroke="' +
              K +
              '" stroke-width="12"/><circle r="36" fill="none" stroke="' +
              Y +
              '" stroke-width="5"/>',
          ),
        )
      }
    } else if (i === 5) {
      const lowered = io(find + 0.1, 0.35)
      // The font has no colon, so its two dots are drawn.
      const field = (x, y, str, size, c) => {
        const end = x + width(str, size) + size * 0.14
        return (
          label(x, y, str, size, c, "start") +
          cir(end, y - size * 0.07, size * 0.075, c) +
          cir(end, y - size * 0.38, size * 0.075, c)
        )
      }
      u += field(32, 123, "fix", 48, rust)
      u += label(32 + width("fix", 48) + 30, 123, "stop double saves", 48, K, "start", p(task + 0.5, 1))
      u += stroke("M32 143H572", "#c9a368", 2)
      u += fade(
        before(fix + 0.15),
        fade(lowered, field(32, 184, "verification", 38, R)) +
          rise(
            0,
            0,
            blank(32, n(162 + 38 * lowered), 540, n(114 - 38 * lowered)) + query(302, 221 + 19 * lowered, 0.95),
            problem + 0.1,
          ),
      )
      const clicks = p(fix + 0.55, 1.35),
        count = Math.round(20 * clicks),
        down = sin(PI * 5 * clicks) ** 2
      u += fade(
        p(fix + 0.3, 0.25) * before(result - 0.1),
        r(44, 176, 220, 88, K, 14) +
          g(0, 8 * down, r(48, 172, 212, 80, P, 12) + label(154, 227, "Save", 48, B)) +
          pointer(196, 219 + 8 * down, 0.8) +
          ["Clicks", "Saves"]
            .map(
              (what, j) =>
                label(318, 212 + 54 * j, what, 42, K, "start") +
                label(480, 212 + 54 * j, "" + count, 54, j ? P : K, "start"),
            )
            .join(""),
      )
      if (t > result)
        u +=
          fade(p(result + 0.1, 0.25), field(32, 184, "verification", 38, P)) +
          label(32, 247, "20 clicks, 20 saves", 50, K, "start", p(result + 0.15, 0.6)) +
          tick(536, 188, result + 0.7)
      if (t > find && t < fix + 0.6) {
        const fall = io(find + 0.3, 0.45) * (1 - io(fix, 0.4))
        let bar = r(-14, -17, 560, 34, K, 6) + r(-10, -13, 552, 26, light, 4)
        for (let j = 0; j < 7; j++) bar += d("M" + (16 + j * 76) + " -13h34l-14 26h-34Z", R)
        u +=
          '<defs><clipPath id="gate"><rect x="11" y="68" width="578" height="220"/></clipPath></defs><g clip-path="url(#gate)">' +
          fade(
            p(find + 0.1, 0.2) * before(fix + 0.3),
            g(40, 238, bar, 1, -78 * (1 - fall)) + r(24, 214, 32, 78, K, 5) + r(29, 219, 22, 70, Y, 3),
          ) +
          "</g>"
        u += fade(before(fix), stamp(316, 237, "No proof, no commit", 372, find + 0.85, rust, 0))
      }
    } else if (i === 6) {
      // One journey, 2.4 seconds long: invite Mia, see her listed, reload. Only the last step tells the takes apart.
      const length = 2.4
      const film = (after, w, showControls = true) => {
        const at = (x, d) => cl((w - x) / d),
          ease = (x, d) => 0.5 - 0.5 * cos(PI * at(x, d)),
          push = (x) => sin(PI * at(x, 0.24))
        const lost = !after && w > 1.7,
          invited = lost ? 0 : at(0.68, 0.16),
          empty = lost ? 1 : 1 - at(0.58, 0.1),
          verdict = at(1.95, 0.15),
          page = 1 - at(1.5, 0.15) + at(1.82, 0.15),
          mood = after ? P : R
        const reload = (x, k) =>
          cir(112, 19, 15 * k, "#fff6d5") +
          g(112, 19, stroke("M7 -6A9 9 0 1 0 9 3", ink, 3.6) + d("M11 -13V-2H0Z", ink), k, x)
        const ring = (x, y, from) =>
          fade(
            1 - at(from, 0.4),
            at(from, 0.01)
              ? `<circle cx="${x}" cy="${y}" r="${n(8 + 24 * at(from, 0.4))}" fill="none" stroke="${R}" stroke-width="5"/>`
              : "",
          )
        const list =
          g(
            0,
            69 + 3 * push(0.5),
            r(-123, -23, 246, 48, K, 9) + r(-120, -22, 240, 42, Y, 7) + label(-6, 10, "Invite Mia", 33),
          ) +
          fade(
            empty,
            r(-121, 101, 242, 44, "#f3e3bd", 7) +
              label(-110, 133, "No invites", 31, verdict && !after ? R : "#7d6038", "start"),
          ) +
          fade(
            invited,
            g(
              0,
              10 * (1 - ease(0.62, 0.25)),
              r(-121, 101, 242, 44, "#cfd6a4", 7) +
                cir(-98, 123, 16, P) +
                cir(-98, 118, 6, B) +
                d("M-108 132Q-98 119 -88 132Z", B) +
                label(-73, 133, "Mia", 31, K, "start") +
                label(-14, 133, "invited", 31, P, "start"),
            ),
          ) +
          fade(
            verdict,
            `<rect x="-121" y="101" width="242" height="44" rx="7" fill="none" stroke="${mood}" stroke-width="5"/>`,
          )
        // The pointer leaves once both clicks are done, so it never covers the result.
        const go = ease(0.05, 0.42),
          back = ease(0.95, 0.4)
        const hand =
          ring(84, 72, 0.55) +
          ring(112, 19, 1.45) +
          fade(
            1 - at(1.75, 0.2),
            pointer(
              52 + 32 * go + 27 * back,
              126 - 54 * go - 53 * back - 10 * sin(PI * go),
              0.6 - 0.09 * (push(0.45) + push(1.35)),
            ),
          )
        const done = w / length,
          live = t < result
        return (
          r(-135, 0, 270, showControls ? 180 : 154, ink, 9) +
          r(-131, 4, 262, 146, light, 6) +
          r(-131, 4, 262, 32, sea, 6) +
          label(-120, 30, after ? "After" : "Before", 31, after ? "#134e38" : "#5e160c", "start") +
          reload(360 * ease(1.45, 0.42), 1 + 0.15 * push(1.4)) +
          fade(page, list) +
          (showControls
            ? hand +
              (live ? cir(-116, 165, 8, w < length ? "#ff6a4d" : brassColor) : d("M-122 156V174L-107 165Z", B)) +
              stroke("M-92 165H118", "#80604a", 7) +
              stroke("M-92 165H" + n(-92 + 210 * done), live ? "#ff6a4d" : A, 7) +
              cir(-92 + 210 * done, 165, 8, B)
            : "") +
          press(
            106,
            123,
            cir(0, 0, 25, B) +
              cir(0, 0, 21, mood) +
              (after ? check(0, 0, 1.05, at(2.05, 0.3), B, 6) : stroke("M-8 -8L8 8M8 -8L-8 8", B, 6)),
            t - w + 1.98,
          )
        )
      }
      u += fade(before(problem), label(32, 112, "Stop losing team invites", 43, K, "start", 1, 540))
      for (const [j, long] of [520, 460, 500, 300].entries()) {
        const k = out(task + 0.5 + 0.2 * j, 0.5)
        if (k) u += fade(before(problem), stroke("M34 " + (154 + 34 * j) + "h" + n(long * k), "#cda970", 11))
      }
      // The take being recorded grows while the other waits. In the pull request both rewind and play together.
      const focus = io(find, 0.45) - 2 * io(fix, 0.45) + io(result, 0.45)
      const reel = (from) => Math.min(length, Math.max(0, t - from))
      const stillOpacity = before(find)
      for (const j of [0, 1]) {
        const turn = j ? -focus : focus,
          k = 1 + (turn > 0 ? 0.17 : 0.24) * turn,
          x = j ? 582 - 135 * k : 22 + 135 * k,
          y = 178 - 8 * (1 - Math.abs(focus)) - 90 * k,
          start = j ? fix : find
        if (stillOpacity) u += fade(stillOpacity, rise(x, y + 13, film(j, 1.3, false), problem + 0.15 + 0.15 * j))
        if (j) u += fade(p(find + 0.1, 0.25) * before(fix), g(x, y, blank(-133, 2, 266, 176) + query(0, 92, 1.3), k))
        const takeOpacity = p(start + 0.1, 0.25)
        if (takeOpacity) {
          const w = t < result ? reel(start + 0.35) : Math.max(length * (1 - io(result, 0.35)), reel(result + 0.45))
          u += fade(takeOpacity, g(x, y, film(j, w), k))
        }
        u += rise(
          x + 6,
          y - 6,
          stroke("M0 18V-6Q0 -16 8 -16T16 -6V20Q16 32 5 32T-6 20V0", "#6d6a66", 4.5),
          result + 0.3,
        )
      }
      u += fade(
        before(find),
        press(302, 168, cir(0, 0, 33, B) + cir(0, 0, 28, R) + stroke("M-12 -7H12M-12 7H12", B, 7), problem + 0.75),
      )
    } else if (i === 0) {
      const line1 = "We’re thrilled to unveil",
        target = "game-changing"
      let old = ""
      for (let j = 0; j < 3; j++) old += rise(54 + j * 54, 111, rocket(0, 0, 0.89, 38), task + 0.4 + 0.1 * j)
      old += rise(216, 109, burst(0, 0, 0.74, Y) + burst(27, -19, 0.36, Y), task + 0.7)
      old += r(24, 213, (width(target, 41) + 7) * io(find + 0.25, 0.45), 48, "#ffac91", 3)
      const dashX = 28 + width(line1 + " ", 42),
        dashW = width("\u2014", 42),
        dash = io(find + 0.85, 0.3)
      old +=
        label(28, 186, line1, 42, K, "start", p(task + 0.5, 0.7)) +
        label(dashX, 186, "\u2014", 42, dash ? R : K, "start", p(task + 1.1, 0.15)) +
        r(dashX, 192, dashW * dash, 5, R, 2) +
        label(28, 249, target + " dark mode!", 41, K, "start", p(task + 1.2, 0.6)) +
        stamp(472, 107, "AI SLOP", 196, problem + 0.15)
      const gone = io(fix + 0.05, 0.35)
      u += fade(1 - gone, g(0, -14 * gone, old))
      u +=
        label(30, 159, "Turn on dark mode", 48, K, "start", p(fix + 0.5, 0.85), 535) +
        label(30, 229, "in Settings.", 55, K, "start", p(fix + 1.3, 0.55))
      // A small sun becomes a moon when dark mode is on.
      u += rise(
        485,
        211,
        cir(0, 0, 41, K) +
          cir(0, 0, 33, A) +
          '<clipPath id="moon"><circle r="33"/></clipPath><g clip-path="url(#moon)">' +
          cir(73 - 60 * io(result + 0.15, 0.6), -7 - 8 * (1 - io(result + 0.15, 0.6)), 26, K) +
          "</g>",
        fix + 1.55,
      )
    } else if (i === 1) {
      const narrow = io(problem + 0.1, 0.75),
        fit = io(fix + 0.2, 0.9),
        wid = 562 - 172 * narrow
      const l = 304 - wid / 2,
        edge = l + wid,
        qrX = l + wid - 208 + 112 * narrow * (1 - fit)
      const code =
        "M0 0h1v1h-1ZM1 0h1v1h-1ZM2 0h1v1h-1ZM3 0h1v1h-1ZM4 0h1v1h-1ZM5 0h1v1h-1ZM6 0h1v1h-1ZM8 0h1v1h-1ZM10 0h1v1h-1ZM12 0h1v1h-1ZM14 0h1v1h-1ZM15 0h1v1h-1ZM16 0h1v1h-1ZM17 0h1v1h-1ZM18 0h1v1h-1ZM19 0h1v1h-1ZM20 0h1v1h-1ZM0 1h1v1h-1ZM6 1h1v1h-1ZM10 1h1v1h-1ZM11 1h1v1h-1ZM14 1h1v1h-1ZM20 1h1v1h-1ZM0 2h1v1h-1ZM2 2h1v1h-1ZM3 2h1v1h-1ZM4 2h1v1h-1ZM6 2h1v1h-1ZM8 2h1v1h-1ZM9 2h1v1h-1ZM11 2h1v1h-1ZM12 2h1v1h-1ZM14 2h1v1h-1ZM16 2h1v1h-1ZM17 2h1v1h-1ZM18 2h1v1h-1ZM20 2h1v1h-1ZM0 3h1v1h-1ZM2 3h1v1h-1ZM3 3h1v1h-1ZM4 3h1v1h-1ZM6 3h1v1h-1ZM8 3h1v1h-1ZM9 3h1v1h-1ZM11 3h1v1h-1ZM14 3h1v1h-1ZM16 3h1v1h-1ZM17 3h1v1h-1ZM18 3h1v1h-1ZM20 3h1v1h-1ZM0 4h1v1h-1ZM2 4h1v1h-1ZM3 4h1v1h-1ZM4 4h1v1h-1ZM6 4h1v1h-1ZM8 4h1v1h-1ZM11 4h1v1h-1ZM14 4h1v1h-1ZM16 4h1v1h-1ZM17 4h1v1h-1ZM18 4h1v1h-1ZM20 4h1v1h-1ZM0 5h1v1h-1ZM6 5h1v1h-1ZM9 5h1v1h-1ZM10 5h1v1h-1ZM11 5h1v1h-1ZM14 5h1v1h-1ZM20 5h1v1h-1ZM0 6h1v1h-1ZM1 6h1v1h-1ZM2 6h1v1h-1ZM3 6h1v1h-1ZM4 6h1v1h-1ZM5 6h1v1h-1ZM6 6h1v1h-1ZM8 6h1v1h-1ZM10 6h1v1h-1ZM12 6h1v1h-1ZM14 6h1v1h-1ZM15 6h1v1h-1ZM16 6h1v1h-1ZM17 6h1v1h-1ZM18 6h1v1h-1ZM19 6h1v1h-1ZM20 6h1v1h-1ZM0 8h1v1h-1ZM1 8h1v1h-1ZM2 8h1v1h-1ZM3 8h1v1h-1ZM6 8h1v1h-1ZM8 8h1v1h-1ZM9 8h1v1h-1ZM10 8h1v1h-1ZM11 8h1v1h-1ZM12 8h1v1h-1ZM13 8h1v1h-1ZM16 8h1v1h-1ZM17 8h1v1h-1ZM18 8h1v1h-1ZM20 8h1v1h-1ZM0 9h1v1h-1ZM1 9h1v1h-1ZM2 9h1v1h-1ZM3 9h1v1h-1ZM8 9h1v1h-1ZM9 9h1v1h-1ZM10 9h1v1h-1ZM12 9h1v1h-1ZM13 9h1v1h-1ZM15 9h1v1h-1ZM0 10h1v1h-1ZM1 10h1v1h-1ZM3 10h1v1h-1ZM4 10h1v1h-1ZM6 10h1v1h-1ZM8 10h1v1h-1ZM10 10h1v1h-1ZM13 10h1v1h-1ZM14 10h1v1h-1ZM15 10h1v1h-1ZM19 10h1v1h-1ZM20 10h1v1h-1ZM3 11h1v1h-1ZM4 11h1v1h-1ZM8 11h1v1h-1ZM9 11h1v1h-1ZM11 11h1v1h-1ZM17 11h1v1h-1ZM19 11h1v1h-1ZM20 11h1v1h-1ZM4 12h1v1h-1ZM5 12h1v1h-1ZM6 12h1v1h-1ZM7 12h1v1h-1ZM8 12h1v1h-1ZM11 12h1v1h-1ZM12 12h1v1h-1ZM13 12h1v1h-1ZM18 12h1v1h-1ZM19 12h1v1h-1ZM20 12h1v1h-1ZM8 13h1v1h-1ZM9 13h1v1h-1ZM11 13h1v1h-1ZM14 13h1v1h-1ZM20 13h1v1h-1ZM0 14h1v1h-1ZM1 14h1v1h-1ZM2 14h1v1h-1ZM3 14h1v1h-1ZM4 14h1v1h-1ZM5 14h1v1h-1ZM6 14h1v1h-1ZM9 14h1v1h-1ZM10 14h1v1h-1ZM11 14h1v1h-1ZM14 14h1v1h-1ZM15 14h1v1h-1ZM16 14h1v1h-1ZM17 14h1v1h-1ZM18 14h1v1h-1ZM0 15h1v1h-1ZM6 15h1v1h-1ZM12 15h1v1h-1ZM13 15h1v1h-1ZM15 15h1v1h-1ZM17 15h1v1h-1ZM18 15h1v1h-1ZM19 15h1v1h-1ZM20 15h1v1h-1ZM0 16h1v1h-1ZM2 16h1v1h-1ZM3 16h1v1h-1ZM4 16h1v1h-1ZM6 16h1v1h-1ZM9 16h1v1h-1ZM10 16h1v1h-1ZM13 16h1v1h-1ZM14 16h1v1h-1ZM17 16h1v1h-1ZM19 16h1v1h-1ZM0 17h1v1h-1ZM2 17h1v1h-1ZM3 17h1v1h-1ZM4 17h1v1h-1ZM6 17h1v1h-1ZM8 17h1v1h-1ZM9 17h1v1h-1ZM18 17h1v1h-1ZM19 17h1v1h-1ZM0 18h1v1h-1ZM2 18h1v1h-1ZM3 18h1v1h-1ZM4 18h1v1h-1ZM6 18h1v1h-1ZM8 18h1v1h-1ZM11 18h1v1h-1ZM12 18h1v1h-1ZM15 18h1v1h-1ZM18 18h1v1h-1ZM0 19h1v1h-1ZM6 19h1v1h-1ZM8 19h1v1h-1ZM9 19h1v1h-1ZM11 19h1v1h-1ZM14 19h1v1h-1ZM20 19h1v1h-1ZM0 20h1v1h-1ZM1 20h1v1h-1ZM2 20h1v1h-1ZM3 20h1v1h-1ZM4 20h1v1h-1ZM5 20h1v1h-1ZM6 20h1v1h-1ZM8 20h1v1h-1ZM9 20h1v1h-1ZM13 20h1v1h-1ZM14 20h1v1h-1ZM15 20h1v1h-1ZM16 20h1v1h-1ZM17 20h1v1h-1Z"
      let ticket = r(l, 77, wid, 211, "#edc37d", 9) + r(l, 76, wid, 15, K, 5)
      ticket +=
        label(l + 14, 151, "MOON", 47, K, "start") +
        label(l + 14, 195, "FEST", 47, K, "start") +
        label(l + 14, 255, "ADMIT 1", 30, K, "start")
      ticket += g(qrX, 92, r(0, 0, 192, 192, "#fffae4") + g(22.5, 22.5, d(code, K), 7))
      u += '<defs><clipPath id="phone"><rect x="' + l + '" y="68" width="' + wid + '" height="231"/></clipPath></defs>'
      u += '<g clip-path="url(#phone)">' + ticket + "</g>"
      u += r(l - 7, 69, 7, 229, K) + r(edge, 69, 7, 229, K)
      const reach = io(find + 0.3, 0.4)
      u += fade(
        p(find + 0.15, 0.25) * before(fix + 0.15),
        r(edge - 4, 68, 12, 232, R) +
          stroke("M" + (edge + 11) + " 174h" + n(74 * reach) + "m-16 -12l16 12l-16 12", R, 7) +
          fade(p(find + 0.55, 0.25), label(edge + 49, 141, "96px", 32, rust)),
      )
      u += tick(edge + 42, 179, result + 0.1)
    } else {
      const retry = t > find
      u += fade(
        (retry ? p(find + 0.3, 0.25) : before(problem)) * before(fix),
        label(304, 166, "Checking stock…", 47) +
          r(62, 205, 480, 26, K) +
          r(69, 211, 465 * (retry ? io(find + 0.45, 1.7) : 0.55 * io(task + 0.5, 1.6)), 14, A),
      )
      u += fade(
        before(find),
        press(
          304,
          179,
          r(-270, -96, 540, 192, R, 6) + label(0, -5, "Automated traffic", 49, B) + label(0, 55, "blocked", 55, B),
          problem + 0.1,
          1,
          -1,
        ),
      )
      const shoe =
        d("M-66 -84L27 -84L10 10Q51 29 92 30Q123 36 116 63H-63L-66 15L-49 -4Z", "#89452a", ink, 6) +
        d("M-81 -94H37V-62L-80 -54Z", "#ae6939", ink, 5) +
        d("M-68 48L116 45L118 64H-68Z", "#543525", ink, 5) +
        stroke("M-56 -6L10 -19M-56 11L19 -4", ink, 9) +
        r(-12, -20, 21, 21, Y, 3) +
        r(-7, -15, 11, 11, ink)
      u +=
        rise(163, 194, shoe, fix + 0.2, 1, -5) +
        rise(438, 159, label(0, 0, "Size 42", 43), fix + 0.55) +
        press(444, 216, r(-122, -36, 244, 72, P, 6) + label(0, 15, "In stock", 42, B), result + 0.1)
    }
    u += fade(
      io(ask + 0.35, 0.3) * (1 - io(enabled + 1.22, 0.3)),
      d("M0 0H603L611 296L579 308L536 302L492 309L373 301L316 306L214 303L140 310L119 305L0 310Z", "#2e1b12b8"),
    )
    // The scroll unrolls from its top rod, then the story starts.
    const rod = (y) =>
      g(
        0,
        y,
        r(-34, -10, 676, 21, ink, 9) +
          r(-23, -7, 654, 14, "#975c31", 5) +
          r(-16, -12, 635, 24, ink, 9) +
          r(-12, -9, 627, 18, "#dcaa64", 8) +
          r(-8, -6, 618, 5, light, 3) +
          cir(-22, 0, 6, Y) +
          cir(630, 0, 6, Y),
      )
    if (open < 1)
      u = `<clipPath id="scroll"><rect x="-40" y="-7" width="700" height="${n(16 + 293 * open)}"/></clipPath><g clip-path="url(#scroll)">${u}</g>`
    u += rod(-7) + rod(16 + 286 * open)
    return u
  }
  if (!map) s += g(359, 69, board(), 0.984, -0.4)
  const has = t >= enabled
  const dark = "#281d1c",
    milk = "#fff3de",
    fur = "#75675f",
    hair = "#dad6d2",
    hide = "#754c36",
    mail = "#393437",
    metal = "#a2a4a1",
    pink = "#e7a598",
    gold = "#efbd75",
    frost = "#fffefa",
    ash = "#c4c7ca",
    mid = "#96989c",
    patch = "#a29281"
  // Every pose change is a target. Springs carry the body there, so starts, settles and overlap stay continuous.
  const settle = (age, w, z) => {
    if (age <= 0) return 0
    const q = w * Math.sqrt(1 - z * z)
    return 1 - Math.exp(-z * w * age) * (cos(q * age) + ((z * w) / q) * sin(q * age))
  }
  const { cast, won, changes } = timelines[i]
  function feel(at) {
    if (map)
      return {
        ...roam,
        nod: 0.12 * sin(2 * gait - 0.7) * pace,
        tilt: 1.8 * sin(gait - 0.4) * pace,
        drop: 3 + 1.6 * cos(2 * gait) * pace,
        hip: 3 * sin(gait) * pace,
        tail: -8 + 9 * sin(gait - 0.8) * pace,
        earL: 20 + 5 * sin(2 * gait - 1) * pace,
        earR: 14 + 5 * sin(2 * gait - 1) * pace,
      }
    const now = { ...rest, ...cast.start }
    for (const [when, delta] of changes) {
      if (when > at) break
      for (const [key, amount] of delta) now[key] += amount * settle(at - when, ...speed[key])
    }
    return now
  }
  const q = feel(t),
    late = feel(t - 0.11),
    later = feel(t - 0.24)
  const calm = map ? 0 : 1
  const breath = calm * (sin(t * 2.05) + 0.24 * sin(t * 4.1 + 0.6))
  const shut = map
    ? 0
    : Math.max(
        ...[...cast.blinks, won + 1.76].map((b, k) => {
          const a = t - b,
            slow = k === cast.blinks.length ? 2.1 : 1
          return a < 0 ? 0 : a < 0.07 * slow ? a / (0.07 * slow) : Math.max(0, 1 - (a - 0.07 * slow) / (0.15 * slow))
        }),
      )
  const tense = q.press * (sin(t * 37) + 0.6 * sin(t * 23)) * 0.5
  const sway = calm * (sin(t * 0.83) + 0.5 * sin(t * 1.37 + 1))
  const lerp = (a, b, k) => a + (b - a) * k
  const chad = q.chad,
    carved = cl(chad)
  const morph = (a, b) => {
    const to = b.match(/-?[\d.]+/g)
    let k = 0
    return a.replace(/-?[\d.]+/g, (v) => n(lerp(+v, +to[k++], chad)))
  }
  const x = 177,
    y = 387,
    big = map ? 1 : 1.04

  // One bending spine carries the coat, belt, straps, shoulders and neck.
  const hipX = q.hip + sway * 1.1,
    sit = 5 * q.knee + 0.02 * Math.abs(q.hip)
  const spine = (px, py) => {
    const k = Math.max(0, (-34 - py) / 72),
      c = 0.45 * k + 0.55 * k * k
    const a = ((q.lean * 0.55 * c - q.hip * 0.45 * (1 - k) + q.hip * 0.35 * k) * PI) / 180
    const wide = px * (1 + 0.018 * breath * k + (0.03 * q.drop) / 15)
    return [
      hipX + (q.lean + sway * 0.6) * c + wide * cos(a),
      py + sit + (q.drop - 1.3 * breath) * Math.min(k, 1.1) + wide * sin(a),
    ]
  }
  const bend = (v) => v.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, a, b) => spine(+a, +b).map(n).join(" "))
  const pt = (v) => n(v[0]) + " " + n(v[1])

  const step = (v) => (map ? 0.68 * pace * sin(gait) * v : 0)
  function leg(v) {
    const go = step(v),
      foot = [v * 25 + 27 * go, -12 - 21 * Math.max(0, -go)]
    const top = spine(v * 19, -40),
      ankle = [foot[0] - 1, foot[1] - 14]
    const joint = [(top[0] + ankle[0]) / 2 + v * (2 + 5 * q.knee) + 4 * go, (top[1] + ankle[1]) / 2]
    const limb = "M" + pt(top) + "Q" + pt(joint) + " " + pt(ankle)
    return (
      stroke(limb, dark, 35) +
      stroke(limb, "#30272a", 27) +
      g(
        ...foot,
        d("M-15 -13Q-23 6 -10 10H13Q28 8 18 -4L9 -13Z", milk, dark, 4) +
          stroke("M8 9V4M15 7L14 3", "#d2b298", 2) +
          r(-17, -32, 34, 19, hide, 5) +
          r(-18, -24, 36, 7, dark, 3) +
          r(-11, -25, 9, 8, gold, 1),
        1,
        go * 28,
      )
    )
  }

  // The tail is a chain. Each link hears about the hips a little later and rests on the ground when it has no fight left.
  function tailShape() {
    let [a, b] = spine(-20, -40),
      turn = 180 - q.tail * -1
    const line = []
    for (let k = 0; k < 9; k++) {
      line.push([a, Math.min(b, 2), turn])
      const old = feelTail[k]
      turn =
        180 +
        (old.tail + old.curl * k * 1.15) +
        calm * sin(t * 1.7 - k * 0.55) * (1.5 + k * 0.75) * (q.tail > 0 ? 1.7 : 0.7)
      if (b > -2 && turn < 180) turn = 182
      a += 12.6 * cos((turn * PI) / 180)
      b -= 12.6 * -sin((turn * PI) / 180)
    }
    const girth = (k) => [7, 9.5, 11, 12, 12.5, 12.5, 11.5, 9, 3][k]
    const rim = (from, trim) => {
      const up = [],
        down = []
      for (let k = from; k < 9; k++) {
        const [u, v, c] = line[k],
          w = girth(k) - trim,
          nx = -sin((c * PI) / 180) * w,
          ny = cos((c * PI) / 180) * w
        up.push([u + nx, v + ny])
        down.unshift([u - nx, v - ny])
      }
      const all = [...up, ...down],
        half = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
      return (
        "M" +
        pt(half(all.at(-1), all[0])) +
        all.map((c, k) => "Q" + pt(c) + " " + pt(half(c, all[(k + 1) % all.length]))).join("") +
        "Z"
      )
    }
    return d(rim(0, 0), fur, dark, 5) + d(rim(5, 2.6), "#514846")
  }
  const feelTail = Array.from({ length: 9 }, (_, k) => (map ? q : feel(t - 0.045 * k)))

  const sword = (sheath, grip) =>
    (sheath ? d("M-10 -51H10V89L0 106L-10 89Z", mail, dark, 3) : "") +
    (grip
      ? stroke("M0 -110V-52", dark, 17) +
        stroke("M0 -103V-54", hide, 10) +
        stroke("M-5 -94L5 -88M-5 -82L5 -76M-5 -66L5 -60", "#4e3024", 2) +
        r(-32, -61, 64, 10, dark, 4) +
        r(-29, -60, 58, 5, metal) +
        cir(0, -109, 11, dark) +
        cir(0, -110, 8, metal) +
        cir(-2, -112, 2.6, "#d6d8d5") +
        r(-7, -75, 14, 5, metal)
      : r(-13, -56, 26, 9, dark, 3) + r(-10, -54, 20, 5, metal))
  const planted = !map && cast.prop === "sword"
  const post = [17, -60]
  const blade = planted
    ? g(
        post[0],
        post[1],
        d("M-6 34H6V69H-6Z", "#cfd2d1", dark, 3.4) +
          d("M0 35H4.6V68H0Z", "#92979a") +
          g(0, 83, sword(false, true), 0.76) +
          d("M-19 71Q-13 61 -5 65Q3 59 10 65Q18 63 21 71Q2 76 -19 71Z", "#a87d48", dark, 3),
        1,
        2 + q.lean * 0.1,
      )
    : ""

  // Arms are two bones with a soft elbow. Hands reach real contact points on the body or sword.
  function arm(v) {
    const s = spine(v * 37, -89)
    s[1] -= q.rise - v * q.hip * 0.12
    const swing = (q.lean - later.lean) * 0.9 + (q.hip - later.hip) * 0.8
    const hang = [
      s[0] + v * 5 + q.lean * 0.34 + swing + 2 * sway + step(-v) * 22,
      s[1] + 45 + q.drop * 0.12 - Math.abs(step(v)) * 4,
    ]
    const belt = spine(v * 37, -55),
      heart = spine(-3, -73)
    const spot = planted
      ? [post[0] + v * 9, post[1] - 7 - (v > 0 ? 5 : 0) + q.sink * 0.25]
      : cast.prop === "heart"
        ? v > 0
          ? [heart[0] + 13, heart[1] + 7]
          : null
        : v > 0
          ? null
          : [belt[0] - 1, belt[1] + 1]
    const w = spot && !map ? q.hold : 0
    const hand = [lerp(hang[0], spot?.[0] ?? 0, w), lerp(hang[1], spot?.[1] ?? 0, w) - 1.3 * w * breath]
    if (!w) hand.splice(0, 2, ...hang)
    const dx = hand[0] - s[0],
      dy = hand[1] - s[1],
      far = Math.hypot(dx, dy) || 1,
      bone = Math.max(25, far * 0.515)
    const out = Math.sqrt(Math.max(0, bone * bone - (far * far) / 4)),
      side = v > 0 ? 1 : -1
    const elbow = [(s[0] + hand[0]) / 2 + (dy / far) * out * side, (s[1] + hand[1]) / 2 - (dx / far) * out * side]
    const turn = (Math.atan2(hand[1] - elbow[1], hand[0] - elbow[0]) * 180) / PI - 90
    const upper = "M" + pt(s) + "L" + pt(elbow),
      low = "M" + pt(elbow) + "L" + pt([lerp(elbow[0], hand[0], 0.72), lerp(elbow[1], hand[1], 0.72)])
    const cuff = (k) => pt([lerp(elbow[0], hand[0], k), lerp(elbow[1], hand[1], k)])
    const mitt = g(
      ...hand,
      d("M-13 -7Q-17 11 -8 16Q2 21 12 15Q18 8 13 -8Z", milk, dark, 4) + stroke("M-4 16L-4 9M5 17L5 10", "#d2b298", 2.2),
      1,
      planted ? v * 52 : turn * 0.9,
    )
    const fore =
      stroke(low, dark, 28) +
      stroke(low, hide, 20) +
      mitt +
      stroke("M" + cuff(0.22) + "L" + cuff(0.6), dark, 29).replace(/round/g, "butt") +
      stroke("M" + cuff(0.29) + "L" + cuff(0.54), "#544b48", 27).replace(/round/g, "butt") +
      cir(lerp(elbow[0], hand[0], 0.41) + v * 6, lerp(elbow[1], hand[1], 0.41), 2, gold)
    const cap = g(
      s[0] + v,
      s[1] - 2,
      d("M-21 5Q-9 -20 16 -8L27 13L-14 19Z", "#49464a", dark, 4) +
        stroke("M-11 12L19 8", metal, 2) +
        cir(12, 1, 2, gold),
      v,
      ((Math.atan2(elbow[0] - s[0], elbow[1] - s[1]) * -30) / PI) * v + 6,
    )
    return [stroke(upper, dark, 28) + stroke(upper, hide, 20), fore, cap]
  }
  const arms = { near: arm(-1), off: arm(1) }

  const ear = (v, a, lag) => {
    const tip = (px, py) => {
      const c = (lag * PI) / 180,
        k = cl((-py - 6) / 44)
      return n(px * cos(c * k) - (py + 6) * -sin(c * k) * -1) + " " + n(-6 + (py + 6) * cos(c * k) + px * sin(c * k))
    }
    const far = 1 - 0.07 * v * q.yaw
    return g(
      v * 49 - 3.5 * q.yaw,
      -30 + (3 * Math.max(0, a)) / 90 + 2.5 * q.nod,
      d("M-30 -6L" + tip(13, -50) + "Q" + tip(23, -57) + " " + tip(23, -32) + "L17 20Z", fur, dark, 4) +
        d("M-17 -5L" + tip(15, -40) + "L15 6Z", pink) +
        d("M-7 -6L" + tip(7, -19) + "L2 -6L13 -10L4 2Z", milk),
      v * far,
      v * a,
      1,
    )
  }

  function faceEye(v) {
    const weak = v > 0 ? 1 : 0
    const wide = cl(q.open - q.uneven * weak * 1.05)
    const o = cl(wide * (1 - shut)),
      low = cl(q.squint + 0.3 * shut)
    const R = 14.5,
      far = 1 - 0.09 * v * q.yaw
    // Both lids live on the eyeball. Shutting them meets below the middle, like a real tired blink.
    const bottom = 11.5 - 13 * low,
      top = Math.min(bottom + 1, lerp(bottom, -15, o)),
      bow = lerp(low > 0.4 ? -6 : 5, -4, cl(o * 2.2))
    const outer = 3.1 * q.worry - 1.2 * q.squint,
      inner = -1.6 * q.worry + 1.8 * q.cock * weak
    const lid = [top + inner, top + bow, top + outer],
      id = "eye" + (v < 0 ? "L" : "R")
    const edge = (h) => Math.sqrt(Math.max(8, R * R - Math.min(R - 1, Math.abs(h)) ** 2))
    const jx = q.gx + calm * (0.35 * Math.sign(sin(t * 2.3 + sin(t * 1.1) * 2))) * (q.press < 0.3 ? 1 : 0.2),
      jy = q.gy
    const size = lerp(7.2, 8.3, cl((q.open - 0.55) * 2.2))
    const iris =
      cir(0, 0, R, dark) +
      cir(jx * 0.42, jy * 0.36, 11.9, "#e79a2c") +
      d("M-11 3Q0 15 11 3Q7 13 0 13Q-7 13 -11 3Z", "#ffd071") +
      `<ellipse cx="${n(jx)}" cy="${n(jy)}" rx="${n(size * 0.86)}" ry="${n(size)}" fill="#1d1415"/>` +
      cir(jx - size * 0.36, jy - size * 0.36, lerp(1.7, 3.1, cl(q.open)), frost) +
      cir(jx + 2.6, jy + 3.4, 1.2, light)
    let shape = '<clipPath id="' + id + '"><circle r="' + R + '"/></clipPath><g clip-path="url(#' + id + ')">' + iris
    shape += d("M-16 " + n(lid[0] + 3) + "Q0 " + n(lid[1] + 4) + " 16 " + n(lid[2] + 3) + "V-18H-16Z", "#4a2a1888")
    shape += d("M-16 " + n(lid[0]) + "Q0 " + n(lid[1]) + " 16 " + n(lid[2]) + "V-18H-16Z", "#a99883")
    shape +=
      d("M-16 " + n(bottom + 1) + "Q0 " + n(bottom + 4 - 10 * low) + " 16 " + n(bottom + 1) + "V18H-16Z", "#fbecd9") +
      "</g>"
    const l = edge(lid[0]),
      rr = edge(lid[2])
    shape += stroke(
      "M" +
        n(-l) +
        " " +
        n(lid[0]) +
        "Q0 " +
        n(lid[1]) +
        " " +
        n(rr) +
        " " +
        n(lid[2]) +
        "L" +
        n(rr + 3.4) +
        " " +
        n(lid[2] + 1.6 * q.worry - 1.6 * q.squint),
      dark,
      4,
    )
    if (o < 0.8)
      shape += stroke(
        "M-9 " +
          n(Math.max(-13, lid[0] - 7.5)) +
          "Q1 " +
          n(Math.max(-17, lid[1] - 8.5)) +
          " 11 " +
          n(Math.max(-11, lid[2] - 7)),
        "#5d4d45",
        n(1.8 * cl((0.8 - o) * 4)),
      )
    if (low > 0.12)
      shape += stroke("M-11 " + n(bottom + 1) + "Q0 " + n(bottom + 3 - 9 * low) + " 11 " + n(bottom + 1), dark, 2.4)
    // Just a soft crease under each eye. He needs a nap, not a doctor.
    const bag = cl(0.2 + 0.35 * q.worry) * (1 - carved)
    const pouch =
      '<g opacity="' +
      n(bag) +
      '">' +
      d("M-11 14Q0 24 12 13Q7 24 -1 23Q-8 22 -11 14Z", "#dcbcae") +
      stroke("M-8 19Q0 25 9 18", "#a98a7e", 1.8) +
      "</g>"
    const lift = 5 * q.brow + 3 * q.cock * (v > 0 ? 2.3 : -0.6),
      pinch = 6.5 * q.worry
    const by = -20 - lift
    const tame =
      "M-13 " +
      n(by - pinch + 3) +
      "Q-2 " +
      n(by - 4 + 1.5 * q.worry) +
      " 14 " +
      n(by + 2 + pinch * 0.45) +
      "Q0 " +
      n(by + 2) +
      " -12 " +
      n(by - pinch + 8) +
      "Z"
    const arch = v > 0 ? 5 * carved : 0
    const brow = d(
      morph(
        tame,
        `M-17 ${-18 - arch * 0.4}Q3 ${-25 - arch * 1.7} 20 ${-16 - arch * 0.5}Q3 ${-15 - arch * 1.2} -16 ${-9 - arch * 0.4}Z`,
      ),
      "#3a2c2b",
      dark,
      1.4,
    )
    return g(
      9 + v * 27 + 6.5 * q.yaw + 2 * Math.max(0, -v * q.yaw) * -v,
      6 + 5 * q.nod,
      g(0, 0, pouch + shape, v * far, 0, 1) + g(0, 0, brow, v * far, 0, 1),
    )
  }
  // The eyeball mirrors with the face, so the off eye needs its gaze mirrored back.
  const gazeFix = (v) => {
    const keep = q.gx
    if (v < 0) q.gx = -q.gx
    const s = faceEye(v)
    q.gx = keep
    return s
  }

  // One line, bent by both corners. Pressing the lips makes it buckle, because the grin is still pushing from inside.
  const lips = () =>
    g(
      7,
      39,
      d("M-19 0Q-12 -10 -5 -11Q-2 -11 0 -8Q2 -11 5 -11Q12 -10 19 0Q12 14 0 14Q-12 14 -19 0Z", "#d39a89", dark, 3.2) +
        d("M-13 2Q0 7 13 2Q9 10 0 10Q-9 10 -13 2Z", "#e6b8a6") +
        stroke("M-18 0Q-8 -2 0 2Q8 -2 18 0", dark, 2.8) +
        stroke("M-5 7Q0 8.5 5 7", frost, 2.4),
      Math.max(0, chad),
      0,
      carved,
    )
  function mouth() {
    const mx = 7,
      smile = (q.left + q.right) / 2
    const at = (u) => {
      const v = u < 0 ? -1 : 1,
        w = Math.abs(u),
        pull = v < 0 ? q.left : q.right
      const reach = 13 - 3 * q.frown + 13 * pull - 1.5 * q.press + 2 * q.puff
      const lobe = (2.4 + 6.4 * pull) * (1 - 0.85 * q.frown) * 4 * w * (1 - w) * (1 - 0.8 * q.press)
      return [
        mx + v * reach * w,
        30 +
          lobe +
          (8.5 * q.frown * (1 - 0.8 * q.press) - 6.8 * pull) * w ** 1.8 +
          (2.2 * q.press * sin(u * 7.9 + 0.5) + 0.8 * tense * u) +
          1.6 * q.press,
      ]
    }
    const pts = Array.from({ length: 25 }, (_, k) => at(k / 12 - 1))
    let s = stroke("M" + mx + " 25V" + n(at(0)[1]), dark, 3.2)
    s += stroke("M" + pts.map(pt).join("L"), dark, 3.6)
    for (const v of [-1, 1]) {
      const pull = v < 0 ? q.left : q.right,
        k = cl((pull - 0.4) * 2),
        c = at(v)
      if (k > 0)
        s += stroke(
          "M" +
            n(c[0] - 1.5 * v - 2.5 * k * v) +
            " " +
            n(c[1] - 3 * k) +
            "Q" +
            n(c[0] + 2.5 * v) +
            " " +
            n(c[1] - 2.5 * k) +
            " " +
            n(c[0] + 3 * v) +
            " " +
            n(c[1] + 2.5 * k),
          dark,
          n(2.8 * k),
        )
    }
    return (
      s +
      stroke(
        "M" +
          n(mx - 5) +
          " " +
          n(43 + 3 * smile) +
          "Q" +
          mx +
          " " +
          n(43 - 3 * q.frown + 5 * smile) +
          " " +
          n(mx + 5) +
          " " +
          n(43 + 3 * smile),
        "#7d6a62",
        n(2 * cl(q.frown + q.press + smile)),
      )
    )
  }

  let head = g(
    -26 - 3 * q.yaw,
    -32,
    d(
      "M34 -4Q-25 -37 -48 15Q-60 45 -89 54Q-77 59 -62 55Q-72 69 -91 73Q-73 80 -47 70L-54 83Q-22 74 -9 44L6 21Z",
      hair,
      dark,
      4,
    ) +
      d("M-83 72Q-41 67 -34 24L-25 15Q-23 54 -51 69L-39 68Q-58 76 -83 72", mid) +
      stroke("M-72 51Q-56 48 -43 19Q-29 -8 -10 -6M-39 70Q-20 57 -17 34", frost, 3),
    1,
    (q.tilt - later.tilt) * -1.1 + (q.sink - later.sink) * 0.9 - q.tilt * 0.7 - 5 * q.nod + 7 * step(1),
  )
  head +=
    ear(-1, q.earL, (late.earL - q.earL) * 0.8 + q.earL * 0.16) +
    ear(1, q.earR, (late.earR - q.earR) * 0.8 + q.earR * 0.2)
  head += d(
    "M-65 -3C-64 -39 -34 -56 1 -54Q58 -57 66 -8L74 16L69 15L75 25L62 27Q47 55 4 55Q-38 57 -62 32L-75 28L-67 22L-76 18Z",
    milk,
    dark,
    4.7,
  )
  head += g(
    3.4 * q.yaw,
    3 * q.nod,
    d(
      "M-62 0Q-63 -42 -15 -46L-5 -20Q-18 -12 -26 -1Q-40 4 -47 12L-58 14Z M25 -42Q60 -42 60 -1L57 13L49 9L44 -2L24 -13Z",
      patch,
    ),
  )
  const fringe = (late.yaw - q.yaw) * 5 + (late.tilt - q.tilt) * 0.45
  head += g(
    1.6 * q.yaw,
    -20 + 1.2 * q.nod,
    g(
      0,
      20,
      d(
        "M-64 18Q-84 -6 -61 -42Q-51 -61 -23 -67Q-5 -76 16 -70C44 -71 64 -51 66 -26Q69 -11 57 10L52 -14Q49 -37 30 -35Q14 -34 9 -22Q-13 -40 -32 -28Q-45 -23 -48 -4L-55 15L-58 1Z",
        hair,
        dark,
        4,
      ) +
        d(
          "M-63 7Q-66 -27 -29 -46Q-46 -28 -47 -20Q-29 -41 -8 -37Q-29 -35 -43 -21L-55 7L-57 -9Z M12 -30Q40 -54 54 -23Q45 -41 25 -36Z",
          mid,
        ) +
        d(
          "M6 -29Q-18 -57 -43 -54Q-20 -66 6 -29M9 -31Q-1 -56 -20 -65Q7 -65 9 -31M14 -35Q18 -55 9 -67Q30 -56 14 -35M22 -40Q42 -54 30 -63Q52 -55 22 -40M-68 -13Q-59 -50 -34 -50Q-57 -38 -68 -13M47 -43L37 -59Q59 -51 60 -24Z",
          frost,
        ) +
        stroke("M-52 -11Q-48 -29 -30 -36M0 -61Q11 -49 10 -33M57 -14Q57 -29 49 -35", ash, 2.4),
    ),
    1,
    fringe * 0.4,
  )
  const jaw = morph(
    "L60 33L55 31Q52 48 35 56L36 52Q27 66 15 67L4 69L-13 65Q-28 60 -32 53L-34 57Q-52 46 -55 33L-62 34",
    "L71 34L71 58Q69 68 48 71L46 73Q49 99 37 99L4 95L-29 99Q-41 99 -38 73L-40 71Q-62 68 -65 58L-65 34",
  )
  const beard = g(
    2.2 * q.yaw,
    1.5 * q.nod - 1.5 * q.puff,
    d("M-61 7Q-47 24 -25 24Q-5 18 6 22Q27 16 38 24Q56 23 62 10" + jaw + "Z", frost) +
      (carved < 1
        ? `<g opacity="${n(1 - carved)}">${d("M-60 12Q-56 34 -34 43L-41 36Q-30 42 -16 45L-25 43L-2 63L-22 55L-30 49L-34 52L-51 33L-57 30Z M58 17L53 29L43 38L45 29L32 45L15 56L35 50L48 41Z M-7 46L4 59L13 49L10 63L1 63Z", ash) + stroke("M-24 44L-15 51M-8 51L-3 57M21 48L16 54M31 38L26 42", ash, 2.6)}</g>`
        : "") +
      // Planes a sculptor would cut: hollow cheeks, jaw corners, a slab of chin and its cleft.
      (carved > 0
        ? `<clipPath id="jaw"><path d="M-61 7L62 10${jaw}Z"/></clipPath><g clip-path="url(#jaw)" opacity="${n(carved)}">${d("M-68 13L-33 31L-25 52L-40 45L-68 40Z M74 13L41 31L33 52L48 45L74 40Z", "#b3b8bc") + d("M-68 47L-43 60L-38 73Q-66 70 -68 56Z M74 47L51 60L46 73Q72 70 74 56Z M-42 74L-27 89L4 86L35 89L50 74L48 102H-40Z", ash) + stroke("M-60 14L-33 31L-27 44M64 14L41 31L35 44", mid, 3.2) + stroke("M-25 68Q-28 74 -24 82M33 68Q36 74 32 82", mid, 2.6) + stroke("M4 74V95", dark, 4)}</g>`
        : "") +
      stroke("M62 12" + jaw + "L-61 10", dark, lerp(3.6, 4.4, carved)),
    1 + 0.045 * q.puff,
    0,
    1 + 0.02 * q.puff,
  )
  head += beard
  const fx = 6.5 * q.yaw,
    fy = 5 * q.nod
  head += g(
    36 + fx,
    1 + fy,
    d("M5 -33Q-2 -24 -2 -15L-4 -9L1 1L2 -10L1 -17Z M0 19L-1 24L3 29L2 35L6 29L3 23Z", "#a14234") +
      stroke("M6 -30L2 -19L3 -12M4 25L4 29", "#f8ba9e", 1.5),
  )
  head += gazeFix(-1) + gazeFix(1)
  // Held breath fills the cheeks before the grin gets out.
  for (const v of [-1, 1]) {
    const smile = v < 0 ? q.left : q.right,
      k = Math.max(q.puff, 0.75 * smile)
    if (k > 0.04)
      head += g(
        8 + v * (39 + 3 * q.puff + 3.5 * smile) + fx * 0.9,
        29 + fy - 4 * smile,
        cir(0, 0, 11, "#f3ab9b") +
          stroke("M-9 -6Q0 -13 9 -6", "#b9705f", 2) +
          (q.puff > 0.3
            ? stroke("M" + -11 * v + " -5Q" + -14 * v + " 2 " + -9 * v + " 8", dark, n(2.6 * cl((q.puff - 0.3) * 2)))
            : ""),
        cl(k * 1.15) * (1 + 0.1 * q.puff),
        0,
        cl(k * 1.15) * (0.72 + 0.22 * q.puff),
      )
  }
  head += g(
    5 + fx * 1.12 - 6.5 * 0,
    fy * 1.1,
    d("M0 20Q7 17 14 20Q15 23 7 27Q-1 23 0 20Z", "#955449", dark, 2) +
      (carved < 1 ? `<g opacity="${n(1 - carved)}">${mouth()}</g>` : "") +
      (carved > 0 ? lips() : ""),
    1.06,
  )
  for (const side of [-1, 1])
    head += g(
      5 + fx * 0.6,
      fy * 0.5,
      stroke(
        "M41 27L68 " + n(21 + 5 * q.frown - 4 * q.right) + "M41 33L64 " + n(36 + 4 * q.frown - 3 * q.right),
        "#806c60",
        1.8,
      ),
      side,
      0,
      1,
    )

  const neck = spine(3, -104)
  const headAt = [neck[0] + q.yaw * 2.2 + q.nod * 3.5 + q.sink * 0.28, neck[1] + q.sink * 0.62 - 19 * chad]
  const chin = 1 - 0.035 * q.nod
  const headShape = g(
    ...headAt,
    g(0, -51 + 5 * Math.max(0, q.nod), head, 0.97, 0, 0.97 * chin),
    1,
    q.tilt + 0.7 * sway + 0.25 * breath,
  )
  const chain = (late.lean - q.lean) * 1.4 + (later.hip - q.hip) * 1.2 + 2 * sway * 0.6 - q.lean * 0.4
  const charm = spine(5, -71)
  charm[1] += 3 + Math.max(0, q.sink * 0.35)
  let guy = tailShape()
  const strap = spine(-32, -86)
  guy += g(strap[0] - 19, strap[1] - 22, sword(true, !planted), 1, -41 + 4 * step(1) - 0.55 * q.lean - 0.35 * q.drop)
  guy += leg(-1) + leg(1)
  guy += arms.near[0] + arms.off[0]
  guy +=
    d(bend("M-40 -106L27 -103L45 -66L49 -30L20 -23L-3 -35L-24 -24L-52 -31L-46 -66Z"), mail, dark, 5) +
    d(bend("M-24 -56L-34 -29L-46 -33L-40 -56Z"), "#514d4b") +
    stroke(bend("M14 -47L22 -29"), "#514d4b", 3) +
    stroke(bend("M-37 -96L0 -78L31 -60"), dark, 19) +
    stroke(bend("M-37 -96L0 -78L31 -60"), hide, 12) +
    g(...spine(-9, -81), r(-8, -8, 16, 16, gold, 2) + r(-5, -5, 10, 10, hide), 1, 27 + q.lean * 0.4)
  guy +=
    stroke(bend("M-41 -54L0 -53L40 -54"), dark, 15) +
    stroke(bend("M-40 -54L0 -53L39 -54"), hide, 8.5) +
    g(
      ...spine(6, -53),
      r(-12, -9, 24, 18, gold, 2) + r(-8, -6, 17, 12, dark, 2) + r(0, -2, 11, 3.4, gold),
      1,
      q.lean * 0.2 - q.hip * 0.4,
    )
  guy += d(bend("M-27 -114L31 -112L36 -94L3 -86L-31 -94Z"), fur, dark, 4)
  const front = cast.prop === "sword" && !map
  if (!front) guy += arms.near[1] + arms.off[1]
  guy +=
    arms.near[2] +
    arms.off[2] +
    stroke(bend("M-24 -93L-9 -82") + "L" + pt(charm), metal, 3) +
    stroke(bend("M34 -94L20 -82") + "L" + pt(charm), metal, 3)
  guy += headShape
  const jewel = g(
    charm[0],
    charm[1] - 10,
    g(
      0,
      12,
      d("M0 -17L5 -5L16 1L5 6L0 19L-6 5L-16 0L-6 -5Z", has ? gold : metal, dark, 2.5) + cir(0, 0, 4, light),
      0.73,
    ),
    1,
    chain,
  )
  guy += jewel
  if (front) guy += blade + arms.near[1] + arms.off[1]
  if (!map) {
    s += g(x + hipX * 0.5 + q.lean * 0.25, 388, cir(0, 0, 82, "#806536"), 1, 0, 0.115) + g(x, y, guy, big)
    const green = "#134e38"
    // The switch turns on as the knob lands. Its coin then leaves the plate and pins the ribbon.
    const slide = io(switchPress, 0.35),
      plateIn = out(ask + 0.35, 0.35),
      plateOut = io(enabled + 1.1, 0.16),
      dock = io(enabled + 1.1, 0.5)
    if (t > ask + 0.35 && plateOut < 1) {
      const W = 426,
        X = -167 + 334 * slide
      let plate =
        r(-245, -104, 490, 216, ink, 15) +
        r(-240, -99, 480, 204, "#cb914e", 12) +
        r(-232, -91, 464, 188, ink, 9) +
        r(-229, -88, 458, 182, light, 7)
      for (const [a, b] of [
        [-224, -83],
        [224, -83],
        [-224, 89],
        [224, 89],
      ])
        plate += cir(a, b, 9, ink) + cir(a, b, 6.5, brassColor)
      plate += L(0, -34, names[i] + " plugin", 47, ink)
      plate += r(-W / 2, -10, W, 88, ink, 44) + r(-W / 2 + 6, -4, W - 12, 76, "#633f30", 38)
      if (slide) plate += r(-W / 2 + 6, -4, X + W / 2 + 32, 76, "#207153", 38)
      plate += fade(1 - 2.4 * slide, L(30, 47, "Enable", 41, light))
      plate += fade(p(enabled - 0.05, 0.2), L(-26, 47, "Enabled", 41, light))
      if (!dock) plate += coin(X, 34, 1.5, slide)
      const go = io(ask + 0.9, 0.65)
      plate += fade(
        p(ask + 0.6, 0.2) * (1 - p(enabled + 0.05, 0.2)),
        pointer(110 - 149 * go, 128 - 87 * go - 10 * sin(PI * go), 0.79 - 0.12 * sin(PI * p(enabled - 0.5, 0.25))),
      )
      s += fade(plateIn * (1 - plateOut), g(657, 213 + 14 * (1 - plateIn), plate, 1))
    }
    if (has) {
      const glow = sin(PI * p(enabled, 0.8))
      if (glow > 0)
        s += g(
          x + charm[0] * big,
          y + charm[1] * big,
          cir(0, 0, 34, "#ffdb6655") + burst(0, 0, 1.08, "#fff7ba", 10),
          glow,
        )
      // The ribbon unfurls out of the coin once it has landed.
      const unfurl = 290 * io(enabled + 1.45, 0.35)
      if (unfurl)
        s += `<clipPath id="unfurl"><rect x="${n(324 - unfurl)}" y="20" width="${n(unfurl)}" height="90"/></clipPath><g clip-path="url(#unfurl)">${ribbon(61, 32, 231, 60, names[i], green)}</g>`
      if (dock) s += coin(824 - 544 * dock, 247 - 170 * dock - 40 * sin(PI * dock), 1.5 - 0.5 * dock, 1)
    }
    if (t > result) s += press(899, 337, seal(0, 0, 1.07), result + sealDelay)
    const stage = captionStarts.findLastIndex((at) => t >= at)
    const caption = (k, shown = 1) =>
      r(0, 411, 1000, 89, k === 3 || k === 6 ? green : k === 1 ? rust : ink) +
      fade(shown, L(500, 469, captions[i][k], 40, light))
    // A new caption opens from the middle over the last one, so two lines never mix.
    const wipe = out(captionStarts[stage], 0.4)
    const half = 500 * wipe
    if (wipe < 1)
      s +=
        (stage ? caption(stage - 1) : r(0, 411, 1000, 89, ink)) +
        `<clipPath id="caption"><rect x="${n(500 - half)}" y="411" width="${n(2 * half)}" height="89"/></clipPath>` +
        `<g clip-path="url(#caption)">${caption(stage, p(captionStarts[stage] + 0.08, 0.2))}</g>` +
        r(500 - half - 3, 411, 3, 89, brassColor) +
        r(500 + half, 411, 3, 89, brassColor)
    else s += caption(stage)
    s += r(0, 416, 1000, 2, brassColor) + r(0, 491, 1000, 2, brassColor)
    for (const u of [32, 968]) s += g(u, 455, d("M-9 0L0 -14L9 0L0 14Z", brassColor))
    s += r(0, 0, 1000, 500, "url(#grain)")
  }
  let camera
  if (map) {
    const path = tracks[v],
      z = 1.025 + 0.09 * u
    const [a, b] = walks[v](u)
    const [tx, ty] = path.at(-1),
      ex = cl(tx / 1000 + 0.11 * (tx > 550 ? 1 : -1)),
      ey = cl(ty / 500)
    const ox = -(z - 1) * 1000 * ex,
      oy = -(z - 1) * 500 * ey
    const screen = (x, y, shape, scale = 1, angle = 0) => g(ox + x * z, oy + y * z, shape, scale, angle)
    const gold = "#ffda53",
      shadow = "#251814",
      white = "#fff4da"
    camera = { id: v, x: n(ox), y: n(oy), scale: n(1000 * z) / 1000 }
    s = ""
    const road = path.map(([x, y], k) => (k ? "L" : "M") + n(x) + " " + n(y)).join("")
    const route = stroke(road, "#3520129c", 6) + stroke(road, "#ffda70", 3.7)
    s += '<g transform="translate(' + n(ox) + " " + n(oy) + ") scale(" + n(1000 * z) / 1000 + ')">' + route + "</g>"
    const unknown =
      d(
        "M-13 -10Q-12 -26 3 -25Q18 -24 16 -11Q16 -4 6 2L4 8H-5V0Q-5 -4 4 -9Q10 -16 2 -17Q-3 -17 -4 -9Z",
        white,
        shadow,
        2.6,
      ) +
      cir(0, 17, 6, shadow) +
      cir(0, 17, 4.2, white)
    const post =
      stroke("M0 -20V19M-13 19H13M-17 -11H16L23 -5L17 1H-17Z", shadow, 8) +
      stroke("M0 -20V19M-13 19H13M-17 -11H16L23 -5L17 1H-17Z", "#84dc9b", 4)
    const village = d("M-19 15V-4L0 -19L19 -4V15H6V1H-6V15ZM-25 -5L0 -26L25 -5L21 0L0 -17L-21 0Z", white, shadow, 2.5)
    const boat = d("M-21 8H21L13 17H-12ZM-1 3V-19L-16 3ZM4 -15L17 3H4Z", white, shadow, 2.5)
    const spots = [
      [
        [206, 98],
        [645, 397],
        [881, 281],
        [481, 113],
        [326, 391],
      ],
      [
        [291, 367],
        [632, 96],
        [182, 226],
        [536, 322],
        [886, 207],
      ],
      [
        [134, 224],
        [871, 59],
        [625, 360],
        [391, 142],
        [875, 326],
      ],
      [
        [368, 96],
        [736, 202],
        [118, 407],
        [895, 97],
        [478, 392],
      ],
      [
        [440, 80],
        [724, 386],
        [204, 98],
        [515, 454],
        [867, 112],
      ],
    ][v]
    for (let k = 0; k < spots.length; k++) {
      const [cx, cy] = spots[k],
        fade = cl((Math.hypot(cx - a, cy - b + 48) - 75) / 45)
      if (fade > 0)
        s +=
          '<g opacity="' +
          n(fade) +
          '">' +
          screen(cx, cy, [unknown, post, unknown, v === 3 ? village : boat, village][k], 0.9) +
          "</g>"
    }
    const marker = d("M-13 -54L13 -54L7 -18H-7Z", gold, shadow, 4) + cir(0, -6, 9, shadow) + cir(0, -6, 6, gold)
    s += screen(tx, ty - 5, marker, 1.23)
    const word = label(0, 0, names[i], 37, white)
    const outln = word.replace("<g ", '<g stroke="#221811" stroke-width="295" stroke-linejoin="round" ')
    s += screen(tx, ty + 59, outln + word)
    const dir = path.at(-1)[0] > path[0][0] ? 1 : -1
    const lift = pace * (1 - Math.cos(2 * gait)) * 1.4
    s += g(ox + a * z, oy + b * z - 2 - lift, guy, 0.44 * dir, dir * 1.4 * sin(gait) * pace, 0.44)
  }
  return {
    camera,
    svg: `<svg viewBox="${closeUp ? "7 80 340 330" : "0 0 1000 500"}" width="1000" height="500" xmlns="http://www.w3.org/2000/svg">${s}</svg>`,
  }
}
