import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Navigate } from 'react-router'
import { RUN_LIGHT, orb, still } from '../../components/light/engine'
import { onWiped } from '../../components/light/loop'
import { Screen } from '../../components/ui/Screen'
import { IconBtn } from '../../components/ui/bits'
import { fetchCoast } from '../../data/api'
import { useStreets } from '../../data/streets'
import { useWorld } from '../../data/world'
import { cellBounds, cellBox, cellsIn, cellsOf } from '../../lib/coast'
import { KY, kxAt } from '../../lib/ghost'
import type { Streets } from '../../lib/streets'
import { fromWorld, outlinesOf, runMapOf, runWorldOf, streetsOnWorld, tilesIn, toWorld, type Box, type WorldLine } from '../../lib/routes'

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
/** how bright Vienna's streets get: faint, under runs that are light themselves */
const STREETS_ALPHA = 0.14
/** the lines of the map itself, countries and streets: a cool white, so the runs' light stays the brightest thing */
const LINE = '205,228,245'
/** how far the bar of the scale may be (px), and the distances it can say (m) */
const SCALE_PX = 54
const SCALE_M = [50, 100, 200, 500, 1000, 2000, 5000, 10_000, 20_000, 50_000, 100_000, 200_000, 500_000, 1_000_000, 2_000_000, 5_000_000]
/** metres round the equator, which is one world unit across */
const EQUATOR_M = 40_075_017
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
/** a place smaller than this on screen (px) is a light, so it can be found from far out; a tap on it goes there */
const DOT_PX = 14
/** how close a tap has to be to a place's light (px) */
const TAP_PX = 26
/** room round home's runs when the map opens (px) */
const PAD = 28

interface View {
  cx: number
  cy: number
  scale: number
}
/** a move of the map from one view to another: how long it takes (ms), and how far it pulls back on the way (in log scale) */
interface Flight {
  from: View
  to: View
  t0: number
  ms: number
  back: number
}

/**
 * Every run on a map you can move about on, full screen: drag to move, pinch or scroll to zoom, double-tap to zoom in.
 * It opens on home's runs, as the Run tab draws them; zoom out and the places run in away from home (a holiday, a race
 * somewhere else) show as lights until they're big enough to see, and a tap on one goes there. Runs are lines of light
 * over the fog, faint on their own and brighter where they run over each other, with a light where most start;
 * countries are thin pale lines, finer as you zoom in, and close in round where the runs went they're OpenStreetMap's,
 * on the streets. In sample data there's no server to ask, so it's 1:10m throughout. Zoomed in on Vienna, its streets
 * come in faintly under the runs.
 */
