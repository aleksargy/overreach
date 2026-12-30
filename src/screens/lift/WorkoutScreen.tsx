import { useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { Screen } from '../../components/ui/Screen'
import { Empty, Lit, Nums, Quiet, Row, Rows, Section, Tag } from '../../components/ui/bits'
import { useStore } from '../../data/store'
import { useUi } from '../../data/ui'
import { useWorld } from '../../data/world'
import { dur, fmt } from '../../lib/format'
import { mainSets, recordsIn, setsLine, supersetTags, workingSets } from '../../lib/lift'
import { DoneCols, barsFor, workoutObject } from './parts'

const EFFORT = ['', 'Easy', 'Easy', 'Easy', 'Easy', 'Solid', 'Solid', 'Hard', 'Hard', 'All out', 'All out']

/** A session you've finished: what you did, lift by lift with its sets drawn, and what it set a new best in. */
export function WorkoutScreen() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const fresh = params.get('fresh') === '1'
  const w = useWorld()
  const nav = useNavigate()
  const start = useStore((s) => s.startWorkout)
  const active = useStore((s) => s.active)
  const remove = useStore((s) => s.deleteWorkout)
  const setOpen = useUi((s) => s.setWorkoutOpen)
  const say = useUi((s) => s.say)
  const [sure, setSure] = useState(false)
  const wk = w.workouts.find((x) => x.id === id)
  const records = useMemo(() => (wk ? recordsIn(wk, w.workouts, w.exerciseById) : []), [wk, w])
  const bars = useMemo(() => (wk ? barsFor(w, wk) : []), [wk, w])
  const tags = supersetTags(wk?.exercises ?? [])

  if (!wk) {
    return (
      <Screen hue="lift" back title="Workout">
        <Empty title="Not found" />
      </Screen>
    )
  }
  const secs = wk.end ? (Date.parse(wk.end) - Date.parse(wk.start)) / 1000 : 0
  const repeat = () => {
    if (active) return setOpen(true)
    start({
      id: wk.routineId ?? `again-${wk.id}`,
      name: wk.name,
      focus: '',
      items: wk.exercises.map((e) => ({ exerciseId: e.exerciseId, sets: mainSets(e.sets).length || 1, superset: e.superset })),
    })
    setOpen(true)
  }
  const felt = wk.srpe ? EFFORT[Math.round(wk.srpe)] : ''

  return (
    <Screen
      hue="lift"
      back
      sub={
        <>
          {fmt(wk.start, 'EEE d MMM · HH:mm')}
          {fresh && <Tag>Saved</Tag>}
        </>
      }
      title={wk.name}
      object={workoutObject(w, wk.routineId)}
    >
      {/* under a minute there's no time worth saying */}
      <Nums className="gap" items={[...(secs >= 60 ? [{ v: dur(secs), l: 'Time' }] : []), { v: workingSets(wk), l: 'Sets' }, ...(felt ? [{ v: felt, l: 'It felt' }] : [])]} />

      <Section
        title="What you did"
        // a new best is said in yellow
        right={records.length > 0 && <i className="new not-italic">{records.length === 1 ? '1 best' : `${records.length} bests`}</i>}
      >
        <Rows className="did">
          {wk.exercises.map((we, i) => {
            const ex = w.exerciseById.get(we.exerciseId)
            if (!ex) return null
            return (
              <Row
                key={we.id}
                to={`/lift/exercise/${ex.id}`}
                title={
                  <>
                    {tags[i] && <i className="st mr-2">{tags[i]}</i>}
                    {ex.name}
                  </>
                }
                after={records.some((r) => r.exerciseId === ex.id) && <Tag>Best</Tag>}
                sub={setsLine(ex, we.sets)}
                // its sets as columns, the one that was a new best in yellow
                mid={<DoneCols lift={bars.find((b) => b.id === we.id)} />}
                chev={false}
              />
            )
          })}
        </Rows>
      </Section>

      <div className="pair gap2">
        <Lit small onClick={repeat}>
          Do it again
        </Lit>
        {wk.source !== 'sample' && (
          <Quiet
            bad={sure}
            onClick={() => {
              if (!sure) return setSure(true)
              remove(wk.id)
              say('Session deleted')
              nav('/lift/history', { replace: true })
            }}
          >
            {sure ? 'Tap again to delete' : 'Delete'}
          </Quiet>
        )}
      </div>
    </Screen>
  )
}
