import { differenceInCalendarWeeks, endOfISOWeek, format, parseISO, startOfISOWeek } from 'date-fns'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { ActivityList } from '../../components/ActivityRow'
import { Screen } from '../../components/ui/Screen'
import { Press, SampleBadge, Section, Segmented } from '../../components/ui/bits'
import type { Activity, Sport } from '../../data/types'
import { useWorld } from '../../data/world'
import { dur, km } from '../../lib/format'

/** Weeks drawn at a time: two years of history is a long list to lay out on a phone. */
const PAGE = 8

const FILTERS: { value: Sport | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'run', label: 'Run' },
  { value: 'football', label: 'Football' },
  { value: 'strength', label: 'Lift' },
  { value: 'ride', label: 'Ride' },
  { value: 'swim', label: 'Swim' },
]

/** Every session, a week at a time, newest first. */
export function FeedScreen() {
  const w = useWorld()
  const [params] = useSearchParams()
  const initial = FILTERS.find((x) => x.value === params.get('sport'))?.value ?? 'all'
  const [f, setF] = useState<Sport | 'all'>(initial)
  const [shown, setShown] = useState(PAGE)
  const list = w.activities.filter((a) => f === 'all' || a.sport === f)
  const weeks = new Map<string, Activity[]>()
  for (const a of list) {
    const k = format(startOfISOWeek(parseISO(a.start)), 'yyyy-MM-dd')
    weeks.set(k, [...(weeks.get(k) ?? []), a])
  }
  const oldest = w.activities.at(-1)
  const span = oldest ? differenceInCalendarWeeks(w.now, parseISO(oldest.start), { weekStartsOn: 1 }) + 1 : 0
  // only offer the sports that are actually in the history
  const filters = FILTERS.filter((x) => x.value === 'all' || x.value === f || w.activities.some((a) => a.sport === x.value))
  return (
    <Screen
      hue="today"
      back
      title="All activity"
      sub={
        <>
          {w.activities.length} {w.activities.length === 1 ? 'session' : 'sessions'}
          {oldest && (span <= 26 ? ` in ${span} ${span === 1 ? 'week' : 'weeks'}` : ` since ${format(parseISO(oldest.start), 'MMMM yyyy')}`)}
          {w.mode === 'sample' && <SampleBadge />}
        </>
      }
    >
      {filters.length > 2 && (
        <Segmented
          kind="pick"
          value={f}
          options={filters}
          onChange={(v) => {
            setF(v)
            setShown(PAGE)
          }}
        />
      )}
      {!list.length && <p className="none">No sessions yet</p>}
      {[...weeks.entries()].slice(0, shown).map(([k, acts]) => {
        const start = parseISO(k)
        const dist = acts.reduce((s, a) => s + (a.sport === 'swim' ? 0 : (a.distanceM ?? 0)), 0)
        const time = acts.reduce((s, a) => s + a.durationS, 0)
        return (
          <Section
            key={k}
            title={`${format(start, 'd MMM')} – ${format(endOfISOWeek(start), 'd MMM')}`}
            right={
              <>
                {dur(time)}
                {dist > 0 && ` · ${km(dist, 0)} km`}
              </>
            }
          >
            <ActivityList items={acts} w={w} />
          </Section>
        )
      })}
      {weeks.size > shown && (
        <Press icon="down" onClick={() => setShown((n) => n + PAGE)} className="gap">
          Older weeks
        </Press>
      )}
    </Screen>
  )
}
