import { addDays, addWeeks, format, parseISO, startOfISOWeek } from 'date-fns'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { ActivityList } from '../../components/ActivityRow'
import { RunMapDrawing } from '../../components/charts/RunMap'
import { TrendChart } from '../../components/charts/charts'
import { Obj } from '../../components/light/Obj'
import { Ring } from '../../components/light/Ring'
import { CLOCK, clockSpots, drawClock, type ClockWeek } from '../../components/light/rings'
import { Screen } from '../../components/ui/Screen'
import { StandoutRow } from '../../components/ui/Standout'
import { Ticker } from '../../components/ui/Ticker'
import { Cap, Nums, Row, Rows, SampleBadge, Section, Tag } from '../../components/ui/bits'
import type { Activity, Race } from '../../data/types'
import { useRunModel, useWorld } from '../../data/world'
import { clock, fmt, km, pace } from '../../lib/format'
import { mean } from '../../lib/math'
import { daysTo, formatGoal, goalPaceS, raceName, racesIn } from '../../lib/race'
import { runMapOf } from '../../lib/routes'
import { BEST_NAME, bestsOf, type RunModel } from '../../lib/running'
import type { Standout } from '../../lib/standout'

const WEEKS = 12
const DAY = 86_400_000

interface Week {
  start: Date
  km: number
  runs: number
}

/** Running, kept small: twelve weeks round the shoe, whether you're getting fitter, your best times and where you run. */
export function RunScreen() {
  const w = useWorld()
  const m = useRunModel(w)
  const runs = useMemo(() => w.activities.filter((a) => a.sport === 'run'), [w])
  const weeks = useMemo<Week[]>(() => {
    const first = addWeeks(startOfISOWeek(w.now), -(WEEKS - 1))
    return Array.from({ length: WEEKS }, (_, i) => {
      const start = addWeeks(first, i)
      const end = addWeeks(start, 1)
      const inWeek = runs.filter((a) => parseISO(a.start) >= start && parseISO(a.start) < end)
      return { start, km: inWeek.reduce((s, a) => s + (a.distanceM ?? 0), 0) / 1000, runs: inWeek.length }
    })
  }, [w, runs])
  const [pick, setPick] = useState(WEEKS - 1)
  const race = w.profile.race
  const left = race?.date ? daysTo(race, w.now) : undefined
  // for a month after race day the result leads
  const raced = race && left !== undefined && left < 0 && left >= -30 ? racesIn(w.activities, race).find((x) => x.start.slice(0, 10) === race.date) : undefined
  const news = w.news.run && (!raced || Date.parse(raced.start) !== w.news.run.t) ? w.news.run : undefined
  // the runs the ring covers, since the month they start in
  const recent = runs.filter((a) => parseISO(a.start) >= weeks[0].start)
  const since = recent.length ? parseISO(recent[recent.length - 1].start) : undefined
  // a long run that's news opens that run
  const longRun = news?.key === 'long' ? runs.find((a) => Date.parse(a.start) === news.t) : undefined

  return (
    <Screen
      hue="run"
      title="Run"
      sub={
        <>
          {since ? `${recent.length} ${recent.length === 1 ? 'run' : 'runs'} since ${format(since, 'MMMM')}` : runs.length ? `${runs.length} runs` : 'From your watch'}
          {w.mode === 'sample' && <SampleBadge />}
        </>
      }
    >
      <Clock weeks={weeks} pick={pick} onPick={setPick} />
      {runs.length === 0 ? (
        <p className="none">No runs yet</p>
      ) : (
        <>
          {news && (news.key === 'week' || news.key === 'long') && (
            <Rows>
              <StandoutRow s={news} to={longRun && `/activity/${longRun.id}`} />
            </Rows>
          )}
          {race && left !== undefined && left >= 0 && <RaceAhead race={race} days={left} />}
          {race && raced && <RaceDone race={race} a={raced} />}
          {m?.engineNow && <Fitness m={m} />}
          <Bests runs={runs} news={news?.key.startsWith('best-') ? news : undefined} />
          <Where runs={runs} />
          <Races />
          <Section title="Recent" right={<Link to="/feed?sport=run">All runs</Link>}>
            <ActivityList items={runs.slice(0, 5)} w={w} />
          </Section>
        </>
      )}
    </Screen>
  )
}

