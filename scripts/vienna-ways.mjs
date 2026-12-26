// The ways a run planned for fog of war can take: every street, road and path you can run on in Vienna and a little
// around it, named or not, joined where OpenStreetMap joins them (ODbL, "© OpenStreetMap contributors"), from the
// Overpass API. src/data/vienna.txt has the streets to light, simplified for drawing, without the paths that link them
// and without its junctions, so it can't be routed on; this is the network to route on. Written to src/data/vienna-ways.txt:
//
//   48.22 16.38 2 <nodes>     where the metres are measured from (latitude, longitude), metres a unit, how many nodes
//   <nodes>                   every junction and dead end in Google's polyline encoding: the first in whole units east
//                             and north, then each from the one before
//   <edge>                    then a way between two of them a line: the first node's number from the line before's first,
//                             the second's from the first, then the points between them, the first from the first node
//
// Pavements and crossings drawn as ways of their own are left out: the road they run beside stands for them. So a path
// that ended on a pavement is joined to the nearest way within SNAP_M (a road that ends, ends). Only the largest piece that's all joined up is
// kept, and only around Vienna.
//
// Run it again only to bring the ways up to date: node scripts/vienna-ways.mjs [folder to keep the downloads in]
import { readFileSync, writeFileSync } from 'node:fs'
import { KX, KY, LAT0, LON0, OVERPASS_URL, boxOf, decode, downloads, encode, inside, simplify, toSegment, toXY } from './osm.mjs'

/** metres a unit in the file */
const UNIT = 2
/** how far a way's line may stray from OSM's (m) */
const TOL = 3
/** how far a path's loose end is joined to the way beside it (m) */
const SNAP_M = 20
/** how far past Vienna's edge ways are kept (m) */
const AROUND_M = 600

const ROADS = [
  'trunk',
  'trunk_link',
  'primary',
  'primary_link',
  'secondary',
  'secondary_link',
  'tertiary',
  'tertiary_link',
  'unclassified',
  'residential',
  'living_street',
  'service',
]
const PATHS = ['pedestrian', 'footway', 'path', 'cycleway', 'track', 'bridleway', 'steps']
/** service roads that go nowhere you'd run: a car park's aisles, a drive, a drive-through, the way in for ambulances */
const NOT_THROUGH = /^(parking_aisle|driveway|drive-through|emergency_access)$/

const fetched = downloads(process.argv[2])

// Vienna's outline: the districts fog of war has (scripts/vienna.mjs), in the same frame
const fog = readFileSync(new URL('../src/data/vienna.txt', import.meta.url), 'utf8').split('\n')
const [lat0, lon0, fogUnit, count] = fog[0].split(' ').map(Number)
if (lat0 !== LAT0 || lon0 !== LON0) throw new Error('src/data/vienna.txt is measured from somewhere else')
const districts = fog.slice(1, 1 + count).map((line) => {
  const ring = []
  let [x, y] = [0, 0]
  const steps = decode(line.split('\t')[3])
  for (let i = 0; i < steps.length; i += 2) ring.push((x += steps[i]) * fogUnit, (y += steps[i + 1]) * fogUnit)
  return { ring, box: boxOf(ring) }
})
const [south, west] = [Math.min(...districts.map((d) => d.box[1])) / KY + LAT0, Math.min(...districts.map((d) => d.box[0])) / KX + LON0]
const [north, east] = [Math.max(...districts.map((d) => d.box[3])) / KY + LAT0, Math.max(...districts.map((d) => d.box[2])) / KX + LON0]

const bbox = [south - 0.01, west - 0.01, north + 0.01, east + 0.01].map((v) => v.toFixed(4)).join(',')
const kinds = [...ROADS, ...PATHS].join('|')
const query = `[out:json][timeout:600][maxsize:1073741824];way["highway"~"^(${kinds})$"]["footway"!~"^(sidewalk|crossing|traffic_island)$"]["area"!="yes"](${bbox});out body geom qt;`
const osm = await fetched('ways.json', OVERPASS_URL, new URLSearchParams({ data: query }).toString())

