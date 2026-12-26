import { ChevronLeft, LocateFixed } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Navigate, useNavigate } from 'react-router'
import { fetchCoast } from '../../data/api'
import { useFog } from '../../data/fog'
import { useWorld } from '../../data/world'
import { cellBounds, cellBox, cellsIn, cellsOf } from '../../lib/coast'
import type { Streets } from '../../lib/fog'
import { outlinesOf, runWorldOf, streetsOnWorld, tilesIn, toWorld, type Box, type WorldLine } from '../../lib/routes'

/** the most zoomed in, px a world unit: about 3 m a pixel at Vienna's latitude, finer than an outline's 100 m steps */
const MOST_IN = 2 ** 23
/** from here in (px a world unit, zoom 5) the countries are drawn from Natural Earth's 1:10m, a tile at a time */
const DETAIL = 2 ** 13
/** the 1:10m tiles, each loaded the first time it's in view; a tile of open sea has no file */
const TILES = import.meta.glob<string>('../../data/countries-10m/*.txt', { query: '?raw', import: 'default' })
/** from here in (zoom 10), OpenStreetMap's coastlines and borders where the server has them, round where the runs went */
const COAST_IN = 2 ** 18
/** OpenStreetMap's lines for each cell got so far, kept while the app's open */
const COAST = new Map<string, WorldLine[]>()
/** Vienna's streets come in under the runs from here (zoom 12, about where the map opens on home's runs) … */
const STREETS_FROM = 2 ** 20
/** … and are all there from here (zoom 14) */
const STREETS_IN = 2 ** 22
/** how bright Vienna's streets get: fog of war's unlit ones are 0.055, and here they're what there is to go by */
const STREETS_ALPHA = 0.12
/** the streets are drawn in this many units a world unit, from where they're measured, so the numbers stay small */
const LOCAL = 2 ** 20
/** Vienna's streets as paths to draw, a square at a time, made the first time they're needed and kept */
let paths: { net: Streets; origin: [number, number]; squares: { box: Box; path: Path2D }[] } | undefined
const streetPaths = (net: Streets) => {
  if (paths?.net === net) return paths
  const origin = toWorld(net.at[0], net.at[1])
  const squares = streetsOnWorld(net).map((t) => {
    const path = new Path2D()
    for (let s = 0; s + 1 < t.starts.length; s++)
      for (let i = t.starts[s]; i < t.starts[s + 1]; i++) {
        const [u, v] = [(t.xy[2 * i] - origin[0]) * LOCAL, (t.xy[2 * i + 1] - origin[1]) * LOCAL]
        if (i === t.starts[s]) path.moveTo(u, v)
        else path.lineTo(u, v)
      }
    return { box: t.box, path }
  })
  return (paths = { net, origin, squares })
}
/** a place smaller than this on screen (px) is a dot, so it can be found from far out */
const DOT_PX = 14
/** room round home's runs when the map opens (px) */
const PAD = 28

interface View {
  cx: number
  cy: number
  scale: number
}

/**
 * Every run on a map you can move about on, full screen: drag to move, pinch or scroll to zoom, double-tap to zoom in.
 * It opens on home's runs, as the Run tab draws them; zoom out and the places run in away from home (a holiday, a race
 * somewhere else) show as dots until they're big enough to see. Runs are light on the dark, faint on their own and
 * brighter where they run over each other; countries are thin white lines, finer as you zoom in, and close in round where
 * the runs went they're OpenStreetMap's, on the streets. In sample data there's no server to ask, so it's 1:10m throughout.
 * Zoomed in on Vienna, its streets (fog of war's) come in faintly under the runs.
 */
