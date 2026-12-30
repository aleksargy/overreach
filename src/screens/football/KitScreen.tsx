import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { Fig } from '../../components/light/Fig'
import { Screen } from '../../components/ui/Screen'
import { IconBtn, Segmented, placeLight } from '../../components/ui/bits'
import { useStore } from '../../data/store'
import type { Kit } from '../../data/types'
import { useWorld } from '../../data/world'
import { KITS, PARTS, PATTERNS, STYLES, kitOf, presetOf, stepKit, swatchesFor, type KitPart } from '../../lib/kit'

// each part's name on the stage: which side of him it's on, how far down, and the spot on him its line runs to
// (metres across from his middle, metres up from the ground)
const NAMED: Record<KitPart, { left: boolean; y: number; dx: number; up: number }> = {
  hair: { left: true, y: 60, dx: -0.03, up: 1.79 },
  shirt: { left: true, y: 150, dx: -0.07, up: 1.3 },
  shorts: { left: true, y: 240, dx: -0.06, up: 0.8 },
  boots: { left: true, y: 330, dx: -0.07, up: 0.05 },
  skin: { left: false, y: 96, dx: 0.045, up: 1.635 },
  trim: { left: false, y: 150, dx: 0.19, up: 1.37 },
  socks: { left: false, y: 300, dx: 0.07, up: 0.3 },
}
// how many pixels a metre of him is on that stage, and where the ground is
const METRE = 189.5
const GROUND = 388
const GLASSES = [
  { value: 'off', label: 'No glasses' },
  { value: 'on', label: 'Dark glasses' },
] as const
/** how long after the last change his kit is written down (ms): a save redoes every screen's numbers, so not while he's being dressed */
const SAVE_MS = 350

/**
 * How the player looks: the parts of him named round him, the picked one's colours underneath, and the kits to start
 * from. A tap on a part of him picks it too. What's changed shows on him at once and is saved a moment later.
 */
export function KitScreen() {
  const name = useWorld().profile.name.trim()
  const setProfile = useStore((s) => s.setProfile)
  const [kit, setKit] = useState(() => kitOf(useStore.getState().profile.kit))
  const [part, setPart] = useState<KitPart>('shirt')
  const [flash, setFlash] = useState<{ part: KitPart | 'all'; at: number }>()
  // the options and the kit's name come up fresh when they change, but not with the screen
  const [touched, setTouched] = useState(false)

  const latest = useRef(kit)
  latest.current = kit
  const dirty = useRef(false)
  const save = useCallback(() => {
    if (!dirty.current) return
    dirty.current = false
    setProfile({ kit: latest.current })
  }, [setProfile])
  useEffect(() => {
    if (!dirty.current) return
    const t = setTimeout(save, SAVE_MS)
    return () => clearTimeout(t)
  }, [kit, save])
  // and on the way out, whatever is still waiting: off this screen, or the app put away
  useEffect(() => {
    document.addEventListener('visibilitychange', save)
    return () => {
      document.removeEventListener('visibilitychange', save)
      save()
    }
  }, [save])

  const change = (next: Kit, lit: KitPart | 'all') => {
    dirty.current = true
    setKit(next)
    setFlash({ part: lit, at: performance.now() })
    setTouched(true)
  }
  const pick = (p: KitPart) => {
    setPart(p)
    setFlash({ part: p, at: performance.now() })
    setTouched(true)
  }

  // the light under the picked part's name
  const names = useRef<HTMLDivElement>(null)
  const light = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const place = () => placeLight(names.current, light.current)
    place()
    void document.fonts?.ready.then(place)
  }, [part])

  const preset = presetOf(kit)
  const kitName = preset < 0 ? 'Your own' : KITS[preset].name
  return (
    <Screen hue="football" back title="Appearance" sub={name || undefined}>
      <Fig kit={kit} big onPick={pick} flash={flash}>
        <svg className="lead" viewBox="0 0 390 460" aria-hidden="true">
          {PARTS.map(({ id }) => {
            const { left, y, dx, up } = NAMED[id]
            const ax = (195 + dx * METRE).toFixed(1)
            const ay = (GROUND - up * METRE).toFixed(1)
            return (
              <g key={id} className={id === part ? 'on' : undefined}>
                <path d={`M${left ? 102 : 288} ${y}H${left ? 122 : 268}L${ax} ${ay}`} />
                <circle cx={ax} cy={ay} r={2.6} />
              </g>
            )
          })}
        </svg>
        <div ref={names} className="parts">
          {PARTS.map(({ id, name: word }) => {
            const { left, y } = NAMED[id]
            const dot = <i className="dotc" style={{ background: kit[id] }} />
            return (
              <button
                key={id}
                className={id === part ? 'on' : undefined}
                aria-pressed={id === part}
                onClick={() => pick(id)}
                style={{ [left ? 'right' : 'left']: 'calc(50% + 101px)', top: y }}
              >
                {left ? (
                  <>
                    {word}
                    {dot}
                  </>
                ) : (
                  <>
                    {dot}
                    {word}
                  </>
                )}
              </button>
            )
          })}
          <i ref={light} className="lt" />
        </div>
      </Fig>
      <div className="pre">
        <IconBtn icon="back" label="The kit before" onClick={() => change(stepKit(kit, -1), 'all')} />
        <b key={kitName} className={touched ? 'fresh' : undefined}>
          {kitName}
        </b>
        <IconBtn icon="chev" label="The next kit" onClick={() => change(stepKit(kit, 1), 'all')} />
      </div>
      <div className="kopts">
        <div key={part} className={touched ? 'fresh' : undefined}>
          <div className="sws">
            {swatchesFor(part).map(({ hex, name: colour }) => (
              <button
                key={hex}
                className={kit[part] === hex ? 'on' : undefined}
                aria-label={colour}
                aria-pressed={kit[part] === hex}
                onClick={() => change({ ...kit, [part]: hex }, part)}
                style={{ '--sw': hex } as CSSProperties}
              />
            ))}
          </div>
          {part === 'hair' && <Segmented kind="pick" value={kit.style} options={STYLES} onChange={(style) => change({ ...kit, style }, 'hair')} />}
          {part === 'shirt' && <Segmented kind="pick" value={kit.pattern} options={PATTERNS} onChange={(pattern) => change({ ...kit, pattern }, 'shirt')} />}
          {part === 'skin' && <Segmented kind="pick" value={kit.shades ? 'on' : 'off'} options={[...GLASSES]} onChange={(v) => change({ ...kit, shades: v === 'on' }, 'skin')} />}
        </div>
      </div>
    </Screen>
  )
}
