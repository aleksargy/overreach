import { differenceInCalendarDays, format, parseISO } from 'date-fns'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { Sparkline } from '../../components/charts/primitives'
import { Glyph } from '../../components/icons/Glyph'
import { Obj } from '../../components/light/Obj'
import { Ring } from '../../components/light/Ring'
import { CUBES, drawCubes, type CubeGroup } from '../../components/light/rings'
import { Screen } from '../../components/ui/Screen'
import { toneOf } from '../../components/ui/Standout'
import { Cap, Empty, IconBtn, Lit, Row, Rows, SampleBadge, SearchField, Section, Segmented, Tag } from '../../components/ui/bits'
import { MUSCLES } from '../../data/exercises'
import { useStore } from '../../data/store'
import type { LiftGoal, Muscle, ProgrammeRun, Routine } from '../../data/types'
import { useUi } from '../../data/ui'
import { useWorld, type World } from '../../data/world'
import { fmt, numAndUnit } from '../../lib/format'
import { goalDay, goalProgress } from '../../lib/goals'
import {
  amount,
  focusOf,
  gainText,
  historyFor,
  lastDone,
  mainSets,
  nextRoutine,
  openRun,
  progressOf,
  recordsIn,
  setsOf,
  supersetTags,
  targetText,
  topOf,
  type Progress,
} from '../../lib/lift'
import { uid } from '../../lib/rng'
import { AddRow, EQUIPMENT_LABEL, GoalRow, MUSCLE_LABEL, MoveNote, SessionRow, SetCols, bodyKgOf, daysAgo, hasNote, inPlay, planOf, useBegin, workoutObject } from './parts'
import { ProgrammeList, WeekCubes, programmeWhen } from './ProgrammeScreen'

/** How long ago a workout was last done, in days; undefined if never. */
const sinceDone = (r: Routine, w: World) => {
  const last = lastDone(r, w.workouts)
  return last ? differenceInCalendarDays(w.now, parseISO(last.start)) : undefined
}

/** Make a blank workout of your own, in no programme, and open it to fill in. */
function useNewWorkout() {
  const save = useStore((s) => s.saveRoutine)
  const nav = useNavigate()
  return () => {
    const id = `r-${uid()}`
    save({ id, name: 'New workout', focus: '', items: [] })
    nav(`/lift/workout/${id}?new=1`)
  }
}

/**
 * Lifting: the sets of the workout up next going round its object, your workouts to switch it to, what to lift on each
 * exercise, the programme you're on with its goals, and how the weights are moving. Each thing is changed in one
 * place: a workout on its page (the pen), a lift on its page, the programme and its goals on the programme's.
 */
