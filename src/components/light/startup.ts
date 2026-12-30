// The start-up: a field of glass towers, lights going round above them, then a dive between the towers into the dark
// the app comes up out of. It's over in two seconds, and it's only a scene: no tower stands for anything.

import { INK, clamp, inOut, lerp, orb, out3, path, rnd, type OrbName, type Pt } from './engine'

const { cos, sin, max, min, hypot } = Math

/** how long it runs (s) */
export const BOOT_S = 1.95

/** Draws the start-up `t` seconds in, on a canvas of w × h layout pixels. */
export function bootScene(g: CanvasRenderingContext2D, t: number, w: number, h: number) {
  const sc = max(w / 390, h / 844)
  g.save()
  g.fillStyle = INK.page
  g.fillRect(0, 0, w, h)
  g.translate((w - 390 * sc) / 2, (h - 844 * sc) / 2)
  g.scale(sc, sc)
  const N = 14
  const M = 13
  const dive = inOut((t - 1.15) / 0.7)
  const H = lerp(7.4, 3.75, dive)
  const rot = 0.35 + t * 0.16
  const c = cos(rot)
  const s = sin(rot)
  const F = 430
  const cx = 195
  const cy = 410
  const f = g.createRadialGradient(cx, cy, 0, cx, cy, 330)
  f.addColorStop(0, 'rgba(50,70,235,.85)')
  f.addColorStop(0.4, 'rgba(34,40,150,.5)')
  f.addColorStop(1, 'rgba(4,5,20,0)')
  g.fillStyle = f
  g.fillRect(-200, -200, 790, 1244)
  const P = (x: number, z: number, hh: number): Pt => {
    const k = F / (H - hh)
    return [cx + (x * c - z * s) * k, cy + (x * s + z * c) * k]
  }
  const all: [number, number, number, number][] = []
  for (let i = 0; i < N; i++)
    for (let j = 0; j < M; j++) {
      const q = i * M + j
      const trained = rnd(q) > 0.24
      const x = (i - (N - 1) / 2) * 0.62
      const z = (j - (M - 1) / 2) * 0.62
      const r = hypot(x, z)
      all.push([x, z, (trained ? 0.5 + rnd(q + 400) * 2.6 : 0.06) * out3((t - r * 0.05) / 0.55), r])
    }
  all.sort((a, b) => b[3] - a[3])
  const wd = 0.245
  const b: Pt[] = [
    [-wd, -wd],
    [wd, -wd],
    [wd, wd],
    [-wd, wd],
  ]
  for (const [x, z, hh, r] of all) {
    const lo = b.map(([u, v]) => P(x + u, z + v, 0))
    const hi = b.map(([u, v]) => P(x + u, z + v, min(hh, H - 0.5)))
    const fade = clamp(1.3 - r / 4.6)
    for (let k = 0; k < 4; k++) {
      const k2 = (k + 1) % 4
      const nx = (b[k][0] + b[k2][0]) / 2
      const nz = (b[k][1] + b[k2][1]) / 2
      if (nx * (x + nx) + nz * (z + nz) > 0) continue
      path(g, [lo[k], lo[k2], hi[k2], hi[k]])
      const m = g.createLinearGradient((lo[k][0] + lo[k2][0]) / 2, (lo[k][1] + lo[k2][1]) / 2, (hi[k][0] + hi[k2][0]) / 2, (hi[k][1] + hi[k2][1]) / 2)
      const lum = nx < 0 ? 1 : 0.72
      m.addColorStop(0, `rgba(26,30,96,${0.25 * fade})`)
      m.addColorStop(1, `rgba(${118 * lum},${128 * lum},${186 * lum},${fade})`)
      g.fillStyle = m
      g.fill()
    }
    path(g, hi)
    const L = 0.55 + 0.45 * (hh / 3.2)
    g.fillStyle = `rgba(${176 * L},${186 * L},${222 * L},${fade})`
    g.fill()
  }
  g.globalCompositeOperation = 'lighter'
  const lights: [OrbName, number, number][] = [
    ['blue', 0.2, 2.1],
    ['rose', 2.4, 2.8],
    ['green', 4.2, 1.7],
    ['violet', 5.4, 2.4],
  ]
  lights.forEach(([name, a0, R], n) => {
    for (let i = 0; i < 26; i++) {
      const u = t - i * 0.016
      const a = a0 + u * (1.5 + n * 0.3)
      const q = P(cos(a) * R, sin(a) * R * 0.8, 2.6 + sin(u * 2 + n))
      orb(g, q[0], q[1], 17 - i * 0.55, 0.8 * (1 - i / 26), name)
    }
  })
  g.globalCompositeOperation = 'source-over'
  g.restore()
  g.fillStyle = `rgba(2,2,7,${clamp((t - 1.5) / 0.35)})`
  g.fillRect(0, 0, w, h)
}
