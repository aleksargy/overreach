import { ChevronRight, Link2, Minus, Plus } from 'lucide-react'
import { Reorder, useDragControls, type DragControls } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Link } from 'react-router'
import { plainText, useAutoFocus } from '../../components/ui/bits'
import { EQUIPMENT, MUSCLES } from '../../data/exercises'
import { useStore } from '../../data/store'
import type { Exercise, Routine, Workout } from '../../data/types'
import { useUi } from '../../data/ui'
import type { World } from '../../data/world'
import { dur, fmt } from '../../lib/format'
import { barsOf, fmtKg, historyFor, lastDone, planFor, routinesOf, sessionBars, setsOf, targetFor, workingSets, type LiftBars, type PlanItem, type Target } from '../../lib/lift'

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

/**
 * A lift's sets as bars, one a set: each as tall as its weight against the heaviest, the working weight solid and the
 * rest faint. A pyramid steps down, a ramp steps up and straight sets are level.
 */
export function SetBars({ ex, sets, bodyKg, className = '' }: { ex: Exercise; sets: { kg?: number }[]; bodyKg?: number; className?: string }) {
  return (
    <span role="img" aria-label={`${sets.length} ${sets.length === 1 ? 'set' : 'sets'}`} className={`flex h-[22px] shrink-0 items-end gap-[3px] ${className}`}>
      {barsOf(ex, sets, bodyKg).map((b, i) => (
        <span key={i} className={`w-1.5 rounded-full ${b.top ? 'bg-strength' : 'bg-strength/[0.34]'}`} style={{ height: 8 + 14 * b.rise }} />
      ))}
    </span>
  )
}

/** the step's weight, by how many steps there are and how long it is, so "+12.5" still fits a step of four */
const STEP_SIZE = { wide: ['text-[31px]', 'text-[28px]'], narrow: ['text-[24px]', 'text-[21px]'] }
const STEP_COLS = ['', '', 'grid-cols-2', 'grid-cols-3', 'grid-cols-4']
/** the most sets drawn as steps: more than this and they're too narrow to carry their numbers */
export const MOST_STEPS = 4

/**
 * A lift's sets as steps on its lilac tile, each as tall as its weight against the heaviest and carrying its own
 * numbers: the working weight solid, in the headline colour. For sets that aren't all at one weight, four at most.
 */
export function SetSteps({ ex, sets, bodyKg }: { ex: Exercise; sets: Target['perSet']; bodyKg?: number }) {
  const narrow = sets.length > 3
  const plus = ex.kind === 'weighted-bodyweight' ? '+' : ''
  const say = (s: Target['perSet'][number]) => (s.kg ? `${plus}${fmtKg(s.kg)} kg × ${s.count}` : `Bodyweight × ${s.count}`)
  return (
    <div role="img" aria-label={sets.map(say).join(', ')} className={`mt-1 grid items-end ${STEP_COLS[sets.length] ?? 'grid-cols-4'} ${narrow ? 'gap-1.5' : 'gap-2'}`}>
      {barsOf(ex, sets, bodyKg).map((b, i) => {
        const kg = sets[i].kg ? `${plus}${fmtKg(sets[i].kg!)}` : 'BW'
        return (
          <div
            key={i}
            aria-hidden="true"
            className={`flex min-w-0 flex-col justify-end gap-[5px] rounded-[16px] ${narrow ? 'px-2.5 pb-2.5' : 'px-3 pb-[11px]'} ${b.top ? 'bg-strength-head text-ink-0' : 'bg-strength/[0.16] text-strength-head'}`}
            style={{ height: 76 + 60 * b.rise }}
          >
            <span className={`num-hero whitespace-nowrap ${STEP_SIZE[narrow ? 'narrow' : 'wide'][kg.length > 4 ? 1 : 0]}`}>{kg}</span>
            <span className={`num whitespace-nowrap opacity-80 ${narrow ? 'text-[13.5px]' : 'text-[17px]'}`}>
              {sets[i].kg ? 'kg ' : ''}× {sets[i].count}
            </span>
          </div>
        )
      })}
    </div>
  )
}

/**
 * The link on the line between two exercises: tap it and the one above and the one below become a superset, done
 * in turns; tap it again and they're apart. Joined, it says so.
 */
