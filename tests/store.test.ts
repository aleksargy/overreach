import assert from 'node:assert/strict'
import { test } from 'node:test'
import { upgrade, type UserData } from '../src/data/store'
import type { Kit } from '../src/data/types'
import { DEFAULT_KIT, kitOf } from '../src/lib/kit'

const saved = (sync: UserData['sync'] | { mode: 'sample' }): UserData =>
  ({
    version: 3,
    profile: { name: 'Sam', hrMax: 190, hrRest: 50 },
    matches: [],
    hiddenMatchIds: [],
    skippedRatings: [],
    workouts: [],
    customExercises: [],
    exerciseEdits: {},
    routines: [],
    body: [],
    active: null,
    sync,
  }) as unknown as UserData

test('a phone that never synced starts blank rather than on sample data, and a connected one stays connected', () => {
  // before 4, not having synced was mode 'sample', and it showed the sample athlete
  const blank = upgrade(saved({ mode: 'sample' }))
  assert.deepEqual([blank.version, blank.sync.mode, blank.sync.demo], [8, 'off', undefined])
  const live = upgrade(saved({ mode: 'live', passphrase: 'x', lastSync: '2026-11-17T08:00:00Z' }))
  assert.deepEqual([live.sync.mode, live.sync.passphrase], ['live', 'x'])
  // and the Demo switch stays where it was put
  assert.equal(upgrade(saved({ mode: 'off', demo: true })).sync.demo, true)
})

test('a phone saved before programmes has none, and keeps everything else', () => {
  const before = upgrade(saved({ mode: 'live' }))
  assert.deepEqual(before.programmes, [])
  const full = { id: 'p-full', name: 'Full body', routineIds: [], weeks: 10, runs: [{ start: '2026-11-16' }] }
  assert.deepEqual(upgrade({ ...saved({ mode: 'live' }), programmes: [full] }).programmes, [full])
})

test('sessions saved before they said what each exercise was done with take what the exercise is on now', () => {
  const session = (id: string, exerciseId: string, equipment?: string) => ({
    id,
    name: 'Push',
    start: '2026-11-20T18:00:00.000Z',
    end: '2026-11-20T19:00:00.000Z',
    source: 'manual',
    exercises: [{ id: `${id}-e`, exerciseId, equipment, sets: [] }],
  })
  const before = {
    ...saved({ mode: 'live' }),
    // lateral raises come as a dumbbell lift; this phone has put them on a cable
    exerciseEdits: { 'lateral-raise': { equipment: 'cable' } },
    customExercises: [
      { id: 'custom-press', name: 'Landmine press', muscle: 'shoulders', equipment: 'barbell', kind: 'weight', custom: true, repRange: [6, 10], targetRpe: 8, increment: 2.5 },
    ],
    workouts: [session('a', 'lateral-raise'), session('b', 'bench-press'), session('c', 'custom-press'), session('d', 'lateral-raise', 'dumbbell'), session('e', 'gone')],
  } as unknown as UserData
  const after = upgrade(before)
  assert.equal(after.version, 8)
  assert.deepEqual(
    after.workouts.map((w) => w.exercises[0].equipment),
    // as it's set now, as it comes, your own exercise's, one that already says, and an exercise that's gone
    ['cable', 'barbell', 'barbell', 'dumbbell', undefined],
  )
  // and nothing else about them moves
  assert.deepEqual(upgrade(after).workouts, after.workouts)
})

test('workouts from before they had objects each have their own once they load, and a new one takes one they don’t have', async () => {
  const before = {
    ...saved({ mode: 'live' }),
    version: 7,
    routines: ['Upper A', 'Lower A'].map((name, i) => ({ id: `r-${i}`, name, focus: '', items: [{ exerciseId: 'bench-press', sets: 3 }] })),
  } as unknown as UserData
  const after = upgrade(before)
  assert.deepEqual(
    after.routines.map((r) => [r.name, r.object]),
    [
      ['Upper A', 'dumb'],
      ['Lower A', 'kett'],
    ],
  )
  const { useStore } = await import('../src/data/store')
  useStore.setState({ routines: after.routines })
  useStore.getState().saveRoutine({ id: 'r-new', name: 'Upper B', focus: '', items: [] })
  // and changing one leaves it the object it has
  useStore.getState().saveRoutine({ ...after.routines[0], name: 'Push' })
  assert.deepEqual(
    useStore.getState().routines.map((r) => [r.name, r.object]),
    [
      ['Push', 'dumb'],
      ['Lower A', 'kett'],
      ['Upper B', 'plate'],
    ],
  )
})

test('a phone saved before training has none; marking a session as training takes its match with it, and rating it makes it a game again', async () => {
  assert.deepEqual(upgrade(saved({ mode: 'live' })).training, [])
  const { useStore } = await import('../src/data/store')
  const game = { id: 'm-1', activityId: 'g-wed', date: '2026-12-02T19:00:00Z' } as unknown as UserData['matches'][number]
  useStore.setState({ matches: [game], hiddenMatchIds: [], training: [] })
  useStore.getState().saveTraining('g-wed', 'm-1')
  let s = useStore.getState()
  assert.deepEqual([s.training, s.matches, s.hiddenMatchIds], [['g-wed'], [], ['m-1']])
  // marked twice is marked once
  useStore.getState().saveTraining('g-wed')
  assert.deepEqual(useStore.getState().training, ['g-wed'])
  useStore.getState().saveMatch({ ...game, id: 'm-2' })
  s = useStore.getState()
  assert.deepEqual([s.training, s.matches.map((m) => m.id)], [[], ['m-2']])
})

test('how the player looks is kept with the profile: through other changes to it, a save and a load, and a copy folded back in', async () => {
  // a phone that never changed it has nothing saved, and he's drawn in the kit he comes in
  const never = upgrade(saved({ mode: 'live' })).profile
  assert.deepEqual([never.kit, kitOf(never.kit)], [undefined, DEFAULT_KIT])
  const { useStore } = await import('../src/data/store')
  const kit: Kit = { ...DEFAULT_KIT, shirt: '#e23a48', socks: '#e23a48', pattern: 'stripes', style: 'mohawk', shades: true }
  useStore.setState({ profile: { name: 'Sam', hrMax: 190, hrRest: 50 } })
  useStore.getState().setProfile({ kit })
  // the watch's heart rates and a new name come in after it, and it stays
  useStore.getState().setProfile({ hrMax: 188 })
  useStore.getState().setProfile({ name: 'Sam B' })
  const profile = useStore.getState().profile
  assert.deepEqual(profile, { name: 'Sam B', hrMax: 188, hrRest: 50, kit })
  // what's written to the phone is read back as it was
  const loaded = upgrade(JSON.parse(JSON.stringify({ ...saved({ mode: 'live' }), profile })) as UserData)
  assert.deepEqual([loaded.profile.kit, kitOf(loaded.profile.kit)], [kit, kit])
  // a phone with nothing of yours on it takes it from the copy with the rest of the profile
  useStore.setState({ profile: { name: '', hrMax: 192, hrRest: 48 }, matches: [], workouts: [], body: [], customExercises: [], routines: [], programmes: [] })
  useStore.getState().mergeBackup({ profile, matches: [] })
  assert.deepEqual(useStore.getState().profile.kit, kit)
})
