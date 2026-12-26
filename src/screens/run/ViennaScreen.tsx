import { useEffect, useMemo, useRef, useState } from 'react'
import { Navigate } from 'react-router'
import { Screen } from '../../components/ui/Screen'
import { Section, Segmented, Stat } from '../../components/ui/bits'
import { APP_NAME } from '../../config'
import { useFog, type Vienna } from '../../data/fog'
import { useLoops } from '../../data/loops'
import { shareFile } from '../../data/share'
import { useWorld } from '../../data/world'
import { boxOf, districtAt, litLines, type Box } from '../../lib/fog'
import { gpxOf, homeOn, KEEP, type Loop } from '../../lib/fogRoute'
import { thousands } from '../../lib/format'

/** streets run this many times or more are drawn brightest */
const MOST = 6
/** room round what the map shows (px): the whole city, or a district */
const CITY_PAD = 10
const DISTRICT_PAD = 18
/** how long the map takes to go to a district (ms) */
const GO_MS = 520
/** the loops on offer (km) */
const LOOP_KM = [5, 8, 10, 15]

interface View {
  x: number
  y: number
  /** px a metre */
  s: number
}

/**
 * Fog of war: Vienna's districts and streets, with the streets you've run lit, the ones run most brightest. How many of
 * the 23 districts you've run in and how many streets, then the districts by how much of them you've run; a tap on one,
 * there or on the map, goes to it.
 */
export function ViennaScreen() {
  const w = useWorld()
  const v = useFog(w.activities)
  const [focus, setFocus] = useState(0)
  // the loop asked for: its distance, and which of the loops planned (KEEP a seed, the next seed's after those)
  const [km, setKm] = useState(0)
  const [pick, setPick] = useState(0)
  const home = useMemo(() => (v ? homeOn(v.streets, w.activities) : undefined), [v, w.activities])
  const { loops, retry } = useLoops(v?.fog, home, km, 1 + Math.floor(pick / KEEP))
  // while another is planned, the one before it stays
  const planned = loops?.[pick % KEEP]
  const [held, setHeld] = useState<{ km: number; loop: Loop }>()
  useEffect(() => {
    if (planned) setHeld({ km, loop: planned })
  }, [planned, km])
  const loop = planned ?? (loops === undefined && held?.km === km ? held.loop : undefined)
  // no run in Vienna: back to the Run tab
  if (v === null) return <Navigate to="/run" replace />
  return (
    <Screen title="Vienna" kicker="Fog of war" back>
      {v && (
        <>
          <FogMap v={v} focus={focus} onFocus={setFocus} loop={km ? loop : undefined} />
          <section className="tile mt-2.5 grid grid-cols-2 gap-3">
            <Stat label="Districts" value={v.fog.districts.length} unit={`of ${v.streets.districts.length}`} />
            <Stat label="Streets" value={thousands(v.fog.streets)} unit={`of ${thousands(v.fog.of)}`} />
          </section>
          {home && (
            <Section title="A loop from home">
              <Segmented
                value={km}
                options={LOOP_KM.map((k) => ({ value: k, label: `${k} km` }))}
                onChange={(k) => {
                  setFocus(0)
                  setPick(0)
                  // the one picked again puts the loop away
                  setKm(k === km ? 0 : k)
                }}
              />
              {km > 0 && loops?.length === 0 && <p className="mt-3 text-[14px] font-semibold text-fg-3">No loop from home</p>}
              {km > 0 && loops === null && (
                <div className="mt-4 flex items-center justify-between gap-3">
                  <p className="text-[14px] font-semibold text-fg-3">The loop didn’t load</p>
                  <button type="button" onClick={retry} className="btn-ghost">
                    Try again
                  </button>
                </div>
              )}
              {km > 0 && loop && (
                <LoopBits
                  loop={loop}
                  at={v.streets.at}
                  onAnother={() =>
                    // the next loop planned, or once they've all been shown, the next seed's
                    setPick((p) => ((p % KEEP) + 1 < (loops?.length ?? 0) ? p + 1 : (Math.floor(p / KEEP) + 1) * KEEP))
                  }
                />
              )}
            </Section>
          )}
          {v.fog.districts.length > 0 && (
            <Section title="Districts">
              <div className="list">
                {v.fog.districts.map((d) => (
                  <button
                    key={d.n}
                    type="button"
                    aria-pressed={focus === d.n}
                    onClick={() => setFocus(focus === d.n ? 0 : d.n)}
                    className="press grid w-full grid-cols-[minmax(0,1fr)_96px_44px] items-center gap-3 py-[11px] text-left"
                  >
                    <span className={`flex min-w-0 items-center gap-2 text-[15px] font-bold ${focus === d.n ? 'text-fg' : 'text-fg-2'}`}>
                      <span
                        className={`num grid h-[22px] min-w-[22px] shrink-0 place-items-center rounded-full px-1.5 text-[12px] ${focus === d.n ? 'bg-fg text-ink-0' : 'bg-ink-2 text-fg-2'}`}
                      >
                        {d.n}
                      </span>
                      <span className="truncate">{d.name}</span>
                    </span>
                    <span className="h-2 overflow-hidden rounded-full bg-run/[0.16]">
                      <span className="block h-full rounded-full bg-run" style={{ width: `${Math.max(3, Math.min(100, d.share * 100))}%` }} />
                    </span>
                    <span className="num text-right text-[17px]">{share(d.share)}</span>
                  </button>
                ))}
              </div>
            </Section>
          )}
          <p className="mt-3 px-1 text-[11px] font-medium leading-4 text-fg-4">© OpenStreetMap contributors · Stadt Wien – data.wien.gv.at</p>
        </>
      )}
    </Screen>
  )
}

