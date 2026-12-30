// Vienna's streets, for the run map, which draws them faintly under the runs close in (src/lib/streets.ts), and the
// city's districts, from when fog of war read both: nothing reads the districts now, but the file keeps its layout and
// each street is still cut where it crosses into another. The districts are Stadt Wien's own boundaries (open data,
// CC BY 4.0, "Stadt Wien – data.wien.gv.at"); the streets are OpenStreetMap's named streets and paths you can run on (ODbL,
// "© OpenStreetMap contributors"), from the Overpass API. Written to src/data/vienna.txt:
//
//   48.22 16.38 2 23                      where the metres are measured from (latitude, longitude), metres a unit, districts
//   1<tab>Innere Stadt<tab>x,y<tab>ring   a district a line: its number, name, where its number is drawn, its outline
//   !<line> !<line> "<line>               then a street a line: its stretches, each the district it's in (a character
//                                          from '!', district 1) and its points in Google's polyline encoding, the first
//                                          point in whole units east and north, then each step from the one before
//
// A street is a name: the ways that carry it and lie within STREET_M of each other, so both sides of a dual carriageway
// and the ways a street is split into are one street. Ways are cut where they cross into another district.
//
// Run it again only to bring the streets up to date: node scripts/vienna.mjs [folder to keep the downloads in]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const DISTRICTS_URL = 'https://data.wien.gv.at/daten/geo?service=WFS&request=GetFeature&version=1.1.0&typeName=ogdwien:BEZIRKSGRENZEOGD&srsName=EPSG:4326&outputFormat=json'
const OVERPASS_URL = 'https://overpass-api.de/api/interpreter'
/** a plain client name: nothing about whose app this is goes out */
const AGENT = 'street-map-build/1.0'

/** the frame: metres east and north of here, as the run outlines are measured (src/lib/ghost.ts) */
const LAT0 = 48.22
const LON0 = 16.38
const KY = 110_540
const KX = 111_320 * Math.cos((LAT0 * Math.PI) / 180)
/** metres a unit in the file */
const UNIT = 2
/** how far a street's line may stray from OSM's (m), and a district's outline */
const STREET_TOL = 2
const RING_TOL = 4
/** ways with one name this close to each other are one street (m) */
const STREET_M = 250

/** what you can run on, when it has a name */
const RUNNABLE = new Set([
  'primary',
  'secondary',
  'tertiary',
  'unclassified',
  'residential',
  'living_street',
  'service',
  'pedestrian',
  'footway',
  'path',
  'cycleway',
  'track',
  'bridleway',
])
/** service roads that aren't streets: a car park's aisles, a drive, a drive-through, the way in for ambulances */
const NOT_STREETS = /^(parking_aisle|driveway|drive-through|emergency_access)$/

const keep = process.argv[2]
if (keep) mkdirSync(keep, { recursive: true })

/** a download, kept in the folder given (if any) so the script can be run again without asking twice */
async function fetched(name, url, body) {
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

const toXY = (lat, lon) => [(lon - LON0) * KX, (lat - LAT0) * KY]

/** Douglas–Peucker on x0, y0, x1, y1, …: drops the points within tol metres of the line through the ones kept */
function simplify(pts, tol) {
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

function toSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax
  const dy = by - ay
  const l2 = dx * dx + dy * dy
  const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0
  return Math.hypot(px - ax - t * dx, py - ay - t * dy)
}

function inside(ring, x, y) {
  let on = false
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const [xi, yi, xj, yj] = [ring[i], ring[i + 1], ring[j], ring[j + 1]]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) on = !on
  }
  return on
}

const boxOf = (pts) => {
  const b = [Infinity, Infinity, -Infinity, -Infinity]
  for (let i = 0; i < pts.length; i += 2) {
    b[0] = Math.min(b[0], pts[i])
    b[1] = Math.min(b[1], pts[i + 1])
    b[2] = Math.max(b[2], pts[i])
    b[3] = Math.max(b[3], pts[i + 1])
  }
  return b
}

