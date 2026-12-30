import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SAMPLE_ROUTINES } from '../src/data/exercises'
import { counts, describe, hasContent, merge, readBackup, withoutStarters, type Backup } from '../src/lib/backup'
import type { BodyEntry, Match, Profile, Programme, Routine, Workout } from '../src/data/types'

const profile: Profile = { name: 'Alex', hrMax: 189, hrRest: 47 }
const match = (id: string, note = '') => ({ id, date: '2026-10-19', note }) as unknown as Match
const workout = (id: string) => ({ id, name: 'Push', start: '2026-10-20T18:00:00.000Z', exercises: [], source: 'manual' }) as unknown as Workout
const weighIn = (id: string) => ({ id, date: '2026-10-21T07:00:00.000Z', weightKg: 78.4, source: 'manual' }) as BodyEntry

const phone = (over: Partial<Backup> = {}): Backup => ({
  profile,
  matches: [],
  hiddenMatchIds: [],
  skippedRatings: [],
  training: [],
  workouts: [],
  customExercises: [],
  exerciseEdits: {},
  routines: [],
  programmes: [],
  body: [],
  ...over,
})

test('folding in a saved copy keeps the phone’s version and never brings back a deleted match', () => {
  const mine = phone({ matches: [match('m-1', 'edited on the phone')], hiddenMatchIds: ['m-2'], body: [weighIn('b-1')] })
  const saved = {
    matches: [match('m-1', 'old'), match('m-2'), match('m-3')],
    workouts: [workout('w-1')],
    body: [weighIn('b-1'), weighIn('b-2')],
    profile: { ...profile, name: 'Old name' },
  }
  const out = merge(mine, saved)
  assert.deepEqual(
    out.matches.map((m) => m.id),
    ['m-1', 'm-3'],
  )
  assert.equal((out.matches[0] as unknown as { note: string }).note, 'edited on the phone')
  assert.deepEqual(
    out.body.map((b) => b.id),
    ['b-1', 'b-2'],
  )
  assert.equal(out.workouts.length, 1)
  // the phone already had data of its own, so its settings stay
  assert.equal(out.profile.name, 'Alex')
})

test('a programme of your own counts as data, and comes back in by id with the phone’s version kept', () => {
  const full: Programme = { id: 'p-full', name: 'Full body', routineIds: ['r-a'], weeks: 10, runs: [{ start: '2026-11-16' }] }
  assert.equal(hasContent(phone({ programmes: [full] })), true)
  const out = merge(phone({ programmes: [{ ...full, weeks: 12 }] }), { programmes: [full, { ...full, id: 'p-split', name: 'Upper/lower' }] })
  assert.deepEqual(
    out.programmes.map((p) => [p.id, p.weeks]),
    [
      ['p-full', 12],
      ['p-split', 10],
    ],
  )
  // a copy saved before programmes has none, and that's fine
  assert.deepEqual(merge(phone(), { workouts: [workout('w-1')] }).programmes, [])
  assert.deepEqual(readBackup({ data: { programmes: [full] } })?.programmes, [full])
})

test('a phone with nothing of yours takes the saved settings too', () => {
  const out = merge(phone({ profile: { ...profile, name: 'You' } }), { matches: [match('m-1')], profile: { ...profile, name: 'Alex', hrMax: 192 } })
  assert.equal(out.profile.name, 'Alex')
  assert.equal(out.profile.hrMax, 192)
})

test('a workout of your own counts as data, and the starters phones used to begin with are left behind unless you used them', () => {
  const mine: Routine = { id: 'r-upper', name: 'Upper A', focus: '', items: [{ exerciseId: 'bench-press', sets: 3 }] }
  const [push, pull, legs] = SAMPLE_ROUTINES
  // an old copy with only the starters in it has nothing of yours
  assert.equal(hasContent(phone({ routines: SAMPLE_ROUTINES })), false)
  assert.equal(hasContent(phone({ routines: [mine] })), true)
  // a starter you changed, or logged a session with, became yours
  const edited = { ...pull, name: 'Pull day' }
  const session = { ...workout('w-1'), routineId: legs.id }
  assert.deepEqual(
    withoutStarters([push, edited, legs, mine], [session]).map((r) => r.name),
    ['Pull day', 'Legs A', 'Upper A'],
  )
  // so an old copy folds in without bringing the unused ones back
  assert.deepEqual(
    merge(phone({ routines: [mine] }), { routines: [push, edited, legs], workouts: [session] }).routines.map((r) => r.name),
    ['Upper A', 'Pull day', 'Legs A'],
  )
  // on sample data the starters turn an object each: one changed and changed back is as it was handed out, whatever it turns
  assert.equal(hasContent(phone({ routines: [{ ...push, object: 'dumb' }] })), false)
  assert.equal(hasContent(phone({ routines: [{ ...push, object: 'dumb', name: 'Push day' }] })), true)
})

