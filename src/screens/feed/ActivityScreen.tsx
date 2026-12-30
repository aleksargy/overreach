import { useMemo } from 'react'
import { Navigate, useParams } from 'react-router'
import { objectFor } from '../../components/ActivityRow'
import { Bars, SplitBars, StreamChart } from '../../components/charts/charts'
import { RouteArt } from '../../components/charts/RouteArt'
import { ZoneBar } from '../../components/charts/primitives'
import type { Hue } from '../../components/light/engine'
import { Screen } from '../../components/ui/Screen'
import { Lit, Nums, Row, Rows, Section, type Num } from '../../components/ui/bits'
import type { Activity, GarminView, Sport, Stream } from '../../data/types'
import { useUi } from '../../data/ui'
import { useStream, useWorld } from '../../data/world'
import { clock, dur, fmt, kmh, km, pace, swimPace } from '../../lib/format'
import { coursesOf } from '../../lib/ghost'
import { zoneBounds } from '../../lib/load'
import { mean } from '../../lib/math'
import { racesIn } from '../../lib/race'
import { TrainingScreen } from '../football/TrainingScreen'

const KIND: Record<string, string> = { easy: 'Easy', tempo: 'Tempo', intervals: 'Intervals', long: 'Long', race: 'Race', commute: 'Commute', endurance: 'Endurance', pool: 'Pool' }
const SPORT: Record<Sport, string> = { run: 'Run', ride: 'Ride', swim: 'Swim', football: 'Football', strength: 'Lift', other: 'Activity' }
/** whose colours a session's page is in: its tab's, or Today's when it has none */
const HUE: Record<Sport, Hue> = { run: 'run', football: 'football', strength: 'lift', ride: 'today', swim: 'today', other: 'today' }

/** One session from the watch: where it went, its numbers, its zones and what it looked like along the way. */
export function ActivityScreen() {
  const { id } = useParams()
  const w = useWorld()
  const a = id ? w.byId.get(id) : undefined
  const stream = useStream(a)
  if (!a) {
    return (
      <Screen hue="today" back title="Activity">
        <p className="none">Not found</p>
      </Screen>
    )
  }
  if (a.sport === 'strength' && a.workoutId) return <Navigate to={`/lift/history/${a.workoutId}`} replace />
  if (a.training) return <TrainingScreen a={a} />
  const bounds = zoneBounds(w.profile)
  // Garmin activities get their laps with the stream, and the climb from it when the summary had none
  const withLaps = a.laps || !stream?.laps ? a : { ...a, laps: stream.laps }
  const act = withLaps.elevGainM === undefined && stream?.alt ? { ...withLaps, elevGainM: climb(stream.alt) } : withLaps
  const race = a.sport === 'run' && racesIn(w.activities, w.profile.race).includes(a)
  return (
    <Screen
      hue={HUE[a.sport]}
      back
      // one line beside the object: the kind of session where the watch said (the object shows the sport), and the year only when it isn't this one
      sub={`${(a.kind && KIND[a.kind]) || SPORT[a.sport]} · ${fmt(a.start, new Date(a.start).getFullYear() === new Date().getFullYear() ? 'EEE d MMM, HH:mm' : 'EEE d MMM yyyy, HH:mm')}`}
      title={a.name}
      object={objectFor(a, w)}
    >
      {stream?.lat && (a.sport === 'run' || a.sport === 'ride') && <RouteArt stream={stream} bounds={bounds} height={236} />}
      <Nums items={headStats(act)} className="gap" />
      {a.sport === 'football' && <Game a={a} />}
      {a.sport === 'run' && <Onward a={a} race={race} />}
      {a.garmin && <GarminSays g={a.garmin} />}
      <Section title="Zones" right={`Load ${Math.round(a.load)}`}>
        <ZoneBar zones={a.zoneS} labels />
      </Section>
      {stream && <Charts a={act} s={stream} bounds={bounds} />}
      {act.sport === 'run' && act.laps && act.laps.length > 1 && <Splits a={act} />}
      {act.sport === 'swim' && act.laps && <Lengths a={act} />}
    </Screen>
  )
}

