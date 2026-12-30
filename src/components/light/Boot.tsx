import { useEffect, useRef, useState } from 'react'
import { isoDay } from '../../lib/format'
import { BOOT_S, bootScene } from './startup'
import { pixels, still } from './engine'
import { onFrame } from './loop'

/** the day the start-up last played, kept on the phone: it plays once a day */
const KEY = 'overreach:boot'

function due(): boolean {
  if (still()) return false
  try {
    const today = isoDay(new Date())
    if (localStorage.getItem(KEY) === today) return false
    localStorage.setItem(KEY, today)
    return true
  } catch {
    return false
  }
}

/** The start-up, over everything while it plays: once a day, no sound, and a tap skips it (the whole tap, so it doesn't land on what's under it). */
export function Boot() {
  const [on] = useState(due)
  const [phase, setPhase] = useState<'play' | 'off' | 'gone'>(on ? 'play' : 'gone')
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const c = canvas.current
    if (phase !== 'play' || !c) return
    const k = pixels()
    const w = window.innerWidth
    const h = window.innerHeight
    c.width = Math.round(w * k)
    c.height = Math.round(h * k)
    const g = c.getContext('2d')
    // no canvas to be had: straight to the app
    if (!g) return setPhase('gone')
    g.setTransform(k, 0, 0, k, 0, 0)
    const t0 = performance.now()
    return onFrame((now) => {
      const t = (now - t0) / 1000
      bootScene(g, Math.min(t, BOOT_S), w, h)
      if (t >= BOOT_S) setPhase('off')
    })
  }, [phase])

  useEffect(() => {
    if (phase !== 'off') return
    const id = window.setTimeout(() => setPhase('gone'), 280)
    return () => window.clearTimeout(id)
  }, [phase])

  if (phase === 'gone') return null
  return <canvas ref={canvas} className={`boot ${phase === 'off' ? 'off' : ''}`} onClick={() => setPhase('off')} aria-hidden="true" />
}
