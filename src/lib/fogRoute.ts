// Fog of war's routes: a loop from home about as long as the distance picked, along as many streets you haven't run as
// it can fit in. The ways are OpenStreetMap's, every one you can run on, put into src/data/vienna-ways.txt by
// scripts/vienna-ways.mjs. Each way claims the pieces of fog's streets a run along it would light (`litAlong`), so a
// walk can count as it goes: many walks from home, each step taking the way that gains most a metre over the next few,
// and when nothing near gains, off to the nearest street that does. The loops that gain most are then lit as a run's
// outline is (`litBy`), and that count is the one shown. Pure logic, no React.

import type { Activity } from '../data/types'
import { aroundVienna, litAlong, litBy, numbersOf, onMap, STREET_SHARE, type Streets } from './fog'
import { KY, kxAt, ROUTE_STEP, routeOf, type Path } from './ghost'
import { runMapOf } from './routes'

/** how far a loop may be from the distance picked, either way */
export const SLACK = 0.02
/** a loop starts at the way nearest home, at most this far from it (m) */
const HOME_M = 400
/** a way is lit a step this long at most (m), as an outline's are */
const STEP_M = 100
/** what a street counted is worth on top of the metres toward it (worth 1 in all), and a metre of street never run */
const COUNTED = 1
const UNRUN = 0.001
/**
 * what a walk aims for on a street, past what counts it: an outline's 100 m steps cut the corners where a run turns into
 * a street and out of it, so a street run just past half often isn't lit past half (m). Short of that, the whole street.
 */
const MARGIN = 50
/**
 * how likely a run along a street this long (m) is to light it, as its outline would: an outline's steps cut across a
 * street of a few dozen metres about half the time (measured on loops planned from the forty runs in tests)
 */
const lights = (m: number) => Math.min(1, 0.4 + m / 150)
/** an outline is lit from this many places along its first 100 m, and a street counts if most of them light it */
const PHASES = [0, 25, 50, 75]
/** walks tried, and loops kept */
const WALKS = 40
export const KEEP = 5
/** two loops that share this much of the shorter (by length) are the same loop */
const SAME = 0.6
/** how far ahead a step looks: ways, and metres */
const DEPTH = 3
const AHEAD_M = 500
/** a step's score is what it gains a metre, over at least this many metres */
const LEAST_M = 60
/** the nodes looked through for the nearest street that gains, at most */
const SEARCH = 30_000
/** a way taken again costs this much more to go looking along */
const AGAIN = 1.3

/** Every way you can run on around Vienna, from src/data/vienna-ways.txt. */
export interface Ways {
  /** where the metres are measured from, latitude and longitude */
  at: [number, number]
  /** each node: a junction or a dead end */
  nx: Float64Array
  ny: Float64Array
  /** each way's ends, its length (m) and its points from end a to end b, x0, y0, …, starting at `starts[e]` (points) */
  ea: Int32Array
  eb: Int32Array
  em: Float64Array
  xy: Float64Array
  starts: Int32Array
  /** the ways at each node: node n's are adj[adjAt[n]] up to adj[adjAt[n + 1]] */
  adjAt: Int32Array
  adj: Int32Array
}

