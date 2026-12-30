// The logger, as far as it can be worked out without a screen: what each set of a workout in progress shows and
// what ticking it writes down, which exercises share a card, and how lifts on one belt are laid out a round at a
// time. The screen (WorkoutOverlay) draws what comes out of here.

import type { Exercise, RoutineItem, SetEntry, WorkoutExercise } from '../data/types'
import {
  baseId,
  bestSets,
  countAt,
  dropFor,
  dropsBySet,
  fallOf,
  historyFor,
  loaded,
  mainSets,
  oneRm,
  pyramidOf,
  pyramidRange,
  repsAt,
  stepDown,
  tidySupersets,
  toggleSuperset,
  weeksOf,
  type ExerciseSession,
  type Target,
} from './lift'

/** A set as the logger shows it: its label, last time's beside it, and what ticking it writes down if it's left as it is. */
export interface Row {
  s: SetEntry
  /** its number among the sets that count, W for a warm-up, D for a drop set */
  label: string
  /** which of the sets that count it is, from 0; none for a warm-up or a drop set */
  k?: number
  previous?: SetEntry
  phKg?: number
  phCount?: number
  /** done, and a new best */
  best?: boolean
}

/** What a lift has behind it: every session, and the one its target builds on (the latest week's best, which a tired second go that week isn't). */
export interface Past {
  history: ExerciseSession[]
  base?: ExerciseSession
}

export function pastOf(ex: Exercise | undefined, workouts: Parameters<typeof historyFor>[1], bodyKg?: number): Past {
  const history = ex ? historyFor(ex.id, workouts) : []
  return { history, base: ex ? weeksOf(ex, history, bodyKg)[0] : undefined }
}

/**
 * An exercise's sets as the logger's rows: each with last time's beside it and what ticking it writes down if you
 * leave it as it is (its target, or for a warm-up what you did last time). `worn(k)` is the weight a lift sharing the
 * belt has on it for round `k`, if it has.
 */
