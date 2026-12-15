// A stand-in for the Garmin Personal API: two and a half years of generated
// activities and health data behind the same paths, range limits and
// response shapes the real service uses, served through a fetch function.
// It answers for the weather service (Open-Meteo) and the map service
// (OpenStreetMap's Overpass API) too.

import { Encoder, Profile, type Encodable, type Mesg } from '@garmin/fitsdk'
import { zipSync } from 'fflate'
import { rng } from '../src/lib/rng'

const DAY = 86_400_000

/** the SDK types writeMesg loosely as Mesg, so typed message fields need a cast */
const put = (enc: Encoder, m: { mesgNum: number } & Record<string, unknown>) => enc.writeMesg(m as Encodable<Mesg>)
const iso = (t: number) => new Date(t).toISOString().slice(0, 10)

export interface FakeActivity {
  activityId: number
  activityName: string
  activityType: { typeKey: string }
  eventType?: { typeKey: string }
  startTimeGMT: string
  duration: number
  distance: number
  averageHR: number
  maxHR: number
  averageSpeed: number
  hrTimeInZone_1?: number
  hrTimeInZone_2?: number
  hrTimeInZone_3?: number
  hrTimeInZone_4?: number
  hrTimeInZone_5?: number
  activityTrainingLoad?: number
  aerobicTrainingEffect?: number
  anaerobicTrainingEffect?: number
  differenceBodyBattery?: number
}

export interface Fake {
  fetch: typeof fetch
  activities: FakeActivity[]
  calls: Record<string, number>
  /** answer the next n data requests with this status */
  failNext(status: number, n?: number): void
  /** answer every request under this path with 404, like an endpoint the key isn't allowed */
  breakPath(prefix: string): void
  /** answer requests under this path only after ms (0 to stop), giving up when the caller's signal does */
  slowPath(prefix: string, ms: number): void
  addActivity(a: Partial<FakeActivity> & { activityName: string; typeKey: string; daysAgo: number }): void
  now: Date
}

const gmt = (t: number) => new Date(t).toISOString().slice(0, 19).replace('T', ' ')

function jwt(exp: number) {
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url')
  return `${b64({ alg: 'none' })}.${b64({ exp })}.sig`
}

/**
 * A FIT file for a 5-a-side game: jogging with three clear sprints a half and a five-minute half time. Paused,
 * the watch's timer stops for half time and it keeps no samples, as a Garmin does; otherwise it records you
 * standing about.
 */
export function footballFit(start: Date, sprintsPerHalf = 3, paused = true): Uint8Array {
  const r = rng(start.getTime())
  const enc = new Encoder()
  put(enc, { mesgNum: Profile.MesgNum.FILE_ID, type: 'activity', manufacturer: 'garmin', product: 1, timeCreated: start, serialNumber: 1 })
  let dist = 0
  const base = { lat: 51.5, lon: -0.12 }
  const half = 25 * 60
  const t0 = start.getTime()
  const timer = (s: number, eventType: 'start' | 'stopAll') =>
    put(enc, { mesgNum: Profile.MesgNum.EVENT, timestamp: new Date(t0 + s * 1000), event: 'timer', eventType, timerTrigger: 'manual', eventGroup: 0 })
  timer(0, 'start')
  // records every second, and at half time either none (paused) or standing about
  for (let s = 0; s < half * 2 + 300; s++) {
    const resting = s >= half && s < half + 300
    if (resting && paused) {
      if (s === half) timer(s, 'stopAll')
      if (s === half + 299) timer(s + 1, 'start')
      continue
    }
    const inHalf = s < half ? s : s - half - 300
    const sprint = !resting && Array.from({ length: sprintsPerHalf }, (_, i) => 240 + i * 420).some((k) => inHalf >= k && inHalf < k + 4)
    const v = resting ? 0.1 + r() * 0.2 : sprint ? 6.4 : 1.6 + r() * 1.2
    dist += v
    put(enc, {
      mesgNum: Profile.MesgNum.RECORD,
      timestamp: new Date(t0 + s * 1000),
      heartRate: Math.round(resting ? 105 + r() * 6 : sprint ? 182 : 150 + r() * 12),
      distance: dist,
      enhancedSpeed: v,
      positionLat: Math.round(((base.lat + Math.sin(s / 60) * 0.0002) * 2 ** 31) / 180),
      positionLong: Math.round(((base.lon + Math.cos(s / 45) * 0.0003) * 2 ** 31) / 180),
      enhancedAltitude: 20,
    })
  }
  timer(half * 2 + 300, 'stopAll')
  put(enc, {
    mesgNum: Profile.MesgNum.LAP,
    timestamp: new Date(t0 + (half * 2 + 300) * 1000),
    startTime: start,
    totalElapsedTime: half * 2 + 300,
    totalTimerTime: half * 2,
    totalDistance: dist,
    avgHeartRate: 155,
  })
  put(enc, {
    mesgNum: Profile.MesgNum.SESSION,
    timestamp: new Date(t0 + (half * 2 + 300) * 1000),
    startTime: start,
    sport: 'soccer',
    totalTimerTime: half * 2,
    totalDistance: dist,
  })
  return enc.close()
}

