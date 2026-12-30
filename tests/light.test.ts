import assert from 'node:assert/strict'
import { test } from 'node:test'

// What's drawn every frame needs a browser, so this is as little of one as it asks for: frames run by hand, and one
// canvas with a WebGL context that says yes to everything.
const frames: ((now: number) => void)[] = []
const reported: unknown[] = []
let now = 1000
const frame = (ms = 16) => {
  now += ms
  for (const fn of frames.splice(0)) fn(now)
}
/** what the page listens for on the document: the app put away and shown again */
const onPage = new Map<string, () => void>()

/** programs compiled so far: a lost context takes the ones it had with it */
let compiled = 0
/** times the object's been drawn */
let draws = 0
const gl = new Proxy(
  {},
  {
    get: (_, key: string) => {
      if (/^[A-Z_0-9]+$/.test(key)) return 1
      if (key === 'getExtension') return () => null
      if (key === 'getProgramParameter') return () => true
      if (key === 'createProgram') return () => ({ n: ++compiled })
      if (key === 'drawArrays') return () => void draws++
      return () => ({})
    },
  },
)
const heard = new Map<string, (e: unknown) => void>()
/** the one canvas, and the slot it's in */
const canvas = {
  in: undefined as unknown,
  width: 0,
  height: 0,
  style: {},
  setAttribute: () => undefined,
  getContext: () => gl,
  addEventListener: (type: string, fn: (e: unknown) => void) => heard.set(type, fn),
  remove: () => (canvas.in = undefined),
}
/** the phone's Reduce Motion, off unless a test turns it on */
const motion = { matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }
/** tells the page what's in sight, as it scrolls */
let look: (es: { target: unknown; isIntersecting: boolean }[]) => void = () => undefined
Object.assign(globalThis, {
  window: { devicePixelRatio: 1, matchMedia: () => motion },
  IntersectionObserver: class {
    constructor(told: typeof look) {
      look = told
    }
    observe() {}
    unobserve() {}
  },
  document: { hidden: false, addEventListener: (type: string, fn: () => void) => onPage.set(type, fn), createElement: () => canvas },
  requestAnimationFrame: (fn: (now: number) => void) => frames.push(fn),
  reportError: (e: unknown) => reported.push(e),
})
Object.defineProperty(globalThis, 'performance', { value: { now: () => now } })

/** a place for an object: as much of an element as the canvas is put in, on a screen or on a lift's page over the logger */
const place = (obj: string, on: 'screen' | 'logger' = 'screen') => {
  const classes = new Set<string>()
  const el = {
    dataset: { obj },
    offsetWidth: 180,
    isConnected: true,
    classList: { add: (c: string) => classes.add(c), remove: (c: string) => classes.delete(c), contains: (c: string) => classes.has(c) },
    append: () => (canvas.in = el),
    closest: (what: string) => (what === 'main' && on === 'screen' ? el : null),
    /** drawn live, with the canvas in it */
    live: () => classes.has('live') && canvas.in === el,
  }
  return el
}
type Slot = ReturnType<typeof place>
const asElement = (s: Slot) => s as unknown as HTMLElement

test('a drawing that fails is let go, and everything else goes on moving', async () => {
  const { onFrame } = await import('../src/components/light/loop')
  let ring = 0
  let chart = 0
  let failed = 0
  const stops = [
    onFrame(() => void ring++),
    onFrame(() => {
      failed++
      throw new Error('a chart on odd data')
    }),
    onFrame(() => void chart++),
  ]
  for (let i = 0; i < 4; i++) frame()
  assert.deepEqual([ring, failed, chart], [4, 1, 4])
  assert.match(String(reported), /odd data/)
  for (const stop of stops) stop()
})

test('an object is drawn again once the graphics are back, on whichever screen is up by then', async () => {
  const { attach, detach } = await import('../src/components/light/object')
  // to one that's not been shown before, then back to one that has
  for (const next of ['medal', 'shoe']) {
    const was = place('shoe')
    attach(asElement(was))
    frame()
    assert.ok(was.live())

    // iOS takes the context from an app that's put away
    heard.get('webglcontextlost')!({ preventDefault: () => undefined })
    frame()
    assert.ok(!was.live(), 'its still picture shows meanwhile')

    // another screen comes up before it's back
    was.isConnected = false
    detach(asElement(was))
    const then = place(next)
    attach(asElement(then))
    frame()
    assert.ok(!then.live())

    const had = compiled
    heard.get('webglcontextrestored')!({})
    frame()
    frame()
    assert.ok(then.live(), next)
    assert.ok(compiled > had, `${next} is compiled again: what it was drawn with went with the graphics`)
    detach(asElement(then))
  }
  assert.equal(reported.length, 1, 'nothing failed but the chart above')
})

test('under the logger nothing is drawn, a lift’s page over it is, and the screen moves again once it’s away', async () => {
  const { cover, onFrame } = await import('../src/components/light/loop')
  const { attach, detach } = await import('../src/components/light/object')
  const tab = place('kett')
  let ring = 0
  const stop = onFrame(() => void ring++, asElement(tab))
  attach(asElement(tab))
  frame()
  frame()
  assert.deepEqual([ring, tab.live()], [2, true])

  const uncover = cover()
  frame()
  assert.equal(ring, 2)
  assert.equal(frames.length, 0, 'with nothing to see moving, no more frames are asked for')

  const lift = place('plate', 'logger')
  attach(asElement(lift))
  frame()
  frame()
  assert.ok(lift.live(), 'a lift’s page has its object')
  assert.equal(ring, 2)
  detach(asElement(lift))
  frame()
  assert.equal(frames.length, 0)

  uncover()
  frame()
  assert.deepEqual([ring, tab.live()], [3, true])
  stop()
  detach(asElement(tab))
})

