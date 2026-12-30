import { useMemo, useState } from 'react'
import { Glyph } from '../../components/icons/Glyph'
import { Sheet } from '../../components/ui/Sheet'
import { Field, Lit, Row, Rows, SearchField, Segmented, inputCls, plainText, useAutoFocus } from '../../components/ui/bits'
import { EQUIPMENT, KINDS, MUSCLES } from '../../data/exercises'
import { useStore } from '../../data/store'
import type { Equipment, ExerciseKind, Muscle } from '../../data/types'
import { useUi } from '../../data/ui'
import { useWorld } from '../../data/world'
import { fmtKg, historyFor } from '../../lib/lift'
import { uid } from '../../lib/rng'
import { AddRow, EQUIPMENT_LABEL, MUSCLE_LABEL, StepBox } from './parts'

/** the steps a lift's weight can go up by */
const INCREMENTS = [1, 1.25, 2, 2.5, 4, 5, 10]
/** the step a new exercise goes up by until you pick one: what that kit usually comes in */
const STEP: Record<Equipment, number> = { barbell: 2.5, dumbbell: 2, machine: 5, cable: 2.5, kettlebell: 4, band: 2.5, bodyweight: 2.5, other: 2.5 }
/** the range a new exercise starts from, reps or seconds, until three sessions say what yours is */
const START_RANGE: Record<ExerciseKind, [number, number]> = { weight: [8, 12], 'weighted-bodyweight': [5, 10], bodyweight: [8, 15], duration: [20, 45] }

const optionsOf = <T extends string>(list: { key: T; label: string }[]) => list.map((o) => ({ value: o.key, label: o.label }))

/** Make an exercise of your own. One you have is changed on its page. */
export function ExerciseSheet() {
  const sheet = useUi((s) => s.sheet)
  const close = useUi((s) => s.close)
  const open = sheet?.type === 'exercise'
  return (
    <Sheet open={open} onClose={close} title="New exercise" hue="lift">
      {open && <ExerciseForm initialName={sheet.name} onSaved={sheet.onSaved} />}
    </Sheet>
  )
}

/**
 * A lift's weight step, a step of the ones a gym's kit comes in either way: on a lift's page, and on a new exercise.
 */
export function WeightStep({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const smaller = [...INCREMENTS].reverse().find((v) => v < value)
  const bigger = INCREMENTS.find((v) => v > value)
  return (
    <div className="row">
      <span className="m">
        <b>Weight step</b>
      </span>
      <StepBox
        value={fmtKg(value)}
        unit="kg"
        less="A smaller weight step"
        more="A bigger weight step"
        onLess={smaller === undefined ? undefined : () => onChange(smaller)}
        onMore={bigger === undefined ? undefined : () => onChange(bigger)}
      />
    </div>
  )
}

/** What a lift works: its main muscle, and the ones that help it, half a set each in a programme's week. */
export function MusclePicks({ muscle, also, onChange }: { muscle: Muscle; also: Muscle[]; onChange: (muscle: Muscle, also: Muscle[]) => void }) {
  return (
    <>
      <div className="lab">Main muscle</div>
      <Segmented
        kind="wrap"
        value={muscle}
        options={optionsOf(MUSCLES)}
        onChange={(m) =>
          onChange(
            m,
            also.filter((x) => x !== m),
          )
        }
      />
      <div className="lab">Also works</div>
      {/* a pick of several: each one picked is lit */}
      <div className="seg pick wrap mpick">
        {MUSCLES.filter((m) => m.key !== muscle && m.key !== 'full').map((m) => {
          const on = also.includes(m.key)
          return (
            <button key={m.key} aria-pressed={on} onClick={() => onChange(muscle, on ? also.filter((x) => x !== m.key) : [...also, m.key])} className={on ? 'on' : undefined}>
              {m.label}
            </button>
          )
        })}
      </div>
    </>
  )
}

function ExerciseForm({ initialName, onSaved }: { initialName?: string; onSaved?: (id: string) => void }) {
  const w = useWorld()
  const saveExercise = useStore((s) => s.saveExercise)
  const close = useUi((s) => s.close)
  const say = useUi((s) => s.say)
  const [name, setName] = useState(initialName ?? '')
  const [muscle, setMuscle] = useState<Muscle>('chest')
  // the muscles that help: half a set each in a programme's week
  const [also, setAlso] = useState<Muscle[]>([])
  const [equipment, setEquipment] = useState<Equipment>('dumbbell')
  const [kind, setKind] = useState<ExerciseKind>('weight')
  const [increment, setInc] = useState(STEP.dumbbell)
  // its step follows its kit until you pick one
  const [stepPicked, setStepPicked] = useState(false)
  const [notes, setNotes] = useState('')
  const nameRef = useAutoFocus<HTMLInputElement>()
  const weighted = kind === 'weight' || kind === 'weighted-bodyweight'
  const clash = w.exercises.some((e) => e.name.toLowerCase() === name.trim().toLowerCase())
  const pickEquipment = (e: Equipment) => {
    setEquipment(e)
    if (!stepPicked) setInc(STEP[e])
  }

  const save = () => {
    const id = `custom-${name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')}-${uid().slice(0, 4)}`
    // the range it starts from, until its sessions say what yours is (`habitsOf`)
    saveExercise({
      id,
      custom: true,
      name: name.trim(),
      muscle,
      secondary: also.filter((m) => m !== muscle),
      equipment,
      kind,
      targetRpe: 8,
      increment: weighted ? increment : 0,
      notes: notes.trim() || undefined,
      repRange: START_RANGE[kind],
    })
    say(`${name.trim()} added`)
    close()
    onSaved?.(id)
  }

  return (
    <>
      {/* no "Name" label: iOS offers your contact card to anything called that */}
      <input
        ref={nameRef}
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        aria-label="Exercise"
        aria-invalid={clash || undefined}
        enterKeyHint="done"
        autoCapitalize="sentences"
        {...plainText}
        className={inputCls}
      />
      {clash && <p className="under l bad">Already in your list</p>}

      <div className="lab">Tracked as</div>
      <Segmented kind="wrap" value={kind} options={optionsOf(KINDS)} onChange={setKind} />

      <MusclePicks
        muscle={muscle}
        also={also}
        onChange={(m, a) => {
          setMuscle(m)
          setAlso(a)
        }}
      />

      <div className="lab">Equipment</div>
      <Segmented kind="wrap" value={equipment} options={optionsOf(EQUIPMENT)} onChange={pickEquipment} />

      {weighted && (
        <Rows className="gap">
          <WeightStep
            value={increment}
            onChange={(v) => {
              setInc(v)
              setStepPicked(true)
            }}
          />
        </Rows>
      )}

      <Field label="Notes">
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} autoComplete="off" className={inputCls} />
      </Field>

      <Lit ctr className="gap2" disabled={!name.trim() || clash} onClick={save}>
        Add exercise
      </Lit>
    </>
  )
}

