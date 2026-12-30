// The player's body: a few thousand triangles over a skeleton, built once. Everything on him is a sheet of points
// rolled into a tube: the shirt, each limb, the head, a boot. Measures are metres, standing: x toward his left, y up,
// z the way he faces. His paint is in figure-paint.ts, and the walk and the drawing in figure.ts.
import type { Kit } from '../../data/types'
import { TAU, clamp, type Vec } from './engine'

const { sin, cos, max, min, hypot, pow, abs, atan2, exp, PI } = Math

export const unit = (v: Vec): Vec => {
  const l = hypot(v[0], v[1], v[2]) || 1
  return [v[0] / l, v[1] / l, v[2] / l]
}
export const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const along = (a: Vec, d: Vec, k: number): Vec => [a[0] + d[0] * k, a[1] + d[1] * k, a[2] + d[2] * k]
export const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const mix = (a: Vec, b: Vec, t: number): Vec => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
const gs = (x: number, s: number) => exp(-(x * x) / (s * s))
const sp = (c: number, e: number) => (c < 0 ? -pow(-c, e) : pow(c, e))
/** a table of [x, y] read at x, with straight lines between its rows */
export const tab = (T: number[][], x: number) => {
  if (x <= T[0][0]) return T[0][1]
  for (let i = 1; i < T.length; i++)
    if (x <= T[i][0]) {
      const a = T[i - 1]
      const b = T[i]
      return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0])
    }
  return T[T.length - 1][1]
}
// a point of a body section: th round from the front toward his left, half width w, depth f in front and b behind, squarer the higher nf and nb
const sect = (th: number, w: number, f: number, b: number, nf = 2, nb = nf): [number, number] => {
  const s = sin(th)
  const c = cos(th)
  return c >= 0 ? [w * sp(s, 2 / nf), f * pow(c, 2 / nf)] : [w * sp(s, 2 / nb), -b * pow(-c, 2 / nb)]
}

/** the parts of him that take a colour of their own; a dot of the picture knows which it belongs to by its place here */
export const PART = ['', 'hair', 'skin', 'shirt', 'trim', 'shorts', 'socks', 'boots'] as const
export type Part = Exclude<(typeof PART)[number], ''>

// ---------- his measures, in metres, standing ----------
const HIPY = 0.943
export const LEGX = 0.093
const KNEE = 0.503
export const ANK = 0.088
export const THI = HIPY - KNEE
export const SHI = KNEE - ANK
const SHX = 0.196
const SHY = 1.445
const ELB = 1.155
const WRI = 0.905
const ARMZ = 0.006
const CHIN = 1.6
export const HH = 0.27
const HZ = 0.032
const HK = 1.08
export const EYEX = 0.036
export const B = { pel: 0, chest: 1, neck: 2, head: 3, arm: 4, fore: 5, hand: 6, thigh: 10, shin: 11, foot: 12 }
export const NB = 16
// where each bone turns
export const O: Vec[] = [
  [0, HIPY, 0],
  [0, 1.16, 0.004],
  [0, 1.5, 0.016],
  [0, 1.632, 0.024],
  [SHX, SHY, ARMZ],
  [SHX, ELB, ARMZ],
  [SHX, WRI, ARMZ],
  [-SHX, SHY, ARMZ],
  [-SHX, ELB, ARMZ],
  [-SHX, WRI, ARMZ],
  [LEGX, HIPY, 0],
  [LEGX, KNEE, 0],
  [LEGX, ANK, 0],
  [-LEGX, HIPY, 0],
  [-LEGX, KNEE, 0],
  [-LEGX, ANK, 0],
]
// the head, section by section from under the chin to the crown: how far up, half width, depth in front and behind, how square in front
const HEAD = [
  [-0.035, 0.03, 0.034, 0.046, 2],
  [0, 0.037, 0.066, 0.054, 1.9],
  [0.05, 0.046, 0.086, 0.06, 1.9],
  [0.12, 0.0545, 0.089, 0.068, 1.95],
  [0.19, 0.0605, 0.093, 0.076, 2],
  [0.24, 0.065, 0.093, 0.082, 2.05],
  [0.285, 0.0685, 0.096, 0.088, 2.1],
  [0.33, 0.0715, 0.095, 0.093, 2.15],
  [0.375, 0.074, 0.094, 0.097, 2.2],
  [0.42, 0.076, 0.093, 0.101, 2.3],
  [0.47, 0.0775, 0.092, 0.104, 2.35],
  [0.52, 0.0785, 0.091, 0.106, 2.4],
  [0.575, 0.08, 0.097, 0.107, 2.4],
  [0.64, 0.0815, 0.099, 0.107, 2.35],
  [0.72, 0.081, 0.097, 0.105, 2.25],
  [0.8, 0.0785, 0.092, 0.099, 2.15],
  [0.87, 0.072, 0.081, 0.088, 2.05],
  [0.93, 0.0605, 0.065, 0.071, 2],
  [0.975, 0.041, 0.041, 0.047, 2],
]
const HA = [-180, -157, -130, -105, -84, -65, -48, -33, -20, -9, 0, 9, 20, 33, 48, 65, 84, 105, 130, 157].map((d) => (d * PI) / 180)
const NOSE = [
  [0.3, 0],
  [0.33, 0.011],
  [0.375, 0.027],
  [0.42, 0.021],
  [0.47, 0.014],
  [0.52, 0.007],
  [0.575, 0.001],
  [0.6, 0],
]
const NOSEW = [
  [0.33, 0.017],
  [0.375, 0.018],
  [0.42, 0.013],
  [0.52, 0.011],
]
/** the head's section t of the way from the chin (0) to the crown (1): t, half width, depth in front and behind, how square */
export const hrow = (t: number): [number, number, number, number, number] => {
  let k = 0
  while (k < HEAD.length - 2 && HEAD[k + 1][0] < t) k++
  const a = HEAD[k]
  const b = HEAD[k + 1]
  const f = clamp((t - a[0]) / (b[0] - a[0]))
  return [t, (a[1] + (b[1] - a[1]) * f) * HK, (a[2] + (b[2] - a[2]) * f) * HK, (a[3] + (b[3] - a[3]) * f) * HK, a[4] + (b[4] - a[4]) * f]
}
// a point of the head's surface: th round from the front, t from the chin (0) to the crown (1)
const headPt = (th: number, t: number): Vec => {
  const [, w, f, b, nf] = hrow(t)
  const [x, z0] = sect(th, w, f, b, nf, 2)
  let z = z0
  if (z > 0) {
    const ax = abs(x)
    z += tab(NOSE, t) * gs(ax, tab(NOSEW, t)) * HK // the nose
    z -= 0.0085 * gs(ax - EYEX, 0.018) * gs(t - 0.515, 0.045) // the eye sockets
    z += 0.004 * gs(ax - EYEX + 0.002, 0.03) * gs(t - 0.59, 0.03) // the brow
    z += 0.0035 * gs(ax, 0.022) * gs(t - 0.05, 0.05) // the chin
  }
  const ck = 0.045 * gs(abs(th) - 0.95, 0.36) * gs(t - 0.42, 0.075) // the cheekbones
  return [x * (1 + ck), CHIN + t * HH, HZ + z * (1 + ck * 0.5)]
}
const HC: Vec = [0, CHIN + 0.56 * HH, HZ]
const CROWN: Vec = [0, CHIN + HH, HZ - 0.012]
/** where the hair stops, by how far round from the front (in degrees): the hairline, over the ear, and down to the nape */
export const LOW = [
  [0, 0.8],
  [20, 0.81],
  [33, 0.8],
  [48, 0.76],
  [65, 0.67],
  [84, 0.585],
  [105, 0.56],
  [130, 0.25],
  [157, 0.16],
  [180, 0.14],
]

