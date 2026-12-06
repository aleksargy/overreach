// The sample athlete: twelve weeks of runs, rides, swims, 5-a-side, lifting
// and watch health, generated deterministically per calendar day so the data
// stays stable as days pass and only new days get added.

import { addDays, addMinutes, differenceInCalendarWeeks, getDay, getDayOfYear, setHours, setMinutes, startOfDay } from 'date-fns'
import { MOMENTS, analyseFootball, baselineFor, rateMatch, summaryOf, type FootballAnalysis } from '../../lib/football'
import { isoDay } from '../../lib/format'
import { srpeLoad, trimp, zoneBounds, zoneSecondsFromAvg, zoneSecondsFromHr } from '../../lib/load'
import { liftSummary } from '../../lib/lift'
import { clamp, mean, round } from '../../lib/math'
import { summariseRun } from '../../lib/running'
import { rng, type Rng } from '../../lib/rng'
import { BUILTIN_EXERCISES, SAMPLE_ROUTINES } from '../exercises'
import type { Activity, BodyEntry, Daily, Format, Match, MatchPoint, MomentKey, Profile, SetEntry, Stream, Workout } from '../types'
import { AWAY, footballStream, rideStream, runStream, swimStream, type RunDay } from './streams'

export const SAMPLE_PROFILE: Profile = {
  name: 'Alex',
  hrMax: 192,
  hrRest: 48,
}

const DAYS = 84

type Slot = { key: string; sport: Activity['sport']; kind: string; h: number; m: number; mins?: number; routine?: string; format?: Format }

/** one week in ten is a holiday: a run most mornings from somewhere else, and no football or gym */
const holiday = (week: number) => week % 10 === 4

function slotsFor(date: Date, week: number, r: Rng): Slot[] {
  const dow = getDay(date)
  const s: Slot[] = []
  const skip = (p: number) => r.chance(p)
  if (holiday(week)) {
    if (r.chance(0.7)) s.push({ key: 'run', sport: 'run', kind: dow === 6 ? 'long' : 'easy', h: 8, m: 30 })
    return s
  }
  switch (dow) {
    case 1:
      if (r.chance(0.35)) s.push({ key: 'am', sport: 'run', kind: 'easy', h: 7, m: 5 })
      if (!skip(0.1)) s.push({ key: 'lift', sport: 'strength', kind: 'push-a', h: 18, m: 30, routine: 'push-a' })
      break
    case 2:
      // 7s every other Tuesday night
      if (week % 2 === 1 && !skip(0.1)) s.push({ key: 'fb', sport: 'football', kind: '7', h: 20, m: 30, mins: 62, format: 7 })
      break
    case 3:
      if (!skip(0.1)) s.push({ key: 'run', sport: 'run', kind: week % 2 ? 'intervals' : 'tempo', h: 7, m: 0 })
      break
    case 4:
      if (week % 2 && !skip(0.2)) s.push({ key: 'swim', sport: 'swim', kind: 'pool', h: 7, m: 15 })
      if (!skip(0.1)) s.push({ key: 'lift', sport: 'strength', kind: week % 2 ? 'pull-a' : 'calisthenics', h: 18, m: 30, routine: week % 2 ? 'pull-a' : 'calisthenics' })
      break
    case 5:
      if (r.chance(0.6)) s.push({ key: 'ride', sport: 'ride', kind: 'commute', h: 8, m: 10 })
      if (!skip(0.3)) s.push({ key: 'lift', sport: 'strength', kind: 'legs-a', h: 18, m: 30, routine: 'legs-a' })
      break
    case 6:
      if (!skip(0.1)) s.push({ key: 'run', sport: 'run', kind: week % 4 === 1 ? 'race' : week % 3 === 2 ? 'easy' : 'long', h: 9, m: 0 })
      break
    case 0:
      // Sunday league: 11s most weeks, 90 minutes plus half time
      if (!skip(0.12)) s.push({ key: 'fb', sport: 'football', kind: '11', h: 10, m: 30, mins: 100, format: 11 })
      break
  }
  return s
}

const RUN_NAMES: Record<string, string> = { easy: 'Easy run', tempo: 'Tempo run', intervals: 'Track reps', long: 'Long run', race: 'Parkrun' }

