// The ring each tab opens on, drawn in light: Today's week of orbs, Run's clock of weekly rods, Football's stadium of
// game pillars, Lift's cubes going round, Body's night on a clock face. Each takes plain numbers and draws on the 390 px
// stage (Ring.tsx); `t` is the seconds since the ring came up, which is what flies them in.

import { behind, placesOf, shown } from '../../lib/rings'
import {
  GLASS,
  INK,
  TAU,
  camera,
  clamp,
  glass,
  lerp,
  orb,
  out3,
  prism,
  proj,
  still,
  text,
  turn,
  type Camera,
  type GlassName,
  type OrbName,
  type Prism,
  type Pt,
  type Vec,
} from './engine'

const { cos, sin, max, min, PI, hypot } = Math
const CX = 195

// ---- Today: a light for each day of the week, as big as its load, coloured by what it was

export const WEEK = { h: 356, cy: 178, R: 118 }

export interface WeekDay {
  /** M, T, W… */
  letter: string
  /** its load against the biggest day lately, 0 to 1 */
  size: number
  /** its sessions' colours, the biggest first; none on a rest day or a day still to come */
  orbs: OrbName[]
  today: boolean
}

const dayAngle = (i: number) => -PI / 2 + (i * TAU) / 7

/** where each day's light sits, for what can be tapped */
export const weekSpots = (): Pt[] => Array.from({ length: 7 }, (_, i) => [CX + cos(dayAngle(i)) * WEEK.R, WEEK.cy + sin(dayAngle(i)) * WEEK.R])

export function drawWeek(g: CanvasRenderingContext2D, t: number, days: WeekDay[], pick: number) {
  const { cy, R } = WEEK
  const fixed = still()
  const s = fixed ? 1 : out3(t / 1.4)
  // a seconds hand of light going round inside
  const sec = fixed ? 0 : ((Date.now() / 1000) % 60) / 60
  g.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 30; i++) {
    const a = sec * TAU - PI / 2 - i * 0.024
    orb(g, CX + cos(a) * (R - 42), cy + sin(a) * (R - 42), (i ? 5 - i * 0.12 : 8) * s, (i ? 0.34 * (1 - i / 30) : 0.95) * s, 'blue')
  }
  days.forEach((d, i) => {
    const home = dayAngle(i)
    // each spirals in from the middle, trailing a few fainter copies of itself
    for (let j = fixed ? 0 : 6; j >= 0; j--) {
      const u = fixed ? 1 : out3((t - j * 0.035) / 1.4)
      if (j && u > 0.995) continue
      const a = home - (1 - u) * (5.2 + i * 0.35)
      const r = R * (0.35 + 0.65 * u)
      const x = CX + cos(a) * r
      const y = cy + sin(a) * r
      if (!d.orbs.length) {
        if (!j) orb(g, x, y, 9, 0.6, 'dim')
        continue
      }
      const rad = (21 + 19 * clamp(d.size)) * (j ? 0.6 - j * 0.05 : 1) * (d.today && !j && !fixed ? 1 + 0.06 * sin(t * 3) : 1)
      orb(g, x, y, rad, j ? 0.35 : 1, d.orbs[0])
      // a second session goes round the first
      if (!j && d.orbs[1]) {
        const m = (fixed ? 0.6 : t * 1.1) + i
        orb(g, x + cos(m) * rad * 0.62, y + sin(m) * rad * 0.62, rad * 0.5, 0.95, d.orbs[1])
      }
    }
  })
  g.globalCompositeOperation = 'source-over'
  const la = fixed ? 1 : clamp((t - 0.9) / 0.5)
  if (!la) return
  g.globalAlpha = la
  const pa = dayAngle(pick)
  g.strokeStyle = 'rgba(255,255,255,.9)'
  g.lineWidth = 1.2
  g.beginPath()
  g.arc(CX + cos(pa) * R, cy + sin(pa) * R, 26, 0, TAU)
  g.stroke()
  days.forEach((d, i) => {
    const a = dayAngle(i)
    text(g, d.letter, CX + cos(a) * (R + 46), cy + sin(a) * (R + 46) + 5, { a: 'center', s: 14, c: i === pick ? INK.lit : d.today ? INK.today : INK.quiet })
  })
  g.globalAlpha = 1
}