export function LiftScreen() {
  const w = useWorld()
  const active = useStore((s) => s.active)
  const create = useNewWorkout()
  const [params, setParams] = useSearchParams()
  const next = useMemo(() => nextRoutine(w.routines, w.workouts, w.programme), [w])
  // a workout or a programme that was made and left with nothing in it is tidied away on the way back here
  useEffect(() => {
    const { routines, programmes, deleteRoutine, deleteProgramme } = useStore.getState()
    for (const r of routines) if (!r.items.length) deleteRoutine(r.id)
    for (const p of programmes) if (!p.routineIds.length && !p.runs.length) deleteProgramme(p.id)
  }, [])
  const month = w.workouts.filter((x) => differenceInCalendarDays(w.now, parseISO(x.start)) < 28).length
  // the pick switches the workout shown, Next up until you pick another; the pick stays in the address, so it's still
  // there coming back from a lift's page
  const picked = w.routines.find((r) => r.id === params.get('w') && r.items.length)
  const shown = picked ?? next
  const p = w.programme
  const run = p && openRun(p)
  // lifts with a goal show under it, so they don't show again under Progress
  const goals = new Set((run?.goals ?? []).map((g) => g.exerciseId))
  // the ring: the sets of the workout in progress, lit as they're done, or of the one shown, a group a lift
  const groups: CubeGroup[] = active
    ? active.exercises.map((we) => ({ sets: mainSets(we.sets).length, done: mainSets(we.sets).filter((s) => s.done).length }))
    : (shown?.items ?? []).map((it) => ({ sets: it.sets, done: 0 }))
  return (
    <Screen
      hue="lift"
      title="Lift"
      sub={
        <>
          {w.workouts.length > 0 && `${month} ${month === 1 ? 'session' : 'sessions'} in 4 weeks`}
          {w.mode === 'sample' && <SampleBadge />}
        </>
      }
      actions={w.workouts.length > 0 && <IconBtn icon="list" label="History" to="/lift/history" />}
    >
      {p && run && (
        <Rows>
          <Row to={`/lift/programme/${p.id}`} title={p.name} sub={programmeWhen(p, w.now)} mid={<WeekCubes p={p} w={w} />} />
        </Rows>
      )}
      <Ring
        height={CUBES.h}
        draw={(back, front, t) => drawCubes(back, front, t, groups)}
        object={<Obj name={workoutObject(w, active ? active.routineId : shown?.id)} size={CUBES.size} top={CUBES.cy} />}
      />
      {active ? (
        <InProgress />
      ) : shown ? (
        <NextUp w={w} routine={shown} next={shown.id === next?.id} onPick={(id) => setParams(id === next?.id ? {} : { w: id }, { replace: true })} onNew={p ? undefined : create} />
      ) : (
        <>
          <Cap name="Start here" value="Make your first workout" size="word" />
          <Lit onClick={create} ctr>
            New workout
          </Lit>
        </>
      )}
      {w.news.lift && !active && <News w={w} />}
      {p && run && !!run.goals?.length && (
        <Section title="Goals" right={`by ${fmt(goalDay(p, run, w.now), 'd MMM')}`}>
          {run.goals.map((g) => (
            <GoalLine key={g.exerciseId} g={g} w={w} run={run} />
          ))}
        </Section>
      )}
      {!(p && run) && w.routines.some((r) => r.items.length) && (
        <Section title="Programmes">
          <ProgrammeList w={w} />
        </Section>
      )}
      <ProgressList w={w} skip={goals} />
      {w.workouts.length > 0 && (
        <Section title="Recent">
          <Rows>
            {w.workouts.slice(0, 3).map((x) => (
              <SessionRow key={x.id} x={x} w={w} records={recordsIn(x, w.workouts, w.exerciseById).length} />
            ))}
          </Rows>
        </Section>
      )}
    </Screen>
  )
}

/**
 * A workout: the one that's waited longest, or the one picked from your workouts, which are its name here. Under it,
 * Start, the pen to its page, where it's changed, and what to lift on every exercise.
 */
function NextUp({ w, routine, next, onPick, onNew }: { w: World; routine: Routine; next: boolean; onPick: (id: string) => void; onNew?: () => void }) {
  const begin = useBegin()
  const since = sinceDone(routine, w)
  // on a programme, its workouts in its order; the one shown is among them even when it's from outside it
  const list = inPlay(w).filter((r) => r.items.length)
  const options = (list.some((r) => r.id === routine.id) ? list : [routine, ...list]).map((r) => ({ value: r.id, label: r.name }))
  const sets = routine.items.reduce((a, it) => a + it.sets, 0)
  return (
    <>
      <Segmented
        kind="big"
        value={routine.id}
        options={options}
        onChange={onPick}
        more={
          // off a programme a new workout is made here; on one, it goes in from the programme's page
          onNew && (
            <button className="ib" aria-label="New workout" onClick={onNew}>
              <Glyph name="plus" size={22} width={2} />
            </button>
          )
        }
      />
      {/* one line: when it's too long for that, it's the muscles that are cut short */}
      <p className="under l flex gap-3">
        <i className="flex-none not-italic">
          {next ? 'Next up' : daysAgo(since)} · {sets} {sets === 1 ? 'set' : 'sets'}
        </i>
        <span className="min-w-0 flex-1 truncate text-right">{focusOf(routine, w.exerciseById)}</span>
      </p>
      <div className="startr">
        <span />
        <Lit onClick={() => begin(routine)} ctr>
          Start workout
        </Lit>
        <IconBtn icon="pen" label={`Change ${routine.name}`} to={`/lift/workout/${routine.id}`} />
      </div>
      <Targets w={w} routine={routine} />
    </>
  )
}

/**
 * A workout's exercises, each with its sets as columns of glass, the rule in play and the weight and reps to go for,
 * and the way to its page.
 */
