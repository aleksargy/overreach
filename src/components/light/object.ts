// The turning object on a screen, drawn live: one WebGL canvas that moves to whichever slot (an .obj element) was
// shown last. It turns slowly by itself, a drag turns it and it keeps some of the speed it's let go with. Where WebGL
// isn't there the slot keeps its still first frame (the sprite strip's).

import { clamp, lerp, out3, pixels, still } from './engine'
import { onFrame, wiped } from './loop'
import type { ObjectName } from '../../lib/objects'
import { GLSL, OBJECTS } from './shader'

const VS = '#version 300 es\nin vec2 a;void main(){gl_Position=vec4(a,0,1);}'
/** how fast it turns when nothing's touching it (radians a second) */
const IDLE = 0.6

interface Program {
  pr: WebGLProgram
  fs: WebGLShader
  ok: boolean
  bad: boolean
  u?: { res: WebGLUniformLocation | null; rot: WebGLUniformLocation | null; tilt: WebGLUniformLocation | null; zoom: WebGLUniformLocation | null }
}

let cv: HTMLCanvasElement | undefined
let g: WebGL2RenderingContext | null = null
let ext: { COMPLETION_STATUS_KHR: number } | null = null
let lost = false
const progs = new Map<string, Program>()
/** where each object has turned to, so it carries on from there on the next screen */
const state = new Map<ObjectName, { rot: number; vel: number }>()

/** the slots that want it, the latest last: it's drawn in that one, and goes back to the one before when it's gone */
const slots: HTMLElement[] = []
let slot: HTMLElement | null = null
let name: ObjectName | null = null
let size = 0
/** a frame this long after the one before (ms) is late. Thirty a second isn't: Low Power Mode gives everything that */
const LATE_MS = 40
/** drawn at this share of full sharpness: it drops when frames keep coming late, and the next screen starts sharp again */
let q = 1
let t0 = -1e6
let from = 1
let last = 0
let slow = 0
let drag: { x: number; t: number; v: number; id: number } | null = null
/** how it was last drawn: with reduced motion that stays until something about it changes */
let drawn = ''
let stop: (() => void) | undefined

function start() {
  if (!cv) return
  try {
    g = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' })
  } catch {
    g = null
  }
  if (!g) return
  ext = g.getExtension('KHR_parallel_shader_compile')
  g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer())
  g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW)
  g.enableVertexAttribArray(0)
  g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0)
  g.clearColor(0, 0, 0, 0)
}

/**
 * Makes the canvas, and hears when the graphics go. The first object shown does it, and the app does a moment after it
 * opens (main.tsx): on a screen that has no object, nothing else would hear it.
 */
export function prepare() {
  if (cv || typeof document === 'undefined') return
  cv = document.createElement('canvas')
  cv.className = 'glc'
  cv.setAttribute('aria-hidden', 'true')
  start()
  cv.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    lost = true
    slot?.classList.remove('live')
  })
  // (iOS takes the context from an app in the background: another screen may have come up before it's back)
  cv.addEventListener('webglcontextrestored', () => {
    lost = false
    progs.clear()
    start()
    if (slot) arrive(slot, 'soft')
    // the charts and the player went with it, and nothing tells them
    wiped()
  })
  // a drag turns it, and it keeps some of the speed it was let go with
  document.addEventListener('pointerdown', (e) => {
    const el = (e.target as Element | null)?.closest?.('.obj')
    if (!el || el !== slot || el.closest('.spin')) return
    drag = { x: e.clientX, t: performance.now(), v: 0, id: e.pointerId }
  })
  document.addEventListener('pointermove', (e) => {
    const s = name && state.get(name)
    if (!drag || e.pointerId !== drag.id || !s) return
    const now = performance.now()
    const dx = e.clientX - drag.x
    s.rot += dx * 0.013
    drag.v = (dx * 0.013) / Math.max(0.008, (now - drag.t) / 1000)
    drag.x = e.clientX
    drag.t = now
  })
  const up = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return
    const s = name && state.get(name)
    if (s && performance.now() - drag.t < 90) s.vel = clamp(drag.v, -14, 14)
    drag = null
  }
  document.addEventListener('pointerup', up)
  document.addEventListener('pointercancel', up)
}

/** rays across a dot: a sharp screen needs only the one */
const samples = () => (pixels() <= 2.3 ? 2 : 1)

function build(n: number, aa: number): Program | undefined {
  if (!g) return undefined
  const key = `${n}:${aa}`
  const had = progs.get(key)
  if (had) return had
  const shader = (type: number, source: string) => {
    const x = g!.createShader(type)!
    g!.shaderSource(x, source)
    g!.compileShader(x)
    return x
  }
  const pr = g.createProgram()!
  const fs = shader(g.FRAGMENT_SHADER, `#version 300 es\n#define OBJ ${n}\n#define AA ${aa}\n${GLSL}`)
  g.attachShader(pr, shader(g.VERTEX_SHADER, VS))
  g.attachShader(pr, fs)
  g.bindAttribLocation(pr, 0, 'a')
  g.linkProgram(pr)
  const p: Program = { pr, fs, ok: false, bad: false }
  progs.set(key, p)
  return p
}

