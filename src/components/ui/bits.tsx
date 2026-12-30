import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Glyph, type GlyphName } from '../icons/Glyph'

/** A section: its name in the tab's colour, something quiet to its right, then what it holds. Nothing sits in a box. */
export function Section({ title, right, children, className = '' }: { title?: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`sec ${className}`}>
      {(title || right) && (
        <h2>
          {title}
          {right && <span>{right}</span>}
        </h2>
      )}
      {children}
    </section>
  )
}

export interface Num {
  v: ReactNode
  /** what it is, under it */
  l: ReactNode
  u?: string
  cls?: string
  /** where a tap on it goes, and what a screen reader calls it there */
  to?: string
  label?: string
}

/** Numbers side by side, each over what it is. */
export function Nums({ items, cols = 3, small, className = '' }: { items: Num[]; cols?: 2 | 3 | 4 | 5; small?: boolean; className?: string }) {
  return (
    <div className={`nums ${cols === 3 ? '' : `c${cols}`} ${small ? 'sm' : ''} ${className}`}>
      {items.map((n, i) => (
        <Tap key={i} to={n.to} label={n.label}>
          <b className={n.cls}>
            {n.v}
            {n.u && <i>{n.u}</i>}
          </b>
          <span>{n.l}</span>
        </Tap>
      ))}
    </div>
  )
}

interface Tappable {
  to?: string
  onClick?: () => void
}

/**
 * A link, a button or neither, by what it's given: rows and captions are pressed the same way. `label` is what a screen
 * reader says, when what's shown doesn't.
 */
function Tap({ to, onClick, label, className, children }: Tappable & { label?: string; className?: string; children: ReactNode }) {
  if (to)
    return (
      <Link to={to} className={className} aria-label={label}>
        {children}
      </Link>
    )
  if (onClick)
    return (
      <button onClick={onClick} className={className} aria-label={label}>
        {children}
      </button>
    )
  return <div className={className}>{children}</div>
}

/**
 * A row: something leading it (a turning object, a mark), what it is over a quieter line, and its number to the
 * right over its own quieter line. Rows are split by hairlines; one you can press ends in a chevron.
 */
export function Row({
  to,
  onClick,
  lead,
  title,
  after,
  sub,
  mid,
  value,
  unit,
  valueSub,
  valueClass,
  chev = true,
  className = '',
}: Tappable & {
  lead?: ReactNode
  title: ReactNode
  /** beside the name: a rating, a tag */
  after?: ReactNode
  sub?: ReactNode
  /** between the name and the number: a tag, a small chart */
  mid?: ReactNode
  value?: ReactNode
  unit?: string
  valueSub?: ReactNode
  valueClass?: string
  chev?: boolean
  className?: string
}) {
  return (
    <Tap to={to} onClick={onClick} className={`row ${className}`}>
      {lead}
      <span className="m">
        <b>
          <span>{title}</span>
          {after}
        </b>
        {sub && <span>{sub}</span>}
      </span>
      {mid}
      {value != null && (
        <span className="v">
          <b className={valueClass}>
            {value}
            {unit && <i>{unit}</i>}
          </b>
          {valueSub && <span>{valueSub}</span>}
        </span>
      )}
      {(to || onClick) && chev && <Glyph name="chev" size={18} />}
    </Tap>
  )
}

/** Rows, one under the next; `tight` for rows of a line each. */
export function Rows({ children, tight, className = '' }: { children: ReactNode; tight?: boolean; className?: string }) {
  return <div className={`rows ${tight ? 'tight' : ''} ${className}`}>{children}</div>
}

/**
 * One big reading under what it is, with something smaller to its right: the caption under a ring, and anywhere a
 * number leads.
 */
export function Cap({
  to,
  onClick,
  name,
  grey,
  under,
  underClass = 'g',
  value,
  unit,
  size,
  valueClass = '',
  right,
}: Tappable & {
  /** what the reading is, over it */
  name?: ReactNode
  grey?: boolean
  /** a quieter line under it; `underClass` when it isn't grey (new, bad) */
  under?: ReactNode
  underClass?: string
  value: ReactNode
  unit?: string
  /** xl for a rating, word for a name, sm for a section's own reading */
  size?: 'sm' | 'xl' | 'word'
  valueClass?: string
  right?: ReactNode
}) {
  return (
    <Tap to={to} onClick={onClick} className={`cap ${size === 'sm' ? 'sm' : ''}`}>
      <span className="l">
        {name && <small className={grey ? 'g' : undefined}>{name}</small>}
        <b className={`${size === 'xl' ? 'xl' : size === 'word' ? 'word' : ''} ${valueClass}`}>
          {value}
          {unit && <i>{unit}</i>}
        </b>
        {under && <small className={underClass}>{under}</small>}
      </span>
      {right}
    </Tap>
  )
}

