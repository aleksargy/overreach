import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useParams } from 'react-router'
import { GapChart } from '../../components/charts/running'
import { Drawn, type Draw } from '../../components/light/Drawn'
import { glow, orb, type Pt } from '../../components/light/engine'
import { Scrub } from '../../components/ui/Scrub'
import { Screen } from '../../components/ui/Screen'
import { Cap, IconBtn, Row, Rows, Section, Segmented } from '../../components/ui/bits'
import type { Activity, Stream } from '../../data/types'
import { loadStream, useWorld } from '../../data/world'
import { clock, fmt, km } from '../../lib/format'
import { coursesOf, gapTo, hrAlong, mineAt, pathOf, positionAt, ROUTE_STEP, theirsAt, timeAt, type Course, type Path, type Stretch } from '../../lib/ghost'

/** a race plays back in about this many seconds, however long it was */
const PLAY_S = 24

function useStreams(list: Activity[]): Map<string, Stream> | null {
  const [got, setGot] = useState<Map<string, Stream> | null>(null)
  const key = list.map((a) => a.id).join()
  useEffect(() => {
    let alive = true
    setGot(null)
    void Promise.all(list.map((a) => loadStream(a).then((s) => [a.id, s] as const))).then((r) => alive && setGot(new Map(r.filter((x): x is [string, Stream] => !!x[1]))))
    return () => {
      alive = false
    }
  }, [key])
  return got
}

interface Ghost {
  a: Activity
  p: Path
  /** where it ran your course */
  s: Stretch
  /** its clock where the course starts, and its time over the course */
  start: number
  time: number
}

/** This run against your earlier runs where you both ran, played back together. */
export function GhostScreen() {
  const { id } = useParams()
  const w = useWorld()
  const a = id ? w.byId.get(id) : undefined
  const courses = useMemo(() => (a ? coursesOf(a, w.activities) : []), [a, w])
  const [pick, setPick] = useState(0)
  const course = courses[Math.min(pick, courses.length - 1)]
  const streams = useStreams(a && course ? [a, ...course.ghosts.map((g) => g.a)] : [])
  const field = useMemo(() => {
    const own = a && streams?.get(a.id)
    const you = own ? pathOf(own) : undefined
    if (!you || !course) return null
    const ghosts = course.ghosts.flatMap((s): Ghost[] => {
      const st = streams?.get(s.a.id)
      const p = st ? pathOf(st) : undefined
      if (!p) return []
      const start = timeAt(p, theirsAt(s, course.from))
      return [{ a: s.a, p, s, start, time: timeAt(p, theirsAt(s, course.to)) - start }]
    })
    return { you, ghosts }
  }, [a, streams, course])

  if (!a || !course) {
    return (
      <Screen hue="run" back title="Ghosts">
        <p className="none">{a ? 'No ghosts here' : 'Not found'}</p>
      </Screen>
    )
  }
  const total = a.distanceM ?? 0
  const whole = course.from <= ROUTE_STEP && course.to >= total - 2 * ROUTE_STEP
  const n = course.ghosts.length
  return (
    <Screen
      hue="run"
      back
      sub={`${whole ? `${km(course.to, 1)} km` : `${km(course.from, 1)}–${km(course.to, 1)} km of ${km(total, 1)} km`} · ${fmt(a.start, 'EEE d MMM')}`}
      title={n === 1 ? 'Your last run here' : `${n} earlier runs here`}
    >
      {courses.length > 1 && (
        <Segmented
          kind="pick"
          value={Math.min(pick, courses.length - 1)}
          onChange={setPick}
          options={courses.map((c, i) => ({ value: i, label: `${km(c.to - c.from, 1)} km, ${c.ghosts.length} ${c.ghosts.length === 1 ? 'run' : 'runs'}` }))}
        />
      )}
      {!streams ? null : !field?.ghosts.length ? (
        <p className="none">Your runs didn’t load</p>
      ) : (
        <Race key={`${course.from}-${course.to}`} course={course} you={field.you} ghosts={field.ghosts} />
      )}
    </Screen>
  )
}

