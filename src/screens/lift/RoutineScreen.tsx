import { differenceInCalendarDays, parseISO } from 'date-fns'
import { X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { Screen } from '../../components/ui/Screen'
import { Empty } from '../../components/ui/bits'
import { useStore } from '../../data/store'
import type { RoutineItem } from '../../data/types'
import { useUi } from '../../data/ui'
import { useWorld } from '../../data/world'
import { focusOf, lastDone, supersetTags, targetText, tidySupersets, toggleSuperset } from '../../lib/lift'
import { uid } from '../../lib/rng'
import { AddRow, Sortable, StepBox, SupersetLink, TitleField, daysAgo, planOf, useBegin } from './parts'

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
      <Screen title="Workout" back>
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

  return (
    <Screen title={r.name || 'Workout'} back bare>
      <div className="label">{[focusOf(r, w.exerciseById), daysAgo(since)].filter(Boolean).join(' · ')}</div>
      <TitleField value={r.name} onChange={(name) => save({ ...latest(), name })} label="Workout" fresh={params.get('new') === '1'} />

      <section className="tile mt-4 pb-1 pt-1.5">
        {r.items.length > 0 && (
          <div className="flex justify-end pr-10 pt-1">
            <span className="label w-[108px] text-center">Sets</span>
          </div>
        )}
        <Sortable
          items={r.items}
          keyOf={(_, i) => keys[i]}
          label={(it) => w.exerciseById.get(it.exerciseId)?.name ?? 'exercise'}
          onOrder={(items) => save({ ...latest(), items: tidySupersets(items) })}
          row={(it, at, handle) => {
            const i = at.index
            const ex = w.exerciseById.get(it.exerciseId)
            const t = plan[i]
            const name = ex?.name ?? 'Exercise'
            return (
              <>
                <div className="flex items-center gap-3 py-3.5">
                  {handle}
                  <Link to={`/lift/exercise/${it.exerciseId}`} className="press min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-bold leading-5">
                      {tags[i] && <span className="mr-1.5 text-strength">{tags[i]}</span>}
                      {name}
                    </span>
                    {ex && t && <span className="block truncate text-[12.5px] leading-[18px] text-fg-3">{targetText(ex, t)}</span>}
                  </Link>
                  <StepBox
                    value={it.sets}
                    less={`One set fewer of ${name}`}
                    more={`One more set of ${name}`}
                    onLess={it.sets > 1 ? () => setItems((items) => items.map((x, k) => (k === i ? { ...x, sets: x.sets - 1 } : x))) : undefined}
                    onMore={it.sets < MOST_SETS ? () => setItems((items) => items.map((x, k) => (k === i ? { ...x, sets: x.sets + 1 } : x))) : undefined}
                  />
                  <button
                    aria-label={`Take ${name} out`}
                    onClick={() => setItems((items) => tidySupersets(items.filter((_, k) => k !== i)))}
                    className="press -mr-1.5 grid h-9 w-7 shrink-0 place-items-center text-fg-3"
                  >
                    <X size={15} strokeWidth={2.2} />
                  </button>
                </div>
                {/* the line to the next one, and on it the link that has the two done in turns */}
                {!at.last && (
                  <div className="relative h-px bg-ink-2">
                    {!at.moving && (
                      <SupersetLink
                        linked={!!it.superset && it.superset === r.items[i + 1]?.superset}
                        onToggle={() => setItems((items) => toggleSuperset(items, i, uid))}
                        above={name}
                        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
                      />
                    )}
                  </div>
                )}
              </>
            )
          }}
        />
        <AddRow onClick={add} className={r.items.length ? 'border-t border-ink-2' : ''}>
          Add exercise
        </AddRow>
      </section>
      {(total > 0 || programmes.length > 0) && (
        <div className="flex justify-between gap-3 px-1 pt-2.5">
          <span className="label">{total > 0 && `${total} sets`}</span>
          {programmes.length > 0 && <span className="label truncate">In {programmes.join(', ')}</span>}
        </div>
      )}

      {r.items.length > 0 && (
        <button onClick={() => begin(r)} className="btn-primary mt-5 w-full">
          {active ? 'Back to your workout' : 'Start workout'}
        </button>
      )}
      {mine && (
        <button
          onClick={() => {
            if (!sure) return setSure(true)
            remove(r.id)
            say(`${r.name || 'Workout'} deleted`)
            nav(-1)
          }}
          className={`press mt-2 h-11 w-full rounded-full text-[14px] font-semibold ${sure ? 'bg-bad text-ink-0' : 'text-fg-3'}`}
        >
          {sure ? 'Tap again to delete it' : 'Delete workout'}
        </button>
      )}
    </Screen>
  )
}