// ---- by the sea: with `seaside`, the runs of the last two weeks and of one week in eight before that go along a made-up
// seafront instead of round the loop in London, a week by the sea, and the map service answers with a made-up coast for
// it, so the run map's coastline close in can be seen on the fake

/** where the seafront is measured from, and metres a degree there */
const SEA = { lat: 50.818, lon: -0.14 }
const SEA_KX = 111_320 * Math.cos((SEA.lat * Math.PI) / 180)
const SEA_KY = 110_540
/** the shore through a few points (metres east, metres north), about where the coast there is, so it agrees with the map's own coastline from further out */
const SHORE: [number, number][] = [
  [-28_900, -4200],
  [-16_200, -890],
  [-7750, 1330],
  [210, -220],
  [5640, -1990],
  [13_400, -4200],
  [16_900, -5300],
  [27_500, -9170],
  [29_600, -6400],
  [43_000, 2440],
  [50_800, 4100],
]
/** the shore's line, smooth between those points: metres north at x metres east */
function shoreAt(x: number): number {
  const P = SHORE
  let k = 0
  while (k < P.length - 2 && x > P[k + 1][0]) k++
  const slope = (i: number) => {
    const [a, b] = [P[Math.max(i - 1, 0)], P[Math.min(i + 1, P.length - 1)]]
    return (b[1] - a[1]) / (b[0] - a[0])
  }
  const h = P[k + 1][0] - P[k][0]
  const t = (x - P[k][0]) / h
  return (2 * t ** 3 - 3 * t ** 2 + 1) * P[k][1] + (t ** 3 - 2 * t ** 2 + t) * slope(k) * h + (-2 * t ** 3 + 3 * t ** 2) * P[k + 1][1] + (t ** 3 - t ** 2) * slope(k + 1) * h
}
/** the small turns a real coast has, on top of that */
const wiggle = (x: number) => 18 * Math.sin(x / 420 + 0.7) + 9 * Math.sin(x / 163 + 2.1) + 4 * Math.sin(x / 57 + 4) + 1.5 * Math.sin(x / 19 + 1.3)
const seaLatLon = ([x, y]: [number, number]): [number, number] => [SEA.lat + y / SEA_KY, SEA.lon + x / SEA_KX]
/** where the seafront runs start, metres east */
const SEA_START = -1800
/** the promenade runs go along, metres north at x metres east: back from the shore, following its bigger bends */
const promenade = (x: number) => shoreAt(x) + 0.3 * wiggle(x) + 70

/** The made-up coast, west to east with the land on the left as OpenStreetMap draws a coastline, and a marina's breakwaters on the way. */
let coast: [number, number][] | undefined
function seaCoast(): [number, number][] {
  if (coast) return coast
  const r = rng('seaside')
  const shore = (x: number): [number, number] => [x, shoreAt(x) + wiggle(x)]
  // the marina, laid along the shore between a and b: u along it, v out to sea. Two breakwaters out from the shore, the
  // entrance between their ends, and the basin's quay along the shore
  const [a, b, w] = [-700, 250, 15]
  const [A, B] = [shore(a), shore(b)]
  const L = Math.hypot(B[0] - A[0], B[1] - A[1])
  const [tx, ty] = [(B[0] - A[0]) / L, (B[1] - A[1]) / L]
  const along = (u: number, v: number): [number, number] => [A[0] + (u / 950) * L * tx + v * ty, A[1] + (u / 950) * L * ty - v * tx]
  const marina: [number, number][] = [
    [0, 0],
    [0, 480],
    [700, 480],
    [700, 480 - w],
    [w, 480 - w],
    [w, 0],
    [950 - w, 0],
    [950 - w, 400 - w],
    [800, 400 - w],
    [800, 400],
    [950, 400],
    [950, 0],
  ]
  const pts: [number, number][] = []
  for (let x = SHORE[0][0]; x <= SHORE[SHORE.length - 1][0]; x += 12) {
    if (x < a || x > b) pts.push([x, shoreAt(x) + wiggle(x) + (r() - 0.5) * 4])
    else if (pts[pts.length - 1][0] < a) pts.push(...marina.map(([u, v]) => along(u, v)))
  }
  return (coast = pts.map(seaLatLon))
}