const skipped = new Map()
const skip = (why) => skipped.set(why, (skipped.get(why) ?? 0) + 1)
const runnable = (t) => {
  const road = ROADS.includes(t.highway)
  if (!road && !PATHS.includes(t.highway)) return skip(`highway=${t.highway}`)
  if (t.area === 'yes' || t.indoor === 'yes') return skip('an area or indoors')
  if (t.highway === 'service' && NOT_THROUGH.test(t.service ?? '')) return skip(`service=${t.service}`)
  if (t.motorroad === 'yes') return skip('a motor road')
  if (/^(private|no)$/.test(t.access ?? '') && !/^(yes|designated|permissive)$/.test(t.foot ?? '')) return skip('no way in')
  // a road whose pavements are drawn as ways of their own often says no to walkers on the road itself: it's still run along
  if (!road && t.foot === 'no') return skip('no walkers on the path')
  if (/^(sidewalk|crossing|traffic_island)$/.test(t.footway ?? '') || t.cycleway === 'crossing') return skip('a pavement or a crossing')
  if (road && t.tunnel && t.tunnel !== 'no') return skip('a road in a tunnel')
  return true
}

// ---- around Vienna: a 100 m grid of the cells inside a district, grown by AROUND_M

const CELL = 100
const [gx0, gy0] = toXY(south - 0.01, west - 0.01)
const [gx1, gy1] = toXY(north + 0.01, east + 0.01)
const [gw, gh] = [Math.ceil((gx1 - gx0) / CELL), Math.ceil((gy1 - gy0) / CELL)]
let near = new Uint8Array(gw * gh)
for (let j = 0; j < gh; j++)
  for (let i = 0; i < gw; i++) {
    const [x, y] = [gx0 + (i + 0.5) * CELL, gy0 + (j + 0.5) * CELL]
    if (districts.some((d) => x >= d.box[0] && x <= d.box[2] && y >= d.box[1] && y <= d.box[3] && inside(d.ring, x, y))) near[j * gw + i] = 1
  }
for (let pass = 0; pass < AROUND_M / CELL; pass++) {
  const grown = near.slice()
  for (let j = 0; j < gh; j++)
    for (let i = 0; i < gw; i++)
      if (
        !near[j * gw + i] &&
        ((i > 0 && near[j * gw + i - 1]) || (i < gw - 1 && near[j * gw + i + 1]) || (j > 0 && near[(j - 1) * gw + i]) || (j < gh - 1 && near[(j + 1) * gw + i]))
      )
        grown[j * gw + i] = 1
  near = grown
}
const aroundVienna = (x, y) => {
  const [i, j] = [Math.floor((x - gx0) / CELL), Math.floor((y - gy0) / CELL)]
  return i >= 0 && j >= 0 && i < gw && j < gh && near[j * gw + i] === 1
}

// ---- the ways, cut at every node two of them share

/** OSM node id → its position, and how many times the kept ways pass through it */
const where = new Map()
const uses = new Map()
const ways = []
/** the ends of paths: only these are joined to the way beside them, since a road that ends there really ends */
const pathEnds = new Set()
for (const el of osm.elements) {
  if (el.type !== 'way' || !el.geometry || runnable(el.tags) !== true) continue
  if (PATHS.includes(el.tags.highway)) pathEnds.add(el.nodes[0]).add(el.nodes[el.nodes.length - 1])
  // a node Overpass gave no place for (outside what it was asked about) ends the way there
  let run = []
  const close = () => {
    if (run.length >= 2) ways.push(run)
    run = []
  }
  el.nodes.forEach((id, i) => {
    const g = el.geometry[i]
    if (!g) return close()
    if (!where.has(id)) where.set(id, toXY(g.lat, g.lon))
    run.push(id)
  })
  close()
}
for (const w of ways) w.forEach((id, i) => uses.set(id, (uses.get(id) ?? 0) + (i === 0 || i === w.length - 1 ? 1 : 2)))

/** edges as lists of node ids, from one shared node or end to the next */
let edges = []
for (const w of ways) {
  let from = 0
  for (let i = 1; i < w.length; i++)
    if (i === w.length - 1 || uses.get(w[i]) > 2) {
      if (w[from] !== w[i] || i - from > 2) edges.push(w.slice(from, i + 1))
      from = i
    }
}

// keep the ones around Vienna
edges = edges.filter((e) => e.some((id) => aroundVienna(...where.get(id))))

// ---- loose ends joined to the way beside them

const degree = new Map()
const countDegrees = () => {
  degree.clear()
  for (const e of edges) for (const id of [e[0], e[e.length - 1]]) degree.set(id, (degree.get(id) ?? 0) + 1)
}
countDegrees()

