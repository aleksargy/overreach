import { ChevronLeft, ChevronRight } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useNavigate, useParams } from 'react-router'
import { TrendChart } from '../../components/charts/charts'
import { Screen } from '../../components/ui/Screen'
import { Sheet } from '../../components/ui/Sheet'
import { Empty, Section, Segmented, Stat } from '../../components/ui/bits'
import { BUILTIN_EXERCISES, EQUIPMENT } from '../../data/exercises'
import { useStore } from '../../data/store'
import type { Equipment, Exercise, SetEntry } from '../../data/types'
import { useUi } from '../../data/ui'
import { useWorld, type World } from '../../data/world'
import { fmt } from '../../lib/format'
import { goalProgress, rateOf, weeklyBests } from '../../lib/goals'
import {
  amount,
  bestSet,
  fmtKg,
  gainOf,
  gainText,
  historyFor,
  loaded,
  mainSets,
  oneRm,
  openRun,
  setText,
  setsLine,
  setupsOf,
  stepped,
  strengthOf,
  targetText,
  topOf,
  type BestSet,
  type ExerciseSession,
} from '../../lib/lift'
import { round } from '../../lib/math'
import { INCREMENTS, MuscleChips } from './ExerciseSheets'
import { EQUIPMENT_LABEL, MOST_STEPS, MUSCLE_LABEL, MoveNote, NoteField, SetBars, SetSteps, StepBox, TitleField, bodyKgOf, nextFor } from './parts'

/** a month, in weeks, for how fast a lift's going */
const MONTH_WEEKS = 30.44 / 7

/** One lift's page, at /lift/exercise/:id. */
export function ExerciseScreen() {
  const { id } = useParams()
  const w = useWorld()
  const nav = useNavigate()
  const ex = id ? w.exerciseById.get(id) : undefined
  return (
    <Screen title={ex?.name ?? 'Exercise'} back bare>
      {ex ? <LiftPage w={w} ex={ex} onSetup={(to) => nav(`/lift/exercise/${to}`, { replace: true })} /> : <Empty title="Not found" />}
    </Screen>
  )
}

/**
 * A lift's page over the logger, from a tap on its name there: the page as it is anywhere else, with a way back to
 * the workout. It slides in over the logger and goes the same way.
 */
