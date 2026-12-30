import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router'
import { TAU, clamp, clear, fit, lerp, orb, out3, rnd, still, type OrbName } from '../../components/light/engine'
import { onFrame, onWiped } from '../../components/light/loop'
import { Lit, Quiet } from '../../components/ui/bits'
import type { Match } from '../../data/types'
import { useUi } from '../../data/ui'
import { useWorld } from '../../data/world'
import { fmt } from '../../lib/format'
import { ratingWord, result } from '../../lib/football'
import { RatingLines } from './RatingLines'

/** the lights that gather, in turn */
const LIGHTS: OrbName[] = ['gold', 'green', 'white']
/** how long the lights take to gather (s), and when the number comes up and has counted to the rating */
const GATHER_S = 1.25
const COUNT_FROM = 0.95
const COUNT_S = 0.9

/**
 * Lights from all round the screen spiralling in to one place, `t` seconds in. As they meet, a gold light opens out of
 * them and they melt into it: left where they met, they'd be a bright dot in the middle of the number, a colon in 8.2.
 */
function gather(g: CanvasRenderingContext2D, w: number, cy: number, t: number) {
  const cx = w / 2
  const u = clamp(t / GATHER_S)
  const f = out3((u - 0.72) / 0.28)
  g.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 46 && f < 1; i++) {
    const k = out3(clamp(u * 1.5 - rnd(i) * 0.5))
    const a = rnd(i + 50) * TAU + (1 - k) * 4
    const r = (1 - k) * (190 + rnd(i + 9) * 200)
    orb(g, cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.9, 16 * (1 - k * 0.5), 0.75 * (1 - k * 0.6) * (1 - f), LIGHTS[i % 3])
  }
  if (f > 0) {
    orb(g, cx, cy, 190 * f, 0.5, 'gold')
    g.strokeStyle = `rgba(255,236,160,${((1 - f) * 0.9).toFixed(3)})`
    g.lineWidth = 1.5
    g.beginPath()
    g.arc(cx, cy, 30 + f * 150, 0, TAU)
    g.stroke()
  }
  g.globalCompositeOperation = 'source-over'
}

/** The moment after you log a game: lights gather into the rating, which counts up from 6.0, then the lines that made it. */
export function RatingReveal() {
  const id = useUi((s) => s.reveal)
  const show = useUi((s) => s.showReveal)
  const w = useWorld()
  const nav = useNavigate()
  const m = id ? w.matches.find((x) => x.id === id) : undefined
  return createPortal(
    <AnimatePresence>
      {m && (
        <Arrival
          key={m.id}
          m={m}
          onDone={() => show(null)}
          onReport={() => {
            show(null)
            nav(`/match/${m.id}`)
          }}
        />
      )}
    </AnimatePresence>,
    document.body,
  )
}

function Arrival({ m, onDone, onReport }: { m: Match; onDone: () => void; onReport: () => void }) {
  const root = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const num = useRef<HTMLElement>(null)
  // a tap anywhere is the end of it: the rating and its lines at once
  const [now, setNow] = useState(still)

  // more lines than there's room for: the list scrolls, and fades at its foot while there are more below
  const [more, setMore] = useState(false)
  useEffect(() => {
    const list = root.current?.querySelector<HTMLElement>('.lines')
    if (!list) return
    const mark = () => setMore(list.scrollHeight - list.scrollTop - list.clientHeight > 4)
    mark()
    list.addEventListener('scroll', mark, { passive: true })
    const ro = new ResizeObserver(mark)
    ro.observe(list)
    return () => {
      list.removeEventListener('scroll', mark)
      ro.disconnect()
    }
  }, [m.breakdown.length])

  const rating = m.rating
  useEffect(() => {
    const el = root.current
    const c = canvas.current
    const b = num.current
    if (!el || !c || !b) return
    const w = el.clientWidth
    const h = el.clientHeight
    const g = fit(c, w, h)
    // the lights meet behind the number
    const cy = b.parentElement!.offsetTop + 56
    const paint = (s: number) => {
      clear(g, w, h)
      gather(g, w, cy, s)
    }
    // once everything has arrived the picture stays, so it's drawn again if it goes
    const off = onWiped(() => paint(9), c)
    if (now) {
      paint(9)
      b.textContent = rating.toFixed(1)
      return off
    }
    const t0 = performance.now()
    let last = ''
    const stop = onFrame((at) => {
      const s = (at - t0) / 1000
      paint(s)
      const v = lerp(6, rating, out3((s - COUNT_FROM) / COUNT_S)).toFixed(1)
      if (v !== last) b.textContent = last = v
      // everything has arrived: the last frame stays
      if (s > COUNT_FROM + COUNT_S + 0.8) stop()
    })
    return () => {
      stop()
      off()
    }
    // by the rating, not the match: the world makes its matches again as it's derived, and the lights gather once
  }, [rating, now])

  return (
    <motion.div
      ref={root}
      role="dialog"
      aria-modal="true"
      aria-label={`Match rating ${m.rating.toFixed(1)}`}
      className={`reveal h-football ${now ? 'now' : ''} ${more ? 'more' : ''}`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.25 }}
      onClick={() => setNow(true)}
    >
      <canvas ref={canvas} className="rvc" aria-hidden="true" />
      <p className="rvs">
        {fmt(m.date, 'EEE d MMM')} · {m.opponent} · <span className={`res ${result(m)}`}>{result(m)}</span> {m.scoreFor}–{m.scoreAgainst}
      </p>
      <div className="rvn">
        <b ref={num}>{now ? rating.toFixed(1) : '6.0'}</b>
        <span>{ratingWord(m.rating)}</span>
      </div>
      <RatingLines m={m} from={1.5} />
      <div className="pair">
        <Quiet onClick={onDone}>Done</Quiet>
        <Lit small onClick={onReport}>
          See the report
        </Lit>
      </div>
    </motion.div>
  )
}
