import type { Activity, Workout } from '../data/types'
import type { World } from '../data/world'
import { dur, fmt, kmh, km, pace, swimPace } from '../lib/format'
import { objectOf, type ObjectName } from '../lib/objects'
import { Sprite } from './light/Sprite'
import { Row, Rows, Tag } from './ui/bits'

export function headline(a: Activity): { value: string; unit: string } {
  switch (a.sport) {
    case 'run':
    case 'ride':
      return { value: km(a.distanceM), unit: 'km' }
    case 'swim':
      return { value: String(a.distanceM ?? 0), unit: 'm' }
    case 'football':
      return { value: km(a.distanceM, 1), unit: 'km' }
    case 'strength':
      if (a.lift) return { value: String(a.lift.sets), unit: 'sets' }
      return { value: String(Math.round(a.durationS / 60)), unit: 'min' }
    default:
      return { value: String(Math.round(a.durationS / 60)), unit: 'min' }
  }
}

export function secondary(a: Activity): string[] {
  const out: string[] = []
  if (a.sport === 'run') out.push(`${pace(a.avgSpeed)} /km`, dur(a.durationS))
  else if (a.sport === 'ride') out.push(`${kmh(a.avgSpeed).toFixed(1)} km/h`, dur(a.durationS))
  else if (a.sport === 'swim') out.push(`${swimPace(a.avgSpeed)} /100m`, dur(a.durationS))
  else if (a.sport === 'football') out.push(dur(a.durationS), a.football ? `${a.football.sprints} sprints` : '')
  else if (a.sport === 'strength' && a.lift) out.push(dur(a.durationS))
  // anything else already leads with its minutes
  if (a.avgHr) out.push(`${a.avgHr} bpm`)
  return out.filter(Boolean)
}

const byId = new WeakMap<Workout[], Map<string, Workout>>()

/** The object a session turns: its sport's, a run's by the kind of run it was, a lifting session's its workout's own. */
export function objectFor(a: Activity, w: Pick<World, 'routines' | 'workouts'>): ObjectName {
  if (a.sport !== 'strength') return objectOf(a)
  let map = byId.get(w.workouts)
  if (!map) byId.set(w.workouts, (map = new Map(w.workouts.map((x) => [x.id, x]))))
  const routine = (a.workoutId && map.get(a.workoutId)?.routineId) || a.kind
  return objectOf(a, w.routines.find((r) => r.id === routine)?.object)
}

/** Where a session opens: a game's report, a workout's page, or the activity. */
export function linkTo(a: Activity, w: Pick<World, 'matchByActivity'>): string {
  const match = w.matchByActivity.get(a.id)
  if (a.sport === 'football' && match) return `/match/${match.id}`
  if (a.sport === 'strength' && a.workoutId) return `/lift/history/${a.workoutId}`
  return `/activity/${a.id}`
}

/** A rating beside a name, in gold. */
export function Rating({ value }: { value: number }) {
  return <i className="rt">{value.toFixed(1)}</i>
}

/**
 * One session as a row: its object turning, what and when, and the number that matters for its sport. A game has
 * its rating beside its name, or Rate while it has none.
 */
export function ActivityRow({ a, w, day = true }: { a: Activity; w: World; day?: boolean }) {
  const h = headline(a)
  const match = a.sport === 'football' ? w.matchByActivity.get(a.id) : undefined
  return (
    <Row
      to={linkTo(a, w)}
      lead={<Sprite name={objectFor(a, w)} id={a.id} />}
      title={a.training ? 'Training' : a.name}
      after={match && <Rating value={match.rating} />}
      sub={fmt(a.start, day ? 'EEE d MMM · HH:mm' : 'HH:mm')}
      mid={a.sport === 'football' && !match && !a.training && <Tag>Rate</Tag>}
      value={h.value}
      unit={h.unit}
      valueSub={secondary(a)[0]}
    />
  )
}

/** Sessions, one under the next. */
export function ActivityList({ items, w }: { items: Activity[]; w: World }) {
  return (
    <Rows>
      {items.map((a) => (
        <ActivityRow key={a.id} a={a} w={w} />
      ))}
    </Rows>
  )
}
