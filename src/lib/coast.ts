// Close in, the run map draws OpenStreetMap's coastlines and borders, a cell of half a degree at a time. The server
// fetches each cell once, for the cells round where the runs went (netlify/lib/coast.ts), and the map asks for the
// ones in view. Both work the cells out the same way from the runs' outlines, so the map only asks for cells there are.

import { KY, kxAt } from './ghost'
import { fromWorld, toWorld, type Box } from './routes'

/** a cell's size (degrees): about 55 km north to south */
export const CELL = 0.5
/** a run's cells take in this much round where it went (m), so the coast just past it is there too when you zoom in */
const MARGIN_M = 10_000

/** A cell's name: its south-west corner, `51.5_-0.5` for 51.5–52° N and 0.5° W to 0°. */
export const cellName = (south: number, west: number) => `${south.toFixed(1)}_${west.toFixed(1)}`

/** A cell's south, west, north and east, or undefined for a name that isn't a cell's. */
export function cellBounds(name: string): [number, number, number, number] | undefined {
  const m = /^(-?\d{1,2}\.[05])_(-?\d{1,3}\.[05])$/.exec(name)
  if (!m) return undefined
  const [s, w] = [Number(m[1]), Number(m[2])]
  if (s < -90 || s > 90 - CELL || w < -180 || w > 180 - CELL || cellName(s, w) !== name) return undefined
  return [s, w, s + CELL, w + CELL]
}

/** The cells between two latitudes and two longitudes. */
function between(south: number, west: number, north: number, east: number): string[] {
  const row = (lat: number) => Math.floor(Math.max(-90, Math.min(90 - CELL, lat)) / CELL)
  const col = (lon: number) => Math.floor(Math.max(-180, Math.min(180 - CELL, lon)) / CELL)
  const out: string[] = []
  for (let r = row(south); r <= row(north); r++) for (let c = col(west); c <= col(east); c++) out.push(cellName(r * CELL, c * CELL))
  return out
}

/** The cells a box on the world map touches. */
export function cellsIn(box: Box): string[] {
  const [north, west] = fromWorld(box[0], box[1])
  const [south, east] = fromWorld(box[2], box[3])
  return between(south, west, north, east)
}

/** A cell's box on the world map. */
export function cellBox(name: string): Box | undefined {
  const b = cellBounds(name)
  if (!b) return undefined
  const [x0, y0] = toWorld(b[2], b[1])
  const [x1, y1] = toWorld(b[0], b[3])
  return [x0, y0, x1, y1]
}

/**
 * The cells the runs went near: every one within MARGIN_M of a run's outline, the cells with the most runs first, so
 * home comes before a holiday while they're fetched a few at a time.
 */
export function cellsOf(activities: readonly { sport: string; run?: { at?: [number, number]; route?: number[] } }[]): string[] {
  const runs = new Map<string, number>()
  for (const a of activities) {
    const at = a.run?.at
    const route = a.run?.route
    if (a.sport !== 'run' || !at || !route || route.length < 4) continue
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity]
    for (let i = 0; i + 1 < route.length; i += 2) {
      x0 = Math.min(x0, route[i])
      x1 = Math.max(x1, route[i])
      y0 = Math.min(y0, route[i + 1])
      y1 = Math.max(y1, route[i + 1])
    }
    const kx = kxAt(at[0])
    for (const c of between(at[0] + (y0 - MARGIN_M) / KY, at[1] + (x0 - MARGIN_M) / kx, at[0] + (y1 + MARGIN_M) / KY, at[1] + (x1 + MARGIN_M) / kx))
      runs.set(c, (runs.get(c) ?? 0) + 1)
  }
  return [...runs].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([c]) => c)
}
