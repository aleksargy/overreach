export type Sport = 'run' | 'ride' | 'swim' | 'football' | 'strength' | 'other'
export type Source = 'garmin' | 'sample' | 'manual'

/** Seconds spent in HR zones 1–5. */
export type ZoneSeconds = [number, number, number, number, number]

export interface Lap {
  index: number
  startS: number
  durationS: number
  distanceM: number
  avgHr?: number
  avgSpeed?: number
}

export interface Activity {
  id: string
  source: Source
  garminId?: number
  sport: Sport
  /** run: easy | tempo | intervals | long | race; ride: commute | endurance; swim: pool | open */
  kind?: string
  name: string
  start: string
  durationS: number
  distanceM?: number
  elevGainM?: number
  avgHr?: number
  maxHr?: number
  /** m/s */
  avgSpeed?: number
  maxSpeed?: number
  avgPower?: number
  avgCadence?: number
  calories?: number
  tempC?: number
  zoneS: ZoneSeconds
  /** Garmin's training load when the watch worked one out, otherwise Edwards TRIMP (zone-minutes weighted 1–5). */
  load: number
  /** what Garmin made of the session, when it has a view */
  garmin?: GarminView
  hasStream: boolean
  laps?: Lap[]
  swim?: { poolM: number; lengths: number; swolf?: number; stroke: string }
  /** strength activities point at the workout they came from */
  workoutId?: string
  /** football summary computed at sync time so season stats don't need every stream */
  football?: FootballSummary
  /** strength summary, so lists don't need to look up the workout */
  lift?: LiftSummary
  /** run summary computed at sync time, so the running analysis doesn't need every stream */
  run?: RunSummary
  /**
   * Never saved: a football session you said was training (`UserData.training`), so not a game. It isn't asked to be
   * rated and stays out of the season, its records and what's worth saying; its page has what the watch saw.
   */
  training?: boolean
}

/** Garmin's own numbers for a session, as the watch worked them out. */
export interface GarminView {
  /** training load (EPOC-based): the number behind Garmin's acute load */
  load?: number
  /** training effect, 0–5: 2 maintains, 3 improves, 4 highly improves, 5 overreaches */
  aerobicTE?: number
  anaerobicTE?: number
  /** Body Battery used during the session */
  bodyBattery?: number
  /** what you entered on the watch afterwards: effort 1–10, and feel from 0 (very weak) to 100 (very strong) */
  rpe?: number
  feel?: number
}

/** What one run tells the running analysis, worked out from its samples once. */
export interface RunSummary {
  /** how it was worked out: older summaries gain what's new from the stored stream (RUN_SUMMARY in lib/running) */
  v?: number
  /** one entry per minute of moving time: average speed (m/s), heart rate (0 where it dropped out) and grade (%) */
  spd: number[]
  hr: number[]
  grade: number[]
  /** best average speed (m/s) held for each duration in BEST_S (lib/running); 0 where the run was shorter */
  best: number[]
  /** fastest time (s) over each distance in BEST_M (lib/running), by the clock; 0 where the run was shorter */
  bestD?: number[]
  /** where it started, rounded to about 10 km: enough to look up the weather */
  at?: [number, number]
  /** where it went, a point every ROUTE_STEP (lib/ghost) metres and one at the finish, as whole metres east and north of `at`: x0, y0, x1, y1, … */
  route?: number[]
  /** air temperature and dew point (°C) halfway through, from the weather service */
  tempC?: number
  dewC?: number
}

export interface LiftSummary {
  exercises: number
  sets: number
  volumeKg: number
}

export interface FootballSummary {
  /** how it was worked out: older summaries are made again from the stored stream (FOOTBALL_SUMMARY in lib/football) */
  v?: number
  /** minutes played, kick-off to the final whistle without half time (the whole recording before v3), and metres a minute of them */
  minutes: number
  /** the whole recording, as the watch measured it */
  distanceM: number
  mPerMin: number
  topSpeedKmh: number
  sprints: number
  hiDistM: number
  /** the minute of the recording a fade to the final whistle started (lib/football) */
  fadeMinute?: number
  /** where you were, kept small enough to lay a season of games over each other */
  trace?: PitchTrace
}

/** A point every 15 s of play, as whole metres east and north of `at`. */
export interface PitchTrace {
  /** latitude and longitude the points are measured from */
  at: [number, number]
  /** x0, y0, x1, y1, … */
  xy: number[]
  /** the point the second half starts at */
  half: number
  /** there was a half-time break, so the ends most likely changed */
  break: boolean
}

