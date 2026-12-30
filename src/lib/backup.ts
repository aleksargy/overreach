// Everything you type into the app as one portable copy. The server keeps one
// (src/data/backup.ts), Settings downloads one, and either folds back in.

import { SAMPLE_ROUTINES, exercisesOf } from '../data/exercises'
import type { BodyEntry, Exercise, Match, Profile, Programme, Routine, Workout } from '../data/types'
import { withPoints } from './football'
import { withEquipment } from './lift'
import { withObjects } from './objects'

export interface Backup {
  profile: Profile
  matches: Match[]
  hiddenMatchIds: string[]
  skippedRatings: string[]
  training: string[]
  workouts: Workout[]
  customExercises: Exercise[]
  exerciseEdits: Record<string, Partial<Exercise>>
  routines: Routine[]
  programmes: Programme[]
  body: BodyEntry[]
}

export const BACKUP_KEYS = [
  'profile',
  'matches',
  'hiddenMatchIds',
  'skippedRatings',
  'training',
  'workouts',
  'customExercises',
  'exerciseEdits',
  'routines',
  'programmes',
  'body',
] as const satisfies readonly (keyof Backup)[]

const LISTS = ['matches', 'workouts', 'customExercises', 'routines', 'programmes', 'body'] as const

export function backupOf(s: Backup): Backup {
  const { profile, matches, hiddenMatchIds, skippedRatings, training, workouts, customExercises, exerciseEdits, routines, programmes, body } = s
  return { profile, matches, hiddenMatchIds, skippedRatings, training, workouts, customExercises, exerciseEdits, routines, programmes, body }
}

/** what a workout is, without the object it's been given to turn */
const plain = (r: Routine) => JSON.stringify({ ...r, object: undefined })
/** the four workouts every phone used to start with, as they were handed out */
const STARTERS = new Map(SAMPLE_ROUTINES.map((r) => [r.id, plain(r)]))

/**
 * Your workouts without the starters you never touched. Every phone used to
 * begin with four of them; now the list starts empty and is yours to fill. One
 * you changed, or logged a session with, is yours and stays.
 */
export function withoutStarters(routines: Routine[], workouts: Workout[]): Routine[] {
  return routines.filter((r) => STARTERS.get(r.id) !== plain(r) || workouts.some((w) => w.routineId === r.id))
}

/** Anything you'd miss: a match, a session, a weigh-in, or an exercise, a workout or a programme of your own. */
export const hasContent = (b: Partial<Backup>) =>
  !!(b.matches?.length || b.workouts?.length || b.body?.length || b.customExercises?.length || b.programmes?.length || withoutStarters(b.routines ?? [], b.workouts ?? []).length)

/**
 * Fold a saved copy into what's on the phone. Lists join by id and the phone's
 * version of an item wins; a match deleted on the phone stays deleted, and a
 * session marked as training that has a match since is a game. The saved
 * settings only come in when the phone has nothing of yours yet. A copy from
 * before workouts started empty may carry the old starters: the ones never
 * used are left behind. And one from before sessions said what each exercise
 * was done with takes what the exercise is on now.
 */
export function merge(mine: Backup, saved: Partial<Backup>): Backup {
  const join = <T extends { id: string }>(a: T[], b: T[] = [], keep: (x: T) => boolean = () => true) => [...a, ...b.filter((x) => keep(x) && !a.some((y) => y.id === x.id))]
  const customExercises = join(mine.customExercises, saved.customExercises)
  const exerciseEdits = { ...saved.exerciseEdits, ...mine.exerciseEdits }
  return {
    profile: hasContent(mine) ? mine.profile : { ...mine.profile, ...saved.profile },
    matches: join(mine.matches, saved.matches?.map(withPoints), (m) => !mine.hiddenMatchIds.includes(m.id)),
    hiddenMatchIds: [...new Set([...mine.hiddenMatchIds, ...(saved.hiddenMatchIds ?? [])])],
    skippedRatings: [...new Set([...mine.skippedRatings, ...(saved.skippedRatings ?? [])])],
    training: [...new Set([...(mine.training ?? []), ...(saved.training ?? [])])],
    workouts: withEquipment(join(mine.workouts, saved.workouts), new Map(exercisesOf(customExercises, exerciseEdits).map((e) => [e.id, e]))),
    customExercises,
    exerciseEdits,
    routines: withObjects(withoutStarters(join(mine.routines, saved.routines), join(mine.workouts, saved.workouts))),
    programmes: join(mine.programmes ?? [], saved.programmes),
    body: join(mine.body, saved.body),
  }
}

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x)

/** A backup file or the server's copy, checked enough to merge safely; null if it's neither. */
export function readBackup(x: unknown): Partial<Backup> | null {
  const o = isObj(x) && isObj(x.data) ? x.data : x
  if (!isObj(o)) return null
  const out: Partial<Backup> = {}
  for (const k of LISTS) {
    const v = o[k]
    if (v === undefined) continue
    if (!Array.isArray(v) || !v.every((item) => isObj(item) && typeof item.id === 'string')) return null
    out[k] = v as never
  }
  // a copy from before notes has moments on its matches
  if (out.matches) out.matches = out.matches.map(withPoints)
  for (const k of ['hiddenMatchIds', 'skippedRatings', 'training'] as const) {
    const v = o[k]
    if (Array.isArray(v)) out[k] = v.filter((id): id is string => typeof id === 'string')
  }
  if (isObj(o.profile)) out.profile = o.profile as unknown as Profile
  if (isObj(o.exerciseEdits)) out.exerciseEdits = o.exerciseEdits as Backup['exerciseEdits']
  return LISTS.some((k) => out[k]) ? out : null
}

export interface Counts {
  matches: number
  workouts: number
  body: number
}

export const counts = (b: Partial<Backup>): Counts => ({ matches: b.matches?.length ?? 0, workouts: b.workouts?.length ?? 0, body: b.body?.length ?? 0 })

/** "12 matches, 3 workouts and 8 weigh-ins"; empty when there are none */
export function describe(c: Counts): string {
  const parts = (
    [
      [c.matches, 'match', 'matches'],
      [c.workouts, 'workout', 'workouts'],
      [c.body, 'weigh-in', 'weigh-ins'],
    ] as const
  )
    .filter(([n]) => n > 0)
    .map(([n, one, many]) => `${n} ${n === 1 ? one : many}`)
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : (parts[0] ?? '')
}
