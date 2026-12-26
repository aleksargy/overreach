import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import type { Activity } from '../src/data/types'
import { districtAt, fogOf, onMap, streetsOf, type Streets } from '../src/lib/fog'
import { distancesFrom, gpxOf, homeOn, KEEP, nodeNear, planLoops, plannerOf, SLACK, waysOf, type Loop, type Ways } from '../src/lib/fogRoute'
import { KY, kxAt } from '../src/lib/ghost'
import { runMapOf } from '../src/lib/routes'
import { encode, line, run } from './fog-town'

const AT: [number, number] = [48.2, 16.4]
const BLOCK = 200
/**
 * A town of square blocks, 200 m a side, four blocks each way from the corner at 0, 0, with each block's side a street of
 * its own; and a dead end east off the middle of its east edge.
 */
const SIDES: [number, number][][] = []
for (let j = 0; j <= 4; j++)
  for (let i = 0; i < 4; i++)
    SIDES.push([
      [i * BLOCK, j * BLOCK],
      [(i + 1) * BLOCK, j * BLOCK],
    ])
for (let i = 0; i <= 4; i++)
  for (let j = 0; j < 4; j++)
    SIDES.push([
      [i * BLOCK, j * BLOCK],
      [i * BLOCK, (j + 1) * BLOCK],
    ])
const DEAD_END: [number, number][] = [
  [800, 400],
  [1000, 400],
]
const STREETS = [
  `${AT.join(' ')} 1 1`,
  `1\tTown\t400,400\t${line([
    [-300, -300],
    [1300, -300],
    [1300, 1100],
    [-300, 1100],
    [-300, -300],
  ])}`,
  ...[...SIDES, DEAD_END].map((s) => `!${line(s)}`),
].join('\n')

/** The same town as ways to run on: its junctions and dead end, and the ways between them, as scripts/vienna-ways.mjs writes them. */
function waysFile(): string {
  const nodes: [number, number][] = []
  const id = ([x, y]: [number, number]) => {
    let n = nodes.findIndex(([a, b]) => a === x && b === y)
    if (n < 0) n = nodes.push([x, y]) - 1
    return n
  }
  const edges = [...SIDES, DEAD_END].map(([a, b]) => [id(a), id(b)])
  let prev = 0
  return [
    `${AT.join(' ')} 1 ${nodes.length}`,
    line(nodes),
    ...edges.map(([a, b]) => {
      const out = encode(a - prev) + encode(b - a)
      prev = a
      return out
    }),
  ].join('\n')
}

/** every step a loop takes is a whole step of one of the ways, either way round */
function onWays(ways: Ways, loop: Loop): boolean {
  const steps = new Set<string>()
  for (let e = 0; e < ways.ea.length; e++)
    for (let i = ways.starts[e] + 1; i < ways.starts[e + 1]; i++) {
      const [a, b] = [`${ways.xy[2 * i - 2]},${ways.xy[2 * i - 1]}`, `${ways.xy[2 * i]},${ways.xy[2 * i + 1]}`]
      steps.add(`${a} ${b}`).add(`${b} ${a}`)
    }
  for (let i = 2; i < loop.xy.length; i += 2) if (!steps.has(`${loop.xy[i - 2]},${loop.xy[i - 1]} ${loop.xy[i]},${loop.xy[i + 1]}`)) return false
  return true
}

const lengthOf = (xy: number[]) => {
  let m = 0
  for (let i = 2; i < xy.length; i += 2) m += Math.hypot(xy[i] - xy[i - 2], xy[i + 1] - xy[i - 1])
  return m
}

/** the loop as a run a watch outlined, from `at`, its points `from` metres into each 100 m */
function asRun(net: Streets, loop: Loop, at: [number, number], from = 0): Activity {
  const [dx, dy] = [(net.at[1] - at[1]) * kxAt(at[0]), (net.at[0] - at[0]) * KY]
  const corners: [number, number][] = []
  for (let i = 0; i + 1 < loop.xy.length; i += 2) corners.push([loop.xy[i] + dx, loop.xy[i + 1] + dy])
  return run(at, corners, from)
}

/** the new streets a run along the loop really lights: fog of war with it, less fog of war without it */
const litByRun = (net: Streets, history: Activity[], loop: Loop, at: [number, number], from = 0) =>
  fogOf(net, [...history, asRun(net, loop, at, from)]).streets - fogOf(net, history).streets