export function SupersetLink({ linked, onToggle, above, className = '' }: { linked: boolean; onToggle: () => void; above: string; className?: string }) {
  return (
    <button
      aria-label={linked ? `Superset: ${above} and the next exercise. Tap to split them` : `Superset ${above} with the next exercise`}
      aria-pressed={linked}
      onClick={onToggle}
      className={`press z-10 flex h-7 items-center justify-center gap-1 rounded-full ${linked ? 'bg-strength px-2.5 text-[12.5px] font-bold text-ink-0' : 'w-7 bg-ink-2 text-fg-3'} ${className}`}
    >
      <Link2 size={14} strokeWidth={2.2} />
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

/** The rule in play against last time: green for more weight, red for backing off, plain for another rep. `plain` drops the colour, on a tinted tile. */
export function MoveNote({ t, className = '', plain }: { t: Target; className?: string; plain?: boolean }) {
  const cls = plain ? '' : t.move === 'up' ? 'font-semibold text-good' : t.move === 'back' ? 'font-semibold text-bad' : 'font-semibold text-fg-3'
  return (
    <span className={`whitespace-nowrap ${cls} ${className}`}>
      {t.move === 'first' ? 'New' : `${!plain && t.move === 'up' ? '↑ ' : !plain && t.move === 'back' ? '↓ ' : ''}${t.note}`}
    </span>
  )
}

export const daysAgo = (d?: number) => (d === undefined ? 'Not done yet' : d <= 0 ? 'Today' : d === 1 ? 'Yesterday' : `${d} days ago`)

/** A session of your own as its sets, for `SessionBars`: against every session before it, at your latest weigh-in. */
export const barsFor = (w: World, x: Workout): LiftBars[] => sessionBars(x, w.workouts, w.exerciseById, bodyKgOf(w))

/** how a session is drawn where: big on Today, small in a row of sessions, and a lift's own on the session's page */
const SKY = { big: { w: 7, gap: 3, group: 13, h: 30, max: 322 }, row: { w: 3, gap: 1.5, group: 5, h: 20, max: 124 }, lift: { w: 6, gap: 3, group: 0, h: 22, max: 96 } }

/**
 * A lifting session as its sets, the way a run has its route: a group of bars a lift, each bar as tall as its weight
 * against the lift's heaviest, the working weight solid, and a set that was a new best in sage. A long session's
 * bars narrow to fit.
 */
export function SessionBars({ lifts, size, className = '' }: { lifts: LiftBars[]; size: keyof typeof SKY; className?: string }) {
  const k = SKY[size]
  const sets = lifts.reduce((a, l) => a + l.bars.length, 0)
  if (!sets) return null
  const fit = Math.min(1, k.max / (sets * k.w + (sets - lifts.length) * k.gap + (lifts.length - 1) * k.group))
  return (
    <span role="img" aria-label={`${sets} ${sets === 1 ? 'set' : 'sets'}`} className={`flex shrink-0 items-end ${className}`} style={{ gap: k.group * fit, height: k.h }}>
      {lifts.map((l) => (
        <span key={l.id} className="flex items-end" style={{ gap: k.gap * fit }}>
          {l.bars.map((b, i) => (
            <span
              key={i}
              className={`rounded-full ${b.best ? 'bg-football' : b.top ? 'bg-strength' : 'bg-strength/[0.34]'}`}
              style={{ width: k.w * fit, height: k.h * (0.36 + 0.64 * b.rise) }}
            />
          ))}
        </span>
      ))}
    </span>
  )
}

/** A session you've finished, as a row: its name and bests, when it was, and its sets drawn over how many there were. */
export function WorkoutRow({ w, records, bars }: { w: Workout; records?: number; bars?: LiftBars[] }) {
  const secs = w.end ? (Date.parse(w.end) - Date.parse(w.start)) / 1000 : 0
  return (
    <Link to={`/lift/history/${w.id}`} className="flex items-center gap-3 py-3 transition-colors duration-150 active:bg-ink-2">
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className="truncate text-[15px] font-bold leading-5">{w.name}</span>
          {!!records && <span className="shrink-0 text-[12.5px] font-semibold text-football">{records === 1 ? '1 best' : `${records} bests`}</span>}
        </span>
        <span className="meta block truncate">
          {fmt(w.start, 'EEE d MMM')} · {dur(secs)}
        </span>
      </span>
      {bars?.length ? (
        <span className="flex shrink-0 flex-col items-end gap-[5px]">
          <SessionBars lifts={bars} size="row" />
          <span className="text-[12px] font-semibold leading-none text-fg-3">{workingSets(w)} sets</span>
        </span>
      ) : (
        <span className="num text-[17px]">
          {workingSets(w)}
          <span className="unit ml-0.5 text-[12px]">sets</span>
        </span>
      )}
      <ChevronRight size={16} strokeWidth={2} className="shrink-0 text-fg-4" />
    </Link>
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
      className="t-page mt-0.5 block w-full resize-none overflow-hidden bg-transparent p-0 text-fg caret-strength outline-none"
    />
  )
}

/** A line of your own under a title, typed where it's read: a lift's notes. Empty, it's a faint word saying what goes there. */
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
      className="mt-1.5 block w-full bg-transparent p-0 text-[15px] leading-snug text-fg-3 caret-strength outline-none placeholder:text-fg-4"
    />
  )
}

