import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigationType } from 'react-router'
import { PitchHeatmap } from '../../components/charts/PitchHeatmap'
import { Legend, Tube } from '../../components/charts/primitives'
import { Glyph } from '../../components/icons/Glyph'
import { FOOTBALL_RGB, TAU, clamp, lerp, still } from '../../components/light/engine'
import { Obj } from '../../components/light/Obj'
import { nudge } from '../../components/light/object'
import { Ring, type RingDraw } from '../../components/light/Ring'
import { STADIUM, drawStadium, stadiumNear, stadiumSpots, type Pillar } from '../../components/light/rings'
import { Screen } from '../../components/ui/Screen'
import { StandoutRow, toneOf } from '../../components/ui/Standout'
import { Cap, IconBtn, Nums, Row, Rows, SampleBadge, Section, Segmented, Tag } from '../../components/ui/bits'
import type { Activity, Format, Match, Position } from '../../data/types'
import { useUi } from '../../data/ui'
import { useWorld, type World } from '../../data/world'
import { dayLabel, fmt, km } from '../../lib/format'
import { POSITIONS, headToHead, recordWords, result, rivals, seasonPitch } from '../../lib/football'
import { gameNear, placesOf, release, settled, slotOf, step, turnTo, type Spin } from '../../lib/rings'
import type { Standout } from '../../lib/standout'
import { PlayerRow } from './PlayerRow'
import { season, type Season } from './season'

/** the light a result is drawn in on the season's line: won, drawn, lost */
const WON = FOOTBALL_RGB
const DRAWN = '190,198,240'
const LOST = '255,130,170'

/** A game on the ring: one you've rated, or one from the watch still to rate. */
interface Game {
  key: string
  /** when it was played */
  at: string
  m?: Match
  a?: Activity
}

/** the game at the front when you last left the tab, so coming back from its report finds the ring where it was */
let lastFront: string | undefined

/**
 * Football: the season's games standing round the ball, the one at the front under it, then the season in numbers,
 * the player, records, where you played, who you've played and every match.
 */