/** where a district's number goes: the point inside it furthest from its edge, on a 50 m grid */
function labelOf(ring) {
  const [x0, y0, x1, y1] = boxOf(ring)
  let best = [(x0 + x1) / 2, (y0 + y1) / 2]
  let most = -1
  for (let x = x0; x <= x1; x += 50)
    for (let y = y0; y <= y1; y += 50) {
      if (!inside(ring, x, y)) continue
      let d = Infinity
      for (let i = 2; i < ring.length && d > most; i += 2) d = Math.min(d, toSegment(x, y, ring[i - 2], ring[i - 1], ring[i], ring[i + 1]))
      if (d > most) {
        most = d
        best = [x, y]
      }
    }
  return best
}

/** One whole number in Google's polyline encoding: zig-zag for the sign, then five bits a character from '?'. */
function encode(v) {
  let n = v < 0 ? ~(v << 1) : v << 1
  let out = ''
  while (n >= 0x20) {
    out += String.fromCharCode((0x20 | (n & 0x1f)) + 63)
    n >>= 5
  }
  return out + String.fromCharCode(n + 63)
}

/** a line in whole units, its first point and then each step, leaving out steps of nothing */
function lineText(pts) {
  let out = ''
  let [x, y] = [0, 0]
  let n = 0
  for (let i = 0; i < pts.length; i += 2) {
    const [ux, uy] = [Math.round(pts[i] / UNIT), Math.round(pts[i + 1] / UNIT)]
    if (n && ux === x && uy === y) continue
    out += encode(ux - x) + encode(uy - y)
    ;[x, y] = [ux, uy]
    n++
  }
  return n >= 2 ? out : ''
}

// ---- the districts

const geo = await fetched('districts.json', DISTRICTS_URL)
const districts = geo.features
  .map((f) => {
    const ring = f.geometry.coordinates[0].flatMap(([lon, lat]) => toXY(lat, lon))
    return { n: f.properties.BEZNR, name: f.properties.NAMEK, ring, box: boxOf(ring) }
  })
  .sort((a, b) => a.n - b.n)
if (districts.length !== 23 || districts.some((d, i) => d.n !== i + 1)) throw new Error('expected districts 1 to 23')
const [south, west] = [Math.min(...districts.map((d) => d.box[1])) / KY + LAT0, Math.min(...districts.map((d) => d.box[0])) / KX + LON0]
const [north, east] = [Math.max(...districts.map((d) => d.box[3])) / KY + LAT0, Math.max(...districts.map((d) => d.box[2])) / KX + LON0]

const districtAt = (x, y) => {
  for (const d of districts) if (x >= d.box[0] && x <= d.box[2] && y >= d.box[1] && y <= d.box[3] && inside(d.ring, x, y)) return d.n
  return 0
}

// ---- the streets

const bbox = [south - 0.002, west - 0.002, north + 0.002, east + 0.002].map((v) => v.toFixed(4)).join(',')
const query = `[out:json][timeout:300];way["highway"]["name"](${bbox});out tags geom qt;`
const osm = await fetched('streets.json', OVERPASS_URL, new URLSearchParams({ data: query }).toString())

const skipped = new Map()
const skip = (why) => skipped.set(why, (skipped.get(why) ?? 0) + 1)
const runnable = (t) => {
  if (!RUNNABLE.has(t.highway)) return skip(`highway=${t.highway}`)
  if (t.area === 'yes') return skip('an area')
  if (t.highway === 'service' && NOT_STREETS.test(t.service ?? '')) return skip(`service=${t.service}`)
  // a road with its pavements drawn as ways of their own often says no to walkers on the road itself: it's still run along
  if ((/^(private|no)$/.test(t.access ?? '') && !/^(yes|designated|permissive)$/.test(t.foot ?? '')) || t.motorroad === 'yes') return skip('no way in')
  if (/^(sidewalk|crossing|traffic_island)$/.test(t.footway ?? '') || /^(crossing)$/.test(t.cycleway ?? '')) return skip('a pavement or a crossing')
  if (t.tunnel === 'yes' || t.indoor === 'yes') return skip('a tunnel')
  return true
}

