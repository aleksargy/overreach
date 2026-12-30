// What everything drawn in light is made from: boxes and rods of glass projected onto a canvas, orbs, lines that glow,
// and the easings they move by. No React; the rings (rings.ts) and the charts (components/charts) draw with it.

import { clamp, lerp } from '../../lib/math'

export { clamp, lerp }
export const TAU = Math.PI * 2
export const out3 = (t: number) => 1 - Math.pow(1 - clamp(t), 3)
export const inOut = (t: number) => {
  const u = clamp(t)
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2
}
/** a number between 0 and 1 that's always the same for the same i */
export const rnd = (i: number) => {
  const x = Math.sin(i * 127.1 + 11.7) * 43758.5453
  return x - Math.floor(x)
}

export const FONT = '"M PLUS 1 Variable",system-ui,sans-serif'

/** canvas pixels for each layout pixel: the screen's own, up to 3 */
export const pixels = () => clamp(typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1, 1, 3)

const motion = typeof window === 'undefined' ? undefined : window.matchMedia('(prefers-reduced-motion: reduce)')
/** reduced motion is asked for: everything is drawn finished and nothing moves by itself */
export const still = () => !!motion?.matches
/** tells when reduced motion is switched on or off */
export function onStill(fn: () => void): () => void {
  motion?.addEventListener('change', fn)
  return () => motion?.removeEventListener('change', fn)
}

export type Pt = [number, number]
export type Vec = [number, number, number]

export interface Camera {
  rx: number
  ry: number
  /** how far back it stands */
  d: number
  /** layout pixels to a unit at distance 1 */
  f: number
  /** where the middle of its view lands on the canvas */
  x: number
  y: number
  a: number
  b: number
  c: number
  s: number
}

export function camera(o: Partial<Pick<Camera, 'rx' | 'ry' | 'd' | 'f' | 'x' | 'y'>>): Camera {
  const c = { rx: 0, ry: 0, d: 9, f: 380, x: 195, y: 200, ...o }
  return { ...c, a: Math.cos(c.ry), b: Math.sin(c.ry), c: Math.cos(c.rx), s: Math.sin(c.rx) }
}
/** a place in the scene as the camera sees it: across, down, and how far away */
export const turn = (c: Camera, [x, y, z]: Vec): Vec => {
  const X = x * c.a - z * c.b
  const Z = x * c.b + z * c.a
  return [X, y * c.c - Z * c.s, y * c.s + Z * c.c + c.d]
}
const flat = (c: Camera, v: Vec): Pt => [c.x + (v[0] / v[2]) * c.f, c.y + (v[1] / v[2]) * c.f]
/** a place in the scene on the canvas */
export const proj = (c: Camera, v: Vec): Pt => flat(c, turn(c, v))

export interface Face {
  i: number
  p: Pt[]
  front: boolean
  /** how much it faces the light, 0 to 1 */
  l: number
}
export interface Prism {
  /** how far away its middle is */
  z: number
  faces: Face[]
}

const FACES = [
  [0, 1, 2, 3],
  [4, 5, 6, 7],
  [0, 1, 5, 4],
  [1, 2, 6, 5],
  [2, 3, 7, 6],
  [3, 0, 4, 7],
]
const LIGHT: Vec = [-0.45, -0.72, -0.53]

/** A box from A to B, U and V its half widths. */
export function prism(c: Camera, A: Vec, B: Vec, U: Vec, V: Vec): Prism {
  const q: Vec[] = []
  for (const E of [A, B])
    for (const [s, t] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ])
      q.push(turn(c, [E[0] + U[0] * s + V[0] * t, E[1] + U[1] * s + V[1] * t, E[2] + U[2] * s + V[2] * t]))
  const m = [0, 1, 2].map((k) => q.reduce((a, v) => a + v[k], 0) / 8) as Vec
  return {
    z: m[2],
    faces: FACES.map((f, i) => {
      const e = [0, 1, 2].map((k) => f.reduce((a, j) => a + q[j][k], 0) / 4)
      const n = e.map((v, k) => v - m[k])
      const len = Math.hypot(n[0], n[1], n[2]) || 1
      return {
        i,
        p: f.map((j) => flat(c, q[j])),
        front: n[0] * e[0] + n[1] * e[1] + n[2] * e[2] < 0,
        l: clamp((n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]) / len),
      }
    }),
  }
}

/** a closed outline through these points, ready to fill or stroke */
export const path = (g: CanvasRenderingContext2D, p: Pt[]) => {
  g.beginPath()
  g.moveTo(p[0][0], p[0][1])
  for (let i = 1; i < p.length; i++) g.lineTo(p[i][0], p[i][1])
  g.closePath()
}