function Race({ course, you, ghosts }: { course: Course; you: Path; ghosts: Ghost[] }) {
  const mine = useMemo(() => {
    const start = timeAt(you, course.from)
    return { start, time: timeAt(you, course.to) - start }
  }, [you, course])
  const longest = Math.max(mine.time, ...ghosts.map((g) => g.time))
  // it opens on the finish, with the result; play runs it again from the start
  const [t, setT] = useState(longest)
  const [playing, setPlaying] = useState(false)
  const last = useRef<number | undefined>(undefined)
  useEffect(() => {
    if (!playing) return
    let raf = 0
    const tick = (now: number) => {
      const dt = last.current === undefined ? 0 : (now - last.current) / 1000
      last.current = now
      setT((x) => {
        const next = Math.min(longest, x + (dt * longest) / PLAY_S)
        if (next >= longest) setPlaying(false)
        return next
      })
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      last.current = undefined
    }
  }, [playing, longest])

  // the quickest earlier run over the course is the one to beat
  const best = ghosts.reduce((b, g) => (g.time < b.time ? g : b), ghosts[0])
  const gaps = useMemo(() => ghosts.map((g) => ({ g, gap: gapTo(you, g.p, g.s, course) })), [you, ghosts, course])
  const vsBest = gaps.find((x) => x.g === best)!.gap
  const finish = vsBest[vsBest.length - 1].s
  const hr = useMemo(() => [hrAlong(best.p, course, best.s), hrAlong(you, course)], [best, you, course])
  // everyone's clock starts where the course does
  const youAt = positionAt(you, mine.start + Math.min(t, mine.time))
  const at = (g: Ghost) => positionAt(g.p, g.start + Math.min(t, g.time))
  const field = [
    { key: 'you', label: 'This run', m: youAt.m, done: t >= mine.time, time: mine.time, you: true },
    ...ghosts.map((g) => ({ key: g.a.id, label: fmt(g.a.start, 'EEE d MMM'), m: mineAt(g.s, at(g).m), done: t >= g.time, time: g.time, you: false })),
  ].sort((x, y) => (x.done && y.done ? x.time - y.time : y.m - x.m))
  const dots = ghosts.map((g) => ({ ...at(g), best: g === best }))
  // where you were over the last stretch of the playback, for the light's tail
  const tail = Array.from({ length: 12 }, (_, i) => positionAt(you, mine.start + Math.max(0, Math.min(t, mine.time) - (i + 1) * longest * 0.004)))

  return (
    <>
      <Cap
        name="Against your best here"
        value={Math.abs(finish) < 1 ? '0:00' : `${finish > 0 ? '−' : '+'}${clock(Math.abs(finish))}`}
        size="xl"
        valueClass={Math.abs(finish) < 1 ? '' : finish > 0 ? 'good' : 'bad'}
        right={<span className="r">{fmt(best.a.start, 'd MMM')}</span>}
      />
      <GhostMap you={you} course={course} me={youAt} tail={tail} dots={dots} />
      <div className="play">
        <IconBtn icon={playing ? 'pause' : 'play'} label={playing ? 'Pause' : 'Play'} lit onClick={() => (t >= longest ? (setT(0), setPlaying(true)) : setPlaying((x) => !x))} />
        <Scrub
          value={t}
          max={longest}
          label="Time into the stretch"
          onChange={(v) => {
            setPlaying(false)
            setT(v)
          }}
        />
        <b>{clock(t)}</b>
      </div>

      <Rows className="gap" tight>
        {field.map((x, i) => {
          const ahead = x.m - youAt.m
          return (
            <Row
              key={x.key}
              lead={
                <>
                  <i className="pos">{i + 1}</i>
                  <i className="dotc big" style={{ color: x.you ? 'var(--c2)' : 'rgb(var(--fg))', background: 'currentColor', opacity: x.you || x.key === best.a.id ? 1 : 0.5 }} />
                </>
              }
              title={x.label}
              value={x.done ? clock(x.time) : x.you ? `${km(x.m, 2)} km` : `${ahead >= 0 ? '+' : '−'}${Math.round(Math.abs(ahead))} m`}
              valueClass={x.you ? '' : 'soft'}
            />
          )
        })}
      </Rows>

      <Section title="Where the time went" right="Ahead above the line">
        <GapChart
          lines={[...gaps.filter((x) => x.g !== best).map((x) => ({ pts: x.gap, color: 'rgb(var(--fg) / 0.4)' })), { pts: vsBest, color: 'var(--c)', lit: true }]}
          height={160}
          at={youAt.m}
          from={course.from}
        />
      </Section>

      {hr[0].length > 3 && hr[1].length > 3 && (
        <Section title="Heart rate" right="Against your best here">
          <GapChart
            zero={false}
            format={(v) => `${Math.round(v)}`}
            lines={[
              { pts: hr[0], color: 'rgb(var(--fg) / 0.6)' },
              { pts: hr[1], color: 'rgb(var(--body))', lit: true },
            ]}
            height={140}
            at={youAt.m}
            from={course.from}
          />
        </Section>
      )}
    </>
  )
}