/** a loop's checks: from home and back along the ways, and as long as it was asked to be */
function isLoop(ways: Ways, loop: Loop, home: number, km: number) {
  const n = loop.xy.length
  assert.deepEqual([loop.xy[0], loop.xy[1]], [ways.nx[home], ways.ny[home]], 'starts at home')
  assert.deepEqual([loop.xy[n - 2], loop.xy[n - 1]], [ways.nx[home], ways.ny[home]], 'ends at home')
  assert.ok(onWays(ways, loop), 'goes along the ways')
  assert.ok(Math.abs(lengthOf(loop.xy) - loop.m) < 1, `${lengthOf(loop.xy)} against ${loop.m}`)
  assert.ok(loop.m >= km * 1000 * (1 - SLACK) - 1e-6 && loop.m <= km * 1000 * (1 + SLACK) + 1e-6, `${loop.m} m for ${km} km`)
}

test('the ways come back from their file, joined at their junctions', () => {
  const ways = waysOf(waysFile())
  assert.equal(ways.nx.length, 26)
  assert.equal(ways.ea.length, 41)
  assert.deepEqual(new Set(ways.em), new Set([200]))
  const at = (x: number, y: number) => nodeNear(ways, x, y)
  const degree = (n: number) => ways.adjAt[n + 1] - ways.adjAt[n]
  // a corner, the middle, the junction with the dead end, and the dead end's end
  assert.deepEqual([degree(at(0, 0)), degree(at(400, 400)), degree(at(800, 400)), degree(at(1000, 400))], [2, 4, 4, 1])
  // every way starts and ends at its nodes
  for (let e = 0; e < ways.ea.length; e++) {
    const [i0, i1] = [ways.starts[e], ways.starts[e + 1] - 1]
    assert.deepEqual([ways.xy[2 * i0], ways.xy[2 * i0 + 1]], [ways.nx[ways.ea[e]], ways.ny[ways.ea[e]]])
    assert.deepEqual([ways.xy[2 * i1], ways.xy[2 * i1 + 1]], [ways.nx[ways.eb[e]], ways.ny[ways.eb[e]]])
  }
  // across the town and out to the dead end's end: by the blocks
  assert.equal(distancesFrom(ways, at(0, 0)).dist[at(1000, 400)], 1400)
  // nowhere near a way
  assert.equal(at(3000, 3000), -1)
})

// the west of the town run already: every street from x = 0 to x = 400
const WEST = [
  [
    [0, 0],
    [400, 0],
    [400, 200],
    [0, 200],
    [0, 400],
    [400, 400],
    [400, 600],
    [0, 600],
    [0, 800],
    [400, 800],
  ],
  [
    [0, 0],
    [0, 800],
  ],
  [
    [200, 800],
    [200, 0],
  ],
  [
    [400, 0],
    [400, 800],
  ],
] as [number, number][][]

test("a loop from home goes where you haven't run, and lights what it says it will", () => {
  const net = streetsOf(STREETS)
  const ways = waysOf(waysFile())
  const history = WEST.map((c) => run(AT, c))
  const fog = fogOf(net, history)
  assert.equal(fog.streets, 22)
  const pl = plannerOf(ways, net)
  const home = nodeNear(ways, 400, 400)
  const loops = planLoops(pl, fog.runs, [400, 400], 4, 1)
  assert.ok(loops.length >= 1)
  for (const loop of loops) isLoop(ways, loop, home, 4)
  const [best] = loops
  // into the east, where nothing's been run: every piece it lights is east of the middle
  assert.ok(best.fresh.length > 0)
  for (const p of best.fresh) assert.ok(net.px[p] + (net.ux[p] * net.pm[p]) / 2 >= 400, `piece ${p} at ${net.px[p]}`)
  // 4 km through 19 dark streets of 200 m, some of it going there and back
  assert.ok(best.streets >= 12, `${best.streets}`)
  // a run along it lights the streets it says, outlined as a watch would
  assert.equal(litByRun(net, history, best, AT), best.streets)
  // the best first, and each going somewhere the others don't
  for (let i = 1; i < loops.length; i++) assert.ok(loops[i].streets <= loops[i - 1].streets)
  assert.ok(loops.length <= KEEP)
})