/** the glass a thing is made of: rgb of the body, hot of the light inside, edge of the rim */
export interface Glass {
  rgb: string
  hot: string
  edge: string
}
export const GLASS = {
  cyan: { rgb: '104,214,226', hot: '70,205,240', edge: '176,244,250' },
  white: { rgb: '205,248,255', hot: '235,255,255', edge: '255,255,255' },
  green: { rgb: '110,226,160', hot: '70,235,140', edge: '186,250,212' },
  pale: { rgb: '176,184,230', hot: '150,160,235', edge: '214,220,250' },
  rose: { rgb: '232,134,172', hot: '240,80,120', edge: '252,196,216' },
  violet: { rgb: '158,140,232', hot: '150,110,255', edge: '206,194,250' },
  gold: { rgb: '240,222,140', hot: '255,224,102', edge: '255,244,196' },
  blue: { rgb: '120,160,250', hot: '80,130,255', edge: '190,212,255' },
} satisfies Record<string, Glass>
export type GlassName = keyof typeof GLASS

export interface GlassLook extends Glass {
  /** how solid it is, 1 as it comes */
  k?: number
  /** the light inside it: a smaller box, lit */
  core?: Prism | null
  /** how bright that light is, 1 as it comes */
  heat?: number
  /** no highlight down its faces */
  plain?: boolean
}

/** Glass: the back faces, the light inside, then the front faces with their edges and a highlight. */
export function glass(g: CanvasRenderingContext2D, r: Prism, o: GlassLook) {
  const k = o.k ?? 1
  g.lineWidth = 0.75
  g.lineJoin = 'round'
  for (const f of r.faces)
    if (!f.front) {
      path(g, f.p)
      g.fillStyle = `rgba(${o.rgb},${0.1 * k})`
      g.fill()
    }
  if (o.core) {
    g.globalCompositeOperation = 'lighter'
    for (const f of o.core.faces)
      if (f.front) {
        path(g, f.p)
        g.fillStyle = `rgba(${o.hot},${(0.34 + 0.4 * f.l) * (o.heat ?? 1)})`
        g.fill()
      }
    g.globalCompositeOperation = 'source-over'
  }
  const mix = (p: Pt, q: Pt, t = 0.5): Pt => [lerp(p[0], q[0], t), lerp(p[1], q[1], t)]
  for (const f of r.faces)
    if (f.front) {
      const [a, b, c, d] = f.p
      const s = mix(a, b)
      const e = mix(d, c)
      const w = g.createLinearGradient(s[0], s[1], e[0] + 0.01, e[1])
      w.addColorStop(0, `rgba(${o.edge},${(0.3 + 0.5 * f.l) * k})`)
      w.addColorStop(0.42, `rgba(${o.rgb},${(0.1 + 0.26 * f.l) * k})`)
      w.addColorStop(1, `rgba(${o.rgb},${(0.2 + 0.4 * f.l) * k})`)
      path(g, f.p)
      g.fillStyle = w
      g.fill()
      g.strokeStyle = `rgba(${o.edge},${Math.min(1, 0.7 * k)})`
      g.stroke()
      if (f.i > 1 && !o.plain) {
        const p = mix(a, b, 0.2)
        const q = mix(d, c, 0.2)
        g.lineWidth = 1.4
        g.strokeStyle = `rgba(255,255,255,${(0.12 + 0.5 * f.l) * Math.min(1, k)})`
        g.beginPath()
        g.moveTo(p[0], p[1])
        g.lineTo(q[0], q[1])
        g.stroke()
        g.lineWidth = 0.75
      }
    }
}

/** an orb's colours: white hot in the middle, its colour round that, and the halo it fades out through */
const ORB_RGB = {
  blue: ['170,205,255', '70,120,255'],
  cyan: ['170,240,255', '50,190,240'],
  green: ['160,255,200', '40,210,120'],
  violet: ['226,200,255', '160,110,255'],
  rose: ['255,180,205', '250,80,130'],
  gold: ['255,240,170', '250,205,70'],
  white: ['235,240,255', '150,165,220'],
  dim: ['150,158,200', '70,80,130'],
} satisfies Record<string, [string, string]>
export type OrbName = keyof typeof ORB_RGB

const orbs = new Map<OrbName, HTMLCanvasElement | HTMLImageElement>()
/** an orb's picture, drawn the first time it's asked for */
function orbOf(name: OrbName): HTMLCanvasElement | HTMLImageElement {
  const had = orbs.get(name)
  if (had) return had
  const [inner, outer] = ORB_RGB[name]
  const c = document.createElement('canvas')
  c.width = c.height = 192
  const g = c.getContext('2d')!
  const r = g.createRadialGradient(96, 96, 0, 96, 96, 96)
  r.addColorStop(0, 'rgba(255,255,255,1)')
  r.addColorStop(0.13, 'rgba(255,255,255,1)')
  r.addColorStop(0.22, `rgba(${inner},.75)`)
  r.addColorStop(0.5, `rgba(${outer},.22)`)
  r.addColorStop(1, `rgba(${outer},0)`)
  g.fillStyle = r
  g.fillRect(0, 0, 192, 192)
  orbs.set(name, c)
  // kept as an image as soon as it's one: a canvas kept for as long as the app is open can be emptied (onWiped, loop.ts)
  const kept = new Image()
  kept.onload = () => orbs.set(name, kept)
  kept.src = c.toDataURL()
  return c
}

