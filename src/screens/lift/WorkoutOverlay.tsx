import { AnimatePresence, motion } from 'motion/react'
import { Fragment, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router'
import { Glyph } from '../../components/icons/Glyph'
import { cover } from '../../components/light/loop'
import { Sprite } from '../../components/light/Sprite'
import { Cube } from '../../components/ui/Cube'
import { Sheet } from '../../components/ui/Sheet'
import { Lit, NumInput, Press, Quiet, Rows, Segmented, Toggle } from '../../components/ui/bits'
import { useStore } from '../../data/store'
import type { Exercise, SetEntry, WorkoutExercise } from '../../data/types'
import { useUi } from '../../data/ui'
import { useWorld } from '../../data/world'
import { beltMates, fmtKg, loaded, mainSets, plates, recordsIn, setText, supersetTags, targetText, tidySupersets, toggleSuperset } from '../../lib/lift'
import {
  beltCard,
  cardsOf,
  changeText,
  changesOf,
  keptItems,
  logRows,
  moveUp,
  pastOf,
  putBack,
  splitCard,
  tickOf,
  type BeltCard,
  type BeltLift,
  type Past,
  type Row,
  type Turn,
} from '../../lib/logging'
import { uid } from '../../lib/rng'
import { LiftLayer } from './ExerciseScreen'
import { AddRow, MoveNote, SupersetLink, bodyKgOf, hasNote, planOf, workoutObject } from './parts'

const blankSet = (kind: SetEntry['kind'] = 'working'): SetEntry => ({ id: uid(), kind, done: false })
/** the sets that count towards the workout: not warm-ups or drop sets */
const working = (we: WorkoutExercise) => mainSets(we.sets)
/** what a tap on a set's number turns it into: a warm-up, then a drop set, then back */
const NEXT_KIND: Record<SetEntry['kind'], SetEntry['kind']> = { working: 'warmup', failure: 'warmup', warmup: 'drop', drop: 'working' }
const KIND_WORD: Record<SetEntry['kind'], string> = { working: 'Set', failure: 'Set', warmup: 'Warm-up', drop: 'Drop set' }
/** what − takes off, said by what the last thing on a card is */
const LESS_WORD: Record<SetEntry['kind'], string> = { working: 'Set', failure: 'Set', warmup: 'Warm-up', drop: 'Drop' }

/** the room the cubes under the workout's name have across a phone, and the gaps between them */
const CUBES_ROOM = 342
const CUBES_GAP = { set: 2, lift: 9 }

/** Full-screen logger. Minimise it and it lives on as a line above the tabs. It's a layer, so while you type it ends where the keyboard starts. */
export function WorkoutOverlay() {
  const open = useUi((s) => s.workoutOpen)
  const setOpen = useUi((s) => s.setWorkoutOpen)
  const active = useStore((s) => !!s.active)

  useEffect(() => {
    if (!active && open) setOpen(false)
  }, [active, open, setOpen])

  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [open])

  // a workout is an hour or more: once it's all the way up, the ring and the object behind it aren't drawn for nobody
  const [up, setUp] = useState(false)
  useEffect(() => (open && up ? cover() : undefined), [open, up])

  return createPortal(
    <AnimatePresence>
      {open && active && (
        <motion.div
          key="workout"
          role="dialog"
          aria-label="Workout in progress"
          className="layer logger h-lift z-[45]"
          initial={{ y: '100%' }}
          animate={{ y: 0 }}
          exit={{ y: '100%' }}
          transition={{ type: 'spring', stiffness: 380, damping: 42 }}
          // (on its way out this is still the function it opened with, so it asks)
          onAnimationComplete={() => setUp(useUi.getState().workoutOpen)}
        >
          <Live />
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

/** A lift in the logger: its tag in a superset, and its sets as rows. */
interface Lift extends BeltLift {
  tag?: string
  rows: Row[]
}

function Live() {
  const w = useWorld()
  const active = useStore((s) => s.active)
  const update = useStore((s) => s.updateActive)
  const setOpen = useUi((s) => s.setWorkoutOpen)
  const open = useUi((s) => s.open)
  const [finishing, setFinishing] = useState(false)
  // a lift's page, over the logger, from a tap on its name
  const [lift, setLift] = useState<string>()
  // what to lift on each exercise, planned together so lifts done in turns share a belt; it only moves when the
  // exercises, their sets or their supersets do, not with every rep typed in
  const exercises = active?.exercises ?? []
  const shape = exercises.map((we) => `${we.exerciseId} ${working(we).length} ${we.superset ?? ''}`).join('\n')
  const { plan, mates } = useMemo(() => {
    const items = exercises.map((we) => ({ exerciseId: we.exerciseId, sets: working(we).length, superset: we.superset }))
    return { plan: planOf(w, items), mates: beltMates(items, w.exerciseById) }
  }, [w, shape])
  const bodyKg = bodyKgOf(w)
  // what each lift has behind it, for last time's numbers beside its sets
  const ids = exercises.map((we) => we.exerciseId).join(' ')
  const pasts = useMemo(() => (ids ? ids.split(' ').map((id) => pastOf(w.exerciseById.get(id), w.workouts, bodyKg)) : []), [w.workouts, w.exerciseById, ids, bodyKg])
  if (!active) return null
  // the weight a lift sharing the belt has put in for a round, where the two were planned at one weight
  const planned = (i: number, k: number) => {
    const t = plan[i]
    return t ? ((t.perSet[k] ?? t).kg ?? 0) : undefined
  }
  const worn = (i: number) => (k: number) => {
    for (const j of mates[i] ?? []) {
      const kg = working(active.exercises[j])[k]?.kg
      if (kg !== undefined && planned(j, k) !== undefined && planned(j, k) === planned(i, k)) return kg
    }
  }
  const done = active.exercises.reduce((a, we) => a + working(we).filter((s) => s.done).length, 0)
  const total = active.exercises.reduce((a, we) => a + working(we).length, 0)
  // a superset's exercises are tagged A1, A2 and sit close together, joined by the link between them
  const tags = supersetTags(active.exercises)
  // a card an exercise, except lifts that go round on one belt and sit next to each other: they're one card, logged
  // a round at a time. Every card's rows are worked out here, so the cubes under the name say what the ticks do
  const cards = cardsOf(active.exercises.length, mates).map((card) => {
    const found = card.flatMap((n) => {
      const we = active.exercises[n]
      const ex = w.exerciseById.get(we.exerciseId)
      const target = plan[n]
      return ex && target && pasts[n] ? [{ tag: tags[n], ex, we, target, past: pasts[n], worn: worn(n) }] : []
    })
    const belt = found.length > 1 ? beltCard(found, bodyKg) : undefined
    const lifts: Lift[] = found.map((l, at) => ({ ...l, rows: belt ? belt.rows[at] : logRows(l.ex, l.we, l.target, l.past, bodyKg, l.worn) }))
    return { first: card[0], n: card.length, lifts, belt }
  })
  const counted = cards.flatMap((c) => c.lifts.map((l) => ({ id: l.we.id, rows: l.rows.filter((r) => r.k !== undefined) }))).filter((l) => l.rows.length)
  const sets = counted.reduce((a, l) => a + l.rows.length, 0)
  // as big as fit on one line
  const cube = Math.max(9, Math.min(15, Math.floor((CUBES_ROOM - (counted.length - 1) * CUBES_GAP.lift - (sets - counted.length) * CUBES_GAP.set) / Math.max(1, sets))))

  const addExercise = () =>
    open({
      type: 'pickExercise',
      onPick: (id) => update((x) => ({ ...x, exercises: [...x.exercises, { id: uid(), exerciseId: id, sets: [blankSet(), blankSet(), blankSet()] }] })),
    })
  const joined = (i: number) => !!active.exercises[i].superset && active.exercises[i].superset === active.exercises[i + 1]?.superset
  const link = (i: number) => update((x) => ({ ...x, exercises: toggleSuperset(x.exercises, i, uid) }))

  return (
    <>
      <div className="lgt">
        <button className="ib" aria-label="Minimise workout" title="Minimise" onClick={() => setOpen(false)}>
          <Glyph name="down" size={24} width={1.8} />
        </button>
        <div>
          <b>{active.name}</b>
          <span className="tabular-nums">
            {done} of {total} sets
          </span>
        </div>
        <Lit small onClick={() => setFinishing(true)}>
          Finish
        </Lit>
      </div>
      {/* every set that counts as a cube, a group a lift: lit once it's ticked, yellow for a best */}
      {sets > 0 && (
        <div className="lgc" role="img" aria-label={`${done} of ${total} sets done`}>
          {counted.map((l) => (
            <span key={l.id}>
              {l.rows.map((r) => (
                <Cube key={r.s.id} size={cube} state={r.s.done ? (r.best ? 'best' : 'done') : 'todo'} />
              ))}
            </span>
          ))}
        </div>
      )}

      <div className="lgs">
        <div className="mx-auto max-w-app">
          {cards.map((card, at) => {
            const i = card.first
            const above = at ? cards[at - 1].n : 0
            if (!card.lifts.length) return null
            return (
              <Fragment key={active.exercises[i].id}>
                {/* on the line between two exercises, the link that makes them a superset */}
                {i > 0 && (
                  <SupersetLink linked={joined(i - 1)} onToggle={() => link(i - 1)} above={w.exerciseById.get(active.exercises[i - 1].exerciseId)?.name ?? 'This exercise'} />
                )}
                {card.belt ? (
                  <RoundsCard lifts={card.lifts} card={card.belt} above={above} onLift={setLift} />
                ) : (
                  <ExerciseCard lift={card.lifts[0]} above={above} onLift={setLift} />
                )}
              </Fragment>
            )
          })}
          <Rows className={cards.length ? 'lined' : ''}>
            <AddRow onClick={addExercise}>Add exercise</AddRow>
          </Rows>
        </div>
      </div>

      <FinishSheet open={finishing} onClose={() => setFinishing(false)} />
      <LiftLayer id={lift} onClose={() => setLift(undefined)} />
    </>
  )
}

/** the column over last time's sets: the session they come from isn't always the latest */
const pastLabel = (past: Past) => (past.base && past.base !== past.history[0] ? 'Week’s best' : 'Last time')

/** Changes to the workout in progress, by exercise and set. */
function useLog() {
  const update = useStore((s) => s.updateActive)
  const say = useUi((s) => s.say)
  const patchEx = (id: string, fn: (x: WorkoutExercise) => WorkoutExercise) => update((x) => ({ ...x, exercises: x.exercises.map((e) => (e.id === id ? fn(e) : e)) }))
  const patchSet = (id: string, setId: string, p: Partial<SetEntry>) => patchEx(id, (e) => ({ ...e, sets: e.sets.map((s) => (s.id === setId ? { ...s, ...p } : s)) }))
  /** tick a set, writing down what it was prefilled with, or untick one that's done */
  const tick = (ex: Exercise, id: string, r: Row) => {
    const t = tickOf(ex, r)
    if ('missing' in t) return say(t.missing === 'weight' ? 'Add the weight first' : t.missing === 'seconds' ? 'Add the seconds first' : 'Add your reps first')
    patchSet(id, r.s.id, t.patch)
  }
  /** move a card of `n` exercises, the first of them `id`, up past the card above it, which has `above` */
  const up = (id: string, n: number, above: number) =>
    update((x) => ({
      ...x,
      exercises: moveUp(
        x.exercises,
        x.exercises.findIndex((e) => e.id === id),
        n,
        above,
      ),
    }))
  /** take an exercise out, with a way back for a moment: its sets go with it */
  const takeOut = (we: WorkoutExercise, name: string) => {
    const was = useStore.getState().active
    if (!was) return
    update((x) => ({ ...x, exercises: tidySupersets(x.exercises.filter((e) => e.id !== we.id)) }))
    say(`${name} taken out`, () => update((x) => putBack(x, was, we.id)))
  }
  return { update, patchEx, patchSet, tick, up, takeOut }
}

/** The cube that ticks a set: glass until it's done, lit once it is, and yellow when the set is a new best. */
function Tick({ r, onClick }: { r: Row; onClick: () => void }) {
  return (
    <button
      aria-label={r.s.done ? `${r.best ? 'A new best. ' : ''}Mark set not done` : 'Mark set done'}
      aria-pressed={r.s.done}
      onClick={onClick}
      className={`tick ${r.best ? 'best' : ''}`}
    >
      <span className="tk">
        <Cube size={26} state={r.s.done ? (r.best ? 'best' : 'done') : 'todo'} />
      </span>
    </button>
  )
}

/** a set's label in its colour: a warm-up or a drop set in the tab's, a best in yellow */
const labelTone = (r: Row) => (r.s.kind === 'warmup' || r.s.kind === 'drop' ? 'w' : r.best ? 'k' : '')
const kindLabel = (s: SetEntry) => `${KIND_WORD[s.kind]}. Tap for a ${KIND_WORD[NEXT_KIND[s.kind]].toLowerCase()}`
const lastText = (ex: Exercise, r: Row) => (r.previous ? setText(ex, r.previous).replace(' reps', '') : '')
// with nothing planned, weight added to you is none, and so is a warm-up or a drop set on a bar: bodyweight
const weightHint = (ex: Exercise, r: Row) => (r.phKg !== undefined ? fmtKg(r.phKg) : ex.kind === 'weighted-bodyweight' || r.s.kind === 'warmup' || r.s.kind === 'drop' ? '0' : '')
/** what to lift and why, under a lift's name: "72.5 kg × 8 · +1 rep" */
const aim = (l: Lift) => (
  <>
    {targetText(l.ex, l.target)}
    {hasNote(l.target) && (
      <>
        {' · '}
        <MoveNote t={l.target} />
      </>
    )}
  </>
)

/** One end of the bar with the plates for a side on it, biggest first, and what they are beside it. */
function Plates({ list }: { list: number[] }) {
  return (
    <div className="plates" role="img" aria-label={`${list.map(fmtKg).join(' + ')} a side`}>
      <i className="barb" />
      {list.map((p, i) => (
        // the big ones tall and thick, the change small
        <i key={i} className="pl" style={{ height: 22 + p * 1.5, width: p >= 10 ? 14 : p >= 5 ? 11 : 7 }} />
      ))}
      <i className="barb e" />
      <span aria-hidden="true">{list.map(fmtKg).join(' · ')} a side</span>
    </div>
  )
}

/**
 * One lift in the logger: its name (a tap opens its page over the logger), what to lift and why, the plates on a
 * barbell, and a row a set: its number (a tap makes it a warm-up, then a drop set), last time's, the weight, the
 * reps and the cube that ticks it. `above` is how many exercises the card above has, which moving it up goes past.
 */
function ExerciseCard({ lift, above, onLift }: { lift: Lift; above: number; onLift: (id: string) => void }) {
  const log = useLog()
  const { ex, we, past, rows } = lift
  const weighted = loaded(ex)
  const timed = ex.kind === 'duration'

  // the bar for the next set you'll lift, for the plates
  const nextUp = rows.find((r) => !r.s.done && r.s.kind !== 'warmup') ?? rows[rows.length - 1]
  const barKg = nextUp ? (nextUp.s.kg ?? nextUp.phKg) : undefined
  const perSide = ex.equipment === 'barbell' && barKg !== undefined && barKg > 20 ? plates(barKg) : []
  const lastSet = we.sets[we.sets.length - 1]

  return (
    <section className="ex">
      <header>
        <div>
          <button className="exn" onClick={() => onLift(ex.id)}>
            {lift.tag && <i className="st">{lift.tag}</i>}
            {ex.name}
          </button>
          <span>{aim(lift)}</span>
        </div>
        <div className="flex flex-none">
          {above > 0 && (
            <button className="mv" aria-label={`Move ${ex.name} up`} onClick={() => log.up(we.id, 1, above)}>
              <Glyph name="up" size={18} />
            </button>
          )}
          <button className="x" aria-label={`Take ${ex.name} out`} onClick={() => log.takeOut(we, ex.name)}>
            <Glyph name="close" size={18} />
          </button>
        </div>
      </header>
      {perSide.length > 0 && <Plates list={perSide} />}

      {rows.length > 0 && (
        <div className="sr hdr">
          <span>Set</span>
          <span>{pastLabel(past)}</span>
          <span>{weighted && (ex.kind === 'weighted-bodyweight' ? '+ kg' : 'kg')}</span>
          <span>{timed ? 'Secs' : 'Reps'}</span>
          <span />
        </div>
      )}
      {rows.map((r) => (
        <div key={r.s.id} className={`sr ${r.s.done ? 'done' : ''}`}>
          <button aria-label={kindLabel(r.s)} onClick={() => log.patchSet(we.id, r.s.id, { kind: NEXT_KIND[r.s.kind] })} className={`sn ${labelTone(r)}`}>
            {r.label}
          </button>
          <span className="last">{lastText(ex, r)}</span>
          {weighted ? <NumInput label="Weight in kg" decimal value={r.s.kg} placeholder={weightHint(ex, r)} onChange={(v) => log.patchSet(we.id, r.s.id, { kg: v })} /> : <span />}
          <NumInput
            label={timed ? 'Seconds' : 'Reps'}
            value={timed ? r.s.secs : r.s.reps}
            placeholder={r.phCount !== undefined ? String(r.phCount) : ''}
            onChange={(v) => log.patchSet(we.id, r.s.id, timed ? { secs: v } : { reps: v })}
          />
          <Tick r={r} onClick={() => log.tick(ex, we.id, r)} />
        </div>
      ))}

      <div className="exb">
        <Press icon="plus" label="One more set" onClick={() => log.patchEx(we.id, (e) => ({ ...e, sets: [...e.sets, blankSet()] }))}>
          Set
        </Press>
        {lastSet && (
          <Press icon="minus" label={`Remove the last ${KIND_WORD[lastSet.kind].toLowerCase()}`} onClick={() => log.patchEx(we.id, (e) => ({ ...e, sets: e.sets.slice(0, -1) }))}>
            {LESS_WORD[lastSet.kind]}
          </Press>
        )}
        <Press icon="plus" label="Add a drop set" onClick={() => log.patchEx(we.id, (e) => ({ ...e, sets: [...e.sets, blankSet('drop')] }))}>
          Drop
        </Press>
      </div>
    </section>
  )
}

/**
 * Lifts that go round on one belt and sit next to each other, as one card logged in turns: a round at a time, with
 * one box for the belt beside the lifts it's for (typed once, it goes on each of them) and each lift's own reps and
 * tick. A round the plan gives them different weights in, or where you've put different weights on them, keeps a box
 * each. A warm-up sits over the round it leads into and a drop set under the round it follows, with a box of their
 * own. How it's laid out is worked out in lib/logging (`beltCard`).
 */
function RoundsCard({
  lifts,
  card,
  above,
  onLift,
}: {
  /** the lifts, in the workout's order */
  lifts: Lift[]
  /** the rounds, who's in each, where the belt is shared, and the warm-ups and drop sets between them */
  card: BeltCard
  /** how many exercises the card above has, which moving this one up goes past */
  above: number
  /** open a lift's page */
  onLift: (id: string) => void
}) {
  const log = useLog()
  const [dropping, setDropping] = useState(false)
  const at = (x: { exercises: WorkoutExercise[] }) => x.exercises.findIndex((e) => e.id === lifts[0].we.id)
  // the card moves as one, and its link gives each lift a card of its own again
  const split = () => log.update((x) => ({ ...x, exercises: splitCard(x.exercises, at(x), lifts.length, uid) }))
  const mine = (id: string) => lifts.some((l) => l.we.id === id)
  /** the belt for a round, on every lift in it */
  const setBelt = (k: number, kg: number | undefined) =>
    log.update((x) => ({
      ...x,
      exercises: x.exercises.map((e) => {
        const s = mine(e.id) ? working(e)[k] : undefined
        return s ? { ...e, sets: e.sets.map((y) => (y.id === s.id ? { ...y, kg } : y)) } : e
      }),
    }))
  const addRound = () => log.update((x) => ({ ...x, exercises: x.exercises.map((e) => (mine(e.id) ? { ...e, sets: [...e.sets, blankSet()] } : e)) }))
  // the last thing on the card goes: a drop set or a warm-up after the last round, else the last round itself
  const removeLast = () => {
    const gone = new Set(card.last.map((x) => x.id))
    log.update((x) => ({ ...x, exercises: x.exercises.map((e) => (mine(e.id) ? { ...e, sets: e.sets.filter((s) => !gone.has(s.id)) } : e)) }))
  }
  const lastKind = card.last.length === 1 ? lifts[card.last[0].n].we.sets.find((s) => s.id === card.last[0].id)?.kind : undefined
  const lessWord = lastKind === 'drop' || lastKind === 'warmup' ? LESS_WORD[lastKind] : 'Round'

  /** a lift's name over last time's set, its tag first: in a round the tag is what a set's number is elsewhere */
  const who = (l: Lift, r: Row, button?: boolean) => (
    <span className="m">
      <b>
        {l.tag &&
          (button ? (
            <button
              aria-label={`${l.ex.name}, ${kindLabel(r.s).toLowerCase()}`}
              onClick={() => log.patchSet(l.we.id, r.s.id, { kind: NEXT_KIND[r.s.kind] })}
              className={`st -my-3 -ml-2 py-3 pl-2 pr-1 ${r.best ? 'k' : ''}`}
            >
              {l.tag}
            </button>
          ) : (
            <i className="st">{l.tag}</i>
          ))}
        {l.ex.name}
      </b>
      <span>{lastText(l.ex, r)}</span>
    </span>
  )
  const reps = (l: Lift, r: Row) => (
    <NumInput
      label={`${l.ex.name} reps`}
      value={r.s.reps}
      placeholder={r.phCount !== undefined ? String(r.phCount) : ''}
      onChange={(v) => log.patchSet(l.we.id, r.s.id, { reps: v })}
    />
  )
  const weight = (l: Lift, r: Row) => (
    <NumInput label={`${l.ex.name} weight in kg`} decimal value={r.s.kg} placeholder={weightHint(l.ex, r)} onChange={(v) => log.patchSet(l.we.id, r.s.id, { kg: v })} />
  )
  /** a warm-up or a drop set: a row of its own, with its own weight */
  const extra = ({ n, r }: Turn) => (
    <div key={r.s.id} className={`sr ${r.s.done ? 'done' : ''}`}>
      <button aria-label={kindLabel(r.s)} onClick={() => log.patchSet(lifts[n].we.id, r.s.id, { kind: NEXT_KIND[r.s.kind] })} className={`sn ${labelTone(r)}`}>
        {r.label}
      </button>
      {who(lifts[n], r)}
      {weight(lifts[n], r)}
      {reps(lifts[n], r)}
      <Tick r={r} onClick={() => log.tick(lifts[n].ex, lifts[n].we.id, r)} />
    </div>
  )
  /** a round: the belt, typed once, beside its lifts in turn */
  const round = (k: number) => {
    const turns = card.turns(k)
    const one = card.shared(k)
    return (
      <div className={`rd ${one ? '' : 'own'}`}>
        <span className={`sn ${turns.every((t) => t.r.s.done) ? 'on' : ''}`}>{k + 1}</span>
        {one && (
          <label className="bb">
            <NumInput label="Weight on the belt in kg" decimal value={card.on(k)} placeholder={weightHint(lifts[turns[0].n].ex, turns[0].r)} onChange={(v) => setBelt(k, v)} />
            <small>belt</small>
          </label>
        )}
        <div className="rl">
          {turns.map(({ n, r }) => (
            <div key={r.s.id} className={r.s.done ? 'done' : undefined}>
              {who(lifts[n], r, true)}
              {!one && weight(lifts[n], r)}
              {reps(lifts[n], r)}
              <Tick r={r} onClick={() => log.tick(lifts[n].ex, lifts[n].we.id, r)} />
            </div>
          ))}
        </div>
      </div>
    )
  }

  return (
    <section className="ex">
      <header>
        <div>
          <div className="exn flex-wrap gap-x-[18px]">
            {lifts.map((l) => (
              <button key={l.we.id} onClick={() => onLift(l.ex.id)} className="flex items-center gap-2 text-left">
                {l.tag && <i className="st">{l.tag}</i>}
                {l.ex.name}
              </button>
            ))}
          </div>
          {lifts.map((l) => (
            <span key={l.we.id}>
              {l.tag && <i className="st mr-1.5">{l.tag}</i>}
              {aim(l)}
            </span>
          ))}
        </div>
        <div className="flex flex-none">
          {above > 0 && (
            <button className="mv" aria-label={`Move ${lifts.map((l) => l.ex.name).join(' and ')} up`} onClick={() => log.up(lifts[0].we.id, lifts.length, above)}>
              <Glyph name="up" size={18} />
            </button>
          )}
          <button className="x text-hue-2" aria-label="Give each its own card" onClick={split}>
            <Glyph name="link" size={18} />
          </button>
        </div>
      </header>

      <div className="rd hdr">
        <span>Set</span>
        <span />
        <div>
          <span>{lifts.every((l) => pastLabel(l.past) !== 'Last time') ? 'Week’s best' : 'Last time'}</span>
          <span>Reps</span>
          <span />
        </div>
      </div>

      {/* a warm-up sits over the round it leads into, a drop set under the round it follows */}
      {card.drops[0].map(extra)}
      {Array.from({ length: card.rounds }, (_, k) => (
        <Fragment key={k}>
          {card.warmups[k].map(extra)}
          {round(k)}
          {card.drops[k + 1].map(extra)}
        </Fragment>
      ))}
      {card.warmups[card.rounds].map(extra)}

      <div className="exb">
        <Press icon="plus" label="One more round" onClick={addRound}>
          Round
        </Press>
        {card.last.length > 0 && (
          <Press icon="minus" label={`Remove the last ${lessWord.toLowerCase()}`} onClick={removeLast}>
            {lessWord}
          </Press>
        )}
        <Press icon="plus" label="Add a drop set" className={dropping ? 'on' : ''} onClick={() => setDropping((d) => !d)}>
          Drop
        </Press>
      </div>
      {/* which lift the drop set is for */}
      {dropping && (
        <div className="exb">
          {lifts.map((l) => (
            <Press
              key={l.we.id}
              onClick={() => {
                log.patchEx(l.we.id, (e) => ({ ...e, sets: [...e.sets, blankSet('drop')] }))
                setDropping(false)
              }}
            >
              {l.tag && <i className="st">{l.tag}</i>}
              {l.ex.name}
            </Press>
          ))}
        </div>
      )}
    </section>
  )
}

/** How the session felt, in four words. It's stored on the 1–10 scale training load is worked out from. */
const EFFORT = [
  { value: 4, label: 'Easy' },
  { value: 6, label: 'Solid' },
  { value: 8, label: 'Hard' },
  { value: 10, label: 'All out' },
]

/**
 * Finishing: the sets and the bests in them, how it felt, and, when today wasn't the workout as it stands (a lift
 * added or taken out, sets added or taken off, the order or the supersets changed), whether the workout keeps those
 * changes. It does unless you say not; it's the only way the logger changes a workout.
 */
function FinishSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const w = useWorld()
  const active = useStore((s) => s.active)
  const finish = useStore((s) => s.finishWorkout)
  const discard = useStore((s) => s.discardWorkout)
  const saveRoutine = useStore((s) => s.saveRoutine)
  // the workout it came from, if it's one of yours
  const routine = useStore((s) => s.routines.find((r) => r.id === s.active?.routineId))
  const setOpen = useUi((s) => s.setWorkoutOpen)
  const say = useUi((s) => s.say)
  const nav = useNavigate()
  const [srpe, setSrpe] = useState(6)
  const [keep, setKeep] = useState(true)
  const [sure, setSure] = useState(false)
  const changes = useMemo(() => (open && routine && active ? changesOf(routine.items, active.exercises) : []), [open, routine, active])
  const bests = useMemo(
    () =>
      open && active ? recordsIn({ ...active, exercises: active.exercises.map((we) => ({ ...we, sets: we.sets.filter((x) => x.done) })) }, w.workouts, w.exerciseById).length : 0,
    [open, active, w],
  )
  if (!active) return null
  const done = active.exercises.reduce((a, we) => a + working(we).filter((s) => s.done).length, 0)
  const total = active.exercises.reduce((a, we) => a + working(we).length, 0)

  const save = () => {
    if (routine && keep && changes.length) saveRoutine({ ...routine, items: keptItems(active.exercises) })
    const wk = finish(srpe)
    onClose()
    setOpen(false)
    if (wk) nav(`/lift/history/${wk.id}?fresh=1`)
  }
  const bin = () => {
    if (!sure) return setSure(true)
    discard()
    onClose()
    setOpen(false)
    say('Workout discarded')
  }

  return (
    <Sheet open={open} onClose={onClose} title={active.name} hue="lift">
      {/* the sets that will be saved: unticked ones are left out */}
      <p className="under l tabular-nums">
        {done < total ? `${done} of ${total}` : done} {total === 1 ? 'set' : 'sets'}
        {bests > 0 && <i className="new float-right not-italic">{bests === 1 ? '1 best' : `${bests} bests`}</i>}
      </p>

      <div className="lab">How did it feel?</div>
      <Segmented value={srpe} options={EFFORT} onChange={setSrpe} />

      {routine && changes.length > 0 && (
        <>
          <Rows className="gap">
            <div className="row">
              <span className="m">
                <b>Keep the changes in {routine.name}</b>
              </span>
              <Toggle on={keep} onChange={setKeep} label={`Keep the changes in ${routine.name}`} />
            </div>
          </Rows>
          <div className={`chg ${keep ? '' : 'off'}`}>
            {changes.map((c) => (
              <div key={c.exerciseId + (c.removed ? '-' : '')}>
                <span>{w.exerciseById.get(c.exerciseId)?.name ?? 'Exercise'}</span>
                <b>{changeText(c)}</b>
              </div>
            ))}
          </div>
        </>
      )}

      <Lit ctr className="gap2" disabled={!done} onClick={save}>
        Save workout
      </Lit>
      <Quiet bad={sure} onClick={bin}>
        {sure ? 'Tap again to discard' : 'Discard workout'}
      </Quiet>
    </Sheet>
  )
}

/** A workout minimised: a line just above the tab bar with its object turning, its name and how far it's got. A tap brings the logger back. */
export function MiniWorkoutBar() {
  const w = useWorld()
  const active = useStore((s) => s.active)
  const open = useUi((s) => s.workoutOpen)
  const setOpen = useUi((s) => s.setWorkoutOpen)
  if (!active || open) return null
  const done = active.exercises.reduce((a, we) => a + working(we).filter((s) => s.done).length, 0)
  const total = active.exercises.reduce((a, we) => a + working(we).length, 0)
  return (
    <button onClick={() => setOpen(true)} aria-label={`Back to ${active.name}: ${done} of ${total} sets`} className="mini kb-hide h-lift">
      <Sprite name={workoutObject(w, active.routineId)} size={44} />
      <span className="m">
        <b>{active.name}</b>
        <span className="tabular-nums">
          {done} of {total} sets
        </span>
      </span>
      <Glyph name="up" size={22} />
    </button>
  )
}
