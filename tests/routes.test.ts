import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Activity } from '../src/data/types'
import { KY, kxAt } from '../src/lib/ghost'
import { readFileSync } from 'node:fs'
import { existsSync, readdirSync } from 'node:fs'
import { fromWorld, outlinesOf, runMapOf, runWorldOf, streetsOnWorld, TILE, tilesIn, toWorld } from '../src/lib/routes'

let n = 0
/** a run measured from `at`, its outline starting `from` (metres east and north of `at`) and heading east */
const run = (at: [number, number], from: [number, number], km = 5): Activity =>
  ({
    id: `r${n++}`,
    sport: 'run',
    start: '2026-11-20T08:00:00Z',
    distanceM: km * 1000,
    run: { at, route: Array.from({ length: km * 10 + 1 }, (_, i) => [from[0] + i * 100, from[1] + (i % 3) * 20]).flat() },
  }) as unknown as Activity

const HOME: [number, number] = [51.5, -0.1]

test('every run around home goes on one map, measured from one place', () => {
  const runs = [
    run(HOME, [10, 20]),
    run(HOME, [-40, 0], 10),
    run(HOME, [60, -50], 8),
    // a run that started near home but in the next square north: its outline is moved into home's frame
    run([51.6, -0.1], [0, -Math.round(0.1 * KY) + 30]),
    // a parkrun 3 km away
    run(HOME, [3000, 400]),
  ]
  const map = runMapOf(runs)!
  assert.deepEqual([map.runs, map.km], [5, 33])
  // home is where most of them start, worked out from the starts within 300 m of each other
  assert.ok(Math.abs(map.home![0] - 15) < 40 && Math.abs(map.home![1] + 10) < 40)
  // the run from the next square north starts within a few metres of the others
  assert.ok(Math.abs(map.routes[3][0]) < 50 && Math.abs(map.routes[3][1]) < 60)
  // the box takes in every route: the 10 km one goes furthest east
  assert.deepEqual([map.box[0], map.box[2]], [-40, -40 + 10_000])
})

test('runs from somewhere else are left off the map, and a few runs don’t make one', () => {
  const home = [run(HOME, [0, 0]), run(HOME, [100, 0]), run(HOME, [-100, 50])]
  // a holiday run, a long way off
  const away = run([43.7, 7.2], [0, 0])
  // a run from the next square east that started 20 km from home
  const far = run([51.5, 0.0], [20_000 - Math.round(0.1 * kxAt(51.5)), 0])
  const map = runMapOf([...home, away, far])!
  assert.equal(map.runs, 3)
  // the place most runs are measured from decides, even when the first run listed is somewhere else
  assert.equal(runMapOf([away, ...home])!.runs, 3)
  // with fewer than three there's nothing drawn
  assert.equal(runMapOf(home.slice(0, 2)), undefined)
  // and starts too scattered to call one place home leave the dot off
  const scattered = [run(HOME, [0, 0]), run(HOME, [2000, 0]), run(HOME, [0, 2000])]
  assert.equal(runMapOf(scattered)!.home, undefined)
  // runs with no outline (older than a year) aren't drawn
  assert.equal(runMapOf([...scattered.slice(0, 2), { ...scattered[2], run: { at: HOME } } as Activity]), undefined)
})

