import { Reorder, useDragControls, type DragControls } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Glyph } from '../../components/icons/Glyph'
import { Sprite } from '../../components/light/Sprite'
import { Columns, Cube } from '../../components/ui/Cube'
import { Bump, Row, Tag, plainText, useAutoFocus } from '../../components/ui/bits'
import { EQUIPMENT, MUSCLES } from '../../data/exercises'
import { useStore } from '../../data/store'
import type { Equipment, Exercise, Routine, SetEntry, Workout } from '../../data/types'
import { useUi } from '../../data/ui'
import type { World } from '../../data/world'
import { dur, fmt } from '../../lib/format'
import type { GoalProgress } from '../../lib/goals'
import {
  barsOf,
  fmtKg,
  historyFor,
  lastDone,
  planFor,
  routinesOf,
  sessionBars,
  setText,
  setsOf,
  targetFor,
  workingSets,
  type LiftBars,
  type PlanItem,
  type Target,
} from '../../lib/lift'
import type { ObjectName } from '../../lib/objects'

export const MUSCLE_LABEL = Object.fromEntries(MUSCLES.map((m) => [m.key, m.label])) as Record<string, string>
export const EQUIPMENT_LABEL = Object.fromEntries(EQUIPMENT.map((m) => [m.key, m.label])) as Record<string, string>

/** Your latest weigh-in: the body weight that counts with weight added to you. */
export const bodyKgOf = (w: World) => w.body.find((b) => b.weightKg)?.weightKg

/**
 * What to lift on every exercise of a workout (or of the one in progress), in its order: from every session of each,
 * today's date (for a long break) and your latest weigh-in, with the belt shared between lifts done in turns.
 */
export function planOf(w: World, items: PlanItem[]): (Target | undefined)[] {
  return planFor(items, w.exerciseById, w.workouts, { now: w.now, bodyKg: bodyKgOf(w) })
}

/** The workouts Next up picks from: the programme you're on, when it has any, or all of yours. */
export const inPlay = (w: World) => {
  const own = w.programme ? routinesOf(w.programme, w.routines) : []
  return own.length ? own : w.routines
}

/**
 * What to lift on an exercise next time, set by set: what the workout it comes round in next will ask for (its sets
 * there, and the belt it shares in a superset), so its page says what the logger will. In no workout, it's the lift
 * on its own, with the sets its last session had.
 */
export function nextFor(w: World, ex: Exercise): { t: Target; sets: Target['perSet']; r?: Routine } {
  const when = (r: Routine) => Date.parse(lastDone(r, w.workouts)?.start ?? '') || 0
  // the one that's waited longest of those in play, or failing that of all your workouts
  const pick = (list: Routine[]) =>
    list.filter((r) => r.items.some((i) => i.exerciseId === ex.id)).reduce<Routine | undefined>((a, r) => (!a || when(r) < when(a) ? r : a), undefined)
  const r = pick(inPlay(w)) ?? pick(w.routines)
  const at = r ? r.items.findIndex((i) => i.exerciseId === ex.id) : -1
  const planned = r && planOf(w, r.items)[at]
  const t = planned ?? targetFor(ex, historyFor(ex.id, w.workouts), { now: w.now, bodyKg: bodyKgOf(w) })
  return { t, sets: setsOf(t, planned && r ? r.items[at].sets : t.perSet.length), r: planned ? r : undefined }
}

/** The object a workout turns on its screens and beside its sessions: its own, or the dumbbell for one that's gone. */
export const workoutObject = (w: Pick<World, 'routines'>, routineId?: string): ObjectName => w.routines.find((r) => r.id === routineId)?.object ?? 'dumb'

/** What a lift's page turns: what it's done with, where there's an object for that. */
const KIT_OBJECT: Partial<Record<Equipment, ObjectName>> = { barbell: 'plate', kettlebell: 'kett', bodyweight: 'rings' }
export const liftObject = (ex: Pick<Exercise, 'equipment'>): ObjectName => KIT_OBJECT[ex.equipment] ?? 'dumb'

/** A set as a goal says it: "82.5 × 6", or "+10 × 6" for weight added to you. */
export const goalText = (ex: Exercise, x: { kg: number; reps: number }) => setText(ex, { id: '', kind: 'working', kg: x.kg, reps: x.reps, done: true } as SetEntry)

/**
 * A goal on a lift: its name, how it's going and a set (the goal, or in a run that's over the best since), over a line
 * that fills as the goal gets near. Under it, whatever the screen has to say or change.
 */
