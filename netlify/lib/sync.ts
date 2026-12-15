// One sync step: a bounded slice of work that leaves the store consistent, so the
// phone can call it in a loop and the morning job can pick up where it stopped.
//
// Each step, in order, while time is left:
//   1. recent: newest activities, health data since the last pass (two weeks at
//      least), weight. Skipped if it ran in the last 10 minutes, unless forced,
//      so opening the app often doesn't mean calling Garmin often.
//   2. runs and football games waiting for their FIT file: a run's minute-by-
//      minute pace, heart rate and grade for the running analysis; a game's
//      sprints and top speed. Summaries made before they last gained something
//      are brought up to date from the stream stored then, with no download.
//   3. the weather for runs that have just been read (best effort, never blocks)
//      and OpenStreetMap's coastlines and borders round where the runs went, a cell
//      at a time, each once, for the run map close in (best effort, never blocks)
//   4. activity history, 50 at a time, back HISTORY_DAYS
//   5. health history, 180 days at a time, back HISTORY_DAYS

import type { BodyEntry, Daily, GarminActivity, Stream } from '../../src/data/types'
import { cellsOf } from '../../src/lib/coast'
import { FOOTBALL_SUMMARY } from '../../src/lib/football'
import { RUN_SUMMARY, summariseRun, summaryExtras } from '../../src/lib/running'
import { COAST_LINES, fetchCoast, type StoredCoast } from './coast'
import { fitFromDownload, footballSummary, streamFromFit } from './fit'
import { GarminError, OutOfTime, type Garmin } from './garmin'
import type { KV } from './kv'
import { detailOf, foldHrv, foldSleep, foldSummaries, foldWeight, hrProfile, list, mapActivity, shape, type Obj } from './mapping'
import { weatherFor } from './weather'

export const HISTORY_DAYS = 730
/** runs this recent get read for the running analysis: a year is plenty, and it spares Garmin a download per older run. Races are read whenever they were, for their best times */
export const RUN_DAYS = 365
const RECENT_DAYS = 14
/** sleep stages only matter for recent months; older nights keep the duration from the daily summary */
const SLEEP_DAYS = 120
const PAGE = 50
const DAILY_CHUNK = 180
const SLEEP_CHUNK = 28
const RECENT_EVERY_MS = 10 * 60_000
const LOCK_MS = 55_000
/** a request started inside the budget may run this much longer, and no more */
const GRACE_MS = 4_000
/** be gentle with Garmin: no more requests than this per step */
const MAX_CALLS = 30

const SEARCH = '/activitylist-service/activities/search/activities'
/** bump when the health mapping changes, and the next step reads the health history again (about ten calls) */
const HEALTH_MAPPING = 3
/** bump when the activity mapping changes, and the next steps read the activity list again (no FIT files) */
const ACTIVITY_MAPPING = 2
/** runs and games this recent get their detail read once, for the RPE and feel you enter on the watch */
const DETAIL_DAYS = 30
/** cells of OpenStreetMap's lines fetched in one step at most, one after another */
const COAST_CELLS = 4
/** a failing outside service (the weather, the map) is left alone this long */
const RETRY_MS = 30 * 60_000

export interface SyncState {
  v: 1
  /** the last time everything was caught up */
  lastSync?: string
  /** the last time the newest activities and days were fetched */
  recentAt?: string
  /** the last time any stored data changed, so the phone only downloads it again when it has */
  dataAt?: string
  activityOffset: number
  activitiesDone: boolean
  /** health backfill: the next chunk ends the day before this */
  dailiesBefore?: string
  dailiesDone: boolean
  /** runs and football games waiting for their FIT file */
  pending: string[]
  /** runs waiting for their weather */
  weather?: string[]
  /** the weather service failed: leave it alone until then */
  weatherRetryAt?: string
  /** the cells of OpenStreetMap's coastlines and borders stored so far (coast/<cell>), and the COAST_LINES they were made with */
  coast?: { v: number; cells: string[] }
  /** the map service failed: leave it alone until then */
  coastRetryAt?: string
  /** runs stored before the running analysis existed have been queued for it */
  runsQueued?: boolean
  /** races older than RUN_DAYS have been queued for their summary */
  racesQueued?: boolean
  /** the HEALTH_MAPPING the stored days were read with; missing means the first one */
  healthMapping?: number
  /** the ACTIVITY_MAPPING the stored activities were read with; missing means the first one */
  activityMapping?: number
  /** recent runs and games waiting for their detail (watch RPE and feel) */
  details?: string[]
  profile?: { hrMax?: number; hrRest?: number; zones?: number[]; at: string }
  error?: { at: string; message: string }
  /** endpoints that failed on the last pass, by name */
  warnings?: Record<string, string>
}

