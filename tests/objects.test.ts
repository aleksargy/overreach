import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Activity, Routine } from '../src/data/types'
import { freeObject, objectOf, runObject, withObjects } from '../src/lib/objects'

const routine = (id: string, object?: Routine['object']): Routine => ({ id, name: id, focus: '', items: [], ...(object ? { object } : {}) })

test('a run turns the object of the kind of run it was', () => {
  assert.deepEqual(['race', 'intervals', 'tempo', 'long', 'easy', undefined].map(runObject), ['medal', 'oval', 'stop', 'bottle', 'shoe', 'shoe'])
})

test('a session turns its sport’s object, football’s by whether it was a game, lifting’s its workout’s', () => {
  const a = (sport: Activity['sport'], over: Partial<Activity> = {}) => ({ sport, ...over }) as Activity
  assert.equal(objectOf(a('run', { kind: 'long' })), 'bottle')
  assert.equal(objectOf(a('football')), 'ball')
  assert.equal(objectOf(a('football', { training: true })), 'cone')
  assert.equal(objectOf(a('strength'), 'plate'), 'plate')
  assert.equal(objectOf(a('strength')), 'dumb')
  assert.equal(objectOf(a('ride')), 'wheel')
  assert.equal(objectOf(a('swim')), 'drop')
  assert.equal(objectOf(a('other')), 'stop')
})

test('a new workout takes an object none of the others has, and once all are taken the one fewest have', () => {
  assert.equal(freeObject([]), 'dumb')
  assert.equal(freeObject([routine('a', 'dumb'), routine('b', 'plate')]), 'kett')
  assert.equal(freeObject([routine('a', 'dumb'), routine('b', 'kett'), routine('c', 'plate'), routine('d', 'rings')]), 'dumb')
  assert.equal(freeObject([routine('a', 'dumb'), routine('b', 'kett'), routine('c', 'plate'), routine('d', 'rings'), routine('e', 'dumb')]), 'kett')
})

test('workouts saved before they had objects each take one in order, and one that has its own keeps it', () => {
  const before = [routine('upper-a'), routine('lower-a'), routine('upper-b', 'dumb'), routine('lower-b'), routine('cali')]
  const after = withObjects(before)
  assert.deepEqual(
    after.map((r) => r.object),
    // 'dumb' is upper-b's already, so the first takes the kettlebell
    ['kett', 'plate', 'dumb', 'rings', 'dumb'],
  )
  // nothing else about them changes, and done twice it's the same
  assert.deepEqual(
    after.map(({ object: _, ...r }) => r),
    before.map(({ object: _, ...r }) => r),
  )
  assert.deepEqual(withObjects(after), after)
  assert.equal(withObjects(after), after)
})
