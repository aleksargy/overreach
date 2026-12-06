import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import type { Activity } from '../src/data/types'
import { DISTRICT_M, aroundVienna, districtAt, fogOf, litLines, onMap, streetsOf, type Streets } from '../src/lib/fog'
import { KY, kxAt } from '../src/lib/ghost'

/** One whole number in Google's polyline encoding, as scripts/vienna.mjs writes them. */
function encode(v: number) {
  let n = v < 0 ? ~(v << 1) : v << 1
  let out = ''
  while (n >= 0x20) {
    out += String.fromCharCode((0x20 | (n & 0x1f)) + 63)
    n >>= 5
  }
  return out + String.fromCharCode(n + 63)
}
const line = (pts: [number, number][]) => pts.map(([x, y], i) => encode(x - (i ? pts[i - 1][0] : 0)) + encode(y - (i ? pts[i - 1][1] : 0))).join('')

const AT: [number, number] = [48.2, 16.4]
/**
 * A town of one district, a kilometre and a half square, measured in metres from AT: a high street east to west with a
 * carriageway each way, a road crossing it, one alongside it a block north, a street forking off it and a lane off the
 * crossing road.
 */
const TOWN = [
  `${AT.join(' ')} 1 1`,
  `1\tTown\t0,0\t${line([
    [-600, -600],
    [1600, -600],
    [1600, 900],
    [-600, 900],
    [-600, -600],
  ])}`,
  // 0: the high street, both ways
  `!${line([
    [0, 0],
    [1000, 0],
  ])} !${line([
    [1000, 12],
    [0, 12],
  ])}`,
  // 1: the road across it
  `!${line([
    [500, -300],
    [500, 300],
  ])}`,
  // 2: the street a block north
  `!${line([
    [0, 70],
    [1000, 70],
  ])}`,
  // 3: a street forking off the high street at 35°
  `!${line(
    [
      [700, 0],
      [700 + 400 * Math.cos(0.61), Math.round(-400 * Math.sin(0.61))],
    ].map(([x, y]) => [Math.round(x), y] as [number, number]),
  )}`,
  // 4: a lane off the road across, going east
  `!${line([
    [500, 200],
    [900, 200],
  ])}`,
].join('\n')

let n = 0
/** a run through the town, its outline a point every 100 m along these corners and a few metres off the line, as a watch draws it */
function run(corners: [number, number][]): Activity {
  const route: number[] = []
  let next = 0
  let done = 0
  for (let i = 1; i < corners.length; i++) {
    const [[ax, ay], [bx, by]] = [corners[i - 1], corners[i]]
    const len = Math.hypot(bx - ax, by - ay)
    for (; next <= done + len; next += 100) {
      const [t, k] = [(next - done) / len, route.length / 2]
      route.push(Math.round(ax + (bx - ax) * t + (k % 3) * 3), Math.round(ay + (by - ay) * t - (k % 2) * 4))
    }
    done += len
  }
  route.push(...corners[corners.length - 1])
  return { id: `r${n++}`, sport: 'run', start: '2026-11-20T08:00:00Z', distanceM: done, run: { at: AT, route } } as unknown as Activity
}

/** how much of each street was run (m) */
function runOf(net: Streets, fog: ReturnType<typeof fogOf>) {
  const m = new Map<number, number>()
  for (let p = 0; p < net.px.length; p++) if (fog.runs[p]) m.set(net.street[p], (m.get(net.street[p]) ?? 0) + net.pm[p])
  return (s: number) => Math.round(m.get(s) ?? 0)
}

test('a run straight down the high street lights it, both ways, and nothing it passes', () => {
  const net = streetsOf(TOWN)
  assert.equal(net.streetM.length, 5)
  assert.deepEqual([...net.streetM].map(Math.round), [2000, 600, 1000, 400, 400])
  const fog = fogOf(net, [
    run([
      [0, 5],
      [1000, 5],
    ]),
  ])
  const ran = runOf(net, fog)
  // the high street, both carriageways, end to end
  assert.ok(ran(0) >= 1960, `${ran(0)}`)
  // not the road it crosses, the street a block north, nor the one forking off at 35°
  assert.equal(ran(1), 0)
  assert.equal(ran(2), 0)
  assert.equal(ran(3), 0)
  assert.equal(fog.streets, 1)
  assert.equal(fog.of, 5)
  assert.deepEqual(
    fog.districts.map((d) => d.name),
    ['Town'],
  )
  assert.ok(fog.districts[0].m >= DISTRICT_M)
})

test('a run that turns a corner lights both streets up to the corner, not past it', () => {
  const net = streetsOf(TOWN)
  // along the high street to the crossing, north up the road across and east along the lane; the outline's points fall
  // 50 m either side of the first corner, so its step cuts across it
  const fog = fogOf(net, [
    run([
      [-50, 5],
      [500, 5],
      [500, 200],
      [900, 200],
    ]),
  ])
  const ran = runOf(net, fog)
  // the high street, both ways, to the corner and no more than a piece past it
  assert.ok(ran(0) >= 960 && ran(0) <= 1080, `${ran(0)}`)
  // the road across, from the high street to the lane, and not south of the high street
  assert.ok(ran(1) >= 180 && ran(1) <= 260, `${ran(1)}`)
  // the lane, end to end
  assert.ok(ran(4) >= 380, `${ran(4)}`)
  // the street a block north runs the way the run went, but 70 m off: it isn't lit
  assert.equal(ran(2), 0)
})

