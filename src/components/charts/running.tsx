import { useMemo } from 'react'
import { clock } from '../../lib/format'
import { Glow, useChart } from './primitives'

export interface GapLine {
  pts: { m: number; s: number }[]
  color: string
  /** the line this chart is about: lit, where the others are thin and plain */
  lit?: boolean
}

/** "+1:20" or "−8s" */
const gapLabel = (s: number) => `${s > 0 ? '+' : s < 0 ? '−' : ''}${Math.abs(s) >= 60 ? clock(Math.abs(s)) : `${Math.round(Math.abs(s))}s`}`

/**
 * Seconds ahead (up) or behind (down) of a pace or another run, along the
 * distance; or, with `zero` off, any reading along it (heart rate). `at` marks a
 * point, in metres.
 */
export function GapChart({
  lines,
  height = 150,
  at,
  zero = true,
  format = gapLabel,
  from = 0,
}: {
  lines: GapLine[]
  height?: number
  at?: number
  zero?: boolean
  format?: (v: number) => string
  /** where along the run the chart starts (m), for a stretch of it */
  from?: number
}) {
  const { ref, w, cls } = useChart()
  const geo = useMemo(() => {
    const all = lines.flatMap((l) => l.pts)
    if (!w || all.length < 2) return null
    const m1 = Math.max(...all.map((p) => p.m))
    const [min, max] = [Math.min(...all.map((p) => p.s)), Math.max(...all.map((p) => p.s))]
    // a gap of a few seconds isn't stretched to fill the chart: the scale covers 20 s at least, with the lines in the middle of it
    const pad = zero ? Math.max(0, 20 - (Math.max(0, max) - Math.min(0, min))) / 2 + (max - min) * 0.05 : (max - min) * 0.1 + 1
    const lo = (zero ? Math.min(0, min) : min) - pad
    const hi = (zero ? Math.max(0, max) : max) + pad
    const left = 6
    const right = w - 52
    const top = 10
    const bottom = height - 26
    const X = (m: number) => left + ((m - from) / (m1 - from || 1)) * (right - left)
    const Y = (s: number) => bottom - ((s - lo) / (hi - lo)) * (bottom - top)
    const path = (pts: GapLine['pts']) => pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.m).toFixed(1)},${Y(p.s).toFixed(1)}`).join('')
    const span = m1 - from
    const step = span > 30_000 ? 10_000 : span > 12_000 ? 5000 : span > 6000 ? 2000 : 1000
    const ticks: number[] = []
    for (let m = Math.ceil((from + step / 3) / step) * step; m < m1 - step / 3; m += step) ticks.push(m)
    return { X, Y, path, ticks, left, right, top, bottom, min, max }
  }, [lines, w, height, zero, from])
  // the two ends of the scale are only said when they're clear of the 0 between them
  const clearOf = (y: number) => !zero || !geo || Math.abs(y - geo.Y(0)) > 16
  return (
    <div ref={ref} className={cls} style={{ height }}>
      {geo && (
        <svg width={w} height={height} className="block overflow-visible" aria-hidden="true">
          {zero && (
            <>
              <line x1={geo.left} x2={geo.right} y1={geo.Y(0)} y2={geo.Y(0)} stroke="rgb(255 255 255 / 0.3)" strokeDasharray="2 4" />
              <text x={geo.right + 8} y={geo.Y(0) + 4.5}>
                0
              </text>
            </>
          )}
          {(!zero || geo.max > 15) && clearOf(geo.Y(geo.max)) && (
            <text x={geo.right + 8} y={geo.Y(geo.max) + 4.5}>
              {format(geo.max)}
            </text>
          )}
          {(!zero || geo.min < -15) && clearOf(geo.Y(geo.min)) && (
            <text x={geo.right + 8} y={geo.Y(geo.min) + 4.5}>
              {format(geo.min)}
            </text>
          )}
          {lines.map((l, i) =>
            l.lit ? null : <path key={i} d={geo.path(l.pts)} fill="none" stroke={l.color} strokeOpacity={0.6} strokeWidth={1.3} strokeLinejoin="round" strokeLinecap="round" />,
          )}
          {lines.map((l, i) => (l.lit ? <Glow key={i} d={geo.path(l.pts)} color={l.color} /> : null))}
          {at !== undefined && (
            <line
              x1={Math.min(geo.right, geo.X(at))}
              x2={Math.min(geo.right, geo.X(at))}
              y1={geo.top - 6}
              y2={geo.bottom}
              stroke="rgb(var(--fg) / 0.45)"
              strokeDasharray="1 4"
              strokeLinecap="round"
            />
          )}
          {geo.ticks.map((m) => (
            <text key={m} x={geo.X(m)} y={height - 5} textAnchor="middle">
              {m / 1000} km
            </text>
          ))}
        </svg>
      )}
    </div>
  )
}
