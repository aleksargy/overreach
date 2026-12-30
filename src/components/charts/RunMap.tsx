import { useCallback } from 'react'
import type { RunMap } from '../../lib/routes'
import { Drawn, type Draw } from '../light/Drawn'
import { RUN_LIGHT, orb } from '../light/engine'

/** the drawing's height (px): as its runs' shape asks, between these */
const LOW = 160
const HIGH = 340
/** room around the routes (px) */
const PAD = 18

/**
 * Runs drawn on one map, north up and with no map underneath: each route a thin line of light, faint on its own and
 * adding up where routes run over each other, so the streets you run most stand out. A light where most start.
 */
export function RunMapDrawing({ map }: { map: RunMap }) {
  const [x0, y0, x1, y1] = map.box
  const bw = Math.max(1, x1 - x0)
  const bh = Math.max(1, y1 - y0)
  const height = useCallback((w: number) => Math.round(Math.min(HIGH, Math.max(LOW, ((w - 2 * PAD) * bh) / bw + 2 * PAD))), [bw, bh])
  const draw = useCallback<Draw>(
    (g, w, h, e) => {
      // metres to pixels, the routes centred in the drawing
      const k = Math.min((w - 2 * PAD) / bw, (h - 2 * PAD) / bh)
      const ox = (w - bw * k) / 2
      const oy = (h - bh * k) / 2
      const X = (x: number) => ox + (x - x0) * k
      const Y = (y: number) => h - oy - (y - y0) * k
      g.globalCompositeOperation = 'lighter'
      g.lineJoin = 'round'
      g.lineCap = 'round'
      // the oldest first, so the map fills in the order it was run
      const n = map.routes.length
      map.routes.forEach((r, i) => {
        if (i / n > e) return
        g.beginPath()
        for (let j = 0; j + 1 < r.length; j += 2) j ? g.lineTo(X(r[j]), Y(r[j + 1])) : g.moveTo(X(r[j]), Y(r[j + 1]))
        g.strokeStyle = RUN_LIGHT.glow
        g.lineWidth = 4
        g.stroke()
        g.strokeStyle = RUN_LIGHT.line
        g.lineWidth = 1.2
        g.stroke()
      })
      if (map.home) orb(g, X(map.home[0]), Y(map.home[1]), 12, 1, 'cyan')
      g.globalCompositeOperation = 'source-over'
    },
    [map, bw, bh, x0, y0],
  )
  return <Drawn draw={draw} height={height} label={`${map.runs} runs drawn on one map`} />
}