/** The ways from their file (scripts/vienna-ways.mjs says how it's laid out). */
export function waysOf(text: string): Ways {
  const lines = text.split('\n')
  const [lat0, lon0, unit, count] = lines[0].split(' ').map(Number)
  const v = numbersOf(lines[1])
  const ux = new Int32Array(count)
  const uy = new Int32Array(count)
  for (let n = 0, x = 0, y = 0; n < count; n++) {
    ux[n] = x += v[2 * n]
    uy[n] = y += v[2 * n + 1]
  }
  const ea: number[] = []
  const eb: number[] = []
  const xy: number[] = []
  const starts: number[] = []
  let a = 0
  for (let i = 2; i < lines.length; i++) {
    if (!lines[i]) continue
    const e = numbersOf(lines[i])
    a += e[0]
    const b = a + e[1]
    starts.push(xy.length / 2)
    xy.push(ux[a] * unit, uy[a] * unit)
    for (let k = 2, x = ux[a], y = uy[a]; k + 1 < e.length; k += 2) xy.push((x += e[k]) * unit, (y += e[k + 1]) * unit)
    xy.push(ux[b] * unit, uy[b] * unit)
    ea.push(a)
    eb.push(b)
  }
  starts.push(xy.length / 2)
  const em = new Float64Array(ea.length)
  for (let e = 0; e < ea.length; e++) for (let i = starts[e] + 1; i < starts[e + 1]; i++) em[e] += Math.hypot(xy[2 * i] - xy[2 * i - 2], xy[2 * i + 1] - xy[2 * i - 1])
  // each node's ways
  const adjAt = new Int32Array(count + 1)
  for (let e = 0; e < ea.length; e++) {
    adjAt[ea[e] + 1]++
    if (eb[e] !== ea[e]) adjAt[eb[e] + 1]++
  }
  for (let n = 0; n < count; n++) adjAt[n + 1] += adjAt[n]
  const adj = new Int32Array(adjAt[count])
  const fill = adjAt.slice(0, -1)
  for (let e = 0; e < ea.length; e++) {
    adj[fill[ea[e]]++] = e
    if (eb[e] !== ea[e]) adj[fill[eb[e]]++] = e
  }
  return {
    at: [lat0, lon0],
    nx: Float64Array.from(ux, (u) => u * unit),
    ny: Float64Array.from(uy, (u) => u * unit),
    ea: Int32Array.from(ea),
    eb: Int32Array.from(eb),
    em,
    xy: Float64Array.from(xy),
    starts: Int32Array.from(starts),
    adjAt,
    adj,
  }
}

/** The ways and fog's streets, with what each way would light, worked out the first time a walk looks at it. */
export interface Planner {
  ways: Ways
  net: Streets
  claims: (Int32Array | undefined)[]
  stamp: Int32Array
}

export function plannerOf(ways: Ways, net: Streets): Planner {
  if (ways.at[0] !== net.at[0] || ways.at[1] !== net.at[1]) throw new Error('the ways and the streets are measured from different places')
  return { ways, net, claims: new Array(ways.ea.length), stamp: new Int32Array(net.px.length).fill(-1) }
}

/** The pieces a run along way e would light, in order of street. */
function claimOf(pl: Planner, e: number): Int32Array {
  const got = pl.claims[e]
  if (got) return got
  const { xy, starts } = pl.ways
  const xs: number[] = []
  const ys: number[] = []
  for (let i = starts[e]; i < starts[e + 1]; i++) {
    const [x, y] = [xy[2 * i], xy[2 * i + 1]]
    if (xs.length) {
      const [x0, y0] = [xs[xs.length - 1], ys[ys.length - 1]]
      const n = Math.ceil(Math.hypot(x - x0, y - y0) / STEP_M)
      for (let k = 1; k < n; k++) {
        xs.push(x0 + ((x - x0) * k) / n)
        ys.push(y0 + ((y - y0) * k) / n)
      }
    }
    xs.push(x)
    ys.push(y)
  }
  const mine: number[] = []
  litAlong(pl.net, xs, ys, (p) => {
    if (pl.stamp[p] === e) return
    pl.stamp[p] = e
    mine.push(p)
  })
  const street = pl.net.street
  return (pl.claims[e] = Int32Array.from(mine.sort((a, b) => street[a] - street[b])))
}

/** A loop planned from home. */
export interface Loop {
  /** its points in the map's metres, from home and back */
  xy: number[]
  /** how long it is (m) */
  m: number
  /** the streets it would count that no run has, lit as a run along it would light them */
  streets: number
  /** what the walk that found it made of that */
  planned: number
  /** the pieces of street it would light that no run has */
  fresh: number[]
  /** how much of it goes over ways it has been along already (m) */
  again: number
}

/** a minimum-first queue of nodes */
class Queue {
  keys: number[] = []
  vals: number[] = []
  get size() {
    return this.keys.length
  }
  clear() {
    this.keys.length = 0
    this.vals.length = 0
  }
  push(k: number, v: number) {
    const { keys, vals } = this
    let i = keys.length
    keys.push(k)
    vals.push(v)
    while (i > 0) {
      const up = (i - 1) >> 1
      if (keys[up] <= k) break
      keys[i] = keys[up]
      vals[i] = vals[up]
      i = up
    }
    keys[i] = k
    vals[i] = v
  }
  /** the node with the least key, and that key in `key` */
  key = 0
  pop(): number {
    const { keys, vals } = this
    const top = vals[0]
    this.key = keys[0]
    const k = keys.pop()!
    const v = vals.pop()!
    if (keys.length) {
      let i = 0
      for (;;) {
        const l = 2 * i + 1
        if (l >= keys.length) break
        const r = l + 1
        const c = r < keys.length && keys[r] < keys[l] ? r : l
        if (keys[c] >= k) break
        keys[i] = keys[c]
        vals[i] = vals[c]
        i = c
      }
      keys[i] = k
      vals[i] = v
    }
    return top
  }
}

