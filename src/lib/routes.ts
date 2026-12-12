// Every run on one map. A run's summary keeps its outline: a point every 100 m, in metres east and north of where it
// started rounded to 0.1° (`RunSummary.route`, `at`). Runs from the same place and the places either side of it can
// be put in one frame and drawn together, with no map underneath: the streets run most come out brightest.

import type { Activity } from '../data/types'
import type { Streets } from './fog'
import { KY, kxAt } from './ghost'

export interface RunMap {
  /** the place it's measured from: a start rounded to 0.1°, latitude and longitude */
  at: [number, number]
  /** each run's outline, x0, y0, x1, y1, … metres east and north of `at` */
  routes: number[][]
  /** where most of the runs start, when at least HOME_RUNS start within HOME_M of each other */
  home?: [number, number]
  /** what they all fit in: west, south, east, north */
  box: [number, number, number, number]
  runs: number
  /** their distance in all, km */
  km: number
}

/** a start this close to most of the others is one of them (m) */
const HOME_M = 300
/** starts it takes to call a place home */
const HOME_RUNS = 3
/** a run that starts further from home than this (m) was somewhere else: a holiday, a race in another city */
const NEAR_M = 15_000
/** runs it takes to draw a map at all */
const LEAST = 3

const hyp = (dx: number, dy: number) => Math.sqrt(dx * dx + dy * dy)

/**
 * The runs with an outline, around where most of them are: those starting in the place most runs are measured from
 * (a start rounded to 0.1°) or one either side of it, and then within NEAR_M of where most of them start. The rest
 * were run elsewhere and are left off, so the map stays on the streets you run. None with fewer than LEAST runs.
 */
export function runMapOf(activities: Activity[]): RunMap | undefined {
  const runs = activities.filter((a) => a.sport === 'run' && a.run?.at && (a.run.route?.length ?? 0) >= 4)
  if (runs.length < LEAST) return undefined
  // the place most runs are measured from
  const count = new Map<string, number>()
  for (const a of runs) count.set(a.run!.at!.join(), (count.get(a.run!.at!.join()) ?? 0) + 1)
  const [lat0, lon0] = [...count.entries()]
    .reduce((b, e) => (e[1] > b[1] ? e : b))[0]
    .split(',')
    .map(Number)
  const kx = kxAt(lat0)
  // every outline from there and the places either side, moved into its frame
  const near = runs.flatMap((a) => {
    const [la, lo] = a.run!.at!
    if (Math.abs(la - lat0) > 0.1 + 1e-6 || Math.abs(lo - lon0) > 0.1 + 1e-6) return []
    const dx = Math.round((lo - lon0) * kx)
    const dy = Math.round((la - lat0) * KY)
    return [{ a, pts: a.run!.route!.map((m, i) => m + (i % 2 ? dy : dx)) }]
  })
  // home: the start with the most others close to it, when enough are
  let home: [number, number] | undefined
  let most = 0
  for (const r of near) {
    const by = near.filter((o) => hyp(o.pts[0] - r.pts[0], o.pts[1] - r.pts[1]) <= HOME_M)
    if (by.length > most) {
      most = by.length
      home = [Math.round(by.reduce((t, o) => t + o.pts[0], 0) / by.length), Math.round(by.reduce((t, o) => t + o.pts[1], 0) / by.length)]
    }
  }
  if (most < HOME_RUNS) home = undefined
  // the runs that started around here
  const centre = home ?? [near.map((r) => r.pts[0]).sort((a, b) => a - b)[near.length >> 1], near.map((r) => r.pts[1]).sort((a, b) => a - b)[near.length >> 1]]
  const kept = near.filter((r) => hyp(r.pts[0] - centre[0], r.pts[1] - centre[1]) <= NEAR_M)
  if (kept.length < LEAST) return undefined
  const box: RunMap['box'] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const { pts } of kept)
    for (let i = 0; i + 1 < pts.length; i += 2) {
      box[0] = Math.min(box[0], pts[i])
      box[1] = Math.min(box[1], pts[i + 1])
      box[2] = Math.max(box[2], pts[i])
      box[3] = Math.max(box[3], pts[i + 1])
    }
  return { at: [lat0, lon0], routes: kept.map((r) => r.pts), home, box, runs: kept.length, km: Math.round(kept.reduce((t, r) => t + (r.a.distanceM ?? 0), 0) / 1000) }
}

// ---- the world map: every run wherever it was, to move about on

/** west, north, east, south on the world map */
export type Box = [number, number, number, number]

/** A point on the world map: Web Mercator, x east and y south, each 0–1 across the world. */
export function toWorld(lat: number, lon: number): [number, number] {
  const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180)
  return [(lon + 180) / 360, 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)]
}