// ---------- the paint: one sheet, a patch for each thing on him, in dots at scale 1 ----------
export const AW = 512
export const AH = 172
export const REG = {
  shirt: [2, 2, 170, 92],
  pelvis: [176, 2, 170, 30],
  shortL: [176, 36, 96, 48],
  shortR: [276, 36, 96, 48],
  head: [378, 2, 132, 58],
  hair: [378, 64, 96, 40],
  tuft: [480, 64, 16, 40],
  shade: [480, 108, 12, 12],
  sleeve: [2, 98, 68, 38],
  arm: [74, 98, 48, 70],
  thigh: [126, 98, 66, 44],
  collar: [126, 146, 40, 8],
  neck: [196, 88, 60, 26],
  hand: [196, 118, 40, 34],
  ear: [240, 118, 12, 12],
  inSleeve: [240, 134, 6, 6],
  inShorts: [248, 134, 6, 6],
  stud: [240, 144, 6, 6],
  sock: [260, 88, 58, 62],
  band: [322, 88, 50, 8],
  boot: [322, 100, 48, 44],
} satisfies Record<string, [number, number, number, number]>
export type Region = keyof typeof REG

// ---------- building him, once ----------
/** a piece of him that's drawn or left off as one: its corners, and its faces as three corners each with the part each belongs to */
interface Piece {
  v0: number
  v1: number
  n: number
  i: Uint16Array
  id: Uint8Array
}
/** him, as arrays: each corner's place, the way it faces, its place on the paint and the bones that move it; then room for where each lands in a frame */
export interface Mesh {
  n: number
  x: Float32Array
  y: Float32Array
  z: Float32Array
  nx: Float32Array
  ny: Float32Array
  nz: Float32Array
  u: Float32Array
  v: Float32Array
  b1: Uint8Array
  b2: Uint8Array
  w: Float32Array
  sx: Float32Array
  sy: Float32Array
  iw: Float32Array
  uw: Float32Array
  vw: Float32Array
  ss: Float32Array
  sf: Float32Array
  g: Piece[]
}

/** the bones that move a corner: one, another, and how much of it is the first's */
type Skin = [number, number, number]
interface Vert {
  p: Vec
  u: number
  v: number
  sk: Skin
  g: number
}
/** a sheet's end closed over: pushed out from its middle by so much, or brought to a point that's given */
type Cap = Vec | { at?: Vec; u?: number; v?: number }
interface Sheet {
  part: Part
  reg: Region
  skin: (p: Vec, i: number, j: number) => Skin
  uv?: (i: number, j: number, p: Vec) => number[]
  cap0?: Cap
  cap1?: Cap
  /** the way its faces look, when it's flat and has no middle to face away from */
  face?: Vec
  /** it's seen from inside */
  flip?: 1
}
interface Loft extends Sheet {
  nu: number
  nv: number
  /** 0: left open, not rolled into a tube */
  wrap?: 0
  at: (i: number, j: number) => Vec
}
interface Tube extends Sheet {
  n: number
  side: Vec
  st: [Vec, number, number][]
}
interface Limb extends Sheet {
  n: number
  sg: number
  z?: number
  T: number[][]
  e?: number | ((j: number) => number)
  bulge?: (a: number, y: number, j: number) => number
}

