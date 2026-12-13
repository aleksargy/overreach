// Lifting: what to do next session, what you've done, and how it's moving.
//
// The plan is double progression, worked out from what you lifted: every
// exercise has a rep range and one working weight. The range is your first set's
// when your sets fall from one to the next, and every set's when they come out
// level (`firstOf`). Short of the top, that set aims for one more rep each session
// and the others for what they did last time; at the top the weight goes up: a
// step, and more only while a step leaves the reps over the top, and the reps
// start again from what an estimated one-rep max says the new weight leaves you,
// never under the bottom of the range, each set after the first your usual fall
// fewer (`fallOf`). The estimate is Epley's formula with your own constant,
// learned from your sets as you lift (`curvesOf`).
// Lighter sets before the first at the working weight are the ramp up to it: they
// keep their weight and reps, and the rules run on the sets from there.
// Around that: a step too big to make the bottom of the range waits for more
// reps; every set at the working weight far under the range sets it again from
// the first; under the range two weeks running takes a tenth off to build back
// from, and so does a long break; five weeks at a weight with nothing gained is
// stuck, which takes the next step if it's in reach and a tenth off if it isn't.
// Weight added to you counts with your body weight.
//
// Each week (Monday to Sunday) counts once, as its best session of the lift: a
// lift done twice a week moves on from the better of the two, so a tired second
// go doesn't pull it down, and backing off counts weeks, not sessions.
//
// A reverse pyramid (`Exercise.pyramid`) is a top set and the sets that follow it
// down. The top set moves by the rules above, as straight sets do: at the top
// of its range, the fewest steps that bring its reps back under the top. Each
// set after it sits a tenth of the load under the one above,
// two reps higher, at the reps its last go says it would get there; one that was
// already a step down the pyramid and still fits under the set above keeps its
// weight and aims for one more rep. So the sets come down in even steps, whatever
// shape the last session had.
// A drop set is extra work logged after a set: it counts in the volume but never
// moves a target. Exercises in a superset are done in turns and move on their
// own, except lifts that add weight to you: they go round on one belt, at the
// weaker lift's weight, and the other does more reps (`planFor`).
//
// A programme is some of your workouts, for a number of weeks or with no end:
// Next up only comes from the one you're on. How many times a week it comes round
// isn't set: it's what your weeks of it have been (`perWeekOf`).

import { addDays, differenceInCalendarWeeks, parseISO, startOfWeek } from 'date-fns'
import { EQUIPMENT, MUSCLES } from '../data/exercises'
import type { Equipment, Exercise, LiftSummary, Muscle, Programme, ProgrammeRun, Routine, SetEntry, Workout } from '../data/types'
import { isoDay } from './format'
import { median, round } from './math'

/** A set that counts: done, and not a warm-up or a drop set. */
export const isWorking = (s: SetEntry) => s.done && s.kind !== 'warmup' && s.kind !== 'drop'

/** Tracked by the weight on the bar, or the weight added to you. */
export const loaded = (ex: Pick<Exercise, 'kind'>) => ex.kind === 'weight' || ex.kind === 'weighted-bodyweight'

export function volume(w: Workout): number {
  let v = 0
  // drop sets are work too
  for (const we of w.exercises) for (const s of we.sets) if (s.done && s.kind !== 'warmup' && s.kg && s.reps) v += s.kg * s.reps
  return v
}

export function workingSets(w: Workout): number {
  return w.exercises.reduce((a, we) => a + we.sets.filter(isWorking).length, 0)
}

export function liftSummary(w: Workout): LiftSummary {
  return { exercises: w.exercises.filter((we) => we.sets.some(isWorking)).length, sets: workingSets(w), volumeKg: Math.round(volume(w)) }
}

export interface ExerciseSession {
  workoutId: string
  date: string
  sets: SetEntry[]
}

/** Sessions for one exercise, newest first, only completed sets. */
export function historyFor(exerciseId: string, workouts: Workout[], excludeId?: string): ExerciseSession[] {
  const out: ExerciseSession[] = []
  for (const w of workouts) {
    if (w.id === excludeId || !w.end) continue
    for (const we of w.exercises) {
      if (we.exerciseId !== exerciseId) continue
      const sets = we.sets.filter((s) => s.done)
      if (sets.length) out.push({ workoutId: w.id, date: w.start, sets })
    }
  }
  return out.sort((a, b) => b.date.localeCompare(a.date))
}

// ---- equipment: one lift, a history for each thing it's done with
//
// Switch lateral raises from dumbbells to a cable and the weights mean something else: 5 kg on the stack after 9 kg
// dumbbells is no step back. So every logged exercise says what it was done with (`WorkoutExercise.equipment`,
// written down as the session is saved), and a lift only goes on from its sessions on the equipment it's on now. The
// rest stay, as the same lift on the other equipment: a history of their own, picked up again if you go back to it.

/** the id a lift's sessions on other equipment go by: its own, then the equipment */
const variantId = (id: string, equipment: Equipment) => `${id}~${equipment}`
/** A lift's own id, from its own or from one of its other equipment's. */
export const baseId = (id: string) => id.split('~')[0]

/**
 * Sessions with what each exercise was done with written down: any that doesn't say yet takes what the exercise is on
 * now. That's every session logged before the app kept track, so the day it starts, nothing has moved.
 */
export function withEquipment(workouts: Workout[], exercises: Map<string, Exercise>): Workout[] {
  return workouts.map((w) =>
    w.exercises.every((we) => we.equipment || !exercises.has(we.exerciseId))
      ? w
      : { ...w, exercises: w.exercises.map((we) => (we.equipment ? we : { ...we, equipment: exercises.get(we.exerciseId)?.equipment })) },
  )
}

/**
 * Sessions and exercises with each lift's history split by equipment: an exercise logged with something other than
 * what the lift is on now counts as a lift beside it (`variantOf`), named with what it was done with. So targets,
 * bests, progress and goals, which all go by the lift, only ever see one equipment's sessions. An exercise that
 * doesn't say what it was done with (the sample lifter's) goes with what the lift is on now.
 */
export function byEquipment(workouts: Workout[], exercises: Map<string, Exercise>): { workouts: Workout[]; exercises: Map<string, Exercise> } {
  const all = new Map(exercises)
  const split = workouts.map((w) => {
    if (w.exercises.every((we) => !we.equipment || we.equipment === exercises.get(we.exerciseId)?.equipment)) return w
    return {
      ...w,
      exercises: w.exercises.map((we) => {
        const ex = exercises.get(we.exerciseId)
        if (!ex || !we.equipment || we.equipment === ex.equipment) return we
        const id = variantId(ex.id, we.equipment)
        if (!all.has(id))
          all.set(id, { ...ex, id, equipment: we.equipment, name: `${ex.name} · ${EQUIPMENT.find((e) => e.key === we.equipment)?.label ?? we.equipment}`, variantOf: ex.id })
        return { ...we, exerciseId: id }
      }),
    }
  })
  return { workouts: split, exercises: all }
}

/** A lift on everything it's been done with that has sessions, the equipment it's on now first. */
export function setupsOf(ex: Exercise, workouts: Workout[], exercises: Map<string, Exercise>): Exercise[] {
  const base = exercises.get(ex.variantOf ?? ex.id) ?? ex
  const others = [...exercises.values()].filter((e) => e.variantOf === base.id && workouts.some((w) => w.exercises.some((we) => we.exerciseId === e.id)))
  return [base, ...others]
}

/**
 * Say what a lift was done with in one session, and in every session before it that was on the same thing as that
 * one: the day you changed equipment, everything up to it was on the old one. Later sessions, and earlier ones already
 * on something else, stay as they are.
 */
export function doneWith(workouts: Workout[], exerciseId: string, workoutId: string, equipment: Equipment): Workout[] {
  const at = workouts.find((w) => w.id === workoutId)
  const was = at?.exercises.find((we) => we.exerciseId === exerciseId)?.equipment
  if (!at) return workouts
  return workouts.map((w) =>
    w.start <= at.start && w.exercises.some((we) => we.exerciseId === exerciseId && we.equipment === was)
      ? { ...w, exercises: w.exercises.map((we) => (we.exerciseId === exerciseId && we.equipment === was ? { ...we, equipment } : we)) }
      : w,
  )
}

/** The sets the targets go on, in order: not warm-ups, and not drop sets. */
export const mainSets = (sets: SetEntry[]) => sets.filter((s) => s.kind !== 'warmup' && s.kind !== 'drop')
const work = mainSets

/**
 * A session's sets that count without a go at more weight: a set heavier than any that made the range and three reps
 * or more short of it, when two or more sets at one lighter weight made the range. Those are the working sets, and the
 * heavier one was a try (Alex did 10 × 10, 10 × 12 on his tri press, then 12.5 for 3: 12.5 isn't his working weight,
 * and the 10s aren't a ramp up to it). A ramp, one set at each weight on the way up, is left as it is.
 */
export function withoutTries(ex: Pick<Exercise, 'kind' | 'repRange'>, sets: SetEntry[]): SetEntry[] {
  if (!loaded(ex)) return sets
  const [lo] = ex.repRange
  const made = sets.filter((s) => (s.reps ?? 0) >= lo)
  const kgs = made.map((s) => s.kg ?? 0)
  if (!kgs.some((kg, i) => kgs.indexOf(kg) !== i)) return sets
  const top = Math.max(...kgs)
  const kept = sets.filter((s) => !((s.kg ?? 0) > top && (s.reps ?? 0) <= lo - FAR))
  return kept.length === sets.length ? sets : kept
}
const countOf = (ex: Pick<Exercise, 'kind'>, s: SetEntry) => (ex.kind === 'duration' ? (s.secs ?? 0) : (s.reps ?? 0))

/** The most you moved in a session: the heaviest working set of a loaded lift, the most reps or the longest hold of anything else. */
export function topOf(ex: Pick<Exercise, 'kind'>, sets: SetEntry[]): number {
  return Math.max(0, ...work(sets).map((s) => (loaded(ex) ? (s.kg ?? 0) : countOf(ex, s))))
}

