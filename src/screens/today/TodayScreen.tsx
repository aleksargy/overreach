import { addDays, addWeeks, differenceInCalendarDays, format, getISOWeek, isSameDay, parseISO, startOfISOWeek } from 'date-fns'
import { AnimatePresence } from 'motion/react'
import { useMemo, useState } from 'react'
import { ActivityRow } from '../../components/ActivityRow'
import type { OrbName } from '../../components/light/engine'
import { Ring } from '../../components/light/Ring'
import { WEEK, drawWeek, weekSpots, type WeekDay } from '../../components/light/rings'
import { Screen } from '../../components/ui/Screen'
import { toneOf } from '../../components/ui/Standout'
import { Ticker } from '../../components/ui/Ticker'
import { IconBtn, Row, Rows, SampleBadge } from '../../components/ui/bits'
import type { Activity, Sport, TabKey } from '../../data/types'
import { useUi } from '../../data/ui'
import { useWorld, type World } from '../../data/world'
import { dayLabel, isoDay, numAndUnit } from '../../lib/format'
import { result } from '../../lib/football'
import { mean } from '../../lib/math'
import { BEST_NAME } from '../../lib/running'
import type { Standout } from '../../lib/standout'
import { RateRow } from '../football/RateRow'

/** the tab a sport lives on; rides, swims and the rest have none, so they always show */
const TAB_OF: Partial<Record<Sport, TabKey>> = { run: 'run', football: 'football', strength: 'lift' }
/** a tab hidden in Settings takes its sessions off Today with it */
const shown = (a: Activity, w: World) => !TAB_OF[a.sport] || w.shows(TAB_OF[a.sport]!)

/** Today: the week so far as a ring of lights, the day you pick, the next game, the one reading worth a look and a game to rate. */
export function TodayScreen() {
  const w = useWorld()
  const open = useUi((s) => s.open)
  const wk = useWeek(w)
  const today = wk.days.findIndex((d) => d.today)
  // a day picked holds until the day is over: left open overnight, the screen comes back on the new one
  const now = isoDay(w.now)
  const [picked, setPicked] = useState({ on: now, day: today })
  const pick = picked.on === now ? picked.day : today
  const day = wk.days[pick]
  const latest = w.activities.find((a) => shown(a, w))
  // a game from the last two weeks still to rate, as on Football: where its day is the one showing, it's rated from there
  const toRate = w.shows('football') ? w.unrated[0] : undefined
  const inDay = !!toRate && day.list.some((a) => a.id === toRate.id)
  return (
    <Screen
      hue="today"
      sub={
        <>
          {format(w.now, 'd MMM')} · Week {getISOWeek(w.now)}
          {w.mode === 'sample' && <SampleBadge />}
        </>
      }
      title={format(w.now, 'EEEE')}
      actions={
        <>
          <IconBtn icon="gear" label="Settings" to="/settings" />
          {/* the + logs a match, a workout or a weigh-in: with all three tabs hidden there's nothing for it */}
          {(['football', 'lift', 'body'] as const).some(w.shows) && <IconBtn icon="plus" label="Log something" lit onClick={() => open({ type: 'log' })} />}
        </>
      }
    >
      <WeekRing wk={wk} pick={pick} today={today} onPick={(i) => setPicked({ on: now, day: i })} />
      {wk.load > 0 && (
        <p className="under">
          Load {Math.round(wk.load)}
          {wk.usual ? <span>usually {Math.round(wk.usual)}</span> : null}
        </p>
      )}
      {(day.list.length > 0 || day.rest) && (
        <div>
          <h2 className="capt">{day.today ? 'Today' : format(day.date, 'EEEE')}</h2>
          {day.rest ? (
            <p className="none">Rest day</p>
          ) : (
            <Rows>
              <AnimatePresence initial={false}>
                {day.list.map((a) => (a.id === toRate?.id ? <RateRow key={`rate-${a.id}`} a={a} w={w} /> : <ActivityRow key={a.id} a={a} w={w} day={false} />))}
              </AnimatePresence>
            </Rows>
          )}
        </div>
      )}
      <Rows className="gap">
        <AnimatePresence initial={false}>{toRate && !inDay && <RateRow key={toRate.id} a={toRate} w={w} />}</AnimatePresence>
        <NextGame w={w} />
        <Reading w={w} />
        {w.activities.length > 0 && <Row to="/feed" title="All activity" sub={latest && `${latest.training ? 'Training' : latest.name} · ${dayLabel(latest.start, w.now)}`} />}
      </Rows>
    </Screen>
  )
}

interface Day {
  date: Date
  today: boolean
  /** the day's sessions, the biggest first */
  list: Activity[]
  /** nothing done that day, not even on a tab that's hidden */
  rest: boolean
  load: number
}