export function FootballScreen() {
  const w = useWorld()
  const open = useUi((s) => s.open)
  const back = useNavigationType() === 'POP'
  const s = useMemo(() => season(w), [w])
  // oldest first, so the newest stands at the front; a game still to rate has no rating to stand as tall as
  const games = useMemo<Game[]>(
    () => [...s.matches.map((m) => ({ key: m.id, at: m.date, m })), ...w.unrated.map((a) => ({ key: a.id, at: a.start, a }))].sort((x, y) => x.at.localeCompare(y.at)),
    [s, w],
  )
  const n = games.length
  const [pick, setPick] = useState(() => {
    const i = back ? games.findIndex((g) => g.key === lastFront) : -1
    return i >= 0 ? i : n - 1
  })
  // a game more or a game fewer, and the newest is at the front again
  const [count, setCount] = useState(n)
  if (count !== n) {
    setCount(n)
    setPick(n - 1)
  }
  const front = games[clamp(pick, 0, n - 1)] as Game | undefined
  useEffect(() => {
    lastFront = front?.key
  }, [front])

  // the reading worth a look is said under the game it came in while that's the latest, the one the tab opens on; from
  // a game before it, or one you chose not to rate, it has a row
  const news = w.news.football
  const under = !!news && n > 0 && Date.parse(games[n - 1].at) === news.t

  const records = useMemo(() => {
    const { top, sprints, bestRating, ga } = s.records
    const of = (m?: Match, act?: Activity) =>
      m ? { to: `/match/${m.id}`, sub: `${fmt(m.date, 'd MMM')} · ${m.opponent}` } : act ? { to: `/activity/${act.id}`, sub: `${fmt(act.start, 'd MMM')} · not rated` } : {}
    const out: { title: string; value: string; unit?: string; gold?: boolean; to?: string; sub?: string }[] = []
    if (top) out.push({ title: 'Top speed', value: top.a.topSpeedKmh.toFixed(1), unit: 'km/h', ...of(top.m, top.act) })
    if (sprints) out.push({ title: 'Most sprints', value: String(sprints.a.sprints), ...of(sprints.m, sprints.act) })
    if (bestRating) out.push({ title: 'Best rating', value: bestRating.rating.toFixed(1), gold: true, ...of(bestRating) })
    if (ga && ga.goals + ga.assists > 0) out.push({ title: 'Goals and assists', value: String(ga.goals + ga.assists), ...of(ga) })
    return out
  }, [s])

  // rivalries run across seasons and formats: a side is the same side whatever you played them at
  const { met, nemesis, favourite } = useMemo(() => rivals(headToHead(w.matches)), [w])

  return (
    <Screen
      hue="football"
      sub={
        <>
          Season {s.label}
          {w.mode === 'sample' && <SampleBadge />}
        </>
      }
      title="Football"
      actions={<IconBtn icon="plus" label="Log a match" lit onClick={() => open({ type: 'logMatch' })} />}
    >
      <Stadium key={n} games={games} pick={clamp(pick, 0, n - 1)} onPick={setPick} />
      {front ? <Front g={front} w={w} news={under ? news : undefined} /> : <p className="none">No games yet</p>}
      {news && !under && (
        <Rows>
          <StandoutRow s={news} to={gameAt(w, news.t)} />
        </Rows>
      )}

      {s.apps > 0 && (
        <>
          <Nums
            cols={4}
            className="gap"
            items={[
              { v: s.apps, l: 'Games' },
              { v: s.goals, l: 'Goals' },
              { v: s.assists, l: 'Assists' },
              { v: s.avgRating.toFixed(1), l: 'Average', cls: 'gold' },
            ]}
          />
          <div className="gap">
            <Tube
              parts={[
                { v: s.w, rgb: WON },
                { v: s.d, rgb: DRAWN },
                { v: s.l, rgb: LOST },
              ]}
            />
            <Legend
              items={[
                { label: `Won ${s.w}`, color: `rgb(${WON})` },
                { label: `Drawn ${s.d}`, color: `rgb(${DRAWN})` },
                { label: `Lost ${s.l}`, color: `rgb(${LOST})` },
              ]}
            />
          </div>
        </>
      )}

      {/* there once three games are rated */}
      {s.card && (
        <Rows className="gap">
          <PlayerRow card={s.card} kit={w.profile.kit} />
        </Rows>
      )}

      {records.length > 0 && (
        <Section title="Records">
          <Rows>
            {records.map((r) => (
              <Row key={r.title} to={r.to} title={r.title} sub={r.sub} value={r.value} unit={r.unit} valueClass={r.gold ? 'gold' : undefined} />
            ))}
          </Rows>
        </Section>
      )}

      <Where traces={s.pitch} format={s.format} />

      {met.length > 0 && (
        <Section title="Head to head">
          <Rows>
            {met.map((r) => (
              <Row
                key={r.opponent}
                title={r.opponent}
                after={r === favourite ? <Tag kind="c">Favourite</Tag> : r === nemesis ? <Tag kind="b">Bogey</Tag> : undefined}
                sub={`${recordWords(r).replace(/^./, (c) => c.toUpperCase())} · ${r.scored}–${r.conceded}`}
                value={r.avgRating.toFixed(1)}
                valueClass="gold"
              />
            ))}
          </Rows>
        </Section>
      )}

      {s.matches.length > 0 && (
        <Section title="Matches">
          <Rows>
            {s.matches.map((m) => (
              <MatchRow key={m.id} m={m} />
            ))}
          </Rows>
        </Section>
      )}
    </Screen>
  )
}

/** The page of the game played at `t`: its report, or what the watch saw of one that isn't rated. */
function gameAt(w: World, t: number): string | undefined {
  const m = w.matches.find((x) => Date.parse(x.date) === t)
  const a = w.activities.find((x) => x.sport === 'football' && Date.parse(x.start) === t)
  return m ? `/match/${m.id}` : a && `/activity/${a.id}`
}

/** A result as a letter in its colour. */
function Res({ m }: { m: Match }) {
  const r = result(m)
  return <span className={`res ${r}`}>{r}</span>
}

/**
 * Under the ring, the game at the front: a rated one with its result and rating, opening its report; one still to
 * rate with what the watch saw and Rate lit. A reading worth a look is said under the game it came in.
 */
