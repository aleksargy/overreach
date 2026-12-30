import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { clear, fit, out3, still } from './engine'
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

/** how long a chart takes to draw in, and one longer than the screen to run along to where it opens (ms) */
const DRAW_MS = 720
const RUN_MS = 1300

/** what a chart is drawn with: the context, its size in layout pixels, how far in it's drawn (0 to 1), and how far along it has been slid */
export type Draw = (g: CanvasRenderingContext2D, w: number, h: number, e: number, at: number) => void

/** a chart longer than the screen: by how many layout pixels, and how far along it opens */
interface Slide {
  by: number
  to: number
}

/**
 * A chart on a canvas. It draws in once, the first time it's on screen, and is then left alone until what it shows
 * or its width changes, it's slid, or the picture itself has gone. `draw` must keep its identity while the data does
 * (useCallback or useMemo).
 */
export function Drawn({
  draw,
  height,
  label,
  slide,
}: {
  draw: Draw
  /** layout pixels, or a function of the width for a chart that keeps a shape */
  height: number | ((w: number) => number)
  label?: string
  /** for a chart that may be longer than the screen: it runs from edge to edge, and slides under a thumb when it is */
  slide?: (w: number) => Slide
}) {
  const [wrap, w] = useMeasure<HTMLDivElement>()
  const canvas = useRef<HTMLCanvasElement>(null)
  const seen = useSeen(wrap)
  const done = useRef(false)
  /** what's slid and how far it has been, how far behind that the chart still is as it opens, and how it's drawn again */
  const over = useRef<HTMLDivElement>(null)
  const slid = useRef(0)
  const behind = useRef(0)
  const opened = useRef(false)
  const again = useRef<() => void>(undefined)
  const { by, to } = slide && w ? slide(w) : { by: 0, to: 0 }
  const h = typeof height === 'function' ? (w ? Math.round(height(w)) : 0) : height

  // when there's less to slide the phone puts it back within that, and doesn't always say so. With nothing to slide (the
  // screen on its side) what was slid is gone, and it opens again once there is
  useLayoutEffect(() => {
    slid.current = over.current?.scrollLeft ?? 0
    if (!by) opened.current = false
  }, [by])

  useEffect(() => {
    const c = canvas.current
    if (!c || !w || !h || !seen) return
    const g = fit(c, w, h)
    const paint = (e: number) => {
      clear(g, w, h)
      // catching up it never starts before the row does; past that is only where a thumb has pulled it, and it gives as a list does
      draw(g, w, h, e, Math.max(Math.min(slid.current, 0), slid.current - behind.current))
    }
    // once it's drawn: whole again when the picture has gone, and in the app's own type when that came in after it
    let up = true
    const whole = () => up && done.current && paint(1)
    again.current = whole
    const off = onWiped(whole, c)
    const end = () => {
      up = false
      off()
    }
    if (document.fonts?.status === 'loading') void document.fonts.ready.then(whole)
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

  // A long one opens on its start and runs along to what it's there to show, once. What's slid is put there straight away
  // and the chart catches up with it: a thumb can have it meanwhile, and the run doesn't go by where the phone says it has
  // got to, which on an iPhone can be where it was a frame ago (WebKit bug 236312).
  const long = seen && by > 0
  useEffect(() => {
    const el = over.current
    if (!el || !long || opened.current) return
    const from = Math.max(0, slid.current - behind.current)
    el.scrollLeft = slid.current = to
    behind.current = to - from
    const t0 = performance.now()
    const stop = onFrame((now) => {
      const u = still() ? 1 : Math.min(1, (now - t0) / RUN_MS)
      behind.current = (to - from) * (1 - out3(u))
      again.current?.()
      if (u < 1) return
      opened.current = true
      stop()
    })
    return stop
  }, [long, to])

  return (
    <div ref={wrap} className={`ch ${slide ? 'wide' : ''} ${by ? 'long' : ''}`} style={{ height: h || undefined }}>
      <canvas ref={canvas} style={{ width: w, height: h }} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} />
      {by > 0 && (
        // nothing is in it: the phone slides it as it does any list, and the chart under it is drawn where that has got to
        <div
          ref={over}
          className="over"
          onScroll={(ev) => {
            slid.current = ev.currentTarget.scrollLeft
            again.current?.()
          }}
        >
          <i style={{ width: w + by }} />
        </div>
      )}
    </div>
  )
}