/** What a loop lights and how long it is, and the way to another or to the watch. */
function LoopBits({ loop, at, onAnother }: { loop: Loop; at: [number, number]; onAnother: () => void }) {
  const km = (loop.m / 1000).toFixed(1)
  const send = () => {
    const name = `Fog of war ${km} km`
    void shareFile(new File([gpxOf(loop.xy, at, name, APP_NAME)], `fog-of-war-${km}-km.gpx`, { type: 'application/gpx+xml' }))
  }
  return (
    <>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <Stat label="New streets" value={`+${loop.streets}`} tone={loop.streets ? 'text-football' : undefined} />
        <Stat label="Distance" value={km} unit="km" />
      </div>
      <div className="mt-4 flex gap-2">
        <button type="button" onClick={onAnother} className="btn-ghost">
          Another
        </button>
        <button type="button" onClick={send} className="btn-primary min-w-0 flex-1 whitespace-nowrap">
          Send to Garmin
        </button>
      </div>
    </>
  )
}

/** a share as a percentage: a whole one, or to a tenth under 1% */
const share = (x: number) => (x < 0.0095 ? `${(Math.round(x * 1000) / 10).toFixed(1)}%` : `${Math.round(x * 100)}%`)

/**
 * The map: every district's edge and number, every street faint, the streets run lit; it goes to the district picked.
 * With a loop, the loop in sage and the streets it would light brightest, from home, and the map goes to it.
 */
