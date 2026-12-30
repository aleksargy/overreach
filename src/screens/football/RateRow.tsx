import { differenceInCalendarDays, parseISO } from 'date-fns'
import { Sprite } from '../../components/light/Sprite'
import { Swipeable } from '../../components/ui/Swipe'
import { Row } from '../../components/ui/bits'
import type { Activity } from '../../data/types'
import { useSkipRating, useUi } from '../../data/ui'
import type { World } from '../../data/world'
import { dur, fmt, km } from '../../lib/format'

/** A game from the last two weeks still to rate: a row with Rate lit on it. Swipe it left to skip it. Wrap in AnimatePresence. */
export function RateRow({ a, w }: { a: Activity; w: World }) {
  const open = useUi((s) => s.open)
  const skip = useSkipRating()
  const ago = differenceInCalendarDays(w.now, parseISO(a.start))
  const when = ago === 0 ? 'Today’s game' : ago === 1 ? 'Yesterday’s game' : ago < 7 ? `${fmt(a.start, 'EEEE')}’s game` : `The ${fmt(a.start, 'd MMM')} game`
  return (
    <Swipeable hint="Skip" onSwipe={() => skip(a.id)}>
      <Row
        onClick={() => open({ type: 'logMatch', activityId: a.id })}
        lead={<Sprite name="ball" id={a.id} />}
        title={when}
        sub={[`${km(a.distanceM, 1)} km`, a.football ? `${a.football.sprints} sprints` : dur(a.durationS)].join(' · ')}
        mid={<span className="go sm">Rate</span>}
        chev={false}
      />
    </Swipeable>
  )
}
