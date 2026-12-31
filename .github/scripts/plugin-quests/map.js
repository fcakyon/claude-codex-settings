const makeCanvas = (w, h) => {
  const c = document.createElement("canvas")
  c.width = w
  c.height = h
  return c
}
const cache = []
function world(v) {
  return (cache[v] ??= terrain(v, makeCanvas, 1150))
}
const itineraries = [
  [
    [125, 199],
    [189, 228],
    [250, 204],
    [312, 263],
    [404, 247],
    [457, 310],
    [548, 333],
    [596, 281],
    [640, 265],
    [705, 177],
    [805, 168],
  ],
  [
    [805, 314],
    [745, 350],
    [655, 400],
    [500, 407],
    [390, 365],
    [312, 296],
    [286, 205],
    [346, 142],
    [444, 115],
    [505, 157],
    [518, 226],
  ],
  [
    [146, 368],
    [190, 326],
    [240, 329],
    [310, 263],
    [371, 290],
    [470, 319],
    [547, 246],
    [598, 208],
    [660, 207],
    [703, 134],
    [799, 124],
  ],
  [
    [172, 122],
    [274, 151],
    [280, 233],
    [331, 297],
    [419, 270],
    [468, 197],
    [555, 168],
    [609, 227],
    [598, 314],
    [654, 366],
    [794, 327],
  ],
  [
    [795, 208],
    [706, 240],
    [654, 302],
    [591, 303],
    [543, 268],
    [495, 268],
    [420, 229],
    [381, 248],
    [296, 264],
    [262, 330],
    [186, 335],
  ],
]
function trail(points) {
  const out = []
  for (let j = 0; j < points.length - 1; j++) {
    const a = points[Math.max(j - 1, 0)],
      b = points[j],
      c = points[j + 1],
      d = points[Math.min(j + 2, points.length - 1)]
    for (let k = 0; k < 12; k++) {
      const t = k / 12
      out.push(
        [0, 1].map(
          (v) =>
            b[v] +
            0.5 *
              t *
              (c[v] - a[v] + t * (2 * a[v] - 5 * b[v] + 4 * c[v] - d[v] + t * (3 * (b[v] - c[v]) + d[v] - a[v]))) +
            Math.sin(k * 1.38 + j + v) * 1.2 * Math.sin(Math.PI * t),
        ),
      )
    }
  }
  return out.concat([points.at(-1)])
}
const tracks = itineraries.map(trail)
const walks = tracks.map((path) => {
  let pts = path
  for (let pass = 0; pass < 4; pass++)
    pts = pts.map((pt, j) =>
      j === 0 || j === pts.length - 1 ? pt : pt.map((v, k) => (pts[j - 1][k] + 2 * v + pts[j + 1][k]) / 4),
    )
  let length = 0
  const lengths = pts.map(([x, y], i) => (i ? (length += Math.hypot(x - pts[i - 1][0], y - pts[i - 1][1])) : 0))
  const end = pts.at(-1)
  const stop = pts.findLastIndex(([x, y]) => Math.hypot(x - end[0], y - end[1]) > 70)
  return (u) => {
    const dist = u * lengths[stop]
    const j = Math.max(
      1,
      lengths.findIndex((v) => v >= dist),
    )
    const mix = (dist - lengths[j - 1]) / (lengths[j] - lengths[j - 1])
    return pts[j - 1].map((v, k) => v + mix * (pts[j][k] - v))
  }
})