/** Search the library and pick one, or make a new one on the spot. */
export function PickExerciseSheet() {
  const sheet = useUi((s) => s.sheet)
  const close = useUi((s) => s.close)
  const open = sheet?.type === 'pickExercise'
  const many = open && !!sheet.many
  return (
    <Sheet open={open} onClose={close} title={many ? 'Add exercises' : 'Add exercise'} hue="lift" full>
      {open && <Picker onPick={sheet.onPick} many={many} />}
    </Sheet>
  )
}

function Picker({ onPick, many }: { onPick: (id: string) => void; many: boolean }) {
  const w = useWorld()
  const close = useUi((s) => s.close)
  const openSheet = useUi((s) => s.open)
  const [q, setQ] = useState('')
  const [muscle, setMuscle] = useState<Muscle | 'all'>('all')
  // what's gone in while the sheet has been open, so each is ticked and can't go in twice
  const [added, setAdded] = useState<string[]>([])
  const last = useMemo(() => new Map(w.exercises.map((e) => [e.id, historyFor(e.id, w.workouts)[0]?.date ?? ''])), [w])
  const list = w.exercises
    .filter((e) => (muscle === 'all' || e.muscle === muscle) && e.name.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => (last.get(b.id) ?? '').localeCompare(last.get(a.id) ?? '') || a.name.localeCompare(b.name))
  return (
    <>
      <SearchField value={q} onChange={setQ} label="Search exercises" />
      <Segmented kind="pick" value={muscle} options={[{ value: 'all' as const, label: 'All' }, ...optionsOf(MUSCLES)]} onChange={setMuscle} />
      <Rows tight>
        <AddRow onClick={() => openSheet({ type: 'exercise', name: q.trim() || undefined, onSaved: onPick })}>New exercise{q.trim() ? `: ${q.trim()}` : ''}</AddRow>
        {list.map((e) => {
          const done = added.includes(e.id)
          return (
            <Row
              key={e.id}
              onClick={
                done
                  ? undefined
                  : () => {
                      onPick(e.id)
                      if (many) setAdded((x) => [...x, e.id])
                      else close()
                    }
              }
              title={e.name}
              sub={`${MUSCLE_LABEL[e.muscle]} · ${EQUIPMENT_LABEL[e.equipment]}`}
              value={done ? <Glyph name="check" size={20} width={2.2} className="inline" /> : undefined}
              valueClass="text-hue-2"
              chev={false}
            />
          )
        })}
      </Rows>
    </>
  )
}