function Front({ g, w, news }: { g: Game; w: World; news?: Standout }) {
  const open = useUi((s) => s.open)
  const said = news && Date.parse(g.at) === news.t ? news : undefined
  // a number that's beside it already isn't said again
  const beside = g.m ? ['rating'] : ['ground', 'sprints']
  const under = said && (beside.includes(said.key) ? said.text : `${said.text} · ${said.value}`)
  if (g.m) {
    const m = g.m
    return (
      <Cap
        to={`/match/${m.id}`}
        name={`${fmt(m.date, 'EEE d MMM')} · ${m.opponent}`}
        value={
          <>
            <Res m={m} /> {m.scoreFor}–{m.scoreAgainst}
          </>
        }
        under={under}
        underClass={said && toneOf(said)}
        right={
          <span className="r big">
            <span className="gold">{m.rating.toFixed(1)}</span>
            <Glyph name="chev" size={18} />
          </span>
        }
      />
    )
  }
  const a = g.a!
  return (
    <Cap
      onClick={() => open({ type: 'logMatch', activityId: a.id })}
      name={`${dayLabel(a.start, w.now)} · ${a.name}`}
      value={km(a.distanceM, 1)}
      unit={a.football ? `km · ${a.football.sprints} sprints` : 'km'}
      under={under}
      underClass={said && toneOf(said)}
      right={<span className="go sm">Rate</span>}
    />
  )
}

/** how far a finger moves the ring: a place for every this many pixels, as if it had hold of a ring 190 px across */
const pixelsPerPlace = (n: number) => (190 * TAU) / placesOf(n)

/**
 * The season as a stadium: a pillar of glass for every game, as tall as its rating and in its result's colour, round
 * the ball. It turns under a finger, keeps some of the speed it's let go with, and settles with a game at the front,
 * which is the one picked; a tap on a pillar brings that one round. A season too long for one ring shows the games
 * round the one at the front (lib/rings).
 */
function Stadium({ games, pick, onPick }: { games: Game[]; pick: number; onPick: (i: number) => void }) {
  const n = games.length
  const stage = useRef<HTMLDivElement>(null)
  const spin = useRef<Spin>({ pos: pick, to: pick, v: 0, w: 10 })
  const held = useRef(false)
  // let go or tapped away from a pillar, the game passing the front is the one picked as it goes
  const live = useRef(false)
  const front = useRef(pick)
  front.current = pick
  // where each pillar can be tapped, once the ring has stopped
  const [spots, setSpots] = useState(() => stadiumSpots(n, pick))
  // with reduced motion nothing is drawn by the clock: this draws it again
  const [, redraw] = useState(0)
  const pillars = useMemo<Pillar[]>(() => games.map((g) => (g.m ? { rating: g.m.rating, res: result(g.m) } : {})), [games])

  const choose = (i: number) => {
    if (i === front.current || i < 0) return
    front.current = i
    onPick(i)
  }
  // the ball goes round with the ring
  const turned = (d: number) => stage.current && nudge((-d * TAU) / placesOf(n), stage.current)
  const rest = () => {
    const p = settled(spin.current.to, n)
    spin.current = { pos: p, to: p, v: 0, w: 10 }
    choose(slotOf(p, n))
    setSpots(stadiumSpots(n, p))
    redraw((x) => x + 1)
  }
  const bring = (i: number) => {
    const s = spin.current
    spin.current = { ...s, to: turnTo(s.pos, i, n), w: 10 }
    live.current = false
    choose(i)
    if (still()) rest()
  }

  const draw: RingDraw = (gb, gf, t, dt) => {
    const s = spin.current
    if (!held.current && (s.pos !== s.to || s.v !== 0)) {
      const { done, ...next } = step(s, dt)
      turned(next.pos - s.pos)
      spin.current = next
      if (done) rest()
      else if (live.current) choose(slotOf(next.pos, n))
    }
    drawStadium(gb, gf, t, pillars, spin.current.pos, front.current)
  }

  // these read the ring through refs, so they're set up once for as many games as there are
  const fns = useRef({ choose, turned, rest, bring })
  fns.current = { choose, turned, rest, bring }
  useEffect(() => {
    const el = stage.current
    if (!el || !n) return
    const per = pixelsPerPlace(n)
    const down = (e: PointerEvent) => {
      if (!e.isPrimary || (e.pointerType === 'mouse' && e.button)) return
      const x0 = e.clientX
      const y0 = e.clientY
      const p0 = spin.current.pos
      let moved = false
      let far = 0
      let lx = x0
      let lt = performance.now()
      let vel = 0
      // a finger on it stops it where it is
      spin.current = { ...spin.current, v: 0 }
      held.current = true
      const move = (ev: PointerEvent) => {
        if (ev.pointerId !== e.pointerId) return
        const dx = ev.clientX - x0
        const dy = ev.clientY - y0
        far = Math.max(far, Math.hypot(dx, dy))
        // across, not down: down is the page scrolling
        if (!moved && Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(dy)) {
          moved = true
          try {
            el.setPointerCapture(e.pointerId)
          } catch {
            // the pointer has gone already
          }
        }
        if (!moved) return
        const now = performance.now()
        const pos = p0 - dx / per
        vel = lerp(vel, -((ev.clientX - lx) / per) / Math.max(0.008, (now - lt) / 1000), 0.7)
        lx = ev.clientX
        lt = now
        fns.current.turned(pos - spin.current.pos)
        spin.current = { ...spin.current, pos, to: pos }
        fns.current.choose(slotOf(pos, n))
        if (still()) redraw((x) => x + 1)
      }
      const up = (ev: PointerEvent) => {
        if (ev.pointerId !== e.pointerId) return
        window.removeEventListener('pointermove', move)
        window.removeEventListener('pointerup', up)
        window.removeEventListener('pointercancel', up)
        held.current = false
        live.current = true
        if (moved) {
          // let go while it's moving, it runs on a few games and settles on one
          spin.current = release(spin.current, performance.now() - lt < 90 ? vel : 0, n)
        } else {
          // a tap: the pillar under it comes round to the front
          const box = el.getBoundingClientRect()
          const i = ev.type === 'pointerup' && far < 8 ? stadiumNear(n, spin.current.pos, ev.clientX - box.left, ev.clientY - box.top) : -1
          if (i >= 0) return fns.current.bring(i)
          spin.current = { ...spin.current, to: gameNear(spin.current.pos, n), w: 10 }
        }
        if (still()) fns.current.rest()
      }
      window.addEventListener('pointermove', move)
      window.addEventListener('pointerup', up)
      window.addEventListener('pointercancel', up)
    }
    el.addEventListener('pointerdown', down)
    return () => el.removeEventListener('pointerdown', down)
  }, [n])

  return (
    <Ring height={STADIUM.h} draw={draw} spin stage={stage} object={<Obj name="ball" size={STADIUM.size} top={STADIUM.cy} />}>
      {spots.map((p) => {
        const g = games[p.i]
        return (
          <button
            key={g.key}
            className="hit"
            style={{ left: p.x, top: p.y, zIndex: Math.round(40 - p.far * 2) }}
            hidden={p.hide}
            aria-label={g.m ? `${g.m.opponent}, ${fmt(g.at, 'd MMM')}` : `The game to rate, ${fmt(g.at, 'd MMM')}`}
            aria-pressed={p.i === pick}
            // a finger or a mouse is the stage's own; this is for a keyboard
            onClick={(e) => e.detail === 0 && bring(p.i)}
          />
        )
      })}
    </Ring>
  )
}

