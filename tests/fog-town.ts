// What the fog of war tests share: writing a made-up town the way scripts/vienna.mjs and scripts/vienna-ways.mjs write
// Vienna, and a made-up run through it as a watch would outline it.
import type { Activity } from '../src/data/types'

/** One whole number in Google's polyline encoding, as the scripts write them. */
export function encode(v: number) {
  let n = v < 0 ? ~(v << 1) : v << 1
  let out = ''
  while (n >= 0x20) {
    out += String.fromCharCode((0x20 | (n & 0x1f)) + 63)
    n >>= 5
  }
  return out + String.fromCharCode(n + 63)
}

/** points as a line: the first, then each step from the one before */
export const line = (pts: [number, number][]) => pts.map(([x, y], i) => encode(x - (i ? pts[i - 1][0] : 0)) + encode(y - (i ? pts[i - 1][1] : 0))).join('')

let n = 0
/**
 * a run measured from `at`, its outline a point every 100 m along these corners and a few metres off the line, as a watch
 * draws it: from the start, then from `from` metres in (where the watch's points fall drifts from run to run)
 */
export function run(at: [number, number], corners: [number, number][], from = 0): Activity {
  const route: number[] = from ? [...corners[0]] : []
  let next = from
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
  return { id: `r${n++}`, sport: 'run', start: '2026-11-20T08:00:00Z', distanceM: done, run: { at, route } } as unknown as Activity
}
