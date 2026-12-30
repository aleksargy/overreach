import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Activity, Format, Match, PitchTrace, Stream } from '../src/data/types'
import {
  analyseFootball,
  baselineFor,
  formatOf,
  gamesToRate,
  headToHead,
  isGame,
  markTraining,
  playerCard,
  projectToPitch,
  rateMatch,
  replayOf,
  rivals,
  seasonPitch,
  suggestPoints,
  summaryOf,
  usualFormatAt,
  usualOf,
  withPoints,
  withWatchLines,
  type Physical,
} from '../src/lib/football'
import { rng } from '../src/lib/rng'
import { nextOccurrence, recurringSlots } from '../src/lib/schedule'
import { season } from '../src/screens/football/season'

const match = (id: string, date: string, format: Format, over: Partial<Match> = {}): Match => ({
  id,
  date,
  format,
  team: 'Us',
  opponent: 'Them',
  scoreFor: 2,
  scoreAgainst: 1,
  goals: 0,
  assists: 0,
  points: [],
  position: 'MID',
  feel: 6,
  rating: 7,
  breakdown: [],
  createdAt: date,
  ...over,
})

// Sundays at 10:30 are 11s, alternate Tuesdays at 20:30 are 7s
const history = [
  match('a', '2026-10-18T10:30:00', 11),
  match('b', '2026-10-13T20:30:00', 7),
  match('c', '2026-10-11T10:35:00', 11),
  match('d', '2026-10-04T10:25:00', 11),
  match('e', '2026-09-29T20:40:00', 7),
]

test('guesses the format of a game from what you usually play at that time of the week', () => {
  assert.equal(usualFormatAt(new Date('2026-10-25T10:40:00'), history), 11)
  assert.equal(usualFormatAt(new Date('2026-10-27T20:15:00'), history), 7)
  assert.equal(usualFormatAt(new Date('2026-10-28T19:00:00'), history), undefined)

  const byActivity = new Map([['g-1', { ...history[1], activityId: 'g-1' }]])
  // a rated game keeps its format, a sample game says it in its kind, otherwise the time of week decides
  assert.equal(formatOf({ id: 'g-1', start: '2026-10-18T10:30:00', kind: undefined }, history, byActivity, 5), 7)
  assert.equal(formatOf({ id: 'g-2', start: '2026-10-18T10:30:00', kind: '8' }, history, byActivity, 5), 8)
  assert.equal(formatOf({ id: 'g-3', start: '2026-10-25T10:30:00', kind: undefined }, history, byActivity, 5), 11)
  assert.equal(formatOf({ id: 'g-4', start: '2026-10-28T19:00:00', kind: undefined }, history, byActivity, 5), 5)
})

test('a 4–0 is a thrashing in 11s but just a win in 7s', () => {
  const rate = (format: Format) =>
    rateMatch({ format, scoreFor: 4, scoreAgainst: 0, goals: 0, assists: 0, points: [], position: 'MID', feel: 6, baseline: baselineFor(format, []) })
  assert.equal(rate(11).breakdown.find((f) => f.key === 'result')?.label, 'Thrashing')
  assert.equal(rate(7).breakdown.find((f) => f.key === 'result')?.label, 'Win')
})

