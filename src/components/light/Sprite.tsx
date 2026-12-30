// A session's object, turning slowly beside its row: a strip of frames stepped through, so twenty of them on a screen
// cost nothing. The strips are rendered from the same shader the live object is drawn with (scripts/sprites.ts).

import type { CSSProperties } from 'react'
import type { ObjectName } from '../../lib/objects'
import ball from '../../assets/sprites/ball.webp'
import bottle from '../../assets/sprites/bottle.webp'
import cone from '../../assets/sprites/cone.webp'
import drop from '../../assets/sprites/drop.webp'
import dumb from '../../assets/sprites/dumb.webp'
import heart from '../../assets/sprites/heart.webp'
import kett from '../../assets/sprites/kett.webp'
import medal from '../../assets/sprites/medal.webp'
import oval from '../../assets/sprites/oval.webp'
import plate from '../../assets/sprites/plate.webp'
import rings from '../../assets/sprites/rings.webp'
import shoe from '../../assets/sprites/shoe.webp'
import stop from '../../assets/sprites/stop.webp'
import wheel from '../../assets/sprites/wheel.webp'

/** each object's strip: its frames, and the seconds a turn of them takes (a half turn for most, since they look the same from behind) */
export const SPRITES: Record<ObjectName, { src: string; n: number; d: number }> = {
  ball: { src: ball, n: 40, d: 4.4 },
  dumb: { src: dumb, n: 40, d: 4.4 },
  shoe: { src: shoe, n: 60, d: 6.6 },
  wheel: { src: wheel, n: 40, d: 4.4 },
  heart: { src: heart, n: 40, d: 4.4 },
  drop: { src: drop, n: 1, d: 0 },
  cone: { src: cone, n: 20, d: 2.2 },
  kett: { src: kett, n: 40, d: 4.4 },
  plate: { src: plate, n: 40, d: 4.4 },
  rings: { src: rings, n: 40, d: 4.4 },
  bottle: { src: bottle, n: 60, d: 6.6 },
  stop: { src: stop, n: 40, d: 4.4 },
  oval: { src: oval, n: 40, d: 4.4 },
  medal: { src: medal, n: 40, d: 4.4 },
}

/** where in its turn a row's object starts, so a list of the same object doesn't turn in step */
function phaseOf(id: string): number {
  let h = 7
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 1013
  return (h % 40) / 10
}

/** An object turning beside a row. `id` is what the row is, so each starts at its own place in the turn. */
export function Sprite({ name, size = 52, id = '' }: { name: ObjectName; size?: number; id?: string }) {
  const s = SPRITES[name]
  const phase = id ? phaseOf(id) : 0
  const style = { '--s': `${size}px`, '--img': `url(${s.src})`, '--n': s.n, '--d': `${s.d}s`, animationDelay: phase ? `-${phase}s` : undefined } as CSSProperties
  return <i className={s.n > 1 ? 'ico' : 'ico bob'} style={style} aria-hidden="true" />
}
