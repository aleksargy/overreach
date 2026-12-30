import assert from 'node:assert/strict'
import { test } from 'node:test'
import { paceWidth } from '../src/components/light/engine'
import { GUT, rodsOf, rowOf, slidTo } from '../src/components/light/rods'

/** a chart of splits across a phone 390 px wide, from edge to edge of it */
const W = 390
const BOX = { w: W, h: 170, over: 26, under: 34 }
const ROOM = W - 2 * GUT
const PACE = paceWidth('5:12')

/** the row's rods from the left, all lit half way */
const row = (n: number, value = PACE, at = 0, w = W) => rodsOf(Array(n).fill(0.5), { ...BOX, w }, value, at).sort((a, b) => a.i - b.i)
/** what's between the values over each two rods side by side */
const between = (n: number, value: number, at = 0, w = W) =>
  row(n, value, at, w)
    .slice(1)
    .map((r, i) => r.top[0] - row(n, value, at, w)[i].top[0] - value)

test('up to ten paces fit side by side with some space between them, and the row doesn’t slide', () => {
  for (let n = 2; n <= 10; n++) {
    assert.equal(rowOf(n, ROOM, PACE).slide, 0, `${n} splits`)
    assert.ok(Math.min(...between(n, PACE)) > 3, `${n} splits: ${Math.min(...between(n, PACE))}`)
    // and none of them is over the gutters
    const rods = row(n)
    assert.ok(rods[0].foot[0] - PACE / 2 > GUT - 0.5 && rods[n - 1].foot[0] + PACE / 2 < W - GUT + 0.5, `${n} splits`)
  }
})

test('more of them keep their distance and slide, and so do fewer once a pace is a figure longer', () => {
  const walk = paceWidth('12:40')
  for (const [n, value] of [
    [11, PACE],
    [42, PACE],
    [9, walk],
  ]) {
    const { slide } = rowOf(n, ROOM, value)
    assert.ok(slide > 0, `${n} splits`)
    for (const at of [0, slide / 2, slide]) assert.ok(Math.min(...between(n, value, at)) > 5, `${n} splits slid ${at}`)
  }
  assert.equal(rowOf(8, ROOM, walk).slide, 0)
  // a wider phone has room for as many, a narrower one for fewer
  assert.equal(rowOf(10, 402 - 2 * GUT, PACE).slide, 0)
  assert.ok(rowOf(10, 360 - 2 * GUT, PACE).slide > 0)
})

test('a row that slides starts with its first rod at the one gutter and ends with its last at the other', () => {
  const { slide } = rowOf(21, ROOM, PACE)
  const start = row(21)
  assert.equal(start[0].i, 0)
  assert.ok(Math.abs(start[0].foot[0] - PACE / 2 - GUT) < 0.5)
  const end = row(21, PACE, slide)
  assert.equal(end.at(-1)!.i, 20)
  assert.ok(Math.abs(end.at(-1)!.foot[0] + PACE / 2 - (W - GUT)) < 0.5)
  // only what's on the screen or about to be is worked out
  assert.ok(start.length < 15 && end.length < 15)
})

test('a row that fits stands where it stands, however far it was slid while the screen was narrower', () => {
  // eleven splits slide across the phone and fit once it's on its side
  assert.ok(rowOf(11, 402 - 2 * GUT, PACE).slide > 0)
  assert.deepEqual(row(11, PACE, 54, 444), row(11, PACE, 0, 444))
})

test('it opens with the fastest in the middle, or as near to it as the ends of the row allow', () => {
  const { slide } = rowOf(21, ROOM, PACE)
  assert.equal(slidTo(0, 21, W, PACE), 0)
  assert.equal(slidTo(20, 21, W, PACE), slide)
  const at = slidTo(10, 21, W, PACE)
  const fastest = row(21, PACE, at).find((r) => r.i === 10)!
  assert.ok(Math.abs(fastest.foot[0] - W / 2) < 5, `${fastest.foot[0]}`)
  assert.equal(slidTo(6, 10, W, PACE), 0)
})

test('a rod is lit as far up as its share, and the furthest is drawn first', () => {
  const height = (lit: number) => {
    const ys = rodsOf([1, lit, 1], BOX)
      .find((r) => r.i === 1)!
      .core.faces.flatMap((f) => f.p.map((p) => p[1]))
    return Math.max(...ys) - Math.min(...ys)
  }
  // the lit part has some depth of its own, so half as high isn't quite half the pixels
  assert.ok(height(0.5) / height(1) > 0.45 && height(0.5) / height(1) < 0.6, `${height(0.5) / height(1)}`)
  assert.ok(height(0) < height(1) / 5)
  const far = rodsOf(Array(12).fill(1), BOX).map((r) => r.full.z)
  assert.deepEqual(
    far,
    [...far].sort((a, b) => b - a),
  )
})

test('however many rods there are, the whole row is on its chart and in the middle of it', () => {
  for (const n of [3, 5, 8, 12, 20, 42, 80, 160]) {
    const box = { w: 342, h: 120, over: 12, under: 10 }
    const at = rodsOf(Array(n).fill(1), box).flatMap((r) => r.full.faces.flatMap((f) => f.p))
    const [xs, ys] = [at.map((p) => p[0]), at.map((p) => p[1])]
    assert.ok(Math.min(...xs) > 0 && Math.max(...xs) < box.w, `${n} rods across: ${Math.min(...xs)} to ${Math.max(...xs)}`)
    assert.ok(Math.min(...ys) > 0 && Math.max(...ys) < box.h, `${n} rods up: ${Math.min(...ys)} to ${Math.max(...ys)}`)
    assert.ok(Math.abs(Math.min(...xs) - (box.w - Math.max(...xs))) < 6, `${n} rods: ${Math.min(...xs)} at the left, ${box.w - Math.max(...xs)} at the right`)
  }
})