/** whether a program has finished compiling, without waiting for it */
function ready(p: Program): boolean {
  if (!g || p.ok || p.bad) return p.ok
  if (ext && !g.getProgramParameter(p.pr, ext.COMPLETION_STATUS_KHR)) return false
  if (!g.getProgramParameter(p.pr, g.LINK_STATUS)) {
    p.bad = true
    console.warn('object shader', g.getShaderInfoLog(p.fs) || g.getProgramInfoLog(p.pr))
    return false
  }
  p.u = { res: g.getUniformLocation(p.pr, 'uRes'), rot: g.getUniformLocation(p.pr, 'uRot'), tilt: g.getUniformLocation(p.pr, 'uTilt'), zoom: g.getUniformLocation(p.pr, 'uZoom') }
  return (p.ok = true)
}

function resize() {
  if (!cv) return
  const px = Math.round(size * pixels() * q)
  if (cv.width !== px || cv.height !== px) cv.width = cv.height = px
}

/** how it arrives: zoomed in from a way off with a spin, or a small settle */
type Arrival = 'intro' | 'soft'

function show(el: HTMLElement | null, mode: Arrival) {
  const now = performance.now()
  if (el !== slot) {
    slot?.classList.remove('live')
    cv?.remove()
    slot = el
    name = el ? (el.dataset.obj as ObjectName) : null
    if (name && !state.has(name)) state.set(name, { rot: OBJECTS[name].rot, vel: IDLE })
    if (el && cv && g && !lost) {
      q = 1
      slow = 0
      size = el.offsetWidth || 180
      el.append(cv)
      resize()
    }
  }
  // another object can stand turned just as the one before it was
  drawn = ''
  stop?.()
  stop = el ? onFrame(frame, el) : undefined
  if (!el || !g || lost || !name) return
  // compiling can start before it's in sight
  build(OBJECTS[name].n, samples())
  t0 = now
  from = mode === 'intro' ? 1.7 : 1.14
  if (mode === 'intro' && !still()) state.get(name)!.vel = 5.5
}

function frame(now: number, dt: number) {
  if (!slot || !g || lost || !cv || !name) return
  if (!slot.isConnected) {
    detach(slot)
    return
  }
  const o = OBJECTS[name]
  const s = state.get(name)!
  const p = build(o.n, samples())
  // frames that keep coming late make it a little less sharp, which most often brings them back on time
  if (last && now - last > LATE_MS && now - t0 > 900) {
    if (++slow > 24 && q > 0.5) {
      q = Math.max(0.5, q * 0.8)
      slow = 0
      resize()
    }
  } else if (slow > 0) slow--
  last = now
  if (!drag) {
    // with reduced motion only a finger turns it
    s.vel = still() ? 0 : s.vel + (IDLE - s.vel) * (1 - Math.exp(-dt * 2.2))
    s.rot += s.vel * dt
  }
  if (!p || !ready(p) || !p.u) return
  const how = `${cv.width} ${s.rot.toFixed(3)}`
  if (still() && how === drawn && slot.classList.contains('live')) return
  drawn = how
  const e = still() ? 1 : out3((now - t0) / 420)
  g.viewport(0, 0, cv.width, cv.height)
  g.useProgram(p.pr)
  g.uniform2f(p.u.res, cv.width, cv.height)
  g.uniform1f(p.u.rot, s.rot)
  g.uniform1f(p.u.tilt, o.tilt + (still() ? 0 : Math.sin(now / 1700) * 0.05))
  g.uniform1f(p.u.zoom, o.zoom * lerp(from, 1, e))
  g.clear(g.COLOR_BUFFER_BIT)
  g.drawArrays(g.TRIANGLES, 0, 3)
  cv.style.opacity = String(e)
  slot.classList.add('live')
}

/** Draws the object live in this slot (an .obj element whose data-obj names it), until it's detached or another asks. */
export function attach(el: HTMLElement, mode: Arrival = 'intro') {
  prepare()
  const i = slots.indexOf(el)
  if (i >= 0) slots.splice(i, 1)
  slots.push(el)
  show(el, mode)
}

/** Lets a slot go: the object goes back to the one that had it before, if it's still there. */
export function detach(el: HTMLElement) {
  const i = slots.indexOf(el)
  if (i >= 0) slots.splice(i, 1)
  if (slot !== el) return
  let prev = slots[slots.length - 1]
  while (prev && !prev.isConnected) {
    slots.pop()
    prev = slots[slots.length - 1]
  }
  show(prev ?? null, 'soft')
}

/** Starts the slot's arrival again: its object changed, or its screen came back up. */
export function arrive(el: HTMLElement, mode: Arrival = 'intro') {
  if (slot !== el) return
  // the object may be another one now
  slot = null
  show(el, mode)
}

/** Turned from outside: the ball goes round with the ring it sits in. */
export function nudge(d: number, within: Element) {
  const s = name && state.get(name)
  if (slot && s && within.contains(slot)) s.rot += d
}