// ---- Run: twelve glass rods on a clock face, a week each, lit as far as the week's distance, with the day each week
// began round the outside

export const CLOCK = { h: 384, cy: 192, size: 164, R1: 1.68, LEN: 1.16 }

export interface ClockWeek {
  km: number
  /** the day of the month it began, or the month's name where a month starts */
  label: string
  /** the label is a month's name */
  month: boolean
}

const clockCam = (t?: number): Camera => {
  const fixed = still() || t === undefined
  // far enough back that a month's name beside the rods at three and nine o'clock clears the sides of the screen
  return camera({ rx: -0.2 + (fixed ? 0 : sin(t * 0.45) * 0.05), ry: fixed ? 0 : sin(t * 0.32) * 0.13, d: 9.9, f: 520, y: CLOCK.cy })
}
const weekAngle = (i: number, n: number) => -PI / 2 + ((i + 1) * TAU) / n

/** where each week's rod sits, for what can be tapped */
export function clockSpots(n: number): Pt[] {
  const c = clockCam()
  const r = CLOCK.R1 + CLOCK.LEN / 2
  return Array.from({ length: n }, (_, i) => proj(c, [cos(weekAngle(i, n)) * r, sin(weekAngle(i, n)) * r, 0]))
}

/** `top` is the distance a rod lit to its end stands for; `usual` is drawn as a dotted circle across them. */
export function drawClock(g: CanvasRenderingContext2D, t: number, weeks: ClockWeek[], usual: number, top: number, pick: number) {
  const { R1, LEN } = CLOCK
  const fixed = still()
  const c = clockCam(t)
  const n = weeks.length
  if (usual > 0) {
    g.strokeStyle = 'rgba(170,240,250,.34)'
    g.lineWidth = 1
    g.setLineDash([1.5, 5])
    g.beginPath()
    for (let i = 0; i <= 90; i++) {
      const a = (i / 90) * TAU
      const r = R1 + LEN * clamp(usual / top)
      const p = proj(c, [cos(a) * r, sin(a) * r, 0])
      if (i) g.lineTo(p[0], p[1])
      else g.moveTo(p[0], p[1])
    }
    g.stroke()
    g.setLineDash([])
  }
  const rods: { i: number; r: Prism; core: Prism }[] = []
  weeks.forEach((wk, i) => {
    const a = weekAngle(i, n)
    const u: Vec = [cos(a), sin(a), 0]
    // they fly in from further out and behind, one after the next, and then light up
    const e = fixed ? 1 : out3((t - i * 0.03) / 0.7)
    const k = fixed ? 1 : out3((t - 0.35 - i * 0.03) / 0.6)
    const r1 = lerp(3.7, R1, e)
    const w = 0.12
    const at = (r: number): Vec => [u[0] * r, u[1] * r, (1 - e) * -3]
    const U: Vec = [-u[1] * w, u[0] * w, 0]
    const V: Vec = [0, 0, w]
    const half = (v: Vec): Vec => [v[0] * 0.52, v[1] * 0.52, v[2] * 0.52]
    rods.push({ i, r: prism(c, at(r1), at(r1 + LEN), U, V), core: prism(c, at(r1), at(r1 + LEN * max(0.04, clamp(wk.km / top) * k)), half(U), half(V)) })
  })
  rods.sort((a, b) => b.r.z - a.r.z)
  for (const { i, r, core } of rods) glass(g, r, i === pick ? { ...GLASS.white, k: 1.35, core } : { ...GLASS.cyan, k: 0.95, core })
  const la = fixed ? 1 : clamp((t - 0.7) / 0.5)
  if (!la) return
  g.globalAlpha = la
  weeks.forEach((wk, i) => {
    const a = weekAngle(i, n)
    const r = R1 + LEN + 0.34
    const p = proj(c, [cos(a) * r, sin(a) * r, 0])
    const on = i === pick
    text(g, wk.label, p[0], p[1] + 5, { a: 'center', s: 13, w: on || wk.month ? 700 : 600, c: on ? INK.lit : wk.month ? INK.run : INK.quiet })
  })
  g.globalAlpha = 1
}