function headStats(a: Activity): Num[] {
  const hr = (v: number | undefined) => String(v ?? '–')
  if (a.sport === 'run')
    return [
      { l: 'Distance', v: km(a.distanceM), u: 'km' },
      { l: 'Time', v: clock(a.durationS) },
      { l: 'Pace', v: pace(a.avgSpeed), u: '/km' },
      { l: 'Avg HR', v: hr(a.avgHr), u: 'bpm' },
      { l: 'Climb', v: String(a.elevGainM ?? 0), u: 'm' },
      a.avgCadence ? { l: 'Cadence', v: String(a.avgCadence), u: 'spm' } : { l: 'Max HR', v: hr(a.maxHr), u: 'bpm' },
    ]
  if (a.sport === 'ride')
    return [
      { l: 'Distance', v: km(a.distanceM), u: 'km' },
      { l: 'Time', v: clock(a.durationS) },
      { l: 'Speed', v: kmh(a.avgSpeed).toFixed(1), u: 'km/h' },
      a.avgPower ? { l: 'Power', v: String(a.avgPower), u: 'W' } : { l: 'Max HR', v: hr(a.maxHr), u: 'bpm' },
      { l: 'Climb', v: String(a.elevGainM ?? 0), u: 'm' },
      { l: 'Avg HR', v: hr(a.avgHr), u: 'bpm' },
    ]
  if (a.sport === 'swim')
    return [
      { l: 'Distance', v: String(a.distanceM ?? 0), u: 'm' },
      { l: 'Time', v: clock(a.durationS) },
      { l: 'Pace', v: swimPace(a.distanceM && a.laps ? a.distanceM / a.laps.reduce((s, l) => s + l.durationS, 0) : a.avgSpeed), u: '/100m' },
      { l: 'SWOLF', v: a.swim?.swolf ? String(a.swim.swolf) : '–' },
      { l: 'Lengths', v: String(a.swim?.lengths ?? '–') },
      { l: 'Avg HR', v: hr(a.avgHr), u: 'bpm' },
    ]
  const items: Num[] = [
    { l: 'Time', v: dur(a.durationS) },
    a.distanceM || a.football ? { l: 'Distance', v: km(a.distanceM, 1), u: 'km' } : { l: 'Max HR', v: hr(a.maxHr), u: 'bpm' },
    { l: 'Avg HR', v: hr(a.avgHr), u: 'bpm' },
  ]
  if (a.football)
    items.push({ l: 'Sprints', v: String(a.football.sprints) }, { l: 'Top speed', v: a.football.topSpeedKmh.toFixed(1), u: 'km/h' }, { l: 'Max HR', v: hr(a.maxHr), u: 'bpm' })
  return items
}

/** A game from the watch: its report once it's rated, and until then the way to rate it. */
function Game({ a }: { a: Activity }) {
  const open = useUi((s) => s.open)
  const w = useWorld()
  const m = w.matchByActivity.get(a.id)
  if (m)
    return (
      <Rows className="gap">
        <Row to={`/match/${m.id}`} title="Match report" />
      </Rows>
    )
  return (
    <Lit onClick={() => open({ type: 'logMatch', activityId: a.id })} ctr className="gap">
      Rate
    </Lit>
  )
}

/**
 * Where a run goes on to: its race report, and its ghosts, the earlier runs over the same roads found from the
 * outlines on the run summaries, which the ghost screen races where you both ran.
 */
function Onward({ a, race }: { a: Activity; race: boolean }) {
  const w = useWorld()
  const courses = useMemo(() => coursesOf(a, w.activities), [a, w])
  if (!race && !courses.length) return null
  const n = new Set(courses.flatMap((c) => c.ghosts.map((g) => g.a.id))).size
  const whole = courses.filter((c) => c.to - c.from >= 0.9 * (a.distanceM ?? 0)).length
  const where = whole === courses.length ? 'on this route' : whole ? 'on all or part of this route' : 'on stretches of this route'
  return (
    <Rows className="gap">
      {race && <Row to={`/race/${a.id}`} title="Race report" />}
      {courses.length > 0 && <Row to={`/ghost/${a.id}`} title="Race your ghosts" sub={`${n === 1 ? 'One earlier run' : `${n} earlier runs`} ${where}`} />}
    </Rows>
  )
}

