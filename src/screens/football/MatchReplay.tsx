import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { pitchLines } from '../../components/charts/PitchHeatmap'
import { useMeasure } from '../../components/light/Drawn'
import { clamp, clear, fit, orb } from '../../components/light/engine'
import { onFrame, onWiped } from '../../components/light/loop'
import { IconBtn, Section } from '../../components/ui/bits'
import type { Format, Stream } from '../../data/types'
import { PITCH, SPRINT_MPS, replayOf } from '../../lib/football'

/** the whole game plays back in this many seconds */
const PLAY_S = 40
/** the trail behind the light, in seconds of play */
const TRAIL_S = 120
/** an arrow key moves this many seconds of play */
const STEP_S = 60
/** the track under the pitch: as tall as the scrubber, its line across the middle, and the gap between the two halves */
const TRACK_H = 44
const TRACK_Y = 19
const TRACK_GAP = 8
/** the drawing hangs over the scrubber's ends by this much, so the light isn't cut off in the first and the last minute */
const OVER = 12
/** the trail's light: green, and gold at a sprint */
const TRAIL = '140,245,190'
const SPRINT = '255,236,150'

/**
 * Your game played back on the pitch, from the watch's GPS: a light for you, the last two minutes of play trailing
 * behind it, brighter the faster you went and gold at a sprint. Under it play, the minute played, and a track for
 * each half, as long as the half, with a tick on it for every sprint; drag along it to go anywhere in the game.
 * Placed the way the heatmap above it is, turned round with it, and minutes are minutes played, without half time.
 * A training session has no halves: it's one track (`whole`).
 */