/** Every slot of a day with its start time, drawn exactly as buildSample draws them. */
/** weeks since the first Monday of 2026: which week of the sample schedule a day is in */
const weekOf = (day: Date) => differenceInCalendarWeeks(day, new Date(2026, 0, 5), { weekStartsOn: 1 })

function daySlots(day: Date): { slot: Slot; start: Date }[] {
  const r = rng(`day:${isoDay(day)}`)
  const week = weekOf(day)
  return slotsFor(day, week, r).map((slot) => ({ slot, start: setMinutes(setHours(day, slot.h), slot.m + r.int(-6, 6)) }))
}

/** London-ish weather for a moment: the season, the time of day and that day's luck. */
export function sampleWeather(at: Date): { tempC: number; dewC: number } {
  const r = rng(`weather:${isoDay(at)}`)
  const season = 11 + 7 * Math.sin((2 * Math.PI * (getDayOfYear(at) - 115)) / 365)
  const hour = at.getHours() + at.getMinutes() / 60
  const tempC = round(season + 3.5 * Math.sin((2 * Math.PI * (hour - 9)) / 24) + r.normal(0, 3), 1)
  return { tempC, dewC: round(tempC - r.range(2, 7), 1) }
}

/** Fitness builds through the autumn, and so does how long heart rate holds on a long run. */
export function sampleRunDay(start: Date): RunDay {
  const s = Math.sin((2 * Math.PI * (getDayOfYear(start) - 244)) / 365)
  let lastGame: number | undefined
  for (let back = 0; back <= 3; back++) {
    for (const { slot, start: at } of daySlots(addDays(startOfDay(start), -back))) {
      const end = at.getTime() + (slot.mins ?? 60) * 60_000
      if (slot.sport === 'football' && end <= start.getTime()) lastGame = Math.max(lastGame ?? 0, end)
    }
  }
  return {
    vT: 4.03 * (1 + 0.022 * s),
    tempC: sampleWeather(addMinutes(start, 30)).tempC,
    afterFootballH: lastGame ? (start.getTime() - lastGame) / 3_600_000 : undefined,
    holdMin: 66 + 12 * s,
    away: holiday(weekOf(start)) ? AWAY : undefined,
  }
}

function summarise(a: Activity, stream: Stream, bounds: number[]): Activity {
  const n = stream.v?.length ?? stream.hr?.length ?? 0
  const durationS = n * stream.dt
  const hr = (stream.hr ?? []).filter((x) => x > 0)
  const dist = stream.d?.length ? stream.d[stream.d.length - 1] : (stream.v ?? []).reduce((acc, v) => acc + v * stream.dt, 0)
  let gain = 0
  const alt = stream.alt ?? []
  for (let i = 1; i < alt.length; i++) if (alt[i] > alt[i - 1]) gain += alt[i] - alt[i - 1]
  const zoneS = zoneSecondsFromHr(stream.hr ?? [], stream.dt, bounds)
  const avgHr = Math.round(mean(hr))
  const load = trimp(zoneS)
  return {
    ...a,
    durationS,
    distanceM: Math.round(dist),
    elevGainM: alt.length ? Math.round(gain) : undefined,
    avgHr,
    maxHr: Math.max(...hr),
    avgSpeed: dist / durationS,
    maxSpeed: Math.max(...(stream.v ?? [0])),
    avgPower: stream.pwr ? Math.round(mean(stream.pwr.filter((p) => p > 0))) : undefined,
    avgCadence: stream.cad ? Math.round(mean(stream.cad.filter((c) => c > 0))) : undefined,
    calories: Math.round((durationS / 60) * avgHr * 0.075),
    zoneS,
    load,
    hasStream: true,
    // roughly what the watch would say: effect grows with load and levels off towards 5, anaerobic with time in zone 5
    garmin: {
      load: Math.round(load * 1.1),
      aerobicTE: round(5 * (1 - Math.exp(-load / 150)), 1),
      anaerobicTE: round(4 * (1 - Math.exp(-zoneS[4] / 900)), 1),
      bodyBattery: -Math.round(durationS / 240),
    },
  }
}