test('what went well and badly moves the rating, a big point double, and never more than 0.6 in all', () => {
  // before rounding to one decimal
  const total = (points: Match['points']) =>
    6 +
    rateMatch({ format: 11, scoreFor: 1, scoreAgainst: 1, goals: 0, assists: 0, points, position: 'MID', feel: 6, baseline: baselineFor(11, []) }).breakdown.reduce(
      (a, f) => a + f.value,
      0,
    )
  const flat = total([])
  const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`)
  near(total([{ text: 'Won every header', good: true }]) - flat, 0.15)
  near(total([{ text: 'Lost my man at corners', good: false, big: true }]) - flat, -0.3)
  const many = Array.from({ length: 6 }, (_, i) => ({ text: `Good thing ${i}`, good: true, big: true }))
  near(total(many) - flat, 0.6)
  // every point shows, then the cap takes back what's over
  const capped = rateMatch({ format: 11, scoreFor: 1, scoreAgainst: 1, goals: 0, assists: 0, points: many, position: 'MID', feel: 6, baseline: baselineFor(11, []) })
  assert.equal(capped.breakdown.filter((f) => f.key.startsWith('point-')).length, 6)
  assert.equal(capped.breakdown.find((f) => f.key === 'pointsCap')?.value, -1.2)
})

test('games rated with moments read as points, and only points in your own words come back as suggestions', () => {
  const old = { ...match('o', '2026-09-01T10:30:00', 11), points: undefined, moments: ['ownGoal', 'nutmeg'] } as unknown as Match
  const m = withPoints(old)
  assert.deepEqual(m.points, [
    { key: 'ownGoal', text: 'Own goal', good: false, big: true },
    { key: 'nutmeg', text: 'Nutmeg', good: true },
  ])
  assert.ok(!('moments' in m))
  const games = [
    match('x', '2026-10-18T10:30:00', 11, { points: [{ text: 'Lost my man at corners', good: false }] }),
    match('y', '2026-10-11T10:30:00', 11, {
      points: [
        { text: 'lost my man at corners ', good: false, big: true },
        { text: 'Pressed well', good: true },
      ],
    }),
  ]
  // the old game's moments are read, but nothing ready-made is offered: just what you wrote, most used first
  const offer = suggestPoints([m, ...games])
  assert.deepEqual(
    offer.map((p) => p.text),
    ['Lost my man at corners', 'Pressed well'],
  )
  assert.ok(!offer.some((p) => p.key))
  // a first game has nothing to offer
  assert.deepEqual(suggestPoints([]), [])
})

test('what you usually play comes from your games, with no settings', () => {
  assert.deepEqual(usualOf([]), { format: undefined, position: undefined, team: undefined })
  const games = [
    match('a', '2026-10-04T10:30:00', 11, { team: 'Real Ale Madrid', position: 'MID' }),
    match('b', '2026-10-11T10:30:00', 11, { team: 'Real Ale Madrid', position: 'MID' }),
    match('c', '2026-10-14T19:00:00', 7, { team: 'Ctrl Alt Defeat', position: 'ANY' }),
    match('d', '2026-10-28T19:00:00', 7, { team: 'Ctrl Alt Defeat', position: 'FWD' }),
  ]
  // 11s and 7s twice each: the latest game breaks the tie; midfield is played most; the team is the last one
  assert.deepEqual(usualOf(games), { format: 7, position: 'MID', team: 'Ctrl Alt Defeat' })
  assert.deepEqual(usualOf(games.slice(0, 3)), { format: 11, position: 'MID', team: 'Ctrl Alt Defeat' })
})

test('the player card judges each game against its own format', () => {
  const games = (format: Format, goals: number, mPerMin: number) =>
    [1, 2, 3].map((i) => ({
      match: match(`${format}-${i}`, `2026-10-0${i}T10:00:00`, format, { goals }),
      analysis: { minutes: 60, mPerMin, topSpeedKmh: 27, sprints: 20, distanceM: mPerMin * 60 } satisfies Physical,
    }))
  const sho = (rows: ReturnType<typeof games>) => playerCard(rows, 'MID')!.attrs.find((a) => a.key === 'SHO')!.value
  const sta = (rows: ReturnType<typeof games>) => playerCard(rows, 'MID')!.attrs.find((a) => a.key === 'STA')!.value
  // a goal a game is a lot in 11s and ordinary in 7s
  assert.ok(sho(games(11, 1, 95)) > sho(games(7, 1, 95)) + 15)
  // the same metres per minute is a bigger shift on an 11s pitch
  assert.ok(sta(games(11, 0, 95)) > sta(games(7, 0, 95)))
})

type Block = ['play', number, number] | ['stand', number] | ['walk', number] | ['warm', number] | ['pause', number]

const SPEEDS = [0.4, 1.3, 2.6, 4.3, 6.2]
// how play splits between standing, walking, jogging, running and sprinting in a quiet spell and a busy one
const QUIET = [0.3, 0.5, 0.17, 0.02, 0.01]
const BUSY = [0.08, 0.37, 0.38, 0.12, 0.05]

/**
 * A game second by second, as the watch records it: play as bouts of standing, walking, jogging, running and
 * sprinting, mixed to cover the metres asked for ([play, seconds, metres]), standing about, walking, a warm-up,
 * and the watch paused (no speed, no heart rate, the last position held). `before` gives a pause the way streams
 * were decoded before they kept pauses: the last sample held for 10 s, then the fill, and no `pauses`.
 */
function played(blocks: Block[], seed = 'game', before = false): Stream {
  const r = rng(seed)
  const s: Required<Pick<Stream, 'v' | 'hr' | 'lat' | 'lon' | 'd'>> = { v: [], hr: [], lat: [], lon: [], d: [] }
  const pauses: [number, number][] = []
  let x = 40
  let y = 20
  let heading = 0
  let hr = 110
  let dist = 0
  const push = (v: number) => {
    heading += r.normal(0, 0.5)
    x = Math.min(100, Math.max(0, x + Math.cos(heading) * v))
    y = Math.min(64, Math.max(0, y + Math.sin(heading) * v))
    if (x <= 0 || x >= 100 || y <= 0 || y >= 64) heading += Math.PI
    dist += v
    hr += (Math.min(185, 112 + 26 * v) - hr) * 0.04 + r.normal(0, 0.6)
    s.v.push(Math.round(v * 100) / 100)
    s.hr.push(Math.round(hr))
    s.d.push(Math.round(dist * 10) / 10)
    s.lat.push(+(51.5 + y / 110_540).toFixed(7))
    s.lon.push(+(-0.12 + x / 69_000).toFixed(7))
  }
  const hold = (blank: boolean) => {
    for (const k of ['v', 'hr', 'd', 'lat', 'lon'] as const) s[k].push(blank && (k === 'v' || k === 'hr') ? 0 : s[k][s[k].length - 1])
  }
  for (const b of blocks) {
    if (b[0] === 'pause') {
      pauses.push([s.v.length, s.v.length + b[1]])
      for (let i = 0; i < b[1]; i++) hold(!before || i >= 10)
    } else if (b[0] === 'stand' || b[0] === 'walk') {
      for (let i = 0; i < b[1]; i++) push(b[0] === 'stand' ? 0.05 + r() * 0.15 : 1.2 + r() * 0.2)
    } else {
      const secs = b[1]
      const metres = b[0] === 'warm' ? secs * 1.6 : b[2]
      const t = Math.min(1.2, Math.max(-0.4, (metres / secs - 1.36) / (2.33 - 1.36)))
      const mix = QUIET.map((q, i) => Math.max(0.001, q + t * (BUSY[i] - q)))
      const all = mix.reduce((a, m) => a + m, 0)
      const vs: number[] = []
      while (vs.length < secs) {
        let roll = r() * all
        let state = 0
        while (roll > mix[state] && state < 4) roll -= mix[state++]
        const len = state === 4 ? r.int(3, 5) : r.int(3, 10)
        for (let i = 0; i < len && vs.length < secs; i++) vs.push(SPEEDS[state] * r.range(0.9, 1.1))
      }
      // moving at both ends, so a spell of play starts and stops with play
      vs[0] = vs[secs - 1] = 2.6
      const k = metres / vs.reduce((a, v) => a + v, 0)
      for (const v of vs) push(v * k)
    }
  }
  return { activityId: 'g-1', dt: 1, ...s, ...(before ? {} : { pauses }) }
}

const fives = (metres: number[]): Block[] => metres.map((m) => ['play', 300, m])
const near = (a: number, b: number, within: number) => assert.ok(Math.abs(a - b) <= within, `${a} is not within ${within} of ${b}`)

// The 11s game Alex asked about, from its report's metres every five minutes: two minutes standing about after the
// half-time whistle, the watch paused from 47' to 58', and play to 106'. The old rule said he faded from 61'.
const FIRST = fives([676, 663, 599, 668, 523, 391, 430, 536, 480])
const SECOND = fives([483, 434, 549, 501, 518, 628, 489, 592, 616])
const ALEX: Block[] = [...FIRST, ['stand', 120], ['pause', 660], ['play', 120, 125], ...SECOND, ['play', 72, 130]]

test('half time is when you paused the watch, to the second, and the standing about before it', () => {
  // and the same from a stream decoded before pauses were kept
  for (const before of [false, true]) {
    const an = analyseFootball(played(ALEX, 'game', before))
    assert.equal(an.halfTime?.paused, true)
    near(an.halfTime!.from, 45 * 60, 5)
    assert.equal(an.halfTime!.to, 58 * 60)
  }
})

test('a second half that restarts a little slower is no fade when it holds up to the whistle', () => {
  const an = analyseFootball(played(ALEX))
  assert.equal(an.fadeMinute, undefined)
  const [first, second] = an.halves
  near(first.minutes, 45, 0.1)
  near(first.mPerMin, 110, 1)
  near(second.mPerMin, 105, 1)
  // minutes and metres a minute are the minutes played, without half time
  near(an.minutes, first.minutes + second.minutes, 1e-9)
  near(an.mPerMin, (first.distanceM + second.distanceM) / an.minutes, 1e-9)
  assert.equal(an.sprints, first.sprints + second.sprints)
  // and so the rating says nothing about fading
  const rated = rateMatch({ format: 11, scoreFor: 2, scoreAgainst: 1, goals: 0, assists: 0, points: [], position: 'MID', feel: 6, analysis: an, baseline: baselineFor(11, []) })
  assert.ok(!rated.breakdown.some((f) => f.key === 'fade'))
})

test('a fade is where the output dropped and stayed down to the final whistle', () => {
  // 115 m a minute for 15 minutes after the restart at 56', then 80 to the whistle
  const late: Block[] = [...FIRST, ['stand', 60], ['pause', 600], ...fives([575, 575, 575, 400, 400, 400, 400, 400, 400]), ['play', 60, 80]]
  for (const seed of ['game', 'another']) near(analyseFootball(played(late, seed)).fadeMinute!, 71, 3)
  // a whole second half well down fades from the restart
  near(analyseFootball(played([...FIRST, ['pause', 600], ...fives([420, 420, 410, 400, 420, 400, 410, 400, 420])])).fadeMinute!, 55, 1)
  // down to 88% of the first half, or a quiet spell you came back from, isn't a fade
  assert.equal(analyseFootball(played([...FIRST, ['pause', 600], ...fives([560, 550, 560, 490, 480, 490, 485, 480, 490])])).fadeMinute, undefined)
  assert.equal(analyseFootball(played([...FIRST, ['pause', 600], ...fives([560, 550, 380, 370, 390, 560, 570, 560, 580])])).fadeMinute, undefined)
})

test('without a pause, half time is the standing about between the halves, a walk to the bench and back included', () => {
  const an = analyseFootball(played([...FIRST, ['stand', 120], ['walk', 40], ['stand', 560], ['walk', 30], ['stand', 30], ['play', 120, 125], ...SECOND, ['play', 72, 130]]))
  assert.equal(an.halfTime?.paused, false)
  near(an.halfTime!.from, 45 * 60, 5)
  near(an.halfTime!.to, 58 * 60, 5)
  assert.equal(an.fadeMinute, undefined)
})

test('a game played straight through splits in the middle of play, with every 2 s of it on the heatmap', () => {
  const an = analyseFootball(played(fives([600, 580, 590, 610, 560, 600, 570, 590, 600, 580, 560, 590])))
  assert.equal(an.halfTime, undefined)
  near(an.halves[0].to, 30 * 60, 5)
  near(an.halves[0].minutes, an.halves[1].minutes, 0.1)
  near(an.heat.length, 60 * 30, 2)
  near(an.half, 30 * 30, 2)
  assert.equal(an.fadeMinute, undefined)
})

test('a warm-up before kick-off and the walk off after the whistle aren’t part of the game', () => {
  // 6s: 5 minutes standing, 15 warming up, 8 lining up, two halves of 25 around 3 minutes, then walking off
  const an = analyseFootball(
    played([
      ['stand', 300],
      ['warm', 900],
      ['stand', 480],
      ...fives([620, 600, 610, 590, 600]),
      ['stand', 180],
      ...fives([600, 590, 600, 580, 610]),
      ['walk', 300],
      ['stand', 200],
    ]),
  )
  near(an.halves[0].from, 28 * 60, 10)
  near(an.halfTime!.from, 53 * 60, 10)
  near(an.halfTime!.to, 56 * 60, 10)
  near(an.halves[1].to, 81 * 60, 10)
  near(an.minutes, 50, 0.5)
})

test('a stoppage in one half isn’t half time, even one longer than the break', () => {
  // 7s: 25 minutes, 2 standing about at half time, 5 more, 4 for an injury, then 20
  const an = analyseFootball(played([...fives([600, 620, 590, 600, 610]), ['stand', 120], ...fives([590]), ['stand', 240], ...fives([580, 600, 610, 590])]))
  near(an.halfTime!.from, 25 * 60, 10)
  near(an.halfTime!.to, 27 * 60, 10)
})

test('a rating saved with the old fade loses it once the game’s summary is up to date', () => {
  const summary = summaryOf(analyseFootball(played(ALEX)))
  const saved = match('m', '2026-11-15T10:30:00', 11, {
    activityId: 'g-1',
    rating: 6.7,
    breakdown: [
      { key: 'result', label: 'Win', value: 0.5 },
      { key: 'workrate', label: 'Work rate: 95 m/min, 29 sprints', value: 0.12 },
      { key: 'fade', label: "Faded from 61'", value: -0.1 },
      { key: 'feel', label: 'Your verdict: Solid shift', value: 0 },
    ],
  })
  const now = withWatchLines(saved, summary)
  assert.equal(now.rating, 6.8)
  assert.deepEqual(
    now.breakdown.map((f) => f.key),
    ['result', 'workrate', 'feel'],
  )
  // and its work rate says the metres a minute the report shows
  assert.equal(now.breakdown[1].label, `Work rate: ${Math.round(summary.mPerMin)} m/min, ${summary.sprints} sprints`)
  // a fade the summary finds comes in, before your verdict
  const faded = withWatchLines({ ...saved, breakdown: saved.breakdown.filter((f) => f.key !== 'fade') }, { ...summary, fadeMinute: 70 })
  assert.equal(faded.rating, 6.6)
  assert.deepEqual(faded.breakdown.map((f) => f.label).slice(-2), ["Faded from 70'", 'Your verdict: Solid shift'])
  // until the summary is made again, it stays as it was
  assert.equal(withWatchLines(saved, { ...summary, v: 2 }), saved)
})

test('only recent games you haven’t rated, skipped or said were training are asked about', () => {
  const now = new Date('2026-10-25T12:00:00Z')
  const game = (id: string, daysAgo: number) => ({ id, sport: 'football', start: new Date(now.getTime() - daysAgo * 86_400_000).toISOString() }) as Activity
  const sessions = markTraining([game('fresh', 2), game('rated', 3), game('skipped', 4), game('june', 120), game('training', 1)], ['training'], () => false)
  const asked = gamesToRate(sessions, (id) => id === 'rated', ['skipped'], now)
  assert.deepEqual(
    asked.map((a) => a.id),
    ['fresh'],
  )
})

test('a session said to be training isn’t a game, unless it’s been rated as one since', () => {
  const at = (id: string, sport: Activity['sport'] = 'football') => ({ id, sport, start: '2026-11-25T19:00:00Z' }) as Activity
  const sessions = [at('wed'), at('sun'), at('rated'), at('run', 'run')]
  const marked = markTraining(sessions, ['wed', 'rated', 'run', 'gone'], (id) => id === 'rated')
  assert.deepEqual(
    marked.map((a) => [a.id, !!a.training, isGame(a)]),
    [
      ['wed', true, false],
      ['sun', false, true],
      ['rated', false, true],
      ['run', false, false],
    ],
  )
  // nothing said to be training: the same list back
  assert.equal(
    markTraining(sessions, [], () => false),
    sessions,
  )
})

/** the weekday `dow` (0 = Sunday) `weeksAgo` weeks before the one on or before `now`, at h:m */
function onDay(now: Date, weeksAgo: number, dow: number, h: number, m: number) {
  const d = new Date(now)
  d.setDate(d.getDate() - weeksAgo * 7 - ((d.getDay() - dow + 7) % 7))
  d.setHours(h, m, 0, 0)
  return d.toISOString()
}

test('training you do every week is a slot of its own, never the next game', () => {
  const now = new Date('2026-11-30T12:00:00')
  // Wednesday training at 19:00 and Sunday games at 10:30, four weeks of each; one Wednesday a game at the same time
  const day = (weeksAgo: number, dow: number, h: number, m: number) => onDay(now, weeksAgo, dow, h, m)
  const sessions = [
    ...[1, 2, 3, 4].map((k) => ({ id: `t${k}`, sport: 'football', start: day(k, 3, 19, 0), training: k !== 4 })),
    ...[0, 1, 2, 3].map((k) => ({ id: `g${k}`, sport: 'football', start: day(k, 0, 10, 30) })),
    { id: 't0', sport: 'football', start: day(0, 3, 19, 5), training: true },
  ] as Activity[]
  const slots = recurringSlots(sessions, now)
  assert.deepEqual(
    slots.map((s) => [s.dow, s.hour, !!s.training, s.count]),
    [
      [3, 19, true, 4],
      [0, 10, false, 4],
    ],
  )
})

test('a session that usually starts a few minutes before the hour is on the hour, not an hour early', () => {
  const now = new Date('2026-11-30T12:00:00')
  const day = (weeksAgo: number, dow: number, h: number, m: number) => onDay(now, weeksAgo, dow, h, m)
  // Tuesday games at about 9:55, and Saturday ones at 23:55
  const sessions = [
    ...[53, 55, 55, 58].map((m, k) => ({ id: `t${k}`, sport: 'football', start: day(k + 1, 2, 9, m) })),
    ...[1, 2, 3, 4].map((k) => ({ id: `s${k}`, sport: 'football', start: day(k, 6, 23, 55) })),
  ] as Activity[]
  const slots = recurringSlots(sessions, now)
  assert.deepEqual(
    slots.map((s) => [s.dow, s.hour, s.minute]),
    [
      [2, 10, 0],
      [0, 0, 0],
    ],
  )
  // so the next game is at 10:00 tomorrow
  assert.equal(nextOccurrence(slots[0], now).getTime(), new Date('2026-12-01T10:00:00').getTime())
})

test('a season of games lines up on one pitch, each half facing the end you attacked', () => {
  // a 100 × 64 m pitch running east to west; a right-sided midfielder, a little into their own half
  const traces: PitchTrace[] = Array.from({ length: 8 }, (_, g) => {
    const r = rng(`game-${g}`)
    // the toss picks the first-half end, and the ends change at half time
    const first = r() < 0.5 ? 1 : -1
    const xy: number[] = []
    for (let i = 0; i < 360; i++) {
      const end = i < 180 ? first : -first
      // kick-off in your own half at the start of each half, then about your spot, now and then anywhere
      const kick = i === 0 || i === 180
      const wide = r() < 0.3
      const depth = kick ? -8 : wide ? r.range(-50, 50) : -10 + r.normal(0, 12)
      const across = kick ? -12 : wide ? r.range(-32, 32) : -13 + r.normal(0, 8)
      // attacking east, your right is south
      xy.push(Math.round(end * depth), Math.round(end * across))
    }
    return { at: [51.5, -0.12], xy, half: 180, break: true }
  })
  const p = seasonPitch(traces)!
  assert.equal(p.games, 8)
  assert.ok(p.sure)
  const mean = (k: 0 | 1) => p.points.reduce((a, x) => a + x[k], 0) / p.points.length
  // own half is the left, and your right is the bottom edge when you attack to the right
  assert.ok(mean(0) < 0.47, `along ${mean(0)}`)
  assert.ok(mean(1) > 0.55, `across ${mean(1)}`)
})

test('a game is played back from kick-off to the whistle, without half time, on the heatmap’s pitch', () => {
  const st = played(ALEX)
  const an = analyseFootball(st)
  const r = replayOf(st)!
  // both halves end to end, each as long as the report says, and half time left out
  near((r.half * r.dt) / 60, an.halves[0].minutes, 0.1)
  near((r.x.length * r.dt) / 60, an.minutes, 0.1)
  // the sprints are the report's, every one in play
  assert.equal(r.sprints.length, an.sprints)
  assert.ok(r.sprints.every((i, k) => i < r.x.length && (!k || i > r.sprints[k - 1])))
  assert.ok(r.sprints.every((i) => r.v[i] >= 5))
  // on the pitch, where the heatmap puts the game: about the same place on average, smoothed or not
  assert.ok([...r.x, ...r.y].every((p) => p >= 0 && p <= 1))
  const mean = (xs: ArrayLike<number>) => Array.from(xs).reduce((a, b) => a + b, 0) / xs.length
  near(mean(r.x), mean(an.heat.map((p) => p[0])), 0.03)
  near(mean(r.y), mean(an.heat.map((p) => p[1])), 0.03)
  // a game played straight through splits in the middle of play
  const through = replayOf(played(fives([600, 580, 590, 610, 560, 600, 570, 590, 600, 580, 560, 590])))!
  near(through.half / through.x.length, 0.5, 0.05)
  // with no GPS there's nothing to play back
  assert.equal(replayOf({ ...st, lat: undefined, lon: undefined }), undefined)
  // the heatmap's own points are where they always were: a fix with nothing in it is left out
  const lat = st.lat!.slice(0, 600)
  const lon = st.lon!.slice(0, 600)
  const gaps = lat.map((x, i) => (i % 7 ? x : 0))
  assert.equal(projectToPitch(gaps, lon).length, gaps.filter(Boolean).length)
  assert.deepEqual(projectToPitch(lat, lon).length, 600)
})

test('the season is one, whatever the format of each game', () => {
  const game = (id: string, start: string, topSpeedKmh: number, sprints: number) =>
    ({ id, sport: 'football', start, football: { minutes: 90, distanceM: 9000, mPerMin: 100, topSpeedKmh, sprints, hiDistM: 900 } }) as unknown as Activity
  const activities = [game('ga', '2026-10-18T10:30:00', 27.1, 30), game('gb', '2026-10-13T20:30:00', 29.4, 22), game('gc', '2026-10-11T10:35:00', 26, 41)]
  // newest first, as the world keeps them: two 11s either side of a 7s, and a game from the season before
  const matches = [
    match('a', '2026-10-18T10:30:00', 11, { activityId: 'ga', scoreFor: 2, scoreAgainst: 1, goals: 1, rating: 7.4 }),
    match('b', '2026-10-13T20:30:00', 7, { activityId: 'gb', scoreFor: 3, scoreAgainst: 3, goals: 2, assists: 1, rating: 8.1 }),
    match('c', '2026-10-11T10:35:00', 11, { activityId: 'gc', scoreFor: 0, scoreAgainst: 2, rating: 6 }),
    match('old', '2026-05-10T10:30:00', 11, { scoreFor: 5, scoreAgainst: 0, goals: 4, rating: 9.5 }),
  ]
  const s = season({
    now: new Date('2026-10-20T12:00:00'),
    matches,
    activities,
    matchByActivity: new Map(matches.filter((m) => m.activityId).map((m) => [m.activityId!, m])),
    byId: new Map(activities.map((a) => [a.id, a])),
  })
  assert.deepEqual(
    s.matches.map((m) => m.id),
    ['a', 'b', 'c'],
  )
  assert.deepEqual([s.apps, s.goals, s.assists], [3, 3, 1])
  assert.deepEqual([s.w, s.d, s.l], [1, 1, 1])
  assert.ok(Math.abs(s.avgRating - (7.4 + 8.1 + 6) / 3) < 1e-9)
  // the records are the season's, not a format's: the 7s has the top speed and the best rating, an 11s the most sprints
  assert.equal(s.records.top?.act.id, 'gb')
  assert.equal(s.records.sprints?.act.id, 'gc')
  assert.equal(s.records.bestRating?.id, 'b')
  assert.equal(s.records.ga?.id, 'b')
  assert.equal(s.format, 11)
})

test('the bogey team and the favourite are in the head to heads, however long ago you met them', () => {
  // nine sides home and away, one a month: the first is beaten twice, the second beats you twice, the rest are drawn
  const league = Array.from({ length: 9 }, (_, i) => {
    const score = i === 0 ? { scoreFor: 3, scoreAgainst: 0 } : i === 1 ? { scoreFor: 0, scoreAgainst: 3 } : { scoreFor: 1, scoreAgainst: 1 }
    return ['07', '21'].map((day) => match(`${i}-${day}`, `2026-0${i + 1}-${day}T10:30:00`, 11, { opponent: `Side ${i + 1}`, ...score }))
  }).flat()
  // and a side met once isn't one
  const { met, nemesis, favourite } = rivals(headToHead([...league, match('x', '2026-10-04T10:30:00', 11, { opponent: 'Once' })]))
  assert.equal(favourite?.opponent, 'Side 1')
  assert.equal(nemesis?.opponent, 'Side 2')
  // the six met last, then the two of them
  assert.deepEqual(
    met.map((r) => r.opponent),
    ['Side 9', 'Side 8', 'Side 7', 'Side 6', 'Side 5', 'Side 4', 'Side 2', 'Side 1'],
  )
})