/** This week so far: how many sessions, how far you've run, and the load against a usual week (the eleven whole weeks before it). */
function useWeek(w: World) {
  return useMemo(() => {
    const start = startOfISOWeek(w.now)
    const end = addDays(start, 7)
    const done = w.activities.filter((a) => {
      const t = parseISO(a.start)
      return t >= start && t < end
    })
    const acts = done.filter((a) => shown(a, w))
    const days: Day[] = Array.from({ length: 7 }, (_, i) => {
      const date = addDays(start, i)
      const list = acts.filter((a) => isSameDay(parseISO(a.start), date)).sort((a, b) => b.load - a.load)
      const rest = !done.some((a) => isSameDay(parseISO(a.start), date))
      return { date, today: isSameDay(date, w.now), list, rest, load: list.reduce((s, a) => s + a.load, 0) }
    })
    const n = acts.length
    const runKm = acts.filter((a) => a.sport === 'run').reduce((s, a) => s + (a.distanceM ?? 0), 0) / 1000
    const loadOn = new Map(w.load.days.map((d) => [d.date, d.load]))
    const weekLoad = (from: Date) => Array.from({ length: 7 }, (_, i) => loadOn.get(isoDay(addDays(from, i))) ?? 0).reduce((a, b) => a + b, 0)
    // only whole weeks since your first session count towards the usual one
    const first = w.activities.length ? parseISO(w.activities[w.activities.length - 1].start) : w.now
    const past = Array.from({ length: 11 }, (_, k) => addWeeks(start, -(k + 1)))
      .filter((from) => from >= startOfISOWeek(first))
      .map(weekLoad)
    // a day's light is as big as its load against the biggest day of the last four weeks
    const top = Math.max(1, ...w.load.days.slice(-28).map((d) => d.load))
    return { days, n, runKm, load: weekLoad(start), usual: past.length ? mean(past) : undefined, top }
  }, [w])
}

/** the light a session is, by its sport */
const ORB: Record<Sport, OrbName> = { run: 'cyan', football: 'green', strength: 'violet', ride: 'blue', swim: 'blue', other: 'white' }

/** The week as seven lights round the count of its sessions: a tap on a day shows what was done on it. */
function WeekRing({ wk, pick, today, onPick }: { wk: ReturnType<typeof useWeek>; pick: number; today: number; onPick: (i: number) => void }) {
  const spots = useMemo(weekSpots, [])
  const days = useMemo<WeekDay[]>(
    () => wk.days.map((d) => ({ letter: format(d.date, 'EEEEE'), size: d.load / wk.top, orbs: d.list.slice(0, 2).map((a) => ORB[a.sport]), today: d.today })),
    [wk],
  )
  return (
    <Ring height={WEEK.h} draw={(g, _front, t) => drawWeek(g, t, days, pick)}>
      {/* a week with nothing in it yet has no count in the middle, not a 0 */}
      {wk.n > 0 && (
        <div className="mid" style={{ top: WEEK.cy }}>
          <b>
            <Ticker value={wk.n} duration={760} delay={90} />
          </b>
          <span>{wk.n === 1 ? 'session' : 'sessions'}</span>
          {wk.runKm > 0 && <em>{wk.runKm.toFixed(1)} km run</em>}
        </div>
      )}
      {wk.days.map(
        (d, i) =>
          i <= today && (
            <button
              key={i}
              className="hit"
              style={{ left: spots[i][0], top: spots[i][1] }}
              aria-label={`${format(d.date, 'EEEE')}, ${d.list.length === 1 ? '1 session' : `${d.list.length} sessions`}`}
              aria-pressed={i === pick}
              onClick={() => onPick(i)}
            />
          ),
      )}
    </Ring>
  )
}

/** The next game you usually play, with how the last one went; before there's a usual one, the last game. */
function NextGame({ w }: { w: World }) {
  if (!w.shows('football')) return null
  const next = w.nextFootball
  const last = w.matches[0]
  if (next) {
    const days = differenceInCalendarDays(next.at, w.now)
    const day = days === 0 ? (next.at.getHours() >= 17 ? 'Tonight' : 'Today') : days === 1 ? 'Tomorrow' : format(next.at, 'EEE')
    return (
      <Row
        to="/football"
        title="Next game"
        sub={last && `Last ${result(last)} ${last.scoreFor}–${last.scoreAgainst}, ${last.rating.toFixed(1)}`}
        value={`${day} ${format(next.at, 'HH:mm')}`}
      />
    )
  }
  if (!last) return null
  return (
    <Row to={`/match/${last.id}`} title="Last game" sub={`v ${last.opponent}`} value={`${result(last)} ${last.scoreFor}–${last.scoreAgainst}`} valueSub={last.rating.toFixed(1)} />
  )
}

const READING: Record<string, string> = {
  weight: 'Weight',
  hrv: 'HRV',
  rhr: 'Resting heart rate',
  sleep: 'Sleep',
  long: 'Run',
  week: 'Running',
  rating: 'Match rating',
  sprints: 'Sprints',
  top: 'Top speed',
  ground: 'Ground covered',
}

/** What a reading worth a look is called, and the tab it belongs to. */
function readingOf(s: Standout, w: World): { label: string; to: string } {
  if (s.key.startsWith('best-')) return { label: BEST_NAME[Number(s.key.slice(5))] ?? 'Run', to: '/run' }
  if (s.key.startsWith('lift-')) return { label: w.exerciseById.get(s.key.slice(5))?.name ?? 'Lift', to: '/lift' }
  const to = ['weight', 'hrv', 'rhr', 'sleep'].includes(s.key) ? '/body' : ['long', 'week'].includes(s.key) ? '/run' : '/football'
  return { label: READING[s.key] ?? 'Worth a look', to }
}

/** The reading worth a look, said under what it is, in yellow; on an ordinary day, your latest weigh-in and when it was. */
function Reading({ w }: { w: World }) {
  const s = w.news.today
  const weighIn = !s && w.shows('body') ? w.body.find((b) => b.weightKg) : undefined
  if (!s && !weighIn) return null
  const value = s ? s.value : `${weighIn!.weightKg!.toFixed(1)} kg`
  const [num, unit] = numAndUnit(value)
  if (!s) return <Row to="/body" title="Weight" sub={dayLabel(weighIn!.date, w.now)} value={num} unit={unit} />
  const { label, to } = readingOf(s, w)
  const tone = toneOf(s)
  return <Row to={to} title={label} sub={<i className={`not-italic ${tone}`}>{s.short}</i>} value={num} unit={unit} valueClass={tone} />
}
