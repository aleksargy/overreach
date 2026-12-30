// Which object turns beside a session, so a list of them isn't the same thing over and over: a run's goes by the kind
// of run it was, a lifting session's by its workout, football's by whether it was a game. Pure logic, no React.

import type { Activity, LiftObject, Routine } from '../data/types'

/** every object there is (drawn in components/light/shader.ts) */
export type ObjectName = 'ball' | 'dumb' | 'shoe' | 'wheel' | 'heart' | 'drop' | 'cone' | 'kett' | 'plate' | 'rings' | 'bottle' | 'stop' | 'oval' | 'medal'

/** the ones a workout can have, in the order they're handed out */
export const LIFT_OBJECTS: LiftObject[] = ['dumb', 'kett', 'plate', 'rings']

/** A run's object, by the kind of run the sync made of it: a medal, the track, a stopwatch, a bottle for the long one, else the shoe. */
export function runObject(kind: string | undefined): ObjectName {
  if (kind === 'race') return 'medal'
  if (kind === 'intervals') return 'oval'
  if (kind === 'tempo') return 'stop'
  if (kind === 'long') return 'bottle'
  return 'shoe'
}

/** The object for a session. A lifting session takes its workout's, given here since the session doesn't carry it. */
export function objectOf(a: Pick<Activity, 'sport' | 'kind' | 'training'>, workout?: LiftObject): ObjectName {
  switch (a.sport) {
    case 'run':
      return runObject(a.kind)
    case 'football':
      return a.training ? 'cone' : 'ball'
    case 'strength':
      return workout ?? 'dumb'
    case 'ride':
      return 'wheel'
    case 'swim':
      return 'drop'
    default:
      return 'stop'
  }
}

/** The object a new workout takes: the first none of the others has, or once they're all taken the one fewest have. */
export function freeObject(routines: Pick<Routine, 'object'>[]): LiftObject {
  const used = (o: LiftObject) => routines.filter((r) => r.object === o).length
  return LIFT_OBJECTS.reduce((best, o) => (used(o) < used(best) ? o : best))
}

/** Workouts saved before they had objects each take one, in order; one that has its own keeps it. */
export function withObjects(routines: Routine[]): Routine[] {
  if (routines.every((r) => r.object)) return routines
  const out: Routine[] = []
  // one without takes what's free among those before it, as they've come out, and those after it that have theirs
  routines.forEach((r, i) => out.push(r.object ? r : { ...r, object: freeObject([...out, ...routines.slice(i + 1)]) }))
  return out
}