test('workouts in a copy from before they had objects each take one the phone’s own don’t have', () => {
  const named = (id: string, over: Partial<Routine> = {}): Routine => ({ id, name: id, focus: '', items: [{ exerciseId: 'bench-press', sets: 3 }], ...over })
  const out = merge(phone({ routines: [named('r-mine', { object: 'kett' })] }), { routines: [named('r-old'), named('r-older')] })
  assert.deepEqual(
    out.routines.map((r) => [r.id, r.object]),
    [
      ['r-mine', 'kett'],
      ['r-old', 'dumb'],
      ['r-older', 'plate'],
    ],
  )
})

test('sessions said to be training come back in with the rest, and a copy from before them has none', () => {
  const out = merge(phone({ training: ['g-wed'], matches: [match('m-1')] }), { training: ['g-wed', 'g-old'], skippedRatings: ['g-skip'] })
  assert.deepEqual(out.training, ['g-wed', 'g-old'])
  assert.deepEqual(merge(phone(), { matches: [match('m-2')] }).training, [])
  assert.deepEqual(readBackup({ data: { matches: [match('m-1')], training: ['g-wed', 7] } })?.training, ['g-wed'])
})

test('reads a backup file or the server’s copy, and refuses anything else', () => {
  const file = { app: 'Overreach', v: 1, exportedAt: '2026-10-25T10:00:00.000Z', matches: [match('m-1')], body: [weighIn('b-1')] }
  assert.deepEqual(counts(readBackup(file)!), { matches: 1, workouts: 0, body: 1 })
  assert.deepEqual(counts(readBackup({ v: 1, savedAt: 'x', data: { workouts: [workout('w-1')] } })!), { matches: 0, workouts: 1, body: 0 })
  assert.equal(readBackup({ matches: [{ no: 'id' }] }), null)
  assert.equal(readBackup({ hello: 'world' }), null)
  assert.equal(readBackup('nope'), null)
})

test('describes what came back in plain words', () => {
  assert.equal(describe({ matches: 12, workouts: 3, body: 8 }), '12 matches, 3 workouts and 8 weigh-ins')
  assert.equal(describe({ matches: 1, workouts: 0, body: 1 }), '1 match and 1 weigh-in')
  assert.equal(describe({ matches: 0, workouts: 0, body: 0 }), '')
})

test('a copy from before sessions said what they were done with takes what each exercise is on now', () => {
  const session = (id: string, exerciseId: string, equipment?: string) => ({
    id,
    name: 'Pull',
    start: '2026-11-20T18:00:00.000Z',
    end: '2026-11-20T19:00:00.000Z',
    source: 'manual',
    exercises: [{ id: `${id}-e`, exerciseId, equipment, sets: [] }],
  })
  const empty = {
    profile: { name: '', hrMax: 190, hrRest: 50 },
    matches: [],
    hiddenMatchIds: [],
    skippedRatings: [],
    workouts: [],
    customExercises: [],
    exerciseEdits: {},
    routines: [],
    programmes: [],
    body: [],
  }
  const mine = { ...empty, workouts: [session('new', 'lateral-raise', 'cable')], exerciseEdits: { 'lateral-raise': { equipment: 'cable' } } } as unknown as Parameters<
    typeof merge
  >[0]
  const saved = { workouts: [session('old', 'lateral-raise'), session('older', 'barbell-row')] } as unknown as Parameters<typeof merge>[1]
  assert.deepEqual(
    merge(mine, saved).workouts.map((w) => [w.id, w.exercises[0].equipment]),
    [
      ['new', 'cable'],
      ['old', 'cable'],
      ['older', 'barbell'],
    ],
  )
})
