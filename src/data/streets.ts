// Vienna's streets for the run map, loaded with the map rather than with the app, and only once a run has been there.

import { useEffect, useMemo, useState } from 'react'
import { aroundVienna, streetsOf, type Streets } from '../lib/streets'
import type { Activity } from './types'

let streets: Streets | undefined
let loading: Promise<Streets> | undefined
const load = () =>
  (loading ??= import('./vienna.txt?raw').then(
    (m) => (streets = streetsOf(m.default)),
    (e) => {
      // offline the first time: try again next time
      loading = undefined
      throw e
    },
  ))

/** Vienna's streets, once one of these runs was around the city: undefined while they load or when none was. */
export function useStreets(activities: Activity[]): Streets | undefined {
  const near = useMemo(() => activities.some(aroundVienna), [activities])
  const [net, setNet] = useState(streets)
  useEffect(() => {
    if (!near || net) return
    let alive = true
    load().then(
      (s) => alive && setNet(s),
      () => undefined,
    )
    return () => {
      alive = false
    }
  }, [near, net])
  return near ? net : undefined
}
