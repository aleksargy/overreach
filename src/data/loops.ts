// Fog of war's loops from home, planned in a worker so the screen stays smooth, and kept for as long as the runs are
// the same.
import { useEffect, useState } from 'react'
import type { Fog } from '../lib/fog'
import type { Loop } from '../lib/fogRoute'
import type { Answer, Ask } from './loops.worker'

let worker: Worker | undefined
let fresh = true
let asked = 0
const waiting = new Map<number, (loops?: Loop[]) => void>()

async function plan(ask: Omit<Ask, 'id' | 'streets'>): Promise<Loop[] | undefined> {
  if (!worker) {
    worker = new Worker(new URL('./loops.worker.ts', import.meta.url), { type: 'module' })
    fresh = true
    worker.onmessage = ({ data }: MessageEvent<Answer>) => {
      waiting.get(data.id)?.(data.loops)
      waiting.delete(data.id)
    }
    // it broke: nothing planned, and a new worker next time
    worker.onerror = () => {
      for (const done of waiting.values()) done()
      waiting.clear()
      worker?.terminate()
      worker = undefined
    }
  }
  const w = worker
  // a new worker gets Vienna's streets, which the screen asking has loaded already
  const streets = fresh ? (await import('./vienna.txt?raw')).default : undefined
  fresh = false
  const id = ++asked
  return new Promise((done) => {
    waiting.set(id, done)
    w.postMessage({ id, streets, ...ask } satisfies Ask)
  })
}

/** the loops planned for one fog of war: by home, distance and seed */
let kept: { fog: Fog; loops: Map<string, Loop[]> } | undefined

/**
 * Loops of `km` from home through the streets this fog of war hasn't lit: undefined while they're planned, null if they
 * couldn't be (the ways didn't load), and `retry` to ask again.
 */
export function useLoops(fog: Fog | undefined, home: [number, number] | undefined, km: number, seed: number): { loops: Loop[] | undefined | null; retry: () => void } {
  const key = fog && home && km ? `${home.map(Math.round).join()} ${km} ${seed}` : ''
  if (fog && kept?.fog !== fog) kept = { fog, loops: new Map() }
  const [failed, setFailed] = useState('')
  const [, redraw] = useState(0)
  const loops = key ? kept?.loops.get(key) : undefined
  // asked again for something else, or for the same after something else: try again
  if (failed && failed !== key) setFailed('')
  useEffect(() => {
    if (!key || loops || key === failed || !home || !fog) return
    let alive = true
    const mine = kept!
    void plan({ lit: fog.runs, home, km, seed }).then((l) => {
      if (l) mine.loops.set(key, l)
      if (!alive) return
      if (l) redraw((n) => n + 1)
      else setFailed(key)
    })
    return () => {
      alive = false
    }
  }, [key, loops, failed, fog, home, km, seed])
  return { loops: key && key === failed ? null : loops, retry: () => setFailed('') }
}
