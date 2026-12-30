// The player: a few thousand triangles over a skeleton, walked on the spot and drawn the way a console of the mid
// 2000s drew one: lit at his corners, his face and kit painted on, and every edge left hard. He's built in
// figure-model.ts and painted in figure-paint.ts; here he's posed, turned to the camera and put on a canvas dot by dot.
import type { Kit } from '../../data/types'
import { TAU, pixels, type Vec } from './engine'
import { ANK, B, LEGX, NB, O, PART, SHI, THI, along, build, cross, pieces, sub, unit, type Part } from './figure-model'
import { texOf, type FigKit } from './figure-paint'

export type { Part } from './figure-model'
export type { FigKit } from './figure-paint'

const { sin, cos, max, min, floor, ceil, hypot, pow, abs, sqrt, round } = Math

// the camera: tipped down a little, this far off and this high; then how much light there is everywhere, from the lamp, and from the fog
const PIT = 0.2
const DIST = 6.5
const EYE = 1.0
const AMB = 0.56
const DIF = 0.56
const FILL = 0.3
// the lamp in front and above, and the glow of the fog from behind
const LA = unit([-0.5, 0.62, 0.78])
const LB = unit([0.85, 0.15, -0.35])

// ---------- the walk ----------
// how far a stride takes him, in metres; then how much of it a foot is on the ground for, and the heel and the ball of the foot it turns over
const STRIDE = 1.12
const ST = 0.62
const HS = 0.1
const HO = 0.38
const HEEL = 0.06
const BALL = 0.138
const LMAX = 0.8537
/** a turn, as nine numbers row by row */
type M3 = number[]
const RX = (a: number): M3 => {
  const c = cos(a)
  const s = sin(a)
  return [1, 0, 0, 0, c, s, 0, -s, c]
}
const RY = (a: number): M3 => {
  const c = cos(a)
  const s = sin(a)
  return [c, 0, s, 0, 1, 0, -s, 0, c]
}
const RZ = (a: number): M3 => {
  const c = cos(a)
  const s = sin(a)
  return [c, -s, 0, s, c, 0, 0, 0, 1]
}
const mm = (A: M3, Bm: M3): M3 => [
  A[0] * Bm[0] + A[1] * Bm[3] + A[2] * Bm[6],
  A[0] * Bm[1] + A[1] * Bm[4] + A[2] * Bm[7],
  A[0] * Bm[2] + A[1] * Bm[5] + A[2] * Bm[8],
  A[3] * Bm[0] + A[4] * Bm[3] + A[5] * Bm[6],
  A[3] * Bm[1] + A[4] * Bm[4] + A[5] * Bm[7],
  A[3] * Bm[2] + A[4] * Bm[5] + A[5] * Bm[8],
  A[6] * Bm[0] + A[7] * Bm[3] + A[8] * Bm[6],
  A[6] * Bm[1] + A[7] * Bm[4] + A[8] * Bm[7],
  A[6] * Bm[2] + A[7] * Bm[5] + A[8] * Bm[8],
]
const mv = (A: M3, v: Vec): Vec => [A[0] * v[0] + A[1] * v[1] + A[2] * v[2], A[3] * v[0] + A[4] * v[1] + A[5] * v[2], A[6] * v[0] + A[7] * v[1] + A[8] * v[2]]
const cols = (X: Vec, Y: Vec, Z: Vec): M3 => [X[0], Y[0], Z[0], X[1], Y[1], Z[1], X[2], Y[2], Z[2]]
const ease = (t: number) => t * t * (3 - 2 * t)
const herm = (p0: number, m0: number, p1: number, m1: number, u: number) => {
  const u2 = u * u
  const u3 = u2 * u
  return (2 * u3 - 3 * u2 + 1) * p0 + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * p1 + (u3 - u2) * m1
}
const smin = (a: number, b: number, k: number) => {
  const h = k > 0 ? max(k - abs(a - b), 0) / k : 0
  return min(a, b) - h * h * k * 0.25
}
// a foot c of the way through its stride (0 is the heel landing): how high its ankle is, how far forward, and how the foot is tipped.
// On the ground it goes back at one speed, turning over its heel as it lands and over the ball of the foot as it leaves
function footAt(c: number, S: number, amp: number): Vec {
  const A = (ST / 2 - c) * S
  const PH = 0.28 * amp
  const PT = 0.92 * amp
  if (c < HS) {
    const p = PH * (1 - ease(c / HS))
    return [ANK * cos(p) + HEEL * sin(p), A - HEEL - ANK * sin(p) + HEEL * cos(p), p]
  }
  if (c < HO) return [ANK, A, 0]
  if (c < ST) {
    const p = -PT * pow((c - HO) / (ST - HO), 1.6)
    return [ANK * cos(p) - BALL * sin(p), A + BALL - ANK * sin(p) - BALL * cos(p), p]
  }
  const u = (c - ST) / (1 - ST)
  const a0 = footAt(ST - 1e-6, S, amp)
  const a1 = footAt(0, S, amp)
  const m = -S * (1 - ST)
  const um = 0.36
  const top = ANK + 0.15 * amp
  return [
    u < um ? herm(a0[0], 0.06 * amp, top, 0, u / um) : herm(top, 0, a1[0], -0.05 * amp, (u - um) / (1 - um)),
    herm(a0[1], m, a1[1], m, u),
    u < 0.75 ? -PT + (PT + 0.34 * amp) * ease(u / 0.75) : 0.34 * amp + (PH - 0.34 * amp) * ((u - 0.75) / 0.25),
  ]
}
// every bone as the camera sees it: three rows of four numbers each
const MB = new Float64Array(NB * 12)
let foot = 1
let footZ = 0
// where every bone is at one moment of the walk, as seen from the camera: ph is how far through a stride, amp 0 stands him still
function pose(ph: number, amp: number, yaw: number) {
  const c = ph / TAU - floor(ph / TAU)
  const S = STRIDE * amp
  const a = TAU * c
  const cs = cos(a) * amp
  const sn = sin(a) * amp
  const cw = cos(yaw)
  const sw = sin(yaw)
  const cp = cos(PIT)
  const spt = sin(PIT)
  const VR: M3 = [cw, 0, sw, sw * spt, cp, -cw * spt, -sw * cp, spt, cw * cp]
  const VT: Vec = [0, -EYE * cp, -EYE * spt]
  const put = (b: number, R: M3, p: Vec) => {
    const o = O[b]
    const t: Vec = [p[0] - (R[0] * o[0] + R[1] * o[1] + R[2] * o[2]), p[1] - (R[3] * o[0] + R[4] * o[1] + R[5] * o[2]), p[2] - (R[6] * o[0] + R[7] * o[1] + R[8] * o[2])]
    const A = mm(VR, R)
    const q = mv(VR, t)
    const m = b * 12
    for (let r = 0; r < 3; r++) {
      MB[m + r * 4] = A[r * 3]
      MB[m + r * 4 + 1] = A[r * 3 + 1]
      MB[m + r * 4 + 2] = A[r * 3 + 2]
      MB[m + r * 4 + 3] = q[r] + VT[r]
    }
  }
  const from = (b: number, R: M3, p: Vec, k: number) => along(p, mv(R, sub(O[k], O[b])), 1) // where bone k hangs off bone b
  // the hips turn with the leading leg, drop a little on the side that's swinging, and lean over the one that's standing
  const Rp = mm(RY(-0.1 * cs), RZ(0.05 * sn))
  const px = 0.014 * sn
  const fx = 0.1 - 0.028 * amp
  const F = [footAt(c, S, amp), footAt((c + 0.5) % 1, S, amp)]
  const hip: Vec[] = []
  const T: Vec[] = []
  let h = 9
  for (let k = 0; k < 2; k++) {
    const sg = k ? -1 : 1
    const o = mv(Rp, [sg * LEGX, 0, 0])
    const t: Vec = [sg * fx, F[k][0], F[k][1]]
    const dx = px + o[0] - t[0]
    const dz = o[2] - t[2]
    h = smin(h, t[1] + sqrt(max(0.04, LMAX * LMAX - dx * dx - dz * dz)) - o[1], 0.03 * min(1, 2 * amp))
    hip.push(o)
    T.push(t)
  }
  h = smin(h, ANK + LMAX - 0.012 * amp, 0.02 * min(1, 2 * amp)) // as high as the shorter leg lets them be
  const P: Vec = [px, h, 0]
  put(B.pel, Rp, P)
  for (let k = 0; k < 2; k++) {
    const sg = k ? -1 : 1
    const Hp = along(P, hip[k], 1)
    const d = sub(T[k], Hp)
    const len = min(hypot(d[0], d[1], d[2]), THI + SHI - 1e-4)
    const dn = unit(d)
    const tw = sg * 0.13 - 0.06 * cs
    const Fw: Vec = [sin(tw), 0, cos(tw)]
    const Xl = unit(cross(Fw, dn))
    const Pf = cross(dn, Xl)
    const ca = (THI * THI + len * len - SHI * SHI) / (2 * THI * len)
    const sa = sqrt(max(0, 1 - ca * ca))
    const Kn: Vec = [Hp[0] + THI * (ca * dn[0] + sa * Pf[0]), Hp[1] + THI * (ca * dn[1] + sa * Pf[1]), Hp[2] + THI * (ca * dn[2] + sa * Pf[2])]
    const An = along(Hp, dn, len)
    const Yt = unit(sub(Hp, Kn))
    const Ys = unit(sub(Kn, An))
    const b = B.thigh + k * 3
    const p = F[k][2]
    const Zf: Vec = [Fw[0] * cos(p), sin(p), Fw[2] * cos(p)]
    const Xf: Vec = [Fw[2], 0, -Fw[0]]
    put(b, cols(Xl, Yt, cross(Xl, Yt)), Hp)
    put(b + 1, cols(Xl, Ys, cross(Xl, Ys)), Kn)
    put(b + 2, cols(Xf, cross(Zf, Xf), Zf), An)
  }
  // the chest turns against the hips and leans into the walk; the head stays facing where he's going
  const lean = 0.03 + 0.035 * amp
  const Rc = mm(RY(0.13 * cs), mm(RZ(-0.03 * sn), RX(-lean)))
  const Pc = from(B.pel, Rp, P, B.chest)
  put(B.chest, Rc, Pc)
  const Rn = mm(RY(0.08 * cs), RX(-lean * 0.5))
  const Pn = from(B.chest, Rc, Pc, B.neck)
  const Rh = mm(RY(0.035 * cs), RX(0.02 * amp * cos(2 * a)))
  const Ph = from(B.neck, Rn, Pn, B.head)
  put(B.neck, Rn, Pn)
  put(B.head, Rh, Ph)
  // each arm swings against the leg on its own side, its elbow bending as it comes forward
  for (let k = 0; k < 2; k++) {
    const sg = k ? -1 : 1
    const b = B.arm + k * 3
    const ca = -sg * cs
    const swing = (ca > 0 ? 0.33 : 0.25) * ca + 0.02
    const flex = 0.2 + 0.07 * amp + 0.27 * max(0, ca)
    const Ra = mm(Rc, mm(RX(swing + lean), mm(RZ(sg * (0.19 - 0.03 * amp)), RY(-sg * 0.38))))
    const Pa = from(B.chest, Rc, Pc, b)
    const Rf = mm(Ra, mm(RZ(-sg * 0.06), RX(flex)))
    const Pf2 = from(b, Ra, Pa, b + 1)
    const Rhd = mm(Rf, RX(0.08 + 0.05 * amp))
    const Phd = from(b + 1, Rf, Pf2, b + 2)
    put(b, Ra, Pa)
    put(b + 1, Rf, Pf2)
    put(b + 2, Rhd, Phd)
  }
  foot = c < 0.5 ? 1 : -1
  footZ = (ST / 2 - (c < 0.5 ? c : c - 0.5)) * S
}