export function logRows(ex: Exercise, we: WorkoutExercise, target: Target, past: Past, bodyKg?: number, worn: (k: number) => number | undefined = () => undefined): Row[] {
  const weighted = loaded(ex)
  const timed = ex.kind === 'duration'
  const prev = past.base
  // last time's sets beside today's; in a reverse pyramid from its top set, the warm-up to it left out
  const prevWork = prev ? (ex.pyramid && weighted ? pyramidOf(ex, prev.sets) : mainSets(prev.sets)) : []
  const prevWarm = prev?.sets.filter((s) => s.kind === 'warmup') ?? []
  const prevDrops = prev ? dropsBySet(prev.sets) : new Map<number, SetEntry[]>()
  const countOf = (x?: SetEntry) => (timed ? x?.secs : x?.reps)
  let nWork = 0
  let nWarm = 0
  let nDrop = 0
  // straight sets: the weight you last put in on a set today carries down the sets after it planned at the same weight,
  // whatever the plan said (so not from the ramp up to the working weight onto it, unless it's the working weight or
  // more: then the ramp was skipped)
  let typed: { plan?: number; kg: number } | undefined
  // the sets that count done so far today, which say more about the day than last time does; and how many reps a set
  // usually gives up to the one before it at the same weight
  const today: { k: number; kg: number; count: number }[] = []
  const fall = fallOf(ex, past.history)
  // the set above, as it stands: a drop set goes down from it, and so does the next set of a pyramid
  let above: { kg?: number; count?: number } = {}
  let main: { kg?: number; count?: number } = {}
  const rows = we.sets.map((s): Row => {
    if (s.kind === 'warmup') {
      const previous = prevWarm[nWarm++]
      return { s, label: 'W', previous, phKg: previous?.kg, phCount: countOf(previous) }
    }
    if (s.kind === 'drop') {
      const k = nWork - 1
      const previous = prevDrops.get(k)?.[nDrop]
      const from = nDrop ? prevDrops.get(k)?.[nDrop - 1]?.kg : prevWork[k]?.kg
      nDrop++
      const t = dropFor(ex, above, previous && { from, kg: previous.kg, reps: countOf(previous) }, bodyKg)
      above = { kg: s.kg ?? t.kg, count: countOf(s) ?? t.count }
      return { s, label: 'D', previous, phKg: t.kg, phCount: t.count }
    }
    const k = nWork++
    nDrop = 0
    const slot = target.perSet[k]
    // what the set was planned at: its own weight and reps, else the target's; weight added to you with none is
    // bodyweight (a set planned at bodyweight isn't the target's weight, nor the set above's)
    const none = ex.kind === 'weighted-bodyweight' ? 0 : undefined
    let kgPlan = (slot ? slot.kg : target.kg) ?? none
    let countPlan = slot?.count ?? target.count
    // down a pyramid a set sits under the one above as it stands: when that isn't what was planned (you loaded more
    // or less than it said), or this set has no plan, it's placed again under it, as the plan would have
    if (ex.pyramid && weighted && k && main.kg !== undefined && (!slot || main.kg !== (target.perSet[k - 1]?.kg ?? none))) {
      const t = stepDown(ex, k, { kg: main.kg || undefined, count: main.count ?? countPlan }, prevWork, target.move === 'back', bodyKg)
      kgPlan = t.kg ?? none
      countPlan = t.count
    }
    // straight sets: the weight you put in above carries down the sets planned at the same weight. And lifts done
    // in turns go round on one belt: the weight the other has on it this round
    const skipped = typed !== undefined && target.kg !== undefined && typed.kg >= target.kg && kgPlan !== undefined && kgPlan < typed.kg
    const phKg = worn(k) ?? (!ex.pyramid && typed && (typed.plan === kgPlan || skipped) ? typed.kg : kgPlan)
    // the reps go with the weight that's on the set, typed or not. A first go has no reps planned at a weight, and a
    // weight half typed in (8 on the way to 80) is nothing to go by, so only one within half the planned load of it
    // moves them
    const on = s.kg ?? phKg
    const body = ex.kind === 'weighted-bodyweight' ? (bodyKg ?? 0) : 0
    const moved = on !== undefined && kgPlan !== undefined && on !== kgPlan
    const near = moved && kgPlan !== undefined && Math.abs(on - kgPlan) <= (kgPlan + body) / 2
    let phCount = countPlan
    if (weighted && target.move !== 'first' && on !== undefined) {
      // a set done at this weight today goes first: what it did, a set's fall fewer for each set since, and at the
      // planned weight only ever more than planned. (Alex did 45 × 9 on a set planned lighter, typed 45 on the next,
      // and was asked for 4: what 40 × 8 from last week said about 45)
      const same = today.findLast((d) => d.kg === on)
      if (same) {
        const then = Math.max(1, Math.round(same.count - fall * (k - same.k)))
        phCount = moved ? then : Math.max(countPlan, then)
      } else if (near) {
        // then a set planned at this weight, then the best set done today, then what the plan for it comes to there
        const planned = on === target.kg ? target.count : target.perSet.find((p) => p.kg === on)?.count
        const known = ex.kind !== 'weighted-bodyweight' || bodyKg !== undefined
        const strongest = today.reduce<(typeof today)[number] | undefined>((b, d) => (!b || oneRm(d.kg + body, d.count) > oneRm(b.kg + body, b.count) ? d : b), undefined)
        phCount =
          planned ??
          (strongest && known && strongest.kg + body > 0 && on + body > 0
            ? Math.max(1, Math.round(repsAt(strongest.kg + body, strongest.count, on + body, ex.curve) - fall))
            : countAt(ex, { kg: kgPlan, count: countPlan }, on, bodyKg))
      }
    }
    // lighter than planned, the reps go up only as far as the top of the set's range: an estimated max says 17 at 60
    // from 72.5 × 9, after two sets at 80 (Alex did 12). Never under what was planned
    if (near && on !== undefined && kgPlan !== undefined && on < kgPlan) phCount = Math.min(phCount, Math.max(countPlan, (ex.pyramid ? pyramidRange(ex, k) : ex.repRange)[1]))
    if (s.kg !== undefined) typed = { plan: kgPlan, kg: s.kg }
    main = above = { kg: s.kg ?? phKg, count: countOf(s) ?? phCount }
    if (s.done && main.kg !== undefined && main.count !== undefined) today.push({ k, kg: main.kg, count: main.count })
    return { s, label: String(k + 1), k, previous: prevWork[k], phKg, phCount }
  })
  // a best as it's ticked: at the heaviest weight the session has, done or still to do, so the ramp up to it and the
  // sets down a pyramid aren't in the running
  const top = Math.max(0, ...rows.filter((r) => r.k !== undefined).map((r) => r.s.kg ?? r.phKg ?? 0))
  const bests = bestSets(
    ex,
    we.sets,
    past.history.flatMap((h) => h.sets),
    top,
  )
  return bests.size ? rows.map((r) => (bests.has(r.s.id) ? { ...r, best: true } : r)) : rows
}

