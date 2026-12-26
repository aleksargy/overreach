// Fog of war: Vienna's streets, lit where you've run them. The streets are OpenStreetMap's named streets and paths you
// can run on and the districts are Stadt Wien's own, put into src/data/vienna.txt by scripts/vienna.mjs. Each street is
// cut into pieces of PIECE_M at most, and a run's outline (a point every 100 m, `RunSummary.route`) lights the pieces it
// went along: within NEAR_M of the outline and running its way, so a street you cross at a junction stays dark and a
// corner the outline cuts doesn't. Pure logic, no React.

import type { Activity } from '../data/types'
import { KY, kxAt } from './ghost'

/** a street is cut into pieces this long at most (m), each run or not */
export const PIECE_M = 20
/** a piece is run when a step of an outline passes within this of its middle (m), going its way within 30° */
const NEAR_M = 25
const ALONG = Math.cos((30 * Math.PI) / 180)
/**
 * where the run turns (a step at TURN or more to the one before or after), wider: an outline's 100 m steps cut a corner by
 * up to 35 m and cross it at 45°. A street that forks off one you ran straight along stays dark.
 */
const TURN = Math.cos((25 * Math.PI) / 180)
const CORNER_M = 35
const CORNER = Math.cos((50 * Math.PI) / 180)
/** or this far past the end of a step (m) */
const PAST_M = 15
/** a step ran along a street when this share of it went along the street's pieces, or SHORT of a short street */
const MAJOR = 0.35
const SHORT = 0.8
/** a step this long in an outline is the watch losing its place, not a street run (m) */
const JUMP_M = 300
/** a street counts as run once this share of it is */
export const STREET_SHARE = 0.5
/** a district counts once this much of its streets is run (m), so cutting across a corner of it doesn't */
export const DISTRICT_M = 500
/** the grid the pieces are found by (m) */
const CELL = 50
/** a run measured from in here (its start rounded to 0.1°) may have been in Vienna: south, west, north, east */
const AROUND: [number, number, number, number] = [48, 16.1, 48.4, 16.7]

/** west, south, east, north, in metres */
export type Box = [number, number, number, number]

export interface District {
  n: number
  name: string
  /** its outline, x0, y0, x1, y1, … metres east and north of where the map is measured from */
  ring: Float32Array
  /** where its number goes: the point inside it furthest from its edge */
  label: [number, number]
  box: Box
  /** the length of its streets (m) */
  m: number
}

/** Vienna's streets, ready to light: every stretch of every street, cut into pieces, and the districts they're in. */
export interface Streets {
  /** where the metres are measured from, latitude and longitude */
  at: [number, number]
  districts: District[]
  /** what the districts fit in */
  box: Box
  /** every stretch's points, x0, y0, x1, y1, …, and where each stretch's points start, with one past the last at the end */
  xy: Float32Array
  starts: Int32Array
  /** each piece: where it starts, the way it goes (a step of one metre) and how long it is; a stretch's pieces in order */
  px: Float32Array
  py: Float32Array
  ux: Float32Array
  uy: Float32Array
  pm: Float32Array
  /** each stretch's first piece, with one past the last at the end */
  first: Int32Array
  /** each piece's district (1–23) and street */
  district: Uint8Array
  street: Int32Array
  /** each street's length (m) */
  streetM: Float32Array
  grid: { x0: number; y0: number; cols: number; rows: number; start: Int32Array; items: Int32Array }
}

/** Whether a run could have been in Vienna: it has an outline, measured from somewhere around the city. */
export function aroundVienna(a: Activity): boolean {
  const at = a.sport === 'run' ? a.run?.at : undefined
  return !!at && (a.run?.route?.length ?? 0) >= 4 && at[0] >= AROUND[0] && at[0] <= AROUND[2] && at[1] >= AROUND[1] && at[1] <= AROUND[3]
}

/** What points x0, y0, x1, y1, … fit in. */
export const boxOf = (xy: ArrayLike<number>): Box => {
  const b: Box = [Infinity, Infinity, -Infinity, -Infinity]
  for (let i = 0; i + 1 < xy.length; i += 2) {
    b[0] = Math.min(b[0], xy[i])
    b[1] = Math.min(b[1], xy[i + 1])
    b[2] = Math.max(b[2], xy[i])
    b[3] = Math.max(b[3], xy[i + 1])
  }
  return b
}