/**
 * Where a seafront run is when it's gone `dist` of about `total` metres: along the promenade and back, two days in
 * three east and the third west, some coming back on a road further in, and each a few metres to one side or the other.
 */
function seafront(dist: number, total: number, day: number): [number, number] {
  const back = dist > total / 2
  const x = SEA_START + (day % 3 ? 1 : -1) * (back ? total - dist : dist)
  return seaLatLon([x, promenade(x) + ((day % 5) - 2) * 3 + (back && day % 2 ? 160 : 0) + 2 * Math.sin(dist / 37)])
}

/** A FIT file for a steady run or ride with laps every kilometre (run) or 5 km (ride); a run by the sea goes along the seafront. */
export function enduranceFit(start: Date, sport: 'run' | 'ride', durationS: number, seaside = false): Uint8Array {
  const r = rng(start.getTime() + 1)
  const enc = new Encoder()
  put(enc, { mesgNum: Profile.MesgNum.FILE_ID, type: 'activity', manufacturer: 'garmin', product: 1, timeCreated: start, serialNumber: 1 })
  const t0 = start.getTime()
  const lapM = sport === 'run' ? 1000 : 5000
  const base = sport === 'run' ? 3.1 : 7.5
  let dist = 0
  let lapStart = 0
  let lapDist = 0
  let hrSum = 0
  let hrN = 0
  let hrNow = 95
  for (let s = 0; s < durationS; s++) {
    const v = base + Math.sin(s / 240) * 0.25 + (r() - 0.5) * 0.3
    // a run's heart rate follows its pace, the climbs and time on feet; a ride's just wanders
    const grade = ((12 / 400) * Math.cos(s / 400)) / v
    const target = sport === 'run' ? 62 + 26 * v * (1 + 3.5 * Math.max(grade, 0)) + 0.05 * (s / 60) : 120 + Math.min(30, s / 30) + Math.sin(s / 300) * 6
    hrNow += (target - hrNow) / 25
    const hr = Math.round(hrNow + (r() - 0.5) * 2)
    dist += v
    lapDist += v
    hrSum += hr
    hrN++
    // "smart recording": a sample every few seconds, as most watches store them
    if (s % 3 === 0)
      put(enc, {
        mesgNum: Profile.MesgNum.RECORD,
        timestamp: new Date(t0 + s * 1000),
        heartRate: hr,
        distance: dist,
        enhancedSpeed: v,
        enhancedAltitude: 30 + Math.sin(s / 400) * 12,
        // round a loop of about 1.1 km radius, as far round as the distance run, so the track and the distance agree;
        // by the sea, out along the promenade and back
        ...(() => {
          const [lat, lon] =
            sport === 'run' && seaside ? seafront(dist, base * durationS, Math.floor(t0 / DAY)) : [51.5 + Math.sin(dist / 1107) * 0.01, -0.12 + Math.cos(dist / 1107) * 0.016]
          return { positionLat: Math.round((lat * 2 ** 31) / 180), positionLong: Math.round((lon * 2 ** 31) / 180) }
        })(),
        ...(sport === 'ride' ? { power: Math.round(170 + Math.sin(s / 200) * 40 + (r() - 0.5) * 30), cadence: 85 } : { cadence: 84 }),
      })
    if (lapDist >= lapM || s === durationS - 1) {
      put(enc, {
        mesgNum: Profile.MesgNum.LAP,
        timestamp: new Date(t0 + s * 1000),
        startTime: new Date(t0 + lapStart * 1000),
        totalElapsedTime: s - lapStart + 1,
        totalTimerTime: s - lapStart + 1,
        totalDistance: lapDist,
        avgHeartRate: Math.round(hrSum / hrN),
        enhancedAvgSpeed: lapDist / (s - lapStart + 1),
      })
      lapStart = s + 1
      lapDist = 0
      hrSum = 0
      hrN = 0
    }
  }
  return enc.close()
}

/** FIT files are slow to encode and every test builds the same history, so they're shared */
const fits = new Map<string, Uint8Array>()

