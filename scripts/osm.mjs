// What the scripts that read Vienna from OpenStreetMap and Stadt Wien share: where the metres are measured from, the
// downloads, and the geometry and encoding the files are written with. Used by scripts/vienna.mjs (fog of war's streets)
// and scripts/vienna-ways.mjs (the ways a planned run can take).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const OVERPASS_URL = 'https://overpass-api.de/api/interpreter'
/** a plain client name: nothing about whose app this is goes out */
const AGENT = 'street-map-build/1.0'

/** the frame: metres east and north of here, as the run outlines are measured (src/lib/ghost.ts) */
export const LAT0 = 48.22
export const LON0 = 16.38
export const KY = 110_540
export const KX = 111_320 * Math.cos((LAT0 * Math.PI) / 180)

export const toXY = (lat, lon) => [(lon - LON0) * KX, (lat - LAT0) * KY]

/** A download, kept in the folder given (if any) so a script can be run again without asking twice. */
export function downloads(keep) {
  if (keep) mkdirSync(keep, { recursive: true })
  return async function fetched(name, url, body) {
    const file = keep && join(keep, name)
    if (file && existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'))
    for (let wait = 30; ; wait *= 2) {
      const r = await fetch(url, { method: body ? 'POST' : 'GET', body, headers: { 'user-agent': AGENT, ...(body && { 'content-type': 'application/x-www-form-urlencoded' }) } })
      const text = await r.text()
      if (r.ok && text.startsWith('{')) {
        if (file) writeFileSync(file, text)
        return JSON.parse(text)
      }
      if (wait > 480) throw new Error(`${name}: ${r.status} ${text.slice(0, 300)}`)
      console.log(`${name}: ${r.status}, trying again in ${wait} s`)
      await new Promise((ok) => setTimeout(ok, wait * 1000))
    }
  }
}

/** Douglas–Peucker on x0, y0, x1, y1, …: drops the points within tol metres of the line through the ones kept */
export function simplify(pts, tol) {
  const n = pts.length / 2
  if (n < 3) return pts
  const kept = new Uint8Array(n)
  kept[0] = kept[n - 1] = 1
  const stack = [[0, n - 1]]
  while (stack.length) {
    const [a, b] = stack.pop()
    let far = -1
    let most = tol
    for (let i = a + 1; i < b; i++) {
      const d = toSegment(pts[2 * i], pts[2 * i + 1], pts[2 * a], pts[2 * a + 1], pts[2 * b], pts[2 * b + 1])
      if (d > most) {
        most = d
        far = i
      }
    }
    if (far >= 0) {
      kept[far] = 1
      stack.push([a, far], [far, b])
    }
  }
  const out = []
  for (let i = 0; i < n; i++) if (kept[i]) out.push(pts[2 * i], pts[2 * i + 1])
  return out
}

export function toSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax
  const dy = by - ay
  const l2 = dx * dx + dy * dy
  const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0
  return Math.hypot(px - ax - t * dx, py - ay - t * dy)
}

export function inside(ring, x, y) {
  let on = false
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const [xi, yi, xj, yj] = [ring[i], ring[i + 1], ring[j], ring[j + 1]]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) on = !on
  }
  return on
}

export const boxOf = (pts) => {
  const b = [Infinity, Infinity, -Infinity, -Infinity]
  for (let i = 0; i < pts.length; i += 2) {
    b[0] = Math.min(b[0], pts[i])
    b[1] = Math.min(b[1], pts[i + 1])
    b[2] = Math.max(b[2], pts[i])
    b[3] = Math.max(b[3], pts[i + 1])
  }
  return b
}

/** One whole number in Google's polyline encoding: zig-zag for the sign, then five bits a character from '?'. */
export function encode(v) {
  let n = v < 0 ? ~(v << 1) : v << 1
  let out = ''
  while (n >= 0x20) {
    out += String.fromCharCode((0x20 | (n & 0x1f)) + 63)
    n >>= 5
  }
  return out + String.fromCharCode(n + 63)
}

/** Google's polyline encoding back to whole numbers */
export function decode(text) {
  const out = []
  for (let i = 0; i < text.length;) {
    let [n, shift, c] = [0, 0, 0]
    do {
      c = text.charCodeAt(i++) - 63
      n |= (c & 0x1f) << shift
      shift += 5
    } while (c >= 0x20)
    out.push(n & 1 ? ~(n >> 1) : n >> 1)
  }
  return out
}

/** a line in whole units, its first point and then each step, leaving out steps of nothing */
export function lineText(pts, unit) {
  let out = ''
  let [x, y] = [0, 0]
  let n = 0
  for (let i = 0; i < pts.length; i += 2) {
    const [ux, uy] = [Math.round(pts[i] / unit), Math.round(pts[i + 1] / unit)]
    if (n && ux === x && uy === y) continue
    out += encode(ux - x) + encode(uy - y)
    ;[x, y] = [ux, uy]
    n++
  }
  return n >= 2 ? out : ''
}
