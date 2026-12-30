import { numAndUnit } from '../../lib/format'
import type { Standout } from '../../lib/standout'
import { Row } from './bits'

/** the colour a reading worth a look is said in: the new yellow, or bad when it's the wrong kind of record */
export const toneOf = (s: Standout) => (s.tone === 'bad' ? 'bad' : 'new')

/** The one thing worth a look, as a row: what it is in plain words, and the reading itself in its colour. */
export function StandoutRow({ s, to }: { s: Standout; to?: string }) {
  const [num, unit] = numAndUnit(s.value)
  return <Row to={to} title={s.text} value={num} unit={unit} valueClass={toneOf(s)} />
}