/** A number with − and + either side of it on one pill: a workout's sets, a lift's weight step, a goal, a length. */
export function StepBox({ value, less, more, onLess, onMore, wide }: { value: ReactNode; less: string; more: string; onLess?: () => void; onMore?: () => void; wide?: boolean }) {
  const btn = 'press grid h-9 w-9 place-items-center rounded-full text-fg disabled:opacity-25'
  return (
    <span className="flex h-9 shrink-0 items-center rounded-full bg-ink-2">
      <button aria-label={less} disabled={!onLess} onClick={onLess} className={btn}>
        <Minus size={15} strokeWidth={2.2} />
      </button>
      <span className={`num whitespace-nowrap text-center tabular-nums ${wide ? 'min-w-[72px] text-[15px]' : 'min-w-[20px] text-[17px]'}`}>{value}</span>
      <button aria-label={more} disabled={!onMore} onClick={onMore} className={btn}>
        <Plus size={15} strokeWidth={2.2} />
      </button>
    </span>
  )
}

/** The row at the foot of a list that adds to it: a + in a circle and what it adds. Open, the + turns to a ×. */
export function AddRow({ children, onClick, open, className = '' }: { children: ReactNode; onClick: () => void; open?: boolean; className?: string }) {
  return (
    <button onClick={onClick} aria-expanded={open} className={`press flex w-full items-center gap-3 py-3 text-left text-[15px] font-bold text-fg-2 ${className}`}>
      <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${open ? 'bg-fg text-ink-0' : 'bg-ink-2 text-fg'}`}>
        <Plus size={13} strokeWidth={2.4} className={`transition-transform duration-200 ${open ? 'rotate-45' : ''}`} />
      </span>
      {children}
    </button>
  )
}

/** What you hold to move a row up or down its list: three lines. */
function Handle({ controls, label }: { controls: DragControls; label: string }) {
  return (
    <span
      role="img"
      aria-label={label}
      onPointerDown={(e) => {
        e.preventDefault()
        controls.start(e)
      }}
      className="-my-2 -ml-1 grid h-11 w-7 shrink-0 cursor-grab touch-none place-items-center text-fg-4 active:cursor-grabbing"
    >
      <svg width="14" height="10" viewBox="0 0 14 10" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
        <path d="M1 1h12M1 5h12M1 9h12" />
      </svg>
    </span>
  )
}

/** Where a row is in a list you can put in order: its place in the list as saved, and whether it's the last as drawn. */
export interface SortPlace {
  index: number
  last: boolean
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
      onReorder={(o) => {
        live.current = o
        setOrder(o)
      }}
    >
      {shown.map((k, at) => (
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
          {(handle) => row(items[byKey.get(k)!], { index: byKey.get(k)!, last: at === shown.length - 1, moving }, handle)}
        </SortRow>
      ))}
    </Reorder.Group>
  )
}

function SortRow({ value, label, onStart, onEnd, children }: { value: string; label: string; onStart: () => void; onEnd: () => void; children: (handle: ReactNode) => ReactNode }) {
  const controls = useDragControls()
  return (
    <Reorder.Item as="div" value={value} dragListener={false} dragControls={controls} onDragStart={onStart} onDragEnd={onEnd} className="relative bg-ink-1">
      {children(<Handle controls={controls} label={`Drag to move ${label}`} />)}
    </Reorder.Item>
  )
}