/**
 * What ticking a row writes down: done, with what it was prefilled with wherever nothing was typed. Or what's still
 * missing, when there's nothing to go on: the reps (or seconds), or on a bar the weight.
 */
export function tickOf(ex: Pick<Exercise, 'kind'>, r: Row): { patch: Partial<SetEntry> } | { missing: 'reps' | 'seconds' | 'weight' } {
  const { s } = r
  if (s.done) return { patch: { done: false } }
  const timed = ex.kind === 'duration'
  const patch: Partial<SetEntry> = { done: true }
  if (timed) {
    if (s.secs === undefined) patch.secs = r.phCount
  } else {
    if (s.reps === undefined) patch.reps = r.phCount
    if (loaded(ex) && s.kg === undefined && r.phKg) patch.kg = r.phKg
  }
  if (!(timed ? (patch.secs ?? s.secs) : (patch.reps ?? s.reps))) return { missing: timed ? 'seconds' : 'reps' }
  // a warm-up or a drop set can be bodyweight (0, or nothing planned); a set that counts needs its weight
  if (ex.kind === 'weight' && !(patch.kg ?? s.kg) && s.kind !== 'warmup' && s.kind !== 'drop') return { missing: 'weight' }
  return { patch }
}

/**
 * A workout's exercises as the logger's cards, by their place in it: a card each, except lifts that go round on one
 * belt (`beltMates`) and sit next to each other, which are one card.
 */
export function cardsOf(count: number, mates: number[][]): number[][] {
  const cards: number[][] = []
  for (let i = 0; i < count;) {
    let j = i + 1
    while (j < count && mates[i]?.includes(j)) j++
    cards.push(Array.from({ length: j - i }, (_, n) => i + n))
    i = j
  }
  return cards
}

/** One lift on a card of lifts sharing a belt. */
export interface BeltLift {
  ex: Exercise
  we: WorkoutExercise
  target: Target
  past: Past
  /** the weight a lift sharing the belt elsewhere in the workout has put in for a round, if it has */
  worn?: (k: number) => number | undefined
}

export interface Turn {
  /** which lift on the card */
  n: number
  r: Row
}

export interface BeltCard {
  /** each lift's rows, in its own order */
  rows: Row[][]
  /** rounds on the card: the most sets that count any of its lifts has */
  rounds: number
  /** the sets of round `k`, in the card's order: a lift with fewer sets sits the last rounds out */
  turns: (k: number) => Turn[]
  /** round `k` has one box for the belt: its lifts were planned at one weight, and none has been given another */
  shared: (k: number) => boolean
  /** what's on the belt in round `k`, once any lift in it says */
  on: (k: number) => number | undefined
  /** warm-ups, by the round they were done before (`rounds` for after the last), each lift's in its own order */
  warmups: Turn[][]
  /** drop sets, by the round they follow: `k + 1` for round `k`, 0 for one before any round */
  drops: Turn[][]
  /** what the − button takes off: the last warm-up or drop set after the last round, else the last round itself */
  last: { n: number; id: string }[]
}

/**
 * Lifts that go round on one belt, laid out a round at a time. In a round that's shared, the first lift in it leads:
 * the others take what it has on the belt, typed or planned, and their reps follow that weight. A round the plan
 * gives them different weights in, or where they've been given different weights, keeps a weight each. Warm-ups sit
 * before the round they lead into and drop sets after the round they follow.
 */
