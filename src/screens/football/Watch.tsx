import { Bars } from '../../components/charts/charts'
import { zoneColor } from '../../components/charts/primitives'
import { Section } from '../../components/ui/bits'
import type { Bands, FootballAnalysis } from '../../lib/football'
import { zoneOf } from '../../lib/load'

// What the watch saw in a session of football, as a match report and a training session's page both show it.

/**
 * Distance, top speed, sprints and metres a minute, and where the distance came from when the session's stream has
 * been read (`bands`): until then the numbers come from its summary.
 */
export function FromTheWatch({
  numbers,
  bands,
  className = 'mt-2.5',
}: {
  numbers: { distanceM: number; topSpeedKmh: number; sprints: number; mPerMin: number }
  bands?: Bands
  className?: string
}) {
  return (
    <section className={`tile flex flex-col gap-2.5 ${className}`}>
      <h2 className="t-section">From the watch</h2>
      <div className="grid grid-cols-4">
        {[
          { v: (numbers.distanceM / 1000).toFixed(1), u: 'km' },
          { v: numbers.topSpeedKmh.toFixed(1), u: 'km/h top' },
          { v: String(numbers.sprints), u: 'sprints' },
          { v: String(Math.round(numbers.mPerMin)), u: 'm/min' },
        ].map((x) => (
          <div key={x.u} className="flex min-w-0 flex-col gap-0.5">
            <span className="num text-[22px] leading-[1.2]">{x.v}</span>
            <span className="truncate text-[11.5px] font-semibold text-fg-3">{x.u}</span>
          </div>
        ))}
      </div>
      {bands && <Speeds bands={bands} />}
    </section>
  )
}

/** Under a kilometre in metres (to 10), over it in kilometres. */
const distance = (m: number) => (m < 995 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`)

/** Where the distance came from: one bar split by speed, sage getting stronger with it, and each part's distance under it. */
function Speeds({ bands }: { bands: Bands }) {
  const parts = [
    { key: 'Walk', m: bands.walk, color: 'rgb(var(--football) / 0.2)' },
    { key: 'Jog', m: bands.jog, color: 'rgb(var(--football) / 0.45)' },
    { key: 'Run', m: bands.run, color: 'rgb(var(--football) / 0.7)' },
    { key: 'Sprint', m: bands.sprint, color: 'rgb(var(--football))' },
  ]
  return (
    <div className="mt-1 flex flex-col gap-3 border-t border-ink-2 pt-3.5">
      <div className="flex h-3 gap-[3px]">
        {parts.map((p) => (p.m > 0 ? <span key={p.key} className="min-w-2 rounded-md" style={{ flex: p.m, background: p.color }} /> : null))}
      </div>
      <div className="grid grid-cols-4">
        {parts.map((p) => (
          <div key={p.key} className="flex min-w-0 flex-col gap-[3px]">
            <span className="label flex items-center gap-1.5">
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: p.color }} />
              {p.key}
            </span>
            <span className="text-[14px] font-bold">{distance(p.m)}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

/** Metres every five minutes, each bar in the zone its heart rate was in; a game's fade marked where it started. */
export function Intensity({ an, bounds, fade }: { an: FootballAnalysis; bounds: number[]; fade?: number }) {
  return (
    <Section title="Intensity" action={<span className="label">Metres per 5 minutes</span>}>
      <Bars
        values={an.buckets.map((b) => Math.round(b.distM))}
        labels={an.buckets.map((b, i) => (i % 2 === 0 ? `${b.startMin}′` : null))}
        colors={an.buckets.map((b) => (b.avgHr ? zoneColor(zoneOf(b.avgHr, bounds)) : 'rgb(var(--fg-4))'))}
        marker={fade !== undefined ? { index: fade / 5, label: `Fade ${fade}′` } : undefined}
        height={140}
        valueLabels
      />
    </Section>
  )
}
