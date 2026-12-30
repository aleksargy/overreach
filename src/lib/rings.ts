// The Football tab's ring: the season's games stand round the ball, a place each, and the ring turns under a finger.
// This is where a turn is worked out: which game it puts at the front, where a fling settles, and which games a long
// season shows. No drawing and no React; components/light/rings.ts draws it.

import { clamp } from './math'

/** the most games standing round the ball at once: a longer season's come round at the back as the ring turns */
export const RING_MAX = 16
/** empty places that part the latest game from the season's first, so a turn past the one comes to the other */
const GAP = 2

/** The places round the ball: one for each game it shows, and the two that part the season's ends. */
export const placesOf = (n: number) => Math.min(n, RING_MAX) + GAP

const wrap = (x: number, m: number) => ((x % m) + m) % m

/** Which game a turn of the ring puts at the front. In the two empty places it's the game beside them. */
export function slotOf(pos: number, n: number): number {
  if (n <= 0) return -1
  const k = wrap(Math.round(pos), n + GAP)
  return k < n ? k : k === n ? n - 1 : 0
}

/** The whole place nearest `pos` that has a game in it: where the ring comes to rest. */
export function gameNear(pos: number, n: number): number {
  const r = Math.round(pos)
  const k = wrap(r, n + GAP)
  return k === n ? r - 1 : k === n + 1 ? r + 1 : r
}

/** How many places back from the front game `i` stands with the ring turned to `pos`, the short way round: under 0 for one ahead of it. */
export function behind(i: number, pos: number, n: number): number {
  const m = n + GAP
  const back = wrap(pos - i, m)
  return back > m / 2 ? back - m : back
}

/** Where to turn the ring to from `pos` so that game `i` comes to the front, the short way round. */
export const turnTo = (pos: number, i: number, n: number) => Math.round(pos) - behind(i, Math.round(pos), n)

/** A ring at rest keeps to the places it has, so it doesn't count up for ever as it goes round. */
export const settled = (pos: number, n: number) => wrap(pos, n + GAP)

/**
 * How much of game `i` shows with the ring turned to `pos`: 1 on the ring, 0 off it. Only a long season hides any:
 * the games more than half the ring away from the front, fading over the last place so they come round, not pop in.
 */
export const shown = (i: number, pos: number, n: number) => (n <= RING_MAX ? 1 : clamp(RING_MAX / 2 + 0.5 - Math.abs(behind(i, pos, n)), 0, 1))

/** The ring as it turns: where it is, where it's going, how fast, and how stiff the pull to there is. */
export interface Spin {
  pos: number
  to: number
  v: number
  w: number
}

/** how fast it has to be let go (places a second) to run on, and the most it will */
const FLING = 1.5
const FASTEST = 20

/** Let go after a drag: fast enough and it runs on a few games, and either way it settles with a game at the front. */
export function release(s: Spin, v: number, n: number): Spin {
  const fast = Math.abs(v) > FLING
  const speed = fast ? clamp(v, -FASTEST, FASTEST) : 0
  return { pos: s.pos, to: gameNear(s.pos + speed * 0.24, n), v: speed, w: fast ? 7.5 : 10 }
}

/** A moment later: a spring pulls it to where it's going without swinging past, and it stops once it's there. */
export function step(s: Spin, dt: number): Spin & { done: boolean } {
  const v = s.v + (-(s.w * s.w) * (s.pos - s.to) - 2 * s.w * s.v) * dt
  const pos = s.pos + v * dt
  if (Math.abs(pos - s.to) < 0.01 && Math.abs(v) < 0.1) return { ...s, pos: s.to, v: 0, done: true }
  return { ...s, pos, v, done: false }
}
