// The one loop everything that moves is drawn from. It only runs while something that isn't under the logger has asked
// for frames and the app is on screen, so a screen with nothing moving costs nothing.

type Frame = (now: number, dt: number) => void
interface Drawing {
  /** where it is on the page */
  at?: Element
  /** it's out of sight: scrolled past, or on a screen that hasn't slid in yet */
  away?: boolean
}

const subs = new Map<Frame, Drawing>()
let raf = 0
let last = 0

const sight =
  typeof IntersectionObserver === 'undefined'
    ? undefined
    : new IntersectionObserver((es) => {
        for (const e of es) for (const d of subs.values()) if (d.at === e.target) d.away = !e.isIntersecting
      })

/** the logger is up, over the whole screen */
let covered = false
/** it's on the screen the logger is over, where nobody sees it */
const under = (d: Drawing) => covered && !!d.at?.closest('main')

function tick(now: number) {
  raf = 0
  // a long gap (the app was in the background) isn't a long step
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000))
  last = now
  for (const [fn, d] of [...subs])
    if (!d.away && !under(d))
      try {
        fn(now, dt)
      } catch (e) {
        // a drawing that fails is let go, so it can't stop everything else that moves
        subs.delete(fn)
        reportError(e)
      }
  kick()
}

// (the clock runs on for what's only out of sight: a browser with nothing to draw may not notice it coming in)
function kick() {
  if (!raf && !document.hidden && [...subs.values()].some((d) => !under(d))) raf = requestAnimationFrame(tick)
}

/**
 * Calls `fn` every frame, with the time and the seconds since the frame before, until what it returns is called.
 * One that says where it is on the page rests while it's out of sight or the logger is over it.
 */
export function onFrame(fn: Frame, at?: Element): () => void {
  subs.set(fn, { at })
  if (at) sight?.observe(at)
  kick()
  return () => {
    subs.delete(fn)
    if (at) sight?.unobserve(at)
  }
}

/** Says the screen is covered, until what it returns is called: whatever's drawn on it rests. */
export function cover(): () => void {
  covered = true
  return () => {
    covered = false
    kick()
  }
}

const redraws = new Map<() => void, (HTMLCanvasElement | null)[]>()

/**
 * Calls `fn` whenever what's been drawn may be gone, until what it returns is called. iOS can take an app's graphics
 * away while it's in the background: every canvas is empty after, and only a WebGL one is told (object.ts). So whatever
 * is drawn on one says how it's drawn again, and on which.
 */
export function onWiped(fn: () => void, ...on: (HTMLCanvasElement | null)[]): () => void {
  redraws.set(fn, on)
  return () => {
    redraws.delete(fn)
  }
}

/**
 * Makes a canvas new, by giving it another size and back. Given the size it has it's only wiped, and Safari goes on
 * taking what was set on it before the graphics went as set: its colours come out black, a line 1 wide not at all.
 */
function renew(c: HTMLCanvasElement) {
  const w = c.width
  c.width = 0
  c.width = w
}

/** Has everything drawn again. One that fails doesn't stop the rest. */
export function wiped() {
  for (const [fn, on] of [...redraws])
    try {
      for (const c of on) if (c) renew(c)
      fn()
    } catch (e) {
      reportError(e)
    }
}

if (typeof document !== 'undefined')
  document.addEventListener('visibilitychange', () => {
    kick()
    if (document.hidden) return
    wiped()
    // and again in a moment: word that the graphics went can come after the app is back
    setTimeout(wiped, 1000)
  })
