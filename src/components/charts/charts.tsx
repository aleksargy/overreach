import { useCallback, useMemo } from 'react'
import { pace } from '../../lib/format'
import { zoneOf } from '../../lib/load'
import { Drawn, type Draw } from '../light/Drawn'
import { GLASS, INK, camera, clamp, glass, out3, prism, proj, still, text, type GlassName, type Prism, type Pt } from '../light/engine'
import { Glow, Orb, useChart, zoneColor } from './primitives'

function downsample(xs: number[], n: number): number[] {
  if (xs.length <= n) return xs
  const out: number[] = []
  const step = xs.length / n
  for (let i = 0; i < n; i++) {
    const a = Math.floor(i * step)
    const b = Math.max(a + 1, Math.floor((i + 1) * step))
    let s = 0
    let c = 0
    for (let j = a; j < b; j++)
      if (Number.isFinite(xs[j])) {
        s += xs[j]
        c++
      }
    out.push(c ? s / c : NaN)
  }
  return out
}

const timeTicks = (totalMin: number) => {
  const step = totalMin > 150 ? 30 : totalMin > 70 ? 15 : totalMin > 25 ? 10 : 5
  const ticks: number[] = []
  for (let m = step; m < totalMin - step * 0.3; m += step) ticks.push(m)
  return ticks
}

interface StreamProps {
  values: number[]
  dt: number
  height?: number
  /** hr colours the line by zone; pace inverts the axis */
  kind: 'hr' | 'pace' | 'alt' | 'power' | 'speed'
  bounds?: number[]
  format?: (v: number) => string
}