// ---------- drawing ----------
/** a canvas he's drawn on: W by H dots, each tx layout pixels across, with what's nearest at each dot and which part of him it is */
export interface Stage {
  g: CanvasRenderingContext2D
  img: ImageData
  W: number
  H: number
  tx: number
  c32: Uint32Array
  zb: Float32Array
  ids: Uint8Array
  /** dots to a metre of him */
  sc: number
  /** dots left under his feet */
  pad: number
  /** how fine his paint is */
  ts: number
}

export interface Look {
  kit: FigKit
  /** how far through a stride he is, in radians */
  phase?: number
  /** 0 standing to 1 walking */
  amp?: number
  yaw?: number
  /** the fog's colour, on the side of him away from the lamp */
  tint?: Vec
  /** a part of him lit up for a moment, k of the way to white */
  hl?: { part: Part | 'all'; k: number } | null
}

/** Draws him. Says which foot is on the ground (1 his left, -1 his right) and how far forward of him it is, in metres. */
export function draw(st: Stage, o: Look): [number, number] {
  const m = build()
  const { W, H, c32, zb, ids } = st
  const kit = o.kit
  const tex = texOf(kit, st.ts)
  const px = tex.px
  const TW = tex.TW
  const us = tex.sx
  const vs = tex.sy
  c32.fill(0)
  zb.fill(0)
  ids.fill(0)
  pose(o.phase || 0, o.amp ?? 1, o.yaw || 0)
  const sc = st.sc
  const cx = W / 2
  const base = H - st.pad
  const EC = EYE * cos(PIT)
  const tint = o.tint || [110, 235, 160]
  const tr = tint[0]
  const tg = tint[1]
  const tb = tint[2]
  const { x: BX, y: BY, z: BZ, nx: NX, ny: NY, nz: NZ, u: TU, v: TV, b1: B1, b2: B2, w: BW, sx: SX, sy: SY, iw: IW, uw: UW, vw: VW, ss: SS, sf: SF } = m
  // drawn very small, he's a fifth of a dot stouter all round, so a hand doesn't break up into loose dots
  // (at full size it's a millionth of a millimetre and not nought, so the engine never has to learn this line twice)
  const fat = sc < 64 ? (0.18 * min(1, (64 - sc) / 30)) / sc : 1e-9
  for (const gi of pieces(kit.hair, kit.shades, sc)) {
    const G = m.g[gi]
    // every corner: moved by its bone (or between two), turned to the camera, lit, and put on the picture
    for (let i = G.v0; i < G.v1; i++) {
      const x = BX[i]
      const y = BY[i]
      const z = BZ[i]
      const nx = NX[i]
      const ny = NY[i]
      const nz = NZ[i]
      const w = BW[i]
      let b = B1[i] * 12
      let X = MB[b] * x + MB[b + 1] * y + MB[b + 2] * z + MB[b + 3]
      let Y = MB[b + 4] * x + MB[b + 5] * y + MB[b + 6] * z + MB[b + 7]
      let Z = MB[b + 8] * x + MB[b + 9] * y + MB[b + 10] * z + MB[b + 11]
      let ax = MB[b] * nx + MB[b + 1] * ny + MB[b + 2] * nz
      let ay = MB[b + 4] * nx + MB[b + 5] * ny + MB[b + 6] * nz
      let az = MB[b + 8] * nx + MB[b + 9] * ny + MB[b + 10] * nz
      if (w < 1) {
        b = B2[i] * 12
        const v = 1 - w
        X = X * w + (MB[b] * x + MB[b + 1] * y + MB[b + 2] * z + MB[b + 3]) * v
        Y = Y * w + (MB[b + 4] * x + MB[b + 5] * y + MB[b + 6] * z + MB[b + 7]) * v
        Z = Z * w + (MB[b + 8] * x + MB[b + 9] * y + MB[b + 10] * z + MB[b + 11]) * v
        ax = ax * w + (MB[b] * nx + MB[b + 1] * ny + MB[b + 2] * nz) * v
        ay = ay * w + (MB[b + 4] * nx + MB[b + 5] * ny + MB[b + 6] * nz) * v
        az = az * w + (MB[b + 8] * nx + MB[b + 9] * ny + MB[b + 10] * nz) * v
        const l = 1 / (sqrt(ax * ax + ay * ay + az * az) || 1)
        ax *= l
        ay *= l
        az *= l
      }
      X += ax * fat
      Y += ay * fat
      Z += az * fat
      const iw = 1 / (DIST - Z)
      const k = DIST * iw
      const d = ax * LA[0] + ay * LA[1] + az * LA[2]
      const e = ax * LB[0] + ay * LB[1] + az * LB[2]
      SX[i] = cx + X * sc * k
      SY[i] = base - (EC + Y * k) * sc
      IW[i] = iw
      UW[i] = TU[i] * us * iw
      VW[i] = TV[i] * vs * iw
      SS[i] = AMB + DIF * (d > 0 ? d : 0)
      SF[i] = e > 0 ? e * FILL : 0
    }
    // every face that looks at the camera: nearest wins, and a dot is either his or it isn't
    const I = G.i
    const ID = G.id
    for (let t = 0, n = G.n; t < n; t++) {
      const a = I[t * 3]
      const b = I[t * 3 + 2]
      const c = I[t * 3 + 1]
      const x0 = SX[a]
      const y0 = SY[a]
      const x1 = SX[b]
      const y1 = SY[b]
      const x2 = SX[c]
      const y2 = SY[c]
      const area = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0)
      if (area <= 0) continue
      let xa = ceil((x0 < x1 ? (x0 < x2 ? x0 : x2) : x1 < x2 ? x1 : x2) - 0.5) | 0
      let xb = floor((x0 > x1 ? (x0 > x2 ? x0 : x2) : x1 > x2 ? x1 : x2) - 0.5) | 0
      let ya = ceil((y0 < y1 ? (y0 < y2 ? y0 : y2) : y1 < y2 ? y1 : y2) - 0.5) | 0
      let yb = floor((y0 > y1 ? (y0 > y2 ? y0 : y2) : y1 > y2 ? y1 : y2) - 0.5) | 0
      if (xa < 0) xa = 0
      if (ya < 0) ya = 0
      if (xb >= W) xb = W - 1
      if (yb >= H) yb = H - 1
      if (xa > xb || ya > yb) continue
      const inv = 1 / area
      const pxx = xa + 0.5
      const pyy = ya + 0.5
      const e0x = y1 - y2
      const e0y = x2 - x1
      const e1x = y2 - y0
      const e1y = x0 - x2
      const e2x = y0 - y1
      const e2y = x1 - x0
      let w0r = (x2 - x1) * (pyy - y1) - (y2 - y1) * (pxx - x1)
      let w1r = (x0 - x2) * (pyy - y2) - (y0 - y2) * (pxx - x2)
      let w2r = area - w0r - w1r
      const q0 = IW[a]
      const q1 = IW[b]
      const q2 = IW[c]
      const u0 = UW[a]
      const u1 = UW[b]
      const u2 = UW[c]
      const v0 = VW[a]
      const v1 = VW[b]
      const v2 = VW[c]
      const s0 = SS[a]
      const s1 = SS[b]
      const s2 = SS[c]
      const f0 = SF[a]
      const f1 = SF[b]
      const f2 = SF[c]
      const dqx = (q0 * e0x + q1 * e1x + q2 * e2x) * inv
      const dqy = (q0 * e0y + q1 * e1y + q2 * e2y) * inv
      const dux = (u0 * e0x + u1 * e1x + u2 * e2x) * inv
      const duy = (u0 * e0y + u1 * e1y + u2 * e2y) * inv
      const dvx = (v0 * e0x + v1 * e1x + v2 * e2x) * inv
      const dvy = (v0 * e0y + v1 * e1y + v2 * e2y) * inv
      const dsx = (s0 * e0x + s1 * e1x + s2 * e2x) * inv
      const dsy = (s0 * e0y + s1 * e1y + s2 * e2y) * inv
      const dfx = (f0 * e0x + f1 * e1x + f2 * e2x) * inv
      const dfy = (f0 * e0y + f1 * e1y + f2 * e2y) * inv
      let qr = (q0 * w0r + q1 * w1r + q2 * w2r) * inv
      let ur = (u0 * w0r + u1 * w1r + u2 * w2r) * inv
      let vr = (v0 * w0r + v1 * w1r + v2 * w2r) * inv
      let sr = (s0 * w0r + s1 * w1r + s2 * w2r) * inv
      let fr = (f0 * w0r + f1 * w1r + f2 * w2r) * inv
      const id = ID[t]
      for (let y = ya; y <= yb; y++) {
        let w0 = w0r
        let w1 = w1r
        let w2 = w2r
        let q = qr
        let u = ur
        let v = vr
        let s = sr
        let f = fr
        for (let x = xa, i = y * W + xa; x <= xb; x++, i++) {
          if (w0 >= 0 && w1 >= 0 && w2 >= 0 && q > zb[i]) {
            zb[i] = q
            const zz = 1 / q
            const col = px[((v * zz) | 0) * TW + ((u * zz) | 0)]
            const r = (col & 255) * s + tr * f
            const gg = ((col >> 8) & 255) * s + tg * f
            const bl = ((col >> 16) & 255) * s + tb * f
            c32[i] = 0xff000000 | ((bl > 255 ? 255 : bl) << 16) | ((gg > 255 ? 255 : gg) << 8) | (r > 255 ? 255 : r)
            const al = col >>> 24
            ids[i] = al === 254 ? 1 : al === 253 ? 4 : id
          }
          w0 += e0x
          w1 += e1x
          w2 += e2x
          q += dqx
          u += dux
          v += dvx
          s += dsx
          f += dfx
        }
        w0r += e0y
        w1r += e1y
        w2r += e2y
        qr += dqy
        ur += duy
        vr += dvy
        sr += dsy
        fr += dfy
      }
    }
  }
  // a part lit up for a moment
  if (o.hl && o.hl.k > 0.01) {
    const hp = o.hl.part === 'all' ? -1 : PART.indexOf(o.hl.part)
    const k = o.hl.k
    for (let i = 0, n = W * H; i < n; i++) {
      const id = ids[i]
      if (id && (hp < 0 || id === hp)) {
        const c = c32[i]
        const r = c & 255
        const gg = (c >> 8) & 255
        const bl = (c >> 16) & 255
        c32[i] = 0xff000000 | ((bl + (255 - bl) * k) << 16) | ((gg + (255 - gg) * k) << 8) | (r + (255 - r) * k)
      }
    }
  }
  st.g.putImageData(st.img, 0, 0)
  return [foot, footZ]
}