// ---- Football: the season as floodlights round the ball, a pillar a game, as tall as its rating. The ring turns under
// a finger (lib/rings.ts), and the game at the front is the one picked

export const STADIUM = { h: 300, cy: 122, size: 150, R: 3.05, Y: 1.05 }

export interface Pillar {
  /** none on a game still to rate: its pillar is white and pulses */
  rating?: number
  res?: 'W' | 'D' | 'L'
}

/** a game's glass, by how it ended: its pillar on the ring, and its rod on the player's page */
export const RESULT_GLASS = { W: 'green', D: 'pale', L: 'rose' } as const satisfies Record<'W' | 'D' | 'L', GlassName>

const stadiumCam = (t?: number): Camera => camera({ rx: 0.44, ry: still() || t === undefined ? 0 : sin(t * 0.3) * 0.09, d: 10, f: 480, y: STADIUM.cy })
/** where game `i` of `n` stands with the ring turned to `pos`: across, and away */
const standing = (i: number, n: number, pos: number): [number, number] => {
  const a = -PI / 2 - (behind(i, pos, n) * TAU) / placesOf(n)
  return [cos(a) * STADIUM.R, sin(a) * STADIUM.R]
}

export interface Spot {
  i: number
  x: number
  y: number
  /** how far away it is */
  far: number
  /** not to be tapped: behind the ball, or off a long season's ring */
  hide: boolean
}

/** Where each pillar is on the stage: its middle, how far away it is, and whether it can be tapped. */
export function stadiumSpots(n: number, pos: number): Spot[] {
  const c = stadiumCam()
  return Array.from({ length: n }, (_, i) => {
    const [x, z] = standing(i, n, pos)
    const p = proj(c, [x, STADIUM.Y - 0.6, z])
    const far = turn(c, [x, STADIUM.Y, z])[2]
    return { i, x: p[0], y: p[1], far, hide: shown(i, pos, n) < 0.5 || (far > c.d && hypot(p[0] - CX, p[1] - STADIUM.cy) < 62) }
  })
}

/** The pillar a tap landed on: one in reach that isn't hidden, the nearer of two. -1 for none. */
export function stadiumNear(n: number, pos: number, x: number, y: number): number {
  let best: { i: number; d: number } | null = null
  for (const s of stadiumSpots(n, pos)) {
    const d = hypot((x - s.x) * 1.5, (y - s.y) * 0.62)
    if (!s.hide && d < 30 && (!best || d + s.far * 3 < best.d)) best = { i: s.i, d: d + s.far * 3 }
  }
  return best ? best.i : -1
}