test('a piece counts once a run, and the runs over it add up', () => {
  const net = streetsOf(TOWN)
  const there = run([
    [0, 5],
    [1000, 5],
  ])
  // out and back along the same street is one run over it, twice round is still one
  const back = run([
    [0, 5],
    [1000, 5],
    [0, 5],
  ])
  const fog = fogOf(net, [there, back])
  assert.equal(fog.ran, 2)
  assert.equal(Math.max(...fog.runs), 2)
  // drawn as lines, a stretch a line for each number of runs, adding up to what was run
  const lines = litLines(net, fog)
  const drawn = lines.reduce((t, l) => {
    for (let i = 2; i < l.xy.length; i += 2) t += Math.hypot(l.xy[i] - l.xy[i - 2], l.xy[i + 1] - l.xy[i - 1])
    return t
  }, 0)
  assert.equal(Math.round(drawn), runOf(net, fog)(0))
  assert.ok(lines.every((l) => l.k === 2))
})

test('only runs with an outline around Vienna count', () => {
  const a = { sport: 'run', run: { at: [48.2, 16.4], route: [0, 0, 100, 0] } } as unknown as Activity
  assert.equal(aroundVienna(a), true)
  assert.equal(aroundVienna({ ...a, run: { at: [51.5, -0.1], route: [0, 0, 100, 0] } } as Activity), false)
  assert.equal(aroundVienna({ ...a, run: { at: [48.2, 16.4] } } as Activity), false)
  assert.equal(aroundVienna({ ...a, sport: 'ride' } as Activity), false)
})

test("Vienna's streets and districts come back from their file", () => {
  const net = streetsOf(readFileSync(new URL('../src/data/vienna.txt', import.meta.url), 'utf8'))
  assert.deepEqual(
    net.districts.map((d) => d.n),
    Array.from({ length: 23 }, (_, i) => i + 1),
  )
  assert.deepEqual([net.districts[0].name, net.districts[1].name, net.districts[21].name], ['Innere Stadt', 'Leopoldstadt', 'Donaustadt'])
  // the cathedral is in the first district, the stadium in the Prater in the second, Liesing's square in the 23rd
  assert.equal(districtAt(net, ...onMap(net, 48.2085, 16.3731))?.n, 1)
  assert.equal(districtAt(net, ...onMap(net, 48.2073, 16.4208))?.n, 2)
  assert.equal(districtAt(net, ...onMap(net, 48.1352, 16.2837))?.n, 23)
  assert.equal(districtAt(net, ...onMap(net, 48.3, 16.0)), undefined)
  // every district's number sits inside it
  for (const d of net.districts) assert.equal(districtAt(net, ...d.label)?.n, d.n)
  // thousands of named streets, a few thousand kilometres of them
  const km = net.streetM.reduce((t, m) => t + m, 0) / 1000
  assert.ok(net.streetM.length > 6000 && net.streetM.length < 9000, `${net.streetM.length}`)
  assert.ok(km > 2800 && km < 4000, `${km}`)
  assert.ok(Math.abs(net.districts.reduce((t, d) => t + d.m, 0) / 1000 - km) < 1)
  // every piece is a short step along its street
  for (let p = 0; p < net.px.length; p++) assert.ok(net.pm[p] > 0 && net.pm[p] <= 20.001 && Math.abs(Math.hypot(net.ux[p], net.uy[p]) - 1) < 1e-3)

  // forty runs from Praterstern, walked on the streets: mostly Leopoldstadt, then the city and Landstraße
  const runs = JSON.parse(readFileSync(new URL('./vienna-runs.json', import.meta.url), 'utf8')).map(
    (r: { at: [number, number]; route: number[]; distanceM: number }, i: number) =>
      ({ id: `v${i}`, sport: 'run', start: '2026-11-01T08:00:00Z', distanceM: r.distanceM, run: { at: r.at, route: r.route } }) as unknown as Activity,
  )
  const fog = fogOf(net, runs)
  assert.equal(fog.ran, 40)
  assert.deepEqual(
    fog.districts.map((d) => d.n),
    [2, 3, 1, 20],
  )
  assert.ok(fog.streets > 80 && fog.streets < 160, `${fog.streets}`)
  assert.ok(fog.districts[0].share > 0.15 && fog.districts[0].share < 0.35, `${fog.districts[0].share}`)
  // their outlines are measured from a start rounded to 0.1°, and land on the map where they were: Praterstern
  const [x, y] = onMap(net, runs[0].run.at[0] + runs[0].run.route[1] / KY, runs[0].run.at[1] + runs[0].run.route[0] / kxAt(runs[0].run.at[0]))
  assert.equal(districtAt(net, x, y)?.n, 2)
})
