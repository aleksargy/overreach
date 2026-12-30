// How a row of glass rods stands on a chart: how far apart they are, where they're seen from, and, for a row longer than
// the screen, how far it slides. No canvas and no React; Bars in components/charts/charts.tsx draws it.

import { camera, clamp, prism, proj, type Prism, type Pt } from './engine'

/** the gutters at a screen's sides (--gut): a row that can slide is drawn over them too, to the edges of the screen */
export const GUT = 24

/** between two values side by side: the least there can be, and what there is in a row that slides (layout pixels) */
const LEAST = 4
const CLEAR = 8

const PITCH = 0.15
const YAW = -0.17

export interface Row {
  /** from one rod to the next, in layout pixels */
  gap: number
  /** how much longer the row is than the room it has, which is how far it slides */
  slide: number
}

/**
 * How `n` rods share `room` pixels out. With a value over each, the widest `value` pixels wide, the row spreads out to
 * its ends when the values would come too close, and slides when there's no room for them even then.
 */
export function rowOf(n: number, room: number, value = 0): Row {
  // ten pixels clear at either end
  const shared = (room - 20) / n
  if (!value || n < 2) return { gap: shared, slide: 0 }
  const spread = (room - value) / (n - 1)
  if (spread < value + LEAST) return { gap: value + CLEAR, slide: (n - 1) * (value + CLEAR) + value - room }
  return { gap: Math.max(shared, Math.min(spread, value + CLEAR)), slide: 0 }
}

/** How far to slide a row on a chart `w` wide to have rod `i` in the middle, or as near to it as the row's ends allow. */
export function slidTo(i: number, n: number, w: number, value: number): number {
  const { gap, slide } = rowOf(n, w - 2 * GUT, value)
  return clamp(GUT + value / 2 + i * gap - w / 2, 0, slide)
}

export interface Rod {
  i: number
  /** the glass, and what's lit inside it */
  full: Prism
  core: Prism
  /** where it stands and where the glass ends, for what's written under and over it */
  foot: Pt
  top: Pt
}

/**
 * The rods of a row as they're seen on a chart, the furthest away first. `lit` is how much of each is lit, 0 to 1; the
 * chart keeps `over` and `under` pixels for what's written there. With a `value` over each (how wide the widest is) the
 * chart runs from edge to edge of the screen, and a row that's longer may have been slid `at` pixels along.
 */
export function rodsOf(lit: number[], { w, h, over, under }: { w: number; h: number; over: number; under: number }, value = 0, at = 0): Rod[] {
  const n = lit.length
  const room = value ? w - 2 * GUT : w
  const { gap, slide } = rowOf(n, room, value)
  // how many stand side by side on the screen. The more there are, the further back they're seen from: from close by
  // the near end of a long row grew off the chart
  const across = slide ? room / gap : n
  const d = Math.max(30, across * 3)
  const ppu = gap / Math.cos(YAW)
  const c = camera({ rx: PITCH, ry: YAW, d, f: d * ppu, x: w / 2, y: h - under })
  // from the middle to either end, in rods. The row runs away to the left, so its middle isn't half way across the screen
  const end = slide ? (room - value) / 2 / gap : (n - 1) / 2
  c.x += w / 2 - (proj(c, [-end, 0, 0])[0] + proj(c, [end, 0, 0])[0]) / 2
  const tall = (h - over - under) / ppu
  const half = clamp(0.36 - across * 0.008, 0.2, 0.3)
  const rods: Rod[] = []
  lit.forEach((k, i) => {
    const x = i - end - (slide ? at : 0) / gap
    // slid off the screen
    if (slide && Math.abs(x) > across / 2 + 2) return
    rods.push({
      i,
      full: prism(c, [x, 0, 0], [x, -tall, 0], [half, 0, 0], [0, 0, half]),
      core: prism(c, [x, -0.02, 0], [x, -Math.max(0.06, tall * k), 0], [half * 0.56, 0, 0], [0, 0, half * 0.56]),
      foot: proj(c, [x, 0, 0]),
      top: proj(c, [x, -tall, 0]),
    })
  })
  return rods.sort((a, b) => b.full.z - a.full.z)
}