export function LiftLayer({ id, onClose }: { id?: string; onClose: () => void }) {
  return createPortal(
    <AnimatePresence>
      {id && (
        <motion.div
          key="lift"
          role="dialog"
          aria-label="Exercise"
          className="layer z-[48] overflow-y-auto overscroll-contain bg-ink-0"
          initial={{ x: '100%' }}
          animate={{ x: 0 }}
          exit={{ x: '100%' }}
          transition={{ type: 'spring', stiffness: 420, damping: 42 }}
        >
          <div className="pointer-events-none sticky top-0 z-30 pt-[var(--edge)]">
            <div className="gutter mx-auto max-w-app">
              <button aria-label="Back to your workout" onClick={onClose} className="round pointer-events-auto">
                <ChevronLeft size={20} strokeWidth={2.2} className="-ml-px" />
              </button>
            </div>
          </div>
          <div className="gutter mx-auto max-w-app pb-[calc(var(--safe-bottom)+40px)] pt-[18px]">
            <LayerPage key={id} id={id} />
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

/** The page in the layer, which keeps its own place between a lift's equipment rather than the router's. */
function LayerPage({ id }: { id: string }) {
  const w = useWorld()
  const [shown, setShown] = useState(id)
  const ex = w.exerciseById.get(shown) ?? w.exerciseById.get(id)
  return ex ? <LiftPage w={w} ex={ex} onSetup={setShown} inLogger /> : null
}

/**
 * One lift: what to do next time, how it's moved, how it's set up, and every session you've logged. What it's done
 * with, its weight step, what it works and its name and notes are changed here, where they're shown. A lift that's
 * been done with more than one thing (dumbbells, then a cable) has a history for each, and a switch between them at
 * the top: the equipment it's on now is the one with next time's target. Over the logger (`inLogger`) its sessions
 * aren't links: the logger is in the way of where they lead.
 */
function LiftPage({ w, ex, onSetup, inLogger }: { w: World; ex: Exercise; onSetup: (id: string) => void; inLogger?: boolean }) {
  const mine = useStore((s) => s.workouts)
  const edit = useStore((s) => s.editExercise)
  const [moving, setMoving] = useState(false)
  const history = useMemo(() => historyFor(ex.id, w.workouts), [ex, w.workouts])
  const setups = useMemo(() => setupsOf(ex, w.workouts, w.exerciseById), [ex, w.workouts, w.exerciseById])
  // the lift itself: this page may be its sessions on other equipment
  const lift = setups[0] ?? ex
  const { t, sets, r } = nextFor(w, lift)
  // sets that aren't all at one weight (a pyramid, a ramp) are drawn as steps, each with its numbers
  const steps = stepped(lift, sets) && sets.length <= MOST_STEPS
  const bodyKg = bodyKgOf(w)
  // oldest first: how strong each session says you are, its estimated max when there's a load to estimate from
  const sessions = [...history].reverse()
  const points = sessions.map((h) => ({ t: Date.parse(h.date), v: strengthOf(ex, h, bodyKg) }))
  const latest = points[points.length - 1]
  const body = ex.kind === 'weighted-bodyweight' ? bodyKg : 0
  const estimated = loaded(ex) && body !== undefined
  const all = history.flatMap((h) => mainSets(h.sets))
  const top = Math.max(0, ...history.map((h) => topOf(ex, h.sets)))
  // the set that says the most for a one-rep max, and what the best set has gained since the first session
  const best = loaded(ex) ? history.map((h) => bestSet(ex, h, bodyKg)).reduce<BestSet | undefined>((a, b) => (b && (!a || b.max > a.max) ? b : a), undefined) : undefined
  const bestSaid = best ? setText(ex, { kg: best.kg || undefined, reps: best.reps } as SetEntry) : ''
  // how fast its estimated max is going, in kg a month, once twelve weeks have four weekly bests to go on
  const rate = estimated && latest ? rateOf(weeklyBests(ex, history, bodyKg), w.now) : undefined
  const monthly = rate === undefined ? undefined : round(Math.round(latest.v * rate * MONTH_WEEKS * 2) / 2, 1)
  const gain = sessions.length > 1 ? gainText(ex, gainOf(ex, sessions[0], sessions[sessions.length - 1], bodyKg)) : ''
  // three numbers on one row: a long best set ("+12.5 × 10") steps them all down a size
  const size = bestSaid.length > 8 ? 'sm' : 'md'
  // the goal for it in the programme you're on, ahead of the line until it's reached
  const run = w.programme && openRun(w.programme)
  const g = estimated && latest ? run?.goals?.find((x) => x.exerciseId === ex.id) : undefined
  const by = g ? Date.parse(`${g.by}T12:00:00`) : 0
  const goal =
    g && run && by > latest.t && !goalProgress(g, ex, history, run, w.now, bodyKg).done
      ? { t: by, v: oneRm(g.kg + (body ?? 0), g.reps), label: setText(ex, { kg: g.kg || undefined, reps: g.reps } as SetEntry) }
      : undefined
  // weight added to you: the estimated max is said as what you'd add
  const max = estimated && latest ? round(latest.v - (body ?? 0), 0) : 0
  // sessions of your own on this page can be said to have been on something else: worth offering once the lift has
  // been on more than one thing, or isn't on what it came with
  const own = history.filter((h) => mine.some((x) => x.id === h.workoutId))
  const canMove = own.length > 0 && (setups.length > 1 || (BUILTIN_EXERCISES.find((e) => e.id === lift.id)?.equipment ?? lift.equipment) !== lift.equipment)
  const unit = ex.kind === 'duration' ? 's' : 'reps'

  return (
    <>
      <div className="label">
        {MUSCLE_LABEL[ex.muscle]} · {EQUIPMENT_LABEL[ex.equipment]}
      </div>
      {ex.variantOf ? (
        <h1 className="t-page mt-0.5 text-balance">{lift.name}</h1>
      ) : (
        <>
          <TitleField value={ex.name} onChange={(name) => edit(ex.id, { name })} label="Exercise" />
          {/* a note for the gym floor, kept where it's read: "Seat on 4, neutral grip" */}
          <NoteField value={ex.notes ?? ''} onChange={(notes) => edit(ex.id, { notes: notes || undefined })} label={`Notes on ${ex.name}`} placeholder="Notes" />
        </>
      )}

      {setups.length > 1 && (
        <div className="mt-4">
          <Segmented value={ex.id} options={setups.map((e) => ({ value: e.id, label: EQUIPMENT_LABEL[e.equipment] }))} onChange={onSetup} />
        </div>
      )}

      {/* next time is on what the lift is on now */}
      {!ex.variantOf && (
        <section className="hero mt-4 flex flex-col gap-1.5 bg-strength-tint">
          <div className="flex items-baseline justify-between gap-3 text-[13px] font-bold text-strength-label">
            <h2>Next time</h2>
            <span className="min-w-0 truncate text-[12.5px] font-semibold">
              {r && `${r.name} · `}
              <MoveNote t={t} plain />
            </span>
          </div>
          {steps ? (
            <SetSteps ex={ex} sets={sets} bodyKg={bodyKg} />
          ) : (
            <div className="flex items-end justify-between gap-3">
              {/* a long one ("Bodyweight × 8") steps down a size to stay on one line */}
              <div className={`num-hero whitespace-nowrap text-strength-head ${targetText(ex, t).length > 11 ? 'text-[42px]' : 'text-[52px]'}`}>{targetText(ex, t)}</div>
              {sets.length > 1 && <SetBars ex={ex} sets={sets} bodyKg={bodyKg} className="mb-1.5" />}
            </div>
          )}
          {history.length > 0 && (
            <span className="text-[13px] text-strength-head/80">
              Usually {ex.repRange[0]}–{ex.repRange[1]} {unit}
            </span>
          )}
        </section>
      )}

      {history.length > 0 && points.length > 1 && (
        <Section
          title={estimated ? 'Estimated max' : 'Progress'}
          className={ex.variantOf ? '!mt-4' : ''}
          action={
            max > 0 && (
              <span className="num text-[17px]">
                {ex.kind === 'weighted-bodyweight' ? '+' : ''}
                {max}
                <span className="unit">kg</span>
              </span>
            )
          }
        >
          <TrendChart points={points} avg={points} height={150} color="rgb(var(--strength))" xLabel={(x) => fmt(new Date(x).toISOString(), 'd MMM')} goal={goal} />
        </Section>
      )}
      {history.length > 0 && (
        <div className={`tile grid grid-cols-3 gap-x-3 ${ex.variantOf && points.length < 2 ? 'mt-4' : 'mt-2.5'}`}>
          <Stat
            size={size}
            label={loaded(ex) ? 'Heaviest' : ex.kind === 'duration' ? 'Longest' : 'Most'}
            value={amount(ex, top).split(' ')[0]}
            unit={amount(ex, top).split(' ')[1]}
          />
          {best ? <Stat size={size} label="Best set" value={bestSaid} /> : <Stat size={size} label="Sets" value={String(all.length)} />}
          {monthly !== undefined ? (
            <Stat size={size} label="A month" value={`${monthly > 0 ? '+' : monthly < 0 ? '−' : ''}${fmtKg(Math.abs(monthly))}`} unit="kg" />
          ) : gain ? (
            <Stat size={size} label={`Since ${fmt(sessions[0].date, 'MMM')}`} value={gain.split(' ')[0]} unit={gain.split(' ')[1]} />
          ) : (
            <Stat size={size} label="Sessions" value={String(history.length)} />
          )}
        </div>
      )}

      {!ex.variantOf && <Setup ex={ex} />}

      {history.length > 0 ? (
        <Section
          title="Sessions"
          action={
            <span className="flex items-center gap-3">
              {canMove && (
                <button onClick={() => setMoving(true)} className="link">
                  Equipment
                </button>
              )}
              <span className="label">{history.length}</span>
            </span>
          }
        >
          <div className="list">
            {history.slice(0, 12).map((h) => {
              const row = (
                <>
                  <span className="meta w-[76px] shrink-0">{fmt(h.date, 'd MMM yy')}</span>
                  <span className="num min-w-0 flex-1 text-right text-[17px] leading-[1.25]">{setsLine(ex, h.sets)}</span>
                </>
              )
              return inLogger ? (
                <div key={h.workoutId + h.date} className="flex items-baseline gap-3 py-3">
                  {row}
                </div>
              ) : (
                <Link key={h.workoutId + h.date} to={`/lift/history/${h.workoutId}`} className="flex items-baseline gap-3 py-3 transition-colors duration-150 active:bg-ink-2">
                  {row}
                </Link>
              )
            })}
          </div>
        </Section>
      ) : (
        <div className="mt-2.5">
          <Empty title="No sets yet" />
        </div>
      )}

      <Sheet open={moving} onClose={() => setMoving(false)} title="Equipment" kicker={lift.name}>
        {moving && <MoveSessions ex={ex} lift={lift} sessions={own} onDone={() => setMoving(false)} />}
      </Sheet>
    </>
  )
}

/**
 * How a lift is set up, changed where it's shown: what it's done with (a change starts a history of its own, the old
 * one kept beside it, and drops its goal: undo brings both back), the step its weight goes up by, and what it works.
 */
function Setup({ ex }: { ex: Exercise }) {
  const edit = useStore((s) => s.editExercise)
  const say = useUi((s) => s.say)
  const [works, setWorks] = useState(false)
  const step = ex.increment || 2.5
  const smaller = [...INCREMENTS].reverse().find((x) => x < step - 1e-9)
  const bigger = INCREMENTS.find((x) => x > step + 1e-9)
  const move = (to: Equipment) => {
    if (to === ex.equipment) return
    const { exerciseEdits, customExercises, programmes } = useStore.getState()
    edit(ex.id, { equipment: to })
    say(`${ex.name} on ${EQUIPMENT_LABEL[to].toLowerCase()}`, () => useStore.setState({ exerciseEdits, customExercises, programmes }))
  }
  const muscles = [ex.muscle, ...(ex.secondary ?? []).filter((m) => m !== ex.muscle)].map((m, i) => (i ? MUSCLE_LABEL[m].toLowerCase() : MUSCLE_LABEL[m])).join(', ')
  return (
    <section className="tile list mt-2.5 py-1">
      <div className="pb-3.5 pt-3">
        <h2 className="t-name mb-2.5">Done with</h2>
        <div className="flex flex-wrap gap-2">
          {EQUIPMENT.map((e) => (
            <button key={e.key} type="button" aria-pressed={ex.equipment === e.key} onClick={() => move(e.key)} className={`chip ${ex.equipment === e.key ? 'chip-on' : ''}`}>
              {e.label}
            </button>
          ))}
        </div>
      </div>
      {loaded(ex) && (
        <div className="flex items-center justify-between gap-3 py-2.5">
          <h2 className="t-name">Weight step</h2>
          <StepBox
            wide
            value={`${fmtKg(step)} kg`}
            less="A smaller step"
            more="A bigger step"
            onLess={smaller === undefined ? undefined : () => edit(ex.id, { increment: smaller })}
            onMore={bigger === undefined ? undefined : () => edit(ex.id, { increment: bigger })}
          />
        </div>
      )}
      <div>
        <button onClick={() => setWorks(!works)} aria-expanded={works} className="press flex w-full items-center justify-between gap-3 py-3.5 text-left">
          <h2 className="t-name">Works</h2>
          <span className="flex min-w-0 items-center gap-2.5 text-[14px] text-fg-2">
            <span className="truncate">{muscles}</span>
            <ChevronRight size={15} strokeWidth={2} className={`shrink-0 text-fg-3 transition-transform duration-200 ${works ? 'rotate-90' : ''}`} />
          </span>
        </button>
        {works && (
          <div className="flex flex-col gap-5 pb-4 pt-1">
            <MuscleChips muscle={ex.muscle} also={ex.secondary ?? []} onChange={(muscle, secondary) => edit(ex.id, { muscle, secondary })} />
          </div>
        )}
      </div>
    </section>
  )
}

/**
 * Say which of a lift's sessions were done with something else: what they were on, and the last session that was.
 * It and every one before it on this page move to that equipment's history, where the lift picks them up again if
 * it goes back to it.
 */
function MoveSessions({ ex, lift, sessions, onDone }: { ex: Exercise; lift: Exercise; sessions: ExerciseSession[]; onDone: () => void }) {
  const move = useStore((s) => s.setDoneWith)
  const say = useUi((s) => s.say)
  // most likely: what the lift came with, if that isn't what this page is on
  const came = BUILTIN_EXERCISES.find((e) => e.id === lift.id)?.equipment
  const [to, setTo] = useState<Equipment | undefined>(came && came !== ex.equipment ? came : undefined)
  const [upTo, setUpTo] = useState<number>()
  const count = upTo === undefined ? 0 : sessions.length - upTo
  const apply = () => {
    if (!to || upTo === undefined) return
    move(lift.id, sessions[upTo].workoutId, to)
    say(`${count} ${count === 1 ? 'session' : 'sessions'} moved to ${EQUIPMENT_LABEL[to]}`)
    onDone()
  }
  return (
    <div className="flex flex-col gap-6 pb-2">
      <div>
        <div className="label mb-2">Done with</div>
        <div className="flex flex-wrap gap-2">
          {EQUIPMENT.filter((e) => e.key !== ex.equipment).map((e) => (
            <button key={e.key} type="button" aria-pressed={to === e.key} onClick={() => setTo(e.key)} className={`chip ${to === e.key ? 'chip-on' : ''}`}>
              {e.label}
            </button>
          ))}
        </div>
      </div>
      <div>
        <div className="label mb-1">Up to</div>
        <div className="list">
          {sessions.map((h, i) => {
            const on = upTo !== undefined && i >= upTo
            return (
              <button key={h.workoutId + h.date} type="button" aria-pressed={upTo === i} onClick={() => setUpTo(i)} className="flex w-full items-center gap-3 py-3 text-left">
                <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${on ? 'bg-strength' : 'bg-ink-3'}`} />
                <span className={`meta w-[76px] shrink-0 ${on ? 'text-fg' : ''}`}>{fmt(h.date, 'd MMM yy')}</span>
                <span className={`num min-w-0 flex-1 text-right text-[16px] leading-[1.25] ${on ? '' : 'text-fg-3'}`}>{setsLine(ex, h.sets)}</span>
              </button>
            )
          })}
        </div>
      </div>
      <button onClick={apply} disabled={!to || !count} className="btn-primary w-full disabled:opacity-40">
        {count ? `Move ${count} ${count === 1 ? 'session' : 'sessions'}` : 'Move'}
      </button>
    </div>
  )
}
