import { useState } from 'react'
import { Sheet } from '../../components/ui/Sheet'
import { Lit, Stepper } from '../../components/ui/bits'
import { useStore } from '../../data/store'
import { useUi } from '../../data/ui'
import { useWorld } from '../../data/world'
import { uid } from '../../lib/rng'

export function LogBodySheet() {
  const sheet = useUi((s) => s.sheet)
  const close = useUi((s) => s.close)
  const open = sheet?.type === 'logBody'
  return (
    <Sheet open={open} onClose={close} title="Weigh in" hue="body">
      {open && <Form />}
    </Sheet>
  )
}

function Form() {
  const w = useWorld()
  const add = useStore((s) => s.addBody)
  const close = useUi((s) => s.close)
  const say = useUi((s) => s.say)
  const before = w.body.find((b) => b.weightKg)?.weightKg
  const [kg, setKg] = useState(before ?? 75)

  const save = () => {
    add({ id: `b-${uid()}`, date: new Date().toISOString(), weightKg: kg, source: 'manual' })
    say(`Weighed in at ${kg.toFixed(1)} kg`)
    close()
  }

  return (
    <>
      <div className="wg">
        <span className="lab">This morning</span>
        <Stepper value={kg} onChange={setKg} min={20} max={300} step={0.1} label="weight" size="xl" unit="kg" format={(v) => v.toFixed(1)} />
        {before && <span className="lab">Last time {before.toFixed(1)} kg</span>}
      </div>
      <Lit onClick={save} ctr>
        Save
      </Lit>
    </>
  )
}