export function beltCard(lifts: BeltLift[], bodyKg?: number): BeltCard {
  const mains = lifts.map((l) => mainSets(l.we.sets))
  const rounds = Math.max(0, ...mains.map((m) => m.length))
  const planned = (n: number, k: number) => (lifts[n].target.perSet[k] ?? lifts[n].target).kg ?? 0
  const inRound = (k: number) => lifts.map((_, n) => n).filter((n) => mains[n][k])
  const put = (k: number) =>
    inRound(k)
      .map((n) => mains[n][k].kg)
      .filter((x): x is number => x !== undefined)
  const shared = (k: number) => {
    const who = inRound(k)
    return who.length > 1 && who.every((n) => planned(n, k) === planned(who[0], k)) && put(k).every((x) => x === put(k)[0])
  }
  const rows: Row[][] = []
  lifts.forEach((l, n) => {
    const worn = (k: number) => {
      const lead = shared(k) ? rows.slice(0, n).flatMap((list) => list.find((r) => r.k === k) ?? [])[0] : undefined
      return lead ? (lead.s.kg ?? lead.phKg ?? 0) : l.worn?.(k)
    }
    rows.push(logRows(l.ex, l.we, l.target, l.past, bodyKg, worn))
  })
  const warmups: Turn[][] = Array.from({ length: rounds + 1 }, () => [])
  const drops: Turn[][] = Array.from({ length: rounds + 1 }, () => [])
  rows.forEach((list, n) => {
    // the round a lift's next set that counts is
    let next = 0
    for (const r of list) {
      if (r.k !== undefined) next = r.k + 1
      else (r.s.kind === 'drop' ? drops : warmups)[Math.min(next, rounds)].push({ n, r })
    }
  })
  const turns = (k: number) => inRound(k).map((n) => ({ n, r: rows[n].find((x) => x.k === k)! }))
  const tail = [...drops[rounds], ...warmups[rounds]]
  const last = tail.length ? tail.slice(-1).map(({ n, r }) => ({ n, id: r.s.id })) : rounds ? turns(rounds - 1).map(({ n, r }) => ({ n, id: r.s.id })) : []
  return { rows, rounds, turns, shared, on: (k) => put(k)[0], warmups, drops, last }
}

/**
 * A card of `n` exercises starting at `first`, moved up past the card above it, which has `above` of them. A superset
 * stays whole: its top card takes the rest of it along, and one that's above is passed as one. Only a card further
 * down a superset goes past just its neighbour, inside it.
 */
export function moveUp<T extends { superset?: string }>(list: T[], first: number, n: number, above: number): T[] {
  if (first < above) return list
  const together = (i: number) => !!list[i]?.superset && list[i].superset === list[i + 1]?.superset
  let from = first - above
  let to = first + n
  if (!together(first - 1)) {
    while (together(from - 1)) from--
    while (together(to - 1)) to++
  }
  return [...list.slice(0, from), ...list.slice(first, to), ...list.slice(from, first), ...list.slice(to)]
}

/** A card of `n` exercises starting at `first`, apart again: a card each, no longer done in turns with each other. */
export function splitCard<T extends { superset?: string }>(list: T[], first: number, n: number, newKey: () => string): T[] {
  let out = list
  // from the last link back, so each split leaves the ones above it joined until their turn
  for (let i = first + n - 2; i >= first && first >= 0; i--) if (out[i].superset && out[i].superset === out[i + 1]?.superset) out = toggleSuperset(out, i, newKey)
  return out
}

/**
 * An exercise taken out of the logger, put back as it was in `before` (the workout as it was when it went): beside the
 * nearest of the ones it was done in turns with, joined to it again, or with none of them left, where it was. It never
 * comes between two others that are done in turns. What's happened since stays: sets ticked, a lift added, a card moved.
 * Nothing changes if it's already back, or if the next workout has been started since.
 */
export function putBack<W extends { id: string; exercises: { id: string; superset?: string }[] }>(now: W, before: W, id: string): W {
  const at = before.exercises.findIndex((e) => e.id === id)
  if (now.id !== before.id || at < 0 || now.exercises.some((e) => e.id === id)) return now
  const back = before.exercises[at]
  const out = [...now.exercises]
  const mates = before.exercises.flatMap((e, i) => {
    const place = back.superset && e.superset === back.superset ? out.findIndex((x) => x.id === e.id) : -1
    return place < 0 ? [] : [{ place, above: i < at }]
  })
  const mate = mates.findLast((m) => m.above) ?? mates[0]
  // the one left on its own had dropped the superset; one that's been joined to another since brings this one into that
  const superset = (mate && out[mate.place].superset) ?? back.superset
  if (mate) out[mate.place] = { ...out[mate.place], superset }
  let to = mate ? mate.place + (mate.above ? 1 : 0) : Math.min(at, out.length)
  while (out[to]?.superset && out[to].superset !== superset && out[to].superset === out[to - 1]?.superset) to++
  out.splice(to, 0, { ...back, superset })
  return { ...now, exercises: tidySupersets(out) }
}

/**
 * A workout as the session in progress leaves it: the exercises still in the logger (taking one out is a change, not
 * doing it today isn't), in its order, each with the sets it has that count (done or not, not warm-ups or drop sets)
 * and its superset. What finishing writes back to the workout it came from, if you keep the changes.
 */
