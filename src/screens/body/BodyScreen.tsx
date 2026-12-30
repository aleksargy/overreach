import { differenceInCalendarDays, parseISO } from 'date-fns'
import { useMemo } from 'react'
import { TrendChart } from '../../components/charts/charts'
import { Obj } from '../../components/light/Obj'
import { Ring } from '../../components/light/Ring'
import { NIGHT_RGB, SLEEP, drawSleep, type Night } from '../../components/light/rings'
import { Screen } from '../../components/ui/Screen'
import { StandoutRow, toneOf } from '../../components/ui/Standout'
import { Cap, IconBtn, Lit, Nums, Rows, SampleBadge, Section, Tag } from '../../components/ui/bits'
import type { BodyEntry, Daily } from '../../data/types'
import { useUi } from '../../data/ui'
import { useWorld } from '../../data/world'
import { fmt } from '../../lib/format'
import { mean, round } from '../../lib/math'
import type { Standout } from '../../lib/standout'

const DAY = 86_400_000
/** a stretch of sleep the way a clock shows it: 7:42 */
const hm = (s: number) => {
  const m = Math.round(s / 60)
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`
}
/** how long ago a chart starts, and "Today" where it ends */
const ago = (now: Date) => (t: number) => {
  const d = differenceInCalendarDays(now, new Date(t))
  return d <= 0 ? 'Today' : d === 1 ? 'Yesterday' : d < 14 ? `${d} days ago` : `${Math.round(d / 7)} weeks ago`
}

/** the kinds of sleep, in the colours the ring draws them in */
const STAGES: [string, (d: Daily) => number, string][] = [
  ['Deep', (d) => d.deepS ?? 0, NIGHT_RGB.deep],
  ['REM', (d) => d.remS ?? 0, NIGHT_RGB.rem],
  ['Light', (d) => d.lightS ?? 0, NIGHT_RGB.light],
  ['Awake', (d) => d.awakeS ?? 0, NIGHT_RGB.awake],
]

/** last night for the ring, in hours: its stages, or all of it as light sleep when the watch only gave a total */
function nightOf(d: Daily | undefined): Night | null {
  if (!d?.sleepS) return null
  const [deep, rem, light, awake] = STAGES.map(([, pick]) => pick(d) / 3600)
  return deep + rem + light > 0 ? { deep, rem, light, awake } : { deep: 0, rem: 0, light: d.sleepS / 3600, awake: 0 }
}

/** Weight and sleep: last night round the heart, the weight trend, HRV, and the last week against your usual. */
export function BodyScreen() {
  const w = useWorld()
  const open = useUi((s) => s.open)
  const last = w.dailies[w.dailies.length - 1]
  const night = useMemo(() => nightOf(last), [last])
  const news = w.news.recovery
  return (
    <Screen
      hue="body"
      title="Body"
      sub={
        <>
          Weight and sleep
          {w.mode === 'sample' && <SampleBadge />}
        </>
      }
      actions={<IconBtn icon="plus" label="Weigh in" lit onClick={() => open({ type: 'logBody' })} />}
    >
      <Ring height={SLEEP.h} draw={(g, _front, t) => drawSleep(g, t, night)} object={<Obj name="heart" size={SLEEP.size} top={SLEEP.cy} />} />
      {night && last ? (
        <LastNight d={last} news={news?.key === 'sleep' ? news : undefined} />
      ) : (
        // the night it's about is an earlier one: last night's sleep isn't in, or the watch was off
        news?.key === 'sleep' && (
          <Rows>
            <StandoutRow s={news} />
          </Rows>
        )
      )}
      <Weight body={w.body} now={w.now} news={w.news.body} />
      <Mornings dailies={w.dailies} now={w.now} news={news && news.key !== 'sleep' ? news : undefined} />
      <Week dailies={w.dailies} />
    </Screen>
  )
}

/** Last night: how long you slept, the score, and how long each kind of sleep was. */
function LastNight({ d, news }: { d: Daily; news?: Standout }) {
  const staged = STAGES.some(([name, pick]) => name !== 'Awake' && pick(d) > 0)
  return (
    <>
      <Cap
        name="Last night"
        value={hm(d.sleepS ?? 0)}
        unit="asleep"
        valueClass={news ? toneOf(news) : ''}
        under={news?.short}
        underClass={news ? toneOf(news) : undefined}
        right={
          d.sleepScore ? (
            <span className="r">
              Sleep score<b className="n">{d.sleepScore}</b>
            </span>
          ) : undefined
        }
      />
      {staged && (
        <Nums
          cols={4}
          small
          items={STAGES.map(([name, pick, rgb]) => ({
            v: hm(pick(d)),
            l: (
              <>
                <i className="dotc" style={{ background: `rgb(${rgb})` }} />
                {name}
              </>
            ),
          }))}
        />
      )}
    </>
  )
}

/** The 7-day average, the weigh-ins as dots under their trend over eight weeks, and the latest one said. */
function Weight({ body, now, news }: { body: BodyEntry[]; now: Date; news?: Standout }) {
  const open = useUi((s) => s.open)
  const data = useMemo(() => {
    const ws = body.filter((b) => b.weightKg && differenceInCalendarDays(now, parseISO(b.date)) <= 84).sort((a, b) => a.date.localeCompare(b.date))
    // each point's average is the mean of every weigh-in in the 7 days up to it
    const points = ws.map((b) => ({ t: Date.parse(b.date), v: b.weightKg! }))
    const avg = points.map((p) => ({ t: p.t, v: round(mean(points.filter((q) => q.t <= p.t && q.t > p.t - 7 * DAY).map((q) => q.v)), 2) }))
    return { ws, points, avg }
  }, [body, now])
  if (!data.ws.length) {
    return (
      <Section title="Weight">
        <p className="none">No weigh-ins yet</p>
        <Lit onClick={() => open({ type: 'logBody' })}>Weigh in</Lit>
      </Section>
    )
  }
  const last = data.avg[data.avg.length - 1]
  const monthAgo = [...data.avg].reverse().find((p) => p.t <= last.t - 28 * DAY) ?? data.avg[0]
  const change = last.v - monthAgo.v
  const weeks = Math.max(1, Math.round((last.t - monthAgo.t) / (7 * DAY)))
  const latest = data.ws[data.ws.length - 1]
  const days = differenceInCalendarDays(now, parseISO(latest.date))
  const when = days === 0 ? 'this morning' : days === 1 ? 'yesterday' : `on ${fmt(latest.date, days < 7 ? 'EEEE' : 'd MMM')}`
  const shown = data.points.filter((p) => p.t >= last.t - 56 * DAY)
  return (
    <Section title="Weight">
      <Cap
        size="sm"
        value={last.v.toFixed(1)}
        unit="kg"
        under="7-day average"
        right={
          data.avg.length > 1 && Math.abs(change) >= 0.05 ? (
            <span className="r">
              <Tag kind="c">
                {change < 0 ? '↓' : '↑'} {Math.abs(change).toFixed(1)} kg in {weeks} {weeks === 1 ? 'week' : 'weeks'}
              </Tag>
            </span>
          ) : undefined
        }
      />
      {shown.length > 1 && <TrendChart points={shown} avg={trendOf(shown)} height={132} minSpan={1} xLabel={ago(now)} />}
      {news ? (
        <p className={`under l ${toneOf(news)}`}>
          {news.value} {when}, the {news.short.charAt(0).toLowerCase() + news.short.slice(1)}
        </p>
      ) : (
        <p className="under l">
          {latest.weightKg!.toFixed(1)} kg {when}
        </p>
      )}
    </Section>
  )
}

/** A smooth line through the weigh-ins: each day's weighted by how near they are, about a week either side. */
function trendOf(points: { t: number; v: number }[]): { t: number; v: number }[] {
  const t0 = points[0].t
  const t1 = points[points.length - 1].t
  return Array.from({ length: 40 }, (_, i) => {
    const t = t0 + ((t1 - t0) * i) / 39
    let sw = 0
    let sv = 0
    for (const p of points) {
      const k = Math.exp(-0.5 * ((p.t - t) / (5 * DAY)) ** 2)
      sw += k
      sv += k * p.v
    }
    return { t, v: sv / sw }
  })
}

/** Three weeks of mornings: HRV as a line ending in today's, or resting heart rate when that's the reading worth a look. */
function Mornings({ dailies, now, news }: { dailies: Daily[]; now: Date; news?: Standout }) {
  const rhr = news?.key === 'rhr'
  const points = useMemo(
    () =>
      dailies
        .slice(-21)
        .map((d) => ({ t: Date.parse(`${d.date}T12:00:00`), v: rhr ? d.rhr : d.hrv }))
        .filter((p): p is { t: number; v: number } => !!p.v),
    [dailies, rhr],
  )
  if (points.length < 5) return null
  const last = points[points.length - 1]
  return (
    <Section title={rhr ? 'Resting heart rate' : 'Heart rate variability'}>
      <Cap size="sm" value={Math.round(last.v)} unit={rhr ? 'bpm' : 'ms'} valueClass={news ? toneOf(news) : ''} under={news?.text} underClass={news ? toneOf(news) : undefined} />
      <TrendChart points={points} height={104} thin xLabel={ago(now)} />
    </Section>
  )
}

interface MetricDef {
  key: string
  label: string
  /** which way is better; steps are neither */
  better?: 'up' | 'down'
  pick: (d: Daily) => number | undefined
  show: (v: number) => string
  /** the change, said the way it reads best */
  delta: (week: number, before: number) => { value: number; text: string }
}

const sign = (x: number) => (x > 0 ? '+' : x < 0 ? '−' : '')

const METRICS: MetricDef[] = [
  {
    key: 'hrv',
    label: 'HRV',
    better: 'up',
    pick: (d) => d.hrv,
    show: (v) => String(Math.round(v)),
    delta: (a, b) => ((x) => ({ value: x, text: `${sign(x)}${Math.abs(x)} ms` }))(Math.round(a - b)),
  },
  {
    key: 'rhr',
    label: 'Resting HR',
    better: 'down',
    pick: (d) => d.rhr,
    show: (v) => String(Math.round(v)),
    delta: (a, b) => ((x) => ({ value: x, text: `${sign(x)}${Math.abs(x)} bpm` }))(Math.round(a - b)),
  },
  {
    key: 'sleep',
    label: 'Sleep',
    better: 'up',
    pick: (d) => d.sleepS,
    show: hm,
    delta: (a, b) => ((x) => ({ value: x, text: `${sign(x)}${Math.abs(x)} min` }))(Math.round((a - b) / 60)),
  },
  {
    key: 'steps',
    label: 'Steps',
    pick: (d) => d.steps,
    show: (v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(Math.round(v))),
    delta: (a, b) => ((x) => ({ value: x, text: `${sign(x)}${Math.abs(x)}%` }))(b ? Math.round(((a - b) / b) * 100) : 0),
  },
]

/** The last 7 days against your own 3 weeks before, never a population norm. */
function Week({ dailies }: { dailies: Daily[] }) {
  const recent = dailies.slice(-28)
  if (recent.length < 8) return null
  const items = METRICS.map((m) => {
    const vals = recent.map(m.pick).filter((v): v is number => v !== undefined)
    if (vals.length < 8) return null
    const week = mean(vals.slice(-7))
    const d = m.delta(week, mean(vals.slice(0, -7)))
    const better = !m.better || !d.value ? undefined : d.value > 0 === (m.better === 'up')
    return { m, week, d, better }
  }).filter((x): x is NonNullable<typeof x> => !!x)
  if (!items.length) return null
  return (
    <Section title="Last 7 days, against your usual">
      <Nums
        cols={4}
        small
        className="!mt-0"
        items={items.map(({ m, week, d, better }) => ({
          v: m.show(week),
          l: (
            <>
              {m.label}
              <br />
              <span className={`inline ${better === undefined ? '' : better ? 'good' : 'bad'}`}>{d.value ? d.text : 'Steady'}</span>
            </>
          ),
        }))}
      />
    </Section>
  )
}