const SNAP_CELL = 50
const grid = new Map()
const key = (i, j) => i * 100_000 + j
edges.forEach((e, n) => {
  for (let k = 1; k < e.length; k++) {
    const [ax, ay] = where.get(e[k - 1])
    const [bx, by] = where.get(e[k])
    for (let i = Math.floor((Math.min(ax, bx) - SNAP_M) / SNAP_CELL); i <= Math.floor((Math.max(ax, bx) + SNAP_M) / SNAP_CELL); i++)
      for (let j = Math.floor((Math.min(ay, by) - SNAP_M) / SNAP_CELL); j <= Math.floor((Math.max(ay, by) + SNAP_M) / SNAP_CELL); j++) {
        const c = key(i, j)
        if (!grid.has(c)) grid.set(c, [])
        grid.get(c).push(n * 100_000 + k)
      }
  }
})

/** for each edge, where on it loose ends are joined: the segment, how far along it, and the end */
const joins = new Map()
let snapped = 0
let nextId = -1
const snapDistances = []
for (const [id, d] of degree) {
  if (d !== 1 || !pathEnds.has(id)) continue
  const [px, py] = where.get(id)
  let best = null
  for (const s of grid.get(key(Math.floor(px / SNAP_CELL), Math.floor(py / SNAP_CELL))) ?? []) {
    const [n, k] = [Math.floor(s / 100_000), s % 100_000]
    const e = edges[n]
    if (e[0] === id || e[e.length - 1] === id) continue
    const [ax, ay] = where.get(e[k - 1])
    const [bx, by] = where.get(e[k])
    const dist = toSegment(px, py, ax, ay, bx, by)
    if (dist <= SNAP_M && (!best || dist < best.dist)) {
      const [dx, dy] = [bx - ax, by - ay]
      const l2 = dx * dx + dy * dy
      const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0
      best = { n, k, t, dist }
    }
  }
  if (!best) continue
  if (!joins.has(best.n)) joins.set(best.n, [])
  joins.get(best.n).push({ k: best.k, t: best.t, end: id })
  snapDistances.push(best.dist)
  snapped++
}

// split each edge at the points loose ends join it, and run a short way from each end to its point
const joined = []
edges.forEach((e, n) => {
  const at = joins.get(n)
  if (!at) return joined.push(e)
  at.sort((a, b) => a.k - b.k || a.t - b.t)
  let piece = [e[0]]
  let k = 1
  for (const j of at) {
    while (k < j.k) piece.push(e[k++])
    const [ax, ay] = where.get(e[j.k - 1])
    const [bx, by] = where.get(e[j.k])
    // at a node already, or a new one on the way
    let id
    if (j.t <= 0.001) id = e[j.k - 1]
    else if (j.t >= 0.999) id = e[j.k]
    else {
      id = nextId--
      where.set(id, [ax + (bx - ax) * j.t, ay + (by - ay) * j.t])
    }
    if (piece[piece.length - 1] !== id) piece.push(id)
    if (piece.length >= 2) joined.push(piece)
    piece = [id]
    if (id !== j.end) joined.push([j.end, id])
  }
  while (k < e.length)
    if (piece[piece.length - 1] !== e[k]) piece.push(e[k++])
    else k++
  if (piece.length >= 2) joined.push(piece)
})
edges = joined.filter((e) => e.length >= 2 && !(e.length === 2 && e[0] === e[1]))

// ---- only the largest piece that's all joined up

const root = new Map()
const find = (id) => {
  let r = id
  while (root.has(r) && root.get(r) !== r) r = root.get(r)
  // every node on the way points straight at the root, so the next look is quick
  for (let n = id; n !== r;) {
    const up = root.get(n)
    root.set(n, r)
    n = up
  }
  return r
}
const unite = (a, b) => {
  const [ra, rb] = [find(a), find(b)]
  if (ra !== rb) root.set(ra, rb)
}
for (const e of edges) {
  for (const id of [e[0], e[e.length - 1]]) if (!root.has(id)) root.set(id, id)
  unite(e[0], e[e.length - 1])
}
const size = new Map()
const length = (e) => {
  let m = 0
  for (let k = 1; k < e.length; k++) {
    const [ax, ay] = where.get(e[k - 1])
    const [bx, by] = where.get(e[k])
    m += Math.hypot(bx - ax, by - ay)
  }
  return m
}
for (const e of edges) size.set(find(e[0]), (size.get(find(e[0])) ?? 0) + length(e))
const biggest = [...size].sort((a, b) => b[1] - a[1])[0][0]
const totalM = [...size.values()].reduce((t, m) => t + m, 0)
edges = edges.filter((e) => find(e[0]) === biggest)

// ---- two edges that meet at a node nothing else meets are one