export function drawStadium(gb: CanvasRenderingContext2D, gf: CanvasRenderingContext2D, t: number, items: Pillar[], pos: number, pick: number) {
  const { R, Y } = STADIUM
  const fixed = still()
  const c = stadiumCam(t)
  const n = items.length
  // two rings on the ground, the far half behind the ball and the near half in front of it
  for (const [g, lo, hi] of [
    [gb, 0, PI],
    [gf, PI, TAU],
  ] as const)
    for (const [r, al] of [
      [R + 0.42, 0.3],
      [R - 0.42, 0.16],
    ]) {
      g.strokeStyle = `rgba(150,245,190,${al})`
      g.lineWidth = 1
      g.beginPath()
      for (let i = 0; i <= 48; i++) {
        const a = lerp(lo, hi, i / 48)
        const p = proj(c, [cos(a) * r, Y, sin(a) * r])
        if (i) g.lineTo(p[0], p[1])
        else g.moveTo(p[0], p[1])
      }
      g.stroke()
    }
  const stood: { z: number; full: Prism; core: Prism | null; it: Pillar; on: boolean; top: Pt; a: number }[] = []
  items.forEach((it, i) => {
    const a = shown(i, pos, n)
    if (a <= 0) return
    const [x, z] = standing(i, n, pos)
    // they rise one after another, back round the ring from the game at the front
    const back = behind(i, pick, n)
    const e = fixed ? 1 : out3((t - (back < 0 ? back + placesOf(n) : back) * 0.035) / 0.6)
    const w = 0.125
    const H = 1.52
    const h = it.rating === undefined ? 0 : 0.26 + clamp((it.rating - 4.6) / 4.6) * 1.26
    const full = prism(c, [x, Y, z], [x, Y - H * e, z], [w, 0, 0], [0, 0, w])
    const core = it.rating === undefined ? null : prism(c, [x, Y - 0.02, z], [x, Y - max(0.05, h * e), z], [w * 0.56, 0, 0], [0, 0, w * 0.56])
    stood.push({ z: full.z, full, core, it, on: i === pick, top: proj(c, [x, Y - H - 0.14, z]), a })
  })
  stood.sort((a, b) => b.z - a.z)
  for (const o of stood) {
    // the far side of the ring is fainter, so the near side reads first
    const g = o.z > c.d ? gb : gf
    const base = o.it.res ? GLASS[RESULT_GLASS[o.it.res]] : GLASS.white
    const pulse = o.it.rating !== undefined || fixed ? 1 : 0.75 + 0.25 * sin(t * 3)
    const dim = 1 - 0.4 * clamp((o.z - c.d + R) / (R * 2))
    glass(g, o.full, { ...base, k: (o.on ? 1.45 : 0.9 * dim) * pulse * o.a, core: o.core, heat: (o.on ? 1.25 : dim) * o.a })
  }
  // the rating over the game at the front
  const p = stood.find((o) => o.on)
  if (p && p.it.rating !== undefined && p.z < c.d && (fixed || t > 0.6)) {
    const [x, y] = p.top
    gf.save()
    gf.shadowColor = INK.page
    gf.shadowBlur = 8
    for (let i = 0; i < 3; i++) text(gf, p.it.rating.toFixed(1), x, y, { a: 'center', s: 15, w: 700, c: INK.lit })
    gf.restore()
  }
}

// ---- Lift: the next workout's sets as glass cubes going round its object, lit as they're done

export const CUBES = { h: 262, cy: 120, size: 176 }

export interface CubeGroup {
  sets: number
  done: number
}

export function drawCubes(gb: CanvasRenderingContext2D, gf: CanvasRenderingContext2D, t: number, groups: CubeGroup[]) {
  const fixed = still()
  const c = camera({ rx: 0.42, d: 10, f: 480, y: CUBES.cy })
  const tot = groups.reduce((a, it) => a + it.sets, 0)
  if (!tot) return
  const gap = 0.7
  const span = tot + groups.length * gap
  const spin = fixed ? 0.5 : 0.5 + t * 0.14
  const R = 3.0
  const Y = 1.0
  const cubes: { p: Prism; done: boolean }[] = []
  let k = 0
  groups.forEach((it, gi) => {
    for (let j = 0; j < it.sets; j++, k++) {
      const a = spin + ((k + gi * gap) / span) * TAU
      const e = fixed ? 1 : out3((t - k * 0.02) / 0.6)
      const x = cos(a) * R
      const z = sin(a) * R
      const y = Y - 0.25 + (fixed ? 0 : sin(t * 0.9 + k) * 0.05) + (1 - e) * 1.5
      const h = 0.2 * e
      const f = a * 1.5 + (fixed ? 0 : t * 0.5)
      cubes.push({ p: prism(c, [x, y - h, z], [x, y + h, z], [cos(f) * h, 0, sin(f) * h], [-sin(f) * h, 0, cos(f) * h]), done: j < it.done })
    }
  })
  cubes.sort((a, b) => b.p.z - a.p.z)
  for (const o of cubes) glass(o.p.z > c.d ? gb : gf, o.p, o.done ? { ...GLASS.white, k: 1.5, core: o.p, heat: 1.1 } : { ...GLASS.violet, k: 0.8 })
}

