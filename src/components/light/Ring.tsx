import { useEffect, useRef, type ReactNode, type Ref } from 'react'
import { clear, fit, onStill, still } from './engine'
import { onFrame, onWiped } from './loop'

/** the stage every ring is drawn on: 390 layout pixels across, centred in the screen */
export const STAGE_W = 390

/**
 * What a ring is drawn with each frame: the canvas behind its object, the one in front, the seconds since it came up,
 * and the seconds since the frame before. With reduced motion it's drawn finished (t is 9), and only when something changes.
 */
export type RingDraw = (back: CanvasRenderingContext2D, front: CanvasRenderingContext2D, t: number, dt: number) => void

/**
 * The ring a tab opens on: a canvas behind, the turning object, a canvas in front, and over those whatever is read or
 * tapped (the number in the middle, a target for each thing on the ring). It's drawn every frame while it's on screen.
 * `draw` is read fresh each frame, so it can close over whatever the screen has picked.
 */
export function Ring({
  height,
  draw,
  spin,
  stage,
  object,
  children,
}: {
  height: number
  draw: RingDraw
  /** it turns under a finger */
  spin?: boolean
  stage?: Ref<HTMLDivElement>
  /** what sits between the two canvases */
  object?: ReactNode
  children?: ReactNode
}) {
  const wrap = useRef<HTMLDivElement>(null)
  const back = useRef<HTMLCanvasElement>(null)
  const front = useRef<HTMLCanvasElement>(null)
  const fn = useRef(draw)
  fn.current = draw
  const once = useRef<() => void>(undefined)

  useEffect(() => {
    const el = wrap.current
    if (!el || !back.current || !front.current) return
    const gb = fit(back.current, STAGE_W, height)
    const gf = fit(front.current, STAGE_W, height)
    const t0 = performance.now()
    const paint = (now: number, dt: number) => {
      clear(gb, STAGE_W, height)
      clear(gf, STAGE_W, height)
      fn.current(gb, gf, still() ? 9 : (now - t0) / 1000, dt)
    }
    once.current = () => paint(performance.now(), 0)
    const stop = onFrame((now, dt) => {
      if (!still()) paint(now, dt)
    }, el)
    const offs = [onStill(once.current), onWiped(once.current, back.current, front.current)]
    return () => {
      stop()
      for (const off of offs) off()
      once.current = undefined
    }
  }, [height])

  // with reduced motion nothing is drawn by the clock, so it's drawn again whenever the screen is
  useEffect(() => {
    if (still()) once.current?.()
  })

  return (
    <div ref={wrap} className={spin ? 'dial spin' : 'dial'} style={{ height }}>
      <div ref={stage} className="stage">
        <canvas ref={back} aria-hidden="true" />
        {object}
        <canvas ref={front} aria-hidden="true" />
        {children}
      </div>
    </div>
  )
}