export function MatchReplay({ stream, format, flip, whole }: { stream: Stream; format: Format; flip?: boolean; whole?: boolean }) {
  const r = useMemo(() => replayOf(stream), [stream])
  const [wrap, w] = useMeasure<HTMLDivElement>()
  const [scrub, tw] = useMeasure<HTMLDivElement>()
  const pitch = useRef<HTMLCanvasElement>(null)
  const track = useRef<HTMLCanvasElement>(null)
  // where the replay is, in samples: the frames of play go on from it, and React only hears of the minute and a sprint's speed
  const now = useRef(0)
  const [minute, setMinute] = useState(1)
  const [sprint, setSprint] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [L, W] = PITCH[format]
  const h = Math.round(w * (W / L))
  const n = r?.x.length ?? 0
  const half = whole ? n : (r?.half ?? 0)
  const total = r ? Math.ceil((n * r.dt) / 60) : 0

  /** each half's track: where it starts across the scrubber, how long it is, and the samples it stands for */
  const tracks = useMemo(() => {
    if (!n || !tw) return []
    const parts = half > 0 && half < n ? [half, n - half] : [n]
    const room = tw - TRACK_GAP * (parts.length - 1)
    let x = 0
    let from = 0
    return parts.map((len) => {
      const t = { x, w: (room * len) / n, from, len }
      x += t.w + TRACK_GAP
      from += len
      return t
    })
  }, [n, half, tw])

  const paint = useCallback(() => {
    if (!r || !n) return
    const i = clamp(Math.floor(now.current), 0, n - 1)
    if (pitch.current && w && h) {
      const g = fit(pitch.current, w, h)
      clear(g, w, h)
      pitchLines(g, w, h, format, 0.34)
      const X = (k: number) => 1 + (flip ? 1 - r.x[k] : r.x[k]) * (w - 2)
      const Y = (k: number) => 1 + r.y[k] * (h - 2)
      // the last two minutes, not back across half time: fading with age, brighter the faster, gold at a sprint
      const back = Math.round(TRAIL_S / r.dt)
      const from = Math.max(i >= half ? half : 0, i - back)
      g.globalCompositeOperation = 'lighter'
      // each second is its own stroke, so the ends are cut square: round ones would add up to a bead at every joint
      g.lineCap = 'butt'
      g.lineWidth = 2
      for (let k = from + 1; k <= i; k++) {
        const v = r.v[k]
        const a = (1 - (i - k) / back) * (0.25 + Math.min(1, v / (SPRINT_MPS / 0.82)) * 0.6)
        g.strokeStyle = `rgba(${v >= SPRINT_MPS ? SPRINT : TRAIL},${a.toFixed(3)})`
        g.beginPath()
        g.moveTo(X(k - 1), Y(k - 1))
        g.lineTo(X(k), Y(k))
        g.stroke()
      }
      orb(g, X(i), Y(i), 13, 1, 'green')
      g.globalCompositeOperation = 'source-over'
    }
    if (track.current && tw && tracks.length) {
      const g = fit(track.current, tw + OVER * 2, TRACK_H)
      clear(g, tw + OVER * 2, TRACK_H)
      g.translate(OVER, 0)
      const y = TRACK_Y
      let lx = 0
      for (const t of tracks) {
        g.fillStyle = 'rgba(255,255,255,.1)'
        g.beginPath()
        g.roundRect(t.x, y, t.w, 6, 3)
        g.fill()
        const done = clamp((now.current - t.from) / Math.max(1, t.len - 1))
        if (now.current >= t.from) lx = t.x + t.w * done
        if (done > 0) {
          g.fillStyle = 'rgba(120,240,170,.95)'
          g.beginPath()
          g.roundRect(t.x, y, Math.max(6, t.w * done), 6, 3)
          g.fill()
        }
      }
      // a tick for every sprint
      g.fillStyle = `rgba(${SPRINT},.95)`
      for (const s of r.sprints) {
        const t = tracks.find((x) => s >= x.from && s < x.from + x.len)
        if (t) g.fillRect(t.x + ((s - t.from) / t.len) * t.w, y - 12, 1.6, 7)
      }
      g.globalCompositeOperation = 'lighter'
      orb(g, lx, y + 3, 11, 1, 'green')
      g.globalCompositeOperation = 'source-over'
    }
  }, [r, n, w, h, tw, tracks, half, flip, format])

  const move = useCallback(
    (x: number) => {
      if (!r) return
      now.current = clamp(x, 0, Math.max(0, n - 1))
      const i = Math.floor(now.current)
      setMinute(Math.min(total, Math.floor((i * r.dt) / 60) + 1))
      setSprint(r.v[i] >= SPRINT_MPS ? Math.round(r.v[i] * 3.6) : 0)
      paint()
    },
    [r, n, total, paint],
  )

  // drawn whenever what it shows or its size changes, or the picture has gone; the frames of play draw themselves
  useEffect(() => {
    paint()
    return onWiped(paint, pitch.current, track.current)
  }, [paint])

  // play: the game in PLAY_S seconds, stopping at the final whistle
  useEffect(() => {
    if (!playing || !n) return
    const stop = onFrame((_, dt) => {
      const next = Math.min(n - 1, now.current + dt * (n / PLAY_S))
      move(next)
      if (next >= n - 1) setPlaying(false)
    })
    // a replay doesn't run on in a hidden app
    const hide = () => document.visibilityState === 'hidden' && setPlaying(false)
    document.addEventListener('visibilitychange', hide)
    return () => {
      stop()
      document.removeEventListener('visibilitychange', hide)
    }
  }, [playing, n, move])

  if (!r || n < 60) return null

  // where along the tracks a press is: the half it's on, and how far into it
  const seek = (e: PointerEvent<HTMLDivElement>) => {
    if (!tracks.length) return
    const x = e.clientX - e.currentTarget.getBoundingClientRect().left
    const t = tracks.length > 1 && x > tracks[0].x + tracks[0].w + TRACK_GAP / 2 ? tracks[1] : tracks[0]
    move(Math.round(t.from + clamp((x - t.x) / t.w) * (t.len - 1)))
  }
  const key = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    e.preventDefault()
    const step = Math.round(STEP_S / r.dt)
    move(Math.floor(now.current) + (e.key === 'ArrowRight' ? step : -step))
  }
  const toggle = () => {
    // from the start again once it's over
    if (!playing && now.current >= n - 1) move(0)
    setPlaying(!playing)
  }

  return (
    <Section title="Replay" right={sprint ? <span className="tabular-nums">{sprint} km/h</span> : undefined}>
      <div ref={wrap} className="ch" style={{ height: h || undefined, aspectRatio: h ? undefined : `${L} / ${W}` }}>
        <canvas ref={pitch} style={{ width: w, height: h }} role="img" aria-label={`Where you were in minute ${minute}`} />
      </div>
      <div className="play">
        <IconBtn icon={playing ? 'pause' : 'play'} label={playing ? 'Pause' : 'Play'} lit onClick={toggle} />
        <b>{minute}′</b>
        <div
          ref={scrub}
          className="scrub bare min-w-0"
          role="slider"
          tabIndex={0}
          aria-label={whole ? 'Minute of the session' : 'Minute of the game'}
          aria-valuemin={1}
          aria-valuemax={total}
          aria-valuenow={minute}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            setPlaying(false)
            seek(e)
          }}
          onPointerMove={(e) => e.buttons > 0 && seek(e)}
          onKeyDown={key}
        >
          <canvas ref={track} className="absolute top-0" style={{ left: -OVER, width: tw + OVER * 2, height: TRACK_H }} aria-hidden="true" />
        </div>
      </div>
    </Section>
  )
}