// ---- Body: last night on a clock face, each kind of sleep an arc as long as its hours and as thick as it was deep

export const SLEEP = { h: 346, cy: 180, size: 150, R: 136 }

/** hours of each, deepest first; with only a total, it's all `light` */
export interface Night {
  deep: number
  rem: number
  light: number
  awake: number
}

/** each kind's colour, on the ring and beside its hours under it */
export const NIGHT_RGB: Record<keyof Night, string> = { deep: '104,140,255', rem: '255,130,180', light: '196,170,236', awake: '255,240,190' }

/** each kind's arc: how thick, its colour, and the light inside it */
const STAGE: [keyof Night, number, string, string][] = [
  ['deep', 28, NIGHT_RGB.deep, '70,110,255'],
  ['rem', 20, NIGHT_RGB.rem, '255,80,140'],
  ['light', 13, NIGHT_RGB.light, '170,130,240'],
  ['awake', 5, NIGHT_RGB.awake, '255,224,102'],
]

export function drawSleep(g: CanvasRenderingContext2D, t: number, night: Night | null) {
  const { cy, R } = SLEEP
  const fixed = still()
  const e = fixed ? 1 : out3(t / 1.1)
  // the twelve hours
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU - PI / 2
    const q = i % 3 === 0
    const r0 = R + 14
    const r1 = R + (q ? 22 : 18)
    g.strokeStyle = `rgba(255,190,214,${q ? 0.6 : 0.28})`
    g.lineWidth = 1
    g.beginPath()
    g.moveTo(CX + cos(a) * r0, cy + sin(a) * r0)
    g.lineTo(CX + cos(a) * r1, cy + sin(a) * r1)
    g.stroke()
  }
  if (!night) return
  const total = night.deep + night.rem + night.light + night.awake
  if (total <= 0) return
  // from twelve o'clock round, an hour of sleep an hour of the face; a night over twelve hours fills it
  const k = TAU / max(12, total)
  const a0 = -PI / 2
  const end = a0 + total * k * e
  let h = 0
  for (const [key, w, rgb, hot] of STAGE) {
    const hours = night[key]
    const s = a0 + h * k + 0.012
    const f = min(end, a0 + (h + hours) * k - 0.012)
    h += hours
    if (f <= s) continue
    const r = R + 9 - w / 2
    g.lineCap = 'butt'
    g.strokeStyle = `rgba(${rgb},.3)`
    g.lineWidth = w
    g.beginPath()
    g.arc(CX, cy, r, s, f)
    g.stroke()
    g.globalCompositeOperation = 'lighter'
    g.strokeStyle = `rgba(${hot},.62)`
    g.lineWidth = w * 0.5
    g.beginPath()
    g.arc(CX, cy, r, s, f)
    g.stroke()
    g.globalCompositeOperation = 'source-over'
    g.strokeStyle = `rgba(${rgb},.95)`
    g.lineWidth = 0.8
    for (const rr of [r - w / 2, r + w / 2]) {
      g.beginPath()
      g.arc(CX, cy, rr, s, f)
      g.stroke()
    }
    g.strokeStyle = 'rgba(255,255,255,.5)'
    g.lineWidth = 1
    g.beginPath()
    g.arc(CX, cy, r + w / 2 - 2.4, s, f)
    g.stroke()
  }
  // a light going through the night
  if (!fixed) {
    const u = (t / 14) % 1
    const a = a0 + u * total * k
    g.globalCompositeOperation = 'lighter'
    for (let i = 0; i < 14; i++) orb(g, CX + cos(a - i * 0.02) * (R + 9), cy + sin(a - i * 0.02) * (R + 9), 9 - i * 0.5, 0.5 * (1 - i / 14) * e, 'rose')
    g.globalCompositeOperation = 'source-over'
  }
}