/** A line on the world map, x0, y0, x1, y1, …, and the box it fits in. */
export interface WorldLine {
  xy: Float64Array
  box: Box
}

const boxOf = (xy: ArrayLike<number>): Box => {
  const b: Box = [Infinity, Infinity, -Infinity, -Infinity]
  for (let i = 0; i + 1 < xy.length; i += 2) {
    b[0] = Math.min(b[0], xy[i])
    b[1] = Math.min(b[1], xy[i + 1])
    b[2] = Math.max(b[2], xy[i])
    b[3] = Math.max(b[3], xy[i + 1])
  }
  return b
}

/** A run's outline on the world map: its metres from where it started, rounded, turned back into latitude and longitude. */
function onWorld(at: [number, number], route: number[]): WorldLine {
  const kx = kxAt(at[0])
  const xy = new Float64Array(route.length)
  for (let i = 0; i + 1 < route.length; i += 2) {
    const [x, y] = toWorld(at[0] + route[i + 1] / KY, at[1] + route[i] / kx)
    xy[i] = x
    xy[i + 1] = y
  }
  return { xy, box: boxOf(xy) }
}

/** runs starting this close to each other (m), or to a run that does, were run in one place */
const PLACE_M = 30_000

/** Where runs were: a box round them on the world map, its middle, and how many. */
export interface Place {
  box: Box
  x: number
  y: number
  runs: number
}

export interface RunWorld {
  /** every run with an outline, wherever it was */
  runs: WorldLine[]
  /** the places they were run in, the most runs first */
  places: Place[]
  /** where the map opens: the runs the Run tab draws, around home, or else the place with the most runs */
  start: Box
}

/**
 * Every run with an outline on one world map, to move about on: home, and the places run in away from it (a holiday,
 * a race in another city), each a cluster of runs starting within PLACE_M of one another. It opens on home's runs.
 */
export function runWorldOf(activities: Activity[]): RunWorld | undefined {
  const runs = activities.filter((a) => a.sport === 'run' && a.run?.at && (a.run.route?.length ?? 0) >= 4)
  if (!runs.length) return undefined
  const lines = runs.map((a) => onWorld(a.run!.at!, a.run!.route!))
  // where each started, in latitude and longitude, to tell places apart
  const starts = runs.map((a) => {
    const [la, lo] = a.run!.at!
    return [la + a.run!.route![1] / KY, lo + a.run!.route![0] / kxAt(la)]
  })
  const apart = (i: number, j: number) => hyp((starts[i][1] - starts[j][1]) * kxAt(starts[i][0]), (starts[i][0] - starts[j][0]) * KY)
  // one place for each group of runs that start near each other, linked one to the next
  const group = runs.map((_, i) => i)
  const root = (i: number): number => (group[i] === i ? i : (group[i] = root(group[i])))
  for (let i = 0; i < runs.length; i++) for (let j = i + 1; j < runs.length; j++) if (apart(i, j) <= PLACE_M) group[root(i)] = root(j)
  const byPlace = new Map<number, number[]>()
  runs.forEach((_, i) => byPlace.set(root(i), [...(byPlace.get(root(i)) ?? []), i]))
  const places = [...byPlace.values()]
    .map((idx): Place => {
      const box: Box = [Infinity, Infinity, -Infinity, -Infinity]
      for (const i of idx) {
        const b = lines[i].box
        box[0] = Math.min(box[0], b[0])
        box[1] = Math.min(box[1], b[1])
        box[2] = Math.max(box[2], b[2])
        box[3] = Math.max(box[3], b[3])
      }
      return { box, x: (box[0] + box[2]) / 2, y: (box[1] + box[3]) / 2, runs: idx.length }
    })
    .sort((a, b) => b.runs - a.runs)
  // it opens where the Run tab's drawing is: home and the runs around it
  const home = runMapOf(activities)
  const start: Box = home
    ? (() => {
        const kx = kxAt(home.at[0])
        const [x0, y0] = toWorld(home.at[0] + home.box[3] / KY, home.at[1] + home.box[0] / kx)
        const [x1, y1] = toWorld(home.at[0] + home.box[1] / KY, home.at[1] + home.box[2] / kx)
        return [x0, y0, x1, y1]
      })()
    : places[0].box
  return { runs: lines, places, start }
}

