import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Kit } from '../src/data/types'
import { CLOTH, DEFAULT_KIT, HAIRS, KITS, PARTS, SKINS, kitOf, presetOf, stepKit, swatchesFor } from '../src/lib/kit'

test('with nothing saved he is in the kit he comes in, and what is saved is what he is drawn in', () => {
  assert.deepEqual(kitOf(undefined), DEFAULT_KIT)
  assert.deepEqual(kitOf(null), DEFAULT_KIT)
  assert.deepEqual(DEFAULT_KIT, {
    shirt: '#f2f3f7',
    trim: '#1b1c24',
    shorts: '#1b1c24',
    socks: '#f2f3f7',
    boots: '#1b1c24',
    pattern: 'plain',
    skin: '#d9a47c',
    hair: '#3a2616',
    style: 'short',
    shades: false,
  })
  const own: Kit = {
    shirt: '#e23a48',
    trim: '#f2f3f7',
    shorts: '#2f6bea',
    socks: '#f4d23c',
    boots: '#f2f3f7',
    pattern: 'hoops',
    skin: '#5c3a26',
    hair: '#3b6fe0',
    style: 'mohawk',
    shades: true,
  }
  assert.deepEqual(kitOf(own), own)
})

test('a saved kit with something missing, something that is not a colour or a choice from a later build still draws', () => {
  // a copy saved before a part had a colour: the rest comes as he comes
  assert.deepEqual(kitOf({ shirt: '#2faa66', style: 'long' }), { ...DEFAULT_KIT, shirt: '#2faa66', style: 'long' })
  // a file changed by hand, or a cut and a pattern this build hasn't got
  const odd = { shirt: 'red', trim: '#12', boots: 7, skin: '#F6D7C0', pattern: 'checks', style: 'afro', shades: 'yes' } as unknown as Partial<Kit>
  assert.deepEqual(kitOf(odd), { ...DEFAULT_KIT, skin: '#f6d7c0' })
  assert.deepEqual(kitOf('home' as unknown as Partial<Kit>), DEFAULT_KIT)
  // and the kit he comes in is never changed by reading one
  assert.equal(DEFAULT_KIT.shirt, '#f2f3f7')
})

test('he is in one of the kits to start from whatever his hair and skin, and in one of his own once a colour of it changes', () => {
  assert.equal(presetOf(DEFAULT_KIT), 0)
  assert.equal(presetOf({ ...DEFAULT_KIT, hair: '#d9b45f', skin: '#8d5a3b', style: 'spiky', shades: true }), 0)
  assert.deepEqual(
    KITS.map(({ strip }) => presetOf({ ...DEFAULT_KIT, ...strip })),
    [0, 1, 2, 3],
  )
  assert.equal(presetOf({ ...DEFAULT_KIT, socks: '#e23a48' }), -1)
  assert.equal(presetOf({ ...DEFAULT_KIT, pattern: 'stripes' }), -1)
})

test('the kits go round in both directions, start from the first or the last when he is in one of his own, and leave him as he is', () => {
  const him = { hair: '#8f3a22', skin: '#eec3a2', style: 'long', shades: true } as const
  const home: Kit = { ...DEFAULT_KIT, ...him }
  const names = (kit: Kit, by: 1 | -1, steps: number) => {
    const out: string[] = []
    for (let i = 0; i < steps; i++) {
      kit = stepKit(kit, by)
      out.push(KITS[presetOf(kit)]?.name)
      assert.deepEqual([kit.hair, kit.skin, kit.style, kit.shades], [him.hair, him.skin, him.style, him.shades])
    }
    return out
  }
  assert.deepEqual(names(home, 1, 5), ['Away', 'Third', 'Keeper', 'Home', 'Away'])
  assert.deepEqual(names(home, -1, 5), ['Keeper', 'Third', 'Away', 'Home', 'Keeper'])
  const own: Kit = { ...home, shorts: '#6cc6f2' }
  assert.deepEqual([names(own, 1, 1), names(own, -1, 1)], [['Home'], ['Keeper']])
  // a kit sets his clothes whole, the shirt's pattern included
  assert.equal(stepKit(stepKit(home, 1), 1).pattern, 'stripes')
})

test('every part has colours to pick from, and what he comes in is among them', () => {
  assert.deepEqual(
    PARTS.map((p) => p.id),
    ['hair', 'skin', 'shirt', 'trim', 'shorts', 'socks', 'boots'],
  )
  assert.equal(swatchesFor('hair'), HAIRS)
  assert.equal(swatchesFor('skin'), SKINS)
  for (const part of ['shirt', 'trim', 'shorts', 'socks', 'boots'] as const) assert.equal(swatchesFor(part), CLOTH)
  for (const { id } of PARTS)
    assert.ok(
      swatchesFor(id).some((s) => s.hex === DEFAULT_KIT[id]),
      id,
    )
  // and every kit to start from is made of colours that can be picked again by hand
  for (const { strip } of KITS) for (const part of ['shirt', 'trim', 'shorts', 'socks', 'boots'] as const) assert.ok(CLOTH.some((s) => s.hex === strip[part]))
})