function FogMap({ v, focus, onFocus, loop }: { v: Vienna; focus: number; onFocus: (n: number) => void; loop?: Loop }) {
  const { streets: net, fog } = v
  const canvas = useRef<HTMLCanvasElement>(null)
  const view = useRef<View | undefined>(undefined)
  const size = useRef({ w: 0, h: 0 })
  const drawRef = useRef<() => void>(() => undefined)
  // the district picked, for a resize to keep
  const picked = useRef(focus)
  picked.current = focus

  // what's drawn, in metres, made once: every street, the streets run by how often, each district's edge
  const layers = useMemo(() => {
    const line = (p: Path2D, xy: ArrayLike<number>, from = 0, to = xy.length) => {
      p.moveTo(xy[from], xy[from + 1])
      for (let i = from + 2; i + 1 < to; i += 2) p.lineTo(xy[i], xy[i + 1])
    }
    const all = new Path2D()
    for (let s = 0; s + 1 < net.starts.length; s++) line(all, net.xy, 2 * net.starts[s], 2 * net.starts[s + 1])
    const lit = Array.from({ length: MOST + 1 }, () => new Path2D())
    for (const l of litLines(net, fog, MOST)) line(lit[l.k], l.xy)
    const edges = net.districts.map((d) => {
      const p = new Path2D()
      line(p, d.ring)
      p.closePath()
      return p
    })
    return { all, lit, edges }
  }, [net, fog])

  // the loop: its line, the pieces it would light, where it starts, and what it fits in
  const route = useMemo(() => {
    if (!loop) return undefined
    const path = new Path2D()
    for (let i = 0; i + 1 < loop.xy.length; i += 2) path[i ? 'lineTo' : 'moveTo'](loop.xy[i], loop.xy[i + 1])
    const fresh = new Path2D()
    for (const p of loop.fresh) {
      fresh.moveTo(net.px[p], net.py[p])
      fresh.lineTo(net.px[p] + net.ux[p] * net.pm[p], net.py[p] + net.uy[p] * net.pm[p])
    }
    return { path, fresh, start: [loop.xy[0], loop.xy[1]] as [number, number], box: boxOf(loop.xy) }
  }, [loop, net])
  // the loop's, for a resize to keep
  const routeBox = useRef(route?.box)
  routeBox.current = route?.box

  const fit = (b: Box, pad: number): View => {
    const { w, h } = size.current
    return { x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2, s: Math.min((w - 2 * pad) / (b[2] - b[0]), (h - 2 * pad) / (b[3] - b[1])) }
  }
  const target = (n: number) => {
    const d = net.districts.find((x) => x.n === n)
    return d ? fit(d.box, DISTRICT_PAD) : routeBox.current ? fit(routeBox.current, DISTRICT_PAD) : fit(net.box, CITY_PAD)
  }

  drawRef.current = () => {
    const c = canvas.current
    const at = view.current
    if (!c || !at) return
    const ctx = c.getContext('2d')!
    const { w, h } = size.current
    const dpr = Math.min(3, window.devicePixelRatio || 1)
    const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim().split(/\s+/).join(',')
    const fg = css('--fg')
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, c.width, c.height)
    // metres to pixels, north up; a width of n px is n / s metres
    ctx.setTransform(dpr * at.s, 0, 0, -dpr * at.s, dpr * (w / 2 - at.x * at.s), dpr * (h / 2 + at.y * at.s))
    const px = (n: number) => n / at.s
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    // the districts you've run in, lifted a little out of the dark
    ctx.fillStyle = `rgba(${fg},0.035)`
    for (const d of fog.districts) ctx.fill(layers.edges[d.n - 1])
    // the streets still in the fog, so the city's shape shows
    ctx.strokeStyle = `rgba(${fg},0.055)`
    ctx.lineWidth = px(1)
    ctx.stroke(layers.all)
    // every district's edge, the one picked brighter
    net.districts.forEach((d, i) => {
      ctx.strokeStyle = `rgba(${fg},${d.n === focus ? 0.5 : 0.17})`
      ctx.lineWidth = px(d.n === focus ? 1.6 : 1.1)
      ctx.stroke(layers.edges[i])
    })
    // the streets run, lit: the more runs, the brighter
    ctx.globalCompositeOperation = 'lighter'
    ctx.lineWidth = px(at.s > 0.1 ? 2.2 : 1.5)
    for (let k = 1; k <= MOST; k++) {
      ctx.strokeStyle = `rgba(${fg},${Math.min(0.95, 0.2 + 0.15 * (k - 1)).toFixed(2)})`
      ctx.stroke(layers.lit[k])
    }
    ctx.globalCompositeOperation = 'source-over'
    // the loop in sage, the streets it would light brightest
    if (route) {
      const sage = css('--football')
      ctx.strokeStyle = `rgba(${sage},0.55)`
      ctx.lineWidth = px(1.6)
      ctx.stroke(route.path)
      ctx.strokeStyle = `rgb(${sage})`
      ctx.lineWidth = px(2.6)
      ctx.stroke(route.fresh)
    }
    // the districts' numbers
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.fillStyle = `rgba(${fg},0.3)`
    ctx.font = '600 10px Manrope, system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const d of net.districts) {
      const x = w / 2 + (d.label[0] - at.x) * at.s
      const y = h / 2 - (d.label[1] - at.y) * at.s
      if (x > 8 && x < w - 8 && y > 8 && y < h - 8) ctx.fillText(String(d.n), x, y)
    }
    // where the loop starts and ends
    if (route) {
      const [x, y] = [w / 2 + (route.start[0] - at.x) * at.s, h / 2 - (route.start[1] - at.y) * at.s]
      ctx.beginPath()
      ctx.arc(x, y, 4.5, 0, 2 * Math.PI)
      ctx.fillStyle = `rgb(${css('--ink-0')})`
      ctx.fill()
      ctx.beginPath()
      ctx.arc(x, y, 3, 0, 2 * Math.PI)
      ctx.fillStyle = `rgb(${fg})`
      ctx.fill()
    }
  }

  // the canvas follows the width it's given, at the city's shape (CSS keeps that, so drawing never changes its size)
  useEffect(() => {
    const c = canvas.current
    if (!c) return
    const resize = () => {
      const [w, h] = [c.clientWidth, c.clientHeight]
      if (!w || (w === size.current.w && h === size.current.h)) return
      size.current = { w, h }
      const dpr = Math.min(3, window.devicePixelRatio || 1)
      c.width = Math.round(w * dpr)
      c.height = Math.round(h * dpr)
      view.current = target(picked.current)
      drawRef.current()
    }
    const ro = new ResizeObserver(resize)
    ro.observe(c)
    resize()
    return () => ro.disconnect()
    // only its size: the district picked moves the map below
  }, [])

  // to the district picked, or back to the whole city
  useEffect(() => {
    if (!size.current.w) return
    const from = view.current ?? target(focus)
    const to = target(focus)
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const t0 = performance.now()
    let frame = 0
    const tick = (now: number) => {
      const k = still ? 1 : Math.min(1, (now - t0) / GO_MS)
      const e = k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2
      view.current = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, s: Math.exp(Math.log(from.s) + (Math.log(to.s) - Math.log(from.s)) * e) }
      drawRef.current()
      if (k < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [focus, layers, route])

  // a tap on a district goes to it; off the city, back to all of it
  const tap = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const at = view.current
    if (!at) return
    const r = e.currentTarget.getBoundingClientRect()
    const { w, h } = size.current
    const d = districtAt(net, at.x + (e.clientX - r.left - w / 2) / at.s, at.y - (e.clientY - r.top - h / 2) / at.s)
    if (!d) onFocus(0)
    else if (d.n !== focus) onFocus(d.n)
  }

  return (
    <div className="relative">
      <canvas
        ref={canvas}
        onClick={tap}
        className="block w-full cursor-pointer rounded-[22px] bg-ink-0"
        style={{ aspectRatio: `${net.box[2] - net.box[0]} / ${net.box[3] - net.box[1]}` }}
        role="img"
        aria-label={`Vienna's districts, with the ${thousands(fog.streets)} streets you've run lit`}
      />
      <div className="pointer-events-none absolute inset-0 rounded-[22px] ring-1 ring-inset ring-ink-2" />
      {focus > 0 && (
        <button type="button" onClick={() => onFocus(0)} className="chip absolute bottom-2.5 left-2.5 bg-ink-2 text-fg">
          {loop ? 'The loop' : 'All of Vienna'}
        </button>
      )}
    </div>
  )
}
