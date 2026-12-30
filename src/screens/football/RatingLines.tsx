import { Mark } from '../../components/ui/Mark'
import type { Match } from '../../data/types'
import { signed } from '../../lib/format'

/**
 * Every line that moved a rating from 6.00: your points from the log carry a ring or a cross, and a big one is
 * quoted. `from` is for the rating arriving: the second the first line comes up at, each one after it a moment later.
 */
export function RatingLines({ m, from }: { m: Pick<Match, 'breakdown' | 'points'>; from?: number }) {
  const delay = (i: number) => (from === undefined ? undefined : { animationDelay: `${(from + i * 0.07).toFixed(2)}s` })
  return (
    <div className="lines">
      <div className="ln" style={delay(0)}>
        <span>Every game starts at</span>
        <b>6.00</b>
      </div>
      {m.breakdown.map((f, i) => {
        const p = f.key.startsWith('point-') ? m.points[Number(f.key.slice(6))] : undefined
        return (
          <div key={f.key} className="ln" style={delay(i + 1)}>
            {p && <Mark good={p.good} />}
            <span>{p?.big ? `“${p.text}”` : f.label}</span>
            <b className={f.value > 0 ? 'good' : f.value < 0 ? 'bad' : undefined}>{signed(f.value, 2)}</b>
          </div>
        )
      })}
    </div>
  )
}