countDegrees()
const at = new Map()
edges.forEach((e, n) => {
  for (const id of [e[0], e[e.length - 1]]) {
    if (!at.has(id)) at.set(id, [])
    at.get(id).push(n)
  }
})
const gone = new Uint8Array(edges.length)
const merged = []
for (let n = 0; n < edges.length; n++) {
  if (gone[n]) continue
  gone[n] = 1
  let e = edges[n]
  // grow it both ways through nodes only two edges meet at
  for (let side = 0; side < 2; side++) {
    for (;;) {
      const end = e[e.length - 1]
      if (degree.get(end) !== 2 || end === e[0]) break
      const next = at.get(end).find((m) => !gone[m])
      if (next === undefined) break
      gone[next] = 1
      const f = edges[next][0] === end ? edges[next] : [...edges[next]].reverse()
      e = [...e, ...f.slice(1)]
    }
    e = [...e].reverse()
  }
  merged.push(e)
}
edges = merged

// ---- numbered along a Hilbert curve, so nodes near each other have numbers near each other

const hilbert = (x, y) => {
  const N = 1 << 13
  let [hx, hy] = [Math.max(0, Math.min(N - 1, Math.floor((x - gx0) / 8))), Math.max(0, Math.min(N - 1, Math.floor((y - gy0) / 8)))]
  let d = 0
  for (let s = N >> 1; s > 0; s >>= 1) {
    const rx = (hx & s) > 0 ? 1 : 0
    const ry = (hy & s) > 0 ? 1 : 0
    d += s * s * ((3 * rx) ^ ry)
    if (ry === 0) {
      if (rx === 1) [hx, hy] = [N - 1 - hx, N - 1 - hy]
      ;[hx, hy] = [hy, hx]
    }
  }
  return d
}
const ends = [...new Set(edges.flatMap((e) => [e[0], e[e.length - 1]]))]
ends.sort((a, b) => hilbert(...where.get(a)) - hilbert(...where.get(b)))
const number = new Map(ends.map((id, i) => [id, i]))

// each edge from its lower-numbered end, the edges in order of that end
const lines = edges
  .map((e) => (number.get(e[0]) <= number.get(e[e.length - 1]) ? e : [...e].reverse()))
  .sort((a, b) => number.get(a[0]) - number.get(b[0]) || number.get(a[a.length - 1]) - number.get(b[b.length - 1]))
// a node in whole units, as the file has it, so an edge's points are measured from where the file puts its first node
const unitsOf = (id) => where.get(id).map((v) => Math.round(v / UNIT))
let prevA = 0
const edgeLines = lines.map((e) => {
  const [a, b] = [number.get(e[0]), number.get(e[e.length - 1])]
  const pts = simplify(
    e.flatMap((id) => where.get(id)),
    TOL,
  )
  const [ux, uy] = unitsOf(e[0])
  // the points between the ends, in units, the first from the first node
  let inner = ''
  let [x, y] = [ux, uy]
  for (let i = 2; i < pts.length - 2; i += 2) {
    const [px, py] = [Math.round(pts[i] / UNIT), Math.round(pts[i + 1] / UNIT)]
    if (px === x && py === y) continue
    inner += encode(px - x) + encode(py - y)
    ;[x, y] = [px, py]
  }
  const text = encode(a - prevA) + encode(b - a) + inner
  prevA = a
  return text
})

// every node, steps of nothing included, so the numbers stay in step
let nodeLine = ''
let [nx, ny] = [0, 0]
for (const id of ends) {
  const [x, y] = unitsOf(id)
  nodeLine += encode(x - nx) + encode(y - ny)
  ;[nx, ny] = [x, y]
}
const text = [`${LAT0} ${LON0} ${UNIT} ${ends.length}`, nodeLine, ...edgeLines].join('\n') + '\n'
writeFileSync(new URL('../src/data/vienna-ways.txt', import.meta.url), text)

const km = Math.round(edges.reduce((t, e) => t + length(e), 0) / 1000)
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0
console.log(
  `src/data/vienna-ways.txt: ${ends.length} nodes, ${edges.length} edges, ${km} km of ${Math.round(totalM / 1000)} km joined up, ${(Buffer.byteLength(text) / 1024).toFixed(0)} KB`,
)
console.log(`loose ends joined: ${snapped}, median ${median(snapDistances).toFixed(1)} m`)
console.log('left out:', Object.fromEntries([...skipped].sort((a, b) => b[1] - a[1]).slice(0, 16)))