/** A reading through a session as a line of light: heart rate in its zones' colours, the climb with its glow under it. */
export function StreamChart({ values, dt, height = 150, kind, bounds, format = (v) => v.toFixed(0) }: StreamProps) {
  const { ref, w, cls } = useChart()
  const geo = useMemo(() => {
    if (!w || values.length < 2) return null
    // a heart rate of 0 is the strap or watch dropping out, not a reading
    const ys = downsample(kind === 'hr' ? values.map((v) => (v > 0 ? v : NaN)) : values, Math.min(420, Math.max(60, Math.floor(w / 1.2))))
    const fin = ys.filter(Number.isFinite)
    if (fin.length < 2) return null
    let lo = Math.min(...fin)
    let hi = Math.max(...fin)
    const span = hi - lo || 1
    lo -= span * 0.08
    hi += span * 0.08
    const top = 12
    const bottom = height - 26
    const left = 6
    const right = w - 48
    const X = (i: number) => left + (i / (ys.length - 1)) * (right - left)
    const Y = (v: number) => (kind === 'pace' ? top + ((v - lo) / (hi - lo)) * (bottom - top) : bottom - ((v - lo) / (hi - lo)) * (bottom - top))
    // a gap in the recording (a paused watch, half-time) breaks the line rather than diving to zero
    const runs: [number, number][][] = [[]]
    ys.forEach((v, i) => (Number.isFinite(v) ? runs[runs.length - 1].push([X(i), Y(v)]) : runs[runs.length - 1].length && runs.push([])))
    const line = (r: [number, number][]) => r.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('')
    const filled = runs.filter((r) => r.length)
    const d = filled.map(line).join('')
    const area = filled.map((r) => `${line(r)}L${r[r.length - 1][0].toFixed(1)},${bottom}L${r[0][0].toFixed(1)},${bottom}Z`).join('')
    const segs: { z: number; d: string }[] = []
    if (kind === 'hr' && bounds) {
      let cur: { z: number; d: string } | null = null
      ys.forEach((v, i) => {
        if (!Number.isFinite(v)) {
          if (cur) segs.push(cur)
          cur = null
          return
        }
        const z = zoneOf(v, bounds)
        const p = `${X(i).toFixed(1)},${Y(v).toFixed(1)}`
        if (!cur || cur.z !== z) {
          if (cur) {
            cur.d += `L${p}`
            segs.push(cur)
          }
          cur = { z, d: `M${p}` }
        } else cur.d += `L${p}`
      })
      if (cur) segs.push(cur)
    }
    const totalMin = (values.length * dt) / 60
    const ticks = timeTicks(totalMin).map((m) => ({ m, x: left + (m / totalMin) * (right - left) }))
    const guides =
      kind === 'hr' && bounds
        ? bounds
            .slice(1)
            .map((b, i) => ({ z: i + 1, y: Y(b) }))
            .filter((g) => g.y > top && g.y < bottom)
        : []
    const end = filled.length ? filled[filled.length - 1][filled[filled.length - 1].length - 1] : null
    const endZ = kind === 'hr' && bounds ? zoneOf(fin[fin.length - 1], bounds) : -1
    return { d, area, segs, ticks, guides, lo, hi, top, bottom, left, right, end, endZ }
  }, [values, dt, w, height, kind, bounds])

  const color = kind === 'alt' ? 'rgb(var(--fg-2))' : 'var(--c)'
  return (
    <div ref={ref} className={cls} style={{ height }}>
      {geo && (
        <svg width={w} height={height} className="block overflow-visible" aria-hidden="true">
          {kind === 'alt' && (
            <>
              <defs>
                <linearGradient id="alt-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="rgb(var(--fg-2))" stopOpacity={0.3} />
                  <stop offset="1" stopColor="rgb(var(--fg-2))" stopOpacity={0} />
                </linearGradient>
              </defs>
              <path d={geo.area} fill="url(#alt-fill)" />
            </>
          )}
          {geo.guides.map((g) => (
            <g key={g.z}>
              <line x1={geo.left} x2={geo.right} y1={g.y} y2={g.y} stroke="rgb(255 255 255 / 0.12)" strokeDasharray="2 5" />
              {g.y > geo.top + 18 && g.y < geo.bottom - 18 && (
                <text x={geo.right + 8} y={g.y + 4.5}>
                  Z{g.z + 1}
                </text>
              )}
            </g>
          ))}
          {geo.segs.length ? (
            <>
              <path d={geo.d} fill="none" stroke="var(--c)" strokeOpacity={0.14} strokeWidth={7} strokeLinejoin="round" strokeLinecap="round" />
              {geo.segs.map((s, i) => (
                <path key={i} d={s.d} fill="none" stroke={zoneColor(s.z)} strokeWidth={1.6} strokeLinejoin="round" strokeLinecap="round" />
              ))}
            </>
          ) : (
            <Glow d={geo.d} color={color} width={1.5} />
          )}
          {geo.end && <Orb x={geo.end[0]} y={geo.end[1]} r={8} color={geo.endZ >= 0 ? zoneColor(geo.endZ) : color} />}
          {geo.ticks.map((t) => (
            <text key={t.m} x={t.x} y={height - 5} textAnchor="middle">
              {t.m}′
            </text>
          ))}
          <text x={geo.right + 8} y={geo.top + 5}>
            {format(kind === 'pace' ? geo.lo : geo.hi)}
          </text>
          <text x={geo.right + 8} y={geo.bottom + 4}>
            {format(kind === 'pace' ? geo.hi : geo.lo)}
          </text>
        </svg>
      )}
    </div>
  )
}

interface BarsProps {
  values: number[]
  labels?: (string | null)[]
  /** the glass each rod is made of; one for all, or one each */
  glass?: GlassName | GlassName[]
  height?: number
  /** the rod that's lit brightest: the fastest split, this week */
  highlight?: number
  /** the highlighted rod's value, over it */
  valueLabel?: string
  /** or a value over every rod, when there are few enough to read (a race's splits) */
  valueLabels?: (string | null)[]
  /** what a rod with nothing lit stands for, when not 0: splits are told apart from the slowest down */
  min?: number
  /** what a rod lit to its top stands for, when not the highest value shown: a rating is read on one scale from game to game */
  max?: number
}

