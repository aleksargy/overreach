// The app's mark, drawn in a browser: a pitch seen from above as one line of light that doesn't close, its halfway
// line and centre circle faint inside, and a ball of green light where the line opens. `scripts/icons.mjs` loads this
// into a page and calls `mark(canvas, n, k, zoom)` for each icon: n is the icon's size in the px it's designed at,
// k how many real pixels each of those is, and zoom shrinks the mark inside its tile (the maskable icon).
;(() => {
  'use strict'
  const TAU = Math.PI * 2
  const PI = Math.PI
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
  const lerp = (a, b, t) => a + (b - a) * t
  const sm = (t) => ((t = clamp(t)), t * t * (3 - 2 * t))
  const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
  const rgba = (c, a) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${Math.round(clamp(a) * 1e4) / 1e4})`
  // a colour from a list of [where, colour]
  const ramp = (S, x) => {
    if (x <= S[0][0]) return S[0][1]
    for (let i = 1; i < S.length; i++) if (x <= S[i][0]) return mix(S[i - 1][1], S[i][1], (x - S[i - 1][0]) / (S[i][0] - S[i - 1][0]))
    return S[S.length - 1][1]
  }

  // The mark in a 512 box. The touchline's centre line is a rounded box: the stroke starts on the top line, runs right
  // and all the way round, and stops as it turns into the top left corner. The ball sits on the top line in that opening.
  const M = { l: 72, r: 440, t: 152, b: 362, R: 66, cx: 256, cy: 257, bx: 146, by: 152 }
  // the line as points a step apart, from `sx` on the top line to `end` degrees into the last corner
  function loop(step, sx, end) {
    const { l, r, t, b, R } = M
    const p = []
    const line = (x0, y0, x1, y1) => {
      const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / step))
      for (let i = 0; i < n; i++) p.push([lerp(x0, x1, i / n), lerp(y0, y1, i / n)])
    }
    const arc = (cx, cy, a0, a1) => {
      const n = Math.max(1, Math.round(((a1 - a0) * R) / step))
      for (let i = 0; i < n; i++) {
        const a = lerp(a0, a1, i / n)
        p.push([cx + R * Math.cos(a), cy + R * Math.sin(a)])
      }
    }
    line(sx, t, r - R, t)
    arc(r - R, t + R, -PI / 2, 0)
    line(r, t + R, r, b - R)
    arc(r - R, b - R, 0, PI / 2)
    line(r - R, b, l + R, b)
    arc(l + R, b - R, PI / 2, PI)
    line(l, b - R, l, t + R)
    const e = PI + (end * PI) / 180
    if (end > 0) arc(l + R, t + R, PI, e)
    p.push([l + R + R * Math.cos(e), t + R + R * Math.sin(e)])
    return p
  }
  // the stroke itself as a few lines and arcs: a long path stroked see-through shows beads where WebKit joins its pieces
  function strokePath(g, V) {
    const { l, r, t, b, R } = M
    g.beginPath()
    g.moveTo(V.sx, t)
    g.arcTo(r, t, r, b, R)
    g.arcTo(r, b, l, b, R)
    g.arcTo(l, b, l, t, R)
    g.lineTo(l, t + R)
    if (V.end > 0) g.arc(l + R, t + R, R, PI, PI + (V.end * PI) / 180)
  }
  // how far a place is from a line
  function near(p, x, y) {
    let best = 1e12
    for (let i = 1; i < p.length; i++) {
      const ax = p[i - 1][0]
      const ay = p[i - 1][1]
      const dx = p[i][0] - ax
      const dy = p[i][1] - ay
      const l2 = dx * dx + dy * dy
      const t = l2 ? clamp(((x - ax) * dx + (y - ay) * dy) / l2) : 0
      const ex = x - ax - dx * t
      const ey = y - ay - dy * t
      const d = ex * ex + ey * ey
      if (d < best) best = d
    }
    return Math.sqrt(best)
  }

  // a ball of light with an edge: white hot in the middle, green to its rim at 0.36 of the sprite, then its halo
  function ball() {
    const n = 256
    const c = document.createElement('canvas')
    c.width = c.height = n * 2
    const g = c.getContext('2d')
    const r = g.createRadialGradient(n, n, 0, n, n, n)
    const stops = [
      [0, 'rgba(255,255,255,1)'],
      [0.1, 'rgba(255,255,255,1)'],
      [0.21, 'rgba(206,255,226,1)'],
      [0.315, 'rgba(72,234,142,1)'],
      [0.35, 'rgba(44,212,118,.96)'],
      [0.385, 'rgba(40,206,116,.46)'],
      [0.5, 'rgba(40,206,116,.2)'],
      [0.72, 'rgba(40,206,116,.06)'],
      [1, 'rgba(40,206,116,0)'],
    ]
    for (const [o, col] of stops) r.addColorStop(o, col)
    g.fillStyle = r
    g.fillRect(0, 0, n * 2, n * 2)
    return c
  }

  // the fog: noise pulled about by more of itself
  const rnd = (i) => {
    const x = Math.sin(i * 127.1 + 11.7) * 43758.5453
    return x - Math.floor(x)
  }
  const vn = (x, y, s) => {
    const i = Math.floor(x)
    const j = Math.floor(y)
    const f = x - i
    const h = y - j
    const a = f * f * (3 - 2 * f)
    const b = h * h * (3 - 2 * h)
    const q = (m, n) => rnd(m * 57 + n * 131.3 + 0.7 + s)
    return lerp(lerp(q(i, j), q(i + 1, j), a), lerp(q(i, j + 1), q(i + 1, j + 1), a), b)
  }
  const marble = (u, w, s) => {
    const wx = u + 1.6 * vn(u * 1.3 + 9, w * 1.3, s)
    const wy = w + 1.6 * vn(u * 1.3, w * 1.3 + 4, s)
    return 0.52 * vn(wx, wy, s) + 0.28 * vn(wx * 2.1, wy * 2.1, s) + 0.14 * vn(wx * 4.3, wy * 4.3, s) + 0.06 * vn(wx * 9, wy * 9, s)
  }
  // f(x, y, out) gives the light at a place (red, green, blue, up to 255). It's worked out on a coarse grid, then every
  // pixel takes its share, its strength dithered so nothing bands, on a clear canvas so nothing but light is there.
  function lightInto(cv, w, h, k, f, cell) {
    const W = Math.ceil(w / cell) + 1
    const H = Math.ceil(h / cell) + 1
    const A = new Float32Array(W * H * 3)
    const o = [0, 0, 0, 0]
    for (let j = 0; j < H; j++)
      for (let i = 0; i < W; i++) {
        o[0] = o[1] = o[2] = 0
        f(i * cell, j * cell, o)
        const q = (j * W + i) * 3
        A[q] = o[0]
        A[q + 1] = o[1]
        A[q + 2] = o[2]
      }
    const fw = Math.max(1, Math.round(w * k))
    const fh = Math.max(1, Math.round(h * k))
    cv.width = fw
    cv.height = fh
    const g = cv.getContext('2d')
    const id = g.createImageData(fw, fh)
    const p = id.data
    const row = W * 3
    let z = 90121
    for (let y = 0; y < fh; y++) {
      const gy = Math.max(0, (y + 0.5) / k / cell)
      const y0 = Math.min(H - 2, gy | 0)
      const ty = Math.min(1, gy - y0)
      for (let x = 0; x < fw; x++) {
        const gx = Math.max(0, (x + 0.5) / k / cell)
        const x0 = Math.min(W - 2, gx | 0)
        const tx = Math.min(1, gx - x0)
        const q = (y0 * W + x0) * 3
        const a = (1 - tx) * (1 - ty)
        const b = tx * (1 - ty)
        const c = (1 - tx) * ty
        const d = tx * ty
        const R = A[q] * a + A[q + 3] * b + A[q + row] * c + A[q + row + 3] * d
        const G = A[q + 1] * a + A[q + 4] * b + A[q + row + 1] * c + A[q + row + 4] * d
        const B = A[q + 2] * a + A[q + 5] * b + A[q + row + 2] * c + A[q + row + 5] * d
        const m = Math.max(R, G, B)
        if (m <= 0) continue
        z = (z * 1664525 + 1013904223) | 0
        const al = Math.floor(Math.min(255, m) + ((z >>> 8) & 1023) / 1024)
        if (!al) continue
        const e = (y * fw + x) * 4
        p[e] = (R / m) * 255
        p[e + 1] = (G / m) * 255
        p[e + 2] = (B / m) * 255
        p[e + 3] = al
      }
    }
    g.putImageData(id, 0, 0)
  }

  // How each size draws it. The small ones get a thicker tube, a bigger ball, a wider opening and fewer lines inside.
  const LOOK = [
    [120, { zoom: 1.04, W: 24, sx: 226, end: 22, br: 30, lw: 5.5, la: 0.62, circle: true, bloom: 0.9, fog: 0.7 }],
    [45, { zoom: 1.06, W: 30, sx: 232, end: 14, br: 33, lw: 8, la: 0.6, circle: true, bloom: 0.75, fog: 0.7 }],
    [0, { zoom: 1.08, W: 40, sx: 252, end: 0, br: 38, lw: 13, la: 0.5, circle: false, bloom: 0.55, fog: 0.7 }],
  ]
  // across the tube, from its edge (1) to its middle
  const TUBE = [
    [0.3, [255, 255, 255]],
    [0.52, [238, 246, 255]],
    [0.8, [168, 206, 255]],
    [1, [100, 156, 255]],
  ]

  window.mark = (cv, n, k = 1, zoom = 1) => {
    const look = LOOK.find(([from]) => n >= from)[1]
    const s = (n / 512) * look.zoom * zoom
    const V = { ...look, n, s, ox: n / 2 - M.cx * s, oy: n / 2 - M.cy * s }
    const far = loop(14, V.sx, V.end)
    const W = V.W
    // the fog, and the light the tube throws: close round it strong and soon gone, further out faint and far-reaching,
    // catching the fog; and the ball's green
    const fogScale = 150 / n
    const field = (x, y, out) => {
      const fn = marble((x / 90) * fogScale + 3, (y / 90) * fogScale, 3)
      const q = Math.hypot(x - 0.5 * n, (y - 0.48 * n) * 1.15) / (0.8 * n)
      const fk = clamp(1.02 - q) * (0.5 + 0.85 * fn)
      const fa = fk * fk * V.fog
      out[0] = 26 * fa
      out[1] = 46 * fa
      out[2] = 124 * fa
      const mx = (x - V.ox) / V.s
      const my = (y - V.oy) / V.s
      const d = Math.max(0, near(far, mx, my) - W / 2)
      const mn = marble(x / (120 * V.s) + 31, y / (120 * V.s) + 7, 5)
      const t = 0.58 * Math.exp(-d / (0.42 * W)) * V.bloom
      const tc = clamp(Math.log(d / 0.3 + 1) / 5.5)
      const a = 0.2 * Math.exp(-d / (1.7 * W)) * V.bloom
      const b = 0.16 * mn * Math.exp(-d / (5 * W)) * V.bloom
      const gq = 0.2 * Math.exp(-Math.max(0, Math.hypot(mx - M.bx, my - M.by) - V.br) / (1.5 * V.br))
      out[0] += lerp(156, 84, tc) * t + 84 * a + 120 * b + 36 * gq
      out[1] += lerp(198, 132, tc) * t + 128 * a + 160 * b + 205 * gq
      out[2] += 255 * t + 255 * a + 255 * b + 118 * gq
    }
    const g = cv.getContext('2d')
    cv.width = cv.height = Math.round(n * k)
    g.fillStyle = '#020207'
    g.fillRect(0, 0, cv.width, cv.height)
    const light = document.createElement('canvas')
    lightInto(light, n, n, k, field, n > 100 ? 1.5 : n > 40 ? 0.75 : 0.5)
    g.drawImage(light, 0, 0)

    g.setTransform(k * V.s, 0, 0, k * V.s, k * V.ox, k * V.oy)
    // the halfway line and the centre circle: thin and dim
    g.lineCap = 'butt'
    g.beginPath()
    g.moveTo(M.cx, M.t + W / 2 - 1)
    g.lineTo(M.cx, M.b - W / 2 + 1)
    if (V.circle) {
      g.moveTo(M.cx + 38, M.cy)
      g.arc(M.cx, M.cy, 38, 0, TAU)
    }
    g.globalCompositeOperation = 'lighter'
    g.strokeStyle = rgba([90, 130, 255], 0.03)
    for (let j = 0; j < 6; j++) {
      g.lineWidth = V.lw * (1.5 + j * 0.7)
      g.stroke()
    }
    g.globalCompositeOperation = 'source-over'
    g.strokeStyle = rgba([132, 160, 232], V.la)
    g.lineWidth = V.lw
    g.stroke()
    // the tube: white in the middle, blue at its edge
    strokePath(g, V)
    g.lineCap = g.lineJoin = 'round'
    for (let j = 0; j < 14; j++) {
      const f = 1 - (0.7 * j) / 13
      g.lineWidth = W * f
      g.strokeStyle = rgba(ramp(TUBE, f), 1)
      g.stroke()
    }
    // the ball
    const r = V.br / 0.36
    g.drawImage(ball(), M.bx - r, M.by - r, r * 2, r * 2)
    g.setTransform(1, 0, 0, 1, 0, 0)
  }

  // the same, with the corners rounded off, for a browser tab
  window.rounded = (cv, share = 116 / 512) => {
    const g = cv.getContext('2d')
    const n = cv.width
    g.globalCompositeOperation = 'destination-in'
    g.beginPath()
    g.roundRect(0, 0, n, n, n * share)
    g.fill()
    g.globalCompositeOperation = 'source-over'
  }
})()