export interface Data {
  activities: Record<string, GarminActivity>
  dailies: Record<string, Daily>
  body: Record<string, BodyEntry>
}

export interface StepResult {
  done: boolean
  added: number
  total: number
  message: string
  /** Garmin rate-limited us: stop calling until later */
  paused?: boolean
  /** another step is running (the morning job, or a second phone): try again shortly */
  busy?: boolean
  dataAt?: string
}

export const freshState = (): SyncState => ({ v: 1, activityOffset: 0, activitiesDone: false, dailiesDone: false, pending: [] })

const dayOf = (d: Date) => d.toISOString().slice(0, 10)
const addDays = (iso: string, n: number) => dayOf(new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000))
const monthYear = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' })

export async function loadAll(kv: KV): Promise<{ state: SyncState; data: Data }> {
  const [state, activities, dailies, body] = await Promise.all([
    kv.get<SyncState>('state'),
    kv.get<Data['activities']>('activities'),
    kv.get<Data['dailies']>('dailies'),
    kv.get<Data['body']>('body'),
  ])
  return { state: { ...freshState(), ...state }, data: { activities: activities ?? {}, dailies: dailies ?? {}, body: body ?? {} } }
}

export function isCaughtUp(s: SyncState) {
  return s.activitiesDone && s.dailiesDone && s.pending.length === 0 && !s.details?.length
}

/** A summary made before it last gained something (FOOTBALL_SUMMARY, RUN_SUMMARY). */
const outdated = (a: GarminActivity) =>
  (a.sport === 'football' && !!a.football && (a.football.v ?? 1) < FOOTBALL_SUMMARY) || (a.sport === 'run' && !!a.run && (a.run.v ?? 1) < RUN_SUMMARY)

/** The summary brought up to date from the stored stream; with none to hand, the old numbers stay and aren't asked about again. */
function updated(a: GarminActivity, stream: Stream | null): GarminActivity {
  if (a.sport === 'football') return { ...a, football: (stream && footballSummary(stream)) || { ...a.football!, v: FOOTBALL_SUMMARY } }
  // a run keeps its numbers and its weather, and gains what's new: the outline ghosts are matched by, its best times
  return { ...a, run: { ...a.run!, ...(stream ? summaryExtras(stream, a.run!.at) : {}), v: RUN_SUMMARY } }
}

async function lock(kv: KV, owner: string): Promise<boolean> {
  const claim = { owner, until: Date.now() + LOCK_MS }
  if (await kv.set('lock', claim, { onlyIfNew: true })) return true
  const held = await kv.getTagged<{ owner: string; until: number }>('lock')
  if (!held) return kv.set('lock', claim, { onlyIfNew: true })
  if (held.data.until > Date.now()) return false
  return kv.set('lock', claim, { onlyIfMatch: held.etag })
}

async function unlock(kv: KV, owner: string) {
  const held = await kv.get<{ owner: string }>('lock')
  if (held?.owner === owner) await kv.del('lock')
}

export interface StepOptions {
  kv: KV
  api: Garmin
  /** stop starting new work after this long */
  budgetMs: number
  /** no Garmin request runs past this long, so the step always has time to save (default: budget + 4 s) */
  deadlineMs?: number
  /** fetch the newest data even if that ran a minute ago (Sync now, the morning job) */
  forceRecent?: boolean
  /** how far back the history goes (default HISTORY_DAYS); shorter when trying a real account locally */
  historyDays?: number
  now?: Date
  /** for the weather and map services; Garmin goes through `api` */
  fetch?: typeof fetch
  /** how a full map server is waited for before it's asked again (tests pass one that doesn't wait) */
  wait?: (ms: number) => Promise<void>
}