/** a seeded random number from 0 to 1 */
function random(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** The node nearest a point, if one is within HOME_M. */
export function nodeNear(ways: Ways, x: number, y: number): number {
  let best = -1
  let most = HOME_M * HOME_M
  for (let n = 0; n < ways.nx.length; n++) {
    const d = (ways.nx[n] - x) ** 2 + (ways.ny[n] - y) ** 2
    if (d <= most) {
      most = d
      best = n
    }
  }
  return best
}

/**
 * Where loops start, on fog's map: home as the run map has it (the start most runs share), if that's in Vienna; else
 * where the latest run in Vienna started.
 */
export function homeOn(net: Streets, activities: Activity[]): [number, number] | undefined {
  const map = runMapOf(activities)
  if (map?.home) {
    const [x, y] = onMap(net, map.at[0] + map.home[1] / KY, map.at[1] + map.home[0] / kxAt(map.at[0]))
    if (x >= net.box[0] && x <= net.box[2] && y >= net.box[1] && y <= net.box[3]) return [x, y]
  }
  const last = activities.filter(aroundVienna).reduce<Activity | undefined>((b, a) => (!b || a.start > b.start ? a : b), undefined)
  if (!last) return undefined
  const [lat, lon] = last.run!.at!
  const route = last.run!.route!
  return onMap(net, lat + route[1] / KY, lon + route[0] / kxAt(lat))
}

/** How far each node is from `from` along the ways (m), as far as `most`, and the way each was reached by (-1 for none). */
export function distancesFrom(ways: Ways, from: number, most = Infinity): { dist: Float64Array; via: Int32Array } {
  const { ea, eb, em, adj, adjAt } = ways
  const dist = new Float64Array(ways.nx.length).fill(Infinity)
  const via = new Int32Array(ways.nx.length).fill(-1)
  const q = new Queue()
  dist[from] = 0
  q.push(0, from)
  while (q.size) {
    const n = q.pop()
    const d = q.key
    if (d > dist[n]) continue
    for (let j = adjAt[n]; j < adjAt[n + 1]; j++) {
      const e = adj[j]
      const v = ea[e] === n ? eb[e] : ea[e]
      const dv = d + em[e]
      if (dv < dist[v] && dv <= most) {
        dist[v] = dv
        via[v] = e
        q.push(dv, v)
      }
    }
  }
  return { dist, via }
}

/**
 * Loops from home of `km` (within SLACK) through the most streets no run has counted: up to KEEP of them, each going
 * somewhere the others don't, the most new streets first. `lit` is how many runs lit each piece (`Fog.runs`), `home`
 * where to start in the map's metres, and `seed` picks another set of walks.
 */
export function planLoops(pl: Planner, lit: ArrayLike<number>, home: [number, number], km: number, seed = 1): Loop[] {
  const { ways, net } = pl
  const { ea, eb, em, adj, adjAt } = ways
  const nodes = ways.nx.length
  const target = km * 1000
  const lo = target * (1 - SLACK)
  const hi = target * (1 + SLACK)
  const start = nodeNear(ways, home[0], home[1])
  if (start < 0) return []
  const other = (e: number, n: number) => (ea[e] === n ? eb[e] : ea[e])
  const degree = (n: number) => adjAt[n + 1] - adjAt[n]

  // how far each node is from home by the ways, as far as half the longest loop can go, and the way back from it
  const { dist: toHome, via: homeVia } = distancesFrom(ways, start, hi / 2)

  // what's run already: the metres of each street lit, and what a walk aims for on each street not counted yet
  const { pm, street, streetM } = net
  const before = new Float64Array(streetM.length)
  for (let p = 0; p < pm.length; p++) if (lit[p]) before[street[p]] += pm[p]
  const need = new Float64Array(streetM.length)
  for (let s = 0; s < need.length; s++) {
    const counted = before[s] > 0 && before[s] >= STREET_SHARE * streetM[s] - 0.01
    const short = Math.max(0.01, STREET_SHARE * streetM[s] - 0.01 - before[s])
    // what's still dark of it, less a little for where the pieces' ends are
    const dark = streetM[s] - before[s] - 1
    need[s] = counted ? 0 : Math.max(short, Math.min(short + MARGIN, dark))
  }

  // a walk's state: the pieces it has lit (by walk), the metres it has added to each street, the ways it has taken
  const takenBy = new Int32Array(pm.length).fill(-1)
  const added = new Float64Array(streetM.length)
  const touched: number[] = []
  const used = new Uint16Array(ea.length)
  const usedList: number[] = []
  let walkNo = 0

  /** what way e would gain now: the metres toward each street it would light, a street counted, and unrun metres */
  const value = (e: number): number => {
    const c = claimOf(pl, e)
    let v = 0
    for (let i = 0; i < c.length;) {
      const s = street[c[i]]
      let g = 0
      for (; i < c.length && street[c[i]] === s; i++) if (!lit[c[i]] && takenBy[c[i]] !== walkNo) g += pm[c[i]]
      if (g <= 0) continue
      v += UNRUN * g
      const left = need[s] - added[s]
      if (need[s] > 0 && left > 0) v += lights(streetM[s]) * (Math.min(g, left) / need[s] + (g >= left ? COUNTED : 0))
    }
    return v
  }

  // the search the walks look for streets with: a shortest-path search from a node, its arrays kept between searches
  const sKey = new Float64Array(nodes)
  const sReal = new Float64Array(nodes)
  const sVia = new Int32Array(nodes)
  const sSeen = new Int32Array(nodes).fill(-1)
  const q = new Queue()
  let searchNo = 0
  /** The first node `found` says yes to, by cost from `from`, going no further than `most` real metres; -1 if none. */
  const search = (from: number, cost: (e: number) => number, most: number, found: (n: number, real: number) => boolean): number => {
    searchNo++
    q.clear()
    sKey[from] = 0
    sReal[from] = 0
    sVia[from] = -1
    sSeen[from] = searchNo
    q.push(0, from)
    let looked = 0
    while (q.size && looked < SEARCH) {
      const n = q.pop()
      if (q.key > sKey[n]) continue
      looked++
      if (found(n, sReal[n])) return n
      for (let j = adjAt[n]; j < adjAt[n + 1]; j++) {
        const e = adj[j]
        const v = other(e, n)
        const k = sKey[n] + cost(e)
        const real = sReal[n] + em[e]
        if (real > most || toHome[v] === Infinity) continue
        if (sSeen[v] !== searchNo || k < sKey[v]) {
          sSeen[v] = searchNo
          sKey[v] = k
          sReal[v] = real
          sVia[v] = e
          q.push(k, v)
        }
      }
    }
    return -1
  }
  /** the ways from the search's start to n, in order */
  const pathTo = (n: number): number[] => {
    const out: number[] = []
    for (let at = n; sVia[at] >= 0; at = other(sVia[at], at)) out.push(sVia[at])
    return out.reverse()
  }

  /** One walk from home and back: the ways in order, each with the node it set off from. */
  const walk = (rng: () => number, noise: number, depth: number): { e: number[]; from: number[]; m: number; again: number } => {
    walkNo++
    for (const s of touched) added[s] = 0
    touched.length = 0
    for (const e of usedList) used[e] = 0
    usedList.length = 0
    const route: number[] = []
    const from: number[] = []
    let at = start
    let m = 0
    let again = 0
    let last = -1

    const take = (e: number) => {
      route.push(e)
      from.push(at)
      if (used[e]++) again += em[e]
      else usedList.push(e)
      for (const p of claimOf(pl, e))
        if (!lit[p] && takenBy[p] !== walkNo) {
          takenBy[p] = walkNo
          if (!added[street[p]]) touched.push(street[p])
          added[street[p]] += pm[p]
        }
      m += em[e]
      at = other(e, at)
      last = e
    }

    // the best a path of up to `depth` ways from here gains a metre, for each way out of here
    const path: number[] = []
    const ahead = (n: number, came: number, d: number, len: number, gain: number): number => {
      let best = 0
      for (let j = adjAt[n]; j < adjAt[n + 1]; j++) {
        const e = adj[j]
        if (e === came && degree(n) > 1) continue
        const v = other(e, n)
        const l = len + em[e]
        if (!(m + l + toHome[v] <= hi)) continue
        const g = gain + (path.includes(e) ? 0 : value(e))
        // a dead end is the way there and back
        best = Math.max(best, g / Math.max(LEAST_M, degree(v) === 1 && v !== start ? l + em[e] : l))
        if (d > 1 && l < AHEAD_M) {
          path.push(e)
          best = Math.max(best, ahead(v, e, d - 1, l, g))
          path.pop()
        }
      }
      return best
    }

    for (let steps = 0; steps < 20_000; steps++) {
      // each way out, scored by the best path it starts
      let pick = -1
      let top = 0
      for (let j = adjAt[at]; j < adjAt[at + 1]; j++) {
        const e = adj[j]
        if (e === last && degree(at) > 1) continue
        const v = other(e, at)
        if (!(m + em[e] + toHome[v] <= hi)) continue
        path.push(e)
        const g = value(e)
        const l = em[e]
        let score = g / Math.max(LEAST_M, degree(v) === 1 && v !== start ? 2 * l : l)
        if (depth > 1 && l < AHEAD_M) score = Math.max(score, ahead(v, e, depth - 1, l, g))
        path.pop()
        if (score <= 0) continue
        score *= 1 + noise * rng()
        if (score > top) {
          top = score
          pick = e
        }
      }
      if (pick >= 0) {
        take(pick)
        continue
      }
      // nothing near: off to the nearest way that gains and still leaves the way home
      const left = hi - m
      const there = search(
        at,
        (e) => em[e] * (used[e] ? AGAIN : 1),
        left,
        (n, real) => {
          if (n === at) return false
          for (let j = adjAt[n]; j < adjAt[n + 1]; j++) {
            const e = adj[j]
            if (m + real + em[e] + toHome[other(e, n)] <= hi && value(e) > 0) return true
          }
          return false
        },
      )
      if (there < 0) break
      for (const e of pathTo(there)) take(e)
    }

    // too short with nothing left to gain: on along ways not yet taken, as far as the loop needs
    for (let steps = 0; m + toHome[at] < lo && steps < 20_000; steps++) {
      let pick = -1
      let top = -1
      for (let j = adjAt[at]; j < adjAt[at + 1]; j++) {
        const e = adj[j]
        if (!(m + em[e] + toHome[other(e, at)] <= hi)) continue
        const score = (used[e] ? 0.05 : 1) * (e === last && degree(at) > 1 ? 0.01 : 1) * rng()
        if (score > top) {
          top = score
          pick = e
        }
      }
      if (pick < 0) break
      take(pick)
    }

    // home: past what would still gain if that fits, else the shortest way
    if (at !== start) {
      const home = search(
        at,
        (e) => em[e] * (used[e] ? AGAIN : 1) * (value(e) > 0 ? 0.6 : 1),
        hi - m,
        (n) => n === start,
      )
      if (home >= 0) for (const e of pathTo(home)) take(e)
      else while (at !== start && homeVia[at] >= 0) take(homeVia[at])
    }
    return { e: route, from, m, again }
  }

  /** a walk's points, from home and back */
  const pointsOf = (w: { e: number[]; from: number[] }): number[] => {
    const out: number[] = []
    w.e.forEach((e, k) => {
      const [i0, i1] = [ways.starts[e], ways.starts[e + 1]]
      const forward = ea[e] === w.from[k]
      for (let i = 0; i < i1 - i0; i++) {
        const j = forward ? i0 + i : i1 - 1 - i
        if (out.length && i === 0) continue
        out.push(ways.xy[2 * j], ways.xy[2 * j + 1])
      }
    })
    return out
  }

  // the walks, each a little different: how far it looks ahead and how much it wanders
  const walks: { e: number[]; from: number[]; m: number; again: number; streets: number }[] = []
  for (let i = 0; i < WALKS; i++) {
    const rng = random(seed * 7919 + i * 104_729)
    const w = walk(rng, 0.15 + 0.6 * rng(), 2 + (i % DEPTH))
    let streets = 0
    for (const s of touched) if (need[s] > 0 && added[s] >= need[s]) streets += lights(streetM[s])
    if (w.m >= lo && w.m <= hi) walks.push({ ...w, streets })
  }
  walks.sort((a, b) => b.streets - a.streets || a.again - b.again)

  // the best that go somewhere the others don't, lit as a run would light them, and of those the ones lighting most
  const kept: Loop[] = []
  const keptWays: Set<number>[] = []
  const lengthOf = (s: Set<number>) => [...s].reduce((t, e) => t + em[e], 0)
  for (const w of walks) {
    if (kept.length >= 3 * KEEP) break
    const mine = new Set(w.e)
    const mineM = lengthOf(mine)
    const same = keptWays.some((k) => {
      let shared = 0
      for (const e of mine) if (k.has(e)) shared += em[e]
      return shared >= SAME * Math.min(mineM, lengthOf(k))
    })
    if (same) continue
    const xy = pointsOf(w)
    kept.push({ xy, m: w.m, again: w.again, planned: Math.round(w.streets), ...newStreets(net, lit, before, xy) })
    keptWays.push(mine)
  }
  return kept.sort((a, b) => b.streets - a.streets || a.again - b.again).slice(0, KEEP)
}

const r1 = (v: number) => Math.round(v * 10) / 10

/**
 * The streets a loop would count that no run has, and the pieces it would light: its outline lit as a run's is, from
 * each of PHASES along its first 100 m, since where a watch puts its points drifts over a run. A street counts, and a
 * piece is lit, when most of them say so.
 */
function newStreets(net: Streets, lit: ArrayLike<number>, before: Float64Array, xy: number[]): { streets: number; fresh: number[] } {
  const [lat0, lon0] = net.at
  const kx0 = kxAt(lat0)
  const p: Path = { d: [], t: [], lat: [], lon: [], hr: [] }
  for (let i = 0, d = 0; i + 1 < xy.length; i += 2) {
    if (i) d += Math.hypot(xy[i] - xy[i - 2], xy[i + 1] - xy[i - 1])
    p.d.push(d)
    p.t.push(0)
    p.lat.push(lat0 + xy[i + 1] / KY)
    p.lon.push(lon0 + xy[i] / kx0)
    p.hr.push(0)
  }
  // measured as the watch's would be: from its start rounded to 0.1°
  const at: [number, number] = [r1(p.lat[0]), r1(p.lon[0])]
  const counts = (m: number, s: number) => m > 0 && m >= STREET_SHARE * net.streetM[s] - 0.01
  const pieceVotes = new Uint8Array(net.pm.length)
  const streetVotes = new Uint8Array(net.streetM.length)
  for (const off of PHASES) {
    // the outline's points from `off` metres in: the path moved on so its 100 m mark falls there
    const moved = off ? { ...p, d: p.d.map((d) => d + ROUTE_STEP - off) } : p
    const runs = litBy(net, [{ at, route: routeOf(moved, at) }]).runs
    const after = Float64Array.from(before)
    for (let q = 0; q < runs.length; q++)
      if (runs[q] && !lit[q]) {
        pieceVotes[q]++
        after[net.street[q]] += net.pm[q]
      }
    for (let s = 0; s < after.length; s++) if (after[s] !== before[s] && counts(after[s], s) && !counts(before[s], s)) streetVotes[s]++
  }
  // most: more than half (counting half overstated what runs along the loops lit, by about 6%)
  const half = PHASES.length / 2
  const fresh: number[] = []
  for (let q = 0; q < pieceVotes.length; q++) if (pieceVotes[q] > half) fresh.push(q)
  let streets = 0
  for (let s = 0; s < streetVotes.length; s++) if (streetVotes[s] > half) streets++
  return { streets, fresh }
}

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** A loop as a GPX track, which Garmin Connect makes a course of to send to the watch. */
export function gpxOf(xy: number[], at: [number, number], name: string, creator: string): string {
  const kx = kxAt(at[0])
  const pts: string[] = []
  for (let i = 0; i + 1 < xy.length; i += 2) pts.push(`<trkpt lat="${(at[0] + xy[i + 1] / KY).toFixed(6)}" lon="${(at[1] + xy[i] / kx).toFixed(6)}"/>`)
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<gpx version="1.1" creator="${escape(creator)}" xmlns="http://www.topografix.com/GPX/1/1">`,
    `<metadata><name>${escape(name)}</name></metadata>`,
    `<trk><name>${escape(name)}</name><type>running</type><trkseg>`,
    ...pts,
    '</trkseg></trk>',
    '</gpx>',
    '',
  ].join('\n')
}