/** What the sync functions send. Zones (when Garmin didn't split them) and load are filled in on the phone from your profile. */
export type GarminActivity = Omit<Activity, 'zoneS' | 'load'> & {
  zoneS?: ZoneSeconds
  /** the activity's detail (watch RPE and feel) has been read, whether or not you entered any */
  detailRead?: boolean
}

/** Columnar time series, sampled evenly (dt seconds). */
export interface Stream {
  activityId: string
  dt: number
  /** Garmin laps arrive with the stream; sample activities carry them on the activity */
  laps?: Lap[]
  hr?: number[]
  /** speed m/s */
  v?: number[]
  /** cumulative distance m */
  d?: number[]
  alt?: number[]
  lat?: number[]
  lon?: number[]
  pwr?: number[]
  cad?: number[]
  /**
   * When the watch was paused, as [from, to) seconds from the start: its timer stopped and started again,
   * or it kept no samples for a while. Streams decoded before this was kept don't have it.
   */
  pauses?: [number, number][]
}

export interface Daily {
  date: string // yyyy-MM-dd
  hrv?: number // overnight avg rMSSD, ms
  rhr?: number
  sleepS?: number
  sleepScore?: number
  deepS?: number
  remS?: number
  lightS?: number
  awakeS?: number
  bbHigh?: number
  bbLow?: number
  /** Body Battery gained over the day, most of it overnight */
  bbCharged?: number
  stress?: number
  steps?: number
  /** Garmin's HRV baseline: the balanced range (ms), and its status for the week (BALANCED, UNBALANCED, LOW, POOR) */
  hrvLow?: number
  hrvHigh?: number
  hrvStatus?: string
  /** the sleep Garmin says you needed (s), adjusted for your HRV and training */
  sleepNeedS?: number
}

export type Position = 'GK' | 'DEF' | 'MID' | 'FWD' | 'ANY'
export type Format = 5 | 6 | 7 | 8 | 11

/** the fixed moments games were rated with before notes; old games are still read with them */
export type MomentKey = 'worldie' | 'nutmeg' | 'lastDitch' | 'bigSave' | 'sitter' | 'error' | 'ownGoal' | 'lostHead'

/** Something that went well or badly, in your words. A big one counts double. */
export interface MatchPoint {
  text: string
  good: boolean
  big?: boolean
  /** set when it came from one of the old moments */
  key?: MomentKey
}

export interface RatingFactor {
  key: string
  label: string
  value: number
}

export interface Match {
  id: string
  activityId?: string
  date: string
  format: Format
  team: string
  opponent: string
  scoreFor: number
  scoreAgainst: number
  goals: number
  assists: number
  /** what went well and what didn't */
  points: MatchPoint[]
  position: Position
  /** how it felt, 1–10 */
  feel: number
  notes?: string
  /** attacking direction flip for the heatmap */
  flip?: boolean
  rating: number
  breakdown: RatingFactor[]
  createdAt: string
}

export type Muscle = 'chest' | 'back' | 'shoulders' | 'biceps' | 'triceps' | 'quads' | 'hamstrings' | 'glutes' | 'calves' | 'core' | 'forearms' | 'full'

export type Equipment = 'barbell' | 'dumbbell' | 'machine' | 'cable' | 'bodyweight' | 'kettlebell' | 'band' | 'other'
export type ExerciseKind = 'weight' | 'bodyweight' | 'weighted-bodyweight' | 'duration'

export interface Exercise {
  id: string
  name: string
  muscle: Muscle
  secondary?: Muscle[]
  equipment: Equipment
  kind: ExerciseKind
  custom?: boolean
  unilateral?: boolean
  repRange: [number, number]
  targetRpe: number
  /** kg added when progressing */
  increment: number
  /** a reverse pyramid: the top set first, then each set lighter and two reps higher, each moving on its own */
  pyramid?: boolean
  /**
   * Never saved: how many reps a change of weight is worth on this lift, the constant in Epley's formula (30 for
   * everyone) as your own sets have it. The world learns it from what you lift (`curvesOf`, in `withHabits`).
   */
  curve?: number
  notes?: string
  /**
   * Never saved: the lift this one is the same exercise as, done with other equipment. The world makes one for a
   * lift's sessions on equipment it isn't on now, so they keep a history of their own (`byEquipment`).
   */
  variantOf?: string
}

/** a drop set is logged straight after the set before it, lighter: extra work that doesn't move the targets */
export type SetKind = 'warmup' | 'working' | 'drop' | 'failure'

export interface SetEntry {
  id: string
  kind: SetKind
  kg?: number
  reps?: number
  rpe?: number
  secs?: number
  done: boolean
}