/**
 * A canvas for him, as it's laid out: as many dots as it takes for each to be a whole number of the screen's own
 * (px is how many layout pixels a dot is, about), and paint as fine as the dots.
 */
export function mount(c: HTMLCanvasElement, px = 1.2): Stage {
  build()
  const K = pixels()
  const w = c.clientWidth
  const h = c.clientHeight
  const dots = max(1, round(K * px))
  const tx = dots / K
  const W = max(8, round(w / tx))
  const H = max(8, round(h / tx))
  const sc = (H * 0.9) / 1.9
  c.width = W
  c.height = H
  const g = c.getContext('2d')!
  const img = g.createImageData(W, H)
  const t = min(6, max(0.125, sc / 160))
  return { g, img, W, H, tx, c32: new Uint32Array(img.data.buffer), zb: new Float32Array(W * H), ids: new Uint8Array(W * H), sc, pad: 0.14 * sc, ts: round(t * 16) / 16 }
}

/** Which part of him is under a point of his canvas (in layout pixels), looking a little way round it. */
export function partAt(st: Stage, x: number, y: number): Part | null {
  const X = floor(x / st.tx)
  const Y = floor(y / st.tx)
  let best = 0
  let bd = 1e9
  for (let dy = -4; dy <= 4; dy++)
    for (let dx = -4; dx <= 4; dx++) {
      const u = X + dx
      const v = Y + dy
      if (u < 0 || v < 0 || u >= st.W || v >= st.H) continue
      const id = st.ids[v * st.W + u]
      const d = dx * dx + dy * dy
      if (id && d < bd) {
        bd = d
        best = id
      }
    }
  return PART[best] || null
}

const hex = (h: string): Vec => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
/** the number on his back: there's nowhere to pick another */
const NUMBER = 8
/** A kit as the numbers the drawing wants. */
export const figKit = (k: Kit): FigKit => {
  // the sides of a mohawk are shaved too
  const stub = k.style === 'shaved' || k.style === 'mohawk'
  return {
    pattern: k.pattern,
    hair: k.style,
    stub,
    shades: k.shades,
    number: NUMBER,
    rgb: { shirt: hex(k.shirt), trim: hex(k.trim), shorts: hex(k.shorts), socks: hex(k.socks), boots: hex(k.boots), skin: hex(k.skin), hair: hex(k.hair) },
    key: [k.shirt, k.trim, k.shorts, k.socks, k.boots, k.skin, k.hair, k.pattern, NUMBER, stub].join(),
  }
}

/** where the ground under him is on his canvas, in layout pixels from its top */
export const ground = (st: Stage) => (st.H - st.pad - 0.0291 * st.sc) * st.tx
/** how many layout pixels a metre of him is */
export const metre = (st: Stage) => st.sc * st.tx
/** how much the camera looks down on the ground: a circle on it is this much as tall as it's wide */
export const TILT = sin(PIT)
