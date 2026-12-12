import { Plus, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { MuscleFigure } from '../../components/charts/MuscleFigure'
import { Screen } from '../../components/ui/Screen'
import { Empty, Section } from '../../components/ui/bits'
import { useStore } from '../../data/store'
import type { Exercise, LiftGoal, Programme, ProgrammeRun, SetEntry } from '../../data/types'
import { useUi } from '../../data/ui'
import { useWorld, type World } from '../../data/world'
import { goalDay, goalProgress, isStretch, liftsOf, mainLiftsOf, nudge, suggestGoal } from '../../lib/goals'
import { doneThisWeek, focusOf, historyFor, musclesOf, nextRoutine, openRun, perWeekOf, routinesOf, sessionsByWeek, setText, weekOfRun, type ExerciseSession } from '../../lib/lift'
import { fmt } from '../../lib/format'
import { uid } from '../../lib/rng'
import { AddRow, MUSCLE_LABEL, Sortable, StepBox, TitleField, bodyKgOf } from './parts'

/** a new programme runs this many weeks until you say otherwise */
export const DEFAULT_WEEKS = 10
/** the longest a programme can run */
const MOST_WEEKS = 52

/** Where you are in a programme you're on: "Week 3 of 10", "Week 3" with no end, or "10 weeks done" once they're up. */
export function programmeWhen(p: Programme, now: Date): string {
  const run = openRun(p)
  if (!run) return ''
  const week = weekOfRun(run, now)
  if (p.weeks && week > p.weeks) return `${p.weeks} weeks done`
  return p.weeks ? `Week ${week} of ${p.weeks}` : `Week ${week}`
}

/** A programme you're not on, in a few words: "3 a week · last run Jun–Aug", or "3 workouts · 10 weeks" before it's run. */
export function programmeMeta(p: Programme, w: World): string {
  const last = [...p.runs].reverse().find((r) => r.end)
  if (last) {
    const from = fmt(last.start, 'MMM')
    const to = fmt(last.end!, 'MMM')
    return `${perWeekOf(p, w.routines, w.workouts, w.now)} a week · last run ${from === to ? from : `${from}–${to}`}`
  }
  const n = routinesOf(p, w.routines).length
  return [n > 0 && `${n} ${n === 1 ? 'workout' : 'workouts'}`, p.weeks ? `${p.weeks} weeks` : 'no end'].filter(Boolean).join(' · ')
}

/**
 * This week's sessions against what a week of it usually is, as short capsules: solid for each one done, graphite for
 * each to go. (Not dots: three dots in a corner read as a menu.)
 */
export function WeekBars({ p, w }: { p: Programme; w: World }) {
  const done = doneThisWeek(p, w.routines, w.workouts, w.now)
  const usual = perWeekOf(p, w.routines, w.workouts, w.now)
  return (
    <span role="img" aria-label={`${done} of ${usual} this week`} className="flex shrink-0 items-center gap-1">
      {Array.from({ length: Math.max(done, usual) }, (_, i) => (
        <span key={i} className={`h-1.5 w-[18px] rounded-full ${i < done ? 'bg-strength' : 'bg-ink-3'}`} />
      ))}
    </span>
  )
}

/**
 * A run of a programme week by week: a column for each week, a capsule for each session a week of it usually is,
 * solid for each one done; faint for the weeks still to come.
 */
function RunWeeks({ p, run, w, perWeek }: { p: Programme; run: ProgrammeRun; w: World; perWeek: number }) {
  const counts = sessionsByWeek(p, run, w.routines, w.workouts, w.now)
  // a run that's over is the weeks it ran, not the weeks it was meant to
  const weeks = run.end ? counts.length : Math.max(counts.length, p.weeks ?? 0)
  const done = counts.reduce((a, b) => a + b, 0)
  return (
    <div
      role="img"
      aria-label={`${done} ${done === 1 ? 'session' : 'sessions'} in ${counts.length} ${counts.length === 1 ? 'week' : 'weeks'}`}
      className={`mt-4 flex items-end ${weeks > 16 ? 'gap-0.5' : 'gap-1.5'}`}
    >
      {Array.from({ length: weeks }, (_, i) => (
        <div key={i} className="flex min-w-0 flex-1 flex-col-reverse gap-1">
          {Array.from({ length: Math.max(perWeek, counts[i] ?? 0) }, (_, j) => (
            <span key={j} className={`h-1.5 rounded-full ${j < (counts[i] ?? 0) ? 'bg-strength' : i < counts.length ? 'bg-strength/[0.22]' : 'bg-ink-2'}`} />
          ))}
        </div>
      ))}
    </div>
  )
}

/**
 * What a week of a programme works: a body from the front and from behind, each muscle filled by its sets a week,
 * and the sets beside it, the most worked first. A muscle the programme leaves out stays graphite and isn't listed.
 */
function Muscles({ p, w, perWeek }: { p: Programme; w: World; perWeek: number }) {
  const week = useMemo(() => musclesOf(p, w.routines, w.exerciseById, perWeek), [p, w.routines, w.exerciseById, perWeek])
  const shown = week.list.filter((m) => Math.round(m.sets) > 0)
  if (!shown.length) return null
  const sets = Object.fromEntries(week.list.map((m) => [m.muscle, m.sets]))
  return (
    <Section title="Sets a week" action={<span className="label">{Math.round(week.total)}</span>}>
      <div className="grid grid-cols-[92px_92px_minmax(0,1fr)] items-start gap-1.5">
        {(['front', 'back'] as const).map((side) => (
          <figure key={side} className="flex flex-col items-center gap-1.5">
            <MuscleFigure side={side} sets={sets} className="w-full" />
            <figcaption className="text-[11px] font-semibold leading-none text-fg-4">{side === 'front' ? 'Front' : 'Back'}</figcaption>
          </figure>
        ))}
        <div className="flex flex-col gap-[3px] pl-2.5">
          {shown.map((m) => (
            <div key={m.muscle} className="flex items-baseline justify-between gap-2 text-[13px] font-semibold leading-[18px] text-fg-2">
              <span className="truncate">{MUSCLE_LABEL[m.muscle]}</span>
              <span className="num text-[15px] text-fg">{Math.round(m.sets)}</span>
            </div>
          ))}
        </div>
      </div>
    </Section>
  )
}

/** A set as a goal says it: "82.5 × 6", or "+10 × 6" for weight added to you. */
export const goalText = (ex: Exercise, x: { kg: number; reps: number }) => setText(ex, { id: '', kind: 'working', kg: x.kg, reps: x.reps, done: true } as SetEntry)

/** How a goal ended in a run that's over: from where it stood to it, the best set since, and a track between them. */
function GoalRow({ g, w, run }: { g: LiftGoal; w: World; run: ProgrammeRun }) {
  const ex = w.exerciseById.get(g.exerciseId)
  if (!ex) return null
  const at = goalProgress(g, ex, historyFor(ex.id, w.workouts), run, w.now, bodyKgOf(w))
  return (
    <div className="py-3">
      <div className="flex items-center gap-3">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-bold leading-5">{ex.name}</span>
          <span className="meta block truncate">
            {goalText(ex, g.from)} → {goalText(ex, g)}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1">
          <span className={`num text-[17px] leading-[1.25] ${at.done ? 'text-football' : ''}`}>{goalText(ex, at.now)}</span>
          {at.done && <span className="pill [--p:var(--football)]">Done</span>}
        </span>
      </div>
      <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-strength/[0.16]">
        <div className={`h-full rounded-full ${at.done ? 'bg-football' : 'bg-strength'}`} style={{ width: `${(at.done ? 1 : at.share) * 100}%` }} />
      </div>
    </div>
  )
}

/**
 * The runs of a programme that are over, the latest first: when each ran, its weeks as columns of sessions, how many
 * sessions that came to, and how each of its goals ended up.
 */
function PastRuns({ p, w, perWeek }: { p: Programme; w: World; perWeek: number }) {
  const over = p.runs.filter((r) => r.end).reverse()
  if (!over.length) return null
  return (
    <Section title={over.length === 1 ? 'Last run' : 'Past runs'}>
      <div className="list">
        {over.map((run) => {
          const sessions = sessionsByWeek(p, run, w.routines, w.workouts, w.now).reduce((a, b) => a + b, 0)
          return (
            <div key={run.start} className="py-3 first:pt-0 last:pb-0">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-[15px] font-bold leading-5">
                  {fmt(run.start, 'd MMM')} – {fmt(run.end!, 'd MMM yy')}
                </span>
                <span className="meta shrink-0">
                  {sessions} {sessions === 1 ? 'session' : 'sessions'}
                </span>
              </div>
              <RunWeeks p={p} run={run} w={w} perWeek={perWeek} />
              {!!run.goals?.length && (
                <div className="list mt-2">
                  {run.goals.map((g) => (
                    <GoalRow key={g.exerciseId} g={g} w={w} run={run} />
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </Section>
  )
}

/** Make a programme, ten weeks with nothing in it yet, and open it to fill in. */
export function useNewProgramme() {
  const save = useStore((s) => s.saveProgramme)
  const nav = useNavigate()
  return () => {
    const id = `p-${uid()}`
    save({ id, name: 'New programme', routineIds: [], weeks: DEFAULT_WEEKS, runs: [] })
    nav(`/lift/programme/${id}?new=1`)
  }
}

/**
 * Your programmes as rows, the latest run first, each with Start, and a new one at the foot. Starting one ends the one
 * you're on, so with one running it takes a second tap. Started, it's the Lift tab you go to.
 */
export function ProgrammeList({ w, except }: { w: World; except?: string }) {
  const start = useStore((s) => s.startProgramme)
  const create = useNewProgramme()
  const nav = useNavigate()
  const [sure, setSure] = useState<string>()
  const last = (p: Programme) => p.runs[p.runs.length - 1]?.start ?? ''
  const list = w.programmes.filter((p) => p.id !== except && (p.routineIds.length || p.runs.length)).sort((a, b) => last(b).localeCompare(last(a)))
  return (
    <>
      {list.length > 0 && (
        <div className="list -mt-1">
          {list.map((p) => {
            const on = w.programme?.id === p.id
            const asked = sure === p.id
            return (
              <div key={p.id} className="flex items-center gap-3 py-3">
                <Link to={`/lift/programme/${p.id}`} className="press min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-bold leading-5">{p.name}</span>
                  <span className="meta block truncate">{on ? programmeWhen(p, w.now) : programmeMeta(p, w)}</span>
                </Link>
                {on ? (
                  <span className="pill [--p:var(--strength)]">On it</span>
                ) : (
                  p.routineIds.length > 0 && (
                    <button
                      onClick={() => {
                        if (w.programme && !asked) return setSure(p.id)
                        start(p)
                        nav('/lift')
                      }}
                      className={`chip h-9 shrink-0 px-4 text-[13.5px] font-bold ${asked ? '!bg-bad !text-ink-0' : 'text-fg'}`}
                    >
                      {asked ? 'Tap again' : 'Start'}
                    </button>
                  )
                )}
              </div>
            )
          })}
        </div>
      )}
      <AddRow onClick={create} className={`-mb-1.5 ${list.length ? 'border-t border-ink-2' : '-mt-1'}`}>
        New programme
      </AddRow>
    </>
  )
}

/**
 * One programme, changed where you see it: its name, its weeks so far, the goals for the run you're on (moved a step
 * at a time), its workouts in order (hold one by its handle to move it) and how many weeks it runs, what a week of it
 * works, the runs before, and your other programmes. How often a week it comes round isn't set: it's what your weeks
 * of it have been (`perWeekOf`).
 */
export function ProgrammeScreen() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const w = useWorld()
  const nav = useNavigate()
  const save = useStore((s) => s.saveProgramme)
  const remove = useStore((s) => s.deleteProgramme)
  const start = useStore((s) => s.startProgramme)
  const stop = useStore((s) => s.stopProgramme)
  const say = useUi((s) => s.say)
  const [sure, setSure] = useState<'stop' | 'delete' | null>(null)
  const p = w.programmes.find((x) => x.id === id)
  if (!p) {
    return (
      <Screen title="Programme" back>
        <Empty title="Not found" />
      </Screen>
    )
  }
  // the programme as it stands now, not as it stood when this was drawn
  const latest = () => useStore.getState().programmes.find((x) => x.id === p.id) ?? p
  const change = (patch: Partial<Programme>) => save({ ...latest(), ...patch })
  const running = w.programme?.id === p.id
  const run = openRun(p)
  const over = !!run && !!p.weeks && weekOfRun(run, w.now) > p.weeks
  const ready = routinesOf(p, w.routines).some((r) => r.items.length)
  // on sample data the sample lifter's programme shows too: changed, it's yours, but theirs isn't yours to delete
  const mine = useStore.getState().programmes.some((x) => x.id === p.id)
  const perWeek = perWeekOf(p, w.routines, w.workouts, w.now)
  // a new length moves the day the run's goals are for with it
  const setWeeks = (weeks: number) => {
    const now = latest()
    const open = openRun(now)
    const next = { ...now, weeks }
    save(open?.goals?.length ? { ...next, runs: next.runs.map((r) => (r === open ? { ...r, goals: r.goals!.map((g) => ({ ...g, by: goalDay(next, r, w.now) })) } : r)) } : next)
  }

  return (
    <Screen title={p.name || 'Programme'} back bare>
      <div className="label">{running ? programmeWhen(p, w.now) : programmeMeta(p, w)}</div>
      <TitleField value={p.name} onChange={(name) => change({ name })} label="Programme" fresh={params.get('new') === '1'} />
      {running && run && <RunWeeks p={p} run={run} w={w} perWeek={perWeek} />}
      {running && run && <Goals p={p} run={run} w={w} />}
      <Workouts p={p} w={w} running={running} change={change} latest={latest} setWeeks={setWeeks} />
      {ready && <Muscles p={p} w={w} perWeek={perWeek} />}
      <PastRuns p={p} w={w} perWeek={perWeek} />
      <Section title="Other programmes">
        <ProgrammeList w={w} except={p.id} />
      </Section>
      {ready && (!running || over) && (
        <button
          onClick={() => {
            start(p)
            nav('/lift')
          }}
          className="btn-primary mt-5 w-full"
        >
          {p.runs.length ? 'Run again' : 'Start programme'}
        </button>
      )}
      {running ? (
        <button
          onClick={() => {
            if (sure !== 'stop') return setSure('stop')
            stop(p)
            setSure(null)
          }}
          className={`press mt-2 h-11 w-full rounded-full text-[14px] font-semibold ${sure === 'stop' ? 'bg-bad text-ink-0' : 'text-fg-3'}`}
        >
          {sure === 'stop' ? 'Tap again to stop it' : 'Stop programme'}
        </button>
      ) : (
        mine && (
          <button
            onClick={() => {
              if (sure !== 'delete') return setSure('delete')
              remove(p.id)
              say(`${p.name || 'Programme'} deleted`)
              nav(-1)
            }}
            className={`press mt-2 h-11 w-full rounded-full text-[14px] font-semibold ${sure === 'delete' ? 'bg-bad text-ink-0' : 'text-fg-3'}`}
          >
            {sure === 'delete' ? 'Tap again to delete it' : 'Delete programme'}
          </button>
        )
      )}
    </Screen>
  )
}

/**
 * The goals for the run you're on, changed here and only here: each a step heavier or lighter, never down to where
 * the lift stood, taken off with its ×, and one more from a lift in the programme with a session to go from,
 * suggested for you (each workout's first lift offered first). A goal that needs more than the lift's been doing is a
 * stretch.
 */
function Goals({ p, run, w }: { p: Programme; run: ProgrammeRun; w: World }) {
  const save = useStore((s) => s.setGoals)
  const [adding, setAdding] = useState(false)
  const bodyKg = bodyKgOf(w)
  const goals = run.goals ?? []
  const by = goalDay(p, run, w.now)
  const lifts = useMemo(() => {
    const main = mainLiftsOf(p, w.routines, w.exerciseById)
    return liftsOf(p, w.routines, w.exerciseById)
      .map((ex) => ({ ex, history: historyFor(ex.id, w.workouts), main: main.includes(ex) }))
      .filter((l) => l.history.length)
      .sort((a, b) => Number(b.main) - Number(a.main))
  }, [p, w])
  const free = lifts.filter((l) => !goals.some((g) => g.exerciseId === l.ex.id))
  if (!goals.length && !free.length) return null
  const put = (list: LiftGoal[]) => save(p, list)
  const historyOf = (id: string) => lifts.find((l) => l.ex.id === id)?.history ?? []
  return (
    <section className="tile mt-4 pb-1">
      <h2 className="t-section">Goals · by {fmt(by, 'EEE d MMM')}</h2>
      {goals.length > 0 && (
        <div className="list mt-1">
          {goals.map((g) => {
            const ex = w.exerciseById.get(g.exerciseId)
            return (
              ex && (
                <GoalEdit
                  key={g.exerciseId}
                  g={g}
                  ex={ex}
                  history={historyOf(ex.id)}
                  bodyKg={bodyKg}
                  onChange={(x) => put(goals.map((y) => (y.exerciseId === x.exerciseId ? x : y)))}
                  onRemove={() => put(goals.filter((y) => y.exerciseId !== g.exerciseId))}
                />
              )
            )
          })}
        </div>
      )}
      {free.length > 0 && (
        <AddRow onClick={() => setAdding(!adding)} open={adding} className={goals.length ? 'border-t border-ink-2' : 'mt-1'}>
          Add a goal
        </AddRow>
      )}
      {adding && free.length > 0 && (
        <div className="flex flex-wrap gap-2 pb-3">
          {free.map(({ ex, history }) => (
            <button
              key={ex.id}
              onClick={() => {
                const g = suggestGoal(ex, history, { now: w.now, by, bodyKg })
                if (g) put([...goals, g])
                if (free.length === 1) setAdding(false)
              }}
              className="chip"
            >
              {ex.name}
            </button>
          ))}
        </div>
      )}
    </section>
  )
}

function GoalEdit({
  g,
  ex,
  history,
  bodyKg,
  onChange,
  onRemove,
}: {
  g: LiftGoal
  ex: Exercise
  history: ExerciseSession[]
  bodyKg?: number
  onChange: (g: LiftGoal) => void
  onRemove: () => void
}) {
  const lighter = nudge(g, ex, -1, bodyKg)
  return (
    <div className="flex items-center gap-2 py-3">
      <Link to={`/lift/exercise/${ex.id}`} className="press min-w-0 flex-1">
        <span className="block truncate text-[15px] font-bold leading-5">{ex.name}</span>
        <span className="flex min-w-0 items-center gap-1.5 text-[12.5px] leading-[18px] text-fg-3">
          <span className="truncate">from {goalText(ex, g.from)}</span>
          {isStretch(g, ex, history, bodyKg) && <span className="pill py-0 leading-[18px] [--p:var(--strength)]">Stretch</span>}
        </span>
      </Link>
      <StepBox
        wide
        value={goalText(ex, g)}
        less={`${ex.name} goal a step lighter`}
        more={`${ex.name} goal a step heavier`}
        onLess={lighter === g ? undefined : () => onChange(lighter)}
        onMore={() => onChange(nudge(g, ex, 1, bodyKg))}
      />
      <button aria-label={`No goal for ${ex.name}`} onClick={onRemove} className="press -mr-1.5 grid h-9 w-7 shrink-0 place-items-center text-fg-3">
        <X size={15} strokeWidth={2.2} />
      </button>
    </div>
  )
}

/**
 * A programme's workouts in the order they come round: hold one by its handle to move it, its × takes it out (it
 * stays saved), and Add workout puts in one of yours or a new one. Its length sits under them.
 */
function Workouts({
  p,
  w,
  running,
  change,
  latest,
  setWeeks,
}: {
  p: Programme
  w: World
  running: boolean
  change: (patch: Partial<Programme>) => void
  latest: () => Programme
  setWeeks: (weeks: number) => void
}) {
  const saveRoutine = useStore((s) => s.saveRoutine)
  const nav = useNavigate()
  const [adding, setAdding] = useState(false)
  const list = routinesOf(p, w.routines)
  const next = running ? nextRoutine(w.routines, w.workouts, p) : undefined
  const others = w.routines.filter((r) => r.items.length && !p.routineIds.includes(r.id))
  const fresh = () => {
    const id = `r-${uid()}`
    saveRoutine({ id, name: 'New workout', focus: '', items: [] })
    change({ routineIds: [...latest().routineIds, id] })
    nav(`/lift/workout/${id}?new=1`)
  }
  const weeks = p.weeks ?? DEFAULT_WEEKS
  return (
    <section className="tile mt-2.5 pb-0">
      <h2 className="t-section mb-1">Workouts</h2>
      <Sortable
        items={list}
        keyOf={(r) => r.id}
        label={(r) => r.name}
        onOrder={(l) => change({ routineIds: l.map((r) => r.id) })}
        row={(r, at, handle) => (
          <>
            <div className="flex items-center gap-3 py-3">
              {handle}
              <Link to={`/lift/workout/${r.id}`} className="press min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="truncate text-[15px] font-bold leading-5">{r.name}</span>
                  {next?.id === r.id && <span className="pill shrink-0 [--p:var(--strength)]">Next</span>}
                </span>
                {r.items.length > 0 && <span className="meta block truncate">{focusOf(r, w.exerciseById)}</span>}
              </Link>
              <button
                aria-label={`Take ${r.name} out of ${p.name}`}
                onClick={() => change({ routineIds: latest().routineIds.filter((x) => x !== r.id) })}
                className="press -mr-1.5 grid h-9 w-7 shrink-0 place-items-center text-fg-3"
              >
                <X size={15} strokeWidth={2.2} />
              </button>
            </div>
            {!at.last && <div className="h-px bg-ink-2" />}
          </>
        )}
      />
      <AddRow onClick={() => (others.length ? setAdding(!adding) : fresh())} open={adding} className={list.length ? 'border-t border-ink-2' : ''}>
        Add workout
      </AddRow>
      {adding && (
        <div className="flex flex-wrap gap-2 pb-3">
          {others.map((r) => (
            <button key={r.id} onClick={() => change({ routineIds: [...latest().routineIds, r.id] })} className="chip">
              {r.name}
            </button>
          ))}
          <button onClick={fresh} className="chip border-[1.5px] border-dashed border-line-2 !bg-transparent text-fg-3">
            <Plus size={14} strokeWidth={2.2} /> New workout
          </button>
        </div>
      )}
      <div className="flex items-center justify-between gap-3 border-t border-ink-2 py-2.5">
        <h3 className="t-name">Length</h3>
        <span className="flex items-center gap-2">
          <StepBox
            value={weeks}
            less="A week shorter"
            more="A week longer"
            onLess={weeks > 1 ? () => setWeeks(weeks - 1) : undefined}
            onMore={weeks < MOST_WEEKS ? () => setWeeks(weeks + 1) : undefined}
          />
          <span className="label">weeks</span>
        </span>
      </div>
    </section>
  )
}