/**
 * Where you played this season: every game the watch recorded on one pitch, each half turned to face the same way.
 * With more than one position logged, a pick narrows it to one. When which end was yours can't be told, it says so
 * in place of the arrow.
 */
function Where({ traces, format }: { traces: Season['pitch']; format: Format }) {
  const [pos, setPos] = useState<Position | 'all'>('all')
  const positions = useMemo(() => [...new Set(traces.map((x) => x.position).filter((x): x is Position => !!x))], [traces])
  const where = pos !== 'all' && positions.includes(pos) ? pos : 'all'
  const all = useMemo(() => seasonPitch(traces.map((x) => x.trace)), [traces])
  const pitch = useMemo(() => (where === 'all' ? all : seasonPitch(traces.filter((x) => x.position === where).map((x) => x.trace))), [traces, where, all])
  // from two games on: one game's is on its own report
  if (!all || all.games < 2 || !pitch) return null
  return (
    <Section title="Where you played" right={pitch.sure ? 'Attacking →' : 'Either way round'}>
      <PitchHeatmap points={pitch.points} format={format} />
      {positions.length > 1 && (
        <Segmented
          className="gap"
          kind={positions.length > 3 ? 'pick' : 'line'}
          value={where}
          onChange={setPos}
          options={[{ value: 'all' as const, label: 'All' }, ...positions.map((p) => ({ value: p, label: POSITIONS.find((x) => x.key === p)?.label ?? p }))]}
        />
      )}
    </Section>
  )
}

function MatchRow({ m }: { m: Match }) {
  return (
    <Row
      to={`/match/${m.id}`}
      lead={<Res m={m} />}
      title={`${m.scoreFor}–${m.scoreAgainst} ${m.opponent}`}
      sub={[fmt(m.date, 'EEE d MMM'), m.goals ? `${m.goals} ${m.goals === 1 ? 'goal' : 'goals'}` : '', m.assists ? `${m.assists} ${m.assists === 1 ? 'assist' : 'assists'}` : '']
        .filter(Boolean)
        .join(' · ')}
      value={m.rating.toFixed(1)}
      valueClass="gold"
    />
  )
}