/** Whole numbers in Google's polyline encoding, from `from`: zig-zag for the sign, five bits a character from '?'. */
export function numbersOf(s: string, from = 0): number[] {
  const out: number[] = []
  let i = from
  while (i < s.length) {
    let shift = 0
    let v = 0
    let b: number
    do {
      b = s.charCodeAt(i++) - 63
      v |= (b & 0x1f) << shift
      shift += 5
    } while (b >= 0x20)
    out.push(v & 1 ? ~(v >> 1) : v >> 1)
  }
  return out
}

/** A line from the file: whole units in Google's polyline encoding, its first point and then each step, from `from`. */
function decodeInto(s: string, from: number, unit: number, out: number[]) {
  const v = numbersOf(s, from)
  let x = 0
  let y = 0
  for (let i = 0; i + 1 < v.length; i += 2) {
    x += v[i]
    y += v[i + 1]
    out.push(x * unit, y * unit)
  }
}

/** Vienna's streets and districts from src/data/vienna.txt (scripts/vienna.mjs says how it's laid out). */
export function streetsOf(text: string): Streets {
  const lines = text.split('\n')
  const [lat0, lon0, unit, count] = lines[0].split(' ').map(Number)
  const districts: District[] = []
  for (let i = 1; i <= count; i++) {
    const [n, name, label, line] = lines[i].split('\t')
    const ring: number[] = []
    decodeInto(line, 0, unit, ring)
    const [lx, ly] = label.split(',').map((v) => Number(v) * unit)
    districts.push({ n: Number(n), name, ring: Float32Array.from(ring), label: [lx, ly], box: boxOf(ring), m: 0 })
  }
  // every street's stretches, each in its district
  const xy: number[] = []
  const starts: number[] = []
  const inDistrict: number[] = []
  const ofStreet: number[] = []
  let streets = 0
  for (let i = count + 1; i < lines.length; i++) {
    if (!lines[i]) continue
    for (const part of lines[i].split(' ')) {
      starts.push(xy.length / 2)
      inDistrict.push(part.charCodeAt(0) - 32)
      ofStreet.push(streets)
      decodeInto(part, 1, unit, xy)
    }
    streets++
  }
  starts.push(xy.length / 2)
  const XY = Float32Array.from(xy)
  const stretches = starts.length - 1

  // the pieces: each step of a stretch cut into as few as keep them PIECE_M or under
  const cuts = (i: number) => Math.ceil(Math.hypot(XY[2 * i] - XY[2 * i - 2], XY[2 * i + 1] - XY[2 * i - 1]) / PIECE_M)
  let pieces = 0
  for (let p = 0; p < stretches; p++) for (let i = starts[p] + 1; i < starts[p + 1]; i++) pieces += cuts(i)
  const [px, py, ux, uy, pm] = Array.from({ length: 5 }, () => new Float32Array(pieces))
  const district = new Uint8Array(pieces)
  const street = new Int32Array(pieces)
  const first = new Int32Array(stretches + 1)
  const streetM = new Float32Array(streets)
  let k = 0
  for (let p = 0; p < stretches; p++) {
    first[p] = k
    for (let i = starts[p] + 1; i < starts[p + 1]; i++) {
      const [ax, ay] = [XY[2 * i - 2], XY[2 * i - 1]]
      const [dx, dy] = [XY[2 * i] - ax, XY[2 * i + 1] - ay]
      const len = Math.hypot(dx, dy)
      const n = cuts(i)
      for (let j = 0; j < n; j++, k++) {
        px[k] = ax + (dx * j) / n
        py[k] = ay + (dy * j) / n
        ux[k] = dx / len
        uy[k] = dy / len
        pm[k] = len / n
        district[k] = inDistrict[p]
        street[k] = ofStreet[p]
      }
      if (len) districts[inDistrict[p] - 1].m += len
      streetM[ofStreet[p]] += len
    }
  }
  first[stretches] = k

  // a grid of CELL squares, each with the pieces whose middle is in it
  const box = boxOf(districts.flatMap((d) => [d.box[0], d.box[1], d.box[2], d.box[3]]))
  const x0 = box[0] - 2 * CELL
  const y0 = box[1] - 2 * CELL
  const cols = Math.ceil((box[2] + 2 * CELL - x0) / CELL)
  const rows = Math.ceil((box[3] + 2 * CELL - y0) / CELL)
  const cellOf = (p: number) => {
    const c = Math.floor((px[p] + (ux[p] * pm[p]) / 2 - x0) / CELL)
    const r = Math.floor((py[p] + (uy[p] * pm[p]) / 2 - y0) / CELL)
    return Math.max(0, Math.min(rows - 1, r)) * cols + Math.max(0, Math.min(cols - 1, c))
  }
  const start = new Int32Array(cols * rows + 1)
  for (let p = 0; p < pieces; p++) start[cellOf(p) + 1]++
  for (let c = 0; c < cols * rows; c++) start[c + 1] += start[c]
  const items = new Int32Array(pieces)
  const fill = start.slice(0, -1)
  for (let p = 0; p < pieces; p++) items[fill[cellOf(p)]++] = p

  return {
    at: [lat0, lon0],
    districts,
    box,
    xy: XY,
    starts: Int32Array.from(starts),
    px,
    py,
    ux,
    uy,
    pm,
    first,
    district,
    street,
    streetM,
    grid: { x0, y0, cols, rows, start, items },
  }
}

