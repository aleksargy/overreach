import { useMemo } from 'react'
import { useParams } from 'react-router'
import { SplitBars, StreamChart } from '../../components/charts/charts'
import { GapChart } from '../../components/charts/running'
import { Screen } from '../../components/ui/Screen'
import { Cap, Nums, Section, Tag, type Num } from '../../components/ui/bits'
import { useStream, useWorld } from '../../data/world'
import { clock, fmt, pace } from '../../lib/format'
import { zoneBounds } from '../../lib/load'
import { raceName, raceReport } from '../../lib/race'

/** "3:30" for a goal of whole minutes over an hour */
const short = (s: number) => (s >= 3600 && s % 60 === 0 ? clock(s).slice(0, -3) : clock(s))

/** A race: the finish against your goal and your best, how it was paced, the splits and your heart rate. */
export function RaceReportScreen() {
  const { id } = useParams()
  const w = useWorld()
  const a = id ? w.byId.get(id) : undefined
  const stream = useStream(a)
  const r = useMemo(() => (a && stream ? raceReport(a, stream, { race: w.profile.race, earlier: w.activities }) : undefined), [a, stream, w])
  if (!a || (stream && !r)) {
    return (
      <Screen hue="run" back title="Race report">
        <p className="none">No report for this one</p>
      </Screen>
    )
  }
  // until the recording is in there's only what the summary says
  if (!r) return <Screen hue="run" back sub={fmt(a.start, 'EEEE d MMM yyyy')} title={a.name} object="medal" children={null} />
  const D = r.race.distanceM
  const goal = r.race.goalS
  const under = goal !== undefined ? goal - r.timeS : undefined
  const splitM = r.splits[0]?.toM ?? 1000
  const goalPer = goal !== undefined ? goal / D : undefined
  const diff = r.halves[1] - r.halves[0]
  const stats: Num[] = [
    { l: 'Pace', v: pace(D / r.timeS), u: '/km' },
    ...(a.avgHr ? [{ l: 'Avg HR', v: String(a.avgHr), u: 'bpm' }] : []),
    { l: '2nd half', v: `${diff <= 0 ? '−' : '+'}${clock(Math.abs(diff))}` },
    ...(a.run?.tempC !== undefined ? [{ l: 'Halfway', v: String(Math.round(a.run.tempC)), u: '°C' }] : []),
  ]
  // each split as how fast it was run, so the quickest stands tallest
  const speeds = r.splits.map((s, i) => (s.toM - (i ? r.splits[i - 1].toM : 0)) / s.s)
  return (
    <Screen hue="run" back sub={`${fmt(a.start, 'EEEE d MMM yyyy')} · ${raceName(D)}`} title={a.name} object="medal">
      <Cap
        name="Finish"
        value={clock(r.timeS)}
        size="xl"
        right={
          under !== undefined || r.bestS !== undefined ? (
            <span className="r">
              {under !== undefined && (
                <Tag kind={under >= 0 ? 'c' : 'b'}>{under >= 0 ? `${clock(under)} inside your ${short(goal!)} goal` : `${clock(-under)} over your ${short(goal!)} goal`}</Tag>
              )}
              {under !== undefined && r.bestS !== undefined && <br />}
              {r.bestS !== undefined && (
                <Tag kind={r.timeS < r.bestS ? '' : 'q'}>{r.timeS < r.bestS ? `A best by ${clock(r.bestS - r.timeS)}` : `${clock(r.timeS - r.bestS)} off your best`}</Tag>
              )}
            </span>
          ) : undefined
        }
      />
      <Nums items={stats} cols={stats.length === 4 ? 4 : 3} small={stats.length === 4} className="gap" />

      <Section
        title={goal !== undefined ? 'Against the clock' : 'Pacing'}
        right={goal !== undefined ? `Goal pace ${pace(1 / goalPer!)} /km` : `Even pace ${pace(D / r.timeS)} /km`}
      >
        <GapChart lines={[{ pts: r.gap, color: 'var(--c)', lit: true }]} height={160} />
      </Section>

      <Section title="Splits" right={`Every ${splitM / 1000} km`}>
        {/* every split carries its pace while there's room to read them */}
        <SplitBars speeds={speeds} labels={r.splits.map((s) => String(+(s.toM / 1000).toFixed(1)))} height={190} all={speeds.length <= 10} />
      </Section>

      {stream?.hr && (
        <Section title="Heart rate" right={r.settledHr && r.finishHr ? `Settled ${r.settledHr} · finished ${r.finishHr}` : undefined}>
          <StreamChart values={stream.hr} dt={stream.dt} kind="hr" bounds={zoneBounds(w.profile)} height={150} />
        </Section>
      )}
    </Screen>
  )
}