test('a loop from the end of a dead end goes out along it and comes back the same way', () => {
  const net = streetsOf(STREETS)
  const ways = waysOf(waysFile())
  const fog = fogOf(net, [])
  const loops = planLoops(plannerOf(ways, net), fog.runs, [1000, 405], 2, 1)
  assert.ok(loops.length >= 1)
  const [loop] = loops
  isLoop(ways, loop, nodeNear(ways, 1000, 400), 2)
  // the dead end both ways, and the rest round the blocks
  assert.deepEqual([loop.xy[2], loop.xy[3]], [800, 400])
  assert.deepEqual([loop.xy[loop.xy.length - 4], loop.xy[loop.xy.length - 3]], [800, 400])
  assert.ok(loop.again >= 200 && loop.again < 600, `${loop.again}`)
  assert.equal(litByRun(net, [], loop, AT), loop.streets)
})

test('with every street run, a loop is still the distance asked, and says it lights nothing', () => {
  const net = streetsOf(STREETS)
  const ways = waysOf(waysFile())
  const history = [
    ...WEST,
    [
      [400, 0],
      [800, 0],
      [800, 200],
      [400, 200],
      [400, 400],
      [1000, 400],
      [800, 400],
      [800, 600],
      [400, 600],
      [400, 800],
      [800, 800],
    ],
    [
      [600, 0],
      [600, 800],
    ],
    [
      [800, 800],
      [800, 0],
    ],
  ].map((c) => run(AT, c as [number, number][]))
  const fog = fogOf(net, history)
  assert.equal(fog.streets, fog.of)
  // a loop round blocks is an even number of their sides: 16 of them
  const [loop] = planLoops(plannerOf(ways, net), fog.runs, [0, 0], 3.2, 1)
  isLoop(ways, loop, nodeNear(ways, 0, 0), 3.2)
  assert.equal(loop.streets, 0)
  assert.equal(loop.fresh.length, 0)
})

test('no loop from a long way off the ways, or from ways measured elsewhere', () => {
  const net = streetsOf(STREETS)
  const ways = waysOf(waysFile())
  assert.deepEqual(planLoops(plannerOf(ways, net), fogOf(net, []).runs, [2000, 2000], 5, 1), [])
  assert.throws(() => plannerOf(waysOf(waysFile().replace(/^48\.2 /, '48.3 ')), net))
})

test('a loop as GPX: a track of its points, from home and back', () => {
  const xy = [0, 0, 200, 0, 200, 200, 0, 0]
  const gpx = gpxOf(xy, AT, 'Fog of war · 4.0 km & "more"', 'Overreach')
  assert.match(gpx, /^<\?xml version="1.0" encoding="UTF-8"\?>\n<gpx version="1.1" creator="Overreach" xmlns="http:\/\/www.topografix.com\/GPX\/1\/1">/)
  assert.match(gpx, /<name>Fog of war · 4.0 km &amp; &quot;more&quot;<\/name>/)
  const pts = [...gpx.matchAll(/<trkpt lat="([\d.-]+)" lon="([\d.-]+)"\/>/g)].map((m) => [Number(m[1]), Number(m[2])])
  assert.equal(pts.length, 4)
  // back to metres, within the six decimals' rounding
  pts.forEach(([lat, lon], i) => {
    assert.ok(Math.abs((lon - AT[1]) * kxAt(AT[0]) - xy[2 * i]) < 0.1)
    assert.ok(Math.abs((lat - AT[0]) * KY - xy[2 * i + 1]) < 0.1)
  })
  assert.equal(gpx.split('<trkseg>').length, 2)
  assert.ok(gpx.trimEnd().endsWith('</gpx>'))
})

// ---- Vienna

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

test("Vienna's ways come back from their file, all joined up, and get you across town about as a runner would", () => {
  const ways = waysOf(read('../src/data/vienna-ways.txt'))
  const net = streetsOf(read('../src/data/vienna.txt'))
  assert.deepEqual(ways.at, net.at)
  assert.ok(ways.nx.length > 90_000 && ways.nx.length < 150_000, `${ways.nx.length}`)
  assert.ok(ways.ea.length > 140_000 && ways.ea.length < 230_000, `${ways.ea.length}`)
  const km = ways.em.reduce((t, m) => t + m, 0) / 1000
  assert.ok(km > 7000 && km < 9500, `${km}`)
  // one piece: from anywhere you can get anywhere
  const { dist } = distancesFrom(ways, 0)
  assert.ok(dist.every((d) => d < Infinity))
  // by the ways, from Praterstern: to the cathedral, over the Danube to Floridsdorf, out to Liesing
  const near = (lat: number, lon: number) => {
    const [x, y] = onMap(net, lat, lon)
    const n = nodeNear(ways, x, y)
    assert.ok(n >= 0, `${lat}, ${lon}`)
    return [n, x, y]
  }
  const [from, fx, fy] = near(48.2187, 16.392)
  const { dist: there } = distancesFrom(ways, from)
  for (const [lat, lon] of [
    [48.2085, 16.3731],
    [48.2565, 16.4005],
    [48.1352, 16.2837],
  ]) {
    const [to, x, y] = near(lat, lon)
    const crow = Math.hypot(x - fx, y - fy)
    assert.ok(there[to] > crow && there[to] < 1.45 * crow, `${Math.round(there[to])} m by the ways, ${Math.round(crow)} m as the crow flies`)
  }
})