/** Where your runs have taken you in Vienna. */
export interface Fog {
  /** how many runs went along each piece */
  runs: Uint16Array
  /** the runs that went along any street */
  ran: number
  /** the districts with DISTRICT_M of their streets run or more, the most run (by share) first */
  districts: { n: number; name: string; m: number; share: number }[]
  /** the streets with STREET_SHARE of them run or more */
  streets: number
  /** how many streets there are */
  of: number
}

/**
 * The pieces a step of an outline went along: their middle within NEAR_M of it (or PAST_M past either end) and going its
 * way, within 30°; where it turns, within CORNER_M and 50°.
 */
function piecesAlong(net: Streets, ax: number, ay: number, bx: number, by: number, turns: boolean): number[] {
  const { px, py, ux, uy, pm, grid } = net
  const len = Math.hypot(bx - ax, by - ay)
  if (len < 1 || len > JUMP_M) return []
  const vx = (bx - ax) / len
  const vy = (by - ay) / len
  const [within, along] = turns ? [CORNER_M, CORNER] : [NEAR_M, ALONG]
  const reach = CORNER_M + PIECE_M / 2
  const c0 = Math.max(0, Math.floor((Math.min(ax, bx) - reach - grid.x0) / CELL))
  const c1 = Math.min(grid.cols - 1, Math.floor((Math.max(ax, bx) + reach - grid.x0) / CELL))
  const r0 = Math.max(0, Math.floor((Math.min(ay, by) - reach - grid.y0) / CELL))
  const r1 = Math.min(grid.rows - 1, Math.floor((Math.max(ay, by) + reach - grid.y0) / CELL))
  const out: number[] = []
  for (let r = r0; r <= r1; r++)
    for (let c = c0; c <= c1; c++) {
      const cell = r * grid.cols + c
      for (let j = grid.start[cell]; j < grid.start[cell + 1]; j++) {
        const p = grid.items[j]
        const mx = px[p] + (ux[p] * pm[p]) / 2 - ax
        const my = py[p] + (uy[p] * pm[p]) / 2 - ay
        const t = mx * vx + my * vy
        if (t < -PAST_M || t > len + PAST_M || Math.abs(mx * vy - my * vx) > within || Math.abs(ux[p] * vx + uy[p] * vy) < along) continue
        out.push(p)
      }
    }
  return out
}

/** The streets a step ran along: MAJOR of the step went along their pieces, or most of a short street. */
function streetsAlong(net: Streets, pieces: number[], len: number): Set<number> {
  const m = new Map<number, number>()
  for (const p of pieces) m.set(net.street[p], (m.get(net.street[p]) ?? 0) + net.pm[p])
  return new Set([...m].filter(([s, got]) => got >= Math.min(MAJOR * len, SHORT * net.streetM[s])).map(([s]) => s))
}

/**
 * The pieces a line through these points lit, each step (100 m or less) at a time: the pieces it went along
 * (`piecesAlong`, wider where it turns), of the streets it ran along and of the streets the steps either side ran along,
 * so a street brushed at a junction or a corner stays dark. `lit` hears of a piece once a step, so maybe more than once.
 */
export function litAlong(net: Streets, xs: number[], ys: number[], lit: (p: number) => void) {
  // the way each step goes, to tell a turn from running straight on
  const cosTo = (i: number, j: number) => {
    if (j < 1 || j >= xs.length) return 1
    const [ax, ay, bx, by] = [xs[i] - xs[i - 1], ys[i] - ys[i - 1], xs[j] - xs[j - 1], ys[j] - ys[j - 1]]
    return (ax * bx + ay * by) / (Math.hypot(ax, ay) * Math.hypot(bx, by) || 1)
  }
  // each step's pieces, and the streets it ran along
  const found: number[][] = [[]]
  const ranAlong: Set<number>[] = [new Set()]
  for (let i = 1; i < xs.length; i++) {
    const ps = piecesAlong(net, xs[i - 1], ys[i - 1], xs[i], ys[i], Math.min(cosTo(i, i - 1), cosTo(i, i + 1)) < TURN)
    found.push(ps)
    ranAlong.push(streetsAlong(net, ps, Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1])))
  }
  for (let i = 1; i < found.length; i++)
    for (const p of found[i]) {
      const s = net.street[p]
      if (ranAlong[i].has(s) || ranAlong[i - 1].has(s) || ranAlong[i + 1]?.has(s)) lit(p)
    }
}

