// OpenStreetMap's coastlines and land borders for the run map close in, a cell of half a degree at a time
// (src/lib/coast.ts), from a public Overpass server. Only the cell's corners go out. What comes back is cut to the
// cell, thinned to under a pixel at the map's closest and kept the way the map's other outlines are
// (scripts/countries.mjs): the grid on the first line, then an outline a line, its steps in Google's polyline encoding.

import { cellBounds } from '../../src/lib/coast'

/** public Overpass servers, tried in turn: the main one, and another when that one's full */
export const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter']
/** bump when what's fetched or how it's kept changes, and every cell is fetched again */
export const COAST_LINES = 1
/** the grid the points are kept on (degrees): about a metre */
const Q = 1e-5
/** a point is dropped when the line without it passes this close (m): under a pixel at the map's closest */
const THIN_M = 2
const KY = 110_540

/** A cell as it's stored, under coast/<cell>. */
export interface StoredCoast {
  v: number
  at: string
  text: string
}

type Pt = [number, number]

interface Answer {
  elements?: { type?: string; geometry?: ({ lat?: number; lon?: number } | null)[] }[]
  remark?: string
}

/**
 * What's asked for a cell: the coastline, and the borders between countries that run over land. The borders out at
 * sea (12 nautical miles off the coast) are left out. The ways carry these tags themselves, so the countries'
 * relations aren't asked for, which would make the server read every border of every country in the cell.
 */
export function coastQuery(cell: string): string {
  const [s, w, n, e] = cellBounds(cell)!
  const box = `${s},${w},${n},${e}`
  return `[out:json][timeout:20];(way["natural"="coastline"](${box});way["boundary"="administrative"]["admin_level"="2"]["maritime"!="yes"](${box}););out geom;`
}

/** A cell's lines from what the Overpass server answered, as the text that's stored. */
export function coastText(cell: string, answer: Answer): string {
  const [s, w, n, e] = cellBounds(cell)!
  const kx = 111_320 * Math.cos((((s + n) / 2) * Math.PI) / 180)
  const lines: string[] = []
  for (const el of answer.elements ?? []) {
    if (el.type !== 'way' || !Array.isArray(el.geometry)) continue
    // a point it couldn't place comes as null: the line breaks there
    let stretch: Pt[] = []
    const flush = () => {
      for (const piece of clip(stretch, [w, s, e, n])) {
        const text = encoded(thinned(piece, kx), w, s)
        if (text) lines.push(text)
      }
      stretch = []
    }
    for (const p of el.geometry) {
      if (p && typeof p.lat === 'number' && typeof p.lon === 'number' && Number.isFinite(p.lat) && Number.isFinite(p.lon)) stretch.push([p.lon, p.lat])
      else flush()
    }
    flush()
  }
  return [[Q, Q, w, s].join(' '), ...lines].join('\n') + '\n'
}

/** a full server is asked again after these waits (ms), while there's time: it asks to be, backing off each time */
const BACKOFF = [1_000, 2_000, 4_000]
/** what a server answers when it's full: too many asks, or every worker busy and the queue full */
const FULL = new Set([429, 502, 503, 504])
const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

/**
 * A cell's lines, from the first Overpass server that answers properly. The public servers are often full, and say
 * to ask again in a moment, so a full one is asked again a few times before the next is tried; a broken one can
 * answer 200 with a page of HTML, so an answer only counts when it's the data asked for.
 */
export async function fetchCoast(cell: string, opts: { fetch?: typeof fetch; timeoutMs: number; wait?: (ms: number) => Promise<void> }): Promise<string> {
  const f = opts.fetch ?? fetch
  const wait = opts.wait ?? pause
  const until = Date.now() + opts.timeoutMs
  const failed: string[] = []
  for (const url of OVERPASS) {
    for (let tries = 0; ; tries++) {
      const ms = until - Date.now()
      if (ms < 1_000) break
      try {
        const res = await f(url, {
          method: 'POST',
          // a generic name: nothing about whose map this is
          headers: { 'user-agent': 'map-data-script' },
          body: new URLSearchParams({ data: coastQuery(cell) }),
          signal: AbortSignal.timeout(ms),
        })
        if (!res.ok) {
          // full: ask again after a wait, if there's time for the wait and an answer after it
          const backoff = BACKOFF[tries]
          if (FULL.has(res.status) && backoff !== undefined && until - Date.now() >= backoff + 2_000) {
            await wait(backoff)
            continue
          }
          throw new Error(`answered ${res.status}`)
        }
        const answer = (await res.json().catch(() => null)) as Answer | null
        if (!answer || !Array.isArray(answer.elements)) throw new Error('answered without the data')
        // a query that ran out of time or memory still answers 200, with what it had and a remark saying so
        if (answer.remark && /error/i.test(answer.remark)) throw new Error(answer.remark)
        return coastText(cell, answer)
      } catch (e) {
        failed.push(`${new URL(url).host} ${e instanceof Error ? e.message : String(e)}`)
        break
      }
    }
  }
  throw new Error(`The map service failed: ${failed.join('; ') || 'no time left'}`)
}