test('loops from Praterstern through the streets the forty runs left dark', () => {
  const net = streetsOf(read('../src/data/vienna.txt'))
  const ways = waysOf(read('../src/data/vienna-ways.txt'))
  const runs = JSON.parse(read('./vienna-runs.json')).map(
    (r: { at: [number, number]; route: number[]; distanceM: number }, i: number) =>
      ({ id: `v${i}`, sport: 'run', start: '2026-11-01T08:00:00Z', distanceM: r.distanceM, run: { at: r.at, route: r.route } }) as unknown as Activity,
  )
  const fog = fogOf(net, runs)
  // home as the run map has it: Praterstern, where they all start
  const home = homeOn(net, runs)!
  const start = nodeNear(ways, ...home)
  assert.ok(start >= 0)
  const map = runMapOf(runs)!
  assert.ok(Math.hypot(...onMap(net, map.at[0] + map.home![1] / KY, map.at[1] + map.home![0] / kxAt(map.at[0])).map((v, i) => v - home[i])) < 1)
  assert.equal(districtAt(net, ...home)?.n, 2)
  // a run map with no home (too few runs from one place): where the latest run started
  const two = homeOn(net, [runs[0], { ...runs[1], start: '2026-12-01T08:00:00Z' }])!
  const [la, lo] = runs[1].run.at
  assert.deepEqual(two, onMap(net, la + runs[1].run.route[1] / KY, lo + runs[1].run.route[0] / kxAt(la)))
  const lit = new Set<number>()
  for (let p = 0; p < fog.runs.length; p++) if (fog.runs[p]) lit.add(p)
  const pl = plannerOf(ways, net)
  // what the loops say they'd light, and what runs along them light, the watch's points from ten places along the first 100 m
  let said = 0
  let litAll = 0
  // the fewest new streets the best loop of each distance should find
  for (const [km, least] of [
    [5, 12],
    [8, 18],
    [10, 25],
    [15, 35],
  ]) {
    const t = performance.now()
    const loops = planLoops(pl, fog.runs, home, km, 1)
    const ms = performance.now() - t
    assert.ok(ms < 3000, `${km} km took ${Math.round(ms)} ms`)
    assert.ok(loops.length >= 3, `${loops.length} loops for ${km} km`)
    for (const loop of loops) {
      isLoop(ways, loop, start, km)
      // not much of it twice
      assert.ok(loop.again <= 0.15 * loop.m, `${Math.round(loop.again)} m again of ${Math.round(loop.m)}`)
      for (const p of loop.fresh) assert.ok(!lit.has(p))
      said += loop.streets
      for (let from = 0; from < 100; from += 10) litAll += litByRun(net, runs, loop, runs[0].run.at, from) / 10
    }
    const [best] = loops
    assert.ok(best.streets >= least, `${best.streets} new streets in ${km} km`)
    // what a run along it would light, outlined as a watch would, is about what it says
    const real = litByRun(net, runs, best, runs[0].run.at)
    assert.ok(real >= 0.8 * best.streets && real <= 1.25 * best.streets, `${real} lit against ${best.streets} said`)
    // the best first, and none much like another
    for (let i = 1; i < loops.length; i++) assert.ok(loops[i].streets <= loops[i - 1].streets)
  }
  // and over all of them, what they say is what runs along them light (counting a street that half the outlines light said 6% more)
  assert.ok(Math.abs(said - litAll) <= 0.03 * litAll, `${said} said against ${litAll.toFixed(1)} lit`)
  // the same seed plans the same loops; another plans others
  const [a, b, c] = [planLoops(pl, fog.runs, home, 8, 1), planLoops(pl, fog.runs, home, 8, 1), planLoops(pl, fog.runs, home, 8, 2)]
  assert.deepEqual(
    a.map((l) => l.xy),
    b.map((l) => l.xy),
  )
  assert.notDeepEqual(
    a.map((l) => l.xy),
    c.map((l) => l.xy),
  )
})
