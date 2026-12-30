// The player's paint: one sheet with a patch for each thing on him (figure-model.ts says where each is), painted on a
// canvas from his kit: its colours, the shade and the light on cloth and skin, his number, his face. It's read back
// as dots for figure.ts to put on him, and a sheet is only painted once for each look at each size.
import type { Kit } from '../../data/types'
import { TAU, type Vec } from './engine'
import { AH, AW, EYEX, HH, LOW, REG, hrow, mix, smooth, tab, type Region } from './figure-model'

const { max, min, floor, pow, abs, asin, round, PI } = Math

/** a kit as the numbers the drawing wants */
export interface FigKit {
  pattern: Kit['pattern']
  hair: Kit['style']
  /** cut close to the head (shaved, and the sides of a mohawk): the scalp is painted his hair's colour */
  stub: boolean
  shades: boolean
  number: number
  rgb: Record<'shirt' | 'trim' | 'shorts' | 'socks' | 'boots' | 'skin' | 'hair', Vec>
  /** everything his paint goes by, so a look is painted once */
  key: string
  /** the sheet he was last drawn with */
  tex?: Tex
}

/** his paint as dots: TW across, sx and sy of them to one dot of the plan */
export interface Tex {
  ts: number
  TW: number
  sx: number
  sy: number
  px: Uint32Array
}

const lum = (c: Vec) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]
const ink = (bg: Vec, want: Vec): Vec => (abs(lum(want) - lum(bg)) > 70 ? want : lum(bg) > 128 ? [26, 28, 36] : [244, 244, 248])
// a number in blocks, the way a kit's are cut: each digit strokes of one width inside a box
const SEG: Record<string, number[][]> = {
  0: [[0, 0, 1, 0, 1, 2, 0, 2, 0, 0]],
  1: [[0.5, 0, 0.5, 2]],
  2: [[0, 0, 1, 0, 1, 1, 0, 1, 0, 2, 1, 2]],
  3: [
    [0, 0, 1, 0, 1, 2, 0, 2],
    [0.3, 1, 1, 1],
  ],
  4: [
    [0, 0, 0, 1, 1, 1],
    [1, 0, 1, 2],
  ],
  5: [[1, 0, 0, 0, 0, 1, 1, 1, 1, 2, 0, 2]],
  6: [[1, 0, 0, 0, 0, 2, 1, 2, 1, 1, 0, 1]],
  7: [[0, 0, 1, 0, 1, 2]],
  8: [
    [0, 0, 1, 0, 1, 2, 0, 2, 0, 0],
    [0, 1, 1, 1],
  ],
  9: [[1, 1, 0, 1, 0, 0, 1, 0, 1, 2, 0, 2]],
}

