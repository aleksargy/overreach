import { useMemo } from 'react'
import { Bars } from '../../components/charts/charts'
import { Tube } from '../../components/charts/primitives'
import { ZONE_RGB, type GlassName } from '../../components/light/engine'
import { Nums, Section } from '../../components/ui/bits'
import type { Bands, FootballAnalysis, Half } from '../../lib/football'

// What the watch saw in a session of football, as a match report and a training session's page both show it.

/** each speed and the light it's drawn in, slowest first */
const SPEEDS: [string, keyof Bands, string][] = [
  ['Walk', 'walk', ZONE_RGB[0]],
  ['Jog', 'jog', ZONE_RGB[1]],
  ['Run', 'run', ZONE_RGB[2]],
  ['Sprint', 'sprint', ZONE_RGB[3]],
]

/**
 * Distance, top speed, sprints and metres a minute, and where the distance came from when the session's stream has
 * been read (`bands`): until then the numbers come from its summary.
 */
export function FromTheWatch({ numbers, bands }: { numbers: { distanceM: number; topSpeedKmh: number; sprints: number; mPerMin: number }; bands?: Bands }) {
  return (
    <Section title="From the watch">
      <Nums
        cols={4}
        items={[
          { v: (numbers.distanceM / 1000).toFixed(1), l: 'km' },
          { v: numbers.topSpeedKmh.toFixed(1), l: 'km/h top' },
          { v: String(numbers.sprints), l: 'sprints' },
          { v: String(Math.round(numbers.mPerMin)), l: 'm/min' },
        ]}
      />
      {bands && <Speeds bands={bands} />}
    </Section>
  )
}

/** Where the distance came from: one line of light cut by speed, and each part's distance under it (under a kilometre in metres, to 10). */
function Speeds({ bands }: { bands: Bands }) {
  return (
    <>
      <div className="gap">
        <Tube parts={SPEEDS.map(([, key, rgb]) => ({ v: bands[key], rgb }))} />
      </div>
      <Nums
        cols={4}
        small
        items={SPEEDS.map(([name, key, rgb]) => {
          const m = bands[key]
          const far = m >= 995
          return {
            v: far ? (m / 1000).toFixed(1) : String(Math.round(m / 10) * 10),
            u: far ? 'km' : 'm',
            l: (
              <>
                <i className="dotc" style={{ background: `rgb(${rgb})` }} />
                {name}
              </>
            ),
          }
        })}
      />
    </>
  )
}

/**
 * The two halves side by side, the way a match's stats are shown on television: each half's number at its side, and
 * a line under them split between the two. The bigger part is lit when it's clearly bigger (5% or more).
 */
export function Halves({ halves: [a, b] }: { halves: [Half, Half] }) {
  const rows = [
    { key: 'Distance', unit: 'km', a: a.distanceM, b: b.distanceM, show: (m: number) => (m / 1000).toFixed(1) },
    { key: 'Metres a minute', a: a.mPerMin, b: b.mPerMin, show: (x: number) => String(Math.round(x)) },
    { key: 'High intensity', unit: 'm', a: a.hiDistM, b: b.hiDistM, show: (m: number) => String(Math.round(m / 10) * 10) },
    { key: 'Sprints', a: a.sprints, b: b.sprints, show: String },
    { key: 'Top speed', unit: 'km/h', a: a.topSpeedKmh, b: b.topSpeedKmh, show: (x: number) => x.toFixed(1) },
    a.avgHr && b.avgHr ? { key: 'Heart rate', unit: 'bpm', a: a.avgHr, b: b.avgHr, show: String } : null,
  ].filter((r) => r !== null)
  return (
    <Section className="halves" title={`1st half · ${Math.round(a.minutes)}′`} right={`2nd half · ${Math.round(b.minutes)}′`}>
      {rows.map((r) => {
        const share = r.a + r.b > 0 ? (r.a / (r.a + r.b)) * 100 : 0
        return (
          <div key={r.key} className="hv">
            <b>{r.show(r.a)}</b>
            <span>
              {r.key}
              {r.unit && ` ${r.unit}`}
            </span>
            <b>{r.show(r.b)}</b>
            {r.a + r.b > 0 && (
              <>
                <i className={r.a >= r.b * 1.05 ? 'on' : undefined} style={{ width: `${share * 0.92}%` }} />
                <i className={r.b >= r.a * 1.05 ? 'r on' : 'r'} style={{ width: `${(100 - share) * 0.92}%` }} />
              </>
            )}
          </div>
        )
      })}
    </Section>
  )
}

/** Metres every five minutes as rods of glass, the best five's metres over it; from where a game faded they're rose, and the section says the minute. */
export function Intensity({ an, fade }: { an: FootballAnalysis; fade?: number }) {
  const rods = useMemo(() => {
    const values = an.buckets.map((b) => Math.round(b.distM))
    const top = values.indexOf(Math.max(...values))
    return {
      values,
      labels: an.buckets.map((b, i) => (i % 2 === 0 ? `${b.startMin}′` : null)),
      glass: an.buckets.map<GlassName>((b) => (fade !== undefined && b.startMin + 5 > fade ? 'rose' : 'green')),
      over: values.map((v, i) => (i === top ? String(v) : null)),
    }
  }, [an, fade])
  return (
    <Section title="Intensity" right={fade !== undefined ? <i className="bad not-italic">Faded from {fade}′</i> : 'Metres per 5 minutes'}>
      <Bars values={rods.values} labels={rods.labels} glass={rods.glass} valueLabels={rods.over} height={170} />
    </Section>
  )
}