/** The parts of a line inside a box (west, south, east, north), each cut where it crosses the edge. */
export function clip(line: Pt[], [x0, y0, x1, y1]: [number, number, number, number]): Pt[][] {
  const out: Pt[][] = []
  let piece: Pt[] = []
  const end = () => {
    if (piece.length >= 2) out.push(piece)
    piece = []
  }
  for (let i = 0; i + 1 < line.length; i++) {
    const [ax, ay] = line[i]
    const [bx, by] = line[i + 1]
    const dx = bx - ax
    const dy = by - ay
    // Liang–Barsky: how far along the segment it comes into the box and goes out of it
    let t0 = 0
    let t1 = 1
    let inside = true
    for (const [p, q] of [
      [-dx, ax - x0],
      [dx, x1 - ax],
      [-dy, ay - y0],
      [dy, y1 - ay],
    ]) {
      if (p === 0) {
        if (q < 0) inside = false
      } else if (p < 0) t0 = Math.max(t0, q / p)
      else t1 = Math.min(t1, q / p)
    }
    if (!inside || t0 > t1) {
      end()
      continue
    }
    if (t0 > 0) end()
    if (!piece.length) piece.push(t0 > 0 ? [ax + t0 * dx, ay + t0 * dy] : line[i])
    piece.push(t1 < 1 ? [ax + t1 * dx, ay + t1 * dy] : line[i + 1])
    if (t1 < 1) end()
  }
  end()
  return out
}

/** A line without the points it can do without: what's kept is never further than THIN_M from what was there (Douglas–Peucker). */
export function thinned(line: Pt[], kx: number): Pt[] {
  if (line.length <= 2) return line
  const keep = new Uint8Array(line.length)
  keep[0] = keep[line.length - 1] = 1
  const stack: [number, number][] = [[0, line.length - 1]]
  while (stack.length) {
    const [a, b] = stack.pop()!
    const [ax, ay] = [line[a][0] * kx, line[a][1] * KY]
    const [vx, vy] = [line[b][0] * kx - ax, line[b][1] * KY - ay]
    const len2 = vx * vx + vy * vy
    let worst = THIN_M
    let at = -1
    for (let i = a + 1; i < b; i++) {
      const [px, py] = [line[i][0] * kx - ax, line[i][1] * KY - ay]
      const t = len2 ? Math.max(0, Math.min(1, (px * vx + py * vy) / len2)) : 0
      const d = Math.hypot(px - t * vx, py - t * vy)
      if (d > worst) {
        worst = d
        at = i
      }
    }
    if (at >= 0) {
      keep[at] = 1
      stack.push([a, at], [at, b])
    }
  }
  return line.filter((_, i) => keep[i])
}

/** One whole number in Google's polyline encoding: zig-zag for the sign, then five bits a character from '?'. */
function code(v: number): string {
  let n = v < 0 ? ~(v << 1) : v << 1
  let out = ''
  while (n >= 0x20) {
    out += String.fromCharCode((0x20 | (n & 0x1f)) + 63)
    n >>= 5
  }
  return out + String.fromCharCode(n + 63)
}

/** A line on the grid, counted from the cell's south-west corner, as polyline steps; nothing when it comes to a point. */
function encoded(line: Pt[], west: number, south: number): string {
  let [qx, qy] = [0, 0]
  let out = ''
  let n = 0
  for (const [lon, lat] of line) {
    const x = Math.round((lon - west) / Q)
    const y = Math.round((lat - south) / Q)
    if (n && x === qx && y === qy) continue
    out += code(x - qx) + code(y - qy)
    ;[qx, qy] = [x, y]
    n++
  }
  return n >= 2 ? out : ''
}