/** A point on the world map back in latitude and longitude. */
export function fromWorld(x: number, y: number): [number, number] {
  return [(Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI, x * 360 - 180]
}

/** A square of Vienna's streets on the world map: its stretches one after another, x0, y0, x1, y1, …, where each starts. */
export interface StreetTile {
  xy: Float64Array
  /** where each stretch's points start, with one past the last at the end */
  starts: Int32Array
  box: Box
}

/** the side of a square of streets (m): the map only draws the squares in view */
const STREET_TILE_M = 2000

/**
 * Vienna's streets, as fog of war has them (src/lib/fog.ts), on the world map: put back into latitude and longitude
 * from where they're measured, the way a run's outline is (`onWorld`), so the two meet at street level. In squares by
 * where each stretch starts.
 */
export function streetsOnWorld(net: Pick<Streets, 'at' | 'xy' | 'starts'>, side = STREET_TILE_M): StreetTile[] {
  const [lat0, lon0] = net.at
  const kx = kxAt(lat0)
  const squares = new Map<string, number[]>()
  for (let s = 0; s + 1 < net.starts.length; s++) {
    const i = 2 * net.starts[s]
    const key = `${Math.floor(net.xy[i] / side)} ${Math.floor(net.xy[i + 1] / side)}`
    const list = squares.get(key)
    if (list) list.push(s)
    else squares.set(key, [s])
  }
  return [...squares.values()].map((stretches) => {
    const starts = new Int32Array(stretches.length + 1)
    let n = 0
    stretches.forEach((s, k) => {
      starts[k] = n
      n += net.starts[s + 1] - net.starts[s]
    })
    starts[stretches.length] = n
    const xy = new Float64Array(2 * n)
    let j = 0
    for (const s of stretches)
      for (let i = net.starts[s]; i < net.starts[s + 1]; i++) {
        const [x, y] = toWorld(lat0 + net.xy[2 * i + 1] / KY, lon0 + net.xy[2 * i] / kx)
        xy[j++] = x
        xy[j++] = y
      }
    return { xy, starts, box: boxOf(xy) }
  })
}

/** the size of a tile of the finer outlines (degrees), as scripts/countries.mjs cuts them */
export const TILE = 10

/**
 * The tiles of the finer outlines (src/data/countries-10m/) a box on the world map touches, by name: each is named
 * after its south-west corner, `30_30` for 30–40° N and 30–40° E.
 */
export function tilesIn(box: Box): string[] {
  const [north, west] = fromWorld(box[0], box[1])
  const [south, east] = fromWorld(box[2], box[3])
  const row = (lat: number) => Math.max(0, Math.min(180 / TILE - 1, Math.floor((lat + 90) / TILE)))
  const col = (lon: number) => Math.max(0, Math.min(360 / TILE - 1, Math.floor((lon + 180) / TILE)))
  const out: string[] = []
  for (let r = row(south); r <= row(north); r++) for (let c = col(west); c <= col(east); c++) out.push(`${r * TILE - 90}_${c * TILE - 180}`)
  return out
}

/**
 * Country outlines kept as text (scripts/countries.mjs): src/data/countries.txt for the world, and a tile of
 * src/data/countries-10m/ for closer in. The quantization is on the first line, then an outline a line, its quantized
 * steps in Google's polyline encoding. Each comes back on the world map.
 */
export function outlinesOf(text: string): WorldLine[] {
  const [head, ...rest] = text.split('\n')
  const [sx, sy, tx, ty] = head.split(' ').map(Number)
  const out: WorldLine[] = []
  const keep = (pts: number[]) => {
    if (pts.length >= 4) {
      const xy = Float64Array.from(pts)
      out.push({ xy, box: boxOf(xy) })
    }
  }
  for (const line of rest) {
    if (!line) continue
    let pts: number[] = []
    let i = 0
    let qx = 0
    let qy = 0
    let odd = false
    let was: [number, number] | undefined
    while (i < line.length) {
      // one whole number: five bits a character, the sign zig-zagged into the lowest bit
      let n = 0
      let shift = 0
      let c: number
      do {
        c = line.charCodeAt(i++) - 63
        n |= (c & 0x1f) << shift
        shift += 5
      } while (c >= 0x20)
      const v = n & 1 ? ~(n >> 1) : n >> 1
      if (!odd) qx += v
      else {
        qy += v
        const [lat, lon] = [qy * sy + ty, qx * sx + tx]
        // the edges the data needs and a map doesn't: Antarctica's along the bottom of the world, a line round the
        // back of it from one side to the other, and one running along the 180° meridian. Each breaks the line there
        const edge = lat < -84 || (was && (Math.abs(lon - was[1]) > 180 || (Math.abs(lon) > 179.99 && Math.abs(was[1]) > 179.99)))
        if (edge) {
          keep(pts)
          pts = []
        }
        if (lat >= -84) pts.push(...toWorld(lat, lon))
        was = [lat, lon]
      }
      odd = !odd
    }
    keep(pts)
  }
  return out
}