/**
 * Twelve weeks on a clock face round the shoe, a rod a week lit as far as its distance, this week at twelve o'clock;
 * a dotted circle across them is your usual week. A tap on a week picks it, and what's under the ring is that week.
 */
function Clock({ weeks, pick, onPick }: { weeks: Week[]; pick: number; onPick: (i: number) => void }) {
  const usual = mean(weeks.slice(0, -1).map((x) => x.km))
  const top = Math.max(...weeks.map((x) => x.km), usual, 1)
  const spots = useMemo(() => clockSpots(WEEKS), [])
  const rods = useMemo<ClockWeek[]>(
    () =>
      weeks.map((x) => {
        // the week a month starts in carries the month's name; the others the day they began
        const month = x.start.getDate() <= 7
        return { km: x.km, label: format(x.start, month ? 'MMM' : 'd'), month }
      }),
    [weeks],
  )
  const wk = weeks[pick]
  const range = (x: Week) => `${format(x.start, 'd MMM')} – ${format(addDays(x.start, 6), 'd MMM')}`
  return (
    <>
      <Ring height={CLOCK.h} draw={(g, _front, t) => drawClock(g, t, rods, usual >= 1 ? usual : 0, top, pick)} object={<Obj name="shoe" size={CLOCK.size} top={CLOCK.cy} />}>
        {weeks.map((x, i) => (
          <button
            key={i}
            className="hit"
            style={{ left: spots[i][0], top: spots[i][1] }}
            aria-label={`${i === WEEKS - 1 ? 'This week' : range(x)}, ${x.km.toFixed(1)} km`}
            aria-pressed={i === pick}
            onClick={() => onPick(i)}
          />
        ))}
      </Ring>
      {/* nothing to read under it until one of its weeks has a run */}
      {weeks.some((x) => x.runs > 0) && (
        <Cap
          name={pick === WEEKS - 1 ? 'This week' : range(wk)}
          value={<Ticker key={pick} value={wk.km} dp={1} duration={500} className="tabular-nums" />}
          unit="km"
          right={
            <span className="r">
              {wk.runs} {wk.runs === 1 ? 'run' : 'runs'}
              {usual >= 1 && (
                <>
                  <br />
                  usually {usual.toFixed(0)} km
                </>
              )}
            </span>
          }
        />
      )}
    </>
  )
}

/** One number for fitness: the pace you hold at an easy heart rate, and which way it's gone over eight weeks. */
function Fitness({ m }: { m: RunModel }) {
  const now = m.engineNow!
  const change = now.change !== undefined ? Math.round(now.change) : undefined
  const steady = change === undefined || Math.abs(change) < 2
  const last = m.trend[m.trend.length - 1]?.t ?? 0
  const line = m.trend.filter((x) => x.t >= last - 56 * DAY)
  return (
    <Section title="Fitness">
      <Cap
        size="sm"
        value={pace(now.v)}
        unit="/km"
        under={`at an easy ${m.refHr} bpm`}
        right={
          change !== undefined && now.since ? (
            <span className="r">
              <Tag kind={steady ? 'q' : change < 0 ? 'c' : 'b'}>{steady ? 'Steady' : `${Math.abs(change)} s ${change < 0 ? 'quicker' : 'slower'}`}</Tag>
            </span>
          ) : undefined
        }
      />
      {/* the chart never shows less than 20 s a km from top to bottom, so a steady pace reads as level */}
      {line.length > 2 && <TrendChart points={line} height={110} minSpan={now.v * now.v * 0.02} xLabel={(t) => format(t, 'd MMM')} />}
    </Section>
  )
}

