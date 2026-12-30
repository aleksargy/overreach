import { Fragment, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { MuscleFigure } from '../../components/charts/MuscleFigure'
import { Glyph } from '../../components/icons/Glyph'
import { useMeasure } from '../../components/light/Drawn'
import { Cube, Cubes } from '../../components/ui/Cube'
import { Screen } from '../../components/ui/Screen'
import { Sheet } from '../../components/ui/Sheet'
import { Empty, Lit, Press, Quiet, Row, Rows, Section, Tag } from '../../components/ui/bits'
import { useStore } from '../../data/store'
import type { Exercise, LiftGoal, Programme, ProgrammeRun } from '../../data/types'
import { useUi } from '../../data/ui'
import { useWorld, type World } from '../../data/world'
import { goalDay, goalProgress, isStretch, liftsOf, mainLiftsOf, nudge, suggestGoal } from '../../lib/goals'
import { doneThisWeek, fmtKg, focusOf, historyFor, musclesOf, nextRoutine, openRun, perWeekOf, routinesOf, sessionsByWeek, weekOfRun, type ExerciseSession } from '../../lib/lift'
import { fmt } from '../../lib/format'
import { uid } from '../../lib/rng'
import { AddRow, GoalRow, MUSCLE_LABEL, Sortable, StepBox, TitleField, bodyKgOf, goalText } from './parts'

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

/** This week's sessions against what a week of it usually is, as cubes: lit for each one done, glass for each to go. */
export function WeekCubes({ p, w }: { p: Programme; w: World }) {
  const done = doneThisWeek(p, w.routines, w.workouts, w.now)
  const usual = perWeekOf(p, w.routines, w.workouts, w.now)
  return (
    <span role="img" aria-label={`${done} of ${usual} this week`} className="flex flex-none">
      <Cubes n={Math.max(done, usual)} done={done} size={17} />
    </span>
  )
}

/** the room a week's column needs beside the next one */
const WEEK_GAP = 3

/**
 * A run of a programme week by week: a column for each week, a cube for each session a week of it usually is, lit
 * for each one done; glass for the weeks still to come, and dim for what a week gone by left undone. The cubes are as
 * big as fit across, and under 15 px only the first week, this one and the last carry their number.
 */
function RunWeeks({ p, run, w, perWeek }: { p: Programme; run: ProgrammeRun; w: World; perWeek: number }) {
  const [ref, width] = useMeasure<HTMLDivElement>()
  const counts = sessionsByWeek(p, run, w.routines, w.workouts, w.now)
  // a run that's over is the weeks it ran, not the weeks it was meant to
  const weeks = run.end ? counts.length : Math.max(counts.length, p.weeks ?? 0)
  const done = counts.reduce((a, b) => a + b, 0)
  // the week you're in, while the run's still going
  const now = run.end ? -1 : counts.length - 1
  const size = Math.max(4, Math.min(17, Math.floor(((width || 342) - (weeks - 1) * WEEK_GAP) / Math.max(1, weeks))))
  return (
    <div
      ref={ref}
      role="img"
      aria-label={`${done} ${done === 1 ? 'session' : 'sessions'} in ${counts.length} ${counts.length === 1 ? 'week' : 'weeks'}`}
      className={`weeks ${size < 15 ? 'many' : ''}`}
    >
      {Array.from({ length: weeks }, (_, i) => {
        const n = Math.max(perWeek, counts[i] ?? 0)
        return (
          <span key={i} className={i === now ? 'now' : undefined}>
            {/* the ones done fill from the foot */}
            {Array.from({ length: n }, (_, j) => n - 1 - j).map((j) => (
              <Cube key={j} size={size} state={j < (counts[i] ?? 0) ? 'done' : now >= 0 && i >= now ? 'todo' : 'dim'} />
            ))}
            <i>{size >= 15 || i === 0 || i === now || i === weeks - 1 ? i + 1 : '\u00a0'}</i>
          </span>
        )
      })}
    </div>
  )
}

/**
 * What a week of a programme works: a body from the front and from behind, each muscle lit by its sets a week, and
 * the sets beside it, the most worked first. A muscle the programme leaves out stays dark and isn't listed.
 */
function Muscles({ p, w, perWeek }: { p: Programme; w: World; perWeek: number }) {
  const week = useMemo(() => musclesOf(p, w.routines, w.exerciseById, perWeek), [p, w.routines, w.exerciseById, perWeek])
  const shown = week.list.filter((m) => Math.round(m.sets) > 0)
  if (!shown.length) return null
  const sets = Object.fromEntries(week.list.map((m) => [m.muscle, m.sets]))
  return (
    <Section title="Sets a week" right={Math.round(week.total)}>
      <div className="musf">
        <MuscleFigure side="front" sets={sets} />
        <MuscleFigure side="back" sets={sets} />
        <div>
          {shown.map((m) => (
            <Fragment key={m.muscle}>
              <span>{MUSCLE_LABEL[m.muscle]}</span>
              <b>{Math.round(m.sets)}</b>
            </Fragment>
          ))}
        </div>
      </div>
    </Section>
  )
}

/** How a goal ended in a run that's over: the best set since, a line as far as it got, and from where it stood to the goal. */
function GoalEnd({ g, w, run }: { g: LiftGoal; w: World; run: ProgrammeRun }) {
  const ex = w.exerciseById.get(g.exerciseId)
  if (!ex) return null
  const at = goalProgress(g, ex, historyFor(ex.id, w.workouts), run, w.now, bodyKgOf(w))
  return (
    <GoalRow ex={ex} at={at} set={at.now} best={at.done}>
      <span>
        {goalText(ex, g.from)} → {goalText(ex, g)}
      </span>
    </GoalRow>
  )
}

/**
 * The runs of a programme that are over, the latest first: when each ran, how many sessions that came to, its weeks
 * as columns of sessions, and how each of its goals ended up.
 */
function PastRuns({ p, w, perWeek }: { p: Programme; w: World; perWeek: number }) {
  const over = p.runs.filter((r) => r.end).reverse()
  if (!over.length) return null
  const said = over.map((run) => {
    const sessions = sessionsByWeek(p, run, w.routines, w.workouts, w.now).reduce((a, b) => a + b, 0)
    return { when: `${fmt(run.start, 'd MMM')} – ${fmt(run.end!, 'd MMM yy')}`, sessions: `${sessions} ${sessions === 1 ? 'session' : 'sessions'}` }
  })
  return (
    <Section title={over.length === 1 ? 'Last run' : 'Past runs'} right={over.length === 1 ? `${said[0].when} · ${said[0].sessions}` : undefined}>
      {over.map((run, i) => (
        <div key={run.start} className={i ? 'gap2' : undefined}>
          {over.length > 1 && (
            <p className="under l">
              {said[i].when}
              <span>{said[i].sessions}</span>
            </p>
          )}
          <RunWeeks p={p} run={run} w={w} perWeek={perWeek} />
          {run.goals?.map((g) => (
            <GoalEnd key={g.exerciseId} g={g} w={w} run={run} />
          ))}
        </div>
      ))}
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
    <Rows>
      {list.map((p) => {
        const on = w.programme?.id === p.id
        const asked = sure === p.id
        return (
          <div key={p.id} className="row">
            <Link to={`/lift/programme/${p.id}`} className="m">
              <b>
                <span>{p.name}</span>
              </b>
              <span>{on ? programmeWhen(p, w.now) : programmeMeta(p, w)}</span>
            </Link>
            {on ? (
              <Tag kind="c">On it</Tag>
            ) : (
              p.routineIds.length > 0 && (
                <Press
                  icon={asked ? undefined : 'play'}
                  className={asked ? 'bad' : ''}
                  onClick={() => {
                    if (w.programme && !asked) return setSure(p.id)
                    start(p)
                    nav('/lift')
                  }}
                >
                  {asked ? 'Tap again' : 'Start'}
                </Press>
              )
            )}
          </div>
        )
      })}
      <AddRow onClick={create}>New programme</AddRow>
    </Rows>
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
      <Screen hue="lift" back title="Programme">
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
  // with no other programme the list under this one is only the row that makes one, and needs no title
  const others = w.programmes.some((x) => x.id !== p.id && (x.routineIds.length || x.runs.length))
  // a new length moves the day the run's goals are for with it
  const setWeeks = (weeks: number) => {
    const now = latest()
    const open = openRun(now)
    const next = { ...now, weeks }
    save(open?.goals?.length ? { ...next, runs: next.runs.map((r) => (r === open ? { ...r, goals: r.goals!.map((g) => ({ ...g, by: goalDay(next, r, w.now) })) } : r)) } : next)
  }

  return (
    <Screen
      hue="lift"
      back
      sub={running ? programmeWhen(p, w.now) : programmeMeta(p, w)}
      title={<TitleField value={p.name} onChange={(name) => change({ name })} label="Programme" fresh={params.get('new') === '1'} />}
    >
      {running && run && <RunWeeks p={p} run={run} w={w} perWeek={perWeek} />}
      {running && run && <Goals p={p} run={run} w={w} />}
      <Workouts p={p} w={w} running={running} change={change} latest={latest} setWeeks={setWeeks} />
      {ready && <Muscles p={p} w={w} perWeek={perWeek} />}
      <PastRuns p={p} w={w} perWeek={perWeek} />
      <Section title={others ? 'Other programmes' : undefined}>
        <ProgrammeList w={w} except={p.id} />
      </Section>
      {ready && (!running || over) && (
        <Lit
          ctr
          className="gap2"
          onClick={() => {
            start(p)
            nav('/lift')
          }}
        >
          {p.runs.length ? 'Run again' : 'Start programme'}
        </Lit>
      )}
      {running ? (
        <Quiet
          bad={sure === 'stop'}
          onClick={() => {
            if (sure !== 'stop') return setSure('stop')
            stop(p)
            setSure(null)
          }}
        >
          {sure === 'stop' ? 'Tap again to stop it' : 'Stop programme'}
        </Quiet>
      ) : (
        mine && (
          <Quiet
            bad={sure === 'delete'}
            onClick={() => {
              if (sure !== 'delete') return setSure('delete')
              remove(p.id)
              say(`${p.name || 'Programme'} deleted`)
              nav(-1)
            }}
          >
            {sure === 'delete' ? 'Tap again to delete it' : 'Delete programme'}
          </Quiet>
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
  // what each lift without a goal would be given: one with nothing to suggest isn't offered
  const free = lifts.filter((l) => !goals.some((g) => g.exerciseId === l.ex.id)).flatMap((l) => suggestGoal(l.ex, l.history, { now: w.now, by, bodyKg }) ?? [])
  if (!goals.length && !free.length) return null
  const put = (list: LiftGoal[]) => save(p, list)
  const historyOf = (id: string) => lifts.find((l) => l.ex.id === id)?.history ?? []
  return (
    <Section title="Goals" right={goals.length > 0 && `by ${fmt(by, 'EEE d MMM')}`}>
      {goals.map((g) => {
        const ex = w.exerciseById.get(g.exerciseId)
        return (
          ex && (
            <GoalEdit
              key={g.exerciseId}
              g={g}
              ex={ex}
              history={historyOf(ex.id)}
              run={run}
              now={w.now}
              bodyKg={bodyKg}
              onChange={(x) => put(goals.map((y) => (y.exerciseId === x.exerciseId ? x : y)))}
              onRemove={() => put(goals.filter((y) => y.exerciseId !== g.exerciseId))}
            />
          )
        )
      })}
      {free.length > 0 && (
        <Rows>
          <AddRow onClick={() => setAdding(true)}>Add a goal</AddRow>
        </Rows>
      )}
      <Sheet open={adding && free.length > 0} onClose={() => setAdding(false)} title="Add a goal" hue="lift">
        <Rows tight>
          {free.map((g) => {
            const ex = w.exerciseById.get(g.exerciseId)
            return (
              ex && (
                <Row
                  key={g.exerciseId}
                  onClick={() => {
                    put([...goals, g])
                    if (free.length === 1) setAdding(false)
                  }}
                  title={ex.name}
                  sub={`from ${goalText(ex, g.from)}`}
                  value={goalText(ex, g)}
                  chev={false}
                />
              )
            )
          })}
        </Rows>
      </Sheet>
    </Section>
  )
}

function GoalEdit({
  g,
  ex,
  history,
  run,
  now,
  bodyKg,
  onChange,
  onRemove,
}: {
  g: LiftGoal
  ex: Exercise
  history: ExerciseSession[]
  run: ProgrammeRun
  now: Date
  bodyKg?: number
  onChange: (g: LiftGoal) => void
  onRemove: () => void
}) {
  const lighter = nudge(g, ex, -1, bodyKg)
  const at = goalProgress(g, ex, history, run, now, bodyKg)
  return (
    <GoalRow ex={ex} at={at} set={g} tag={at.pace === 'behind' ? <Tag kind="b">Behind</Tag> : isStretch(g, ex, history, bodyKg) && <Tag kind="q">Stretch</Tag>}>
      <span>from {goalText(ex, g.from)}</span>
      <StepBox
        value={`${ex.kind === 'weighted-bodyweight' ? '+' : ''}${fmtKg(g.kg)}`}
        unit="kg"
        less={`${ex.name} goal a step lighter`}
        more={`${ex.name} goal a step heavier`}
        onLess={lighter === g ? undefined : () => onChange(lighter)}
        onMore={() => onChange(nudge(g, ex, 1, bodyKg))}
      />
      <button className="x" aria-label={`No goal for ${ex.name}`} onClick={onRemove}>
        <Glyph name="close" size={18} />
      </button>
    </GoalRow>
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
    <Section title="Workouts">
      <Sortable
        items={list}
        keyOf={(r) => r.id}
        label={(r) => r.name}
        onOrder={(l) => change({ routineIds: l.map((r) => r.id) })}
        row={(r, _at, handle) => (
          <div className="wrow">
            {handle}
            <Link to={`/lift/workout/${r.id}`} className="m">
              <b>
                {r.name}
                {next?.id === r.id && <i className="tag c not-italic">Next</i>}
              </b>
              {r.items.length > 0 && <span className="truncate">{focusOf(r, w.exerciseById)}</span>}
            </Link>
            <button className="x" aria-label={`Take ${r.name} out of ${p.name}`} onClick={() => change({ routineIds: latest().routineIds.filter((x) => x !== r.id) })}>
              <Glyph name="close" size={18} />
            </button>
          </div>
        )}
      />
      <Rows className={list.length ? 'lined' : ''}>
        <AddRow onClick={() => (others.length ? setAdding(true) : fresh())}>Add workout</AddRow>
        <div className="row">
          <span className="m">
            <b>Length</b>
          </span>
          <StepBox
            value={weeks}
            unit={weeks === 1 ? 'week' : 'weeks'}
            less="A week shorter"
            more="A week longer"
            onLess={weeks > 1 ? () => setWeeks(weeks - 1) : undefined}
            onMore={weeks < MOST_WEEKS ? () => setWeeks(weeks + 1) : undefined}
          />
        </div>
      </Rows>
      <Sheet open={adding} onClose={() => setAdding(false)} title="Add workout" hue="lift">
        <Rows tight>
          {others.map((r) => (
            <Row
              key={r.id}
              onClick={() => {
                change({ routineIds: [...latest().routineIds, r.id] })
                if (others.length === 1) setAdding(false)
              }}
              title={r.name}
              sub={focusOf(r, w.exerciseById)}
              chev={false}
            />
          ))}
          <AddRow onClick={fresh}>New workout</AddRow>
        </Rows>
      </Sheet>
    </Section>
  )
}
