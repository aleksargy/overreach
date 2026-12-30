import { Glyph } from '../icons/Glyph'

/** Beside what went well or badly: a ring in good, a cross in bad. */
export function Mark({ good }: { good: boolean }) {
  return (
    <i className={`mk ${good ? 'mko' : 'mkx'}`} role="img" aria-label={good ? 'Went well' : 'Went badly'}>
      <Glyph name={good ? 'ring' : 'cross'} size={18} width={2.2} />
    </i>
  )
}