test('what’s been scrolled past isn’t drawn, and is again once it’s back in sight', async () => {
  const { onFrame } = await import('../src/components/light/loop')
  const { attach, detach } = await import('../src/components/light/object')
  const tab = place('heart')
  let ring = 0
  const stop = onFrame(() => void ring++, asElement(tab))
  attach(asElement(tab))
  frame()
  const had = draws
  assert.deepEqual([ring, tab.live()], [1, true])
  look([{ target: tab, isIntersecting: false }])
  for (let i = 0; i < 5; i++) frame()
  assert.deepEqual([ring, draws], [1, had])
  look([{ target: tab, isIntersecting: true }])
  frame()
  assert.deepEqual([ring, draws], [2, had + 1])
  stop()
  detach(asElement(tab))
})

test('with reduced motion an object is drawn once, and again when it’s turned', async () => {
  const { attach, detach, nudge } = await import('../src/components/light/object')
  motion.matches = true
  const slot = place('wheel')
  const had = draws
  attach(asElement(slot))
  for (let i = 0; i < 60; i++) frame()
  assert.ok(slot.live())
  assert.equal(draws, had + 1, 'it holds still from the start')
  nudge(0.5, { contains: () => true } as unknown as Element)
  frame()
  frame()
  assert.equal(draws, had + 2)
  motion.matches = false
  frame()
  frame()
  assert.equal(draws, had + 4, 'it turns by itself again')
  detach(asElement(slot))
})

test('with reduced motion another object in the same place is drawn, also one that stands turned the same way', async () => {
  const { arrive, attach, detach } = await import('../src/components/light/object')
  motion.matches = true
  // both start at the same turn, and nothing here has turned either
  const slot = place('rings')
  attach(asElement(slot))
  frame()
  frame()
  const had = draws
  slot.dataset.obj = 'stop'
  arrive(asElement(slot), 'soft')
  frame()
  frame()
  assert.equal(draws, had + 1)
  motion.matches = false
  detach(asElement(slot))
})

test('an object is drawn less sharp when frames keep coming late, not for thirty a second, and sharp on the next screen', async () => {
  const { attach, detach } = await import('../src/components/light/object')
  const slot = place('ball')
  attach(asElement(slot))
  const full = canvas.width
  // Low Power Mode: every frame twice as long, and on time
  for (let i = 0; i < 90; i++) frame(33.4)
  assert.equal(canvas.width, full)
  for (let i = 0; i < 90; i++) frame(55)
  assert.ok(canvas.width < full && canvas.width >= full / 2, String(canvas.width))
  const next = place('medal')
  attach(asElement(next))
  assert.equal(canvas.width, full)
  detach(asElement(next))
  detach(asElement(slot))
})

test('what’s drawn once is drawn again when the graphics are back, and when the app is', async () => {
  const { onWiped } = await import('../src/components/light/loop')
  let chart = 0
  // only another size makes a canvas new: one set to the size it has loses a line 1 wide in Safari
  const sizes = [390]
  const on = {
    get width() {
      return sizes[sizes.length - 1]
    },
    set width(w: number) {
      sizes.push(w)
    },
  } as HTMLCanvasElement
  const failing = onWiped(() => {
    throw new Error('a chart that can’t be drawn')
  })
  const stop = onWiped(() => void chart++, on, null)
  heard.get('webglcontextrestored')!({})
  assert.equal(chart, 1, 'one before it that fails doesn’t stop it')
  assert.deepEqual(sizes, [390, 0, 390])
  failing()
  onPage.get('visibilitychange')!()
  assert.equal(chart, 2)
  // word that they went can come after the app is back on screen
  await new Promise((r) => setTimeout(r, 1100))
  assert.equal(chart, 3)
  stop()
  heard.get('webglcontextrestored')!({})
  assert.equal(chart, 3)
})

test('a light is kept as an image, which outlives the graphics it was drawn with', async () => {
  const { orb } = await import('../src/components/light/engine')
  const drawn: unknown[] = []
  const g = { drawImage: (from: unknown) => drawn.push(from) } as unknown as CanvasRenderingContext2D
  const picture = { getContext: () => ({ createRadialGradient: () => ({ addColorStop: () => undefined }), fillRect: () => undefined }), toDataURL: () => 'data:,light' }
  const images: { onload?: () => void; src?: string }[] = []
  const page = globalThis.document
  Object.assign(globalThis, {
    document: { createElement: () => picture },
    Image: class {
      constructor() {
        images.push(this)
      }
    },
  })
  orb(g, 0, 0, 10)
  assert.equal(images[0].src, 'data:,light')
  images[0].onload!()
  orb(g, 0, 0, 10)
  assert.deepEqual(drawn, [picture, images[0]], 'its canvas until the image is in')
  Object.assign(globalThis, { document: page })
})