export async function runStep(opts: StepOptions): Promise<StepResult> {
  const t0 = Date.now()
  const owner = Math.random().toString(36).slice(2)
  if (!(await lock(opts.kv, owner))) {
    const { state, data } = await loadAll(opts.kv)
    return { done: false, added: 0, total: Object.keys(data.activities).length, message: 'Another sync is running…', busy: true, dataAt: state.dataAt }
  }
  const before = opts.api.deadline
  opts.api.deadline = t0 + (opts.deadlineMs ?? opts.budgetMs + GRACE_MS)
  try {
    return await step(opts, t0)
  } finally {
    opts.api.deadline = before
    await unlock(opts.kv, owner)
  }
}

async function step({ kv, api, budgetMs, forceRecent = false, historyDays = HISTORY_DAYS, now = new Date(), fetch: outside, wait }: StepOptions, t0: number): Promise<StepResult> {
  const calls0 = api.calls
  const time = () => budgetMs - (Date.now() - t0)
  const left = () => (api.calls - calls0 >= MAX_CALLS ? 0 : time())
  const { state, data } = await loadAll(kv)
  const firstEver = Object.keys(data.activities).length === 0 && state.activityOffset === 0
  const dirty = { activities: false, dailies: false, body: false }
  const shapes: Record<string, unknown> = {}
  // a warning stays until that endpoint answers again
  const warnings: Record<string, string> = { ...state.warnings }
  const today = dayOf(now)
  const cutoff = addDays(today, -historyDays)
  const runCutoff = now.getTime() - Math.min(RUN_DAYS, historyDays) * 86_400_000
  let added = 0
  let oldestSeen: string | undefined
  const wantsFit = (a: GarminActivity) =>
    a.hasStream &&
    ((a.sport === 'football' && !a.football) || (a.sport === 'run' && !a.run && (Date.parse(a.start) >= runCutoff || a.kind === 'race'))) &&
    !state.pending.includes(a.id)
  const detailCutoff = now.getTime() - DETAIL_DAYS * 86_400_000
  const wantsDetail = (a: GarminActivity) =>
    a.hasStream && (a.sport === 'run' || a.sport === 'football') && !a.detailRead && Date.parse(a.start) >= detailCutoff && !state.details?.includes(a.id)
  if (!state.runsQueued) {
    for (const a of Object.values(data.activities).sort((x, y) => y.start.localeCompare(x.start))) if (a.sport === 'run' && wantsFit(a)) state.pending.push(a.id)
    state.runsQueued = true
  }
  if (!state.racesQueued) {
    // races are read whenever they were, for their best times: before 15 Dec only the last year's were
    for (const a of Object.values(data.activities)) if (a.sport === 'run' && a.kind === 'race' && wantsFit(a)) state.pending.push(a.id)
    state.racesQueued = true
  }
  if ((state.healthMapping ?? 1) < HEALTH_MAPPING) {
    // the days were read by an older mapping that missed fields: read them again
    state.recentAt = undefined
    state.dailiesBefore = undefined
    state.dailiesDone = false
    state.healthMapping = HEALTH_MAPPING
  }
  if ((state.activityMapping ?? 1) < ACTIVITY_MAPPING) {
    // the activities were read by an older mapping: page through the list again, and refresh the zones
    state.recentAt = undefined
    state.activityOffset = 0
    state.activitiesDone = false
    state.profile = undefined
    state.activityMapping = ACTIVITY_MAPPING
  }

  /** a failing endpoint is noted and skipped; rate limits and auth problems stop the step */
  const get = async (label: string, path: string, query?: Record<string, string | number>) => {
    try {
      const res = await api.get(path, query)
      shapes[label] ??= shape(res, 4)
      delete warnings[label]
      return res
    } catch (e) {
      if (!(e instanceof GarminError) || e.status === 429 || e.status === 401 || e.status === 403) throw e
      warnings[label] = e.message
      return null
    }
  }

  const addActivities = (items: Obj[]) => {
    let fresh = 0
    for (const g of items) {
      const a = mapActivity(g)
      if (!a) continue
      const prev = data.activities[a.id]
      if (!prev) fresh++
      // the football and run numbers came from the FIT file and the RPE from the detail, none of which the list carries
      const garmin = a.garmin || prev?.garmin ? { ...prev?.garmin, ...a.garmin } : undefined
      data.activities[a.id] = { ...a, football: prev?.football, run: prev?.run, detailRead: prev?.detailRead, garmin }
      if (wantsFit(data.activities[a.id])) state.pending.push(a.id)
      if (wantsDetail(data.activities[a.id])) state.details = [...(state.details ?? []), a.id]
      if (!oldestSeen || a.start < oldestSeen) oldestSeen = a.start
    }
    if (items.length) dirty.activities = true
    return fresh
  }

  try {
    // 1. recent
    const recentDue = forceRecent || !state.recentAt || now.getTime() - Date.parse(state.recentAt) > RECENT_EVERY_MS
    if (recentDue) {
      for (let page = 0; page < 6; page++) {
        const items = list(await get('activities', SEARCH, { start: page * PAGE, limit: PAGE }), 'activityList', 'activities')
        const fresh = addActivities(items)
        added += fresh
        if (firstEver) state.activityOffset = items.length
        // keep paging only while every activity on the page is new (a long time since the last sync)
        if (firstEver || fresh < items.length || items.length < PAGE) break
      }
      // health: two weeks back, or to the day of the last pass if that was longer ago
      const since = state.recentAt ? dayOf(new Date(state.recentAt)) : today
      const floor = addDays(today, -(DAILY_CHUNK - 1))
      let from = addDays(today, -(RECENT_DAYS - 1))
      if (since < from) from = since < floor ? floor : since
      // away for longer than one request covers: walk the health history again from there
      if (since < floor) {
        state.dailiesBefore = floor
        state.dailiesDone = false
      }
      foldSummaries(data.dailies, await get('dailies', '/usersummary-service/v2/dailysummaries', { startDate: from, endDate: today }))
      foldHrv(data.dailies, await get('hrv', `/hrv-service/hrv/daily/${from}/${today}`))
      const sleepFrom = addDays(today, -(SLEEP_DAYS - 1))
      for (let s = from < sleepFrom ? sleepFrom : from; s <= today; s = addDays(s, SLEEP_CHUNK)) {
        const e = addDays(s, SLEEP_CHUNK - 1) > today ? today : addDays(s, SLEEP_CHUNK - 1)
        foldSleep(data.dailies, await get('sleep', '/sleep-service/sleep/dailySleepSummariesByDate', { startDate: s, endDate: e }))
      }
      const weightFrom = addDays(today, -29)
      foldWeight(data.body, await get('weight', `/weight-service/weight/range/${from < weightFrom ? from : weightFrom}/${today}`, { includeAll: 'true' }))
      dirty.dailies = dirty.body = true
      if (!state.profile || now.getTime() - Date.parse(state.profile.at) > 86_400_000) {
        state.profile = { ...hrProfile(await get('zones', '/biometric-service/heartRateZones/v2')), at: now.toISOString() }
      }
      state.recentAt = now.toISOString()
    }

    // 2. runs and football games waiting for their FIT file; the deadline cuts off a slow download
    while (state.pending.length && left() > 3_000) {
      const id = state.pending[0]
      const a = data.activities[id]
      if (a?.garminId) {
        try {
          // one opened in the app already has its stream stored
          const stored = await kv.get<Stream>(`stream/${id}`)
          const stream = stored ?? streamFromFit(fitFromDownload(await api.bytes(`/download-service/files/activity/${a.garminId}`)), id, a.sport)
          if (!stored) await kv.set(`stream/${id}`, stream)
          if (a.sport === 'run') {
            const run = summariseRun(stream)
            if (run) data.activities[id] = { ...a, run }
            if (run?.at) state.weather = [...(state.weather ?? []).filter((x) => x !== id), id]
          } else {
            const football = footballSummary(stream)
            if (football) data.activities[id] = { ...a, football }
          }
          dirty.activities = true
        } catch (e) {
          // out of time: this one stays first in line for the next step
          if (e instanceof OutOfTime) break
          if (e instanceof GarminError && (e.status === 429 || e.status === 401 || e.status === 403)) throw e
          warnings.fit = `${a.name} (${a.start.slice(0, 10)}): ${e instanceof Error ? e.message : String(e)}`
        }
      }
      state.pending.shift()
    }

    // 2a. summaries made before they last gained something (a game's trace for the season heatmap, a run's
    // outline for ghosts and its best times): brought up to date from the stream stored when the FIT file was read, so no Garmin call
    const stale = Object.values(data.activities).filter(outdated)
    for (let k = 0; k < stale.length && time() > 3_000; k += 8) {
      const batch = stale.slice(k, k + 8)
      const streams = await Promise.all(batch.map((a) => kv.get<Stream>(`stream/${a.id}`)))
      batch.forEach((a, i) => (data.activities[a.id] = updated(a, streams[i])))
      dirty.activities = true
    }

    // 2b. the RPE and feel you entered on the watch, for recent runs and games: one call each, read once
    while (state.details?.length && left() > 3_000) {
      const id = state.details[0]
      const a = data.activities[id]
      if (a?.garminId) {
        const res = await get('detail', `/activity-service/activity/${a.garminId}`)
        data.activities[id] = { ...a, detailRead: true, garmin: { ...a.garmin, ...detailOf(res) } }
        dirty.activities = true
      }
      state.details.shift()
    }

    // 3. weather for the runs read so far; it never holds the sync up
    if (state.weather?.length && time() > 4_000 && (!state.weatherRetryAt || now.getTime() >= Date.parse(state.weatherRetryAt))) {
      const ids = state.weather.slice(0, 60).filter((id) => data.activities[id]?.run?.at)
      try {
        const got = await weatherFor(
          ids.map((id) => {
            const a = data.activities[id]
            return { id, at: a.run!.at!, time: new Date(Date.parse(a.start) + (a.durationS * 1000) / 2).toISOString() }
          }),
          { fetch: outside, now },
        )
        for (const [id, w] of got) data.activities[id] = { ...data.activities[id], run: { ...data.activities[id].run!, ...w } }
        // runs the service had nothing for are dropped rather than asked about forever
        state.weather = state.weather.length > 60 ? state.weather.slice(60) : undefined
        state.weatherRetryAt = undefined
        if (got.size) dirty.activities = true
        delete warnings.weather
      } catch (e) {
        warnings.weather = e instanceof Error ? e.message : String(e)
        state.weatherRetryAt = new Date(now.getTime() + RETRY_MS).toISOString()
      }
    }

    // 3a. OpenStreetMap's coastlines and borders round where the runs went, for the run map close in: a cell at a
    // time, each once. Like the weather it never holds the sync up, and a failure leaves it alone for half an hour
    if (state.coast?.v !== COAST_LINES) state.coast = { v: COAST_LINES, cells: [] }
    const stored = new Set(state.coast.cells)
    const cells = cellsOf(Object.values(data.activities)).filter((c) => !stored.has(c))
    if (cells.length && (!state.coastRetryAt || now.getTime() >= Date.parse(state.coastRetryAt))) {
      for (const cell of cells.slice(0, COAST_CELLS)) {
        // as long as a Garmin request could still run, and no longer than a slow answer is worth waiting for
        const ms = Math.min(12_000, (api.deadline ?? Date.now() + 12_000) - Date.now() - 1_000)
        if (time() < 6_000 || ms < 4_000) break
        try {
          const coast: StoredCoast = { v: COAST_LINES, at: now.toISOString(), text: await fetchCoast(cell, { fetch: outside, timeoutMs: ms, wait }) }
          await kv.set(`coast/${cell}`, coast)
          state.coast.cells.push(cell)
          state.coastRetryAt = undefined
          delete warnings.map
        } catch (e) {
          warnings.map = e instanceof Error ? e.message : String(e)
          state.coastRetryAt = new Date(now.getTime() + RETRY_MS).toISOString()
          break
        }
      }
    }

    // 4. activity history
    while (!state.activitiesDone && left() > 5_000) {
      const items = list(await get('activities', SEARCH, { start: state.activityOffset, limit: PAGE }), 'activityList', 'activities')
      added += addActivities(items)
      state.activityOffset += items.length
      if (items.length < PAGE || (oldestSeen && oldestSeen.slice(0, 10) < cutoff)) state.activitiesDone = true
    }

    // 5. health history
    while (!state.dailiesDone && left() > 6_000) {
      const end = state.dailiesBefore ? addDays(state.dailiesBefore, -1) : addDays(today, -RECENT_DAYS)
      const start = addDays(end, -(DAILY_CHUNK - 1)) < cutoff ? cutoff : addDays(end, -(DAILY_CHUNK - 1))
      foldSummaries(data.dailies, await get('dailies', '/usersummary-service/v2/dailysummaries', { startDate: start, endDate: end }))
      foldHrv(data.dailies, await get('hrv', `/hrv-service/hrv/daily/${start}/${end}`))
      foldWeight(data.body, await get('weight', `/weight-service/weight/range/${start}/${end}`, { includeAll: 'true' }))
      const sleepFrom = addDays(today, -SLEEP_DAYS)
      for (let s = start < sleepFrom ? sleepFrom : start; s <= end; s = addDays(s, SLEEP_CHUNK)) {
        const e = addDays(s, SLEEP_CHUNK - 1) > end ? end : addDays(s, SLEEP_CHUNK - 1)
        foldSleep(data.dailies, await get('sleep', '/sleep-service/sleep/dailySleepSummariesByDate', { startDate: s, endDate: e }))
      }
      dirty.dailies = dirty.body = true
      state.dailiesBefore = start
      if (start <= cutoff) state.dailiesDone = true
    }
    state.error = undefined
  } catch (e) {
    // running out of time isn't a failure: what's done is saved below and the next step carries on
    if (e instanceof OutOfTime) state.error = undefined
    else {
      // keep what this step already fetched; a rate limit just pauses the loop
      state.error = { at: now.toISOString(), message: e instanceof Error ? e.message : String(e) }
      if (!(e instanceof GarminError && e.status === 429)) {
        await save()
        throw e
      }
      await save()
      return { done: false, added, total: Object.keys(data.activities).length, message: state.error.message, paused: true, dataAt: state.dataAt }
    }
  }

  const done = isCaughtUp(state) && !Object.values(data.activities).some(outdated)
  if (done) state.lastSync = now.toISOString()
  await save()
  return { done, added, total: Object.keys(data.activities).length, message: progress(), dataAt: state.dataAt }

  async function save() {
    state.warnings = Object.keys(warnings).length ? warnings : undefined
    if (dirty.activities || dirty.dailies || dirty.body) state.dataAt = now.toISOString()
    const writes: Promise<unknown>[] = [kv.set('state', state)]
    if (dirty.activities) writes.push(kv.set('activities', data.activities))
    if (dirty.dailies) writes.push(kv.set('dailies', data.dailies))
    if (dirty.body) writes.push(kv.set('body', data.body))
    if (Object.keys(shapes).length) writes.push(kv.get<Record<string, unknown>>('shapes').then((old) => kv.set('shapes', { ...old, ...shapes })))
    await Promise.all(writes)
  }

  function progress(): string {
    const stale = Object.values(data.activities).filter(outdated).length
    if (isCaughtUp(state) && !stale) return added ? `${added} new ${added === 1 ? 'activity' : 'activities'}` : 'Up to date'
    const toRead = state.pending.length + (state.details?.length ?? 0)
    if (toRead) return `Reading your runs and games: ${toRead} to go`
    if (stale) return `Updating your runs and games: ${stale} to go`
    if (!state.activitiesDone) {
      const oldest = Object.values(data.activities).reduce((min, a) => (a.start < min ? a.start : min), now.toISOString())
      return `Activities back to ${monthYear(oldest)}`
    }
    return `Health data back to ${monthYear(state.dailiesBefore ?? today)}`
  }
}
