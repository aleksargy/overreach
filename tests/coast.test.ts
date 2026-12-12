// The run map's coastlines and borders close in, from OpenStreetMap: which cells, and how a cell is fetched, cut,
// thinned and kept. The map service is always the fake (tests/fake-garmin.ts) or a stand-in here, never the real one.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { clip, coastQuery, coastText, fetchCoast, OVERPASS, thinned } from '../netlify/lib/coast'
import { cellBounds, cellBox, cellName, cellsIn, cellsOf } from '../src/lib/coast'
import { KY, kxAt } from '../src/lib/ghost'
import { fromWorld, outlinesOf } from '../src/lib/routes'

/** a run measured from `at`, its outline a line from `from` to `to` (metres east and north of `at`) */
const run = (at: [number, number], from: [number, number], to: [number, number]) => {
  const route: number[] = []
  for (let i = 0; i <= 20; i++) route.push(Math.round(from[0] + ((to[0] - from[0]) * i) / 20), Math.round(from[1] + ((to[1] - from[1]) * i) / 20))
  return { sport: 'run', run: { at, route } }
}

test('a cell is half a degree, named after its south-west corner, and only a real one is taken', () => {
  assert.equal(cellName(51.5, -0.5), '51.5_-0.5')
  assert.equal(cellName(-34, 18.5), '-34.0_18.5')
  assert.deepEqual(cellBounds('51.5_-0.5'), [51.5, -0.5, 52, 0])
  assert.deepEqual(cellBounds('-90.0_-180.0'), [-90, -180, -89.5, -179.5])
  for (const bad of ['51.3_0.0', '90.0_0.0', '0.0_180.0', '-0.0_0.0', '051.5_0.0', '51.5_0', '51.5_-0.5/../state', '', 'stream/g-1']) assert.equal(cellBounds(bad), undefined, bad)
  // the cells a box on the world map touches, and a cell's own box, agree
  const box = cellBox('48.0_16.0')!
  const [hx, hy] = [(box[2] - box[0]) / 4, (box[3] - box[1]) / 4]
  assert.deepEqual(cellsIn([box[0] + hx, box[1] + hy, box[2] - hx, box[3] - hy]), ['48.0_16.0'])
  assert.deepEqual(cellsIn([box[0] - hx, box[1] + hy, box[2] - hx, box[3] - hy]).sort(), ['48.0_15.5', '48.0_16.0'])
})

test('the cells are the ones within 10 km of where the runs went, the most run first', () => {
  const VIENNA: [number, number] = [48.2, 16.25]
  const cells = cellsOf([
    // round the middle of a cell: that cell only
    run(VIENNA, [-2000, -1000], [2000, 1000]),
    run(VIENNA, [0, 0], [3000, 0]),
    // a run from a holiday by a cell's edge: 8 km from 30.5° N, so the cell south of it comes too
    run([30.6, 34.8], [0, -2000], [0, -1500]),
    // runs without an outline, and things that aren't runs, aren't asked about
    { sport: 'run', run: { at: VIENNA } },
    { sport: 'ride', run: { at: [10.2, 10.2] as [number, number], route: [0, 0, 100, 0] } },
  ])
  assert.deepEqual(cells, ['48.0_16.0', '30.0_34.5', '30.5_34.5'])
  // 10 km past the furthest a run went reaches into the next cell when it's 9 km from it, and not when it's 11 km
  const edge = Math.round((16.5 - 16.25) * kxAt(48.2))
  assert.deepEqual(cellsOf([run(VIENNA, [0, 0], [edge - 9_000, 0])]).sort(), ['48.0_16.0', '48.0_16.5'])
  assert.deepEqual(cellsOf([run(VIENNA, [0, 0], [edge - 11_000, 0])]), ['48.0_16.0'])
  assert.deepEqual(cellsOf([]), [])
})

test('the query asks for the cell’s coastline and its land borders, not the borders out at sea', () => {
  const q = coastQuery('43.0_-2.0')
  assert.match(q, /^\[out:json\]\[timeout:20\];/)
  assert.match(q, /way\["natural"="coastline"\]\(43,-2,43\.5,-1\.5\)/)
  assert.match(q, /way\["boundary"="administrative"\]\["admin_level"="2"\]\["maritime"!="yes"\]\(43,-2,43\.5,-1\.5\)/)
  assert.match(q, /out geom;$/)
})