let M: Mesh | null = null
export function build(): Mesh {
  if (M) return M
  const verts: Vert[] = []
  const tris: [number, number, number, number, number][] = []
  const seams: [number, number][] = []
  let grp = 0
  const one = (b: number): Skin => [b, b, 1]
  const two = (a: number, b: number, w: number): Skin => (w > 0.995 ? [a, a, 1] : w < 0.005 ? [b, b, 1] : [a, b, w])
  // a sheet of points nu across by nv along, rolled into a tube unless wrap is 0: everything on him is made of these
  function loft(o: Loft) {
    const { nu, nv } = o
    const wrap = o.wrap !== 0
    const cols = nu + (wrap ? 1 : 0)
    const R = REG[o.reg]
    const v0 = verts.length
    const t0 = tris.length
    const id = PART.indexOf(o.part)
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < cols; i++) {
        const p = o.at(i % nu, j)
        const q = o.uv ? o.uv(i, j, p) : [i / max(1, cols - 1), nv > 1 ? j / (nv - 1) : 0.5]
        verts.push({ p, u: R[0] + clamp(q[0]) * R[2], v: R[1] + clamp(q[1]) * R[3], sk: o.skin(p, i % nu, j), g: grp })
      }
    const V = (i: number, j: number) => v0 + j * cols + i
    const D = (a: number, b: number) => hypot(verts[a].p[0] - verts[b].p[0], verts[a].p[1] - verts[b].p[1], verts[a].p[2] - verts[b].p[2])
    if (wrap) for (let j = 0; j < nv; j++) seams.push([V(0, j), V(nu, j)])
    for (let j = 0; j < nv - 1; j++)
      for (let i = 0; i < cols - 1; i++) {
        const a = V(i, j)
        const b = V(i + 1, j)
        const c = V(i + 1, j + 1)
        const d = V(i, j + 1)
        if (D(a, c) <= D(b, d)) tris.push([a, b, c, id, grp], [a, c, d, id, grp])
        else tris.push([a, b, d, id, grp], [b, c, d, id, grp])
      }
    const ends: [Cap | undefined, number][] = [
      [o.cap0, 0],
      [o.cap1, nv - 1],
    ]
    for (const [cap, j] of ends) {
      if (!cap) continue
      let c: Vec = [0, 0, 0]
      let cu = 0
      let cv = 0
      for (let i = 0; i < nu; i++) {
        const w = verts[V(i, j)]
        c = along(c, w.p, 1 / nu)
        cu += w.u / nu
        cv += w.v / nu
      }
      const own = Array.isArray(cap) ? undefined : cap
      if (Array.isArray(cap)) c = along(c, cap, 1)
      else if (cap.at) c = cap.at
      const ci = verts.length
      verts.push({ p: c, u: own?.u ?? cu, v: own?.v ?? cv, sk: verts[V(0, j)].sk, g: grp })
      for (let i = 0; i < cols - 1; i++) tris.push(j ? [ci, V(i, j), V(i + 1, j), id, grp] : [ci, V(i + 1, j), V(i, j), id, grp])
    }
    // every face turned outward: away from the middle of the piece, or the way it's told to face
    let mid: Vec = [0, 0, 0]
    let vol = 0
    const n = verts.length - v0
    for (let i = v0; i < verts.length; i++) mid = along(mid, verts[i].p, 1 / n)
    for (let t = t0; t < tris.length; t++) {
      const [a, b, c] = tris[t]
      const pa = verts[a].p
      const nrm = cross(sub(verts[b].p, pa), sub(verts[c].p, pa))
      vol += o.face ? dot(nrm, o.face) : dot(sub(pa, mid), nrm)
    }
    if (vol < 0 !== !!o.flip)
      for (let t = t0; t < tris.length; t++) {
        const q = tris[t][1]
        tris[t][1] = tris[t][2]
        tris[t][2] = q
      }
  }
  // a tube along a line: a ring of n points round each station [centre, half width along side, half depth]
  const tube = ({ n, side, st: S, ...sheet }: Tube) => {
    const a0 = S[0][0]
    const a1 = S[S.length - 1][0]
    const ax = unit(sub(a1, a0))
    const k = dot(side, ax)
    const s = unit([side[0] - k * ax[0], side[1] - k * ax[1], side[2] - k * ax[2]])
    const f = cross(s, ax)
    loft({
      ...sheet,
      nu: n,
      nv: S.length,
      at: (i, j) => {
        const [C, w, d] = S[j]
        const a = (i / n) * TAU
        const c = cos(a) * w
        const q = sin(a) * d
        return [C[0] + s[0] * c + f[0] * q, C[1] + s[1] * c + f[1] * q, C[2] + s[2] * c + f[2] * q]
      },
    })
  }
  // a limb: sections [height, centre out from the middle, half width, depth in front, depth behind] stacked, starting on the side toward the body
  const limb = ({ n, sg, z: z0 = 0, T, e, bulge, ...sheet }: Limb) => {
    const top = T[0][0]
    const bot = T[T.length - 1][0]
    loft({
      ...sheet,
      nu: n,
      nv: T.length,
      at: (i, j) => {
        const r = T[j]
        const a = -PI / 2 + (i * TAU) / n
        const [x, z] = sect(sg * a, r[2], r[3], r[4] ?? r[3], typeof e === 'function' ? e(j) : e || 2)
        const k = bulge ? bulge(a, r[0], j) : 1
        return [sg * r[1] + x * k, r[0], z0 + z * k]
      },
      uv: sheet.uv || ((i, j) => [i / n, (top - T[j][0]) / (top - bot)]),
    })
  }

  // --- the shirt: one skin from its hem to the neck, loose at the waist ---
  const TOR = [
    [0.962, 0.184, 0.12, 0.138, 2.3, 2.4, 0],
    [1, 0.174, 0.113, 0.127, 2.3, 2.4, 0.001],
    [1.05, 0.162, 0.105, 0.111, 2.3, 2.3, 0.003],
    [1.11, 0.158, 0.104, 0.104, 2.4, 2.4, 0.005],
    [1.18, 0.166, 0.112, 0.106, 2.5, 2.4, 0.008],
    [1.25, 0.176, 0.122, 0.112, 2.6, 2.5, 0.011],
    [1.31, 0.183, 0.132, 0.119, 2.7, 2.6, 0.013],
    [1.37, 0.184, 0.128, 0.123, 2.6, 2.6, 0.015],
    [1.42, 0.18, 0.116, 0.119, 2.5, 2.5, 0.016],
    [1.476, 0.178, 0.088, 0.1, 2, 2, 0.011],
    [1.511, 0.142, 0.078, 0.092, 2.2, 2.2, 0.016],
    [1.536, 0.097, 0.066, 0.08, 2, 2, 0.019],
    [1.554, 0.071, 0.06, 0.07, 2, 2, 0.02],
  ]
  const torso = (th: number, j: number): Vec => {
    const [y, w, f, b, nf, nb, zc] = TOR[j]
    const [x, z] = sect(th, w, f, b, nf, nb)
    const c = cos(th)
    const a = abs(atan2(sin(th), c))
    const k = 1 + (j < 2 ? (j ? 0.01 : 0.026) * sin(5 * th + 0.6) : 0) // the hem hangs in loose waves
    let dz = 0.008 * gs(y - 1.315, 0.06) * gs(a - 0.5, 0.33) - 0.004 * gs(y - 1.33, 0.08) * gs(a, 0.16) // the chest, and the line down its middle
    dz -= 0.007 * gs(y - 1.36, 0.07) * gs(a - (PI - 0.55), 0.35) // the shoulder blades
    dz += 0.004 * gs(y - 1.25, 0.2) * gs(a - PI, 0.14) // the furrow of the spine
    const dy = j > 10 ? -0.011 * (j - 10) * max(0, c) + 0.004 * max(0, -c) : 0 // the neck hole dips in front
    return [x * k, y + dy, zc + z * k + dz]
  }
  loft({
    part: 'shirt',
    reg: 'shirt',
    nu: 16,
    nv: TOR.length,
    at: (i, j) => torso(PI / 2 + (i * TAU) / 16, j),
    uv: (i, j) => [i / 16, (1.554 - TOR[j][0]) / 0.592],
    skin: (p) => two(B.chest, B.pel, smooth(1, 1.3, p[1])),
  })
  // the collar: a band standing round the neck hole
  const COL = [
    [0.011, -0.012],
    [0.008, 0.008],
    [-0.004, -0.004],
  ]
  loft({
    part: 'trim',
    reg: 'collar',
    nu: 12,
    nv: 3,
    at: (i, j) => {
      const th = PI / 2 + (i * TAU) / 12
      const p = torso(th, 12)
      const r = hypot(p[0], p[2] - 0.02) || 1
      const k = 1 + COL[j][0] / r
      return [p[0] * k, p[1] + COL[j][1], 0.02 + (p[2] - 0.02) * k]
    },
    skin: () => one(B.chest),
  })
  // --- the neck ---
  const NECK: [number, number, number, number, Skin][] = [
    [1.49, 0.07, 0.07, 0.016, one(B.chest)],
    [1.552, 0.0635, 0.065, 0.021, [B.neck, B.chest, 0.7]],
    [1.595, 0.059, 0.062, 0.026, one(B.neck)],
    [1.648, 0.057, 0.061, 0.031, one(B.head)],
  ]
  loft({
    part: 'skin',
    reg: 'neck',
    nu: 10,
    nv: 4,
    at: (i, j) => {
      const [y, rx, rz, zc] = NECK[j]
      const th = PI + (i * TAU) / 10
      return [rx * sin(th), y, zc + rz * cos(th)]
    },
    skin: (_p, _i, j) => NECK[j][4],
  })
  // --- the head: a skin drawn up over the sections, the nose, sockets, brow and cheekbones pushed into it ---
  loft({
    part: 'skin',
    reg: 'head',
    nu: 20,
    nv: HEAD.length,
    at: (i, j) => headPt(HA[i], HEAD[j][0]),
    uv: (i, j) => [i < 20 ? (HA[i] + PI) / TAU : 1, (1 - HEAD[j][0]) / 1.035],
    skin: () => one(B.head),
    cap1: { at: CROWN, v: REG.head[1] },
  })
  for (const sg of [1, -1]) {
    const arm = B.arm + (sg < 0 ? 3 : 0)
    const fore = arm + 1
    const hand = arm + 2
    const thigh = B.thigh + (sg < 0 ? 3 : 0)
    const shin = thigh + 1
    const foot = thigh + 2
    // --- a sleeve: a cap over the shoulder that stands off the arm at its cuff, and the dark inside of the cuff ---
    const SLV = [
      [1.478, 0.196, 0.034, 0.044, 0.75],
      [1.462, 0.198, 0.05, 0.056, 0.55],
      [1.438, 0.2, 0.058, 0.064, 0.35],
      [1.405, 0.2, 0.061, 0.067, 0.12],
      [1.36, 0.2, 0.06, 0.066, 0],
      [1.31, 0.199, 0.059, 0.065, 0],
      [1.255, 0.198, 0.058, 0.064, 0],
    ]
    limb({
      part: 'trim',
      reg: 'sleeve',
      n: 10,
      sg,
      z: ARMZ,
      T: SLV.map((r) => [r[0], r[1], r[2], r[3], r[3]]),
      skin: (_p, _i, j) => two(B.chest, arm, SLV[j][4]),
      cap0: [-sg * 0.018, 0.009, 0],
    })
    limb({
      part: 'trim',
      reg: 'inSleeve',
      n: 10,
      sg,
      z: ARMZ,
      T: [
        [1.255, 0.198, 0.058, 0.064],
        [1.268, 0.197, 0.05, 0.058],
      ],
      skin: () => one(arm),
      flip: 1,
    })
    // --- the arm, shoulder to wrist ---
    const ARM = [
      [1.33, SHX, 0.044, 0.05, 0.05],
      [1.285, SHX, 0.047, 0.055, 0.055],
      [1.225, SHX, 0.048, 0.056, 0.056],
      [1.158, SHX, 0.042, 0.045, 0.049],
      [1.118, SHX, 0.046, 0.05, 0.049],
      [1.07, SHX, 0.044, 0.049, 0.047],
      [1.01, SHX, 0.036, 0.042, 0.041],
      [0.95, SHX, 0.028, 0.035, 0.034],
      [WRI, SHX, 0.023, 0.031, 0.031],
    ]
    limb({ part: 'skin', reg: 'arm', n: 8, sg, z: ARMZ, T: ARM, skin: (p, _i, j) => (j === ARM.length - 1 ? [fore, hand, 0.5] : two(fore, arm, smooth(1.2, 1.11, p[1]))) })
    // --- the hand: a palm, the fingers curled in as one block, and a thumb ---
    const HND = [
      [0.008, 0.029, 0.021, 0, 0],
      [-0.024, 0.04, 0.02, 0.001, 0.003],
      [-0.056, 0.047, 0.019, 0.002, 0.004],
      [-0.092, 0.047, 0.017, 0.007, 0.003],
      [-0.122, 0.045, 0.015, 0.019, 0.001],
      [-0.145, 0.042, 0.0135, 0.036, -0.001],
      [-0.158, 0.037, 0.012, 0.053, -0.002],
    ]
    loft({
      part: 'skin',
      reg: 'hand',
      nu: 8,
      nv: 7,
      at: (i, j) => {
        const [dy, hw, ht, sh, zs] = HND[j]
        const a = (i / 8) * TAU
        return [sg * (SHX + ht * sp(sin(a), 0.7) - sh), WRI + dy, ARMZ + zs + hw * sp(cos(a), 0.7)]
      },
      uv: (i, j) => [i / 8, 0.06 + (j / 6) * 0.92],
      skin: (_p, _i, j) => (j ? one(hand) : [fore, hand, 0.5]),
      cap1: [-sg * 0.008, -0.004, 0],
    })
    // --- a leg of the shorts, loose over the thigh, and the dark up inside its hem ---
    const SHO = [
      [0.935, 0.076, 0.11, 0.106, 0.122, 0.8, 3.5],
      [0.865, 0.084, 0.106, 0.11, 0.13, 0.5, 3],
      [0.79, 0.094, 0.099, 0.106, 0.116, 0.18, 2.5],
      [0.71, 0.1, 0.094, 0.101, 0.106, 0, 2.2],
      [0.632, 0.102, 0.093, 0.099, 0.101, 0, 2.2],
    ]
    limb({
      part: 'shorts',
      reg: sg > 0 ? 'shortL' : 'shortR',
      n: 12,
      sg,
      T: SHO,
      e: (j) => SHO[j][6],
      bulge: (a, _y, j) => (j === 4 ? 1 + 0.022 * sin(4 * a + 1) : 1),
      skin: (_p, _i, j) => two(B.pel, thigh, SHO[j][5]),
    })
    limb({
      part: 'shorts',
      reg: 'inShorts',
      n: 12,
      sg,
      T: [SHO[4], [0.644, 0.097, 0.074, 0.08, 0.076]],
      e: 2.2,
      bulge: (a, _y, j) => (j ? 1 : 1 + 0.022 * sin(4 * a + 1)),
      skin: () => one(thigh),
      flip: 1,
    })
    // --- the thigh and the knee ---
    const THG = [
      [0.705, 0.097, 0.084, 0.09, 0.086],
      [0.64, 0.096, 0.079, 0.086, 0.081],
      [0.59, 0.095, 0.072, 0.08, 0.073],
      [0.548, 0.094, 0.065, 0.072, 0.066],
      [0.508, 0.0935, 0.061, 0.07, 0.062],
      [0.47, 0.093, 0.058, 0.063, 0.062],
      [0.435, 0.093, 0.056, 0.057, 0.065],
    ]
    limb({
      part: 'skin',
      reg: 'thigh',
      n: 12,
      sg,
      T: THG,
      bulge: (a, y) => 1 + 0.08 * gs(a + 0.6, 0.5) * gs(y - 0.57, 0.05) + 0.05 * gs(a - 0.9, 0.6) * gs(y - 0.62, 0.07),
      skin: (p) => two(shin, thigh, smooth(0.55, 0.455, p[1])),
    })
    // --- the sock over the calf, and its turned top ---
    const SOK = [
      [0.474, LEGX, 0.06, 0.063, 0.064],
      [0.435, LEGX, 0.06, 0.059, 0.07],
      [0.385, LEGX, 0.061, 0.057, 0.082],
      [0.335, LEGX, 0.062, 0.056, 0.086],
      [0.265, LEGX, 0.054, 0.052, 0.071],
      [0.17, LEGX, 0.043, 0.045, 0.049],
      [0.08, LEGX, 0.04, 0.044, 0.047],
    ]
    limb({
      part: 'socks',
      reg: 'sock',
      n: 10,
      sg,
      T: SOK,
      bulge: (a, y) => 1 + 0.07 * gs(abs(a + 2.35) > PI ? TAU - abs(a + 2.35) : a + 2.35, 0.6) * gs(y - 0.37, 0.07),
      skin: (p) => two(foot, shin, smooth(0.165, 0.085, p[1])),
    })
    limb({
      part: 'trim',
      reg: 'band',
      n: 10,
      sg,
      T: [
        [0.481, LEGX, 0.058, 0.06, 0.062],
        [0.478, LEGX, 0.067, 0.07, 0.072],
        [0.436, LEGX, 0.067, 0.066, 0.078],
      ],
      uv: (i, j) => [i / 10, [0, 0.15, 0.95][j]],
      skin: () => one(shin),
    })
    // --- the boot: heel to toe, flat underneath, square round the ankle where the sock goes in, with its studs ---
    const BOOT = [
      [-0.07, 0.016, 0.066, 0, 0.6, 0.9],
      [-0.056, 0.037, 0.1, 0, 0.45, 0.6],
      [-0.02, 0.047, 0.108, 0, 0.4, 0.45],
      [0.03, 0.048, 0.113, 0, 0.42, 0.5],
      [0.078, 0.05, 0.09, -0.0015, 0.7, 0.8],
      [0.126, 0.054, 0.068, -0.003, 0.8, 0.9],
      [0.172, 0.052, 0.054, -0.005, 0.8, 0.9],
      [0.212, 0.04, 0.045, -0.008, 0.8, 0.9],
      [0.234, 0.016, 0.032, -0.009, 0.8, 0.9],
    ]
    loft({
      part: 'boots',
      reg: 'boot',
      nu: 10,
      nv: 9,
      at: (i, j) => {
        const [z, wx, top, off, ex, ey] = BOOT[j]
        const a = -PI / 2 + (i / 10) * TAU
        const c = cos(a)
        const s = sin(a)
        const lo = j === 0 || j === 8 ? 0.011 : 0.006
        const yc = lo + min(0.018, (top - lo) * 0.5)
        return [sg * (LEGX + off + wx * sp(c, s < 0 ? 0.5 : ex)), s < 0 ? yc + (yc - lo) * sp(s, 0.5) : yc + (top - yc) * sp(s, ey), z]
      },
      uv: (i, j) => [i / 10, j / 8],
      skin: () => one(foot),
      cap0: [0, 0, -0.003],
      cap1: [0, 0, 0.004],
    })
    limb({
      part: 'boots',
      reg: 'boot',
      n: 10,
      sg,
      T: [
        [0.124, LEGX, 0.047, 0.05, 0.054],
        [0.098, LEGX, 0.048, 0.052, 0.056],
      ],
      uv: (_i, j) => [0.3, 0.16 + j * 0.06],
      skin: (p) => two(foot, shin, smooth(0.165, 0.085, p[1])),
    })
    for (const [x, z] of [
      [0.03, 0.14],
      [-0.031, 0.138],
      [0.023, -0.034],
      [-0.023, -0.034],
    ])
      tube({
        part: 'boots',
        reg: 'stud',
        n: 3,
        side: [1, 0, 0],
        st: [
          [[sg * (LEGX + x), 0.01, z], 0.009, 0.009],
          [[sg * (LEGX + x), 0.0004, z], 0.006, 0.006],
        ],
        skin: () => one(foot),
      })
  }
  // --- the shorts round the hips ---
  const PEL = [
    [1.046, 0.156, 0.098, 0.104, 2.2, 2.2],
    [1, 0.166, 0.106, 0.116, 2.3, 2.3],
    [0.955, 0.176, 0.11, 0.13, 2.4, 2.5],
    [0.918, 0.178, 0.1, 0.124, 2.5, 2.6],
    [0.885, 0.13, 0.06, 0.075, 2.2, 2.2],
  ]
  loft({
    part: 'shorts',
    reg: 'pelvis',
    nu: 16,
    nv: PEL.length,
    at: (i, j) => {
      const [y, w, f, b, nf, nb] = PEL[j]
      const [x, z] = sect(PI / 2 + (i * TAU) / 16, w, f, b, nf, nb)
      return [x, y, z]
    },
    uv: (i, j) => [i / 16, (1.046 - PEL[j][0]) / 0.161],
    skin: () => one(B.pel),
    cap1: [0, -0.006, 0],
  })

  // --- hair: a cap over the head with some body to it, and tufts standing off it as chunks ---
  const head1 = () => one(B.head)
  const outw = (p: Vec, d: number) => along(p, unit(sub(p, HC)), d)
  const rad = (d: number) => (d * PI) / 180
  const cap = (o: { low: number[][]; rows: number[][]; vol?: (a: number) => number; rel?: (i: number, j: number) => number; top: number }) =>
    loft({
      part: 'hair',
      reg: 'hair',
      nu: 20,
      nv: o.rows.length,
      at: (i, j) => {
        const a = abs(HA[i]) * (180 / PI)
        const lo = tab(o.low, a)
        const [s, d] = o.rows[j]
        return outw(headPt(HA[i], lo + (0.975 - lo) * s), d * (o.vol ? o.vol(a) : 1) + (o.rel && j > 1 ? o.rel(i, j) : 0))
      },
      uv: (i, j) => [i < 20 ? (HA[i] + PI) / TAU : 1, 1 - o.rows[j][0]],
      skin: head1,
      cap1: { at: along(CROWN, [0, 1, 0], o.top), v: REG.hair[1] },
    })
  // a tuft: a chunk from a place on the head (deg round, t up) along dir for len, w wide and d thick, bent by bend at its tip
  const tuft = (deg: number, t: number, dir: Vec, len: number, w: number, d: number, bend: Vec = [0, 0, 0]) => {
    const root = headPt(rad(deg), t)
    const n = unit(sub(root, HC))
    const dr = unit(dir)
    let sd = cross(dr, n)
    if (hypot(sd[0], sd[1], sd[2]) < 0.2) sd = cross(dr, [0, 0, 1])
    sd = unit(sd)
    const up = cross(sd, dr)
    const at = (q: number) => along(along(root, dr, len * q), bend, q * q)
    const S = [
      [-0.2, 0.9],
      [0.3, 1],
      [0.72, 0.52],
    ]
    loft({
      part: 'hair',
      reg: 'tuft',
      nu: 4,
      nv: 3,
      at: (i, j) => {
        const [q, k] = S[j]
        const c = at(q)
        return along(along(c, sd, [1, 0, -1, 0][i] * w * k), up, [0, 1, 0, -1][i] * d * k)
      },
      skin: head1,
      cap1: { at: at(1), v: REG.tuft[1] + REG.tuft[3] },
    })
  }
  const sn = (d: number) => sin(rad(d))
  const cs = (d: number) => cos(rad(d))
  // Short: cropped at the sides, fuller on top, the front pushed up and across
  grp = 1
  cap({
    low: LOW,
    rows: [
      [0, -0.004],
      [0.05, 0.008],
      [0.36, 0.015],
      [0.7, 0.019],
      [0.93, 0.018],
    ],
    vol: (a) => (a < 60 ? 1.1 : a < 115 ? 0.72 : 0.9),
    rel: (i) => (i % 2 ? 0.005 : -0.002),
    top: 0.02,
  })
  for (const [d, len] of [
    [-36, 0.046],
    [-12, 0.056],
    [12, 0.06],
    [36, 0.05],
  ])
    tuft(d, 0.86, [sn(d) * 0.4 + 0.28, 0.78, cs(d) * 0.5], len, 0.03, 0.017, [0.008, 0.004, -0.006])
  for (const [d, len] of [
    [-62, 0.04],
    [-22, 0.05],
    [24, 0.05],
    [64, 0.04],
  ])
    tuft(d, 0.95, [sn(d) * 0.4 + 0.3, 0.7, cs(d) * 0.2 - 0.1], len, 0.03, 0.016, [0.006, 0, -0.006])
  // Long: parted in the middle, over the ears, and down to the shoulders as one thick curtain round the back
  grp = 2
  cap({
    low: [
      [0, 0.8],
      [12, 0.77],
      [24, 0.72],
      [36, 0.64],
      [50, 0.54],
      [65, 0.44],
      [84, 0.34],
      [105, 0.26],
      [130, 0.2],
      [180, 0.18],
    ],
    rows: [
      [0, -0.004],
      [0.05, 0.01],
      [0.36, 0.018],
      [0.7, 0.02],
      [0.93, 0.019],
    ],
    rel: (i) => (i % 2 ? 0.003 : -0.001),
    top: 0.019,
  })
  {
    const CA = [78, 98, 119, 140, 160, 180, 200, 220, 241, 262, 282]
    const YS = [0, 1.63, 1.565, 0]
    const OUT = [
      [0.013, 0.021, 0.023, 0.027],
      [-0.004, 0.004, 0.006, 0.021],
    ]
    const BK = [0, 0, 0.012, 0.024]
    loft({
      part: 'hair',
      reg: 'tuft',
      nu: 22,
      nv: 4,
      at: (i, j) => {
        const inn = i > 10 ? 1 : 0
        const k = inn ? 21 - i : i
        const a = rad(CA[k] > 180 ? CA[k] - 360 : CA[k])
        const b0 = headPt(a, 0.4)
        const r = unit([b0[0], 0, b0[2] - HZ])
        const back = max(0, -cos(a))
        const o = OUT[inn][j]
        const y = j === 0 ? b0[1] : j === 3 ? 1.505 + 0.03 * sin(a) * sin(a) + (k % 2 ? 0.014 : 0) + inn * 0.002 : YS[j]
        const q = o + (!inn && j && k % 2 ? 0.006 : 0)
        return [b0[0] + r[0] * q, y, b0[2] + r[2] * q - BK[j] * back]
      },
      uv: (_i, j) => [0.5, [0.1, 0.4, 0.7, 0.95][j]],
      skin: head1,
    })
  }
  // Mohawk: one crest over the top from the forehead to the nape, cut in teeth (the sides are shaved, and that is in the paint)
  grp = 3
  {
    const PTH = [
      [0, 0.79],
      [0, 0.86],
      [0, 0.93],
      [0, 0.985],
      [180, 0.985],
      [180, 0.93],
      [180, 0.86],
      [180, 0.78],
      [180, 0.68],
      [180, 0.56],
      [180, 0.44],
    ]
    const HGT = [0.012, 0.062, 0.048, 0.082, 0.058, 0.084, 0.056, 0.076, 0.048, 0.058, 0.01]
    loft({
      part: 'hair',
      reg: 'tuft',
      nu: 4,
      nv: PTH.length,
      at: (i, j) => {
        const p = headPt(rad(PTH[j][0]), PTH[j][1])
        const n = unit(sub(p, HC))
        const h = HGT[j]
        return i === 1 ? along(along(p, n, h), [0, 0, -1], h * 0.3) : i === 3 ? along(p, n, -0.012) : along(along(p, [1, 0, 0], i ? -0.021 : 0.021), n, -0.004)
      },
      uv: (i) => [0.5, i === 1 ? 0.9 : 0.12],
      skin: head1,
    })
  }
  // Spiky: big chunks swept up and back off the front, the way the wind would leave them
  grp = 4
  cap({
    low: LOW,
    rows: [
      [0, -0.004],
      [0.05, 0.008],
      [0.4, 0.014],
      [0.8, 0.016],
    ],
    top: 0.014,
  })
  const SPIKES: [number, number, Vec, number][] = [
    [0, 0.84, [0.06, 1, -0.12], 0.105],
    [-33, 0.84, [-0.36, 0.9, -0.2], 0.095],
    [33, 0.84, [0.42, 0.9, -0.2], 0.095],
    [-72, 0.82, [-0.45, 0.75, -0.5], 0.09],
    [72, 0.82, [0.45, 0.75, -0.5], 0.09],
    [0, 0.985, [-0.12, 0.9, -0.5], 0.115],
    [-118, 0.9, [-0.5, 0.62, -0.68], 0.105],
    [118, 0.9, [0.52, 0.66, -0.66], 0.105],
    [180, 0.93, [0.06, 0.55, -0.9], 0.115],
    [180, 0.72, [0, 0.42, -0.9], 0.085],
    [-142, 0.62, [-0.45, 0.26, -0.85], 0.07],
    [142, 0.62, [0.45, 0.26, -0.85], 0.07],
  ]
  for (const [d, t, dir, len] of SPIKES) tuft(d, t, dir, len, 0.037, 0.026, [0, -0.008, -0.012])
  // dark glasses: two panes that wrap round a little, the bridge between, and an arm back to each ear
  grp = 5
  const gz = (x: number) => HZ + 0.106 * HK - 5 * x * x
  const gy = CHIN + 0.515 * HH
  for (const sg of [1, -1]) {
    const R = [
      [0.008, 0.015],
      [0.036, 0.02],
      [0.066, 0.014],
      [0.069, -0.006],
      [0.05, -0.021],
      [0.017, -0.019],
    ]
    loft({
      part: 'skin',
      reg: 'shade',
      nu: 6,
      nv: 1,
      at: (i) => [sg * R[i][0], gy + R[i][1], gz(R[i][0])],
      uv: (i) => [0.5 + 0.45 * cos((i / 6) * TAU), 0.5 + 0.45 * sin((i / 6) * TAU)],
      skin: head1,
      cap0: { at: [sg * 0.038, gy, gz(0.038) + 0.002], u: REG.shade[0] + 6, v: REG.shade[1] + 6 },
      face: [0, 0, 1],
    })
    loft({
      part: 'skin',
      reg: 'shade',
      nu: 2,
      nv: 2,
      wrap: 0,
      at: (i, j) => [sg * (i ? 0.09 * HK : 0.067), gy + (j ? 0.003 : 0.012), i ? HZ - 0.006 : gz(0.067)],
      uv: () => [0.1, 0.9],
      skin: head1,
      face: [sg, 0, 0.2],
    })
  }
  loft({
    part: 'skin',
    reg: 'shade',
    nu: 2,
    nv: 2,
    wrap: 0,
    at: (i, j) => [i ? 0.009 : -0.009, gy + (j ? 0.004 : 0.012), gz(0.008) + 0.001],
    uv: () => [0.1, 0.9],
    skin: head1,
    face: [0, 0, 1],
  })
  // the ears: left off under long hair, which covers them
  grp = 6
  for (const sg of [1, -1]) {
    const y = CHIN + 0.46 * HH
    tube({
      part: 'skin',
      reg: 'ear',
      n: 6,
      side: [0, 1, 0],
      st: [
        [[sg * 0.078, y, HZ - 0.008], 0.026, 0.012],
        [[sg * 0.091, y + 0.002, HZ - 0.02], 0.029, 0.013],
        [[sg * 0.095, y + 0.002, HZ - 0.028], 0.021, 0.008],
      ],
      skin: head1,
      cap1: [sg * 0.002, 0, -0.001],
    })
  }
  // the thumbs: left off when he's drawn so small that one would be a stray dot beside the hand
  grp = 7
  for (const sg of [1, -1]) {
    const hand = B.hand + (sg < 0 ? 3 : 0)
    tube({
      part: 'skin',
      reg: 'hand',
      n: 5,
      side: [1, 0, 0],
      st: [
        [[sg * (SHX - 0.004), WRI - 0.03, ARMZ + 0.036], 0.015, 0.014],
        [[sg * (SHX - 0.012), WRI - 0.062, ARMZ + 0.056], 0.013, 0.012],
        [[sg * (SHX - 0.022), WRI - 0.09, ARMZ + 0.06], 0.0105, 0.0095],
      ],
      uv: (i) => [0.02 + 0.03 * i, 0.03],
      skin: () => one(hand),
      cap1: [-sg * 0.004, -0.008, 0.002],
    })
  }

  // corners: each takes the lie of the faces that meet at it, so light runs smoothly over a piece
  const N: Vec[] = verts.map(() => [0, 0, 0])
  for (const [a, b, c] of tris) {
    const n = cross(sub(verts[b].p, verts[a].p), sub(verts[c].p, verts[a].p))
    for (const i of [a, b, c]) {
      N[i][0] += n[0]
      N[i][1] += n[1]
      N[i][2] += n[2]
    }
  }
  for (const [a, b] of seams) {
    const s: Vec = [N[a][0] + N[b][0], N[a][1] + N[b][1], N[a][2] + N[b][2]]
    N[a] = s
    N[b] = [s[0], s[1], s[2]]
  }
  const n = verts.length
  const f32 = () => new Float32Array(n)
  const m: Mesh = {
    n,
    x: f32(),
    y: f32(),
    z: f32(),
    nx: f32(),
    ny: f32(),
    nz: f32(),
    u: f32(),
    v: f32(),
    b1: new Uint8Array(n),
    b2: new Uint8Array(n),
    w: f32(),
    sx: f32(),
    sy: f32(),
    iw: f32(),
    uw: f32(),
    vw: f32(),
    ss: f32(),
    sf: f32(),
    g: [],
  }
  verts.forEach((q, i) => {
    const nn = unit(N[i])
    m.x[i] = q.p[0]
    m.y[i] = q.p[1]
    m.z[i] = q.p[2]
    m.nx[i] = nn[0]
    m.ny[i] = nn[1]
    m.nz[i] = nn[2]
    m.u[i] = q.u
    m.v[i] = q.v
    m.b1[i] = q.sk[0]
    m.b2[i] = q.sk[1]
    m.w[i] = q.sk[2]
  })
  for (let k = 0; k <= 7; k++) {
    const T = tris.filter((t) => t[4] === k)
    const vs = verts.map((q, i) => (q.g === k ? i : -1)).filter((i) => i >= 0)
    m.g.push({ v0: vs[0], v1: vs[vs.length - 1] + 1, n: T.length, i: Uint16Array.from(T.flatMap((t) => [t[0], t[1], t[2]])), id: Uint8Array.from(T.map((t) => t[3])) })
  }
  return (M = m)
}

// which pieces each way of cutting his hair draws on top of the body: 6 is the ears
const STYLE: Record<Kit['style'], number[]> = { short: [1, 6], long: [2], mohawk: [3, 6], shaved: [6], spiky: [4, 6] }
const SHADES = 5
const THUMBS = 7
/** the pieces of him that are drawn: the body, his hair, the glasses when he wears them, and his thumbs unless he's drawn very small (sc is dots to the metre) */
export const pieces = (hair: Kit['style'], shades: boolean, sc: number) => [0, ...STYLE[hair], ...(shades ? [SHADES] : []), ...(sc >= 60 ? [THUMBS] : [])]