export interface Target {
  /** the plan against last time: your first go, more weight, more reps (or sets), or backing off */
  move: 'first' | 'up' | 'more' | 'back'
  /** kg on the bar, or added to you; missing until there's a session to go on, or while it's bodyweight alone */
  kg?: number
  /**
   * reps (or seconds) to get at the working weight, at least: on the first set when your sets fall from one to the
   * next, each set after it your usual fall fewer, and on every set when they come out level (`firstOf`). In a
   * reverse pyramid, the top set's
   */
  count: number
  /**
   * What each set aims for, in order: never under `count`, nor under what that set did last time at this weight.
   * The ramp up to the working weight (lighter sets before it last time) keeps its own weight and reps, and in a
   * reverse pyramid each set has its own weight too. Sets past the end aim for `kg` and `count`.
   */
  perSet: { kg?: number; count: number }[]
  /** the change, in a few characters: "+2.5 kg", "+1 rep", "+1 set"; empty the first time */
  note: string
}

export interface TargetOptions {
  /** working sets the workout has: when last time had fewer, the weight waits until they're all done */
  sets?: number
  /** today, to spot a long break */
  now?: Date
  /** your body weight, for lifts that add weight to you */
  bodyKg?: number
}

const DAY = 86_400_000
/** reps over or under the range that say the weight was wrong rather than the day */
const FAR = 3
/** what's left after backing off: a tenth comes off */
const BACK_OFF = 0.9
/** the shortest break that takes a tenth off; three times your usual gap if that's longer */
const BREAK_DAYS = 28
/** the most the weight goes up in one go: a quarter of the load */
const MOST_UP = 1.25
/** weeks at one weight before it can count as stuck: a month, so a good day or a bad one isn't taken for a trend */
const STUCK = 5
/** a move of more than this much of the load is other equipment, or another way of doing the lift, not a heavier or lighter set */
const OTHER_KIT = 0.3