/** An orb of light, r across its halo. */
export function orb(g: CanvasRenderingContext2D, x: number, y: number, r: number, a = 1, name: OrbName = 'blue') {
  if (r <= 0 || a <= 0) return
  g.globalAlpha = Math.min(1, a)
  g.drawImage(orbOf(name), x - r, y - r, r * 2, r * 2)
  g.globalAlpha = 1
}

/** Sizes a canvas for w × h layout pixels and gives its context. */
export function fit(c: HTMLCanvasElement, w: number, h: number): CanvasRenderingContext2D {
  const k = pixels()
  const cw = Math.max(1, Math.round(w * k))
  const ch = Math.max(1, Math.round(h * k))
  // setting a canvas's size wipes it and makes it again, so only when it changes: some charts are drawn every frame
  if (c.width !== cw) c.width = cw
  if (c.height !== ch) c.height = ch
  return c.getContext('2d')!
}
/** Wipes a canvas and sets it up to be drawn on in layout pixels. */
export function clear(g: CanvasRenderingContext2D, w: number, h: number) {
  const k = pixels()
  g.setTransform(k, 0, 0, k, 0, 0)
  g.clearRect(0, 0, w, h)
  g.globalAlpha = 1
  g.globalCompositeOperation = 'source-over'
}

/** A line of light: wide and faint under, thin and bright on top. */
export function glow(g: CanvasRenderingContext2D, pts: Pt[], rgb: string, w = 2, a = 1) {
  if (pts.length < 2) return
  g.lineJoin = 'round'
  g.lineCap = 'round'
  g.beginPath()
  g.moveTo(pts[0][0], pts[0][1])
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1])
  g.globalCompositeOperation = 'lighter'
  g.strokeStyle = `rgba(${rgb},${0.1 * a})`
  g.lineWidth = w * 5
  g.stroke()
  g.strokeStyle = `rgba(${rgb},${0.2 * a})`
  g.lineWidth = w * 2.6
  g.stroke()
  g.globalCompositeOperation = 'source-over'
  g.strokeStyle = `rgba(${rgb},${a})`
  g.lineWidth = w
  g.stroke()
}

export interface TextLook {
  /** size, weight, colour, alignment and baseline */
  s?: number
  w?: number
  c?: string
  a?: CanvasTextAlign
  b?: CanvasTextBaseline
}
export function text(g: CanvasRenderingContext2D, s: string, x: number, y: number, o: TextLook = {}) {
  g.font = `${o.w ?? 600} ${o.s ?? 13}px ${FONT}`
  g.textAlign = o.a ?? 'left'
  g.textBaseline = o.b ?? 'alphabetic'
  g.fillStyle = o.c ?? INK.quiet
  g.fillText(s, x, y)
}

/** How wide a pace is at 13 px, bold or not: the app's figures are all one width, a colon about half of it. */
export const paceWidth = (p: string) => (p.length - 1) * 8.4 + 4.6

/**
 * What's written on a canvas, which can't read the stylesheet's variables: the page and its type (`fg`, `fg-2`,
 * `fg-3`), `gold` and the paler colour of the tabs that write in theirs, the same as in styles/index.css, with
 * white for a reading that's picked out and `quiet` for the labels round a chart.
 */
export const INK = {
  page: '#020207',
  lit: '#fff',
  fg: '#f4f6ff',
  fg2: '#c4c9e0',
  fg3: '#979dba',
  quiet: '#8a90ad',
  gold: '#ffe98f',
  today: '#a9c4ff',
  run: '#9aedf6',
  football: '#a4f3c2',
} as const

/** football's light as numbers (the same as `.h-football` in styles/index.css), for what's drawn on a canvas */
export const FOOTBALL_RGB = '102,232,154'
/** a run on a map: a wide faint stroke, a thin one over it, both added to what's under them */
export const RUN_LIGHT = { glow: 'rgba(110,215,245,.1)', line: 'rgba(190,240,255,.34)' } as const
/** whose screen it is, by the tab whose light it takes */
export type Hue = 'today' | 'run' | 'football' | 'lift' | 'body'
/** heart-rate zones, Z1 to Z5 */
export const ZONE_RGB = ['130,150,205', '110,205,240', '120,232,165', '255,226,110', '255,120,165']
