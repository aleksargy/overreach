import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import type { Activity } from '../src/data/types'
import { aroundVienna, streetsOf } from '../src/lib/streets'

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

test('only runs with an outline around Vienna count', () => {
  const a = { sport: 'run', run: { at: [48.2, 16.4], route: [0, 0, 100, 0] } } as unknown as Activity
  assert.equal(aroundVienna(a), true)
  assert.equal(aroundVienna({ ...a, run: { at: [51.5, -0.1], route: [0, 0, 100, 0] } } as Activity), false)
  assert.equal(aroundVienna({ ...a, run: { at: [48.2, 16.4] } } as Activity), false)
  assert.equal(aroundVienna({ ...a, sport: 'ride' } as Activity), false)
})

test('a file of streets comes back as its stretches, the districts before them skipped', () => {
  // one district, then a street of two stretches and a street of one, in units of 2 m
  const file = [
    '48.2 16.4 2 1',
    `1\tTown\t0,0\t${line([
      [-300, -300],
      [800, -300],
      [800, 450],
      [-300, 450],
    ])}`,
    `!${line([
      [0, 0],
      [500, 0],
    ])} !${line([
      [500, 6],
      [0, 6],
    ])}`,
    `!${line([
      [250, 0],
      [250, 200],
      [300, 400],
    ])}`,
    '',
  ].join('\n')
  const net = streetsOf(file)
  assert.deepEqual(net.at, [48.2, 16.4])
  assert.deepEqual([...net.starts], [0, 2, 4, 7])
  assert.deepEqual([...net.xy], [0, 0, 1000, 0, 1000, 12, 0, 12, 500, 0, 500, 400, 600, 800])
})

test("Vienna's streets come back from their file", () => {
  const net = streetsOf(readFileSync(new URL('../src/data/vienna.txt', import.meta.url), 'utf8'))
  assert.deepEqual(net.at, [48.22, 16.38])
  // tens of thousands of stretches, a few thousand kilometres of them, all within the city
  let km = 0
  for (let s = 0; s + 1 < net.starts.length; s++)
    for (let i = net.starts[s] + 1; i < net.starts[s + 1]; i++) km += Math.hypot(net.xy[2 * i] - net.xy[2 * i - 2], net.xy[2 * i + 1] - net.xy[2 * i - 1]) / 1000
  assert.ok(net.starts.length > 10_000, `${net.starts.length}`)
  assert.ok(km > 2800 && km < 4000, `${km}`)
  for (let i = 0; i < net.xy.length; i++) assert.ok(Math.abs(net.xy[i]) < 25_000)
})