function paint(kit: FigKit, ts: number): Tex {
  const TW = max(8, round(AW * ts))
  const TH = max(8, round(AH * ts))
  const cv = document.createElement('canvas')
  cv.width = TW
  cv.height = TH
  const g = cv.getContext('2d', { willReadFrequently: true })!
  const C = kit.rgb
  const sx = TW / AW
  const sy = TH / AH
  const dk: Vec = [0, 0, 0]
  const lt: Vec = [255, 255, 255]
  const css = (c: Vec, a = 1) => `rgba(${round(c[0])},${round(c[1])},${round(c[2])},${a})`
  const reg = (name: Region, fn: (w: number, h: number) => void) => {
    const [x, y, w, h] = REG[name]
    g.save()
    g.beginPath()
    g.rect((x - 1.5) * sx, (y - 1.5) * sy, (w + 3) * sx, (h + 3) * sy)
    g.clip()
    g.setTransform(sx, 0, 0, sy, x * sx, y * sy)
    fn(w, h)
    g.restore()
  }
  const fill = (c: Vec, w: number, h: number) => {
    g.fillStyle = css(c)
    g.fillRect(-2, -2, w + 4, h + 4)
  }
  const blob = (x: number, y: number, rx: number, ry: number, c: Vec, a: number) => {
    g.save()
    g.translate(x, y)
    g.scale(rx, ry)
    const q = g.createRadialGradient(0, 0, 0, 0, 0, 1)
    q.addColorStop(0, css(c, a))
    q.addColorStop(0.55, css(c, a * 0.5))
    q.addColorStop(1, css(c, 0))
    g.fillStyle = q
    g.fillRect(-1, -1, 2, 2)
    g.restore()
  }
  const line = (pts: number[][], wd: number, c: Vec, a = 1, cap: CanvasLineCap = 'round') => {
    g.beginPath()
    pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])))
    g.lineWidth = wd
    g.lineCap = cap
    g.lineJoin = 'round'
    g.strokeStyle = css(c, a)
    g.stroke()
  }
  const arc = (a: number[], m: number[], b: number[], wd: number, c: Vec, al = 1) => {
    g.beginPath()
    g.moveTo(a[0], a[1])
    g.quadraticCurveTo(2 * m[0] - (a[0] + b[0]) / 2, 2 * m[1] - (a[1] + b[1]) / 2, b[0], b[1])
    g.lineWidth = wd
    g.lineCap = 'round'
    g.strokeStyle = css(c, al)
    g.stroke()
  }
  const vband = (y0: number, y1: number, c: Vec, a0: number, a1: number, w: number) => {
    const q = g.createLinearGradient(0, y0, 0, y1)
    q.addColorStop(0, css(c, a0))
    q.addColorStop(1, css(c, a1))
    g.fillStyle = q
    g.fillRect(-2, y0, w + 4, y1 - y0)
  }
  const digits = (s: string, cx: number, top: number, hgt: number, c: Vec, edge: Vec | null, k = 0.2) => {
    const lw = hgt * k
    const dw = hgt * 0.56
    const gap = hgt * 0.16
    const tot = s.length * dw + (s.length - 1) * gap
    for (const pass of edge ? [1, 0] : [0])
      [...s].forEach((ch, n) => {
        const x0 = cx - tot / 2 + n * (dw + gap) + lw / 2
        const w = dw - lw
        const h2 = (hgt - lw) / 2
        g.lineWidth = lw + (pass ? hgt * 0.1 : 0)
        g.lineCap = 'square'
        g.lineJoin = 'miter'
        g.strokeStyle = css(pass && edge ? edge : c)
        for (const P of SEG[ch] || []) {
          g.beginPath()
          for (let i = 0; i < P.length; i += 2) {
            if (i) g.lineTo(x0 + P[i] * w, top + lw / 2 + P[i + 1] * h2)
            else g.moveTo(x0 + P[i] * w, top + lw / 2 + P[i + 1] * h2)
          }
          if (P.length === 10) g.closePath()
          g.stroke()
        }
      })
  }
  const sh: Vec = [C.skin[0] * 0.6, C.skin[1] * 0.46, C.skin[2] * 0.44]
  const hi = mix(C.skin, [255, 242, 226], 0.4)
  const num = String(kit.number)
  // the side of a limb toward the body sits in shade
  const edges = (w: number, h: number, a = 0.34, k = 0.16) => {
    for (const x of [0, w]) blob(x, h * 0.5, w * k, h * 0.9, dk, a)
  }

  reg('shirt', (w, h) => {
    const X = (u: number) => u * w
    const Y = (y: number) => ((1.554 - y) / 0.592) * h
    const A = C.shirt
    const T = C.trim
    fill(A, w, h)
    g.fillStyle = css(T)
    if (kit.pattern === 'stripes') for (let k = -11; k <= 5; k += 2) g.fillRect(X(0.75 + (k - 0.5) / 14), -2, w / 14, h + 4)
    if (kit.pattern === 'hoops') for (let k = 1; k < 9; k += 2) g.fillRect(-2, Y(0.962 + (k + 1) * 0.073), w + 4, (0.073 / 0.573) * h)
    for (const u of [0, 0.5, 1]) blob(X(u), Y(1.2), w * 0.075, h * 0.6, dk, 0.3) // under the arms and down the sides
    // the chest
    for (const q of [-1, 1]) {
      blob(X(0.75 + q * 0.052), Y(1.335), w * 0.05, h * 0.1, lt, 0.14)
      blob(X(0.75 + q * 0.05), Y(1.25), w * 0.065, h * 0.06, dk, 0.14)
    }
    blob(X(0.75), Y(1.33), w * 0.012, h * 0.13, dk, 0.12)
    // the shoulder blades
    for (const q of [-1, 1]) {
      blob(X(0.25 + q * 0.06), Y(1.37), w * 0.045, h * 0.09, lt, 0.1)
      blob(X(0.25 + q * 0.058), Y(1.3), w * 0.05, h * 0.04, dk, 0.14)
    }
    blob(X(0.25), Y(1.2), w * 0.012, h * 0.3, dk, 0.14) // the spine
    // where it hangs loose
    for (const [u, y, a] of [
      [0.675, 1.1, 0.1],
      [0.825, 1.1, 0.1],
      [0.75, 1.12, 0.07],
      [0.19, 1.08, 0.09],
      [0.31, 1.08, 0.09],
    ]) {
      blob(X(u), Y(y), w * 0.016, h * 0.2, dk, a)
      blob(X(u + 0.02), Y(y), w * 0.016, h * 0.2, lt, a)
    }
    vband(Y(1.02), h + 2, dk, 0, 0.22, w)
    g.fillStyle = css(dk, 0.2)
    g.fillRect(-2, Y(0.975), w + 4, 0.8)
    g.fillStyle = css(T)
    g.fillRect(-2, -2, w + 4, Y(1.529) + 2) // the neck band
    const striped = kit.pattern !== 'plain'
    const nc: Vec = striped ? (min(lum(A), lum(T)) > 110 ? [26, 28, 36] : [246, 246, 250]) : ink(A, T)
    const ne: Vec | null = striped ? (lum(nc) > 128 ? [26, 28, 36] : [246, 246, 250]) : null
    digits(num, X(0.25), Y(1.405), Y(1.2) - Y(1.405), nc, ne)
    if (ts >= 0.5) digits(num, X(0.75), Y(1.42), Y(1.34) - Y(1.42), nc, ne, 0.17) // the small one on the chest is left off when he's drawn too small to read it
  })
  reg('collar', (w, h) => {
    fill(C.trim, w, h)
    vband(h * 0.55, h + 2, dk, 0, 0.3, w)
  })
  reg('sleeve', (w, h) => {
    const Y = (y: number) => ((1.478 - y) / 0.223) * h
    fill(C.trim, w, h)
    for (const x of [0, w]) blob(x, h * 0.72, w * 0.16, h * 0.5, dk, 0.34)
    blob(w * 0.5, Y(1.42), w * 0.2, h * 0.3, lt, 0.14)
    blob(w * 0.34, Y(1.33), w * 0.05, h * 0.3, dk, 0.1)
    vband(h - 4, h + 2, dk, 0, 0.26, w)
    g.fillStyle = css(C.shirt)
    g.fillRect(-2, h - 4.4, w + 4, 1.6)
  })
  reg('inSleeve', (w, h) => fill(mix(C.trim, dk, 0.62), w, h))
  reg('inShorts', (w, h) => fill(mix(C.shorts, dk, 0.62), w, h))
  reg('pelvis', (w, h) => {
    const X = (u: number) => u * w
    fill(C.shorts, w, h)
    vband(-2, h * 0.8, dk, 0.42, 0, w)
    for (const u of [0, 0.5, 1]) blob(X(u), h * 0.5, w * 0.05, h * 0.8, dk, 0.2)
    blob(X(0.75), h, w * 0.05, h * 0.6, dk, 0.22)
    for (const q of [-1, 1]) blob(X(0.25 + q * 0.07), h * 0.62, w * 0.05, h * 0.4, lt, 0.1)
    blob(X(0.25), h * 0.75, w * 0.01, h * 0.5, dk, 0.22)
    g.fillStyle = css(C.trim)
    for (const u of [0, 0.5, 1]) g.fillRect(X(u) - 1.3, h * 0.5, 2.6, h)
  })
  for (const name of ['shortL', 'shortR'] as const)
    reg(name, (w, h) => {
      const X = (u: number) => u * w
      const Y = (y: number) => ((0.935 - y) / 0.303) * h
      fill(C.shorts, w, h)
      edges(w, h, 0.4, 0.14)
      blob(X(0.19), Y(0.75), w * 0.035, h * 0.45, dk, 0.14)
      blob(X(0.3), Y(0.74), w * 0.05, h * 0.45, lt, 0.1)
      blob(X(0.72), Y(0.76), w * 0.05, h * 0.4, lt, 0.08)
      g.fillStyle = css(C.trim)
      g.fillRect(X(0.5) - 1.3, -2, 2.6, h + 4)
      vband(Y(0.66), h + 2, dk, 0, 0.24, w)
      g.fillStyle = css(dk, 0.22)
      g.fillRect(-2, Y(0.648), w + 4, 0.8)
      if (name === 'shortL' && ts >= 0.5) digits(num, X(0.345), Y(0.746), Y(0.674) - Y(0.746), ink(C.shorts, C.trim), null, 0.17)
    })
  const skin = (name: Region, fn: (w: number, h: number, X: (u: number) => number) => void) =>
    reg(name, (w, h) => {
      fill(C.skin, w, h)
      fn(w, h, (u) => u * w)
    })
  skin('arm', (w, h, X) => {
    const Y = (y: number) => ((1.33 - y) / 0.425) * h
    edges(w, h, 0.36)
    blob(X(0.27), Y(1.275), w * 0.17, h * 0.09, hi, 0.4)
    blob(X(0.75), Y(1.26), w * 0.14, h * 0.1, hi, 0.16)
    blob(X(0.75), Y(1.155), w * 0.1, h * 0.035, sh, 0.5)
    arc([X(0.16), Y(1.158)], [X(0.25), Y(1.166)], [X(0.34), Y(1.158)], 1.1, sh, 0.5)
    blob(X(0.44), Y(1.09), w * 0.13, h * 0.1, hi, 0.34)
    blob(X(0.2), Y(1.02), w * 0.08, h * 0.16, sh, 0.16)
    g.fillStyle = css(sh, 0.22)
    g.fillRect(-2, Y(0.925), w + 4, 0.9)
  })
  skin('hand', (w, h, X) => {
    blob(X(0.75), h * 0.42, w * 0.2, h * 0.34, hi, 0.3)
    blob(X(0.25), h * 0.3, w * 0.16, h * 0.2, hi, 0.18)
    for (const u of [0.135, 0.21, 0.29, 0.365]) blob(X(u), h * 0.545, 1.6, 1.6, sh, 0.45)
    for (const u of [0.17, 0.25, 0.33, 0.67, 0.75, 0.83])
      line(
        [
          [X(u), h * 0.6],
          [X(u), h],
        ],
        0.9,
        sh,
        0.6,
      )
    vband(h * 0.86, h + 2, sh, 0, 0.25, w)
  })
  skin('neck', (w, h, X) => {
    vband(h * 0.42, h + 2, sh, 0, 0.62, w)
    for (const q of [-1, 1])
      line(
        [
          [X(0.5 + q * 0.2), h * 0.85],
          [X(0.5 + q * 0.05), h * 0.06],
        ],
        3.2,
        hi,
        0.22,
      )
    blob(X(0.5), 1.5, 5, 4, sh, 0.4)
    blob(X(0.5), h * 0.48, 3, 3.4, hi, 0.24)
    for (const u of [0, 1]) blob(X(u), h * 0.4, w * 0.12, h * 0.7, hi, 0.1)
  })
  skin('thigh', (w, h, X) => {
    const Y = (y: number) => ((0.705 - y) / 0.27) * h
    edges(w, h, 0.36)
    blob(X(0.27), Y(0.62), w * 0.12, h * 0.32, hi, 0.24)
    blob(X(0.25), Y(0.513), w * 0.085, h * 0.075, hi, 0.5)
    arc([X(0.15), Y(0.495)], [X(0.25), Y(0.476)], [X(0.35), Y(0.495)], 1.5, sh, 0.5)
    blob(X(0.135), Y(0.525), 3, 5.5, sh, 0.3)
    blob(X(0.365), Y(0.525), 3, 5.5, sh, 0.3)
    blob(X(0.13), Y(0.575), w * 0.06, h * 0.07, hi, 0.22)
    blob(X(0.75), Y(0.505), w * 0.11, h * 0.05, sh, 0.42)
  })
  reg('sock', (w, h) => {
    const X = (u: number) => u * w
    const Y = (y: number) => ((0.474 - y) / 0.394) * h
    fill(C.socks, w, h)
    edges(w, h, 0.32)
    blob(X(0.75), Y(0.36), w * 0.17, h * 0.17, lt, 0.14)
    blob(X(0.25), Y(0.31), w * 0.055, h * 0.3, lt, 0.16)
    for (const y of [0.172, 0.146, 0.12]) arc([X(0.06), Y(y + 0.006)], [X(0.25), Y(y - 0.006)], [X(0.44), Y(y + 0.006)], 1.2, dk, 0.2)
  })
  reg('band', (w, h) => {
    fill(C.trim, w, h)
    vband(h * 0.6, h + 2, dk, 0, 0.3, w)
    g.fillStyle = css(lt, 0.2)
    g.fillRect(-2, 0, w + 4, 1.4)
  })
  reg('boot', (w, h) => {
    const X = (u: number) => u * w
    const light = lum(C.boots) > 110
    const sole: Vec = light ? [44, 44, 50] : mix(C.boots, dk, 0.55)
    const lace = mix(C.boots, light ? dk : lt, 0.5)
    fill(C.boots, w, h)
    blob(X(0.5), h * 0.27, w * 0.15, h * 0.09, dk, 0.4)
    blob(X(0.5), h * 0.86, w * 0.13, h * 0.09, lt, light ? 0.1 : 0.26)
    blob(X(0.5), h * 0.07, w * 0.22, h * 0.09, dk, 0.2)
    for (const u of [0.25, 0.75]) blob(X(u), h * 0.5, w * 0.06, h * 0.5, lt, light ? 0.06 : 0.12)
    g.fillStyle = css(mix(C.boots, light ? dk : lt, 0.1))
    g.fillRect(X(0.42), h * 0.33, w * 0.16, h * 0.38)
    // the laces: two rows of eyelets and the rungs between, over the instep only
    for (const u of [0.45, 0.55])
      line(
        [
          [X(u), h * 0.36],
          [X(u), h * 0.68],
        ],
        0.8,
        lace,
        0.45,
        'butt',
      )
    for (const v of [0.38, 0.45, 0.52, 0.59, 0.66])
      line(
        [
          [X(0.45), h * v],
          [X(0.55), h * v],
        ],
        1.2,
        lace,
        0.9,
        'butt',
      )
    // the sole, but not round the heel or the toe
    g.fillStyle = css(sole)
    g.fillRect(-2, h * 0.1, X(0.135) + 2, h * 0.83)
    g.fillRect(X(0.865), h * 0.1, w, h * 0.83)
    g.fillStyle = css(mix(C.boots, light ? dk : lt, 0.3))
    g.fillRect(X(0.135), h * 0.1, 0.9, h * 0.83)
    g.fillRect(X(0.865) - 0.9, h * 0.1, 0.9, h * 0.83)
  })
  reg('stud', (w, h) => fill(lum(C.boots) > 110 ? [44, 44, 50] : mix([176, 178, 186], C.boots, 0.4), w, h))
  reg('shade', (w, h) => {
    fill([14, 16, 24], w, h)
    line(
      [
        [1, h * 0.85],
        [w * 0.8, 1],
      ],
      3,
      lt,
      0.2,
    )
    line(
      [
        [w * 0.45, h],
        [w, h * 0.4],
      ],
      1.4,
      lt,
      0.12,
    )
  })
  reg('ear', (w, h) => {
    fill(C.skin, w, h)
    blob(w * 0.5, h * 0.5, w * 0.4, h * 0.4, sh, 0.22)
  })
  reg('hair', (w, h) => {
    fill(C.hair, w, h)
    vband(-2, h * 0.5, lt, 0.14, 0, w)
    vband(h * 0.55, h + 2, dk, 0, 0.3, w)
  })
  reg('tuft', (w, h) => {
    fill(C.hair, w, h)
    vband(-2, h * 0.45, dk, 0.26, 0, w)
    vband(h * 0.4, h + 2, lt, 0, 0.13, w)
  })
  // the head, unrolled: across is the way round from the back, down is from the crown to under the chin
  skin('head', (w, h) => {
    const X = (th: number) => ((th + PI) / TAU) * w
    const Y = (t: number) => ((1 - t) / 1.035) * h
    const my = (m: number) => (m / (HH * 1.035)) * h
    const FX = (x: number, t: number) => {
      const r = hrow(t)
      return X((x < 0 ? -1 : 1) * asin(min(1, pow(abs(x) / r[1], r[4] / 2))))
    }
    const E = (x: number, t: number, rx: number, rt: number, c: Vec, a: number) => blob(FX(x, t), Y(t), abs(FX(x + rx, t) - FX(x, t)), (rt / 1.035) * h, c, a)
    for (const q of [-1, 1]) blob(X(q * 2.3), Y(0.42), w * 0.2, h * 0.75, sh, 0.22) // the sides and back fall away from the lamp
    E(0, 0.7, 0.05, 0.14, hi, 0.3)
    for (const q of [-1, 1]) {
      // under the cheekbone, and the cheekbone
      E(q * 0.05, 0.33, 0.02, 0.11, sh, 0.16)
      E(q * 0.045, 0.435, 0.02, 0.05, hi, 0.2)
      // the socket, and down the side of the nose
      E(q * (EYEX - 0.001), 0.54, 0.024, 0.05, sh, 0.4)
      E(q * 0.018, 0.45, 0.007, 0.09, sh, 0.3)
    }
    E(0, 0.45, 0.0055, 0.09, hi, 0.5)
    E(0, 0.378, 0.008, 0.022, hi, 0.4)
    E(0, 0.312, 0.017, 0.02, sh, 0.5)
    E(0, 0.16, 0.022, 0.028, sh, 0.34)
    E(0, 0.06, 0.02, 0.04, hi, 0.26)
    vband(Y(0.03), h + 2, sh, 0, 0.6, w)
    let brow = mix(C.hair, [24, 16, 14], 0.35) // the brows take the hair's colour, unless it's fair or dyed: then they stay nearer brown, and always darker than the skin
    if (lum(brow) > 95 || C.hair[0] < C.hair[1] - 8 || C.hair[1] < C.hair[2] - 8) brow = mix([60, 42, 30], C.hair, 0.25)
    if (lum(brow) > lum(C.skin) - 45) brow = mix(brow, [20, 14, 12], 0.6)
    for (const q of [-1, 1]) {
      const ex = FX(q * EYEX, 0.515)
      const ey = Y(0.515)
      const rx = abs(FX(q * EYEX + 0.0185, 0.515) - ex)
      const ry = my(0.0095)
      g.fillStyle = css([242, 238, 230])
      g.beginPath()
      g.ellipse(ex, ey, rx, ry, 0, 0, TAU)
      g.fill()
      g.fillStyle = css([58, 40, 30])
      g.beginPath()
      g.ellipse(ex, ey - ry * 0.12, ry * 1.02, ry * 1.02, 0, 0, TAU)
      g.fill()
      g.fillStyle = css([12, 10, 10])
      g.beginPath()
      g.ellipse(ex, ey - ry * 0.12, ry * 0.5, ry * 0.5, 0, 0, TAU)
      g.fill()
      g.fillStyle = css(lt, 0.85)
      g.beginPath()
      g.ellipse(ex - ry * 0.4, ey - ry * 0.5, ry * 0.26, ry * 0.26, 0, 0, TAU)
      g.fill()
      // the lid
      g.strokeStyle = css([30, 20, 18])
      g.lineWidth = my(0.0042)
      g.lineCap = 'round'
      g.beginPath()
      g.ellipse(ex, ey + ry * 0.3, rx * 1.1, ry * 1.5, 0, PI * 1.1, PI * 1.9)
      g.stroke()
      g.strokeStyle = css(sh, 0.5)
      g.lineWidth = my(0.002)
      g.beginPath()
      g.ellipse(ex, ey - ry * 0.3, rx, ry * 1.4, 0, PI * 0.15, PI * 0.85)
      g.stroke()
      arc([FX(q * 0.013, 0.58), Y(0.582)], [FX(q * EYEX, 0.6), Y(0.612)], [FX(q * 0.061, 0.58), Y(0.594)], my(0.009), brow, 0.96) // the brow
      blob(FX(q * 0.0085, 0.34), Y(0.338), abs(FX(0.005, 0.34) - FX(0, 0.34)), my(0.0034), [40, 16, 14], 0.7) // a nostril
    }
    const lip = mix(C.skin, [150, 58, 62], 0.42)
    const ml = FX(-0.026, 0.245)
    const mr = FX(0.026, 0.245)
    const mc = FX(0, 0.24)
    g.fillStyle = css(lip, 0.55)
    g.beginPath()
    g.ellipse(mc, Y(0.21), (mr - ml) * 0.36, my(0.0085), 0, 0, TAU)
    g.fill()
    g.fillStyle = css(lip, 0.5)
    g.beginPath()
    g.moveTo(ml, Y(0.245))
    g.quadraticCurveTo(mc, Y(0.285), mr, Y(0.245))
    g.quadraticCurveTo(mc, Y(0.238), ml, Y(0.245))
    g.fill()
    arc([ml, Y(0.247)], [mc, Y(0.238)], [mr, Y(0.247)], my(0.004), [C.skin[0] * 0.36, C.skin[1] * 0.2, C.skin[2] * 0.2], 0.95)
  })
  const img = g.getImageData(0, 0, TW, TH)
  const px = new Uint32Array(img.data.buffer)
  {
    // the neck band is painted on the shirt but takes the trim's colour: its dots count as trim when they're tapped
    const [rx, ry, rw, rh] = REG.shirt
    for (let y = max(0, round((ry - 1.5) * sy)), y1 = floor((ry + (0.025 / 0.592) * rh) * sy); y < y1; y++)
      for (let x = max(0, round((rx - 1.5) * sx)), x1 = min(TW, round((rx + rw + 1.5) * sx)); x < x1; x++) px[y * TW + x] = (253 << 24) | (px[y * TW + x] & 0xffffff)
  }
  if (kit.stub) {
    // hair shaved close: the scalp takes its colour, and those dots count as hair when they're tapped
    const [rx, ry, rw, rh] = REG.head
    const H = C.hair
    for (let y = round(ry * sy), y1 = round((ry + rh) * sy); y <= y1; y++)
      for (let x = round(rx * sx), x1 = round((rx + rw) * sx); x <= x1; x++) {
        const th = ((x + 0.5 - rx * sx) / (rw * sx)) * TAU - PI
        const t = 1 - ((y + 0.5 - ry * sy) / (rh * sy)) * 1.035
        const lo = tab(LOW, min(180, abs(th) * (180 / PI)))
        if (t < lo) continue
        const k = 0.6 * smooth(lo, lo + 0.035, t)
        const c = px[y * TW + x]
        const r = c & 255
        const gg = (c >> 8) & 255
        const b = (c >> 16) & 255
        px[y * TW + x] = (254 << 24) | ((b + (H[2] - b) * k) << 16) | ((gg + (H[1] - gg) * k) << 8) | (r + (H[0] - r) * k)
      }
  }
  return { ts, TW, sx, sy, px }
}

const TEX = new Map<string, Tex>()
/** the kit's paint at a size (ts: dots of paint to a dot of the plan), painted the first time it's asked for; the last ten looks are kept */
export function texOf(kit: FigKit, ts: number): Tex {
  if (kit.tex && kit.tex.ts === ts) return kit.tex
  const key = kit.key + '@' + ts
  let t = TEX.get(key)
  if (!t) {
    t = paint(kit, ts)
    TEX.set(key, t)
    if (TEX.size > 10) {
      const oldest = TEX.keys().next().value
      if (oldest !== undefined) TEX.delete(oldest)
    }
  }
  return (kit.tex = t)
}