test('a line is cut where it crosses out of the cell, and back in', () => {
  const box: [number, number, number, number] = [0, 0, 1, 1]
  const round = (pieces: [number, number][][]) => pieces.map((piece) => piece.map(([x, y]) => [Math.round(x * 1e9) / 1e9, Math.round(y * 1e9) / 1e9]))
  const line: [number, number][] = [
    [-1, 0.5],
    [0.5, 0.5],
    [0.5, 2],
    [0.75, 0.5],
    [0.9, 0.5],
  ]
  // in at the west edge, out at the north, back in further along it
  assert.deepEqual(round(clip(line, box)), [
    [
      [0, 0.5],
      [0.5, 0.5],
      [0.5, 1],
    ],
    [
      [0.666666667, 1],
      [0.75, 0.5],
      [0.9, 0.5],
    ],
  ])
  // a line that only passes by is left out
  const by: [number, number][] = [
    [-1, -1],
    [2, -1],
  ]
  assert.deepEqual(clip(by, box), [])
})

test('thinning keeps every point it drops within 2 m of the line that’s left', () => {
  const kx = kxAt(43.25)
  // a wavy kilometre along the coast, a point every 5 m
  const line: [number, number][] = Array.from({ length: 201 }, (_, i) => [-1.7 + (i * 5) / kx, 43.3 + (Math.sin(i / 9) * 6 + Math.sin(i / 2.3) * 0.8) / KY])
  const thin = thinned(line, kx)
  assert.ok(thin.length < line.length / 2, `${thin.length} of ${line.length} points kept`)
  assert.deepEqual([thin[0], thin[thin.length - 1]], [line[0], line[line.length - 1]])
  const m = ([lon, lat]: [number, number]): [number, number] => [lon * kx, lat * KY]
  for (const p of line) {
    let best = Infinity
    for (let i = 0; i + 1 < thin.length; i++) {
      const [a, b, q] = [m(thin[i]), m(thin[i + 1]), m(p)]
      const [vx, vy] = [b[0] - a[0], b[1] - a[1]]
      const t = Math.max(0, Math.min(1, ((q[0] - a[0]) * vx + (q[1] - a[1]) * vy) / (vx * vx + vy * vy)))
      best = Math.min(best, Math.hypot(q[0] - a[0] - t * vx, q[1] - a[1] - t * vy))
    }
    assert.ok(best <= 2.01, `${best.toFixed(2)} m off`)
  }
})

test('a cell is kept as the run map’s outlines are, and comes back onto the world map within a metre or so', () => {
  const at = (lat: number, lon: number) => ({ lat, lon })
  const text = coastText('43.0_-2.0', {
    elements: [
      // a coast running out of the cell to the north
      { type: 'way', geometry: [at(43.3, -1.8), at(43.4, -1.79), at(43.6, -1.78)] },
      // a border with a point Overpass couldn't place: two lines
      { type: 'way', geometry: [at(43.2, -1.6), at(43.21, -1.61), null, at(43.25, -1.62), at(43.26, -1.6)] },
      // a way wholly outside, and something that isn't a way
      { type: 'way', geometry: [at(44, -1.8), at(44.1, -1.8)] },
      { type: 'node' },
    ],
  })
  const [head, ...rest] = text.trimEnd().split('\n')
  assert.equal(head, '0.00001 0.00001 -2 43')
  assert.equal(rest.length, 3)
  const lines = outlinesOf(text)
  assert.equal(lines.length, 3)
  const [lat0, lon0] = fromWorld(lines[0].xy[0], lines[0].xy[1])
  assert.ok(Math.abs(lat0 - 43.3) * KY < 1.2 && Math.abs(lon0 + 1.8) * kxAt(43.3) < 1.2)
  // the coast stops at the cell's northern edge
  const n = lines[0].xy.length
  const [latN, lonN] = fromWorld(lines[0].xy[n - 2], lines[0].xy[n - 1])
  assert.ok(Math.abs(latN - 43.5) < 1e-5 && Math.abs(lonN + 1.785) < 1e-4, `${latN} ${lonN}`)
  // an empty cell is just its grid: fetched, with nothing to draw
  assert.equal(coastText('48.0_16.0', { elements: [] }), '0.00001 0.00001 16 48\n')
  assert.deepEqual(outlinesOf('0.00001 0.00001 16 48\n'), [])
})

