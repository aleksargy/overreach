import { useCallback, useMemo } from 'react'
import { useNavigate } from 'react-router'
import { Bars } from '../../components/charts/charts'
import { Drawn, type Draw } from '../../components/light/Drawn'
import { GLASS, INK, camera, clamp, glass, orb, out3, prism, still, text } from '../../components/light/engine'
import { Fig } from '../../components/light/Fig'
import { RESULT_GLASS } from '../../components/light/rings'
import { Screen } from '../../components/ui/Screen'
import { Ticker } from '../../components/ui/Ticker'
import { IconBtn, SampleBadge, Section, Tag } from '../../components/ui/bits'
import { useWorld } from '../../data/world'
import { POSITIONS, result, type CardAttr } from '../../lib/football'
import { kitOf } from '../../lib/kit'
import { season } from './season'

/** the stats, in the order they're read down the page */
const ORDER = ['PAC', 'SHO', 'PAS', 'STA', 'WRK', 'FRM']
/** form this good and the page says so */
const IN_FORM = 85
/** a stat by how good it is (under 70, the 70s, the 80s, 90 and up): the glass its rod is made of, the light at its end, and its number's colour */
const MADE = ['pale', 'white', 'green', 'gold'] as const
const LIGHT = ['white', 'white', 'green', 'gold'] as const
const NUMBER = [INK.fg3, INK.fg, INK.football, INK.gold]

/** The player's stats: a name, its number, and a rod of glass lit as far as the number goes. */
function Stats({ attrs }: { attrs: CardAttr[] }) {
  const draw = useCallback<Draw>(
    (g, w, h, e) => {
      const n = attrs.length
      const rh = h / n
      const x0 = 150
      const len = w - x0 - 10
      const hh = 5
      attrs.forEach((a, i) => {
        const cy = rh * (i + 0.5)
        const k = still() ? 1 : out3(e * 1.75 - (i / n) * 0.75)
        const lv = a.value >= 90 ? 3 : a.value >= 80 ? 2 : a.value >= 70 ? 1 : 0
        const lit = Math.max(4, len * clamp((a.value - 40) / 59) * k)
        const c = camera({ rx: 0.55, ry: 0, d: 3000, f: 3000, x: x0, y: cy + 2 })
        glass(g, prism(c, [0, 0, 0], [len, 0, 0], [0, hh, 0], [0, 0, hh]), {
          ...GLASS[MADE[lv]],
          k: 0.46,
          plain: true,
          core: prism(c, [1, 0, 0], [lit, 0, 0], [0, hh * 0.72, 0], [0, 0, hh * 0.72]),
          heat: lv === 3 ? 1.9 : 1.6,
        })
        g.globalCompositeOperation = 'lighter'
        orb(g, x0 + lit, cy + 2, 10, 0.95 * k, LIGHT[lv])
        g.globalCompositeOperation = 'source-over'
        text(g, a.label, 0, cy + 7, { s: 16, w: 600, c: INK.fg2 })
        text(g, String(Math.round(a.value * k)), x0 - 18, cy + 9, { a: 'right', s: 22, w: 700, c: NUMBER[lv] })
      })
    },
    [attrs],
  )
  return <Drawn draw={draw} height={264} label={attrs.map((a) => `${a.label} ${a.value}`).join(', ')} />
}

/**
 * The player: he walks on the spot beside his overall and his season, and each stat is a rod of glass lit as far as
 * it goes. A tap on him, or the pen, changes how he looks.
 */
export function PlayerScreen() {
  const w = useWorld()
  const nav = useNavigate()
  const s = useMemo(() => season(w), [w])
  const kit = useMemo(() => kitOf(w.profile.kit), [w.profile.kit])
  const card = s.card
  const attrs = useMemo(() => (card ? ORDER.flatMap((k) => card.attrs.find((a) => a.key === k) ?? []) : []), [card])
  // the last eight games, the oldest first
  const form = useMemo(() => {
    const last = s.matches.slice(0, 8).reverse()
    return { values: last.map((m) => m.rating), labels: last.map(result), over: last.map((m) => m.rating.toFixed(1)), glass: last.map((m) => RESULT_GLASS[result(m)]) }
  }, [s])
  const name = w.profile.name.trim()
  const inForm = (card?.attrs.find((a) => a.key === 'FRM')?.value ?? 0) >= IN_FORM

  return (
    <Screen
      hue="football"
      back
      title={name || 'Player card'}
      sub={
        <>
          {name ? `Player card · season ${s.label}` : `Season ${s.label}`}
          {w.mode === 'sample' && <SampleBadge />}
        </>
      }
      actions={<IconBtn icon="pen" label="Appearance" to="/football/kit" />}
    >
      <div className="plr">
        <Fig kit={kit} label="Appearance" onPress={() => nav('/football/kit')} />
        {card && (
          <div className="pov">
            <b className="gold">
              <Ticker value={card.overall} />
            </b>
            <span>
              {POSITIONS.find((p) => p.key === card.position)?.label}
              {inForm && <Tag>In form</Tag>}
            </span>
            <dl>
              <div>
                <dt>Games</dt>
                <dd>{s.apps}</dd>
              </div>
              <div>
                <dt>Goals</dt>
                <dd>{s.goals}</dd>
              </div>
              <div>
                <dt>Assists</dt>
                <dd>{s.assists}</dd>
              </div>
              <div>
                <dt>Average</dt>
                <dd>{s.avgRating.toFixed(1)}</dd>
              </div>
            </dl>
          </div>
        )}
      </div>
      {card && (
        <div className="gap2">
          <Stats attrs={attrs} />
        </div>
      )}
      {form.values.length > 0 && (
        <Section title="Form" right={form.values.length === 8 ? 'Last eight' : undefined}>
          <Bars values={form.values} labels={form.labels} valueLabels={form.over} glass={form.glass} min={3.6} max={9.2} height={190} />
        </Section>
      )}
    </Screen>
  )
}
