// Plans fog of war's loops away from the screen: Vienna's streets (sent by the screen, which has them already) and the
// ways (fetched here, the first time) are read once, and what each way would light is kept between plans.
import { streetsOf } from '../lib/fog'
import { planLoops, plannerOf, waysOf, type Loop, type Planner } from '../lib/fogRoute'
import waysUrl from './vienna-ways.txt?url'

export interface Ask {
  id: number
  /** src/data/vienna.txt, with the first ask a worker gets */
  streets?: string
  /** how many runs lit each piece of street (`Fog.runs`) */
  lit: Uint16Array
  home: [number, number]
  km: number
  seed: number
}
export interface Answer {
  id: number
  /** none when the ways couldn't be had (offline the first time) */
  loops?: Loop[]
}

let streets: string | undefined
let planner: Promise<Planner> | undefined
const scope = self as unknown as { onmessage: (e: MessageEvent<Ask>) => void; postMessage: (a: Answer) => void }
scope.onmessage = async ({ data: { id, streets: text, lit, home, km, seed } }) => {
  streets ??= text
  try {
    planner ??= fetch(waysUrl)
      .then((r) => {
        if (!r.ok) throw new Error(`${r.status}`)
        return r.text()
      })
      .then((ways) => plannerOf(waysOf(ways), streetsOf(streets!)))
    scope.postMessage({ id, loops: planLoops(await planner, lit, home, km, seed) })
  } catch {
    planner = undefined
    scope.postMessage({ id })
  }
}