/** a stand-in for the map servers: each answers as given, and what was asked is kept */
function servers(answers: Record<string, () => Response>) {
  const asked: { url: string; body: string; agent: string | null }[] = []
  const f = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    asked.push({ url, body: String(init?.body), agent: new Headers(init?.headers).get('user-agent') })
    return answers[new URL(url).host]()
  }) as typeof fetch
  return { f, asked }
}
const json = (body: unknown) => () => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } })
const [MAIN, OTHER] = OVERPASS.map((u) => new URL(u).host)
const COAST = {
  elements: [
    {
      type: 'way',
      geometry: [
        { lat: 43.3, lon: -1.8 },
        { lat: 43.31, lon: -1.79 },
      ],
    },
  ],
}

test('a cell comes from the main map server, or the other one when it’s full or broken, and only the cell’s corners go out', async () => {
  // the main one answers
  let s = servers({ [MAIN]: json(COAST), [OTHER]: () => assert.fail('asked the other server') })
  assert.equal((await fetchCoast('43.0_-2.0', { fetch: s.f, timeoutMs: 5_000 })).split('\n').length, 3)
  assert.equal(s.asked.length, 1)
  assert.deepEqual(new URLSearchParams(s.asked[0].body).get('data'), coastQuery('43.0_-2.0'))
  assert.deepEqual([...new URLSearchParams(s.asked[0].body).keys()], ['data'])
  // a generic name, nothing about whose map it is
  assert.equal(s.asked[0].agent, 'map-data-script')

  // full: 502 every time it's asked, and the other one answers
  const waited: number[] = []
  const wait = async (ms: number) => void waited.push(ms)
  s = servers({ [MAIN]: () => new Response('# 502 Gateway Timeout', { status: 502 }), [OTHER]: json(COAST) })
  assert.ok((await fetchCoast('43.0_-2.0', { fetch: s.f, timeoutMs: 12_000, wait })).startsWith('0.00001 0.00001 -2 43\n'))
  assert.deepEqual(
    s.asked.map((a) => new URL(a.url).host),
    [MAIN, MAIN, MAIN, MAIN, OTHER],
  )
  assert.deepEqual(waited, [1_000, 2_000, 4_000])

  // a broken server answers 200 with a page of HTML, and a query that ran out of time answers with a remark: neither counts
  s = servers({
    [MAIN]: () => new Response('<html><body>runtime error: open64: 2 No such file or directory</body></html>', { headers: { 'content-type': 'text/html' } }),
    [OTHER]: json({ elements: [], remark: 'runtime error: Query timed out in "query" at line 1 after 21 seconds.' }),
  })
  await assert.rejects(fetchCoast('43.0_-2.0', { fetch: s.f, timeoutMs: 5_000, wait }), (e: Error) => {
    assert.match(e.message, /^The map service failed: /)
    assert.match(e.message, new RegExp(`${MAIN} answered without the data; ${OTHER} runtime error: Query timed out`))
    return true
  })
})

test('a full map server is asked again after a wait, longer each time, while there’s time for it and an answer', async () => {
  const waited: number[] = []
  const wait = async (ms: number) => void waited.push(ms)
  // too many asks, then every worker busy, then it answers
  let tries = 0
  const busy = [429, 502]
  let s = servers({ [MAIN]: () => (tries < busy.length ? new Response('busy', { status: busy[tries++] }) : json(COAST)()), [OTHER]: () => assert.fail('asked the other server') })
  assert.equal((await fetchCoast('43.0_-2.0', { fetch: s.f, timeoutMs: 12_000, wait })).split('\n').length, 3)
  assert.deepEqual(waited, [1_000, 2_000])
  assert.equal(s.asked.length, 3)

  // a broken one isn't asked again: the other one is
  waited.length = 0
  s = servers({ [MAIN]: () => new Response('nope', { status: 500 }), [OTHER]: json(COAST) })
  await fetchCoast('43.0_-2.0', { fetch: s.f, timeoutMs: 12_000, wait })
  assert.deepEqual(waited, [])
  assert.deepEqual(
    s.asked.map((a) => new URL(a.url).host),
    [MAIN, OTHER],
  )

  // with no time for a wait and an answer after it, it goes straight on to the other one
  s = servers({ [MAIN]: () => new Response('busy', { status: 503 }), [OTHER]: () => new Response('busy', { status: 504 }) })
  await assert.rejects(fetchCoast('43.0_-2.0', { fetch: s.f, timeoutMs: 2_500, wait }), /overpass-api\.de answered 503; overpass\.private\.coffee answered 504/)
  assert.deepEqual(waited, [])
  assert.equal(s.asked.length, 2)
})