/** The one thing a screen is for: its word, lit and breathing, the way a menu shows the entry you're on. */
export function Lit({
  onClick,
  children,
  small,
  ctr,
  disabled,
  className = '',
}: {
  onClick: () => void
  children: ReactNode
  small?: boolean
  /** in the middle of its line */
  ctr?: boolean
  disabled?: boolean
  className?: string
}) {
  return (
    <button onClick={onClick} disabled={disabled} className={`go ${small ? 'sm' : ''} ${ctr ? 'ctr' : ''} ${className}`}>
      {children}
    </button>
  )
}

/** Anything else you press: a word, with a glyph where it helps. */
export function Press({
  onClick,
  icon,
  children,
  label,
  disabled,
  className = '',
}: {
  onClick: () => void
  icon?: GlyphName
  children?: ReactNode
  label?: string
  disabled?: boolean
  className?: string
}) {
  return (
    <button onClick={onClick} disabled={disabled} aria-label={label} className={`press ${className}`}>
      {icon && <Glyph name={icon} size={16} width={2.2} />}
      {children}
    </button>
  )
}

/** A glyph on its own, lit when it's the screen's own (the +). */
export function IconBtn({ icon, label, onClick, to, lit }: { icon: GlyphName; label: string; onClick?: () => void; to?: string; lit?: boolean }) {
  const g = <Glyph name={icon} size={lit ? 27 : 24} width={lit ? 2 : 1.8} />
  const cls = lit ? 'ib lit' : 'ib'
  return to ? (
    <Link to={to} aria-label={label} title={label} className={cls}>
      {g}
    </Link>
  ) : (
    <button onClick={onClick} aria-label={label} title={label} className={cls}>
      {g}
    </button>
  )
}

/** Something you can do but mostly won't: a quiet word, red when it throws something away. */
export function Quiet({ onClick, children, bad }: { onClick: () => void; children: ReactNode; bad?: boolean }) {
  return (
    <button onClick={onClick} className={`quiet ${bad ? 'bad' : ''}`}>
      {children}
    </button>
  )
}

/** A word beside something: new in yellow as it comes, `q` quiet, `c` the tab's colour, `b` bad. */
export function Tag({ children, kind = '' }: { children: ReactNode; kind?: '' | 'q' | 'c' | 'b' }) {
  return <span className={`tag ${kind}`}>{children}</span>
}

export function SampleBadge() {
  return <Tag kind="q">Sample data</Tag>
}

/** Nothing here yet: what would be, as a quiet line. */
export function Empty({ title }: { title: string }) {
  return <p className="none">{title}</p>
}

/**
 * Puts the light under the word that's picked (`button.on`), in the element both sit in. It's placed before it shows, so
 * it never slides in from the corner.
 */
export function placeLight(within: HTMLElement | null, light: HTMLElement | null): HTMLElement | null {
  const b = within?.querySelector<HTMLElement>('button.on') ?? null
  if (!light) return b
  if (!b) {
    light.classList.remove('set')
    return b
  }
  light.style.transform = `translate(${b.offsetLeft + b.offsetWidth / 2}px, ${b.offsetTop + b.offsetHeight - 7}px)`
  if (!light.classList.contains('set')) requestAnimationFrame(() => light.classList.add('set'))
  return b
}

/**
 * A pick of a few: bare words, and a light under the one that's picked, which slides to the next. `line` shares the
 * width out evenly; `pick` sets the words side by side and scrolls; `wrap` lets them run onto more lines; `big` is a
 * tab's main pick (the workouts on Lift).
 */
export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  kind = 'line',
  more,
  className = '',
}: {
  value: T
  options: { value: T; label: ReactNode }[]
  onChange: (v: T) => void
  kind?: 'line' | 'pick' | 'wrap' | 'big'
  /** after the options: a + to add another */
  more?: ReactNode
  className?: string
}) {
  const wrap = useRef<HTMLDivElement>(null)
  const light = useRef<HTMLElement>(null)
  const placed = useRef(false)
  const scrolls = kind === 'pick' || kind === 'big'

  useLayoutEffect(() => {
    const el = wrap.current
    if (!el) return
    const place = () => {
      const b = placeLight(el, light.current)
      if (b && scrolls && el.scrollWidth > el.clientWidth) el.scrollTo({ left: b.offsetLeft - (el.clientWidth - b.offsetWidth) / 2, behavior: placed.current ? 'smooth' : 'auto' })
      placed.current = !!b
    }
    place()
    const ro = new ResizeObserver(place)
    ro.observe(el)
    void document.fonts?.ready.then(place)
    return () => ro.disconnect()
  }, [value, options.length, scrolls])

  return (
    <div ref={wrap} className={`seg ${kind === 'line' ? '' : kind === 'pick' ? 'pick' : kind === 'wrap' ? 'pick wrap' : 'pick big'} ${className}`}>
      {options.map((o) => (
        <button key={String(o.value)} onClick={() => onChange(o.value)} aria-pressed={o.value === value} className={o.value === value ? 'on' : undefined}>
          {o.label}
        </button>
      ))}
      {more}
      <i ref={light} className="lt" />
    </div>
  )
}