const roundTo = (x: number, step: number) => round(Math.round(x / step) * step, 2)
const floorTo = (x: number, step: number) => round(Math.floor(x / step + 1e-9) * step, 2)
export const fmtKg = (x: number) => (Number.isInteger(x) ? String(x) : x.toFixed(x * 10 === Math.round(x * 10) ? 1 : 2))
const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`

/** Epley's constant: a set of r reps at w kg says you'd lift w × (1 + r / 30) once. */
export const EPLEY = 30
/**
 * Reps a set of `reps` at `from` kg says you'd get at `kg`, by its estimated one-rep max: Epley's, or with your own
 * constant for the lift (`Exercise.curve`, learned by `curvesOf`).
 */
export const repsAt = (from: number, reps: number, kg: number, k = EPLEY) => k * ((from * (1 + reps / k)) / kg - 1)
/** The weight a set of `reps0` at `from` kg says you'd lift for `reps`. */
export const kgFor = (from: number, reps0: number, reps: number, k = EPLEY) => (from * (1 + reps0 / k)) / (1 + reps / k)
/** A set moved to another weight: the reps it says you'd get there, to the nearest one. */
const repsFor = (from: number, reps: number, kg: number, k = EPLEY) => Math.round(repsAt(from, reps, kg, k))

/** How long off before a tenth comes off: four weeks, or three times your usual gap between sessions if that's longer. */
export function breakDays(history: ExerciseSession[]): number {
  const gaps = history.slice(0, 9).flatMap((h, i, a) => (i ? [(Date.parse(a[i - 1].date) - Date.parse(h.date)) / DAY] : []))
  return Math.max(BREAK_DAYS, gaps.length >= 2 ? 3 * median(gaps) : 0)
}

/**
 * The latest sessions at `kg`, newest first, as long as they stayed at that weight: the reps that say how it went
 * there (`firstOf`), and the average.
 */
function atWeight(ex: Exercise, history: ExerciseSession[], kg: number, n: number, fall: number): { count: number; mean: number }[] {
  const out: { count: number; mean: number }[] = []
  for (const h of history.slice(0, n)) {
    const sets = withoutTries(ex, work(h.sets))
    if (!sets.length || Math.max(...sets.map((s) => s.kg ?? 0)) !== kg) break
    const reps = sets.filter((s) => (s.kg ?? 0) === kg).map((s) => s.reps ?? 0)
    out.push({ count: firstOf(reps, fall), mean: reps.reduce((a, b) => a + b, 0) / reps.length })
  }
  return out
}

/**
 * The reps that say how sets at one weight went, which the range is in: the first set's when your sets usually fall
 * from one to the next (`fallOf`), since that's the set you go up from and the ones after it give up their reps
 * whatever you do, and the weakest set's when they come out level. (Read from the weakest, the range Alex's sets
 * taught it, going down two or three reps a set, was 1–4 on his chin-ups: he asked for it to be read from his first.)
 */
const firstOf = (reps: number[], fall: number) => (fall >= 1 ? reps[0] : Math.min(...reps))

/** The reps your sets usually give up to the next at one weight, as the plan goes by it: none until three say, and whole reps. */
const planFall = (ex: Pick<Exercise, 'kind' | 'repRange'>, sessions: ExerciseSession[]) => Math.floor(fallOf(ex, sessions, 0))

/** How many sets a session ramped up through before its first at the working weight `kg` (they're all lighter). */
export const rampOf = (sets: SetEntry[], kg: number) =>
  Math.max(
    0,
    sets.findIndex((s) => (s.kg ?? 0) === kg),
  )

/** The Monday a day's week starts on, yyyy-MM-dd: weeks run Monday to Sunday. */
export const mondayOf = (d: Date | string) => isoDay(startOfWeek(typeof d === 'string' ? parseISO(d) : d, { weekStartsOn: 1 }))

/**
 * The better of two sessions of a lift, the one to build on: the heavier, as long as it reached the range there (its
 * first set, or its weakest when your sets come out level: `firstOf`), then the one with more reps on that set, then
 * more on average. A heavier go that fell short of the range loses to a lighter one that didn't; between two that fell
 * short, the one whose set says the most for a one-rep max wins. Work with nothing to load goes by the weakest set's
 * reps or seconds. A tie keeps the newer.
 */
function better(ex: Exercise, a: ExerciseSession, b: ExerciseSession, bodyKg = 0, fall = 0): ExerciseSession {
  const [lo] = ex.repRange
  const rank = (h: ExerciseSession) => {
    const main = withoutTries(ex, work(h.sets))
    if (!main.length) return { ok: false, kg: 0, got: 0, mean: 0, max: -1 }
    const kg = loaded(ex) ? topOf(ex, main) : 0
    const counts = (loaded(ex) ? main.slice(rampOf(main, kg)).filter((s) => (s.kg ?? 0) === kg) : main).map((s) => countOf(ex, s))
    const got = loaded(ex) ? firstOf(counts, fall) : Math.min(...counts)
    const load = kg + (ex.kind === 'weighted-bodyweight' ? bodyKg : 0)
    return { ok: !loaded(ex) || got >= lo, kg, got, mean: counts.reduce((x, y) => x + y, 0) / counts.length, max: load * (1 + got / 30) }
  }
  const x = rank(a)
  const y = rank(b)
  if (x.ok !== y.ok) return x.ok ? a : b
  if (!x.ok) return y.max > x.max ? b : a
  return y.kg > x.kg || (y.kg === x.kg && (y.got > x.got || (y.got === x.got && y.mean > x.mean))) ? b : a
}

/** A lift's sessions with each week (Monday to Sunday) as its best one, newest first: what targets go on. */
export function weeksOf(ex: Exercise, history: ExerciseSession[], bodyKg?: number): ExerciseSession[] {
  const fall = planFall(ex, history)
  const out: ExerciseSession[] = []
  let week = ''
  for (const h of history) {
    const k = mondayOf(h.date)
    if (k === week) out[out.length - 1] = better(ex, out[out.length - 1], h, bodyKg, fall)
    else out.push(h)
    week = k
  }
  return out
}

// ---- habits: the reps you work in and the shape of your sets, read from what you lift
//
// Nothing to set on an exercise. A lift starts from the range it comes with, and learns yours from what you do when
// you don't do what it says: put the weight up before the range said to and the top of it is where you went up from;
// keep the weight when it said to go up and the top is past what you did. Doing what it says changes nothing, so it
// never drifts on its own. (Reading the range from your reps did: replayed on simulated lifters, the weight going up
// pulled their reps down, the range followed and put the weight up sooner, a rep lower every two months with no
// strength gained.) The range keeps the width it came with, and a lift is a reverse pyramid when that's how you've
// been doing it.

/** sessions it takes to read the shape of your sets */
const HABIT_LEAST = 3

/** A session run as a reverse pyramid: a set after the first at the top weight is lighter. */
const runsDown = (ex: Pick<Exercise, 'kind' | 'repRange'>, sets: SetEntry[]) => {
  const main = withoutTries(ex, work(sets))
  const top = topOf(ex, main)
  return main.slice(rampOf(main, top) + 1).some((s) => (s.kg ?? 0) < top)
}

/**
 * How you do a lift, from its sessions (newest first): a reverse pyramid when two of the last three were, and the
 * range learned week by week from the one it comes with. A week the working weight went up from one whose first set
 * there (`firstOf`; a pyramid's top set) was under the top of the range, and not after five weeks at that weight
 * (that's stuck, and the plan's own doing), puts the top there; a week it stayed after one at the top or over, when
 * the next step was in reach, puts the top a rep past it. A move of more than 30% says nothing: that's other
 * equipment.
 */
export function habitsOf(ex: Exercise, sessions: ExerciseSession[], bodyKg?: number): Pick<Exercise, 'repRange' | 'pyramid'> {
  const pyramid = loaded(ex) && sessions.length >= HABIT_LEAST ? sessions.slice(0, 3).filter((h) => runsDown(ex, h.sets)).length >= 2 : ex.pyramid
  if (!loaded(ex)) return { repRange: ex.repRange, pyramid: undefined }
  // each week, oldest first: its working weight, and the reps that say how it went there
  const fall = planFall(ex, sessions)
  const weeks = weeksOf(ex, sessions, bodyKg)
    .flatMap((h) => {
      const main = withoutTries(ex, work(h.sets))
      if (!main.length) return []
      const top = topOf(ex, main)
      const from = main.slice(rampOf(main, top))
      return [
        {
          kg: top,
          count: pyramid
            ? countOf(ex, from[0])
            : firstOf(
                from.filter((s) => (s.kg ?? 0) === top).map((s) => countOf(ex, s)),
                fall,
              ),
        },
      ]
    })
    .reverse()
  const wide = Math.max(2, ex.repRange[1] - ex.repRange[0])
  const step = ex.increment || 2.5
  const body = ex.kind === 'weighted-bodyweight' ? bodyKg : 0
  let hi = ex.repRange[1]
  let held = 0
  for (let i = 1; i < weeks.length; i++) {
    const [was, now] = [weeks[i - 1], weeks[i]]
    // other equipment, or another way of doing it, isn't a heavier or lighter set: it says nothing about the range.
    // (Alex's overhead tri press had a week at 10 kg among his 25s, and going back up from it read as a top of 8)
    if (body !== undefined && was.kg + body > 0 && Math.abs(now.kg - was.kg) > OTHER_KIT * (was.kg + body)) {
      held = 0
      continue
    }
    if (now.kg > was.kg) {
      if (was.count > 0 && was.count < hi && held < STUCK - 1) hi = was.count
      held = 0
    } else if (now.kg === was.kg) {
      // a step too big to make the range waits for more reps by the plan's own rules: staying then is no say
      const reach = body === undefined || was.kg + body <= 0 || repsAt(was.kg + body, was.count, was.kg + step + body, ex.curve) >= Math.max(1, hi - wide)
      if (was.count >= hi && reach) hi = was.count + 1
      held++
    } else held = 0
  }
  return { repRange: [Math.max(1, hi - wide), Math.max(2, hi)], pyramid: pyramid || undefined }
}

/**
 * Every lift with its habits read from its sessions: the range and the shape of its sets (`habitsOf`), and how many
 * reps a change of weight is worth on it (`curvesOf`). What the targets, the plan and the goals go by.
 */
export function withHabits(exercises: Map<string, Exercise>, workouts: Workout[], bodyKg?: number): Map<string, Exercise> {
  const sessions = new Map<string, ExerciseSession[]>()
  for (const w of workouts) {
    if (!w.end) continue
    for (const we of w.exercises) {
      const sets = we.sets.filter((s) => s.done)
      if (sets.length) sessions.set(we.exerciseId, [...(sessions.get(we.exerciseId) ?? []), { workoutId: w.id, date: w.start, sets }])
    }
  }
  for (const list of sessions.values()) list.sort((a, b) => b.date.localeCompare(a.date))
  // the shape of your sets first, which says where a set's range ends; then your curve; then the range again by it
  const shaped = new Map(exercises)
  for (const [id, list] of sessions) {
    const ex = exercises.get(id)
    if (ex) shaped.set(id, { ...ex, ...habitsOf(ex, list, bodyKg) })
  }
  const curves = curvesOf(shaped, sessions, bodyKg)
  const out = new Map(exercises)
  for (const [id, ex] of exercises) {
    const curve = curves.get(id)
    const list = sessions.get(id)
    const habits = list && habitsOf({ ...ex, curve }, list, bodyKg)
    const changed = !!habits && (habits.repRange[0] !== ex.repRange[0] || habits.repRange[1] !== ex.repRange[1] || !!habits.pyramid !== !!ex.pyramid)
    if (changed || curve !== undefined) out.set(id, { ...ex, ...(changed ? habits : {}), ...(curve === undefined ? {} : { curve }) })
  }
  return out
}

// ---- your curve: how many reps a change of weight is worth
//
// Epley's formula says a set of r reps at w kg is worth w × (1 + r / 30) once, and from that what you'd get at any
// other weight: the reps a heavier weight is asked for, a set placed down a pyramid, the reps that follow a weight
// typed in. The 30 is everyone's. Yours is read from what you've lifted wherever the weight moved: a set at another
// weight than the same set last time, or a set lighter than the one before it. Each says what constant would have
// called it, and the further the weight moved the more it says. They're averaged with Epley's 30 counting as a few of
// them: first across all your lifts, then each lift from its own sets with yours counting the same way. So it starts
// as everyone's, turns into yours as you lift and follows you as you change (a set counts half after twelve weeks).
// (Alex's first month said about 16: after 80 × 9 he did 90 × 7, where Epley's said under 5, and his sets after a
// heavy one came in under what it said.)

/** how far a weight has to move between two sets to say anything: from 2%; over 30% is other equipment, not a heavier set */
const CURVE_MOVE: [number, number] = [0.02, OTHER_KIT]
/** what one set can say on its own, so an odd one (a cable stack's numbers, a bad day) can't swing it */
const CURVE_SAYS: [number, number] = [10, 60]
/** what the curve it starts from counts for: about five sets that moved the weight a tenth */
const CURVE_PRIOR = 0.05
/** how much less an older set counts: half after twelve weeks */
const CURVE_HALF_LIFE = 12 * 7 * DAY

interface Moved {
  /** the constant that would have called it */
  k: number
  /** what it says: the move's size squared, less as it gets older */
  w: number
}

/** The sets of a lift that moved the weight (sessions newest first): what each says the constant is, and how much it says. */
function movesOf(ex: Exercise, sessions: ExerciseSession[], bodyKg: number | undefined, newest: number): Moved[] {
  const body = ex.kind === 'weighted-bodyweight' ? bodyKg : 0
  if (!loaded(ex) || body === undefined) return []
  const out: Moved[] = []
  const add = (a: SetEntry, b: SetEntry, j: number, date: string) => {
    const [w1, w2] = [(a.kg ?? 0) + body, (b.kg ?? 0) + body]
    const [r1, r2] = [a.reps ?? 0, b.reps ?? 0]
    const move = Math.abs(w2 / w1 - 1)
    if (w1 <= 0 || w2 <= 0 || !r1 || !r2 || move < CURVE_MOVE[0] || move > CURVE_MOVE[1]) return
    // a set that got to the top of its range may have stopped there, short of what it could do
    if (r2 >= (ex.pyramid ? pyramidRange(ex, j) : ex.repRange)[1]) return
    const x = w1 / w2 - 1
    const k = (r2 - (r1 * w1) / w2) / x
    out.push({ k: Math.min(CURVE_SAYS[1], Math.max(CURVE_SAYS[0], k)), w: x * x * 0.5 ** ((newest - Date.parse(date)) / CURVE_HALF_LIFE) })
  }
  // each session from its top set on, oldest first: a set lighter than the one before it, and each set against the
  // same set last time
  const runs = sessions.map((h) => ({ date: h.date, sets: pyramidOf(ex, h.sets) })).reverse()
  runs.forEach((run, n) => {
    for (let j = 1; j < run.sets.length; j++) if ((run.sets[j].kg ?? 0) < (run.sets[j - 1].kg ?? 0)) add(run.sets[j - 1], run.sets[j], j, run.date)
    if (n)
      for (let j = 0; j < Math.min(run.sets.length, runs[n - 1].sets.length); j++) if (run.sets[j].kg !== runs[n - 1].sets[j].kg) add(runs[n - 1].sets[j], run.sets[j], j, run.date)
  })
  return out
}

/** The constant a lift's moves say, starting from `from`: their average, with `from` counting as a few of them. */
const curveFrom = (moved: Moved[], from: number) => moved.reduce((s, m) => s + m.k * m.w, CURVE_PRIOR * from) / moved.reduce((s, m) => s + m.w, CURVE_PRIOR)

/**
 * How many reps a change of weight is worth, lift by lift (sessions newest first): yours across every lift, starting
 * from Epley's 30, and each lift's from its own sets, starting from yours. A lift with nothing of its own has yours;
 * with nothing anywhere, there's no curve and Epley's goes.
 */
export function curvesOf(exercises: Map<string, Exercise>, sessions: Map<string, ExerciseSession[]>, bodyKg?: number): Map<string, number> {
  const newest = Math.max(0, ...[...sessions.values()].map((list) => (list.length ? Date.parse(list[0].date) : 0)))
  const moved = new Map<string, Moved[]>()
  for (const [id, list] of sessions) {
    const ex = exercises.get(id)
    if (ex) moved.set(id, movesOf(ex, list, bodyKg, newest))
  }
  const all = [...moved.values()].flat()
  const out = new Map<string, number>()
  if (!all.length) return out
  const yours = curveFrom(all, EPLEY)
  for (const ex of exercises.values()) if (loaded(ex)) out.set(ex.id, Math.round(curveFrom(moved.get(ex.id) ?? [], yours)))
  return out
}

/**
 * How many reps a set usually gives up to the one before it at the same weight, from your last ten sessions: `none`
 * until they say (one in the logger, which goes by it as you lift; none in the plan, so sets stay level until yours
 * aren't).
 */
export function fallOf(ex: Pick<Exercise, 'kind' | 'repRange'>, history: ExerciseSession[], none = 1): number {
  const falls = history.slice(0, 10).flatMap((h) => {
    const main = withoutTries(ex, work(h.sets))
    return main.slice(1).flatMap((s, i) => ((s.kg ?? 0) === (main[i].kg ?? 0) ? [countOf(ex, main[i]) - countOf(ex, s)] : []))
  })
  return falls.length >= 3 ? Math.max(0, Math.min(3, median(falls))) : none
}

/**
 * Whether the latest week of a lift set a best, in any of its sessions: a set at its working weight heavier than any
 * before that week, or with more reps than any before it at that weight or heavier (the bests the logger rings), or a
 * session whose best set says more for a one-rep max than any before. Nothing backs off from a best.
 */
function bestLately(ex: Exercise, sessions: ExerciseSession[], bodyKg?: number): boolean {
  if (!sessions.length) return false
  const week = mondayOf(sessions[0].date)
  const now = sessions.filter((h) => mondayOf(h.date) === week)
  const before = sessions.filter((h) => mondayOf(h.date) < week)
  if (!before.length) return false
  const earlier = before.flatMap((h) => withoutTries(ex, work(h.sets)))
  const most = Math.max(...before.map((h) => strengthOf(ex, h, bodyKg)))
  return now.some((h) => bestSets(ex, withoutTries(ex, work(h.sets)), earlier).size > 0 || strengthOf(ex, h, bodyKg) > most + 1e-9)
}

/**
 * What to do next time, from the sessions before (newest first), each week as its best session. Nothing to
 * load: one more rep on the weakest set, or five more seconds. Loaded, the ramp
 * up to the working weight stays as it was and, in order: a long break takes a
 * tenth off; every set at the working weight far under the range sets it again
 * from the first, to land mid-range; under the range two weeks running takes a
 * tenth off; stuck for five weeks takes the next step if it's in reach, else a
 * tenth off; the first set at the top (every set, when they come out level) earns
 * more weight, once the workout's sets are all done and the step is in reach: a
 * step, and more only while a step leaves the reps over the top, at the reps that
 * weight should leave you; otherwise that set aims for one more rep. This is one exercise on its own: `planFor` is what a
 * workout asks, with the belt shared in a superset.
 */
export function targetFor(ex: Exercise, sessions: ExerciseSession[], o: TargetOptions = {}): Target {
  const [lo, hi] = ex.repRange
  const mid = Math.round((lo + hi) / 2)
  const timed = ex.kind === 'duration'
  // each week counts once, as its best session: a tired second go in a week doesn't pull the target down, and the
  // rules that back off count weeks, not sessions
  const history = weeksOf(ex, sessions, o.bodyKg)
  // a go at more weight that fell well short isn't the working weight
  const sets = withoutTries(ex, work(history[0]?.sets ?? []))
  if (!sets.length) return { move: 'first', count: lo, perSet: [], note: '' }
  if (ex.pyramid && loaded(ex)) return pyramidTarget(ex, history, sessions, o)

  // nothing to load: another rep on the weakest set, or a longer hold
  if (!loaded(ex)) {
    const counts = sets.map((s) => countOf(ex, s))
    const least = Math.min(...counts)
    const count = Math.max(lo, least + (timed ? 5 : 1))
    return { move: 'more', count, perSet: counts.map((c) => ({ count: Math.max(c, count) })), note: timed ? `+${count - least} s` : `+${plural(count - least, 'rep')}` }
  }

  const step = ex.increment || 2.5
  // the working weight is your heaviest working set
  const kg = topOf(ex, sets)
  // lighter sets before the first at that weight were the ramp up to it: they say nothing about what you can do there
  // (40 × 10 on the way to 80 × 9 isn't a set you failed at 80), so the rules run on the sets from there
  const ramp = rampOf(sets, kg)
  const last = sets.slice(ramp)
  // and the ramp keeps its weight and reps, as long as it stays under the working weight
  const rampTo = (next: number) => sets.slice(0, ramp).map((s) => ({ kg: (s.kg ?? 0) < next ? (s.kg ?? 0) : floorTo(((s.kg ?? 0) * next) / kg, step), count: s.reps ?? 0 }))
  // estimates need the whole load: a lift that adds weight to you needs your body weight to go on
  const body = ex.kind === 'weighted-bodyweight' ? o.bodyKg : 0
  const known = body !== undefined && kg + body > 0
  const load = (x: number) => x + (body ?? 0)
  // how many reps a change of weight is worth on this lift: Epley's, or what your sets have shown
  const k = ex.curve ?? EPLEY
  // what each set comes to at that weight: its reps, or for a lighter set what it says you'd get, short of the top
  // (a set done lighter doesn't count as done at the top)
  const counts = last.map((s) =>
    (s.kg ?? 0) === kg ? (s.reps ?? 0) : Math.min(hi - 1, known ? Math.max(0, Math.floor(repsAt(load(s.kg ?? 0), s.reps ?? 0, load(kg), k))) : (s.reps ?? 0)),
  )
  // the reps that say how it went there, which the range is in: the first set's when your sets usually fall from one
  // to the next, and the weakest's when they come out level (`firstOf`)
  const fall = planFall(ex, sessions)
  const got = firstOf(counts, fall)
  // the reps of the sets done at the working weight: only they can say the weight was wrong
  const atKg = last.filter((s) => (s.kg ?? 0) === kg).map((s) => s.reps ?? 0)
  // the sets after a first of `count`: each your usual fall fewer than the one before
  const nth = (count: number, j: number) => Math.max(1, count - fall * j)
  // at a new weight, the first set aims for `count` and the sets after it follow it down
  const at = (next: number, move: 'up' | 'back', count: number): Target => ({
    move,
    kg: next || undefined,
    count,
    perSet: [...rampTo(next), ...last.map((_, j) => ({ kg: next || undefined, count: nth(count, j) }))],
    note: `${move === 'up' ? '+' : '−'}${fmtKg(round(Math.abs(next - kg), 2))} kg`,
  })
  // at the same weight, the set that says how it went aims for `count`. When that's the first, the sets after it aim
  // for what they did, or your usual fall under what the first did if they gave up more; level sets each aim for it
  const more = (count: number, note = `+${plural(count - got, 'rep')}`): Target => ({
    move: 'more',
    kg: kg || undefined,
    count,
    perSet: [...rampTo(kg), ...counts.map((c, j) => ({ kg: kg || undefined, count: Math.max(c, j && fall ? nth(got, j) : count) }))],
    note,
  })
  // a tenth off the whole load, on the weight's own steps; at least a step, and never under nothing added
  const lighter = () => {
    const next = Math.max(0, Math.min(kg - step, roundTo(load(kg) * BACK_OFF - (body ?? 0), step)))
    return ex.kind === 'weight' ? (next > 0 ? next : undefined) : next < kg ? next : undefined
  }

  // a long break: a tenth off
  // (from the last time you did it, and your usual gap between any two goes)
  const off = o.now ? (o.now.getTime() - Date.parse(sessions[0].date)) / DAY : 0
  if (off >= breakDays(sessions)) {
    const next = lighter()
    if (next !== undefined) return at(next, 'back', mid)
  }

  // a best in the latest week: the weight was right, whatever the range says, so nothing below takes any off. (Alex
  // got a best on his shoulder press with sets under the range, and was told to go lighter)
  const best = bestLately(ex, sessions, o.bodyKg)

  // every set at the working weight far under the range: the weight was wrong, so set it again from the first set (or
  // the weakest, as above), aiming mid-range. One set falling away is the day, not the weight, and a lighter set (or one done lighter) never
  // says you failed at it. (Far over the range is the top of the range, below: the weight goes up as far as it takes.)
  if (known && !best && Math.max(...atKg) <= lo - FAR) {
    const fit = floorTo(kgFor(load(kg), firstOf(atKg, fall), mid, k) - (body ?? 0), step)
    // the bar can't go under a step, though weight added to you can go back to none
    const minKg = ex.kind === 'weight' ? step : 0
    const next = Math.min(kg - step, Math.max(minKg, fit))
    if (next >= minKg && next < kg) return at(next, 'back', mid)
  }

  // under the range two weeks running: a tenth off. Stuck, which is five weeks at this weight and the better of the
  // last two no better (on average a set) than the worse of the first two: the next step if it's in reach, at the
  // reps it should leave you, and otherwise a tenth off. (Two weeks was too quick to call: replayed, someone
  // gaining a rep a set every couple of months had a tenth taken off every six or seven weeks, with nothing wrong.)
  const recent = atWeight(ex, history, kg, STUCK, fall)
  const under = recent.length >= 2 && recent[0].count < lo && recent[1].count < lo
  const stalled = recent.length === STUCK && Math.max(recent[0].mean, recent[1].mean) <= Math.min(recent[STUCK - 2].mean, recent[STUCK - 1].mean)
  if (under || (stalled && got < hi)) {
    const up = round(kg + step, 2)
    const left = known ? repsAt(load(kg), got, load(up), k) + 1e-9 : 0
    if (!under && left >= lo) return at(up, 'up', Math.min(hi, Math.floor(left)))
    const next = best ? undefined : lighter()
    if (next !== undefined) return at(next, 'back', mid)
  }

  // at the top of the range: the first set, or every set when they come out level
  if (got >= hi) {
    // the workout has more sets than you did: they all get to the top first, unless the weight was far too light
    const missing = (o.sets ?? 0) - sets.length
    if (missing > 0 && !(known && got >= hi + FAR)) return more(hi, `+${plural(missing, 'set')}`)
    let next = round(kg + step, 2)
    // without the whole load there's nothing to estimate from: a step, and the bottom of the range
    if (!known) return at(next, 'up', lo)
    // the reps that set says you'd get at a weight
    const reps = (x: number) => repsAt(load(kg), got, load(x), k) + 1e-9
    const most = floorTo(load(kg) * MOST_UP - (body ?? 0), step)
    // a step, and another only while the reps it leaves you are still over the top of the range, a pyramid's top set
    // too. (Jumping a top set to the weight for a rep over the bottom of its range asked Alex for 97.5 × 6 after 90 × 9:
    // "+7.5kg here is crazy". And with his own curve, where a step costs fewer reps than Epley's says, bringing the
    // reps under the top would have asked 95 × 7: at the top is close enough, and the next step comes next time)
    while (Math.floor(reps(next)) > hi && round(next + step, 2) <= most && reps(round(next + step, 2)) >= lo) next = round(next + step, 2)
    // a step too big to make the bottom of the range waits for more reps, unless they've stopped coming
    if (reps(next) < lo && got < 2 * hi && !stalled) return more(got + 1)
    // and the reps start again from what that weight should leave you
    return at(next, 'up', Math.min(hi, Math.max(lo, Math.floor(reps(next)))))
  }

  // short of the top, that set aims for one more rep, and the bottom of the range at least; after a best under the
  // range, just the one more, at the weight that made it
  return more(Math.min(hi, best ? got + 1 : Math.max(lo, got + 1)))
}

/** In a reverse pyramid each set after the top one aims this many reps higher than the set before. */
export const PYRAMID_REPS = 2
/** and sits this much of the load under it: a tenth lighter */
const PYRAMID_LIGHTER = 0.9

/** A set's rep range in a reverse pyramid: the exercise's for the top set, two reps higher for each set after it. */
export const pyramidRange = (ex: Pick<Exercise, 'repRange'>, k: number): [number, number] => [ex.repRange[0] + PYRAMID_REPS * k, ex.repRange[1] + PYRAMID_REPS * k]

/** The lightest a lift is planned at: a step on the bar, nothing added to you. */
const leastKg = (ex: Pick<Exercise, 'increment' | 'kind'>) => (ex.kind === 'weight' ? ex.increment || 2.5 : 0)

/**
 * The next set down a reverse pyramid from one at `kg`: a tenth of the load lighter (your body weight counts in what's
 * added to you), on the weight's own steps and at least a step down.
 */
export const pyramidStep = (ex: Pick<Exercise, 'increment' | 'kind'>, kg: number, bodyKg = 0) => {
  const step = ex.increment || 2.5
  const body = ex.kind === 'weighted-bodyweight' ? bodyKg : 0
  return Math.max(leastKg(ex), Math.min(round(kg - step, 2), roundTo((kg + body) * PYRAMID_LIGHTER - body, step))) || undefined
}

/**
 * A session's reverse pyramid: its sets from the top one on. Lighter sets before the top set were a warm-up to it
 * (marked or not, or a ramp from before you ran it as a pyramid), so they aren't its sets.
 */
export const pyramidOf = (ex: Pick<Exercise, 'kind' | 'repRange'>, sets: SetEntry[]) => {
  const main = withoutTries(ex, work(sets))
  return main.slice(rampOf(main, topOf(ex, main)))
}

/**
 * A reverse pyramid: the top set, and the sets that follow it down. The top set moves by the same rules as straight
 * sets, from the top set of the sessions before: at the top of its range it takes the fewest steps that bring its reps
 * back under the top. Each set after it is placed under the one above (`stepDown`), so
 * the weights come down in even steps whatever shape the last session had. The headline (`kg`, `count`, `move`,
 * `note`) is the top set's.
 */
function pyramidTarget(ex: Exercise, history: ExerciseSession[], sessions: ExerciseSession[], o: TargetOptions): Target {
  // the week's best session, from its top set
  const last = pyramidOf(ex, history[0].sets)
  const tops = sessions.map((h) => ({ ...h, sets: pyramidOf(ex, h.sets).slice(0, 1) })).filter((h) => h.sets.length)
  const top = targetFor({ ...ex, pyramid: false }, tops, { now: o.now, bodyKg: o.bodyKg })
  const perSet: Target['perSet'] = [{ kg: top.kg, count: top.count }]
  // as many sets as the workout has, or as that session had
  for (let k = 1; k < Math.max(1, o.sets ?? last.length); k++) perSet.push(stepDown(ex, k, perSet[k - 1], last, top.move === 'back', o.bodyKg))
  return { ...top, perSet }
}

/**
 * The set `k` down a reverse pyramid (1 for the one after the top set), under the set `above` as it's now planned: a
 * tenth of the load lighter, at the reps this set's last go (in `last`, the pyramid the target builds on) says you'd
 * get there, the top of its range at most, and lighter still if that's what it takes to make the bottom of it. A set
 * that was a step down the pyramid last time and still sits between a tenth and a step under the one above keeps its
 * weight and aims for one more rep, and over the top of its range it goes up a step, short of the set above: that's
 * how it moves on its own. A set only just placed doesn't, so three sets done at one weight come back as even steps
 * rather than bunched up under the top one. With nothing to go on, or when the top set is backing off (`fresh`) and
 * takes the pyramid with it, it's a tenth lighter and two reps over the set above.
 */
export function stepDown(ex: Exercise, k: number, above: Target['perSet'][number], last: SetEntry[], fresh: boolean, bodyKg?: number): { kg?: number; count: number } {
  const [lo, hi] = pyramidRange(ex, k)
  const step = ex.increment || 2.5
  const over = above.kg ?? 0
  const rung = pyramidStep(ex, over, bodyKg) ?? 0
  if (fresh || !last[k]) return { kg: rung || undefined, count: Math.min(hi, Math.max(lo, above.count + PYRAMID_REPS)) }
  const body = ex.kind === 'weighted-bodyweight' ? bodyKg : 0
  const was = last[k].kg ?? 0
  const did = last[k].reps ?? 0
  // the same weight again asks for one more rep; another weight, for what last time says you'd get there (and with
  // no body weight to count for a lift that adds to it, the bottom of the range)
  const reps = (kg: number) => (kg === was ? did + 1 : body !== undefined && was + body > 0 ? repsFor(was + body, did, kg + body, ex.curve) : lo)
  const cap = Math.max(leastKg(ex), round(over - step, 2))
  let kg = was < (last[k - 1].kg ?? 0) && was >= rung && was <= cap ? was : rung
  // where it was last time, it has a step of its own to earn; just placed, the top of its range is all it's asked
  const own = kg === was
  if (own) while (reps(kg) > hi && round(kg + step, 2) <= cap) kg = round(kg + step, 2)
  while (reps(kg) < lo && round(kg - step, 2) >= leastKg(ex)) kg = round(kg - step, 2)
  return { kg: kg || undefined, count: Math.max(1, own && kg === was ? reps(kg) : Math.min(hi, reps(kg))) }
}

/** The drop sets in a session, by the main set they follow (0 for the first). */
export function dropsBySet(sets: SetEntry[]): Map<number, SetEntry[]> {
  const out = new Map<number, SetEntry[]>()
  let k = -1
  for (const s of sets) {
    if (s.kind === 'warmup') continue
    if (s.kind !== 'drop') k++
    else if (k >= 0) out.set(k, [...(out.get(k) ?? []), s])
  }
  return out
}

/**
 * Where a drop set starts: as far down from the set before as last time's was, or a fifth, on the weight's own steps
 * and at least a step down; as many reps as last time's, or as the set before. Weight added to you counts with your
 * body weight, so a drop from a little added is back to none.
 */
export function dropFor(ex: Exercise, before: { kg?: number; count?: number }, last?: { from?: number; kg?: number; reps?: number }, bodyKg = 0): { kg?: number; count?: number } {
  const step = ex.increment || 2.5
  const body = ex.kind === 'weighted-bodyweight' ? bodyKg : 0
  // with the load known, a drop to nothing added still says how far down it went
  const from = (last?.from ?? 0) + body
  const ratio = last && from > 0 && (last.kg || body) ? ((last.kg ?? 0) + body) / from : 0.8
  const kg = before.kg ? Math.max(0, Math.min(before.kg - step, floorTo((before.kg + body) * ratio - body, step))) : undefined
  return { kg: kg || undefined, count: last?.reps ?? before.count }
}

/** Superset tags for a workout's exercises, in order: A1, A2 for the first done in turns, B1, B2 for the next; none for one done on its own. */
export function supersetTags(items: { superset?: string }[]): (string | undefined)[] {
  const tags: (string | undefined)[] = items.map(() => undefined)
  let letter = 0
  for (let i = 0; i < items.length;) {
    const key = items[i].superset
    let j = i + 1
    while (key && j < items.length && items[j].superset === key) j++
    if (j - i > 1) {
      const name = String.fromCharCode(65 + (letter++ % 26))
      for (let k = i; k < j; k++) tags[k] = `${name}${k - i + 1}`
    }
    i = j
  }
  return tags
}

/** Supersets after a move or a removal: an exercise left on its own isn't in one any more. */
export function tidySupersets<T extends { superset?: string }>(items: T[]): T[] {
  const tags = supersetTags(items)
  return items.map((x, i) => (x.superset && !tags[i] ? { ...x, superset: undefined } : x))
}

/** Do the exercises at `i` and `i + 1` in turns, or stop: a join brings the one below (and its superset) into the one above; a split starts a new one below. */
export function toggleSuperset<T extends { superset?: string }>(items: T[], i: number, newKey: () => string): T[] {
  const a = items[i]
  const b = items[i + 1]
  if (!a || !b) return items
  const out = items.map((x) => ({ ...x }))
  if (a.superset && a.superset === b.superset) {
    const key = newKey()
    for (let j = i + 1; j < out.length && out[j].superset === a.superset; j++) out[j].superset = key
  } else {
    const key = a.superset ?? newKey()
    const old = b.superset
    out[i].superset = key
    for (let j = i + 1; j < out.length && (j === i + 1 || (!!old && out[j].superset === old)); j++) out[j].superset = key
  }
  return tidySupersets(out)
}

/**
 * For each exercise of a workout, the others it shares a belt with: lifts that add weight to you, done in turns in the
 * same superset, with the same kind of sets (all reverse pyramids, or none).
 */
export function beltMates(items: { exerciseId: string; superset?: string }[], exercises: Map<string, Exercise>): number[][] {
  const out: number[][] = items.map(() => [])
  for (let i = 0; i < items.length;) {
    const key = items[i].superset
    let j = i + 1
    while (key && j < items.length && items[j].superset === key) j++
    const belt: number[] = []
    for (let a = i; a < j; a++) if (exercises.get(items[a].exerciseId)?.kind === 'weighted-bodyweight') belt.push(a)
    const pyramid = (a: number) => !!exercises.get(items[a].exerciseId)?.pyramid
    for (const a of belt) out[a] = belt.filter((b) => b !== a && pyramid(b) === pyramid(a))
    i = j
  }
  return out
}

/** The reps a planned set comes to at another weight, by its estimated max: what's asked when the weight under it changes. */
export function countAt(ex: Pick<Exercise, 'kind' | 'curve'>, plan: { kg?: number; count: number }, kg: number, bodyKg?: number): number {
  const body = ex.kind === 'weighted-bodyweight' ? bodyKg : 0
  const from = (plan.kg ?? 0) + (body ?? 0)
  if (body === undefined || from <= 0 || kg + body <= 0) return plan.count
  return Math.max(1, repsFor(from, plan.count, kg + body, ex.curve))
}

/** One exercise of a workout, as far as planning it goes: a workout's item, or an exercise of the one in progress. */
export interface PlanItem {
  exerciseId: string
  /** working sets it has in this workout */
  sets: number
  superset?: string
}

/**
 * What to lift on every exercise of a workout, in its order: each one's own target (`targetFor`), then the belt
 * shared (`shareBelt`) between lifts that add weight to you and are done in turns. Nothing is shared without a body
 * weight to count, and an exercise that isn't in your list has no target.
 */
export function planFor(items: PlanItem[], exercises: Map<string, Exercise>, workouts: Workout[], o: Pick<TargetOptions, 'now' | 'bodyKg'> = {}): (Target | undefined)[] {
  const rows = items.map((it) => {
    const ex = exercises.get(it.exerciseId)
    if (!ex) return undefined
    const sessions = historyFor(ex.id, workouts)
    return { ex, sets: it.sets, sessions, target: targetFor(ex, sessions, { sets: it.sets, now: o.now, bodyKg: o.bodyKg }) }
  })
  const out = rows.map((r) => r?.target)
  const bodyKg = o.bodyKg
  if (bodyKg === undefined) return out
  const done = new Set<number>()
  beltMates(items, exercises).forEach((mates, i) => {
    if (!mates.length || done.has(i)) return
    const all = [i, ...mates].sort((a, b) => a - b)
    for (const a of all) done.add(a)
    // a lift with no session yet has no weight to share
    const group = all.filter((a) => rows[a]!.target.move !== 'first')
    if (group.length < 2) return
    const members = group.map((a) => {
      const { ex, sets, sessions, target } = rows[a]!
      const best = weeksOf(ex, sessions, bodyKg)[0]
      return { ex, sets, target, last: ex.pyramid ? pyramidOf(ex, best.sets) : withoutTries(ex, work(best.sets)), fall: planFall(ex, sessions) }
    })
    shareBelt(members, bodyKg).forEach((t, n) => (out[group[n]] = t))
  })
  return out
}

interface BeltMember {
  ex: Exercise
  sets: number
  target: Target
  /** the sets the target was built on, lined up with its `perSet` */
  last: SetEntry[]
  /** the reps its sets usually give up to the next, as the plan goes by it */
  fall: number
}

/**
 * Belt lifts done in turns go round on one belt. The weaker of them (by the best estimated max of its last sets) sets
 * the weight, by its own target, and the others take that weight at the reps their own last go says they'd get there:
 * one more when it's the weight they did then. A lift is only ever held back this way, never taken under what it
 * lifted last time (unless both are backing off, and then it's its own lighter target that moves), and it goes its own
 * way when that would put a set three reps or more over its range, or under it. Straight sets share their working
 * weight or nothing; in a pyramid the top set decides and each set after it follows the other lift's, placed again
 * under whatever its own set above has become.
 */
function shareBelt(members: BeltMember[], bodyKg: number): Target[] {
  const max = (m: BeltMember) => Math.max(...m.last.map((x) => ((x.kg ?? 0) + bodyKg) * (1 + (x.reps ?? 0) / 30)))
  const lead = members.reduce((a, m) => (max(m) < max(a) ? m : a))
  return members.map((m) => {
    if (m === lead) return m.target
    const { ex, target, last } = m
    const slot = (k: number) => ({ ...(target.perSet[k] ?? { kg: target.kg, count: target.count }) })
    const backing = target.move === 'back' && lead.target.move === 'back'
    // the reps a set comes to on the belt
    const on = (k: number, own: Target['perSet'][number], belt: number) => {
      const was = last[k]
      if (backing || !was) return countAt(ex, own, belt, bodyKg)
      return (was.kg ?? 0) === belt ? (was.reps ?? 0) + 1 : countAt(ex, { kg: was.kg, count: was.reps ?? 0 }, belt, bodyKg)
    }
    const perSet: Target['perSet'] = []
    if (ex.pyramid) {
      let moved = false
      for (let k = 0; k < m.sets; k++) {
        const own = moved && k ? stepDown(ex, k, perSet[k - 1], last, target.move === 'back', bodyKg) : slot(k)
        perSet.push(own)
        if (k >= lead.sets) continue
        const belt = lead.target.perSet[k]?.kg ?? 0
        if (belt === (own.kg ?? 0) || (!k && !backing && belt < (last[0]?.kg ?? 0))) continue
        const count = on(k, own, belt)
        const [lo, hi] = pyramidRange(ex, k)
        if (count >= hi + FAR || (!k && count < lo)) continue
        perSet[k] = { kg: belt || undefined, count }
        moved = true
      }
      if (!moved) return target
    } else {
      const belt = lead.target.kg ?? 0
      const mine = target.kg ?? 0
      if (belt === mine || (!backing && belt < topOf(ex, last))) return target
      const [lo, hi] = ex.repRange
      for (let k = 0; k < m.sets; k++) {
        const own = slot(k)
        // the ramp up to the working weight stays as it is, short of the belt
        if ((own.kg ?? 0) !== mine) perSet.push((own.kg ?? 0) > belt ? { kg: belt || undefined, count: own.count } : own)
        else {
          const count = on(k, own, belt)
          if (count >= hi + FAR || count < lo) return target
          perSet.push({ kg: belt || undefined, count })
        }
      }
    }
    // the headline again: the top set of a pyramid, or the working weight and what it asks for there (`firstOf`)
    const top = Math.max(...perSet.map((x) => x.kg ?? 0))
    const says = (sets: { kg?: number; count: number }[], kg: number) =>
      firstOf(
        sets.filter((x) => (x.kg ?? 0) === kg).map((x) => x.count),
        m.fall,
      )
    const head = ex.pyramid ? perSet[0] : { kg: top || undefined, count: says(perSet, top) }
    // and how that stands against last time
    const before = ex.pyramid ? (last[0]?.kg ?? 0) : topOf(ex, last)
    const did = ex.pyramid
      ? (last[0]?.reps ?? 0)
      : says(
          last.map((x) => ({ kg: x.kg, count: x.reps ?? 0 })),
          before,
        )
    const d = round((head.kg ?? 0) - before, 2)
    return {
      // lighter than last time for the belt's sake is no backing off
      move: d > 0 ? 'up' : 'more',
      kg: head.kg,
      count: head.count,
      perSet,
      note: d ? `${d > 0 ? '+' : '−'}${fmtKg(Math.abs(d))} kg` : head.count > did ? `+${plural(head.count - did, 'rep')}` : '',
    }
  })
}

/** The sets a workout has for an exercise as its target plans them, in order: each one's own, or the headline past the end of them. */
export const setsOf = (t: Target, sets: number): Target['perSet'] => Array.from({ length: Math.max(1, sets) }, (_, k) => t.perSet[k] ?? { kg: t.kg, count: t.count })

/** at this share of the heaviest set, or under it, a bar is as short as it's drawn */
const BAR_FLOOR = 0.75

/**
 * Sets as bars: how tall each is drawn against the heaviest (1 at it, 0 at three quarters of it or under) and whether
 * it's at that weight, the working one. Weight added to you counts with your body weight, so a pyramid's steps are as
 * big as they are to lift. With nothing to load, or no weight yet, the sets are level.
 */
export function barsOf(ex: Pick<Exercise, 'kind'>, sets: { kg?: number }[], bodyKg = 0): { rise: number; top: boolean }[] {
  const body = ex.kind === 'weighted-bodyweight' ? bodyKg : 0
  const loads = sets.map((s) => (loaded(ex) ? (s.kg ?? 0) + body : 0))
  const most = Math.max(0, ...loads)
  return loads.map((l) => ({ rise: most > 0 ? Math.min(1, Math.max(0, (l / most - BAR_FLOOR) / (1 - BAR_FLOOR))) : 1, top: l === most }))
}

/** One exercise of a session, drawn: a bar for each set that counts, and whether that set was a new best. */
export interface LiftBars {
  /** the logged exercise's own id */
  id: string
  exerciseId: string
  bars: { rise: number; top: boolean; best: boolean }[]
}

/**
 * A session as its sets, the way a run has its route: for each exercise with sets that count, a bar a set (`barsOf`),
 * the ones that were a new best when they were done marked (`bestSets`, against the sessions before this one).
 */
export function sessionBars(w: Workout, all: Workout[], exercises: Map<string, Exercise>, bodyKg?: number): LiftBars[] {
  return w.exercises.flatMap((we) => {
    const ex = exercises.get(we.exerciseId)
    const sets = we.sets.filter(isWorking)
    if (!ex || !sets.length) return []
    const before = historyFor(ex.id, all, w.id)
      .filter((h) => h.date < w.start)
      .flatMap((h) => h.sets)
    const bests = bestSets(ex, we.sets, before)
    return [{ id: we.id, exerciseId: ex.id, bars: barsOf(ex, sets, bodyKg).map((b, i) => ({ ...b, best: bests.has(sets[i].id) })) }]
  })
}

/** Sets that aren't all at one weight: a pyramid, or a ramp up to the working weight. Level sets are said in one number. */
export const stepped = (ex: Pick<Exercise, 'kind'>, sets: { kg?: number }[]) => loaded(ex) && new Set(sets.map((s) => s.kg ?? 0)).size > 1

/** The target in a glance: "62.5 kg × 8", "+10 kg × 6", "12 reps", "45 s"; the range when it's your first go. */
export function targetText(ex: Exercise, t: Target): string {
  const [lo, hi] = ex.repRange
  if (ex.kind === 'duration') return t.move === 'first' ? `${lo}–${hi} s` : `${t.count} s`
  if (ex.kind === 'bodyweight') return t.move === 'first' ? `${lo}–${hi} reps` : `${t.count} reps`
  if (t.move === 'first') return `${lo}–${hi} reps`
  if (ex.kind === 'weighted-bodyweight') return `${t.kg ? `+${fmtKg(t.kg)} kg` : 'Bodyweight'} × ${t.count}`
  return `${t.kg ? `${fmtKg(t.kg)} kg` : '?'} × ${t.count}`
}

/** "72.5 × 8", "+10 × 6", "12 reps", "45 s"; "BW × 15" for a set with no weight on it (a drop set to bodyweight squats). */
export function setText(ex: Pick<Exercise, 'kind'>, s: SetEntry): string {
  if (ex.kind === 'duration') return `${s.secs ?? 0} s`
  if (ex.kind === 'bodyweight') return `${s.reps ?? 0} reps`
  if (!s.kg) return `BW × ${s.reps ?? 0}`
  return ex.kind === 'weighted-bodyweight' ? `+${fmtKg(s.kg)} × ${s.reps ?? 0}` : `${fmtKg(s.kg)} × ${s.reps ?? 0}`
}

/** A session's working sets on one line: "60 × 8, 8, 7", or set by set when the weight changed, and any drop sets after: "+ 50 × 8". */
export function setsLine(ex: Pick<Exercise, 'kind'>, sets: SetEntry[]): string {
  const drops = sets.filter((s) => s.kind === 'drop').map((s) => `+ ${setText(ex, s)}`)
  return [mainLine(ex, work(sets)), ...drops].filter(Boolean).join(' ')
}

function mainLine(ex: Pick<Exercise, 'kind'>, w: SetEntry[]): string {
  if (!w.length) return ''
  if (loaded(ex) && w.every((s) => s.kg === w[0].kg))
    return `${!w[0].kg ? 'BW' : ex.kind === 'weighted-bodyweight' ? `+${fmtKg(w[0].kg)}` : fmtKg(w[0].kg)} × ${w.map((s) => s.reps ?? 0).join(', ')}`
  if (!loaded(ex)) return `${w.map((s) => countOf(ex, s)).join(', ')}${ex.kind === 'duration' ? ' s' : ''}`
  return w.map((s) => setText(ex, s)).join(', ')
}

/** the plates there are, biggest first: Alex's gym has 2 kg ones too */
export const PLATES = [25, 20, 15, 10, 5, 2.5, 2, 1.25]

/**
 * Plates per side for a barbell load, the fewest that make it exactly, biggest first; none when they can't. (46.5 on
 * a 20 kg bar is 13.25 a side: 10, 2 and 1.25. Taking the biggest that fit drew 10 and 2.5, which make 45.)
 */
export function plates(total: number, bar = 20): number[] {
  // in quarters of a kilo, which every plate is a whole number of
  const side = Math.round(((total - bar) / 2) * 4)
  if (side <= 0 || Math.abs(side - ((total - bar) / 2) * 4) > 1e-6) return []
  const units = PLATES.map((p) => Math.round(p * 4))
  // the fewest plates for each amount up to the side's, and the biggest plate that starts it
  const fewest = new Array<number>(side + 1).fill(Infinity)
  const first = new Array<number>(side + 1).fill(-1)
  fewest[0] = 0
  for (let a = 1; a <= side; a++)
    units.forEach((u, i) => {
      if (u <= a && fewest[a - u] + 1 < fewest[a]) {
        fewest[a] = fewest[a - u] + 1
        first[a] = i
      }
    })
  if (!Number.isFinite(fewest[side])) return []
  const out: number[] = []
  for (let a = side; a > 0; a -= units[first[a]]) out.push(PLATES[first[a]])
  return out.sort((x, y) => y - x)
}

export interface LiftRecord {
  exerciseId: string
  /** the number worth circling: "65 kg", "60 × 12" */
  value: string
  /** "Heaviest yet", "Most reps at 60 kg" */
  text: string
}

/** What a session set a new best in: the heaviest yet, or more reps than ever at that weight or heavier. One per exercise, and none the first time you log it. */
export function recordsIn(w: Workout, all: Workout[], exercises: Map<string, Exercise>): LiftRecord[] {
  const out: LiftRecord[] = []
  for (const we of w.exercises) {
    const ex = exercises.get(we.exerciseId)
    const sets = we.sets.filter(isWorking)
    if (!ex || !sets.length) continue
    const before = historyFor(ex.id, all, w.id)
      .filter((h) => h.date < w.start)
      .flatMap((h) => work(h.sets))
    if (!before.length) continue
    const top = topOf(ex, sets)
    if (!loaded(ex)) {
      if (top > topOf(ex, before))
        out.push({ exerciseId: ex.id, value: ex.kind === 'duration' ? `${top} s` : `${top} reps`, text: ex.kind === 'duration' ? 'Longest hold yet' : 'Most reps yet' })
      continue
    }
    const plus = ex.kind === 'weighted-bodyweight' ? '+' : ''
    if (top > topOf(ex, before)) {
      out.push({ exerciseId: ex.id, value: `${plus}${fmtKg(top)} kg`, text: 'Heaviest yet' })
      continue
    }
    const reps = (list: SetEntry[]) => Math.max(0, ...list.filter((s) => (s.kg ?? 0) >= top).map((s) => s.reps ?? 0))
    if (reps(sets) > reps(before))
      out.push({ exerciseId: ex.id, value: `${top ? `${plus}${fmtKg(top)}` : 'BW'} × ${reps(sets)}`, text: top ? `Most reps at ${plus}${fmtKg(top)} kg` : 'Most reps yet' })
  }
  return out
}

/**
 * The sets of a session that set a new best as they were done, by id: at the session's heaviest weight (`top`), one
 * heavier than any set before it, or with more reps than any before it at that weight or heavier, the sets earlier in
 * the session counting as before. With nothing to load: more reps, or a longer hold, than any before. None the first
 * time a lift is logged, and never a warm-up or a drop set. It's `recordsIn` set by set: a session has a record in a
 * lift when one of its sets is one, which is how the logger marks a best as it's ticked.
 */
export function bestSets(ex: Pick<Exercise, 'kind'>, sets: SetEntry[], before: SetEntry[], top = topOf(ex, sets.filter(isWorking))): Set<string> {
  const out = new Set<string>()
  const seen = work(before)
  if (!seen.length) return out
  let most = topOf(ex, seen)
  for (const s of sets) {
    if (!isWorking(s)) continue
    if (!loaded(ex)) {
      if (countOf(ex, s) > most) out.add(s.id)
      most = Math.max(most, countOf(ex, s))
      continue
    }
    const kg = s.kg ?? 0
    if (kg >= top && (kg > most || (s.reps ?? 0) > Math.max(0, ...seen.filter((x) => (x.kg ?? 0) >= kg).map((x) => x.reps ?? 0)))) out.add(s.id)
    most = Math.max(most, kg)
    seen.push(s)
  }
  return out
}

/** What a set says you could lift once (Epley), the whole load counted. */
export const oneRm = (kg: number, reps: number) => kg * (1 + reps / 30)

export interface BestSet {
  kg: number
  reps: number
  /** what it says you could lift once, the whole load counted */
  max: number
  date: string
}

/** A session's best set: the one that says the most for a one-rep max. Weight added to you counts with your body weight. */
export function bestSet(ex: Pick<Exercise, 'kind'>, h: ExerciseSession, bodyKg = 0): BestSet | undefined {
  const body = ex.kind === 'weighted-bodyweight' ? bodyKg : 0
  let best: BestSet | undefined
  for (const s of work(h.sets)) {
    if (!s.reps) continue
    const max = oneRm((s.kg ?? 0) + body, s.reps)
    if (!best || max > best.max) best = { kg: s.kg ?? 0, reps: s.reps, max, date: h.date }
  }
  return best
}

/**
 * How strong a session says you are on a lift: its best set's estimated one-rep max, the whole load counted, so reps
 * gained at one weight count as much as weight gained. With nothing to load (or no load to go on: weight added to
 * you, none on, and no weigh-in), the most you moved.
 */
export function strengthOf(ex: Pick<Exercise, 'kind'>, h: ExerciseSession, bodyKg?: number): number {
  const best = loaded(ex) ? bestSet(ex, h, bodyKg) : undefined
  return best && best.max > 0 ? best.max : topOf(ex, h.sets)
}

/** What a lift has gained from one session to another, in the terms it's lifted in: weight, or reps (or seconds) at the same weight. */
export interface Gain {
  by: 'kg' | 'count'
  d: number
}

/** The best set's weight if that moved, else its reps; with nothing to load, the most reps or the longest hold. */
export function gainOf(ex: Pick<Exercise, 'kind'>, from: ExerciseSession, to: ExerciseSession, bodyKg?: number): Gain {
  if (!loaded(ex)) return { by: 'count', d: topOf(ex, to.sets) - topOf(ex, from.sets) }
  const a = bestSet(ex, from, bodyKg)
  const b = bestSet(ex, to, bodyKg)
  if (!a || !b) return { by: 'kg', d: 0 }
  return a.kg !== b.kg ? { by: 'kg', d: round(b.kg - a.kg, 2) } : { by: 'count', d: b.reps - a.reps }
}

/** A gain in a few characters: "+2.5 kg", "−5 kg", "+3 reps", "+10 s"; nothing when it hasn't moved. */
export function gainText(ex: Pick<Exercise, 'kind'>, g: Gain): string {
  if (!g.d) return ''
  const n = `${g.d > 0 ? '+' : '−'}${fmtKg(Math.abs(g.d))}`
  return g.by === 'kg' ? `${n} kg` : ex.kind === 'duration' ? `${n} s` : `${n} ${Math.abs(g.d) === 1 ? 'rep' : 'reps'}`
}

/** A session's best on a lift, said whole: "70 kg × 10", "+15 kg × 8", "BW × 12", or "12 reps" and "45 s" with nothing to load. */
export function bestText(ex: Pick<Exercise, 'kind'>, h: ExerciseSession, bodyKg?: number): string {
  const best = loaded(ex) ? bestSet(ex, h, bodyKg) : undefined
  if (!best) return amount(ex, topOf(ex, h.sets))
  return `${best.kg ? amount(ex, best.kg) : ex.kind === 'weighted-bodyweight' ? 'BW' : '?'} × ${best.reps}`
}

export interface Progress {
  ex: Exercise
  /** how strong each session says you are (`strengthOf`), oldest first */
  points: { t: number; v: number }[]
  /** the latest session's best: "70 kg × 10" */
  now: string
  /** what it's gained since the first session in the window */
  gain: Gain
  /** how its estimated max has moved over the window: more weight for fewer reps can be a gain that isn't one yet */
  moved: number
  /** sessions in the window */
  sessions: number
}

/**
 * How your lifts have moved over the last `weeks`, the ones you do most first: each session's estimated max, so a
 * lift that's held its weight and gained reps is still seen to move. A lift needs two sessions in that time to show.
 */
export function progressOf(workouts: Workout[], exercises: Map<string, Exercise>, now: Date, weeks = 8, bodyKg?: number): Progress[] {
  const from = now.getTime() - weeks * 7 * 86_400_000
  const ids = new Set(workouts.flatMap((w) => w.exercises.map((e) => e.exerciseId)))
  const out: Progress[] = []
  for (const id of ids) {
    const ex = exercises.get(id)
    if (!ex) continue
    // oldest first
    const all = historyFor(id, workouts)
      .filter((h) => strengthOf(ex, h, bodyKg) > 0)
      .reverse()
    const recent = all.filter((h) => Date.parse(h.date) >= from)
    if (recent.length < 2) continue
    const last = recent[recent.length - 1]
    out.push({
      ex,
      points: all.slice(-16).map((h) => ({ t: Date.parse(h.date), v: strengthOf(ex, h, bodyKg) })),
      now: bestText(ex, last, bodyKg),
      gain: gainOf(ex, recent[0], last, bodyKg),
      moved: round(strengthOf(ex, last, bodyKg) - strengthOf(ex, recent[0], bodyKg), 2),
      sessions: recent.length,
    })
  }
  return out.sort((a, b) => b.sessions - a.sessions || b.points[b.points.length - 1].t - a.points[a.points.length - 1].t)
}

/** What a number on a lift means, with its unit: "62.5 kg", "+7.5 kg", "12 reps", "45 s". */
export function amount(ex: Pick<Exercise, 'kind'>, v: number, signed = false): string {
  const n = `${signed && v > 0 ? '+' : v < 0 ? '−' : ''}${fmtKg(Math.abs(v))}`
  if (ex.kind === 'duration') return `${n} s`
  if (ex.kind === 'bodyweight') return `${n} ${Math.abs(v) === 1 ? 'rep' : 'reps'}`
  return `${ex.kind === 'weighted-bodyweight' && !signed ? '+' : ''}${n} kg`
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** The last time a workout was done: by its id, or by its name for a session started again from history. Workouts newest first. */
export const lastDone = (r: Routine, workouts: Workout[]) => workouts.find((w) => w.routineId === r.id || same(w.name, r.name))

/** The run of a programme that's still going, if any. */
export const openRun = (p: Programme): ProgrammeRun | undefined => {
  const r = p.runs[p.runs.length - 1]
  return r && !r.end ? r : undefined
}

/** The programme you're on: the one still running (the latest to start, should two copies merged together both be). */
export function currentProgramme(programmes: Programme[]): Programme | undefined {
  let pick: { p: Programme; start: string } | undefined
  for (const p of programmes) {
    const r = openRun(p)
    if (r && (!pick || r.start > pick.start)) pick = { p, start: r.start }
  }
  return pick?.p
}

/** Which week of a run a day falls in, from 1: weeks run Monday to Sunday, the first being the one it started in. */
export const weekOfRun = (run: ProgrammeRun, now: Date) => differenceInCalendarWeeks(now, parseISO(run.start), { weekStartsOn: 1 }) + 1

/** A programme's workouts in its order, as they are now: one deleted since is left out. */
export const routinesOf = (p: Programme, routines: Routine[]) => p.routineIds.flatMap((id) => routines.find((r) => r.id === id) ?? [])

/**
 * Sessions of a programme's workouts in each week of a run, from its first to the week `now` is in (or the run's last,
 * once it's ended). A session counts by the workout it came from, or its name.
 */
export function sessionsByWeek(p: Programme, run: ProgrammeRun, routines: Routine[], workouts: Workout[], now: Date): number[] {
  const mine = routinesOf(p, routines)
  const out = Array.from({ length: Math.max(1, weekOfRun(run, run.end ? parseISO(run.end) : now)) }, () => 0)
  for (const w of workouts) {
    const day = isoDay(parseISO(w.start))
    if (!w.end || day < run.start || (run.end && day > run.end) || !mine.some((r) => w.routineId === r.id || same(w.name, r.name))) continue
    const k = weekOfRun(run, parseISO(w.start)) - 1
    if (k < out.length) out[k]++
  }
  return out
}

/** Sessions of a programme's workouts done this week (Monday to Sunday) since its run started. */
export function doneThisWeek(p: Programme, routines: Routine[], workouts: Workout[], now: Date): number {
  const run = openRun(p)
  return run ? (sessionsByWeek(p, run, routines, workouts, now)[weekOfRun(run, now) - 1] ?? 0) : 0
}

/** the weeks `perWeekOf` goes by, at most: the latest two months of them */
const PER_WEEK_WEEKS = 8

/**
 * How many times a week a programme comes round, from how you've done it: the middle of its latest whole weeks that
 * had a session in them (up to eight, from its runs, the latest first). A week counts once it's over, and only if the
 * run had it from Monday to Sunday, so a run started on a Thursday doesn't read as two a week; a week with nothing
 * in it is a week off, not the plan. With no whole week yet, each of its workouts once a week.
 */
export function perWeekOf(p: Programme, routines: Routine[], workouts: Workout[], now: Date): number {
  const weeks: number[] = []
  const yesterday = isoDay(addDays(now, -1))
  for (const run of [...p.runs].reverse()) {
    const monday = parseISO(mondayOf(run.start))
    const counts = sessionsByWeek(p, run, routines, workouts, now)
    for (let k = counts.length - 1; k >= 0 && weeks.length < PER_WEEK_WEEKS; k--) {
      const whole = isoDay(addDays(monday, 7 * k)) >= run.start && isoDay(addDays(monday, 7 * k + 6)) <= (run.end ?? yesterday)
      if (whole && counts[k] > 0) weeks.push(counts[k])
    }
  }
  return weeks.length ? Math.max(1, Math.round(median(weeks))) : Math.max(1, routinesOf(p, routines).filter((r) => r.items.length).length)
}

/**
 * The workout that's waited longest: one you haven't done yet first (in their order), then the one done longest ago.
 * With a programme, only its workouts, as long as it has one with something in it. Workouts newest first.
 */
export function nextRoutine(routines: Routine[], workouts: Workout[], programme?: Programme): Routine | undefined {
  const own = programme ? routinesOf(programme, routines).filter((r) => r.items.length) : []
  let pick: { r: Routine; t: number } | undefined
  for (const r of own.length ? own : routines) {
    if (!r.items.length) continue
    const t = Date.parse(lastDone(r, workouts)?.start ?? '') || 0
    if (!pick || t < pick.t) pick = { r, t }
  }
  return pick?.r
}

/** What a workout mostly trains: its three biggest muscle groups by sets, biggest first. */
export function focusOf(r: Routine, exercises: Map<string, Exercise>): string {
  const sets = new Map<string, number>()
  for (const it of r.items) {
    const m = exercises.get(it.exerciseId)?.muscle
    if (m) sets.set(m, (sets.get(m) ?? 0) + it.sets)
  }
  const names = [...sets.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([m]) => MUSCLES.find((x) => x.key === m)?.label ?? m)
  return names.map((n, i) => (i ? n.toLowerCase() : n)).join(', ')
}

/** a set counts this much for each muscle that helps the lift's main one */
const HELPER = 0.5

/**
 * What a week of a programme works: sets a week for each muscle, the most worked first, and the sets a week in all.
 * Every set of an exercise counts for its main muscle and half for each that helps, and each workout comes round as
 * often as `perWeek` sessions share out between its workouts (three workouts three times a week: once each; four of
 * them: three weeks in four).
 */
export function musclesOf(p: Programme, routines: Routine[], exercises: Map<string, Exercise>, perWeek: number): { list: { muscle: Muscle; sets: number }[]; total: number } {
  const own = routinesOf(p, routines).filter((r) => r.items.length)
  const often = own.length ? perWeek / own.length : 0
  const sets = new Map<Muscle, number>()
  let total = 0
  for (const r of own)
    for (const it of r.items) {
      const ex = exercises.get(it.exerciseId)
      if (!ex) continue
      const n = it.sets * often
      total += n
      sets.set(ex.muscle, (sets.get(ex.muscle) ?? 0) + n)
      for (const m of new Set(ex.secondary ?? [])) if (m !== ex.muscle) sets.set(m, (sets.get(m) ?? 0) + n * HELPER)
    }
  return { list: [...sets.entries()].map(([muscle, n]) => ({ muscle, sets: round(n, 2) })).sort((a, b) => b.sets - a.sets), total: round(total, 2) }
}