/** Rods of glass in a row, each lit as far as its value. */
export function Bars({ values, labels, glass: made = 'cyan', height = 120, highlight, valueLabel, valueLabels, min = 0, max }: BarsProps) {
  const draw = useCallback<Draw>(
    (g, w, h, e) => {
      const n = values.length
      if (!n) return
      const padB = labels ? 34 : 10
      const padT = valueLabel || valueLabels ? 26 : 12
      const hi = Math.max(max ?? Math.max(...values), min + 1e-9)
      const D = 30
      const ppu = (w - 20) / n
      const c = camera({ rx: 0.15, ry: -0.17, d: D, f: D * ppu, x: w / 2, y: h - padB })
      const Hm = (h - padT - padB) / ppu
      const bw = clamp(0.36 - n * 0.008, 0.2, 0.3)
      const rods: { i: number; full: Prism; core: Prism; foot: Pt; head: Pt; top: Pt }[] = []
      values.forEach((v, i) => {
        const x = i - (n - 1) / 2
        const k = still() ? 1 : out3(e * 1.7 - (i / n) * 0.7)
        const hh = Hm * clamp((v - min) / (hi - min || 1))
        rods.push({
          i,
          full: prism(c, [x, 0, 0], [x, -Hm, 0], [bw, 0, 0], [0, 0, bw]),
          core: prism(c, [x, -0.02, 0], [x, -Math.max(0.06, hh * k), 0], [bw * 0.56, 0, 0], [0, 0, bw * 0.56]),
          foot: proj(c, [x, 0, 0]),
          head: proj(c, [x, -hh * k, 0]),
          top: proj(c, [x, -Hm, 0]),
        })
      })
      for (const r of [...rods].sort((a, b) => b.full.z - a.full.z)) {
        const on = r.i === highlight
        const name = Array.isArray(made) ? (made[r.i] ?? 'cyan') : made
        glass(g, r.full, { ...GLASS[name], k: on ? 1.4 : 0.8, core: values[r.i] > min ? r.core : null, heat: on ? 1.25 : 1, plain: n > 12 })
      }
      for (const r of rods) {
        const on = r.i === highlight
        const l = labels?.[r.i]
        if (l) text(g, l, r.foot[0], r.foot[1] + 22, { a: 'center', s: 13, c: on ? INK.lit : INK.quiet })
        const over = valueLabels ? valueLabels[r.i] : on ? valueLabel : undefined
        // a value on every rod sits over the glass, in one row; a single one sits on what it's the height of
        const at = valueLabels ? r.top : r.head
        if (over && e >= 1) text(g, over, at[0], at[1] - 9, { a: 'center', s: 13, w: on ? 700 : 600, c: on ? INK.lit : INK.fg2 })
      }
    },
    [values, labels, made, highlight, valueLabel, valueLabels, min, max],
  )
  return <Drawn draw={draw} height={height} />
}

/**
 * A run's splits as rods, each lit further the faster it was, the fastest brightest with its pace over it. With `all`
 * every split carries its pace. `speeds` are in metres a second.
 */
export function SplitBars({ speeds, labels, height, all }: { speeds: number[]; labels: (string | null)[]; height: number; all?: boolean }) {
  const best = Math.max(...speeds)
  const slowest = 1000 / Math.min(...speeds)
  return (
    <Bars
      values={speeds}
      labels={labels}
      height={height}
      highlight={speeds.indexOf(best)}
      valueLabel={pace(best)}
      valueLabels={all ? speeds.map((v) => pace(v)) : undefined}
      // the slowest split still has something lit: the rods are told apart from 40 s a km slower than it
      min={1000 / (slowest + 40)}
    />
  )
}

interface TrendProps {
  points: { t: number; v: number }[]
  /** the line, when it isn't through the readings themselves: they're then faint dots under it */
  avg?: { t: number; v: number }[]
  height?: number
  /** a quieter line with a smaller light: a second chart on a screen */
  thin?: boolean
  xLabel?: (t: number) => string
  /** smallest range the y axis shows, so a flat series doesn't fill the chart with noise */
  minSpan?: number
  /** somewhere the line is meant to get to: a ring ahead of it, a dotted line to it and what it is beside it */
  goal?: { t: number; v: number; label: string }
}

/** with a goal ahead, the least of a trend chart's width that what's been done so far keeps */
const PAST_SHARE = 0.4

