import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import type { Kit } from '../../data/types'
import { FOOTBALL_RGB, TAU, clamp, clear, fit, onStill, out3, pixels, still } from './engine'
import { TILT, draw, figKit, ground, metre, mount, partAt, type Part, type Stage } from './figure'
import { onFrame, onWiped } from './loop'

/** the fog's colour on the side of him away from the lamp */
const TINT: [number, number, number] = [60, 220, 130]
/** how far ahead of him, in metres, the middle of his stride is */
const FWD = 0.1
/** how long a part stays lit after it's picked or changed (ms), and how far to white it starts */
const FLASH_MS = 420
const FLASH = 0.55
/** the way he was left facing: he keeps it from the player page to the kit page and back */
let facing = 0.55

/** the screen's pixel ratio, kept as it changes (a browser's zoom), so his dots stay a whole number of the screen's */
function useDpr() {
  const [k, setK] = useState(pixels)
  useEffect(() => {
    const on = () => setK(pixels())
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  return k
}

// the disc of light he stands on: a grid that slides under his feet inside two rings, turned the way he is.
// R is the disc's radius and m a metre, both in layout pixels; off is how far he's walked, in metres
function platform(g: CanvasRenderingContext2D, w: number, h: number, o: { R: number; m: number; yaw: number; off: number; t: number }) {
  const { R, yaw } = o
  const rgb = FOOTBALL_RGB
  const cx = w / 2
  const cy = h / 2
  const ry = R * TILT
  const s = o.m * 0.25
  const d = (((o.off * o.m) % s) + s) % s
  const n = Math.ceil(R / s) + 1
  clear(g, w, h)
  g.save()
  g.translate(cx, cy)
  g.scale(1, TILT)
  g.rotate(-yaw)
  g.beginPath()
  for (let i = -n; i <= n; i++) {
    g.moveTo(i * s, -R)
    g.lineTo(i * s, R)
    g.moveTo(-R, i * s - d)
    g.lineTo(R, i * s - d)
  }
  g.restore()
  g.lineWidth = 1
  g.strokeStyle = `rgba(${rgb},.55)`
  g.stroke()
  g.save()
  g.translate(cx, cy)
  g.scale(1, TILT)
  // the grid fades toward the rim and stops at it
  g.globalCompositeOperation = 'destination-in'
  let q = g.createRadialGradient(0, 0, 0, 0, 0, R)
  q.addColorStop(0, 'rgba(0,0,0,1)')
  q.addColorStop(0.62, 'rgba(0,0,0,.72)')
  q.addColorStop(1, 'rgba(0,0,0,.14)')
  g.fillStyle = q
  g.beginPath()
  g.arc(0, 0, R, 0, TAU)
  g.fill()
  // his shadow on it
  g.globalCompositeOperation = 'source-over'
  q = g.createRadialGradient(0, 0, 0, 0, 0, R * 0.44)
  q.addColorStop(0, 'rgba(2,2,7,.82)')
  q.addColorStop(0.5, 'rgba(2,2,7,.5)')
  q.addColorStop(1, 'rgba(2,2,7,0)')
  g.fillStyle = q
  g.beginPath()
  g.arc(0, 0, R * 0.44, 0, TAU)
  g.fill()
  // the glow under it all
  g.globalCompositeOperation = 'destination-over'
  q = g.createRadialGradient(0, 0, 0, 0, 0, R * 1.3)
  q.addColorStop(0, `rgba(${rgb},.3)`)
  q.addColorStop(0.74, `rgba(${rgb},.08)`)
  q.addColorStop(1, `rgba(${rgb},0)`)
  g.fillStyle = q
  g.beginPath()
  g.arc(0, 0, R * 1.3, 0, TAU)
  g.fill()
  g.restore()
  // the rings, the ticks that turn with him, and a brighter stretch going round
  g.globalCompositeOperation = 'lighter'
  g.beginPath()
  g.ellipse(cx, cy, R, ry, 0, 0, TAU)
  g.strokeStyle = `rgba(${rgb},.16)`
  g.lineWidth = 6
  g.stroke()
  g.strokeStyle = `rgba(${rgb},.9)`
  g.lineWidth = 1.4
  g.stroke()
  g.beginPath()
  g.ellipse(cx, cy, R * 0.6, ry * 0.6, 0, 0, TAU)
  g.strokeStyle = `rgba(${rgb},.3)`
  g.lineWidth = 1
  g.stroke()
  g.beginPath()
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * TAU - yaw
    const r1 = i % 4 ? 1.075 : 1.045
    g.moveTo(cx + Math.cos(a) * R * r1, cy + Math.sin(a) * ry * r1)
    g.lineTo(cx + Math.cos(a) * R * 1.105, cy + Math.sin(a) * ry * 1.105)
  }
  g.strokeStyle = `rgba(${rgb},.5)`
  g.lineWidth = 1
  g.stroke()
  const a0 = (o.t / 1000) * 0.7
  g.beginPath()
  g.ellipse(cx, cy, R, ry, 0, a0, a0 + 1.1)
  g.strokeStyle = 'rgba(255,255,255,.85)'
  g.lineWidth = 1.6
  g.stroke()
  g.globalCompositeOperation = 'source-over'
}

interface FigProps {
  kit: Kit
  /** the kit page's: bigger, on a wider disc, and a tap on him says which part of him it was */
  big?: boolean
  onPick?: (part: Part) => void
  /** the small one is pressed as a whole: what that does, and what a screen reader calls it */
  onPress?: () => void
  label?: string
  /** a part of him to light up for a moment: which, and when it was picked or changed (performance.now()) */
  flash?: { part: Part | 'all'; at: number }
  /** what's laid over him on his stage: the names of his parts and the lines to them */
  children?: ReactNode
}

/**
 * The player, walking on the spot on a disc of light. He turns to face you as the screen comes up, a drag across him
 * turns him and he keeps a little of the turn. He's drawn every frame while he's on screen; with reduced motion he
 * stands, and is only drawn again when something about him changes.
 */
export function Fig({ kit, big, onPick, onPress, label, flash, children }: FigProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const plat = useRef<HTMLCanvasElement>(null)
  const fk = useMemo(() => figKit(kit), [kit])
  // read fresh each frame, so a change shows on the next one
  const live = useRef({ fk, flash, onPick })
  live.current = { fk, flash, onPick }
  const view = useRef({ yaw: facing, vel: 0, off: 0, foot: -1, z: 0, drag: false, dragged: false })
  const stage = useRef<Stage>(undefined)
  const once = useRef<() => void>(undefined)
  const dpr = useDpr()

  useEffect(() => {
    const c = canvas.current
    const pc = plat.current
    if (!c || !pc || !c.clientWidth) return
    const st = mount(c)
    stage.current = st
    // the disc goes under his feet, as wide as his stage lets it be
    const m = metre(st)
    const R = m * (big ? 0.95 : 0.62)
    const w = Math.ceil(R * 2.7)
    const h = Math.ceil(R * TILT * 2.7 + 10)
    pc.style.cssText = `left:calc(50% - ${w / 2}px);top:${(c.offsetTop + ground(st) - h / 2).toFixed(1)}px;width:${w}px;height:${h}px`
    const pg = fit(pc, w, h)
    const v = view.current
    const t0 = performance.now()
    let sx: number | undefined
    let sy: number | undefined
    const step = (t: number, dt: number) => {
      const quiet = still()
      if (!v.drag) {
        v.yaw += v.vel * dt
        v.vel *= Math.exp(-dt * 3.2)
      }
      // he turns to face you as the screen comes up, then sways a little either way
      const yaw = v.yaw + (quiet ? 0 : (1 - out3((t - t0) / 900)) * 2.2 + Math.sin(t / 3600) * 0.16)
      const { fk, flash } = live.current
      const k = flash && !quiet ? clamp(1 - (t - flash.at) / FLASH_MS) * FLASH : 0
      const [foot, z] = draw(st, {
        kit: fk,
        phase: quiet ? 0 : (t / 1000) * (TAU / 1.15),
        amp: quiet ? 0 : 1,
        yaw,
        tint: TINT,
        hl: flash && k > 0 ? { part: flash.part, k } : null,
      })
      // the ground goes back under the foot that's on it
      if (foot === v.foot) v.off += v.z - z
      v.foot = foot
      v.z = z
      // his feet land ahead of him: the middle of his stride stands on the middle of the disc whichever way he's turned, moved a whole dot at a time
      const fw = m * FWD
      const nx = Math.round((-fw * Math.sin(yaw)) / st.tx) * st.tx
      const ny = Math.round((-fw * Math.cos(yaw) * TILT) / st.tx) * st.tx
      if (nx !== sx || ny !== sy) {
        sx = nx
        sy = ny
        c.style.transform = `translate(${nx}px,${ny}px)`
      }
      platform(pg, w, h, { R, m, yaw, off: v.off, t: quiet ? 0 : t })
    }
    const draw1 = () => step(performance.now(), 0)
    once.current = draw1
    const stop = onFrame((t, dt) => {
      if (!still()) step(t, dt)
    }, c)
    const offs = [onStill(draw1), onWiped(draw1, c, pc)]
    return () => {
      stop()
      for (const off of offs) off()
      once.current = undefined
      stage.current = undefined
      facing = v.yaw
    }
  }, [big, dpr])

  // with reduced motion nothing is drawn by the clock, so he's drawn when he's first there and again when his kit changes
  useEffect(() => {
    if (still()) once.current?.()
  }, [fk, big, dpr])

  // a drag across him turns him and he keeps a little of the turn; a tap that didn't drag picks the part under it
  const down = (e: ReactPointerEvent<HTMLElement>) => {
    if ((e.target as Element).closest('.parts button')) return
    const el = e.currentTarget
    const v = view.current
    const id = e.pointerId
    const x0 = e.clientX
    const y0 = e.clientY
    const yaw0 = v.yaw
    let moved = false
    let lx = x0
    let lt = performance.now()
    v.dragged = false
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return
      const dx = ev.clientX - x0
      if (!moved && Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(ev.clientY - y0)) {
        moved = true
        v.drag = true
        v.dragged = true
        try {
          el.setPointerCapture(id)
        } catch {
          /* the finger has already gone */
        }
      }
      if (!moved) return
      const n = performance.now()
      v.yaw = yaw0 + dx * 0.014
      v.vel = ((ev.clientX - lx) * 0.014) / Math.max(0.008, (n - lt) / 1000)
      lx = ev.clientX
      lt = n
      if (still()) once.current?.()
    }
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      v.drag = false
      if (moved) {
        // with reduced motion he stops where he's let go
        v.vel = still() ? 0 : clamp(v.vel, -9, 9)
        return
      }
      v.vel = 0
      const st = stage.current
      const c = canvas.current
      const pick = live.current.onPick
      if (ev.type !== 'pointerup' || !st || !c || !pick) return
      const b = c.getBoundingClientRect()
      const part = partAt(st, ev.clientX - b.left, ev.clientY - b.top)
      if (part) pick(part)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }

  const inner = (
    <>
      <canvas ref={plat} aria-hidden="true" />
      <canvas ref={canvas} className="fig" aria-hidden="true" />
      {children}
    </>
  )
  return big ? (
    <div className="stg big" onPointerDown={down}>
      {inner}
    </div>
  ) : (
    // a turn isn't a press
    <button className="stg sm" aria-label={label} onPointerDown={down} onClick={() => !view.current.dragged && onPress?.()}>
      {inner}
    </button>
  )
}

/** Him standing still, small, beside his name on a row: drawn once, and again when his kit changes. */
export function FigStill({ kit }: { kit: Kit }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const fk = useMemo(() => figKit(kit), [kit])
  const dpr = useDpr()
  useEffect(() => {
    const c = canvas.current
    if (!c || !c.clientWidth) return
    const paint = () => void draw(mount(c, 0.67), { kit: fk, phase: 0, amp: 0, yaw: 0.5, tint: TINT })
    paint()
    return onWiped(paint)
  }, [fk, dpr])
  return <canvas ref={canvas} className="figs" aria-hidden="true" />
}