export function sampleStreamFor(a: Activity): Stream | null {
  if (a.source !== 'sample') return null
  switch (a.sport) {
    case 'run':
      return runStream(a.id, a.kind ?? 'easy', sampleRunDay(new Date(a.start))).stream
    case 'ride':
      return rideStream(a.id, a.kind ?? 'endurance')
    case 'swim':
      return swimStream(a.id).stream
    case 'football':
      return footballStream(a.id, (Number(a.kind) || 11) as Format, Math.round(a.durationS / 60))
    default:
      return null
  }
}

// ---------- strength ----------

const START_KG: Record<string, number> = {
  'bench-press': 70,
  'overhead-press': 42.5,
  'incline-db-press': 24,
  'lateral-raise': 9,
  'triceps-pushdown': 25,
  'pull-up': 5,
  'barbell-row': 62.5,
  'lat-pulldown': 55,
  'face-pull': 20,
  'barbell-curl': 30,
  'back-squat': 85,
  'romanian-deadlift': 80,
  'bulgarian-split-squat': 18,
  'leg-curl': 40,
  'calf-raise': 60,
  dips: 7.5,
}

type LiftState = { kg: number; reps: number }

function simulateWorkout(id: string, routineId: string, start: Date, state: Map<string, LiftState>, r: Rng): Workout {
  const routine = SAMPLE_ROUTINES.find((x) => x.id === routineId)!
  const exercises = routine.items.map((item, idx) => {
    const ex = BUILTIN_EXERCISES.find((e) => e.id === item.exerciseId)!
    const [lo, hi] = ex.repRange
    const st = state.get(ex.id) ?? { kg: START_KG[ex.id] ?? 0, reps: lo + 1 }
    const sets: SetEntry[] = []
    if (idx === 0 && ex.kind === 'weight') {
      sets.push({ id: `${id}-${ex.id}-w1`, kind: 'warmup', kg: round((st.kg * 0.5) / 2.5) * 2.5, reps: 8, done: true })
      sets.push({ id: `${id}-${ex.id}-w2`, kind: 'warmup', kg: round((st.kg * 0.75) / 2.5) * 2.5, reps: 4, done: true })
    }
    const rpes: number[] = []
    const vals: number[] = []
    for (let k = 0; k < item.sets; k++) {
      const v = Math.max(1, st.reps - (k >= 2 && r.chance(0.4) ? 1 : 0))
      const rpe = clamp(Math.round((7 + k * 0.5 + r.normal(0, 0.4)) * 2) / 2, 6, 10)
      rpes.push(rpe)
      vals.push(v)
      sets.push({
        id: `${id}-${ex.id}-${k}`,
        kind: 'working',
        kg: ex.kind === 'weight' || ex.kind === 'weighted-bodyweight' ? st.kg : undefined,
        reps: ex.kind === 'duration' ? undefined : v,
        secs: ex.kind === 'duration' ? v : undefined,
        rpe,
        done: true,
      })
    }
    // now and then a drop set after the last squat set: a fifth lighter, a couple more reps (no draw, so the rest stays as it was)
    if (ex.id === 'back-squat' && st.kg % 5 === 0)
      sets.push({ id: `${id}-${ex.id}-d`, kind: 'drop', kg: Math.floor((st.kg * 0.8) / 2.5) * 2.5, reps: vals[vals.length - 1] + 2, done: true })
    if (Math.min(...vals) >= hi && Math.max(...rpes) <= 8.5 && ex.increment) state.set(ex.id, { kg: st.kg + ex.increment, reps: lo })
    else state.set(ex.id, { kg: st.kg, reps: Math.min(hi, st.reps + (r.chance(0.6) ? (ex.kind === 'duration' ? 3 : 1) : 0)) })
    return { id: `${id}-${ex.id}`, exerciseId: ex.id, sets, superset: item.superset }
  })
  const mins = r.int(52, 72)
  return {
    id,
    name: routine.name,
    routineId,
    start: start.toISOString(),
    end: addMinutes(start, mins).toISOString(),
    exercises,
    srpe: r.pick([7, 7, 8, 8, 9]),
    source: 'sample',
  }
}