export function keptItems(exercises: WorkoutExercise[]): RoutineItem[] {
  return tidySupersets(
    exercises.flatMap((we) => {
      const sets = mainSets(we.sets).length
      return sets ? [{ exerciseId: baseId(we.exerciseId), sets, ...(we.superset ? { superset: we.superset } : {}) }] : []
    }),
  )
}

/** A change today's session makes to the workout it came from, on one exercise. */
export interface Change {
  exerciseId: string
  /** in today and not in the workout, with this many sets */
  added?: number
  /** in the workout and taken out today */
  removed?: true
  /** its sets, the workout's and today's */
  sets?: [number, number]
  /** somewhere else in the order */
  moved?: true
  /** done in turns with something it wasn't before, or with nothing now */
  superset?: 'joined' | 'split'
}

/** Each item's partners in its superset, as one string of their lifts: empty for one done on its own. */
function partnersOf(items: { exerciseId: string; superset?: string }[]): string[] {
  // which superset each is in: the ones next to each other with the same key
  const group = items.map(() => -1)
  for (let i = 0, g = 0; i < items.length;) {
    const key = items[i].superset
    let j = i + 1
    while (key && j < items.length && items[j].superset === key) j++
    if (j - i > 1) group.fill(g++, i, j)
    i = j
  }
  return items.map((_, i) =>
    group[i] < 0
      ? ''
      : items
          .filter((_, j) => j !== i && group[j] === group[i])
          .map((y) => baseId(y.exerciseId))
          .sort()
          .join(' '),
  )
}

/** The longest run of numbers in a list that rise in its order: the places that kept theirs against each other. */
function rising(xs: number[]): Set<number> {
  const len = xs.map(() => 1)
  const prev = xs.map(() => -1)
  for (let i = 0; i < xs.length; i++)
    for (let j = 0; j < i; j++)
      if (xs[j] < xs[i] && len[j] + 1 > len[i]) {
        len[i] = len[j] + 1
        prev[i] = j
      }
  const out = new Set<number>()
  for (let i = len.indexOf(Math.max(0, ...len)); i >= 0; i = prev[i]) out.add(xs[i])
  return out
}

/**
 * What keeping today's session would change in the workout it came from, the exercises in today's order and then the
 * ones taken out: one added (with its sets), taken out, its sets changed, moved, or put in or out of a superset. The
 * first of a lift in one is the first of it in the other. Moved is the fewest that did: the ones off the longest run
 * that's still in the workout's order. Nothing when today was the workout as it stands.
 */
export function changesOf(routine: RoutineItem[], exercises: WorkoutExercise[]): Change[] {
  const kept = keptItems(exercises)
  const keys = (items: { exerciseId: string }[]) => {
    const seen = new Map<string, number>()
    return items.map((x) => {
      const id = baseId(x.exerciseId)
      seen.set(id, (seen.get(id) ?? 0) + 1)
      return `${id}#${seen.get(id)}`
    })
  }
  const was = keys(routine)
  const now = keys(kept)
  const at = new Map(was.map((k, i) => [k, i]))
  const stay = rising(now.flatMap((k) => (at.has(k) ? [at.get(k)!] : [])))
  const before = partnersOf(routine)
  const after = partnersOf(kept)
  const out: Change[] = []
  now.forEach((k, j) => {
    const i = at.get(k)
    const c: Change = { exerciseId: kept[j].exerciseId }
    if (i === undefined) c.added = kept[j].sets
    else {
      if (routine[i].sets !== kept[j].sets) c.sets = [routine[i].sets, kept[j].sets]
      if (!stay.has(i)) c.moved = true
      if (before[i] !== after[j]) c.superset = after[j] ? 'joined' : 'split'
    }
    if (Object.keys(c).length > 1) out.push(c)
  })
  was.forEach((k, i) => {
    if (!now.includes(k)) out.push({ exerciseId: baseId(routine[i].exerciseId), removed: true })
  })
  return out
}

/** A change in a few words: "Added · 3 sets", "Taken out", "Moved · 3 → 4 sets", "Superset". */
export function changeText(c: Change): string {
  if (c.removed) return 'Taken out'
  if (c.added !== undefined) return `Added · ${c.added} ${c.added === 1 ? 'set' : 'sets'}`
  return [c.moved && 'Moved', c.superset === 'joined' && 'Superset', c.superset === 'split' && 'No superset', c.sets && `${c.sets[0]} → ${c.sets[1]} sets`]
    .filter(Boolean)
    .join(' · ')
}
