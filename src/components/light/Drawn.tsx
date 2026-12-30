import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { clear, fit, still } from './engine'
import { onFrame, onWiped } from './loop'

/** An element's width in layout pixels, kept as it changes. */
export function useMeasure<T extends HTMLElement>(): [RefObject<T | null>, number] {
  const ref = useRef<T>(null)
  const [w, setW] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    setW(el.clientWidth)
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, w]
}

/** True from the first time an element is on screen. */
export function useSeen<T extends Element>(ref: RefObject<T | null>): boolean {
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || seen) return
    if (typeof IntersectionObserver === 'undefined') {
      setSeen(true)
      return
    }
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setSeen(true), { threshold: 0.12 })
    io.observe(el)
    return () => io.disconnect()
  }, [ref, seen])
  return seen
}

/** how long a chart takes to draw in (ms) */
const DRAW_MS = 720

/** what a chart is drawn with: the context, its size in layout pixels, and how far in it's drawn (0 to 1) */
export type Draw = (g: CanvasRenderingContext2D, w: number, h: number, e: number) => void

/**
 * A chart on a canvas. It draws in once, the first time it's on screen, and is then left alone until what it shows
 * or its width changes, or the picture itself has gone. `draw` must keep its identity while the data does (useCallback
 * or useMemo).
 */
export function Drawn({
  draw,
  height,
  label,
}: {
  draw: Draw
  /** layout pixels, or a function of the width for a chart that keeps a shape */
  height: number | ((w: number) => number)
  label?: string
}) {
  const [wrap, w] = useMeasure<HTMLDivElement>()
  const canvas = useRef<HTMLCanvasElement>(null)
  const seen = useSeen(wrap)
  const done = useRef(false)
  const h = typeof height === 'function' ? (w ? Math.round(height(w)) : 0) : height

  useEffect(() => {
    const c = canvas.current
    if (!c || !w || !h || !seen) return
    const g = fit(c, w, h)
    const paint = (e: number) => {
      clear(g, w, h)
      draw(g, w, h, e)
    }
    // once it's drawn: whole again when the picture has gone, and in the app's own type when that came in after it
    let up = true
    const again = () => up && done.current && paint(1)
    const off = onWiped(again, c)
    const end = () => {
      up = false
      off()
    }
    if (document.fonts?.status === 'loading') void document.fonts.ready.then(again)
    if (done.current || still()) {
      done.current = true
      paint(1)
      return end
    }
    const t0 = performance.now()
    let began = false
    const stop = onFrame((now) => {
      began = true
      const u = Math.min(1, (now - t0) / DRAW_MS)
      paint(1 - (1 - u) * (1 - u))
      if (u >= 1) {
        done.current = true
        stop()
      }
    })
    return () => {
      // cut short (the data changed while it drew in): the next one is drawn whole
      if (began) done.current = true
      stop()
      end()
    }
  }, [draw, w, h, seen])

  return (
    <div ref={wrap} className="ch" style={{ height: h || undefined }}>
      <canvas ref={canvas} style={{ width: w, height: h }} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} />
    </div>
  )
}
