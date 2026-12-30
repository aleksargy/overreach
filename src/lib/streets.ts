// Vienna's streets, for the run map: zoomed in on the city they come in faintly under the runs. They're OpenStreetMap's
// named streets and paths you can run on, put into src/data/vienna.txt by scripts/vienna.mjs. Pure logic, no React.

import type { Activity } from '../data/types'

/** a run measured from in here (its start rounded to 0.1°) may have been in Vienna: south, west, north, east */
const AROUND: [number, number, number, number] = [48, 16.1, 48.4, 16.7]

/** Vienna's streets: every stretch of every street, in metres east and north of where they're measured from. */
export interface Streets {
  /** where the metres are measured from, latitude and longitude */
  at: [number, number]
  /** every stretch's points, x0, y0, x1, y1, …, and where each stretch's points start, with one past the last at the end */
  xy: Float32Array
  starts: Int32Array
}

/** Whether a run could have been in Vienna: it has an outline, measured from somewhere around the city. */
export function aroundVienna(a: Activity): boolean {
  const at = a.sport === 'run' ? a.run?.at : undefined
  return !!at && (a.run?.route?.length ?? 0) >= 4 && at[0] >= AROUND[0] && at[0] <= AROUND[2] && at[1] >= AROUND[1] && at[1] <= AROUND[3]
}

/** A line from the file: whole units in Google's polyline encoding, its first point and then each step, from `from`. */
function decodeInto(s: string, from: number, unit: number, out: number[]) {
  let x = 0
  let y = 0
  let i = from
  const next = () => {
    let shift = 0
    let v = 0
    let b: number
    do {
      b = s.charCodeAt(i++) - 63
      v |= (b & 0x1f) << shift
      shift += 5
    } while (b >= 0x20)
    return v & 1 ? ~(v >> 1) : v >> 1
  }
  while (i < s.length) {
    x += next()
    y += next()
    out.push(x * unit, y * unit)
  }
}

/**
 * Vienna's streets from src/data/vienna.txt (scripts/vienna.mjs says how it's laid out). The file starts with the
 * city's districts, a line each, which nothing reads any more; each stretch after them starts with a character for
 * its district, skipped here.
 */
export function streetsOf(text: string): Streets {
  const lines = text.split('\n')
  const [lat0, lon0, unit, districts] = lines[0].split(' ').map(Number)
  const xy: number[] = []
  const starts: number[] = []
  for (let i = districts + 1; i < lines.length; i++) {
    if (!lines[i]) continue
    for (const part of lines[i].split(' ')) {
      starts.push(xy.length / 2)
      decodeInto(part, 1, unit, xy)
    }
  }
  starts.push(xy.length / 2)
  return { at: [lat0, lon0], xy: Float32Array.from(xy), starts: Int32Array.from(starts) }
}
