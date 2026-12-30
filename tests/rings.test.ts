import assert from 'node:assert/strict'
import { test } from 'node:test'
import { RING_MAX, behind, gameNear, placesOf, release, settled, shown, slotOf, step, turnTo, type Spin } from '../src/lib/rings'

test('a turn of the ring puts a game at the front, and the two empty places go to the game beside them', () => {
  // five games: places 0 to 4, then two empty ones
  assert.deepEqual(
    [0, 1, 4, 5, 6, 7, -1, -2, -3].map((x) => slotOf(x, 5)),
    [0, 1, 4, 4, 0, 0, 0, 4, 4],
  )
  assert.equal(slotOf(2.4, 5), 2)
  assert.equal(slotOf(2.6, 5), 3)
  assert.equal(slotOf(0, 0), -1)
})

test('the ring comes to rest on a place with a game in it', () => {
  assert.deepEqual(
    [3.4, 4.6, 5.6, 6.4, -0.6, -1.6].map((x) => gameNear(x, 5)),
    // 5 and 6 are the empty places: 5 goes back to the latest game, 6 on to the first (which is 7); -1 is 6 again, -2 is 5
    [3, 4, 7, 7, 0, -3],
  )
  // and wherever it rests, a game is at the front
  for (let x = -12; x <= 12; x += 0.37) assert.ok(slotOf(gameNear(x, 5), 5) >= 0 && slotOf(gameNear(x, 5), 5) < 5)
})

test('a game comes round to the front the short way', () => {
  // from the first of five games to the last is two places back through the empty ones, not four on
  assert.equal(turnTo(0, 4, 5), -3)
  assert.equal(turnTo(0, 2, 5), 2)
  assert.equal(turnTo(7, 1, 5), 8)
  assert.equal(settled(-3, 5), 4)
  assert.equal(settled(8, 5), 1)
})

test('a season longer than the ring goes all the way round too, and shows the games round the one at the front', () => {
  const n = 30
  assert.equal(placesOf(n), RING_MAX + 2)
  assert.equal(placesOf(5), 7)
  // past the latest come the two empty places, then the season's first
  assert.deepEqual(
    [29, 30, 31, 32, 35, -3].map((x) => slotOf(x, n)),
    [29, 29, 0, 0, 3, 29],
  )
  // so from the latest to the fourth is six places on, not twenty-six back
  assert.equal(turnTo(29, 3, n), 35)
  assert.equal(behind(3, 29, n), -6)
  assert.equal(behind(22, 29, n), 7)
  // with the latest at the front: the seven before it are whole and the eighth is going; the first five are whole too, across the gap
  assert.deepEqual(
    [29, 22, 21, 20, 12, 6, 5, 4, 0].map((i) => shown(i, 29, n)),
    [1, 1, 0.5, 0, 0, 0, 0.5, 1, 1],
  )
  // a short season shows every game wherever the ring is
  assert.equal(shown(0, 4, 5), 1)
})

test("whatever's at the front, the ring is as full in a long season as in a short one", () => {
  for (const n of [RING_MAX, RING_MAX + 1, 23, 60])
    for (let front = 0; front < n; front++) {
      const there = Array.from({ length: n }, (_, i) => i).filter((i) => shown(i, front, n) > 0)
      // sixteen, or fewer by what the two empty places take of a long season's
      assert.ok(there.length >= RING_MAX - 2, `${n} games with ${front} at the front: ${there.length}`)
      // and never two in one place
      const places = there.map((i) => (behind(i, front, n) + placesOf(n)) % placesOf(n))
      assert.equal(new Set(places).size, there.length)
    }
})

test('let go slowly the ring settles on the nearest game; flung, it runs on and still stops on one', () => {
  const at: Spin = { pos: 2.3, to: 2.3, v: 0, w: 10 }
  assert.deepEqual(release(at, 0.4, 9), { pos: 2.3, to: 2, v: 0, w: 10 })
  const flung = release(at, 9, 9)
  assert.equal(flung.to, 4)
  assert.equal(flung.v, 9)
  let s = { ...flung, done: false }
  let peak = s.pos
  for (let i = 0; i < 600 && !s.done; i++) {
    s = step(s, 1 / 60)
    peak = Math.max(peak, s.pos)
  }
  assert.equal(s.done, true)
  assert.equal(s.pos, 4)
  assert.equal(s.v, 0)
  // it doesn't swing far past the game it stops on
  assert.ok(peak < 4.6, `went to ${peak}`)
  // however hard it's flung it only runs on so far
  assert.equal(release(at, 500, 9).v, 20)
})