interface Where {
  lat: number
  lon: number
}

/**
 * The stretch as a line of light, the rest of your run dotted in round it, and every runner a light where they were
 * at this point in the race: you in the run colour with a tail, the one to beat white, the others fainter.
 */
function GhostMap({ you, course, me, tail, dots }: { you: Path; course: Course; me: Where; tail: Where[]; dots: (Where & { best: boolean })[] }) {
  const height = 250
  // the run in flat metres-ish, framed on the stretch; redone only when the run or the stretch changes
  const frame = useMemo(() => {
    const k = Math.cos((you.lat[0] * Math.PI) / 180)
    const on = you.d.map((d) => d >= course.from && d <= course.to)
    const xs = you.lon.map((v) => v * k).filter((_, i) => on[i])
    const ys = you.lat.map((v) => -v).filter((_, i) => on[i])
    return { k, on, box: [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)] }
  }, [you, course])
  const draw = useCallback<Draw>(
    (g, w, h, e) => {
      const { k, on, box } = frame
      const [x0, x1, y0, y1] = box
      const pad = 26
      const s = Math.min((w - pad * 2) / (x1 - x0 || 1e-9), (h - pad * 2) / (y1 - y0 || 1e-9))
      const ox = (w - (x1 - x0) * s) / 2
      const oy = (h - (y1 - y0) * s) / 2
      const P = (p: Where): Pt => [ox + (p.lon * k - x0) * s, oy + (-p.lat - y0) * s]
      const step = Math.max(1, Math.floor(you.lat.length / 700))
      // the rest of your run, dotted
      g.strokeStyle = 'rgba(255,255,255,.26)'
      g.lineWidth = 1.2
      g.lineCap = 'round'
      g.setLineDash([1, 5])
      g.beginPath()
      for (let i = 0; i < you.lat.length; i += step) {
        const [x, y] = P({ lat: you.lat[i], lon: you.lon[i] })
        if (i) g.lineTo(x, y)
        else g.moveTo(x, y)
      }
      g.stroke()
      g.setLineDash([])
      // the stretch you raced on
      const pts: Pt[] = []
      for (let i = 0; i < you.lat.length; i += step) if (on[i]) pts.push(P({ lat: you.lat[i], lon: you.lon[i] }))
      glow(g, pts.slice(0, Math.max(2, Math.round(pts.length * e))), '110,170,200', 1.4, 0.55)
      if (e < 1) return
      // each light keeps its own colour where two are close, which over one course is most of the race
      for (const d of dots) {
        const [x, y] = P(d)
        orb(g, x, y, d.best ? 9 : 7, d.best ? 1 : 0.55, 'white')
      }
      tail.forEach((p, i) => {
        const [x, y] = P(p)
        orb(g, x, y, 7 - i * 0.4, 0.3 * (1 - i / tail.length), 'cyan')
      })
      const [x, y] = P(me)
      orb(g, x, y, 12, 1, 'cyan')
    },
    [frame, you, me, tail, dots],
  )
  return <Drawn draw={draw} height={height} label="The stretch you raced on, with each run where it was at this point in time" />
}