export function GoalRow({
  ex,
  at,
  set,
  best,
  tag,
  children,
}: {
  ex: Exercise
  at: GoalProgress
  set: { kg: number; reps: number }
  best?: boolean
  tag?: ReactNode
  children?: ReactNode
}) {
  return (
    <div className="goal">
      <div className="gt">
        <Link to={`/lift/exercise/${ex.id}`}>{ex.name}</Link>
        {at.done ? <Tag>Done</Tag> : tag}
        <b className={best ? 'new' : undefined}>{goalText(ex, set)}</b>
      </div>
      <div className={`track ${at.done ? 'done' : ''}`}>
        <i style={{ width: `${(at.done ? 1 : at.share) * 100}%` }} />
      </div>
      {children && <div className="ge">{children}</div>}
    </div>
  )
}

/**
 * A lift's sets still to do as columns of glass, one a set: each as tall as its weight against the heaviest, so a
 * pyramid steps down, a ramp steps up and straight sets are level.
 */
export function SetCols({ ex, sets, bodyKg, size }: { ex: Exercise; sets: { kg?: number }[]; bodyKg?: number; size?: number }) {
  return (
    <span role="img" aria-label={`${sets.length} ${sets.length === 1 ? 'set' : 'sets'}`} className="flex flex-none">
      <Columns sets={barsOf(ex, sets, bodyKg).map((h) => ({ h }))} state="todo" size={size} />
    </span>
  )
}

/** the most sets drawn as steps: more than this and they're too narrow to carry their numbers */
export const MOST_STEPS = 4

/**
 * A lift's sets as steps, each a column of glass as tall as its weight against the heaviest, over its own numbers.
 * For sets that aren't all at one weight, four at most.
 */
export function SetSteps({ ex, sets, bodyKg }: { ex: Exercise; sets: Target['perSet']; bodyKg?: number }) {
  const plus = ex.kind === 'weighted-bodyweight' ? '+' : ''
  const say = (s: Target['perSet'][number]) => (s.kg ? `${plus}${fmtKg(s.kg)} kg × ${s.count}` : `Bodyweight × ${s.count}`)
  return (
    <div role="img" aria-label={sets.map(say).join(', ')} className={`nums steps ${sets.length === 2 ? 'c2' : sets.length === 4 ? 'c4 sm' : ''}`}>
      {barsOf(ex, sets, bodyKg).map((rise, i) => (
        <div key={i} aria-hidden="true">
          <Cube size={28} height={12 + 46 * rise} />
          <b>{sets[i].kg ? `${plus}${fmtKg(sets[i].kg!)}` : 'BW'}</b>
          <span>
            {sets[i].kg ? 'kg ' : ''}× {sets[i].count}
          </span>
        </div>
      ))}
    </div>
  )
}

/**
 * The link on the line between two exercises: tap it and the one above and the one below become a superset, done
 * in turns; tap it again and they're apart. Joined, it says so. It sits just before the lower of the two, on the
 * hairline over it.
 */
export function SupersetLink({ linked, onToggle, above }: { linked: boolean; onToggle: () => void; above: string }) {
  return (
    <button
      aria-label={linked ? `Superset: ${above} and the next exercise. Tap to split them` : `Superset ${above} with the next exercise`}
      aria-pressed={linked}
      onClick={onToggle}
      className={`sup ${linked ? 'on' : ''}`}
    >
      <Glyph name="link" size={16} width={2} />
      {linked && 'Superset'}
    </button>
  )
}

/** Start a workout, or go back to the one that's running. */
export function useBegin() {
  const active = useStore((s) => s.active)
  const start = useStore((s) => s.startWorkout)
  const setOpen = useUi((s) => s.setWorkoutOpen)
  return (r?: Routine) => {
    if (!active) start(r)
    setOpen(true)
  }
}

/** whether a target has anything to say against last time */
export const hasNote = (t: Target) => t.move === 'first' || !!t.note

/** The rule in play against last time: green for more weight, red for backing off, plain for another rep. */
export function MoveNote({ t }: { t: Target }) {
  return (
    <i className={`whitespace-nowrap not-italic ${t.move === 'up' ? 'good' : t.move === 'back' ? 'bad' : ''}`}>
      {t.move === 'first' ? 'New' : `${t.move === 'up' ? '↑ ' : t.move === 'back' ? '↓ ' : ''}${t.note}`}
    </i>
  )
}

export const daysAgo = (d?: number) => (d === undefined ? 'Not done yet' : d <= 0 ? 'Today' : d === 1 ? 'Yesterday' : `${d} days ago`)