export function RunMapScreen() {
  const w = useWorld()
  const nav = useNavigate()
  const world = useMemo(() => runWorldOf(w.activities), [w.activities])
  // the cells the server keeps OpenStreetMap's lines for, worked out from the runs as it does
  const cells = useMemo(() => new Set(w.mode === 'live' ? cellsOf(w.activities) : []), [w.mode, w.activities])
  // Vienna's streets, once a run has gone along one (fog of war's, loaded with it)
  const fog = useFog(w.activities)
  const vienna = w.mode === 'live' ? fog?.streets : undefined
  // the outlines load with the map, not with the app
  const [outlines, setOutlines] = useState<WorldLine[]>()
  useEffect(() => {
    let alive = true
    import('../../data/countries.txt?raw').then(
      (m) => alive && setOutlines(outlinesOf(m.default)),
      () => undefined,
    )
    return () => {
      alive = false
    }
  }, [])
  // the 1:10m tiles loaded so far, kept across loads: undefined while one is on its way
  const tiles = useRef(new Map<string, WorldLine[] | undefined>())
  // the cells of OpenStreetMap's lines asked for since the map opened, so one the server doesn't have yet isn't asked again
  const asked = useRef(new Set<string>())
  const redraw = useRef<() => void>(() => undefined)
  const credit = useRef<HTMLAnchorElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  // where the map is: the world point in the middle of the screen, and px a world unit; kept across loads
  const view = useRef<View | undefined>(undefined)
  const home = useRef<() => void>(() => undefined)

  useEffect(() => {
    const c = canvas.current
    if (!c || !world) return
    const ctx = c.getContext('2d')!
    const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim().split(/\s+/).join(',')
    const [ink, fg, light] = [css('--ink-0'), css('--fg'), css('--run-head')]
    let W = 0
    let H = 0
    let frame = 0
    let fly: { from: View; to: View; t0: number } | undefined
    let alive = true
    // whether OpenStreetMap's credit shows, as the last draw left it (the map can load again with it showing)
    let credited = credit.current ? !credit.current.hidden : false

    // the 1:10m outlines in a box, once every tile it touches is in; the ones not in yet are sent for
    const finer = (b: Box): WorldLine[] | undefined => {
      let ready = true
      const out: WorldLine[] = []
      for (const key of tilesIn(b)) {
        const load = TILES[`../../data/countries-10m/${key}.txt`]
        if (!load) continue
        if (!tiles.current.has(key)) {
          tiles.current.set(key, undefined)
          load().then(
            (text) => {
              tiles.current.set(key, outlinesOf(text))
              if (alive) schedule()
            },
            () => tiles.current.delete(key),
          )
        }
        const lines = tiles.current.get(key)
        if (lines) for (const l of lines) out.push(l)
        else ready = false
      }
      return ready ? out : undefined
    }

    // OpenStreetMap's lines in a box: those of the cells in it that are in, and which cells they are; the ones not
    // asked for yet are sent for
    const coastIn = (b: Box) => {
      const out = { lines: [] as WorldLine[], cells: [] as Box[] }
      for (const key of cellsIn(b)) {
        if (!cells.has(key)) continue
        const got = COAST.get(key)
        if (got) {
          out.cells.push(cellBox(key)!)
          for (const l of got) out.lines.push(l)
        } else if (!asked.current.has(key)) {
          asked.current.add(key)
          const [south, west] = cellBounds(key)!
          void fetchCoast(key, [south, west]).then((text) => {
            if (!text) return
            COAST.set(key, outlinesOf(text))
            redraw.current()
          })
        }
      }
      return out
    }

    // the view that shows a box, with room round it
    const fit = (b: Box): View => {
      const s = Math.min((W - 2 * PAD) / Math.max(b[2] - b[0], 1e-9), (H - 2 * PAD) / Math.max(b[3] - b[1], 1e-9))
      return { cx: (b[0] + b[2]) / 2, cy: (b[1] + b[3]) / 2, scale: Math.min(MOST_IN, s) }
    }
    // at the most zoomed out the world fills the screen's width, and the middle stays on the map
    const hold = (v: View): View => {
      const scale = Math.max(Math.min(W, H), Math.min(MOST_IN, v.scale))
      return { scale, cx: Math.max(0, Math.min(1, v.cx)), cy: Math.max(0, Math.min(1, v.cy)) }
    }

    const draw = () => {
      frame = 0
      if (fly) {
        const k = Math.min(1, (performance.now() - fly.t0) / 280)
        const e = 1 - (1 - k) ** 3
        const { from, to } = fly
        view.current = {
          cx: from.cx + (to.cx - from.cx) * e,
          cy: from.cy + (to.cy - from.cy) * e,
          scale: Math.exp(Math.log(from.scale) + (Math.log(to.scale) - Math.log(from.scale)) * e),
        }
        if (k < 1) frame = requestAnimationFrame(draw)
        else fly = undefined
      }
      const { cx, cy, scale } = view.current!
      const dpr = Math.min(3, window.devicePixelRatio || 1)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.globalCompositeOperation = 'source-over'
      ctx.fillStyle = `rgb(${ink})`
      ctx.fillRect(0, 0, W, H)
      const X = (x: number) => (x - cx) * scale + W / 2
      const Y = (y: number) => (y - cy) * scale + H / 2
      const seen = (b: Box) => X(b[2]) >= -4 && X(b[0]) <= W + 4 && Y(b[3]) >= -4 && Y(b[1]) <= H + 4
      // a line, leaving out points that land on the same pixel as the one before
      const trace = (xy: Float64Array) => {
        let lx = X(xy[0])
        let ly = Y(xy[1])
        ctx.moveTo(lx, ly)
        for (let i = 2; i + 1 < xy.length; i += 2) {
          const sx = X(xy[i])
          const sy = Y(xy[i + 1])
          if (Math.abs(sx - lx) + Math.abs(sy - ly) < 0.7 && i + 3 < xy.length) continue
          ctx.lineTo(sx, sy)
          lx = sx
          ly = sy
        }
      }
      // countries: thin white lines, from the 1:10m tiles closer in (the tiles round the view sent for too, so a drag
      // finds them in), and from the 1:50m until they're all in
      let countries = outlines
      const [hw, hh] = [W / 2 / scale, H / 2 / scale]
      if (scale >= DETAIL) {
        finer([cx - 2 * hw, cy - 2 * hh, cx + 2 * hw, cy + 2 * hh])
        countries = finer([cx - hw, cy - hh, cx + hw, cy + hh]) ?? outlines
      }
      // and closer still, OpenStreetMap's in the cells it's in for, in place of the 1:10m's there
      let osm: ReturnType<typeof coastIn> = { lines: [], cells: [] }
      if (scale >= COAST_IN && cells.size) {
        coastIn([cx - 2 * hw, cy - 2 * hh, cx + 2 * hw, cy + 2 * hh])
        osm = coastIn([cx - hw, cy - hh, cx + hw, cy + hh])
      }
      ctx.strokeStyle = `rgba(${fg},0.45)`
      ctx.lineWidth = 1
      ctx.lineJoin = 'round'
      if (countries) {
        ctx.save()
        if (osm.cells.length) {
          ctx.beginPath()
          ctx.rect(0, 0, W, H)
          for (const b of osm.cells) ctx.rect(X(b[0]), Y(b[1]), (b[2] - b[0]) * scale, (b[3] - b[1]) * scale)
          ctx.clip('evenodd')
        }
        ctx.beginPath()
        for (const o of countries) if (seen(o.box)) trace(o.xy)
        ctx.stroke()
        ctx.restore()
      }
      let drawn = false
      if (osm.lines.length) {
        ctx.beginPath()
        for (const o of osm.lines)
          if (seen(o.box)) {
            trace(o.xy)
            drawn = true
          }
        ctx.stroke()
      }
      // Vienna's streets, faint under the runs: none where the map opens on home, coming in as you zoom in, all there
      // by zoom 14. Only the squares in view are drawn, so a pinch stays smooth
      const k = vienna ? Math.min(1, Math.max(0, Math.log2(scale / STREETS_FROM) / Math.log2(STREETS_IN / STREETS_FROM))) : 0
      const a = STREETS_ALPHA * k * k * (3 - 2 * k)
      if (vienna && a >= 0.004) {
        const { origin, squares } = streetPaths(vienna)
        const s = scale / LOCAL
        ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * ((origin[0] - cx) * scale + W / 2), dpr * ((origin[1] - cy) * scale + H / 2))
        ctx.lineWidth = 1 / s
        ctx.strokeStyle = `rgba(${fg},${a.toFixed(3)})`
        for (const q of squares)
          if (seen(q.box)) {
            ctx.stroke(q.path)
            drawn = true
          }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      }
      // OpenStreetMap's credit, while its lines are on the map: the coast and borders, or Vienna's streets
      if (drawn !== credited && credit.current) credit.current.hidden = !(credited = drawn)
      // runs: light on the dark, each one faint, adding up where they run over each other
      ctx.globalCompositeOperation = 'lighter'
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.lineWidth = Math.max(1.1, Math.min(2.2, 1.1 + (Math.log2(scale) - 17) * 0.25))
      ctx.strokeStyle = `rgba(${light},0.3)`
      for (const r of world.runs)
        if (seen(r.box)) {
          ctx.beginPath()
          trace(r.xy)
          ctx.stroke()
        }
      // a place too small to see from here is a dot, bigger the more runs there
      for (const p of world.places) {
        if (Math.max((p.box[2] - p.box[0]) * scale, (p.box[3] - p.box[1]) * scale) >= DOT_PX || !seen(p.box)) continue
        ctx.beginPath()
        ctx.arc(X(p.x), Y(p.y), Math.min(5, 2.5 + Math.log2(p.runs) * 0.5), 0, Math.PI * 2)
        ctx.fillStyle = `rgba(${light},0.85)`
        ctx.fill()
      }
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(draw)
    }
    redraw.current = () => alive && schedule()
    const flyTo = (to: View) => {
      fly = { from: view.current!, to: hold(to), t0: performance.now() }
      schedule()
    }
    home.current = () => flyTo(fit(world.start))

    const resize = () => {
      const r = c.getBoundingClientRect()
      W = r.width
      H = r.height
      const dpr = Math.min(3, window.devicePixelRatio || 1)
      c.width = Math.round(W * dpr)
      c.height = Math.round(H * dpr)
      view.current = hold(view.current ?? fit(world.start))
      draw()
    }
    const ro = new ResizeObserver(resize)
    ro.observe(c)

    // moving about: drag, pinch, scroll, double-tap
    const at = (e: { clientX: number; clientY: number }) => {
      const r = c.getBoundingClientRect()
      return { x: e.clientX - r.left, y: e.clientY - r.top }
    }
    // keep the world point under (x, y) there as the zoom changes
    const zoomAround = (v: View, x: number, y: number, scale: number, to = { x, y }): View => {
      const wx = v.cx + (x - W / 2) / v.scale
      const wy = v.cy + (y - H / 2) / v.scale
      const s = hold({ ...v, scale }).scale
      return hold({ scale: s, cx: wx - (to.x - W / 2) / s, cy: wy - (to.y - H / 2) / s })
    }
    const fingers = new Map<number, { x: number; y: number }>()
    let pinch: { d: number; x: number; y: number } | undefined
    let moved = 0
    let tap: { t: number; x: number; y: number } | undefined
    const down = (e: PointerEvent) => {
      // keep a finger's moves even once it's off the canvas; a browser can refuse a pointer it isn't tracking
      try {
        c.setPointerCapture(e.pointerId)
      } catch {
        /* moves still come while it's over the canvas */
      }
      fingers.set(e.pointerId, at(e))
      if (fingers.size === 1) moved = 0
      pinch = undefined
      fly = undefined
    }
    const move = (e: PointerEvent) => {
      const was = fingers.get(e.pointerId)
      if (!was) return
      const p = at(e)
      fingers.set(e.pointerId, p)
      const v = view.current!
      if (fingers.size === 1) {
        moved += Math.abs(p.x - was.x) + Math.abs(p.y - was.y)
        view.current = hold({ ...v, cx: v.cx - (p.x - was.x) / v.scale, cy: v.cy - (p.y - was.y) / v.scale })
      } else if (fingers.size === 2) {
        moved += 99
        const [a, b] = [...fingers.values()]
        const now = { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
        if (pinch && pinch.d > 0) view.current = zoomAround(v, pinch.x, pinch.y, (v.scale * now.d) / pinch.d, now)
        pinch = now
      }
      schedule()
    }
    const up = (e: PointerEvent) => {
      const was = fingers.get(e.pointerId)
      fingers.delete(e.pointerId)
      pinch = undefined
      // a second tap close to the first, quickly: twice as close, there
      if (e.type !== 'pointerup' || fingers.size || !was || moved > 8) return
      const t = performance.now()
      if (tap && t - tap.t < 320 && Math.hypot(was.x - tap.x, was.y - tap.y) < 30) {
        flyTo(zoomAround(view.current!, was.x, was.y, view.current!.scale * 2))
        tap = undefined
      } else tap = { t, ...was }
    }
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      const p = at(e)
      fly = undefined
      view.current = zoomAround(view.current!, p.x, p.y, view.current!.scale * Math.exp(-e.deltaY * 0.0022))
      schedule()
    }
    c.addEventListener('pointerdown', down)
    c.addEventListener('pointermove', move)
    c.addEventListener('pointerup', up)
    c.addEventListener('pointercancel', up)
    c.addEventListener('wheel', wheel, { passive: false })
    return () => {
      alive = false
      ro.disconnect()
      cancelAnimationFrame(frame)
      c.removeEventListener('pointerdown', down)
      c.removeEventListener('pointermove', move)
      c.removeEventListener('pointerup', up)
      c.removeEventListener('pointercancel', up)
      c.removeEventListener('wheel', wheel)
    }
  }, [world, outlines, cells, vienna])

  const back = () => (window.history.length > 1 ? nav(-1) : nav('/run'))
  // nothing to draw: back to the Run tab
  if (!world) return <Navigate to="/run" replace />
  return createPortal(
    <div className="layer z-[45] bg-ink-0">
      <canvas ref={canvas} className="absolute inset-0 block h-full w-full touch-none select-none" role="img" aria-label={`${world.runs.length} runs on a map`} />
      {/* the band iOS frosts under the status bar is painted over, so the map moves away under it */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[var(--edge)] bg-ink-0" />
      <div className="gutter pointer-events-none absolute inset-x-0 top-[var(--edge)] mx-auto flex max-w-app items-center justify-between">
        <button aria-label="Back" title="Back" onClick={back} className="round pointer-events-auto">
          <ChevronLeft size={20} strokeWidth={2.2} className="-ml-px" />
        </button>
        <button aria-label="Back to where most of your runs are" title="Home" onClick={() => home.current()} className="round pointer-events-auto">
          <LocateFixed size={17} strokeWidth={2} />
        </button>
      </div>
      <a
        ref={credit}
        hidden
        href="https://www.openstreetmap.org/copyright"
        target="_blank"
        rel="noreferrer"
        className="absolute left-4 text-[10px] font-semibold leading-none text-fg-4"
        style={{ bottom: 'calc(var(--safe-bottom) + 10px)' }}
      >
        © OpenStreetMap
      </a>
    </div>,
    document.body,
  )
}