export interface WorkoutExercise {
  id: string
  exerciseId: string
  /**
   * What it was done with, written down when the session is saved. A lift only goes on from its sessions on the
   * equipment it's on now: 9 kg dumbbells and 5 kg on a cable aren't one history.
   */
  equipment?: Equipment
  sets: SetEntry[]
  /** exercises next to each other with the same key are a superset, done in turns */
  superset?: string
  note?: string
}

export interface Workout {
  id: string
  name: string
  routineId?: string
  start: string
  end?: string
  exercises: WorkoutExercise[]
  /** session RPE 1–10 asked at the end */
  srpe?: number
  notes?: string
  source: Source
}

export interface RoutineItem {
  exerciseId: string
  sets: number
  /** exercises next to each other with the same key are a superset, done in turns */
  superset?: string
}

/** the objects a workout can have turning beside it */
export type LiftObject = 'dumb' | 'kett' | 'plate' | 'rings'

export interface Routine {
  id: string
  name: string
  focus: string
  items: RoutineItem[]
  /** the object that turns on its screens and beside its sessions: its own, so two workouts don't look alike (`withObjects`) */
  object?: LiftObject
}

/** One go at a programme: from the day it started to the day it ended; the one you're on has no end yet. */
export interface ProgrammeRun {
  /** yyyy-MM-dd */
  start: string
  end?: string
  /** what you're aiming for on some of its lifts by the end of this run */
  goals?: LiftGoal[]
}

/** A set to reach on a lift by a day: its weight (added weight, for weight added to you) and reps. */
export interface LiftGoal {
  exerciseId: string
  kg: number
  reps: number
  /** where the lift stood when the goal was set: its best set that week */
  from: { kg: number; reps: number }
  /** yyyy-MM-dd: when it was set, and the day it's aimed for (the run's last, or ten weeks on with no end) */
  set: string
  by: string
}

/**
 * A programme: some of your workouts, for a number of weeks or with no end. Next up only comes from the one you're
 * on; your other workouts stay saved. A workout can be in more than one. How often a week it comes round isn't saved:
 * it's learned from your weeks of it (`perWeekOf`); copies saved before 12 Dec 2026 still carry a `perWeek` nothing reads.
 */
export interface Programme {
  id: string
  name: string
  /** its workouts, in the order they come round */
  routineIds: string[]
  /** how many weeks it runs; none for no end */
  weeks?: number
  /** each time you've run it, oldest first */
  runs: ProgrammeRun[]
}

export interface BodyEntry {
  id: string
  date: string
  weightKg?: number
  bodyFat?: number
  waistCm?: number
  chestCm?: number
  armCm?: number
  thighCm?: number
  source: Source
}

export interface Race {
  /** yyyy-MM-dd */
  date: string
  distanceM: number
  /** the finish time you're aiming for (s) */
  goalS?: number
}

/** The tabs you can hide: Today stays, since it's home and the way into Settings. */
export type TabKey = 'run' | 'football' | 'lift' | 'body'

/** How the player on the Football tab looks: a colour ('#rrggbb') for each part of him, his shirt's pattern, how his hair is cut and whether he wears dark glasses. */
export interface Kit {
  shirt: string
  trim: string
  shorts: string
  socks: string
  boots: string
  skin: string
  hair: string
  pattern: 'plain' | 'stripes' | 'hoops'
  style: 'short' | 'spiky' | 'long' | 'mohawk' | 'shaved'
  shades: boolean
}

export interface Profile {
  name: string
  hrMax: number
  hrRest: number
  /** lower bounds (bpm) of HR zones 1–5 from your Garmin settings, once synced */
  zones?: number[]
  /** the race you're training for */
  race?: Race
  /** tabs you've hidden (Settings, Tabs): gone from the tab bar, Today and the + sheet; All activity still lists everything */
  hiddenTabs?: TabKey[]
  /** how the player looks, once it's been changed. Absent means the kit he comes in (`kitOf`, lib/kit.ts), so this needed no version bump and no migration */
  kit?: Kit
}

export interface SyncState {
  /** 'live' once a sync has brought Garmin data; 'off' before, with only what you log (it was 'sample' before UserData 4) */
  mode: 'off' | 'live'
  /** show the made-up athlete's data (Settings, Demo) instead of Garmin's; what you log stays as it is */
  demo?: boolean
  passphrase?: string
  lastSync?: string
  /** the server's data as of this time is what's stored on the phone */
  dataAt?: string
  status?: 'idle' | 'syncing' | 'error'
  message?: string
  /** when the server last took a copy of what you've typed */
  copyAt?: string
  /** a change hasn't reached the server's copy yet */
  copyPending?: boolean
}