/** A session of your own as its sets, a lift at a time: against every session before it, at your latest weigh-in. */
export const barsFor = (w: World, x: Workout): LiftBars[] => sessionBars(x, w.workouts, w.exerciseById, bodyKgOf(w))

/** One lift of a finished session as its sets: a lit column each, as tall as its weight, a set that was a new best in yellow. */
export function DoneCols({ lift }: { lift?: LiftBars }) {
  if (!lift?.bars.length) return null
  const n = lift.bars.length
  return (
    <span role="img" aria-label={`${n} ${n === 1 ? 'set' : 'sets'}`} className="flex flex-none">
      <Columns sets={lift.bars.map((b) => ({ h: b.rise, best: b.best }))} />
    </span>
  )
}

/** A session you've finished, as a row: its workout's object turning, its name and bests, when it was, its sets and how long it took. */
export function SessionRow({ x, w, records }: { x: Workout; w: World; records?: number }) {
  const secs = x.end ? (Date.parse(x.end) - Date.parse(x.start)) / 1000 : 0
  return (
    <Row
      to={`/lift/history/${x.id}`}
      lead={<Sprite name={workoutObject(w, x.routineId)} id={x.id} />}
      title={x.name}
      sub={
        <>
          {fmt(x.start, 'EEE d MMM')}
          {!!records && (
            <>
              {' · '}
              <i className="new not-italic">{records === 1 ? '1 best' : `${records} bests`}</i>
            </>
          )}
        </>
      }
      value={workingSets(x)}
      unit="sets"
      valueSub={secs >= 60 ? dur(secs) : undefined}
    />
  )
}

/**
 * What you're typing into a field that's saved when you're done with it (the return key, a tap elsewhere, or
 * leaving the page), not with every letter: the saved value until you start, again if it changes while you aren't,
 * and once you're done, what was kept (a title left empty is the title it was).
 */
function useDraft(value: string, save: (v: string) => void) {
  const [draft, setDraft] = useState(value)
  const typing = useRef(false)
  // how many times you've been done with it, so the saved value comes back even when saving changed nothing
  const [done, setDone] = useState(0)
  const latest = useRef({ draft, value, save })
  latest.current = { draft, value, save }
  useEffect(() => {
    if (!typing.current) setDraft(value)
  }, [value, done])
  // leaving the page with the keyboard up still keeps what's typed
  useEffect(
    () => () => {
      const { draft, value, save } = latest.current
      if (typing.current && draft !== value) save(draft)
    },
    [],
  )
  return {
    value: draft,
    onFocus: () => (typing.current = true),
    onChange: (v: string) => setDraft(v),
    onBlur: () => {
      typing.current = false
      if (draft !== value) save(draft)
      setDone((n) => n + 1)
    },
  }
}

/** the return key puts the keyboard away: a field like this is one line of words */
const doneOnEnter = (e: KeyboardEvent<HTMLTextAreaElement | HTMLInputElement>) => {
  if (e.key !== 'Enter') return
  e.preventDefault()
  e.currentTarget.blur()
}

/**
 * A page's title you type over where it is: it wraps as a title does, and left empty it stays what it was. `fresh` is
 * a new one's stand-in name: focused as the page opens, and picked, so typing replaces it.
 */
export function TitleField({ value, onChange, label, fresh }: { value: string; onChange: (v: string) => void; label: string; fresh?: boolean }) {
  // only a new one's: left out, the hook would focus it
  const ref = useAutoFocus<HTMLTextAreaElement>(!!fresh)
  const d = useDraft(value, (v) => v.trim() && v.trim() !== value && onChange(v.trim()))
  // as tall as its lines
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [d.value, ref])
  return (
    // no "Name" label: iOS offers your contact card to anything called that
    <textarea
      ref={ref}
      rows={1}
      value={d.value}
      aria-label={label}
      maxLength={40}
      enterKeyHint="done"
      autoCapitalize="sentences"
      {...plainText}
      onFocus={(e) => {
        d.onFocus()
        if (fresh) e.currentTarget.select()
      }}
      onChange={(e) => d.onChange(e.target.value.replace(/\n/g, ''))}
      onKeyDown={doneOnEnter}
      onBlur={d.onBlur}
      className="fld t"
    />
  )
}

