import { differenceInCalendarDays, parseISO } from 'date-fns'
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { Glyph } from '../../components/icons/Glyph'
import { Screen } from '../../components/ui/Screen'
import { Empty, Lit, Quiet, Rows } from '../../components/ui/bits'
import { useStore } from '../../data/store'
import type { RoutineItem } from '../../data/types'
import { useUi } from '../../data/ui'
import { useWorld } from '../../data/world'
import { focusOf, lastDone, supersetTags, targetText, tidySupersets, toggleSuperset } from '../../lib/lift'
import { uid } from '../../lib/rng'
import { AddRow, Sortable, StepBox, SupersetLink, TitleField, daysAgo, planOf, useBegin, workoutObject } from './parts'

/** the most sets an exercise can have in a workout */
const MOST_SETS = 10

/** A name for each row of a workout while it's in it: the lift, and which of it, for a lift that's in twice. */
const itemKeys = (items: RoutineItem[]) => {
  const seen = new Map<string, number>()
  return items.map((it) => {
    seen.set(it.exerciseId, (seen.get(it.exerciseId) ?? 0) + 1)
    return `${it.exerciseId}#${seen.get(it.exerciseId)}`
  })
}

/**
 * One of your workouts, changed where you see it: its name, its exercises in order (hold one by its handle to move
 * it), the sets of each, the link on the line between two that has them done in turns, and what to lift on each.
 * Start underneath. This is the one place a workout is changed; the logger changes today's session, and Finish can
 * keep those changes here.
 */
export function RoutineScreen() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const w = useWorld()
  const nav = useNavigate()
  const save = useStore((s) => s.saveRoutine)
  const remove = useStore((s) => s.deleteRoutine)
  const active = useStore((s) => s.active)
  const open = useUi((s) => s.open)
  const say = useUi((s) => s.say)
  const begin = useBegin()
  const [sure, setSure] = useState(false)
  const r = w.routines.find((x) => x.id === id)
  const plan = useMemo(() => (r ? planOf(w, r.items) : []), [w, r])
  if (!r) {
    return (
      <Screen hue="lift" back title="Workout">
        <Empty title="Not found" />
      </Screen>
    )
  }
  // the list as it stands now, not as it stood when a sheet was opened over it
  const latest = () => useStore.getState().routines.find((x) => x.id === r.id) ?? r
  const setItems = (fn: (items: RoutineItem[]) => RoutineItem[]) => {
    const now = latest()
    save({ ...now, items: fn(now.items) })
  }
  const add = () => open({ type: 'pickExercise', many: true, onPick: (exerciseId) => setItems((items) => [...items, { exerciseId, sets: 3 }]) })
  // exercises done in turns: tagged A1, A2, and joined by the link between them
  const tags = supersetTags(r.items)
  const keys = itemKeys(r.items)
  // on sample data the sample lifter's workouts show too: changed, one is yours, but theirs isn't yours to delete
  const mine = useStore.getState().routines.some((x) => x.id === r.id)
  const last = lastDone(r, w.workouts)
  const since = last ? differenceInCalendarDays(w.now, parseISO(last.start)) : undefined
  const total = r.items.reduce((a, it) => a + it.sets, 0)
  const programmes = w.programmes.filter((p) => p.routineIds.includes(r.id)).map((p) => p.name)
  const nameOf = (it?: RoutineItem) => (it && w.exerciseById.get(it.exerciseId)?.name) || 'Exercise'

  return (
    <Screen
      hue="lift"
      back
      sub={focusOf(r, w.exerciseById)}
      title={<TitleField value={r.name} onChange={(name) => save({ ...latest(), name })} label="Workout" fresh={params.get('new') === '1'} />}
      object={workoutObject(w, r.id)}
    >
      <Sortable
        items={r.items}
        keyOf={(_, i) => keys[i]}
        label={nameOf}
        onOrder={(items) => save({ ...latest(), items: tidySupersets(items) })}
        row={(it, at, handle) => {
          const i = at.index
          const ex = w.exerciseById.get(it.exerciseId)
          const t = plan[i]
          const name = nameOf(it)
          const above = r.items[i - 1]
          return (
            <>
              {/* on the line to the one above, the link that has the two done in turns */}
              {above && !at.moving && (
                <SupersetLink
                  linked={!!above.superset && above.superset === it.superset}
                  onToggle={() => setItems((items) => toggleSuperset(items, i - 1, uid))}
                  above={nameOf(above)}
                />
              )}
              <div className="wrow">
                {handle}
                <Link to={`/lift/exercise/${it.exerciseId}`} className="m">
                  <b>
                    {tags[i] && <i className="st">{tags[i]}</i>}
                    {name}
                  </b>
                  {ex && t && <span>{targetText(ex, t)}</span>}
                </Link>
                <StepBox
                  value={it.sets}
                  less={`One set fewer of ${name}`}
                  more={`One more set of ${name}`}
                  onLess={it.sets > 1 ? () => setItems((items) => items.map((x, k) => (k === i ? { ...x, sets: x.sets - 1 } : x))) : undefined}
                  onMore={it.sets < MOST_SETS ? () => setItems((items) => items.map((x, k) => (k === i ? { ...x, sets: x.sets + 1 } : x))) : undefined}
                />
                <button className="x" aria-label={`Take ${name} out`} onClick={() => setItems((items) => tidySupersets(items.filter((_, k) => k !== i)))}>
                  <Glyph name="close" size={18} />
                </button>
              </div>
            </>
          )
        }}
      />
      <Rows className={r.items.length ? 'lined' : ''}>
        <AddRow onClick={add}>Add exercise</AddRow>
      </Rows>
      {(total > 0 || programmes.length > 0) && (
        <p className="under l flex gap-3">
          {total > 0 && (
            <i className="flex-none not-italic">
              {daysAgo(since)} · {total} {total === 1 ? 'set' : 'sets'}
            </i>
          )}
          {programmes.length > 0 && <span className="min-w-0 flex-1 truncate text-right">In {programmes.join(', ')}</span>}
        </p>
      )}

      {r.items.length > 0 && (
        <Lit ctr className="gap" onClick={() => begin(r)}>
          {active ? 'Back to the workout' : 'Start workout'}
        </Lit>
      )}
      {mine && (
        <Quiet
          bad={sure}
          onClick={() => {
            if (!sure) return setSure(true)
            remove(r.id)
            say(`${r.name || 'Workout'} deleted`)
            nav(-1)
          }}
        >
          {sure ? 'Tap again to delete it' : 'Delete workout'}
        </Quiet>
      )}
    </Screen>
  )
}