// each way, cut where it crosses into another district, simplified
const parts = []
const kinds = new Map()
for (const el of osm.elements) {
  if (el.type !== 'way' || !el.geometry || runnable(el.tags) !== true) continue
  const pts = el.geometry.flatMap((g) => (g ? toXY(g.lat, g.lon) : []))
  // each step goes with the district its middle is in
  let run = []
  let at = -1
  const close = () => {
    if (at > 0 && run.length >= 4) parts.push({ name: el.tags.name, district: at, pts: simplify(run, STREET_TOL) })
  }
  for (let i = 2; i < pts.length; i += 2) {
    const d = districtAt((pts[i - 2] + pts[i]) / 2, (pts[i - 1] + pts[i + 1]) / 2)
    if (d !== at) {
      close()
      run = [pts[i - 2], pts[i - 1]]
      at = d
    }
    run.push(pts[i], pts[i + 1])
  }
  close()
  kinds.set(el.tags.highway, (kinds.get(el.tags.highway) ?? 0) + 1)
}

// one name, close together: one street
const byName = new Map()
for (const p of parts) byName.set(p.name, [...(byName.get(p.name) ?? []), p])
const near = (a, b) => {
  const [ax0, ay0, ax1, ay1] = boxOf(a.pts)
  const [bx0, by0, bx1, by1] = boxOf(b.pts)
  if (ax0 - bx1 > STREET_M || bx0 - ax1 > STREET_M || ay0 - by1 > STREET_M || by0 - ay1 > STREET_M) return false
  for (let i = 0; i < a.pts.length; i += 2)
    for (let j = 2; j < b.pts.length; j += 2) if (toSegment(a.pts[i], a.pts[i + 1], b.pts[j - 2], b.pts[j - 1], b.pts[j], b.pts[j + 1]) <= STREET_M) return true
  return false
}
const streets = []
for (const group of byName.values()) {
  const root = group.map((_, i) => i)
  const find = (i) => (root[i] === i ? i : (root[i] = find(root[i])))
  for (let i = 0; i < group.length; i++) for (let j = i + 1; j < group.length; j++) if (find(i) !== find(j) && near(group[i], group[j])) root[find(i)] = find(j)
  const sets = new Map()
  group.forEach((p, i) => sets.set(find(i), [...(sets.get(find(i)) ?? []), p]))
  streets.push(...sets.values())
}
// a street's stretches in order of district, the streets by their first district and then by name
for (const s of streets) s.sort((a, b) => a.district - b.district)
streets.sort((a, b) => a[0].district - b[0].district || a[0].name.localeCompare(b[0].name, 'de'))

const lines = streets
  .map((s) =>
    s
      .map((p) => {
        const t = lineText(p.pts)
        return t && String.fromCharCode(32 + p.district) + t
      })
      .filter(Boolean)
      .join(' '),
  )
  .filter(Boolean)

const districtLines = districts.map((d) => {
  const ring = simplify(d.ring, RING_TOL)
  const [lx, ly] = labelOf(ring).map((v) => Math.round(v / UNIT))
  return `${d.n}\t${d.name}\t${lx},${ly}\t${lineText(ring)}`
})
const text = [`${LAT0} ${LON0} ${UNIT} ${districts.length}`, ...districtLines, ...lines].join('\n') + '\n'
writeFileSync(new URL('../src/data/vienna.txt', import.meta.url), text)

const length = (pts) => {
  let m = 0
  for (let i = 2; i < pts.length; i += 2) m += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1])
  return m
}
const km = Math.round(parts.reduce((t, p) => t + length(p.pts), 0) / 1000)
console.log(`src/data/vienna.txt: ${districts.length} districts, ${lines.length} streets, ${parts.length} stretches, ${km} km, ${(Buffer.byteLength(text) / 1024).toFixed(0)} KB`)
console.log('kept:', Object.fromEntries([...kinds].sort((a, b) => b[1] - a[1])))
console.log('left out:', Object.fromEntries([...skipped].sort((a, b) => b[1] - a[1]).slice(0, 16)))