/** Readings over time as a line of light ending in the latest; with an average, that's the line and the readings are faint dots. A goal ahead stretches the chart on to its day. */
export function TrendChart({ points, avg, height = 170, thin, xLabel, minSpan = 0, goal }: TrendProps) {
  const { ref, w, cls } = useChart()
  const geo = useMemo(() => {
    if (!w || points.length < 2) return null
    const ts = points.map((p) => p.t)
    const vs = [...points.map((p) => p.v), ...(goal ? [goal.v] : [])]
    const t0 = Math.min(...ts)
    const t1 = Math.max(...ts, goal?.t ?? 0)
    let lo = Math.min(...vs)
    let hi = Math.max(...vs)
    if (hi - lo < minSpan) {
      const mid = (hi + lo) / 2
      lo = mid - minSpan / 2
      hi = mid + minSpan / 2
    }
    const pad = (hi - lo) * 0.12 || 1
    lo -= pad
    hi += pad
    const left = 6
    const right = w - 12
    const top = goal ? 30 : 14
    const bottom = height - 26
    // time runs evenly, except on to a goal a long way off: what's been done keeps two fifths of the width at least,
    // and the stretch still to go is drawn shorter than its days
    const done = Math.max(...ts)
    const share = goal && goal.t > done ? Math.max(PAST_SHARE, (done - t0) / (goal.t - t0)) : 1
    const X = (t: number) => left + (right - left) * (t <= done || share === 1 ? ((t - t0) / (done - t0 || 1)) * share : share + ((t - done) / (t1 - done)) * (1 - share))
    const Y = (v: number) => bottom - ((v - lo) / (hi - lo)) * (bottom - top)
    const through = avg?.length ? avg : points
    const line = through.map((p, i) => `${i ? 'L' : 'M'}${X(p.t).toFixed(1)},${Y(p.v).toFixed(1)}`).join('')
    const last = through[through.length - 1]
    return { X, Y, line, last, t0, t1, left, right }
  }, [points, avg, w, height, minSpan, goal])

  return (
    <div ref={ref} className={cls} style={{ height }}>
      {geo && (
        <svg width={w} height={height} className="block overflow-visible" aria-hidden="true">
          {/* under an average each reading is a small dot, faint in the line's colour */}
          {avg?.length ? points.map((p, i) => <circle key={i} cx={geo.X(p.t)} cy={geo.Y(p.v)} r={1.6} fill="var(--c)" fillOpacity={0.42} />) : null}
          <Glow d={geo.line} width={thin ? 1.5 : 2} />
          {goal && (
            <>
              <path
                d={`M${geo.X(geo.last.t).toFixed(1)},${geo.Y(geo.last.v).toFixed(1)}L${geo.X(goal.t).toFixed(1)},${geo.Y(goal.v).toFixed(1)}`}
                fill="none"
                stroke="rgb(var(--new) / 0.8)"
                strokeWidth={1.4}
                strokeLinecap="round"
                strokeDasharray="1.5 4.5"
              />
              <circle cx={geo.X(goal.t)} cy={geo.Y(goal.v)} r={5} fill="none" stroke="rgb(var(--new))" strokeWidth={1.4} />
              <text x={geo.X(goal.t) + 4} y={geo.Y(goal.v) - 12} textAnchor="end" style={{ fill: 'rgb(var(--new))' }}>
                {goal.label}
              </text>
            </>
          )}
          <Orb x={geo.X(geo.last.t)} y={geo.Y(geo.last.v)} r={thin ? 8 : 11} />
          {xLabel && (
            <>
              <text x={geo.left} y={height - 5}>
                {xLabel(geo.t0)}
              </text>
              {/* with a goal ahead, the latest reading's day sits under it, when there's room between the other two */}
              {goal && geo.X(geo.last.t) > 90 && geo.X(geo.last.t) < geo.right - 90 && (
                <text x={geo.X(geo.last.t)} y={height - 5} textAnchor="middle">
                  {xLabel(geo.last.t)}
                </text>
              )}
              <text x={geo.right} y={height - 5} textAnchor="end">
                {xLabel(geo.t1)}
              </text>
            </>
          )}
        </svg>
      )}
    </div>
  )
}
