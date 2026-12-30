import { useRef, type PointerEvent } from 'react'

/** A line to drag along: how far through something a playback is. A tap anywhere on it goes there. */
export function Scrub({ value, max, onChange, label }: { value: number; max: number; onChange: (v: number) => void; label: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const down = useRef(false)
  const at = (e: PointerEvent) => {
    const r = ref.current!.getBoundingClientRect()
    onChange(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * max)
  }
  const step = max / 40
  return (
    <div
      ref={ref}
      className="scrub"
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={Math.round(max)}
      aria-valuenow={Math.round(value)}
      onPointerDown={(e) => {
        down.current = true
        e.currentTarget.setPointerCapture(e.pointerId)
        at(e)
      }}
      onPointerMove={(e) => down.current && at(e)}
      onPointerUp={() => (down.current = false)}
      onPointerCancel={() => (down.current = false)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') onChange(Math.min(max, value + step))
        if (e.key === 'ArrowLeft') onChange(Math.max(0, value - step))
      }}
    >
      <i style={{ width: `${max ? (value / max) * 100 : 0}%` }} />
    </div>
  )
}