function Targets({ w, routine }: { w: World; routine: Routine }) {
  // exercises done in turns are tagged A1, A2
  const tags = supersetTags(routine.items)
  // what each is to lift, with the belt shared between lifts done in turns
  const plan = useMemo(() => planOf(w, routine.items), [w, routine.items])
  const bodyKg = bodyKgOf(w)
  return (
    <Rows tight>
      {routine.items.map((it, i) => {
        const ex = w.exerciseById.get(it.exerciseId)
        const t = plan[i]
        if (!ex || !t) return null
        return (
          <Row
            key={`${it.exerciseId}-${i}`}
            to={`/lift/exercise/${ex.id}`}
            className="lrow"
            title={
              <>
                {tags[i] && <i className="st mr-2">{tags[i]}</i>}
                {ex.name}
              </>
            }
            sub={
              <>
                {it.sets} {it.sets === 1 ? 'set' : 'sets'}
                {hasNote(t) && (
                  <>
                    {' · '}
                    <MoveNote t={t} />
                  </>
                )}
              </>
            }
            mid={<SetCols ex={ex} sets={setsOf(t, it.sets)} bodyKg={bodyKg} />}
            value={targetText(ex, t)}
            chev={false}
          />
        )
      })}
    </Rows>
  )
}

/** A workout in progress: its sets round the ring as they're done, and the way back into it. */
function InProgress() {
  const active = useStore((s) => s.active)!
  const setOpen = useUi((s) => s.setWorkoutOpen)
  const done = active.exercises.reduce((a, we) => a + mainSets(we.sets).filter((s) => s.done).length, 0)
  const total = active.exercises.reduce((a, we) => a + mainSets(we.sets).length, 0)
  return (
    <>
      <Cap
        name="In progress"
        value={active.name}
        size="word"
        right={
          <span className="r">
            {done} of {total} sets
          </span>
        }
      />
      <Lit onClick={() => setOpen(true)} ctr>
        Back to the workout
      </Lit>
    </>
  )
}

/** The reading worth a look on a lift, said in yellow, and the way to the lift. */
function News({ w }: { w: World }) {
  const s = w.news.lift!
  const tone = toneOf(s)
  const id = s.key.startsWith('lift-') ? s.key.slice(5) : undefined
  return (
    <Rows className="gap">
      <Row to={id && `/lift/exercise/${id}`} title={<span className={tone}>{s.value}</span>} sub={<i className={`not-italic ${tone}`}>{s.text}</i>} />
    </Rows>
  )
}

/** A goal as it stands: the set it's for, how far there by estimated max, and Behind or Done when it is. Read here, changed on the programme's page. */
function GoalLine({ g, w, run }: { g: LiftGoal; w: World; run: ProgrammeRun }) {
  const ex = w.exerciseById.get(g.exerciseId)
  if (!ex) return null
  const at = goalProgress(g, ex, historyFor(ex.id, w.workouts), run, w.now, bodyKgOf(w))
  return <GoalRow ex={ex} at={at} set={g} tag={at.pace === 'behind' && <Tag kind="b">Behind</Tag>} />
}

/**
 * The lifts you do most, each with its estimated max over eight weeks as a line of light, its best set last time and
 * what that's gained: weight, or reps at the same weight. A lift with a goal is under the goal instead.
 */
function ProgressList({ w, skip }: { w: World; skip: Set<string> }) {
  const all = useMemo(() => progressOf(w.workouts, w.exerciseById, w.now, 8, bodyKgOf(w)), [w])
  const list = all.filter((p) => !skip.has(p.ex.id)).slice(0, 5)
  if (!list.length) return null
  return (
    <Section title="Progress" right={<Link to="/lift/exercises">All lifts</Link>}>
      <Rows>
        {list.map((p) => (
          <Row
            key={p.ex.id}
            to={`/lift/exercise/${p.ex.id}`}
            title={p.ex.name}
            sub={p.now}
            mid={<Rise values={p.points.filter((x) => x.t >= w.now.getTime() - 56 * 86_400_000).map((x) => x.v)} />}
            value={gainText(p.ex, p.gain) || 'Holding'}
            valueClass={gainTone(p)}
            chev={false}
          />
        ))}
      </Rows>
    </Section>
  )
}