function terrain(id, create, W = 1200) {
  const H = W / 2,
    C = create(W, H),
    ctx = C.getContext("2d"),
    s = W / 1000,
    abs = Math.abs,
    cos = Math.cos,
    sin = Math.sin,
    min = Math.min,
    max = Math.max
  let state = 12351 + 87419 * id
  function rnd() {
    state = (1664525 * state + 1013904223) >>> 0
    return state / 4294967296
  }
  const lut = Float32Array.from({ length: 65536 }, () => rnd() - 0.5)
  function noise(x, y) {
    const ix = Math.floor(x),
      iy = Math.floor(y),
      j = (ix + iy * 251) & 65535
    let a = x - ix,
      b = y - iy
    a = a * a * (3 - 2 * a)
    b = b * b * (3 - 2 * b)
    return (
      (lut[j] * (1 - a) + lut[(j + 1) & 65535] * a) * (1 - b) +
      (lut[(j + 251) & 65535] * (1 - a) + lut[(j + 252) & 65535] * a) * b
    )
  }
  function fb(x, y) {
    return (
      noise(x, y) +
      0.55 * noise(2.02 * x, 2.02 * y) +
      0.31 * noise(4.06 * x, 4.06 * y) +
      0.18 * noise(8 * x, 8 * y) +
      0.105 * noise(16 * x, 16 * y) +
      0.064 * noise(32 * x, 32 * y)
    )
  }
  const route = tracks[id]
  const line = (points, col, w) => {
    ctx.strokeStyle = col
    ctx.lineWidth = w
    ctx.beginPath()
    points.forEach(([x, y]) => ctx.lineTo(x, y))
    ctx.stroke()
  }
  ctx.scale(s, s)
  ctx.lineJoin = ctx.lineCap = "round"
  line(route, "white", 26)
  const mask = ctx.getImageData(0, 0, W, H).data
  const height = new Float32Array(W * H),
    woods = new Float32Array(W * H),
    depth = new Float32Array(W * H)
  const img = ctx.createImageData(W, H),
    rgb = img.data
  for (let j = 0, l = 0; j < H; j++)
    for (let k = 0; k < W; k++, l++) {
      const x = k / s,
        y = j / s,
        a = fb(x * 0.009, y * 0.009),
        b = fb(x * 0.023 + 61, y * 0.023),
        grain = noise(x * 0.87, y * 0.87),
        u = x + a * 36 + b * 12,
        v = y + fb(y * 0.012, x * 0.012 + 66) * 32
      let h,
        ridge = 0
      if (id === 0)
        h = min(
          abs(u - 448 - 56 * sin(v * 0.016)) - 22,
          v < 285 ? abs(u - 789 + v * 1.34) - 15 : 180,
          490 - v + 50 * sin(u * 0.01),
          u - 30 - 27 * cos(v * 0.03),
        )
      if (id === 1) {
        const dist = Math.sqrt(((u - 519) * 0.8) ** 2 + (v - 237) ** 2)
        h = max(dist - 142, 47 - dist)
        ridge = max(0, 1 - abs(dist - 192) / 61)
      }
      if (id === 2) {
        h = -240
        for (const [X, Y, R] of [
          [53, 412, 207],
          [335, 266, 82],
          [474, 319, 58],
          [597, 192, 78],
          [807, 60, 187],
          [892, 433, 75],
          [244, 37, 68],
        ])
          h = max(h, R - Math.sqrt((u - X) ** 2 + (v - Y) ** 2))
      }
      if (id === 3) {
        h = min(125, v + 48 + 32 * cos(x * 0.02), u - 43 - 28 * cos(y * 0.03), 1000 - u - 64)
        ridge = max(0, 1 - abs(u - 395 - 76 * sin(v * 0.014)) / 138, 1 - abs(u - 743 + 66 * sin(v * 0.013)) / 121)
      }
      if (id === 4)
        h = min(
          abs(u - 318 - 45 * sin(v * 0.022)) - 18,
          abs(u - 661 - 89 * sin(v * 0.016)) - 17,
          abs(u - 482 - 75 * sin(v * 0.018)) - 21,
          413 - v + 64 * sin(u * 0.023),
          v - 60 + 64 * cos(u * 0.02),
        )
      h += b * (id === 4 ? 48 : 22) + grain * 2.9
      if (mask[l * 4 + 3] && id === 1) h = max(h, 8)
      const cliff = 1 - abs(fb(u * 0.013 + 7, v * 0.013)) * 1.75
      depth[l] = h
      height[l] =
        h > 0 ? min(1, h / 16) * (5 + 9 * a + 3 * b + max(0.06, ridge) * max(0, cliff) ** 2 * 75) + grain * 0.54 : 0
      woods[l] = 0.45 * a + fb(x * 0.013 + 17, y * 0.013 + 5) + grain * 0.22 - ridge * 0.16
    }
  for (let l = 0; l < W * H; l++) {
    const x = l % W,
      y = (l / W) | 0,
      h = depth[l],
      z = height[l],
      a = woods[l],
      grain = (rnd() + rnd() - 1) * 31
    let R, G, B
    if (h <= 0) {
      const shallow = Math.exp(h / 17),
        mist = fb((x / W) * 7 + 4, (y / W) * 8) * 27,
        sh = shallow * 54 + mist + grain * 0.35 + (y % 3 === 0 ? 2 : 0)
      R = 48 + sh
      G = 79 + sh
      B = 81 + sh * 0.82
      if (h > -1.5) {
        R = 182
        G = 169
        B = 130
      }
    } else {
      const shade = ((height[l + W + 1] || z) - (height[l - W - 1] || z)) * s * 11
      const lit = max(-69, min(72, shade)) + grain + noise(x * 0.07, y * 0.07) * 21
      const rock = min(1, max(0, (z - 13) / 20)),
        green = min(0.98, max(0, (a + 0.07) * 2.1)),
        edge = h < 2.5 ? -40 : 0
      R = 161 + lit + edge - 68 * green - 25 * rock
      G = 113 + lit + edge - 28 * green - 5 * rock
      B = 69 + lit * 0.84 + edge - 21 * green + 27 * rock
      if (z > 39) {
        R += 32
        G += 42
        B += 48
      }
    }
    rgb.set([max(0, R), max(0, G), max(0, B), 255], 4 * l)
  }
  ctx.putImageData(img, 0, 0)
  function disk(x, y, r, c) {
    ctx.fillStyle = c
    ctx.beginPath()
    ctx.arc(x, y, r, 0, 6.283)
    ctx.fill()
  }
  const sample = (x, y) => Math.min(W * H - 1, Math.max(0, Math.floor(y * s) * W + Math.floor(x * s)))
  for (let j = 0; j < 43500; j++) {
    const x = rnd() * 1000,
      y = rnd() * 500,
      l = sample(x, y)
    if (depth[l] < 3 || height[l] > 26 || mask[4 * l + 3] || woods[l] < 0.04 + rnd() * 0.32) continue
    const r = 0.75 + rnd() * 2.3
    disk(x + 1, y + 1, r * 1.32, "#17191380")
    disk(x, y, r, rnd() > 0.6 ? "#393a1f" : "#333921")
    disk(x - r * 0.22, y - r * 0.37, r * 0.72, ["#5d602e", "#444923", "#696231", "#565628"][j % 4])
  }
  const roads = []
  for (let j = 0; j < 18; j++) {
    let [x, y] = route[(13 * j + 7) % 119],
      angle = (j % 2 ? 1 : -1) * (1 + rnd()),
      points = [[x, y]]
    for (let k = 0; k < 74; k++) {
      angle = angle * 0.87 + 0.13 * (j % 2 ? 1 : -1) * 1.2 + noise(x * 0.021, y * 0.021) * 0.38 + (rnd() - 0.5) * 0.33
      x += cos(angle) * 5
      y += sin(angle) * 5
      if (x < 0 || x > 1000 || y < 0 || y > 500 || depth[sample(x, y)] < 1) break
      points.push([x, y])
    }
    if (points.length > 4) roads.push(points)
  }
  for (const road of [...roads, route]) {
    const main = road === route
    line(road, "#44261285", main ? 7 : 3.6)
    line(road, main ? "#e6bd83" : "#cea174", main ? 4.8 : 1.8)
  }
  for (const [x, y] of route.filter((p, k) => k % 30 === 0)) {
    if (depth[sample(x, y)] < -1) continue
    for (let n = 0; n < 24; n++) {
      const tx = x + (rnd() - 0.5) * 56,
        ty = y + (rnd() - 0.5) * 43
      if (depth[sample(tx, ty)] < 2) continue
      ctx.save()
      ctx.translate(tx, ty)
      ctx.rotate(Math.floor(rnd() * 3) * 1.55 + 0.22)
      ctx.fillStyle = "#3b271d"
      ctx.fillRect(-5, -3, 11, 7)
      ctx.fillStyle = n % 3 ? "#98452a" : "#854029"
      ctx.fillRect(-5, -4, 10, 6)
      ctx.fillStyle = "#e38b59"
      ctx.fillRect(-5, -4, 10, 2)
      ctx.restore()
    }
  }
  for (let j = 1; j < route.length - 1; j++) {
    const [x, y] = route[j]
    if (depth[sample(x, y)] > 1) continue
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(Math.atan2(route[j + 1][1] - y, route[j + 1][0] - x))
    ctx.fillStyle = "#492e1e"
    ctx.fillRect(-5, -7, 10, 14)
    ctx.fillStyle = "#bc8954"
    ctx.fillRect(-4, -6, 7, 12)
    ctx.restore()
  }
  const grad = ctx.createRadialGradient(500, 245, 125, 500, 245, 560)
  grad.addColorStop(0, "#26180900")
  grad.addColorStop(1, "#170f066e")
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 1000, 500)
  return C
}
