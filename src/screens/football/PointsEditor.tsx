import { useState } from 'react'
import { Glyph } from '../../components/icons/Glyph'
import { Mark } from '../../components/ui/Mark'
import { Tag } from '../../components/ui/bits'
import type { MatchPoint } from '../../data/types'

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/**
 * What went well and what didn't, in your words: a list each that you add to, and under each the points you've
 * written before, to tap in again. Tapping a point makes it a big one, which counts double.
 */
export function PointsEditor({ points, onChange, suggestions }: { points: MatchPoint[]; onChange: (points: MatchPoint[]) => void; suggestions: MatchPoint[] }) {
  return (
    <>
      {[true, false].map((good) => (
        <Column key={String(good)} good={good} points={points} onChange={onChange} suggestions={suggestions} />
      ))}
    </>
  )
}

function Column({ good, points, onChange, suggestions }: { good: boolean; points: MatchPoint[]; onChange: (points: MatchPoint[]) => void; suggestions: MatchPoint[] }) {
  const [text, setText] = useState('')
  const title = good ? 'Went well' : 'Went badly'
  const has = (t: string) => points.some((p) => same(p.text, t))
  const add = (p: MatchPoint) => !has(p.text) && onChange([...points, p])
  const change = (i: number, p?: MatchPoint) => onChange(points.flatMap((x, k) => (k !== i ? [x] : p ? [p] : [])))
  // typed: Return keeps you in the field for the next one, and leaving the field keeps what's in it
  const commit = () => {
    if (text.trim()) add({ text: text.trim(), good })
    setText('')
  }
  const mine = points.map((p, i) => ({ p, i })).filter((x) => x.p.good === good)
  const offer = suggestions.filter((s) => s.good === good && !has(s.text)).slice(0, 3)
  return (
    <div className="pts">
      <div className="lab">{title}</div>
      {mine.map(({ p, i }) => (
        <div key={i} className={p.big ? 'pt big' : 'pt'}>
          <Mark good={good} />
          <button onClick={() => change(i, { ...p, big: !p.big || undefined })} aria-pressed={!!p.big} aria-label={`${p.text}: a big one`}>
            {p.text}
          </button>
          {p.big && <Tag>Big</Tag>}
          <button className="x" onClick={() => change(i)} aria-label={`Remove ${p.text}`}>
            <Glyph name="close" size={18} />
          </button>
        </div>
      ))}
      <div className="ptn">
        <i className="pg">
          <Glyph name="plus" size={18} width={2.2} />
        </i>
        <input
          className="fld"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && commit()}
          onBlur={commit}
          enterKeyHint="done"
          maxLength={60}
          aria-label={`${title}, in your own words`}
          autoComplete="off"
        />
      </div>
      {offer.map((s) => (
        <button key={s.text} className="sg" onClick={() => add({ ...s })}>
          <i className="pg">
            <Glyph name="plus" size={14} width={2.4} />
          </i>
          <span>{s.text}</span>
        </button>
      ))}
    </div>
  )
}