function Charts({ a, s, bounds }: { a: Activity; s: Stream; bounds: number[] }) {
  return (
    <>
      {s.hr && (
        <Section title="Heart rate" right={`Avg ${a.avgHr} · max ${a.maxHr}`}>
          <StreamChart values={s.hr} dt={s.dt} kind="hr" bounds={bounds} />
        </Section>
      )}
      {a.sport === 'run' && s.v && (
        <Section title="Pace" right={`Avg ${pace(a.avgSpeed)} /km`}>
          <StreamChart values={smooth(s.v, 8).map((v) => (v > 1.2 ? 1000 / v : NaN))} dt={s.dt} kind="pace" format={(x) => pace(1000 / x)} />
        </Section>
      )}
      {a.sport === 'ride' && s.pwr && (
        <Section title="Power" right={`Avg ${a.avgPower} W`}>
          <StreamChart values={smooth(s.pwr, 6)} dt={s.dt} kind="power" format={(x) => `${Math.round(x)}`} />
        </Section>
      )}
      {s.alt && (a.sport === 'run' || a.sport === 'ride') && (
        <Section title="Elevation" right={`+${a.elevGainM} m`}>
          <StreamChart values={s.alt} dt={s.dt} kind="alt" height={110} format={(x) => `${Math.round(x)} m`} />
        </Section>
      )}
    </>
  )
}

/** Metres climbed, ignoring wobbles under 2 m so barometer noise doesn't add up. */
function climb(alt: number[]): number {
  let gain = 0
  let low = alt[0] ?? 0
  for (const x of alt) {
    if (x < low) low = x
    else if (x - low >= 2) {
      gain += x - low
      low = x
    }
  }
  return Math.round(gain)
}

function smooth(xs: number[], k: number) {
  return xs.map((_, i) => mean(xs.slice(Math.max(0, i - k), i + 1)))
}

/** The watch's laps: a split every km unless it was set to something else, or the lap button was pressed. */
function Splits({ a }: { a: Activity }) {
  const all = a.laps!.filter((l) => l.avgSpeed)
  const km = all.slice(0, -1).every((l) => Math.abs(l.distanceM - 1000) < 50)
  // the short stretch left over after the last km isn't a split to compare
  const laps = km ? all.filter((l) => l.distanceM >= 950) : all
  if (laps.length < 2) return null
  return (
    <Section title="Splits" right={km && 'Every km'}>
      <SplitBars speeds={laps.map((l) => l.avgSpeed!)} labels={laps.map((_, i) => (laps.length > 12 && i % 2 ? null : String(i + 1)))} height={170} />
    </Section>
  )
}

function Lengths({ a }: { a: Activity }) {
  const laps = a.laps!
  const fastest = laps.reduce((b, l, i) => (l.durationS < laps[b].durationS ? i : b), 0)
  return (
    <Section title="Lengths" right={`${a.swim?.poolM} m pool${a.swim?.stroke ? ` · ${a.swim.stroke}` : ''}`}>
      <Bars values={laps.map((l) => l.durationS)} height={120} highlight={fastest} glass="blue" />
    </Section>
  )
}

/** Garmin's own training-effect bands */
const TE_BAND = ['No effect', 'Minor', 'Maintaining', 'Improving', 'Highly improving', 'Overreaching']
const FEEL = ['Very weak', 'Weak', 'Normal', 'Strong', 'Very strong']

/** What the watch made of the session, and what you told it afterwards. */
function GarminSays({ g }: { g: GarminView }) {
  const te = Math.max(g.aerobicTE ?? 0, g.anaerobicTE ?? 0)
  const items: Num[] = []
  if (te > 0)
    items.push({
      v: te.toFixed(1),
      l: (
        <>
          Training effect
          <br />
          {TE_BAND[Math.min(5, Math.floor(te))]}
        </>
      ),
    })
  if (g.rpe !== undefined) items.push({ l: 'Your effort', v: String(g.rpe), u: '/10' })
  if (g.feel !== undefined && FEEL[Math.round(g.feel / 25)]) items.push({ l: 'You felt', v: FEEL[Math.round(g.feel / 25)] })
  if (!items.length) return null
  return (
    <Section title="From the watch">
      <Nums items={items} cols={items.length === 3 ? 3 : 2} />
    </Section>
  )
}
