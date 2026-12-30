// The fog behind each tab and the cloud behind sheets: marbled noise in the tab's colour, drawn once at start-up, small,
// and stretched over the screen (.fog and .sheet in styles/index.css).

import { clamp, lerp, rnd } from './engine'

function fog([r, g1, b]: [number, number, number], cx = 0.5, cy = 0.3, reach = 1): string {
  const W = 130
  const H = 282
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')!
  const d = g.createImageData(W, H)
  // smooth noise, seeded by the colour so no two fogs are alike
  const v = (x: number, y: number) => {
    const i = Math.floor(x)
    const j = Math.floor(y)
    const f = x - i
    const h = y - j
    const a = f * f * (3 - 2 * f)
    const bb = h * h * (3 - 2 * h)
    const q = (m: number, n: number) => rnd(m * 57 + n * 131.3 + 0.7 + r)
    return lerp(lerp(q(i, j), q(i + 1, j), a), lerp(q(i, j + 1), q(i + 1, j + 1), a), bb)
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const u = x / 30
      const w = y / 30
      // the noise pulled about by more of itself, which is what marbles it
      const wx = u + 1.6 * v(u * 1.3 + 9, w * 1.3)
      const wy = w + 1.6 * v(u * 1.3, w * 1.3 + 4)
      const n = 0.52 * v(wx, wy) + 0.28 * v(wx * 2.1, wy * 2.1) + 0.14 * v(wx * 4.3, wy * 4.3) + 0.06 * v(wx * 9, wy * 9)
      // brightest at its middle, gone toward the edges
      const q = Math.hypot((x - W * cx) / W, ((y - H * cy) / H) * 1.25)
      const k = clamp(1.02 - q * (1.05 / reach)) * (0.5 + n * 0.85)
      const o = (y * W + x) * 4
      // a little dither, so the fade doesn't band
      const dither = (rnd(x * 13.7 + y * 71.3) - 0.5) * 1.6
      d.data[o] = 2 + r * k * k + dither
      d.data[o + 1] = 2 + g1 * k * k + dither
      d.data[o + 2] = 7 + b * k * k + dither
      d.data[o + 3] = 255
    }
  g.putImageData(d, 0, 0)
  return `url(${c.toDataURL('image/png')})`
}

/** Draws every fog and hands them to the stylesheet. Once, before the first screen. */
export function makeFogs() {
  const root = document.documentElement.style
  root.setProperty('--fog-today', fog([16, 30, 112], 0.5, 0.25))
  root.setProperty('--fog-run', fog([6, 66, 92], 0.5, 0.27))
  root.setProperty('--fog-football', fog([8, 78, 46], 0.5, 0.2))
  root.setProperty('--fog-lift', fog([50, 32, 118], 0.5, 0.22))
  root.setProperty('--fog-body', fog([100, 20, 58], 0.5, 0.24))
  root.setProperty('--cloud', fog([58, 38, 132], 0.5, 0, 1.2))
}