test('every run goes on the world map, in its places, and it opens on home', () => {
  // Vienna, and a week in Málaga
  const VIENNA: [number, number] = [48.2, 16.4]
  const MALAGA: [number, number] = [36.7, -4.4]
  const runs = [run(VIENNA, [0, 0]), run(VIENNA, [100, 50]), run(VIENNA, [-80, 20], 10), run(VIENNA, [4000, 0]), run(MALAGA, [0, 0]), run(MALAGA, [300, 0])]
  const world = runWorldOf(runs)!
  assert.equal(world.runs.length, 6)
  // two places, home first: four runs in Vienna, two in Málaga
  assert.deepEqual(
    world.places.map((p) => p.runs),
    [4, 2],
  )
  // each in the right part of the world: Vienna north and east of Málaga
  const [vx, vy] = toWorld(48.2, 16.4)
  const [mx] = toWorld(36.7, -4.4)
  assert.ok(Math.abs(world.places[0].x - vx) < 0.001 && Math.abs(world.places[0].y - vy) < 0.001)
  assert.ok(Math.abs(world.places[1].x - mx) < 0.001 && world.places[1].y > world.places[0].y)
  // a run's outline lands where its metres say: 100 m east of Vienna's square is a hair east on the map
  const first = world.runs[0].xy
  assert.ok(first[2] > first[0] && Math.abs(first[2] - first[0] - 100 / (40_075_000 * Math.cos((48.2 * Math.PI) / 180))) < 1e-7)
  // it opens on the runs the Run tab draws, Vienna's, and the box takes them all in
  assert.ok(world.start[0] <= vx && world.start[2] >= vx && world.start[2] < mx + 1)
  assert.ok(world.start[2] - world.start[0] < 0.001)
  // nothing to draw without an outline
  assert.equal(runWorldOf([{ ...runs[0], run: { at: VIENNA } } as Activity]), undefined)
})

test('the country outlines come back from their file onto the world map', () => {
  // the file the map loads: every Natural Earth 1:50m border and coastline
  const lines = outlinesOf(readFileSync(new URL('../src/data/countries.txt', import.meta.url), 'utf8'))
  assert.ok(lines.length >= 1959)
  const points = lines.reduce((t, l) => t + l.xy.length / 2, 0)
  assert.ok(points > 80_000 && points <= 80_617, `${points}`)
  assert.ok(lines.every((l) => l.box[0] >= 0 && l.box[2] <= 1 && l.box[1] >= 0 && l.box[3] <= 1))
  // no line runs round the back of the world, along its edge or along Antarctica's bottom
  for (const l of lines)
    for (let i = 2; i + 1 < l.xy.length; i += 2) {
      assert.ok(Math.abs(l.xy[i] - l.xy[i - 2]) < 0.5)
      assert.ok(!(l.xy[i] > 0.99997 && l.xy[i - 2] > 0.99997) && !(l.xy[i] < 0.00003 && l.xy[i - 2] < 0.00003))
    }
  assert.ok(lines.every((l) => l.box[3] < toWorld(-84, 0)[1] + 1e-9))
  // the nearest border to Vienna is a few tens of kilometres off (Slovakia, Hungary), not hundreds
  const [vx, vy] = toWorld(48.2082, 16.3738)
  let near = 1
  for (const l of lines) for (let i = 0; i + 1 < l.xy.length; i += 2) near = Math.min(near, Math.hypot(l.xy[i] - vx, l.xy[i + 1] - vy))
  const km = near * 40_075 * Math.cos((48.2 * Math.PI) / 180)
  assert.ok(km > 20 && km < 80, `${km}`)
  // and a line it's given decodes to what was encoded: one step east, one north, from 0, 0
  const [l] = outlinesOf('1 1 0 0\n??AA\n')
  assert.deepEqual(
    [...l.xy].map((v) => Math.round(v * 1e6) / 1e6),
    [...toWorld(0, 0), ...toWorld(1, 1)].map((v) => Math.round(v * 1e6) / 1e6),
  )
})

