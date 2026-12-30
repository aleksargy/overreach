import { StreamChart } from '../../components/charts/charts'
import { PitchHeatmap } from '../../components/charts/PitchHeatmap'
import { Screen } from '../../components/ui/Screen'
import { IconBtn, Section } from '../../components/ui/bits'
import type { Activity } from '../../data/types'
import { useUi } from '../../data/ui'
import { useFootballAnalysis, useStream, useWorld } from '../../data/world'
import { dur, fmt } from '../../lib/format'
import { usualOf } from '../../lib/football'
import { zoneBounds } from '../../lib/load'
import { MatchReplay } from './MatchReplay'
import { FromTheWatch, Intensity } from './Watch'

/**
 * A football session you said was training: what the watch saw, the way a match report shows it, without a score,
 * a rating or halves. The pen opens it in the log sheet, where it can be rated as a game after all.
 */
export function TrainingScreen({ a }: { a: Activity }) {
  const w = useWorld()
  const open = useUi((s) => s.open)
  const an = useFootballAnalysis(a, w)
  const stream = useStream(a)
  // training has no format of its own: it's drawn on the pitch you usually play on
  const format = usualOf(w.matches).format ?? 11
  // the summary's numbers until the stream has been read
  const numbers = an ?? a.football
  return (
    <Screen
      hue="football"
      back
      object="cone"
      sub={`${fmt(a.start, 'EEE d MMM · HH:mm')} · ${dur(a.durationS)}`}
      title="Training"
      actions={<IconBtn icon="pen" label="Rate it as a game" onClick={() => open({ type: 'logMatch', activityId: a.id })} />}
    >
      {numbers && <FromTheWatch numbers={numbers} bands={an?.bands} />}

      {an && an.heat.length > 0 && (
        <Section title="Where you played">
          <PitchHeatmap points={an.heat} format={format} />
        </Section>
      )}

      {stream?.lat && <MatchReplay stream={stream} format={format} whole />}

      {an && <Intensity an={an} />}

      {stream?.hr && (
        <Section title="Heart rate">
          <StreamChart values={stream.hr} dt={stream.dt} kind="hr" bounds={zoneBounds(w.profile)} height={150} />
        </Section>
      )}
    </Screen>
  )
}
