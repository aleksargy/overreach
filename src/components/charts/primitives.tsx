import { useId, useRef, type ReactNode } from 'react'
import type { ZoneSeconds } from '../../data/types'
import { useMeasure, useSeen } from '../light/Drawn'
import { ZONE_RGB } from '../light/engine'
import { Nums } from '../ui/bits'

export { useMeasure }

export const ZONE_VAR = ['--z1', '--z2', '--z3', '--z4', '--z5']
export const zoneColor = (z: number, a = 1) => `rgb(var(${ZONE_VAR[Math.max(0, Math.min(4, z))]}) / ${a})`
export const ZONE_NAMES = ['Easy', 'Aerobic', 'Tempo', 'Threshold', 'Max']

/** A line of light: wide and faint under, thin and bright on top. */
export function Glow({ d, color = 'var(--c)', width = 2 }: { d: string; color?: string; width?: number }) {
  return (
    <g fill="none" stroke={color} strokeLinecap="round" strokeLinejoin="round">
      <path d={d} strokeOpacity={0.1} strokeWidth={width * 5} />
      <path d={d} strokeOpacity={0.2} strokeWidth={width * 2.6} />
      <path d={d} strokeWidth={width} />
    </g>
  )
}

/** A light at a point on a chart: white hot in the middle, its colour round that. */
export function Orb({ x, y, r = 11, color = 'var(--c)' }: { x: number; y: number; r?: number; color?: string }) {
  const id = useId()
  return (
    <>
      <defs>
        <radialGradient id={id}>
          <stop offset="0" stopColor="white" />
          <stop offset="0.13" stopColor="white" />
          <stop offset="0.22" stopColor={color} stopOpacity={0.85} />
          <stop offset="0.5" stopColor={color} stopOpacity={0.24} />
          <stop offset="1" stopColor={color} stopOpacity={0} />
        </radialGradient>
      </defs>
      <circle cx={x} cy={y} r={r} fill={`url(#${id})`} />
    </>
  )
}

/** A chart made of lines: it measures itself, and draws in from the left the first time it's on screen. */
export function useChart(): { ref: React.RefObject<HTMLDivElement | null>; w: number; cls: string } {
  const [ref, w] = useMeasure<HTMLDivElement>()
  const seen = useSeen(ref)
  return { ref, w, cls: `ch drawin ${seen ? 'seen' : ''}` }
}

/** One line of light cut into its parts, each as long as its share. */
export function Tube({ parts }: { parts: { v: number; rgb: string }[] }) {
  const ref = useRef<HTMLDivElement>(null)
  const seen = useSeen(ref)
  return (
    <div ref={ref} className={`drawin ${seen ? 'seen' : ''}`}>
      <div className="tube">
        {parts.map((p, i) => (p.v > 0 ? <i key={i} style={{ flexGrow: p.v, background: `rgb(${p.rgb})`, boxShadow: `0 0 9px rgba(${p.rgb},.75)` }} /> : null))}
      </div>
    </div>
  )
}

/** Time in each heart-rate zone: a line cut into the five, and under it each one's share and minutes. */
export function ZoneBar({ zones, labels }: { zones: ZoneSeconds; labels?: boolean }) {
  const total = zones.reduce((a, b) => a + b, 0) || 1
  return (
    <div>
      <Tube parts={zones.map((s, i) => ({ v: s, rgb: ZONE_RGB[i] }))} />
      {labels && (
        <Nums
          cols={5}
          // the dot leads the share, so the zone and its minutes have the line under it to themselves
          items={zones.map((s, i) => ({
            v: (
              <>
                <i className="dotc" style={{ background: `rgb(${ZONE_RGB[i]})` }} />
                {Math.round((s / total) * 100)}%
              </>
            ),
            l: `Z${i + 1} · ${Math.round(s / 60)}m`,
          }))}
        />
      )}
    </div>
  )
}

interface SparkProps {
  values: number[]
  height?: number
  min?: number
  max?: number
  /** thinner, with a smaller light: beside a row */
  thin?: boolean
}

/** A small line of light ending in the latest reading. */
export function Sparkline({ values, height = 44, min, max, thin }: SparkProps) {
  const { ref, w, cls } = useChart()
  const vals = values.filter((v) => Number.isFinite(v))
  const lo = min ?? Math.min(...vals)
  const hi = max ?? Math.max(...vals)
  const pad = thin ? 8 : 11
  const x = (i: number) => (values.length < 2 ? w / 2 : (i / (values.length - 1)) * (w - pad * 2) + pad)
  const y = (v: number) => height - pad - ((v - lo) / (hi - lo || 1)) * (height - pad * 2)
  const pts = values.map((v, i) => [x(i), y(v)] as const).filter(([, py]) => Number.isFinite(py))
  const d = pts.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`).join('')
  const last = pts[pts.length - 1]
  return (
    <div ref={ref} style={{ height }} className={cls}>
      {w > 0 && pts.length > 1 && (
        <svg width={w} height={height} className="block overflow-visible" aria-hidden="true">
          <Glow d={d} width={thin ? 1.5 : 2} />
          {last && <Orb x={last[0]} y={last[1]} r={thin ? 8 : 11} />}
        </svg>
      )}
    </div>
  )
}

/** What each colour in a chart is. */
export function Legend({ items }: { items: { label: ReactNode; color: string }[] }) {
  return (
    <div className="leg">
      {items.map((it, i) => (
        <span key={i}>
          <i className="dotc" style={{ background: it.color }} />
          {it.label}
        </span>
      ))}
    </div>
  )
}