const SHORT_NAME = ['1 km', '5 km', '10 km', 'Half', 'Marathon']

/** Your fastest time over each distance, inside any run. One set in the last month is new, in yellow; a tap opens its run. */
function Bests({ runs, news }: { runs: Activity[]; news?: Standout }) {
  const w = useWorld()
  const list = useMemo(() => bestsOf(runs), [runs])
  if (!list.length) return null
  const fresh = (date: string) => w.now.getTime() - Date.parse(date) < 30 * DAY
  return (
    <Section title="Bests">
      <Nums
        items={list.map((b) => ({
          v: clock(b.s),
          l: `${SHORT_NAME[b.k]} · ${fmt(b.date, 'd MMM')}`,
          cls: fresh(b.date) || news?.key === `best-${b.k}` ? 'new' : '',
          to: `/activity/${b.id}`,
          label: BEST_NAME[b.k],
        }))}
      />
    </Section>
  )
}

/**
 * Every run around where you usually run, drawn on one map: the streets you run most come out brightest. A tap opens
 * it full screen, to move about on and find the places run in away from home.
 */
function Where({ runs }: { runs: Activity[] }) {
  const map = useMemo(() => runMapOf(runs), [runs])
  if (!map) return null
  return (
    <Section title="Where you run" right={`${map.runs} runs · ${map.km} km`}>
      <Link to="/run/map" aria-label="Every run on a map" className="tapc">
        <RunMapDrawing map={map} />
      </Link>
    </Section>
  )
}

/** Before race day: how long to go, and the goal with its pace. */
function RaceAhead({ race, days }: { race: Race; days: number }) {
  const goalPace = goalPaceS(race)
  // three weeks out and more it's counted in weeks
  const weeks = days >= 21 ? Math.round(days / 7) : undefined
  return (
    <Section title="Training for a race">
      <Cap
        name={`${raceName(race.distanceM)} · ${fmt(race.date, 'EEE d MMM')}`}
        grey
        value={days === 0 ? 'Race day' : (weeks ?? days)}
        unit={days === 0 ? undefined : weeks ? 'weeks to go' : days === 1 ? 'day to go' : 'days to go'}
        right={
          race.goalS && goalPace ? (
            <span className="r">
              Goal {formatGoal(race.goalS)}
              <br />
              {clock(goalPace)} /km
            </span>
          ) : undefined
        }
      />
    </Section>
  )
}

/** After race day, for a month: the result, in yellow if it beat the goal, and the way into the report. */
function RaceDone({ race, a }: { race: Race; a: Activity }) {
  const under = race.goalS !== undefined ? race.goalS - a.durationS : undefined
  return (
    <Section title="Race">
      <Rows>
        <Row
          to={`/race/${a.id}`}
          title={raceName(race.distanceM)}
          sub={fmt(race.date, 'EEE d MMM')}
          value={clock(a.durationS)}
          valueClass={under !== undefined && under >= 0 ? 'new' : ''}
          valueSub={
            under !== undefined ? (
              <i className={`not-italic ${under >= 0 ? 'good' : 'bad'}`}>{under >= 0 ? `${clock(under)} inside your goal` : `${clock(-under)} over your goal`}</i>
            ) : undefined
          }
        />
      </Rows>
    </Section>
  )
}

/** Every race this year, newest first, each with its report. */
function Races() {
  const w = useWorld()
  const yearAgo = w.now.getTime() - 365 * DAY
  const list = racesIn(w.activities, w.profile.race)
    .filter((a) => Date.parse(a.start) >= yearAgo)
    .slice(0, 4)
  if (!list.length) return null
  return (
    <Section title="Races">
      <Rows>
        {list.map((a) => (
          <Row key={a.id} to={`/race/${a.id}`} title={a.name} sub={`${fmt(a.start, 'EEE d MMM')} · ${km(a.distanceM, 1)} km`} value={clock(a.durationS)} />
        ))}
      </Rows>
    </Section>
  )
}