/** A number that pops when it changes. */
export function Bump({ value }: { value: ReactNode }) {
  const [k, setK] = useState(0)
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    setK((x) => x + 1)
  }, [value])
  return (
    <span key={k} className={k ? 'bump' : undefined}>
      {value}
    </span>
  )
}

/** − a number +: scores, goals, sets. Held down, it keeps going. */
export function Stepper({
  value,
  onChange,
  min = 0,
  max = 99,
  step = 1,
  label,
  size,
  unit,
  format = String,
}: {
  value: number
  onChange: (v: number) => void
  min?: number
  max?: number
  step?: number
  /** what it counts, for a screen reader */
  label: string
  size?: 'xl'
  unit?: string
  format?: (v: number) => string
}) {
  const latest = useRef(value)
  latest.current = value
  const timer = useRef<number>(undefined)
  const stop = () => {
    window.clearTimeout(timer.current)
    window.clearInterval(timer.current)
  }
  useEffect(() => stop, [])
  const move = (d: number) => onChange(Math.min(max, Math.max(min, Math.round((latest.current + d * step) * 100) / 100)))
  // a tap moves it once; held, it goes on after a moment, and letting go isn't one more
  const held = useRef(false)
  const hold = (d: number) => ({
    onPointerDown: () => {
      stop()
      held.current = false
      timer.current = window.setTimeout(() => {
        held.current = true
        timer.current = window.setInterval(() => move(d), 70)
      }, 380)
    },
    onPointerUp: stop,
    onPointerLeave: stop,
    onPointerCancel: stop,
    onClick: () => {
      if (!held.current) move(d)
      held.current = false
    },
  })
  return (
    <div className={`step ${size ?? ''}`}>
      <button aria-label={`Less ${label}`} disabled={value <= min} {...hold(-1)}>
        <Glyph name="minus" size={20} width={2} />
      </button>
      <b>
        <Bump value={format(value)} />
        {unit && <i>{unit}</i>}
      </b>
      <button aria-label={`More ${label}`} disabled={value >= max} {...hold(1)}>
        <Glyph name="plus" size={20} width={2} />
      </button>
    </div>
  )
}

/** A switch: a light on a short line, lit at the far end when it's on. */
export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} className="sw" />
}

/** Something you type or pick, under what it is. */
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="lab block">{label}</span>
      {children}
    </label>
  )
}

/** what you type sits on a line, lit while you type */
export const inputCls = 'fld'

/** What a field for names and searches wants from the phone: no contact autofill and no autocorrect. */
export const plainText = { autoComplete: 'off', autoCorrect: 'off', spellCheck: false } as const

/**
 * Focus a field as it appears, without iOS sliding the page to it (as `autoFocus` does, even while a sheet is
 * still sliding up): the keyboard watcher brings it into view inside its sheet (data/keyboard.ts).
 */
export function useAutoFocus<T extends HTMLElement>(on = true) {
  const ref = useRef<T>(null)
  const first = useRef(on)
  useLayoutEffect(() => {
    if (first.current) ref.current?.focus({ preventScroll: true })
  }, [])
  return ref
}

/** A search box: the phone's return key says Search and puts the keyboard away, so the list shows in full. */
export function SearchField({ value, onChange, label = 'Search' }: { value: string; onChange: (v: string) => void; label?: string }) {
  return (
    <div className="relative">
      <Glyph name="search" size={19} className="pointer-events-none absolute left-0 top-1/2 -translate-y-1/2 text-fg-3" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        placeholder="Search"
        aria-label={label}
        enterKeyHint="search"
        autoCapitalize="none"
        {...plainText}
        className="fld pl-8"
      />
    </div>
  )
}

/** A number you type, on a short line. It lets you type "72." on the way to "72.5". */
export function NumInput({
  value,
  placeholder,
  onChange,
  decimal,
  label,
}: {
  value?: number
  placeholder?: string
  onChange: (v: number | undefined) => void
  decimal?: boolean
  label: string
}) {
  const [draft, setDraft] = useState(value === undefined ? '' : String(value))
  const focused = useRef(false)
  useEffect(() => {
    if (!focused.current) setDraft(value === undefined ? '' : String(value))
  }, [value])
  return (
    <input
      aria-label={label}
      inputMode={decimal ? 'decimal' : 'numeric'}
      enterKeyHint="done"
      value={draft}
      placeholder={placeholder}
      onFocus={(e) => {
        focused.current = true
        e.currentTarget.select()
      }}
      onBlur={() => {
        focused.current = false
        setDraft(value === undefined ? '' : String(value))
      }}
      onChange={(e) => {
        const t = e.target.value.replace(',', '.')
        if (!(decimal ? /^\d*\.?\d{0,2}$/ : /^\d*$/).test(t)) return
        setDraft(t)
        onChange(t === '' || t === '.' ? undefined : Number(t))
      }}
      className="fld n"
    />
  )
}