/** green or red only when the line agrees: more weight for fewer reps isn't a gain until the reps are back */
const gainTone = (p: Progress) => (p.gain.d > 0 && p.moved >= 0 ? 'good' : p.gain.d < 0 && p.moved <= 0 ? 'bad' : 'soft')

/**
 * Each session's estimated max as a small line, the latest a light. It fills the height when the lift has moved a
 * twentieth or more, and is flatter for less, so a rep here and there doesn't read as a climb.
 */
function Rise({ values }: { values: number[] }) {
  if (values.length < 2) return null
  const lo = Math.min(...values)
  const hi = Math.max(...values)
  const span = Math.max(hi - lo, hi * 0.05) || 1
  return (
    <span className="rise">
      <Sparkline values={values} height={40} thin min={(hi + lo) / 2 - span / 2} max={(hi + lo) / 2 + span / 2} />
    </span>
  )
}

/** Every session you've logged, newest first, by month. */
export function LiftHistoryScreen() {
  const w = useWorld()
  const groups = useMemo(() => {
    const out = new Map<string, typeof w.workouts>()
    for (const x of w.workouts) {
      const k = format(parseISO(x.start), 'MMMM yyyy')
      out.set(k, [...(out.get(k) ?? []), x])
    }
    return [...out.entries()]
  }, [w])
  const records = useMemo(() => new Map(w.workouts.map((x) => [x.id, recordsIn(x, w.workouts, w.exerciseById).length])), [w])
  const n = w.workouts.length
  return (
    <Screen hue="lift" back title="History" sub={n > 0 && `${n} ${n === 1 ? 'session' : 'sessions'}`}>
      {!n && <Empty title="Nothing yet" />}
      {groups.map(([k, list]) => (
        <Section key={k} title={k} right={`${list.length} ${list.length === 1 ? 'session' : 'sessions'}`}>
          <Rows>
            {list.map((x) => (
              <SessionRow key={x.id} x={x} w={w} records={records.get(x.id)} />
            ))}
          </Rows>
        </Section>
      ))}
    </Screen>
  )
}

/** Every exercise, the ones you've done lately first. */
export function ExercisesScreen() {
  const w = useWorld()
  const open = useUi((s) => s.open)
  const [q, setQ] = useState('')
  const [muscle, setMuscle] = useState<Muscle | 'all'>('all')
  const stats = useMemo(() => {
    const out = new Map<string, { last: string; top: number }>()
    for (const ex of w.exercises) {
      const h = historyFor(ex.id, w.workouts)
      if (h.length) out.set(ex.id, { last: h[0].date, top: topOf(ex, h[0].sets) })
    }
    return out
  }, [w])
  const list = w.exercises
    .filter((e) => (muscle === 'all' || e.muscle === muscle) && e.name.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => (stats.get(b.id)?.last ?? '').localeCompare(stats.get(a.id)?.last ?? '') || a.name.localeCompare(b.name))
  return (
    <Screen hue="lift" back title="Lifts" actions={<IconBtn icon="plus" label="New exercise" lit onClick={() => open({ type: 'exercise', name: q.trim() || undefined })} />}>
      <SearchField value={q} onChange={setQ} label="Search exercises" />
      <Segmented kind="pick" value={muscle} options={[{ value: 'all' as const, label: 'All' }, ...MUSCLES.map((m) => ({ value: m.key, label: m.label }))]} onChange={setMuscle} />
      <Rows tight>
        {list.map((e) => {
          const st = stats.get(e.id)
          const [value, unit] = st && st.top > 0 ? numAndUnit(amount(e, st.top)) : []
          return (
            <Row
              key={e.id}
              to={`/lift/exercise/${e.id}`}
              title={e.name}
              sub={`${MUSCLE_LABEL[e.muscle]} · ${EQUIPMENT_LABEL[e.equipment]}${st ? ` · ${format(parseISO(st.last), 'd MMM')}` : ''}`}
              value={value}
              unit={unit}
            />
          )
        })}
        {!list.length && q.trim() && <AddRow onClick={() => open({ type: 'exercise', name: q.trim() })}>New exercise: {q.trim()}</AddRow>}
      </Rows>
    </Screen>
  )
}