/** A run's outline: a point every 100 m, x0, y0, x1, y1, … whole metres east and north of `at`, its start rounded to 0.1°. */
export interface Outline {
  at: [number, number]
  route: number[]
}

/** Fog of war from your runs: those with an outline around Vienna, lit as `litBy` says. */
export function fogOf(net: Streets, activities: Activity[]): Fog {
  return litBy(
    net,
    activities.filter(aroundVienna).map((a) => ({ at: a.run!.at!, route: a.run!.route! })),
  )
}

/** Each outline lights the pieces `litAlong` says it went along. A piece counts once a run, however often it went by. */
export function litBy(net: Streets, outlines: Outline[]): Fog {
  const { px, pm } = net
  const pieces = px.length
  const runs = new Uint16Array(pieces)
  // the last run each piece was lit by, so one run lights it once
  const by = new Int32Array(pieces)
  const [lat0, lon0] = net.at
  const kx0 = kxAt(lat0)
  let run = 0
  let ran = 0

  for (const { at, route } of outlines) {
    run++
    const [la, lo] = at
    // the outline's metres, from where it's measured to where the map is
    const sx = kx0 / kxAt(la)
    const ox = (lo - lon0) * kx0
    const oy = (la - lat0) * KY
    const xs: number[] = []
    const ys: number[] = []
    for (let i = 0; i + 1 < route.length; i += 2) {
      xs.push(route[i] * sx + ox)
      ys.push(route[i + 1] + oy)
    }
    let lit = 0
    litAlong(net, xs, ys, (p) => {
      if (by[p] === run) return
      by[p] = run
      runs[p]++
      lit++
    })
    if (lit) ran++
  }

  const inDistrict = new Float64Array(net.districts.length + 1)
  const ofStreet = new Float64Array(net.streetM.length)
  for (let p = 0; p < pieces; p++)
    if (runs[p]) {
      inDistrict[net.district[p]] += pm[p]
      ofStreet[net.street[p]] += pm[p]
    }
  let streets = 0
  for (let s = 0; s < ofStreet.length; s++) if (ofStreet[s] > 0 && ofStreet[s] >= STREET_SHARE * net.streetM[s] - 0.01) streets++
  const districts = net.districts
    .filter((d) => inDistrict[d.n] >= DISTRICT_M)
    .map((d) => ({ n: d.n, name: d.name, m: inDistrict[d.n], share: inDistrict[d.n] / d.m }))
    .sort((a, b) => b.share - a.share)
  return { runs, ran, districts, streets, of: ofStreet.length }
}

/**
 * The streets run, as lines to draw: each stretch of pieces in a row run the same number of times one line, x0, y0, …,
 * with that number (up to `most`), so the streets run most can be drawn brightest.
 */
export function litLines(net: Streets, fog: Fog, most = 6): { k: number; xy: number[] }[] {
  const { px, py, ux, uy, pm, first } = net
  const out: { k: number; xy: number[] }[] = []
  for (let s = 0; s + 1 < first.length; s++) {
    let line: { k: number; xy: number[] } | undefined
    for (let p = first[s]; p < first[s + 1]; p++) {
      const k = Math.min(most, fog.runs[p])
      if (line && line.k !== k) line = undefined
      if (!k) continue
      if (!line) out.push((line = { k, xy: [px[p], py[p]] }))
      line.xy.push(px[p] + ux[p] * pm[p], py[p] + uy[p] * pm[p])
    }
  }
  return out
}

/** The district a point is in, if any. */
export function districtAt(net: Streets, x: number, y: number): District | undefined {
  return net.districts.find((d) => {
    if (x < d.box[0] || x > d.box[2] || y < d.box[1] || y > d.box[3]) return false
    const r = d.ring
    let inside = false
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2)
      if (r[i + 1] > y !== r[j + 1] > y && x < ((r[j] - r[i]) * (y - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) inside = !inside
    return inside
  })
}

/** Where a latitude and longitude is on the map, in metres. */
export function onMap(net: Streets, lat: number, lon: number): [number, number] {
  return [(lon - net.at[1]) * kxAt(net.at[0]), (lat - net.at[0]) * KY]
}