/** A line of your own under a title, typed where it's read: a lift's notes. Empty, it's a quiet word saying what goes there. */
export function NoteField({ value, onChange, label, placeholder }: { value: string; onChange: (v: string) => void; label: string; placeholder: string }) {
  const d = useDraft(value, (v) => onChange(v.trim()))
  return (
    <input
      value={d.value}
      aria-label={label}
      placeholder={placeholder}
      maxLength={80}
      enterKeyHint="done"
      {...plainText}
      onFocus={d.onFocus}
      onChange={(e) => d.onChange(e.target.value)}
      onKeyDown={doneOnEnter}
      onBlur={d.onBlur}
      className="fld note"
    />
  )
}

/**
 * − and + either side of what they move, where a step isn't a plain number up or down: a workout's sets, a lift's
 * weight step, a goal, a programme's length. An end it can't go past has no handler, and its button is dimmed.
 */
export function StepBox({ value, unit, less, more, onLess, onMore }: { value: ReactNode; unit?: string; less: string; more: string; onLess?: () => void; onMore?: () => void }) {
  return (
    <div className="step sm">
      <button aria-label={less} disabled={!onLess} onClick={onLess}>
        <Glyph name="minus" size={20} width={2} />
      </button>
      <b>
        <Bump value={value} />
        {unit && <i>{unit}</i>}
      </b>
      <button aria-label={more} disabled={!onMore} onClick={onMore}>
        <Glyph name="plus" size={20} width={2} />
      </button>
    </div>
  )
}

/** The row at the foot of a list that adds to it: a + and what it adds. */
export function AddRow({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <Row
      onClick={onClick}
      lead={
        <i className="plusc">
          <Glyph name="plus" size={18} width={2} />
        </i>
      }
      title={children}
      chev={false}
    />
  )
}

/** What you hold to move a row up or down its list: two lines. */
function Handle({ controls, label }: { controls: DragControls; label: string }) {
  return (
    <span
      role="img"
      aria-label={label}
      onPointerDown={(e) => {
        e.preventDefault()
        controls.start(e)
      }}
      className="mv grip"
    >
      <Glyph name="grip" size={20} width={1.8} />
    </span>
  )
}

/** Where a row is in a list you can put in order: its place in the list as saved. */
export interface SortPlace {
  index: number
  /** a row is being dragged */
  moving: boolean
}

/**
 * Rows you put in order by holding their handle and dragging: the others make way as you drag, and the new order is
 * saved when you let go. `keyOf` names each row while it's in the list.
 */
export function Sortable<T>({
  items,
  keyOf,
  onOrder,
  row,
  label,
}: {
  items: T[]
  keyOf: (x: T, i: number) => string
  onOrder: (items: T[]) => void
  row: (x: T, at: SortPlace, handle: ReactNode) => ReactNode
  label: (x: T) => string
}) {
  const keys = items.map(keyOf)
  const [order, setOrder] = useState(keys)
  const [moving, setMoving] = useState(false)
  const live = useRef(order)
  const saved = keys.join('\n')
  // the list as saved, whenever it changes and nothing's being dragged
  useEffect(() => {
    if (moving) return
    const next = saved ? saved.split('\n') : []
    live.current = next
    setOrder(next)
  }, [saved, moving])
  const byKey = new Map(keys.map((k, i) => [k, i]))
  const shown = order.filter((k) => byKey.has(k))
  return (
    <Reorder.Group
      as="div"
      axis="y"
      values={shown}
      className="wk"
      onReorder={(o) => {
        live.current = o
        setOrder(o)
      }}
    >
      {shown.map((k) => (
        <SortRow
          key={k}
          value={k}
          label={label(items[byKey.get(k)!])}
          onStart={() => setMoving(true)}
          onEnd={() => {
            setMoving(false)
            const next = live.current.filter((x) => byKey.has(x))
            if (next.join('\n') !== saved) onOrder(next.map((x) => items[byKey.get(x)!]))
          }}
        >
          {(handle) => row(items[byKey.get(k)!], { index: byKey.get(k)!, moving }, handle)}
        </SortRow>
      ))}
    </Reorder.Group>
  )
}

function SortRow({ value, label, onStart, onEnd, children }: { value: string; label: string; onStart: () => void; onEnd: () => void; children: (handle: ReactNode) => ReactNode }) {
  const controls = useDragControls()
  const [held, setHeld] = useState(false)
  return (
    <Reorder.Item
      as="div"
      value={value}
      dragListener={false}
      dragControls={controls}
      onDragStart={() => {
        setHeld(true)
        onStart()
      }}
      onDragEnd={() => {
        setHeld(false)
        onEnd()
      }}
      className={held ? 'srt held' : 'srt'}
    >
      {children(<Handle controls={controls} label={`Drag to move ${label}`} />)}
    </Reorder.Item>
  )
}
