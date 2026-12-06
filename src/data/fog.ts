// Fog of war's streets: Vienna's, loaded with the screens that show them rather than with the app, and lit from the
// runs once however many screens ask.

import { useEffect, useMemo, useState } from 'react'
import { aroundVienna, fogOf, streetsOf, type Fog, type Streets } from '../lib/fog'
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

let lit: { activities: Activity[]; fog: Fog } | undefined

export interface Vienna {
  streets: Streets
  fog: Fog
}

/** Fog of war for these activities: undefined while Vienna's streets load, null when no run went along one. */
export function useFog(activities: Activity[]): Vienna | null | undefined {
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
  return useMemo(() => {
    if (!near) return null
    if (!net) return undefined
    if (lit?.activities !== activities) lit = { activities, fog: fogOf(net, activities) }
    return lit.fog.ran ? { streets: net, fog: lit.fog } : null
  }, [near, net, activities])
}
