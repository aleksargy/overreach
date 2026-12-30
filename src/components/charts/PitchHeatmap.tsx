import { useCallback, useMemo } from 'react'
import type { Format } from '../../data/types'
import { PITCH } from '../../lib/football'
import { Drawn, type Draw } from '../light/Drawn'
import { TAU } from '../light/engine'

/**
 * A pitch as lines of light, a pixel in from the edge of what it's drawn on: the touchlines, halfway, the centre
 * circle and the boxes for the format. Nothing is filled: the dark is the grass.
 */
export function pitchLines(g: CanvasRenderingContext2D, w: number, h: number, format: Format, a = 0.4) {
  const [L, W] = PITCH[format]
  const x = 1
  const y = 1
  const pw = w - 2
  const ph = h - 2
  const sx = pw / L
  const sy = ph / W
  g.strokeStyle = `rgba(160,250,200,${a})`
  g.lineWidth = 1
  g.lineJoin = 'round'
  g.strokeRect(x, y, pw, ph)
  g.beginPath()
  g.moveTo(x + pw / 2, y)
  g.lineTo(x + pw / 2, y + ph)
  g.stroke()
  g.beginPath()
  g.arc(x + pw / 2, y + ph / 2, Math.min(W * 0.16, 9.15) * sy, 0, TAU)
  g.stroke()
  for (const side of [0, 1]) {
    const ex = side ? x + pw : x
    if (format <= 6) {
      g.beginPath()
      g.arc(ex, y + ph / 2, W * 0.3 * sy, -Math.PI / 2, Math.PI / 2, side === 1)
      g.stroke()
    } else {
      const bd = (format <= 8 ? 10 : 16.5) * sx
      const bw = (format <= 8 ? W * 0.5 : 40.3) * sy
      g.strokeRect(side ? ex - bd : ex, y + ph / 2 - bw / 2, bd, bw)
      const sd = (format <= 8 ? 4 : 5.5) * sx
      const sw = (format <= 8 ? W * 0.25 : 18.3) * sy
      g.strokeRect(side ? ex - sd : ex, y + ph / 2 - sw / 2, sd, sw)
    }
  }
}

type C3 = [number, number, number]
const GREEN: C3 = [46, 204, 120]
const LIME: C3 = [150, 236, 130]
const GOLD: C3 = [255, 228, 120]
/** how much he was somewhere, to a colour and how solid: green where he was, gold where he was most */
const STOPS: [number, C3, number][] = [
  [0, GREEN, 0],
  [0.18, GREEN, 0.2],
  [0.45, LIME, 0.44],
  [0.75, GOLD, 0.68],
  [1, GOLD, 0.86],
]

/**
 * GPS points smoothed into a density field on a small grid, as a picture the browser scales up, which is the blur. Asked
 * for each time it's drawn, and put on its canvas then: one that's kept can be emptied (onWiped, light/loop.ts).
 */
function heatOf(points: [number, number][], L: number, W: number, flip: boolean): () => HTMLCanvasElement {
  const GX = 72
  const GY = Math.max(24, Math.round((GX * W) / L))
  const grid = new Float32Array(GX * GY)
  const R = 3
  const kernel: number[] = []
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) kernel.push(Math.exp(-(dx * dx + dy * dy) / (2 * 1.6 * 1.6)))
  for (const [u, v] of points) {
    const gx = Math.round((flip ? 1 - u : u) * (GX - 1))
    const gy = Math.round(v * (GY - 1))
    let k = 0
    for (let dy = -R; dy <= R; dy++)
      for (let dx = -R; dx <= R; dx++, k++) {
        const x = gx + dx
        const y = gy + dy
        if (x >= 0 && y >= 0 && x < GX && y < GY) grid[y * GX + x] += kernel[k]
      }
  }
  let max = 0
  for (const v of grid) max = Math.max(max, v)
  const off = document.createElement('canvas')
  off.width = GX
  off.height = GY
  const octx = off.getContext('2d')!
  const img = octx.createImageData(GX, GY)
  for (let i = 0; i < grid.length; i++) {
    const t = max ? Math.pow(grid[i] / max, 0.75) : 0
    let j = 1
    while (j < STOPS.length - 1 && t > STOPS[j][0]) j++
    const [t0, c0, a0] = STOPS[j - 1]
    const [t1, c1, a1] = STOPS[j]
    const f = Math.max(0, Math.min(1, (t - t0) / (t1 - t0)))
    img.data[i * 4] = c0[0] + (c1[0] - c0[0]) * f
    img.data[i * 4 + 1] = c0[1] + (c1[1] - c0[1]) * f
    img.data[i * 4 + 2] = c0[2] + (c1[2] - c0[2]) * f
    img.data[i * 4 + 3] = 255 * (a0 + (a1 - a0) * f)
  }
  return () => {
    octx.putImageData(img, 0, 0)
    return off
  }
}

/** Where you were on the pitch: soft light on its lines, green where you were and gold where you were most. */
export function PitchHeatmap({ points, format, flip }: { points: [number, number][]; format: Format; flip?: boolean }) {
  const [L, W] = PITCH[format]
  const heat = useMemo(() => heatOf(points, L, W, !!flip), [points, L, W, flip])
  const height = useCallback((w: number) => Math.round(w * (W / L)), [L, W])
  const draw = useCallback<Draw>(
    (g, w, h, e) => {
      g.save()
      g.beginPath()
      g.rect(1, 1, w - 2, h - 2)
      g.clip()
      g.globalAlpha = e
      g.imageSmoothingEnabled = true
      g.imageSmoothingQuality = 'high'
      g.drawImage(heat(), 1, 1, w - 2, h - 2)
      g.restore()
      pitchLines(g, w, h, format)
    },
    [heat, format],
  )
  return <Drawn draw={draw} height={height} label="Heatmap of where you played" />
}