test('closer in, the countries come from 1:10m tiles, and the coast is nearer where it is', () => {
  const dir = new URL('../src/data/countries-10m/', import.meta.url)
  const tile = (key: string) => (existsSync(new URL(`${key}.txt`, dir)) ? outlinesOf(readFileSync(new URL(`${key}.txt`, dir), 'utf8')) : [])
  // a box is in the tiles round it: one for a city, four where it sits on a corner (London, on the meridian and 50° N)
  const around = (lat: number, lon: number, d: number) => {
    const [x0, y0] = toWorld(lat + d, lon - d)
    const [x1, y1] = toWorld(lat - d, lon + d)
    return tilesIn([x0, y0, x1, y1])
  }
  assert.deepEqual(around(48.2, 16.4, 0.1), ['40_10'])
  assert.deepEqual(around(50, 0, 0.5).sort(), ['40_-10', '40_0', '50_-10', '50_0'])
  assert.deepEqual(
    fromWorld(...toWorld(38.7, -9.1)).map((v) => Math.round(v * 1e6) / 1e6),
    [38.7, -9.1],
  )
  // every tile decodes, and each of its lines starts inside it
  const keys = readdirSync(dir).map((f) => f.replace('.txt', ''))
  assert.ok(keys.length > 300, `${keys.length}`)
  for (const key of keys) {
    const [lat, lon] = key.split('_').map(Number)
    const lines = tile(key)
    assert.ok(lines.length > 0, key)
    for (const l of lines) {
      const [la, lo] = fromWorld(l.xy[0], l.xy[1])
      assert.ok(la >= lat - 1e-3 && la <= lat + TILE + 1e-3 && lo >= lon - 1e-3 && lo <= lon + TILE + 1e-3, `${key}: ${la}, ${lo}`)
    }
  }
  // Lisbon's seafront at Cais do Sodré is 1.7 km from the 1:50m coast and a few tens of metres from the 1:10m
  const near = (lines: ReturnType<typeof outlinesOf>, lat: number, lon: number) => {
    const [px, py] = toWorld(lat, lon)
    let best = 1
    for (const l of lines)
      for (let i = 2; i + 1 < l.xy.length; i += 2) {
        const [ax, ay, bx, by] = [l.xy[i - 2], l.xy[i - 1], l.xy[i], l.xy[i + 1]]
        const t = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1)))
        best = Math.min(best, Math.hypot(ax + t * (bx - ax) - px, ay + t * (by - ay) - py))
      }
    return best * 40_075_000 * Math.cos((lat * Math.PI) / 180)
  }
  const coarse = outlinesOf(readFileSync(new URL('../src/data/countries.txt', import.meta.url), 'utf8'))
  assert.ok(near(coarse, 38.7065, -9.1446) > 1000)
  assert.ok(near(tile('30_-10'), 38.7065, -9.1446) < 100)
})

test('Vienna’s streets go on the world map where a run along them does, in squares of 2 km', () => {
  const at: [number, number] = [48.22, 16.38]
  // a stretch from where they're measured to 1 km east, and one 5 km north-east of it
  const net = { at, xy: Float32Array.from([0, 0, 1000, 0, 5000, 5000, 5100, 5000]), starts: Int32Array.from([0, 2, 4]) }
  const squares = streetsOnWorld(net)
  assert.equal(squares.length, 2)
  const [first, second] = squares
  assert.deepEqual([...first.starts], [0, 2])
  assert.deepEqual([first.xy[0], first.xy[1]], toWorld(at[0], at[1]))
  // a run measured from the same place, along the same stretch, lands on the same points
  const along = runWorldOf([{ id: 'r', sport: 'run', start: '2026-11-20T08:00:00Z', distanceM: 1000, run: { at, route: [0, 0, 1000, 0] } } as unknown as Activity])!
  assert.deepEqual([...first.xy], [...along.runs[0].xy])
  assert.deepEqual([first.xy[2], first.xy[3]], toWorld(at[0], at[1] + 1000 / kxAt(at[0])))
  // each square's box holds its points
  for (const q of squares) for (let i = 0; i + 1 < q.xy.length; i += 2) assert.ok(q.xy[i] >= q.box[0] && q.xy[i] <= q.box[2] && q.xy[i + 1] >= q.box[1] && q.xy[i + 1] <= q.box[3])
  assert.ok(second.box[0] > first.box[2] && second.box[3] < first.box[1])
})