// ---------- football ----------

const OPPONENTS_11 = ['Inter Ya Nan', 'Athletico Lethargic', 'Lokomotiv Lager', 'Borussia Teeth', 'Ajax Trays', 'Dynamo Kickers', 'Sporting Chance', 'Hertha Ankle']
const OPPONENTS_7 = ['Aston Villain', 'Real Sociable', 'Bayer Neverlusen', 'Tottenham Hotshots', 'Norwich Pity', 'Expected Toulouse']
const NOTES = [
  'Keeper rotation killed us second half.',
  'Left foot is finally coming along.',
  'Calf went tight after half an hour.',
  'Pitch was a swamp.',
  'Their number 9 was an absolute unit.',
  'Should have squared it for the third.',
  '',
  '',
  '',
]

const OWN_POINTS: [string, boolean, number][] = [
  ['Won every header', true, 0.3],
  ['Pressed well', true, 0.25],
  ['Found the pockets', true, 0.15],
  ['Lost my man at corners', false, 0.3],
  ['Gave the ball away cheaply', false, 0.2],
  ['Snatched at chances', false, 0.12],
]

function poisson(r: Rng, lambda: number) {
  const L = Math.exp(-lambda)
  let k = 0
  let p = 1
  do {
    k++
    p *= r()
  } while (p > L)
  return k - 1
}

function sampleMatch(a: Activity, analysis: FootballAnalysis, history: { match: Match; analysis?: FootballAnalysis }[]): Match {
  const r = rng(`match:${a.id}`)
  const format = (Number(a.kind) || 11) as Format
  const eleven = format === 11
  // 11s are tight; 7s on a small pitch are goal-fests
  const scoreFor = poisson(r, eleven ? 1.9 : 4.6)
  const scoreAgainst = poisson(r, eleven ? 1.5 : 4.2)
  let goals = 0
  let assists = 0
  for (let g = 0; g < scoreFor; g++) {
    if (r.chance(eleven ? 0.18 : 0.22)) goals++
    else if (r.chance(eleven ? 0.2 : 0.15)) assists++
  }
  const points: MatchPoint[] = []
  const pool: [MomentKey, number][] = [
    ['nutmeg', 0.25],
    ['lastDitch', 0.2],
    ['worldie', goals ? 0.18 : 0],
    ['bigSave', eleven ? 0.02 : 0.06],
    ['sitter', 0.22],
    ['error', 0.08],
    ['ownGoal', 0.03],
    ['lostHead', 0.06],
  ]
  for (const [k, p] of pool) if (r.chance(p)) points.push({ ...MOMENTS.find((x) => x.key === k)! })
  // and the things you'd write yourself, a few of them coming up again and again
  for (const [text, good, p] of OWN_POINTS) if (r.chance(p)) points.push({ text, good, big: r.chance(0.2) || undefined })
  const res = Math.sign(scoreFor - scoreAgainst)
  const feel = clamp(Math.round(5.5 + res * 0.8 + goals * 0.6 + assists * 0.3 + r.normal(0, 1)), 2, 10)
  const team = eleven ? 'Real Ale Madrid' : 'Ctrl Alt Defeat'
  const opponent = r.pick(eleven ? OPPONENTS_11 : OPPONENTS_7)
  // the sample player is a midfielder in the 11s and goes all over in the 7s
  const position = eleven ? 'MID' : 'ANY'
  const baseline = baselineFor(format, history)
  const { rating, breakdown } = rateMatch({ format, scoreFor, scoreAgainst, goals, assists, points, position, feel, analysis, baseline })
  const m: Match = {
    id: `m-${a.id}`,
    activityId: a.id,
    date: a.start,
    format,
    team,
    opponent,
    scoreFor,
    scoreAgainst,
    goals,
    assists,
    points,
    position,
    feel,
    notes: r.pick(NOTES) || undefined,
    rating,
    breakdown,
    createdAt: a.start,
  }
  return m
}

// ---------- assemble ----------

export interface SampleData {
  activities: Activity[]
  dailies: Daily[]
  matches: Match[]
  workouts: Workout[]
  body: BodyEntry[]
  analyses: Map<string, FootballAnalysis>
}

