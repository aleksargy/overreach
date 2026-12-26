// Vienna's streets and districts, for fog of war. The districts are Stadt Wien's own boundaries (open data, CC BY 4.0,
// "Stadt Wien – data.wien.gv.at"); the streets are OpenStreetMap's named streets and paths you can run on (ODbL,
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
import { writeFileSync } from 'node:fs'
import { KX, KY, LAT0, LON0, OVERPASS_URL, boxOf, downloads, inside, lineText as linePts, simplify, toSegment, toXY } from './osm.mjs'

const DISTRICTS_URL = 'https://data.wien.gv.at/daten/geo?service=WFS&request=GetFeature&version=1.1.0&typeName=ogdwien:BEZIRKSGRENZEOGD&srsName=EPSG:4326&outputFormat=json'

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

const fetched = downloads(process.argv[2])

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

const lineText = (pts) => linePts(pts, UNIT)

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
