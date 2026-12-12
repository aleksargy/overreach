// The country outlines the run map draws, from Natural Earth (public domain), in two levels of detail:
//
// - src/data/countries.txt, for the world and a continent: the 1:50m countries through the world-atlas package, every
//   border and coastline once, as TopoJSON keeps them.
// - src/data/countries-10m/, for a country down to the streets: the 1:10m coastline and land borders, cut into 10° tiles
//   so the map loads only the ones in view. Each is named after its south-west corner (`30_30.txt` is 30–40° N, 30–40° E).
//   They come from Natural Earth's own release (downloaded once into node_modules/.cache), not world-atlas, whose 1:10m
//   is rounded to about 400 m.
//
// Each file's first line is its quantization (scale x, scale y, translate x, translate y, in degrees), then one line an
// outline, its quantized steps in Google's polyline encoding. Run it again only to change the data: node scripts/countries.mjs
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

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

// ---- 1:50m, the world at a glance

const topo = JSON.parse(readFileSync(new URL('../node_modules/world-atlas/countries-50m.json', import.meta.url), 'utf8'))
const { scale, translate } = topo.transform
// each arc is already its first point and then steps, in the quantized grid
const arcs = topo.arcs.map((arc) => arc.map(([dx, dy]) => encode(dx) + encode(dy)).join(''))
const text = [[...scale, ...translate].join(' '), ...arcs].join('\n') + '\n'
writeFileSync(new URL('../src/data/countries.txt', import.meta.url), text)
console.log(`src/data/countries.txt: ${arcs.length} outlines, ${topo.arcs.reduce((a, r) => a + r.length, 0)} points, ${(text.length / 1024).toFixed(0)} KB`)

// ---- 1:10m, tiled

const RELEASE = 'v5.1.2'
const cache = new URL('../node_modules/.cache/natural-earth/', import.meta.url)
mkdirSync(cache, { recursive: true })
async function natural(name) {
  const file = new URL(`${RELEASE}-${name}.geojson`, cache)
  if (!existsSync(file)) {
    const res = await fetch(`https://raw.githubusercontent.com/nvkelso/natural-earth-vector/${RELEASE}/geojson/${name}.geojson`, { headers: { 'user-agent': 'map-data-script' } })
    if (!res.ok) throw new Error(`${name}: ${res.status}`)
    writeFileSync(file, Buffer.from(await res.arrayBuffer()))
  }
  return JSON.parse(readFileSync(file, 'utf8'))
}
const linesOf = (f) => (f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates)

const coast = await natural('ne_10m_coastline')
const borders = await natural('ne_10m_admin_0_boundary_lines_land')
// borders between countries, settled or not; not a lease's limit (Guantánamo) or an overlay's (a UN buffer zone)
const BORDER = /^(International|Disputed|Line of control|Indefinite|Unrecognized|Indeterminant)/
const lines = [
  ...coast.features.filter((f) => f.properties.featurecla === 'Coastline').flatMap(linesOf),
  ...borders.features.filter((f) => BORDER.test(f.properties.FEATURECLA)).flatMap(linesOf),
]

/** tile size, degrees */
const CELL = 10
/** a step of the grid, degrees: about 10 m, finer than the data */
const Q = 1e-4
const cellOf = ([lon, lat]) => [Math.min(180 / CELL - 1, Math.floor((lat + 90) / CELL)), Math.min(360 / CELL - 1, Math.floor((lon + 180) / CELL))]
// a line goes in the tile its first point is in, and on into the next when it crosses over, the step across drawn once
const tiles = new Map()
const put = (cell, piece) => {
  const key = `${cell[0] * CELL - 90}_${cell[1] * CELL - 180}`
  if (!tiles.has(key)) tiles.set(key, { corner: [cell[1] * CELL - 180, cell[0] * CELL - 90], pieces: [] })
  tiles.get(key).pieces.push(piece)
}
let points = 0
for (const line of lines) {
  points += line.length
  let cell = cellOf(line[0])
  let piece = [line[0]]
  for (let i = 1; i < line.length; i++) {
    piece.push(line[i])
    const now = cellOf(line[i])
    if (now[0] !== cell[0] || now[1] !== cell[1]) {
      put(cell, piece)
      cell = now
      piece = [line[i]]
    }
  }
  if (piece.length > 1) put(cell, piece)
}

const dir = new URL('../src/data/countries-10m/', import.meta.url)
rmSync(dir, { recursive: true, force: true })
mkdirSync(dir)
let bytes = 0
for (const [key, { corner, pieces }] of tiles) {
  const out = pieces.map((piece) => {
    let qx = 0
    let qy = 0
    return piece
      .map(([lon, lat]) => {
        const x = Math.round((lon - corner[0]) / Q)
        const y = Math.round((lat - corner[1]) / Q)
        const s = encode(x - qx) + encode(y - qy)
        qx = x
        qy = y
        return s
      })
      .join('')
  })
  const body = [[Q, Q, ...corner].join(' '), ...out].join('\n') + '\n'
  bytes += body.length
  writeFileSync(new URL(`${key}.txt`, dir), body)
}
console.log(`src/data/countries-10m/: ${readdirSync(dir).length} tiles, ${lines.length} outlines, ${points} points, ${(bytes / 1024).toFixed(0)} KB`)