export function buildSample(now = new Date(), profile: Profile = SAMPLE_PROFILE): SampleData {
  const bounds = zoneBounds(profile)
  const first = addDays(startOfDay(now), -(DAYS - 1))
  const activities: Activity[] = []
  const workouts: Workout[] = []
  const liftState = new Map<string, LiftState>()
  const analyses = new Map<string, FootballAnalysis>()

  for (let i = 0; i < DAYS; i++) {
    const day = addDays(first, i)
    const iso = isoDay(day)
    for (const { slot, start } of daySlots(day)) {
      const id = `s-${iso}-${slot.key}`
      const sr = rng(id)
      const base: Activity = {
        id,
        source: 'sample',
        sport: slot.sport,
        kind: slot.kind,
        name: '',
        start: start.toISOString(),
        durationS: 0,
        zoneS: [0, 0, 0, 0, 0],
        load: 0,
        hasStream: false,
      }
      let a: Activity
      if (slot.sport === 'run') {
        const { stream, laps } = runStream(id, slot.kind, sampleRunDay(start))
        const run = summariseRun(stream)
        a = { ...summarise(base, stream, bounds), laps, name: RUN_NAMES[slot.kind], run: run && { ...run, ...sampleWeather(addMinutes(start, 30)) } }
      } else if (slot.sport === 'ride') {
        a = { ...summarise(base, rideStream(id, slot.kind), bounds), name: slot.kind === 'commute' ? 'Commute' : 'Endurance ride' }
      } else if (slot.sport === 'swim') {
        const { stream, laps, poolM } = swimStream(id)
        const s = summarise(base, stream, bounds)
        const swimLaps = laps.length
        const avgLen = mean(laps.map((l) => l.durationS))
        a = { ...s, laps, name: 'Pool swim', swim: { poolM, lengths: swimLaps, swolf: Math.round(avgLen + 17 + sr.normal(0, 0.6)), stroke: 'Freestyle' } }
      } else if (slot.sport === 'football') {
        const fmt = slot.format ?? 11
        const stream = footballStream(id, fmt, slot.mins ?? 60)
        const s = summarise(base, stream, bounds)
        const an = analyseFootball(stream)
        analyses.set(id, an)
        a = {
          ...s,
          distanceM: Math.round(an.distanceM),
          name: fmt === 11 ? 'Sunday league' : `${fmt}-a-side`,
          football: summaryOf(an),
        }
      } else {
        const w = simulateWorkout(`w-${iso}`, slot.routine!, start, liftState, sr)
        workouts.push(w)
        const durationS = (Date.parse(w.end!) - Date.parse(w.start)) / 1000
        const avgHr = sr.int(104, 118)
        a = {
          ...base,
          name: w.name,
          durationS,
          avgHr,
          maxHr: avgHr + sr.int(30, 45),
          zoneS: zoneSecondsFromAvg(avgHr, durationS, bounds),
          load: srpeLoad(durationS / 60, w.srpe ?? 7),
          workoutId: w.id,
          lift: liftSummary(w),
          calories: Math.round((durationS / 60) * 6.5),
        }
      }
      if (Date.parse(a.start) + a.durationS * 1000 <= now.getTime()) activities.push(a)
      else if (slot.sport === 'strength') workouts.pop()
    }
  }
  activities.sort((a, b) => b.start.localeCompare(a.start))

  // Football: rate every game except the latest, which is left for you to log.
  const games = activities.filter((a) => a.sport === 'football').sort((a, b) => a.start.localeCompare(b.start))
  const history: { match: Match; analysis?: FootballAnalysis }[] = []
  const matches: Match[] = []
  for (const g of games.slice(0, -1)) {
    const m = sampleMatch(g, analyses.get(g.id)!, history)
    history.push({ match: m, analysis: analyses.get(g.id) })
    matches.push(m)
  }

  return { activities, dailies: buildDailies(first, activities), matches, workouts, body: buildBody(first, now), analyses }
}