export function fakeGarmin(opts: { now?: Date; years?: number; seaside?: boolean } = {}): Fake {
  const now = opts.now ?? new Date('2026-10-24T09:00:00Z')
  const days = Math.round((opts.years ?? 2.5) * 365)
  const r = rng('fake-garmin')
  const activities: FakeActivity[] = []
  let id = 9_000_000_000
  const plan = [
    { dow: 1, typeKey: 'running', name: 'Easy run', mins: 45 },
    { dow: 2, typeKey: 'soccer', name: '5-a-side', mins: 55 },
    { dow: 3, typeKey: 'strength_training', name: 'Strength', mins: 60 },
    { dow: 4, typeKey: 'road_biking', name: 'Commute', mins: 30 },
    { dow: 6, typeKey: 'lap_swimming', name: 'Pool swim', mins: 40 },
    { dow: 0, typeKey: 'running', name: 'Long run', mins: 95 },
  ]
  for (let d = days; d >= 1; d--) {
    const t = now.getTime() - d * DAY
    const p = plan.find((x) => x.dow === new Date(t).getUTCDay())
    if (!p || r() < 0.15) continue
    const start = new Date(Math.floor(t / DAY) * DAY + 18 * 3600_000)
    const duration = p.mins * 60
    const speed = p.typeKey === 'running' ? 3 : p.typeKey === 'road_biking' ? 7 : p.typeKey === 'lap_swimming' ? 0.8 : p.typeKey === 'soccer' ? 1.9 : 0
    activities.push({
      activityId: ++id,
      activityName: p.name,
      activityType: { typeKey: p.typeKey },
      startTimeGMT: gmt(start.getTime()),
      duration,
      distance: Math.round(speed * duration),
      averageHR: 140,
      maxHR: 178,
      averageSpeed: speed,
      ...(p.typeKey === 'running' ? { hrTimeInZone_1: 60, hrTimeInZone_2: duration - 600, hrTimeInZone_3: 400, hrTimeInZone_4: 140, hrTimeInZone_5: 0 } : {}),
      // Garmin's own view: the long run counts for much more than the rest
      ...(p.mins >= 90
        ? { activityTrainingLoad: 260, aerobicTrainingEffect: 4.3, anaerobicTrainingEffect: 0.6 }
        : { activityTrainingLoad: 85, aerobicTrainingEffect: 2.8, anaerobicTrainingEffect: 1.2 }),
      differenceBodyBattery: -Math.round(p.mins / 4),
    })
  }
  // a long run over a year ago was a race: sync reads races whenever they were, for their best times
  const raced = activities.findLast((a) => a.activityName === 'Long run' && now.getTime() - Date.parse(`${a.startTimeGMT.replace(' ', 'T')}Z`) > 400 * DAY)
  if (raced) Object.assign(raced, { activityName: 'City race', eventType: { typeKey: 'race' } })
  activities.reverse() // newest first, like the real search

  const calls: Record<string, number> = {}
  let failing: { status: number; left: number } | null = null
  const broken: string[] = []
  const slow = new Map<string, number>()
  const wait = (ms: number, signal?: AbortSignal | null) =>
    new Promise<void>((resolve, reject) => {
      const t = setTimeout(resolve, ms)
      signal?.addEventListener('abort', () => (clearTimeout(t), reject(signal.reason)), { once: true })
    })
  const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
  const bad = (status: number, why = '') => new Response(why, { status })
  const span = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY) + 1
  const datesIn = (a: string, b: string) => Array.from({ length: span(a, b) }, (_, i) => iso(Date.parse(a) + i * DAY))

  const handler = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
    const path = url.pathname
    const q = url.searchParams
    const key = path.replace(/\/\d[\d-]*/g, '/:x')
    calls[key] = (calls[key] ?? 0) + 1

    if (path === '/personalapitoken-service/personal-api/personal-api-key/token') {
      if (init?.method !== 'POST' || !String(new Headers(init?.headers).get('authorization')).startsWith('ApiKey ')) return bad(401)
      // tokens live in real time: the client checks them against the clock, not the simulated date
      return new Response(jwt(Math.floor(Date.now() / 1000) + 86_400))
    }
    // OpenStreetMap's Overpass API, for the run map's coastlines and borders: the ways in the box the query asks about,
    // which is the made-up coast by the sea and nothing anywhere else
    if (path === '/api/interpreter') {
      if (broken.some((b) => path.startsWith(b))) return bad(504, 'The server is probably too busy to handle your request.')
      for (const [prefix, ms] of slow) if (ms && path.startsWith(prefix)) await wait(ms, init?.signal)
      const query = new URLSearchParams(String(init?.body ?? '')).get('data') ?? ''
      const box = query
        .match(/\((-?[\d.]+),(-?[\d.]+),(-?[\d.]+),(-?[\d.]+)\)/)
        ?.slice(1)
        .map(Number)
      if (!box || !query.includes('out geom')) return bad(400)
      const [s, w, n, e] = box
      const pts = opts.seaside ? seaCoast() : []
      // OpenStreetMap keeps a coastline as ways of up to 2000 points; these are shorter, so a cell has several
      const ways: [number, number][][] = []
      for (let i = 0; i + 1 < pts.length; i += 499) ways.push(pts.slice(i, i + 500))
      return ok({
        version: 0.6,
        generator: 'fake Overpass',
        elements: ways
          .filter((way) => way.some(([lat, lon]) => lat >= s && lat <= n && lon >= w && lon <= e))
          .map((way, i) => ({ type: 'way', id: 4_000_000 + i, tags: { natural: 'coastline' }, geometry: way.map(([lat, lon]) => ({ lat, lon })) })),
      })
    }
    // Open-Meteo, for run weather: a mild seasonal climate, hour by hour
    if (path === '/v1/archive' || path === '/v1/forecast') {
      const days = datesIn(q.get('start_date')!, q.get('end_date')!)
      const time = days.flatMap((d) => Array.from({ length: 24 }, (_, h) => `${d}T${String(h).padStart(2, '0')}:00`))
      const temperature_2m = time.map((t) => {
        const ms = Date.parse(`${t}Z`)
        const season = 11 + 7 * Math.sin((2 * Math.PI * (ms / DAY - 105)) / 365.25)
        return Math.round((season + 3.5 * Math.sin((2 * Math.PI * (new Date(ms).getUTCHours() - 9)) / 24)) * 10) / 10
      })
      return ok({
        latitude: Number(q.get('latitude')),
        longitude: Number(q.get('longitude')),
        hourly: { time, temperature_2m, dew_point_2m: temperature_2m.map((x) => Math.round((x - 4) * 10) / 10) },
      })
    }
    if (!String(new Headers(init?.headers).get('authorization')).startsWith('Bearer ')) return bad(401)
    if (broken.some((b) => path.startsWith(b))) return bad(404)
    for (const [prefix, ms] of slow) if (ms && path.startsWith(prefix)) await wait(ms, init?.signal)
    if (failing && failing.left > 0) {
      failing.left--
      return bad(failing.status, 'nope')
    }

    if (path === '/activitylist-service/activities/search/activities') {
      const start = Number(q.get('start') ?? 0)
      const limit = Number(q.get('limit') ?? 20)
      if (limit > 60) return bad(500)
      return ok(activities.slice(start, start + limit))
    }
    if (path === '/usersummary-service/v2/dailysummaries') {
      const a = q.get('startDate')!
      const b = q.get('endDate')!
      if (span(a, b) > 180) return bad(400)
      // the v2 shape a real account answers with: readings nested, and no sleep
      return ok({
        data: datesIn(a, b).map((d) => ({
          calendarDate: d,
          heartRate: { minValue: 44, maxValue: 171, restingValue: 46 + ((Date.parse(d) / DAY) % 5) },
          movement: { steps: { goal: 10_000, value: 9000, distanceInMeters: 7100 } },
          stress: { avgLevel: d.endsWith('5') ? -1 : 28, maxLevel: 92, qualifier: 'balanced' },
          bodyBattery: { minValue: 20, maxValue: 80, chargedValue: 55, drainedValue: 60 },
        })),
      })
    }
    let m = path.match(/^\/hrv-service\/hrv\/daily\/(\d{4}-\d\d-\d\d)\/(\d{4}-\d\d-\d\d)$/)
    if (m) {
      if (span(m[1], m[2]) > 180) return bad(400)
      return ok({
        hrvSummaries: datesIn(m[1], m[2]).map((d) => ({
          calendarDate: d,
          lastNightAvg: 60 + ((Date.parse(d) / DAY) % 9),
          weeklyAvg: 63,
          baseline: { lowUpper: 52, balancedLow: 55, balancedUpper: 70, markerValue: 0.4 },
          status: 'BALANCED',
        })),
      })
    }
    if (path === '/sleep-service/sleep/dailySleepSummariesByDate') {
      const a = q.get('startDate')!
      const b = q.get('endDate')!
      if (span(a, b) > 28) return bad(400)
      return ok(
        // a flat list, like a real account answers, with the sleep need in minutes
        datesIn(a, b).map((d) => ({
          calendarDate: d,
          sleepTimeSeconds: 27_000,
          deepSleepSeconds: 5400,
          lightSleepSeconds: 14_400,
          remSleepSeconds: 6300,
          awakeSleepSeconds: 900,
          sleepScores: { overall: { value: 82, qualifierKey: 'GOOD' } },
          sleepNeed: { baseline: 480, actual: 490, feedback: 'INCREASED' },
        })),
      )
    }
    m = path.match(/^\/weight-service\/weight\/range\/(\d{4}-\d\d-\d\d)\/(\d{4}-\d\d-\d\d)$/)
    if (m) {
      if (span(m[1], m[2]) > 365) return bad(400)
      const weighIns = datesIn(m[1], m[2]).filter((d) => new Date(d).getUTCDay() === 1)
      return ok({
        dailyWeightSummaries: weighIns.map((d) => ({
          summaryDate: d,
          allWeightMetrics: [{ samplePk: Date.parse(d), date: Date.parse(d) + 7 * 3600_000, calendarDate: d, weight: 78_400, bodyFat: 14.2 }],
        })),
      })
    }
    if (path === '/biometric-service/heartRateZones/v2')
      return ok([
        {
          sport: 'DEFAULT',
          trainingMethod: 'LACTATE_THRESHOLD',
          maxHeartRateUsed: 189,
          restingHeartRateUsed: 47,
          zone1Floor: 101,
          zone2Floor: 128,
          zone3Floor: 145,
          zone4Floor: 159,
          zone5Floor: 171,
        },
        {
          sport: 'RUNNING',
          trainingMethod: 'LACTATE_THRESHOLD',
          maxHeartRateUsed: 189,
          restingHeartRateUsed: 47,
          zone1Floor: 103,
          zone2Floor: 130,
          zone3Floor: 147,
          zone4Floor: 161,
          zone5Floor: 172,
        },
      ])
    // one activity's detail: runs come back with the RPE (×10) and feel you'd enter on the watch, games without
    m = path.match(/^\/activity-service\/activity\/(\d+)$/)
    if (m) {
      const a = activities.find((x) => x.activityId === Number(m![1]))
      if (!a) return bad(404)
      const run = a.activityType.typeKey === 'running'
      return ok({
        activityId: a.activityId,
        summaryDTO: { trainingEffect: a.aerobicTrainingEffect, activityTrainingLoad: a.activityTrainingLoad, ...(run ? { directWorkoutRpe: 60, directWorkoutFeel: 75 } : {}) },
      })
    }
    m = path.match(/^\/download-service\/files\/activity\/(\d+)$/)
    if (m) {
      const a = activities.find((x) => x.activityId === Number(m![1]))
      if (!a) return bad(404)
      const k = a.activityType.typeKey
      const start = new Date(`${a.startTimeGMT.replace(' ', 'T')}Z`)
      const bySea = !!opts.seaside && (now.getTime() - start.getTime() < 14 * DAY || Math.floor(start.getTime() / (7 * DAY)) % 8 === 0)
      const key = `${a.activityId}|${k}|${a.startTimeGMT}|${a.duration}|${bySea}`
      if (!fits.has(key)) {
        const fit = k === 'running' ? enduranceFit(start, 'run', a.duration, bySea) : k === 'road_biking' ? enduranceFit(start, 'ride', a.duration) : footballFit(start)
        fits.set(key, zipSync({ [`${a.activityId}_ACTIVITY.fit`]: fit }))
      }
      return new Response(fits.get(key)!.slice())
    }
    return bad(404)
  }

  return {
    fetch: handler as typeof fetch,
    activities,
    calls,
    now,
    failNext(status, n = 1) {
      failing = { status, left: n }
    },
    breakPath(prefix) {
      broken.push(prefix)
    },
    slowPath(prefix, ms) {
      slow.set(prefix, ms)
    },
    addActivity(a) {
      const start = now.getTime() - a.daysAgo * DAY
      activities.unshift({
        activityId: 9_100_000_000 + activities.length,
        activityName: a.activityName,
        activityType: { typeKey: a.typeKey },
        startTimeGMT: gmt(start),
        duration: a.duration ?? 3300,
        distance: a.distance ?? 6000,
        averageHR: 150,
        maxHR: 184,
        averageSpeed: 1.8,
      })
    },
  }
}
