import { useNavigate } from 'react-router'
import { Sprite } from '../../components/light/Sprite'
import { Sheet } from '../../components/ui/Sheet'
import { Row, Rows } from '../../components/ui/bits'
import { useStore } from '../../data/store'
import type { TabKey } from '../../data/types'
import { useUi, type SheetState } from '../../data/ui'
import { useWorld } from '../../data/world'
import { nextRoutine } from '../../lib/lift'
import type { ObjectName } from '../../lib/objects'

/** The + on Today: everything you type in yourself starts here. Most open their own sheet; lifting goes to its tab, where the next workout is waiting. */
export function LogSheet() {
  const sheet = useUi((s) => s.sheet)
  const close = useUi((s) => s.close)
  const open = useUi((s) => s.open)
  const nav = useNavigate()
  const w = useWorld()
  const active = useStore((s) => s.active)
  const next = nextRoutine(w.routines, w.workouts, w.programme)
  const items: { label: string; sub: string; object: ObjectName; tab: TabKey; next?: SheetState; to?: string }[] = [
    { label: 'Match', sub: 'Score, goals, assists and how it felt', object: 'ball', tab: 'football', next: { type: 'logMatch' } },
    { label: 'Workout', sub: active ? 'In progress' : next ? `${next.name} is next` : 'Your own workouts', object: next?.object ?? 'dumb', tab: 'lift', to: '/lift' },
    { label: 'Weigh-in', sub: 'Your weight this morning', object: 'heart', tab: 'body', next: { type: 'logBody' } },
  ]
  return (
    <Sheet open={sheet?.type === 'log'} onClose={close} title="Log" hue="today">
      <Rows>
        {/* only what goes on a tab you show */}
        {items
          .filter((it) => w.shows(it.tab))
          .map((it) => (
            <Row
              key={it.label}
              lead={<Sprite name={it.object} />}
              title={it.label}
              sub={it.sub}
              onClick={() => {
                close()
                if (it.to) return nav(it.to)
                // let this sheet slide away before the next one comes up
                setTimeout(() => open(it.next!), 200)
              }}
            />
          ))}
      </Rows>
    </Sheet>
  )
}