function buildDailies(first: Date, activities: Activity[]): Daily[] {
  const loadByDay = new Map<string, number>()
  const lateGame = new Set<string>()
  for (const a of activities) {
    const d = isoDay(new Date(a.start))
    loadByDay.set(d, (loadByDay.get(d) ?? 0) + a.load)
    if (a.sport === 'football' && new Date(a.start).getHours() >= 20) lateGame.add(d)
  }
  const out: Daily[] = []
  for (let i = 0; i < DAYS; i++) {
    const day = addDays(first, i)
    const iso = isoDay(day)
    const prev = isoDay(addDays(day, -1))
    const r = rng(`health:${iso}`)
    const pr = rng(`health:${prev}`)
    const dow = getDay(addDays(day, -1))
    const drinks = (dow === 5 || dow === 6) && pr.chance(0.35)
    const yLoad = loadByDay.get(prev) ?? 0
    const isToday = i === DAYS - 1
    let hrv = 62 * Math.exp(r.normal(0, 0.075)) - yLoad * 0.04 - (drinks ? 9 : 0)
    let sleepH = 7.35 + r.normal(0, 0.45) - (drinks ? 0.6 : 0) - (lateGame.has(prev) ? 0.45 : 0)
    if (isToday) {
      hrv = Math.max(hrv, 66)
      sleepH = Math.max(sleepH, 7.7)
    }
    hrv = clamp(hrv, 36, 95)
    const rhr = Math.round(clamp(49 - (hrv - 60) * 0.12 + r.normal(0, 1) + (drinks ? 3 : 0) - (isToday ? 1 : 0), 42, 62))
    const sleepS = Math.round(clamp(sleepH, 5, 9.4) * 3600)
    const sleepScore = Math.round(clamp(55 + (sleepH - 5.5) * 12 + r.normal(0, 4) - (drinks ? 8 : 0), 35, 97))
    out.push({
      date: iso,
      hrv: Math.round(hrv),
      rhr,
      sleepS,
      sleepScore,
      deepS: Math.round(sleepS * r.range(0.15, 0.21)),
      remS: Math.round(sleepS * r.range(0.19, 0.25)),
      awakeS: Math.round(sleepS * r.range(0.03, 0.07)),
      lightS: 0,
      bbHigh: Math.round(clamp(40 + (hrv - 50) * 1.1 + sleepH * 4 + r.normal(0, 4), 25, 100)),
      bbLow: Math.round(clamp(r.normal(18, 6), 5, 40)),
      bbCharged: Math.round(clamp(r.normal(55, 10), 20, 90)),
      // Garmin's baseline sits around the 62 ms this sample person averages
      hrvLow: 54,
      hrvHigh: 71,
      hrvStatus: hrv < 54 ? 'UNBALANCED' : 'BALANCED',
      // and it asks for more sleep after a big day
      sleepNeedS: Math.round((8 + (yLoad > 250 ? 0.4 : 0)) * 3600),
      stress: Math.round(clamp(r.normal(27, 5) + (drinks ? 6 : 0), 12, 60)),
      steps: Math.round(clamp(r.normal(9500, 2400), 3000, 22000)),
    })
    const d = out[out.length - 1]
    d.lightS = d.sleepS! - d.deepS! - d.remS! - d.awakeS!
  }
  return out
}

function buildBody(first: Date, now: Date): BodyEntry[] {
  const out: BodyEntry[] = []
  for (let i = 0; i < DAYS; i++) {
    const day = addDays(first, i)
    const r = rng(`body:${isoDay(day)}`)
    if (!r.chance(0.55) && i !== DAYS - 1) continue
    const t = i / DAYS
    const at = setMinutes(setHours(day, 7), r.int(0, 40))
    if (at.getTime() > now.getTime()) continue
    out.push({
      id: `b-${isoDay(day)}`,
      date: at.toISOString(),
      weightKg: round(77.9 - t * 1.4 + r.normal(0, 0.32), 1),
      bodyFat: round(15.6 - t * 1.0 + r.normal(0, 0.25), 1),
      ...(i % 14 === 3 ? { waistCm: round(82.5 - t * 1.6, 1), chestCm: round(100 + t * 0.6, 1), armCm: round(35.4 + t * 0.6, 1), thighCm: round(57.2 + t * 0.3, 1) } : {}),
      source: 'sample',
    })
  }
  return out
}
