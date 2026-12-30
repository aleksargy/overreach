import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { StreamChart } from '../../components/charts/charts'
import { PitchHeatmap } from '../../components/charts/PitchHeatmap'
import { Glyph } from '../../components/icons/Glyph'
import { Mark } from '../../components/ui/Mark'
import { Screen } from '../../components/ui/Screen'
import { Cap, IconBtn, Nums, Quiet, Row, Rows, Section, Segmented, Tag } from '../../components/ui/bits'
import { useStore } from '../../data/store'
import { useUi } from '../../data/ui'
import { useFootballAnalysis, useStream, useWorld } from '../../data/world'
import { fmt } from '../../lib/format'
import { FEEL, headToHead, ordinal, ratingWord, result, sameOpponent } from '../../lib/football'
import { zoneBounds } from '../../lib/load'
import { median } from '../../lib/math'
import { MatchReplay } from './MatchReplay'
import { RatingLines } from './RatingLines'
import { FromTheWatch, Halves, Intensity } from './Watch'

/**
 * One game: the score, the rating and every line that made it, what the watch saw (its numbers, the halves side by
 * side, where you played, the game played back, how hard it was), and what you wrote about it.
 */
export function MatchReportScreen() {
  const { id } = useParams()
  const w = useWorld()
  const nav = useNavigate()
  const open = useUi((s) => s.open)
  const saveMatch = useStore((s) => s.saveMatch)
  const deleteMatch = useStore((s) => s.deleteMatch)
  const m = w.matches.find((x) => x.id === id)
  const act = m?.activityId ? w.byId.get(m.activityId) : undefined
  const an = useFootballAnalysis(act, w)
  const stream = useStream(act)
  const [half, setHalf] = useState<'all' | '1' | '2'>('all')
  const [deleting, setDeleting] = useState(false)

  // the games against this side before this one, whatever the format: the same count Head to head keeps
  const before = useMemo(() => (m ? headToHead(w.matches.filter((x) => x.date < m.date && sameOpponent(x.opponent, m.opponent)))[0] : undefined), [m, w])
  // a rating is judged against games of its own format, so that's what its median is of
  const ratingMedian = useMemo(() => {
    const others = m ? w.matches.filter((x) => x.id !== m.id && x.format === m.format) : []
    return others.length >= 2 ? median(others.map((x) => x.rating)) : undefined
  }, [m, w])
  const bounds = useMemo(() => zoneBounds(w.profile), [w])

  if (!m) {
    return (
      <Screen hue="football" back title="Match">
        <p className="none">Match not found</p>
      </Screen>
    )
  }

  const r = result(m)
  const heat = an ? (half === 'all' ? an.heat : half === '1' ? an.heat.slice(0, an.half) : an.heat.slice(an.half)) : []

  return (
    <Screen
      hue="football"
      back
      object="ball"
      sub={`${fmt(m.date, 'EEE d MMM')} · ${m.format}s${before ? ` · ${ordinal(before.games + 1)} meeting` : ''}`}
      title={
        <>
          <span className={`res ${r}`}>{r}</span> {m.scoreFor}–{m.scoreAgainst}
        </>
      }
      actions={<IconBtn icon="pen" label="Edit match" onClick={() => open({ type: 'logMatch', matchId: m.id })} />}
    >
      <p className="vs">
        {m.team} <span>v</span> {m.opponent}
      </p>
      <Nums
        className="gap felt"
        items={[
          { v: m.goals, l: 'Goals' },
          { v: m.assists, l: 'Assists' },
          { v: FEEL[m.feel], l: 'Felt', cls: 'word' },
        ]}
      />

      {/* the rating, and every line that moved it from 6.00 */}
      <Section title="Match rating">
        <Cap
          value={m.rating.toFixed(1)}
          size="xl"
          valueClass="gold"
          under={ratingWord(m.rating)}
          right={
            ratingMedian !== undefined && (
              <span className="r">
                <Tag kind="q">Your median {ratingMedian.toFixed(1)}</Tag>
              </span>
            )
          }
        />
        <RatingLines m={m} />
      </Section>

      {act && an && (
        <>
          <FromTheWatch numbers={an} bands={an.bands} />

          <Halves halves={an.halves} />

          <Section
            title="Where you played"
            right={
              <button className="turn" onClick={() => saveMatch({ ...m, flip: !m.flip })} aria-label="Attacking the other way: turn the pitch round">
                <Glyph name="flip" size={16} />
                Attacking →
              </button>
            }
          >
            <PitchHeatmap points={heat} format={m.format} flip={m.flip} />
            <Segmented
              className="gap"
              value={half}
              onChange={setHalf}
              options={[
                { value: 'all', label: 'Full game' },
                { value: '1', label: '1st half' },
                { value: '2', label: '2nd half' },
              ]}
            />
          </Section>

          {/* the game played back, on the same pitch */}
          {stream?.lat && <MatchReplay stream={stream} format={m.format} flip={m.flip} />}

          <Intensity an={an} fade={an.fadeMinute} />

          {stream?.hr && (
            <Section title="Heart rate">
              <StreamChart values={stream.hr} dt={stream.dt} kind="hr" bounds={bounds} height={150} />
            </Section>
          )}
        </>
      )}

      {(m.points.length > 0 || m.notes) && (
        <Section title="In your words" className="words">
          {m.points.length > 0 && (
            <Rows tight>
              {/* what went well first, then what didn't */}
              {[...m.points.filter((p) => p.good), ...m.points.filter((p) => !p.good)].map((p, i) => (
                <Row key={i} lead={<Mark good={p.good} />} title={p.text} className={p.big ? 'bigp' : ''} />
              ))}
            </Rows>
          )}
          {m.notes && <p className="note">{m.notes}</p>}
        </Section>
      )}

      {deleting ? (
        <div className="pair gap2 justify-center">
          <Quiet onClick={() => setDeleting(false)}>Keep</Quiet>
          <Quiet
            bad
            onClick={() => {
              deleteMatch(m.id)
              nav('/football')
            }}
          >
            Delete
          </Quiet>
        </div>
      ) : (
        <div className="gap2">
          <Quiet bad onClick={() => setDeleting(true)}>
            Delete match
          </Quiet>
        </div>
      )}
    </Screen>
  )
}
