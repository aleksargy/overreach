import { AnimatePresence, motion } from 'motion/react'
import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate, useParams } from 'react-router'
import { TrendChart } from '../../components/charts/charts'
import { Glyph } from '../../components/icons/Glyph'
import { Obj } from '../../components/light/Obj'
import { Screen } from '../../components/ui/Screen'
import { Sheet } from '../../components/ui/Sheet'
import { Cap, Empty, Lit, Nums, Row, Rows, Section, Segmented } from '../../components/ui/bits'
import { BUILTIN_EXERCISES, EQUIPMENT } from '../../data/exercises'
import { useStore } from '../../data/store'
import type { Equipment, Exercise, SetEntry } from '../../data/types'
import { useUi } from '../../data/ui'
import { useWorld, type World } from '../../data/world'
import { fmt, numAndUnit } from '../../lib/format'
import { goalProgress, rateOf, weeklyBests } from '../../lib/goals'
import {
  amount,
  bestSet,
  bestSets,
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
import { MusclePicks, WeightStep } from './ExerciseSheets'
import { EQUIPMENT_LABEL, MOST_STEPS, MUSCLE_LABEL, MoveNote, NoteField, SetCols, SetSteps, TitleField, bodyKgOf, hasNote, liftObject, nextFor } from './parts'

/** a month, in weeks, for how fast a lift's going */
const MONTH_WEEKS = 30.44 / 7

/** One lift's page, at /lift/exercise/:id. */
export function ExerciseScreen() {
  const { id } = useParams()
  const w = useWorld()
  const nav = useNavigate()
  const ex = id ? w.exerciseById.get(id) : undefined
  return (
    // the page brings its own heading, so it's the same over the logger
    <Screen hue="lift" back title={ex ? undefined : 'Exercise'}>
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
          className="layer logger h-lift z-[48]"
          initial={{ x: '100%' }}
          animate={{ x: 0 }}
          exit={{ x: '100%' }}
          transition={{ type: 'spring', stiffness: 420, damping: 42 }}
        >
          {/* the way back stays put: the page scrolls under it */}
          <div className="lgt">
            <button className="ib" aria-label="Back to the workout" title="Back to the workout" onClick={onClose}>
              <Glyph name="back" size={24} width={1.8} />
            </button>
          </div>
          <div className="lgs">
            <div className="mx-auto max-w-app">
              <LayerPage key={id} id={id} />
            </div>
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
  // next time's target, its number big and the rest beside it: "62.5" and "kg × 8", "12" and "reps"
  const [aim, aimUnit] = numAndUnit(targetText(ex, t))
  const [heaviest, heaviestUnit] = numAndUnit(amount(ex, top))
  const [gained, gainedUnit] = numAndUnit(gain ?? '')

  return (
    <>
      <header className="hd">
        <div className="min-w-0 flex-1">
          <span className="sub">
            {MUSCLE_LABEL[ex.muscle]} · {EQUIPMENT_LABEL[ex.equipment]}
          </span>
          <h1 className="title">{ex.variantOf ? lift.name : <TitleField value={ex.name} onChange={(name) => edit(ex.id, { name })} label="Exercise" />}</h1>
          {/* a note for the gym floor, kept where it's read: "Seat on 4, neutral grip" */}
          {!ex.variantOf && <NoteField value={ex.notes ?? ''} onChange={(notes) => edit(ex.id, { notes: notes || undefined })} label={`Notes on ${ex.name}`} placeholder="Notes" />}
        </div>
        <Obj name={liftObject(ex)} size={104} />
      </header>

      {setups.length > 1 && <Segmented value={ex.id} options={setups.map((e) => ({ value: e.id, label: EQUIPMENT_LABEL[e.equipment] }))} onChange={onSetup} />}

      {/* next time is on what the lift is on now */}
      {!ex.variantOf && (
        <Section title="Next time" right={history.length > 0 && `Usually ${ex.repRange[0]}–${ex.repRange[1]} ${unit}`}>
          {steps ? (
            <>
              <SetSteps ex={ex} sets={sets} bodyKg={bodyKg} />
              {(r || hasNote(t)) && (
                <p className="under l">
                  {r?.name}
                  {r && hasNote(t) && ' · '}
                  {hasNote(t) && <MoveNote t={t} />}
                </p>
              )}
            </>
          ) : (
            <Cap
              // a long one ("Bodyweight × 8") steps down a size to stay on one line
              size={aim.length > 6 ? undefined : 'xl'}
              value={aim}
              unit={aimUnit}
              under={
                (r || hasNote(t)) && (
                  <>
                    {r?.name}
                    {r && hasNote(t) && ' · '}
                    {hasNote(t) && <MoveNote t={t} />}
                  </>
                )
              }
              right={
                sets.length > 1 && (
                  <span className="r">
                    <SetCols ex={ex} sets={sets} bodyKg={bodyKg} size={19} />
                  </span>
                )
              }
            />
          )}
        </Section>
      )}

      {history.length > 0 && points.length > 1 && (
        <Section title={estimated ? 'Estimated max' : 'Progress'} right={max > 0 && `${ex.kind === 'weighted-bodyweight' ? '+' : ''}${max} kg`}>
          <TrendChart points={points} height={156} xLabel={(x) => fmt(new Date(x).toISOString(), 'd MMM')} goal={goal} />
        </Section>
      )}
      {history.length > 0 && (
        <Nums
          className="gap"
          // three numbers on one row: a long best set ("+12.5 × 10") steps them all down a size
          small={bestSaid.length > 8}
          items={[
            { v: heaviest, u: heaviestUnit, l: loaded(ex) ? 'Heaviest' : ex.kind === 'duration' ? 'Longest' : 'Most' },
            best ? { v: bestSaid, l: 'Best set' } : { v: all.length, l: 'Sets' },
            monthly !== undefined
              ? { v: `${monthly > 0 ? '+' : monthly < 0 ? '−' : ''}${fmtKg(Math.abs(monthly))}`, u: 'kg', l: 'A month' }
              : gain
                ? { v: gained, u: gainedUnit, l: `Since ${fmt(sessions[0].date, 'MMM')}` }
                : { v: history.length, l: 'Sessions' },
          ]}
        />
      )}

      {!ex.variantOf && <Setup ex={ex} />}

      {history.length > 0 ? (
        <Section
          title="Sessions"
          right={
            <>
              {canMove && (
                <button onClick={() => setMoving(true)} className="-my-3 mr-3 py-3 pl-3 text-hue-2">
                  Equipment
                </button>
              )}
              {history.length}
            </>
          }
        >
          <Rows tight className="lsess">
            {history.slice(0, 12).map((h) => (
              <Row
                key={h.workoutId + h.date}
                to={inLogger ? undefined : `/lift/history/${h.workoutId}`}
                title={fmt(h.date, 'd MMM yy')}
                value={setsLine(ex, h.sets)}
                // a session that set a new best in it is said in yellow
                valueClass={
                  bestSets(
                    ex,
                    h.sets,
                    history.filter((x) => x.date < h.date).flatMap((x) => x.sets),
                  ).size
                    ? 'new'
                    : ''
                }
                chev={false}
              />
            ))}
          </Rows>
        </Section>
      ) : (
        <Empty title="No sets yet" />
      )}

      <Sheet open={moving} onClose={() => setMoving(false)} title="Equipment" hue="lift">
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
  const move = (to: Equipment) => {
    if (to === ex.equipment) return
    const { exerciseEdits, customExercises, programmes } = useStore.getState()
    edit(ex.id, { equipment: to })
    say(`${ex.name} on ${EQUIPMENT_LABEL[to].toLowerCase()}`, () => useStore.setState({ exerciseEdits, customExercises, programmes }))
  }
  const muscles = [ex.muscle, ...(ex.secondary ?? []).filter((m) => m !== ex.muscle)].map((m, i) => (i ? MUSCLE_LABEL[m].toLowerCase() : MUSCLE_LABEL[m])).join(', ')
  return (
    <>
      <Section title="Done with">
        <Segmented kind="wrap" value={ex.equipment} options={EQUIPMENT.map((e) => ({ value: e.key, label: e.label }))} onChange={move} />
      </Section>
      <Rows className="gap">
        {loaded(ex) && <WeightStep value={ex.increment || 2.5} onChange={(increment) => edit(ex.id, { increment })} />}
        <div className={`acc ${works ? 'on' : ''}`}>
          <button onClick={() => setWorks(!works)} aria-expanded={works} className="row">
            <span className="m">
              <b>Works</b>
            </span>
            <span className="v">
              <b className="soft">{muscles}</b>
            </span>
            <Glyph name="down" size={18} />
          </button>
          {works && <MusclePicks muscle={ex.muscle} also={ex.secondary ?? []} onChange={(muscle, secondary) => edit(ex.id, { muscle, secondary })} />}
        </div>
      </Rows>
    </>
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
    <>
      <div className="lab">Done with</div>
      <Segmented<Equipment | ''>
        kind="wrap"
        value={to ?? ''}
        options={EQUIPMENT.filter((e) => e.key !== ex.equipment).map((e) => ({ value: e.key, label: e.label }))}
        onChange={(v) => setTo(v || undefined)}
      />
      <div className="lab">Up to</div>
      <Rows tight className="lsess">
        {sessions.map((h, i) => {
          const on = upTo !== undefined && i >= upTo
          return (
            <button key={h.workoutId + h.date} aria-pressed={upTo === i} onClick={() => setUpTo(i)} className="row">
              <i className={`ck ${on ? 'on' : ''}`} />
              <span className="m">
                <b>{fmt(h.date, 'd MMM yy')}</b>
              </span>
              <span className={`v ${on ? '' : 'g'}`}>
                <b>{setsLine(ex, h.sets)}</b>
              </span>
            </button>
          )
        })}
      </Rows>
      <Lit ctr className="gap2" disabled={!to || !count} onClick={apply}>
        {count ? `Move ${count} ${count === 1 ? 'session' : 'sessions'}` : 'Move'}
      </Lit>
    </>
  )
}
