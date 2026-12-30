// How the player looks: the kit he comes in, the kits to start from, and the colours and cuts to pick from.
// What's saved is `Profile.kit`, and only once it's been changed; `kitOf` is what he's drawn in.
import type { Kit } from '../data/types'

/** a part of him that takes a colour of its own */
export type KitPart = 'hair' | 'skin' | 'shirt' | 'trim' | 'shorts' | 'socks' | 'boots'
/** top to toe, as they're named round him */
export const PARTS: { id: KitPart; name: string }[] = [
  { id: 'hair', name: 'Hair' },
  { id: 'skin', name: 'Skin' },
  { id: 'shirt', name: 'Shirt' },
  { id: 'trim', name: 'Trim' },
  { id: 'shorts', name: 'Shorts' },
  { id: 'socks', name: 'Socks' },
  { id: 'boots', name: 'Boots' },
]

export interface Swatch {
  hex: string
  name: string
}
export const CLOTH: Swatch[] = [
  { hex: '#f2f3f7', name: 'White' },
  { hex: '#1b1c24', name: 'Black' },
  { hex: '#e23a48', name: 'Red' },
  { hex: '#7a1f3d', name: 'Claret' },
  { hex: '#2f6bea', name: 'Blue' },
  { hex: '#6cc6f2', name: 'Sky' },
  { hex: '#2faa66', name: 'Green' },
  { hex: '#f4d23c', name: 'Yellow' },
]
export const SKINS: Swatch[] = [
  { hex: '#f6d7c0', name: 'Skin tone 1' },
  { hex: '#eec3a2', name: 'Skin tone 2' },
  { hex: '#d9a47c', name: 'Skin tone 3' },
  { hex: '#b97f58', name: 'Skin tone 4' },
  { hex: '#8d5a3b', name: 'Skin tone 5' },
  { hex: '#5c3a26', name: 'Skin tone 6' },
]
export const HAIRS: Swatch[] = [
  { hex: '#17120e', name: 'Black' },
  { hex: '#3a2616', name: 'Dark brown' },
  { hex: '#6b4423', name: 'Brown' },
  { hex: '#8f3a22', name: 'Auburn' },
  { hex: '#d9b45f', name: 'Blond' },
  { hex: '#e4e6ee', name: 'Platinum' },
  { hex: '#3b6fe0', name: 'Blue' },
]
/** the colours a part can take */
export const swatchesFor = (part: KitPart): Swatch[] => (part === 'skin' ? SKINS : part === 'hair' ? HAIRS : CLOTH)

export const STYLES: { value: Kit['style']; label: string }[] = [
  { value: 'short', label: 'Short' },
  { value: 'spiky', label: 'Spiky' },
  { value: 'long', label: 'Long' },
  { value: 'mohawk', label: 'Mohawk' },
  { value: 'shaved', label: 'Shaved' },
]
export const PATTERNS: { value: Kit['pattern']; label: string }[] = [
  { value: 'plain', label: 'Plain' },
  { value: 'stripes', label: 'Stripes' },
  { value: 'hoops', label: 'Hoops' },
]

/** what a kit to start from sets: his clothes, and nothing about him */
type Strip = Pick<Kit, 'shirt' | 'trim' | 'shorts' | 'socks' | 'boots' | 'pattern'>
export const KITS: { name: string; strip: Strip }[] = [
  { name: 'Home', strip: { shirt: '#f2f3f7', trim: '#1b1c24', shorts: '#1b1c24', socks: '#f2f3f7', boots: '#1b1c24', pattern: 'plain' } },
  { name: 'Away', strip: { shirt: '#f4d23c', trim: '#2f6bea', shorts: '#2f6bea', socks: '#f4d23c', boots: '#f2f3f7', pattern: 'plain' } },
  { name: 'Third', strip: { shirt: '#e23a48', trim: '#f2f3f7', shorts: '#f2f3f7', socks: '#e23a48', boots: '#1b1c24', pattern: 'stripes' } },
  { name: 'Keeper', strip: { shirt: '#2faa66', trim: '#1b1c24', shorts: '#1b1c24', socks: '#2faa66', boots: '#f4d23c', pattern: 'hoops' } },
]

/** the kit he comes in: Home, with short dark brown hair */
export const DEFAULT_KIT: Kit = { ...KITS[0].strip, skin: SKINS[2].hex, hair: HAIRS[1].hex, style: 'short', shades: false }

const COLOUR = /^#[0-9a-f]{6}$/i
const COLOURED: KitPart[] = ['shirt', 'trim', 'shorts', 'socks', 'boots', 'skin', 'hair']

/**
 * The kit he's drawn in: what's saved, and what he comes in for anything that's missing, isn't a colour, or is a
 * choice this build doesn't have (a copy saved by a later one, a backup file changed by hand). Nothing saved is the
 * kit he comes in.
 */
export function kitOf(saved?: Partial<Kit> | null): Kit {
  if (!saved || typeof saved !== 'object') return DEFAULT_KIT
  const kit = { ...DEFAULT_KIT }
  for (const part of COLOURED) {
    const c = saved[part]
    if (typeof c === 'string' && COLOUR.test(c)) kit[part] = c.toLowerCase()
  }
  if (PATTERNS.some((p) => p.value === saved.pattern)) kit.pattern = saved.pattern!
  if (STYLES.some((s) => s.value === saved.style)) kit.style = saved.style!
  kit.shades = saved.shades === true
  return kit
}

/** Which of the kits to start from he's in, or -1 when it's one of his own. */
export function presetOf(kit: Kit): number {
  return KITS.findIndex(({ strip }) => (Object.keys(strip) as (keyof Strip)[]).every((k) => strip[k] === kit[k]))
}

/** Him in the kit after the one he's in, or the one before: from one of his own, the first going on and the last going back. His hair, skin and glasses stay. */
export function stepKit(kit: Kit, by: 1 | -1): Kit {
  const n = KITS.length
  const i = presetOf(kit)
  const j = ((i < 0 ? (by > 0 ? 0 : n - 1) : i + by) + n) % n
  return { ...kit, ...KITS[j].strip }
}