export function RunMapScreen() {
  const w = useWorld()
  const world = useMemo(() => runWorldOf(w.activities), [w.activities])
  // where most runs start, on the world map, for the light there
  const homeAt = useMemo(() => {
    const m = runMapOf(w.activities)
    return m?.home ? toWorld(m.at[0] + m.home[1] / KY, m.at[1] + m.home[0] / kxAt(m.at[0])) : undefined
  }, [w.activities])
  // the cells the server keeps OpenStreetMap's lines for, worked out from the runs as it does
  const cells = useMemo(() => new Set(w.mode === 'live' ? cellsOf(w.activities) : []), [w.mode, w.activities])
  // Vienna's streets, once a run has been there
  const streets = useStreets(w.activities)
  const vienna = w.mode === 'live' ? streets : undefined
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
  const ruler = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  // where the map is: the world point in the middle of the screen, and px a world unit; kept across loads
  const view = useRef<View | undefined>(undefined)
  const home = useRef<() => void>(() => undefined)

  useEffect(() => {
    const c = canvas.current
    if (!c || !world) return
    const ctx = c.getContext('2d')!
    let W = 0
    let H = 0
    let frame = 0
    let fly: Flight | undefined
    let alive = true
    // what the scale last said, so the page is only touched when it changes
    let ruled = ''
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
        const k = Math.min(1, (performance.now() - fly.t0) / fly.ms)
        // a short hop eases out; a long one eases both ways and pulls back on the way, so you see where you're going
        const e = fly.back ? (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2) : 1 - (1 - k) ** 3
        const { from, to } = fly
        view.current = {
          cx: from.cx + (to.cx - from.cx) * e,
          cy: from.cy + (to.cy - from.cy) * e,
          scale: Math.exp(Math.log(from.scale) + (Math.log(to.scale) - Math.log(from.scale)) * e - fly.back * Math.sin(Math.PI * k)),
        }
        if (k < 1) frame = requestAnimationFrame(draw)
        else fly = undefined
      }
      const { cx, cy, scale } = view.current!
      const dpr = Math.min(3, window.devicePixelRatio || 1)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.globalCompositeOperation = 'source-over'
      ctx.globalAlpha = 1
      // nothing behind the map but the fog
      ctx.clearRect(0, 0, W, H)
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
      ctx.strokeStyle = `rgba(${LINE},0.42)`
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
        ctx.strokeStyle = `rgba(${LINE},${a.toFixed(3)})`
        for (const q of squares)
          if (seen(q.box)) {
            ctx.stroke(q.path)
            drawn = true
          }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      }
      // OpenStreetMap's credit, while its lines are on the map: the coast and borders, or Vienna's streets
      if (drawn !== credited && credit.current) credit.current.hidden = !(credited = drawn)
      // runs: lines of light, each one faint, adding up where they run over each other
      ctx.globalCompositeOperation = 'lighter'
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      const lw = Math.max(1.1, Math.min(2.2, 1.1 + (Math.log2(scale) - 20) * 0.3))
      for (const r of world.runs)
        if (seen(r.box)) {
          ctx.beginPath()
          trace(r.xy)
          ctx.strokeStyle = RUN_LIGHT.glow
          ctx.lineWidth = lw * 3.4
          ctx.stroke()
          ctx.strokeStyle = RUN_LIGHT.line
          ctx.lineWidth = lw
          ctx.stroke()
        }
      // a light where most runs start, once home is big enough to see
      if (homeAt && !small(world.start, scale)) orb(ctx, X(homeAt[0]), Y(homeAt[1]), 12, 1, 'cyan')
      // a place too small to see from here is a light, bigger the more runs there
      for (const p of world.places) if (small(p.box, scale) && seen(p.box)) orb(ctx, X(p.x), Y(p.y), 12 + Math.min(6, Math.log2(p.runs) * 1.5), 1, 'cyan')
      ctx.globalCompositeOperation = 'source-over'
      // the scale: the longest round distance that fits its bar, at the latitude in the middle of the screen
      const perM = scale / (EQUATOR_M * Math.cos((fromWorld(cx, cy)[0] * Math.PI) / 180))
      const m = [...SCALE_M].reverse().find((d) => d * perM <= SCALE_PX) ?? SCALE_M[0]
      const says = `${Math.round(m * perM)}|${m}`
      if (ruler.current && says !== ruled) {
        ruled = says
        ruler.current.style.width = `${Math.round(m * perM)}px`
        ruler.current.textContent = m < 1000 ? `${m} m` : `${m / 1000} km`
      }
    }
    const small = (b: Box, scale: number) => Math.max((b[2] - b[0]) * scale, (b[3] - b[1]) * scale) < DOT_PX
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(draw)
    }
    redraw.current = () => alive && schedule()
    // a nudge: twice as close where you tapped
    const hop = (to: View) => {
      fly = { from: view.current!, to: hold(to), t0: performance.now(), ms: 280, back: 0 }
      schedule()
    }
    // somewhere else: a longer flight, pulling back far enough on the way to see both ends when they're far apart
    const flyTo = (target: View) => {
      const from = view.current!
      const to = hold(target)
      if (still()) {
        fly = undefined
        view.current = to
        return schedule()
      }
      const dist = Math.hypot(to.cx - from.cx, to.cy - from.cy)
      const lo = Math.min(from.scale, to.scale)
      const both = (Math.min(W, H) * 0.5) / Math.max(dist, 1e-12)
      fly = { from, to, t0: performance.now(), ms: dist * lo > 700 ? 1500 : 620, back: Math.max(0, Math.log(lo / both)) }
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
      const v = view.current!
      // a tap on a place's light goes there
      const lit = world.places.find((p) => small(p.box, v.scale) && Math.hypot((p.x - v.cx) * v.scale + W / 2 - was.x, (p.y - v.cy) * v.scale + H / 2 - was.y) < TAP_PX)
      if (lit) {
        tap = undefined
        flyTo(fit(lit.box))
      } else if (tap && t - tap.t < 320 && Math.hypot(was.x - tap.x, was.y - tap.y) < 30) {
        hop(zoomAround(v, was.x, was.y, v.scale * 2))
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
    const off = onWiped(schedule, c)
    return () => {
      alive = false
      off()
      ro.disconnect()
      cancelAnimationFrame(frame)
      c.removeEventListener('pointerdown', down)
      c.removeEventListener('pointermove', move)
      c.removeEventListener('pointerup', up)
      c.removeEventListener('pointercancel', up)
      c.removeEventListener('wheel', wheel)
    }
  }, [world, outlines, cells, vienna, homeAt])

  // nothing to draw: back to the Run tab
  if (!world) return <Navigate to="/run" replace />
  // the map is the whole screen, under the bar and the top edge's fade; it isn't inside the screen that slides in,
  // which would have it measured before it's the size of the screen
  return (
    <Screen hue="run" back clear actions={<IconBtn icon="home" label="Back to where most of your runs are" onClick={() => home.current()} />}>
      {createPortal(
        <div className="mapl">
          <canvas ref={canvas} role="img" aria-label={`${world.runs.length} runs on a map`} />
          <div ref={ruler} className="ruler" aria-hidden="true" />
          <a ref={credit} hidden href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
            © OpenStreetMap
          </a>
        </div>,
        document.body,
      )}
    </Screen>
  )
}
