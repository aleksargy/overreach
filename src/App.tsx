import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createBrowserRouter, createMemoryRouter, Navigate, RouterProvider, ScrollRestoration, useLocation, useNavigationType, useOutlet, type RouteObject } from 'react-router'
import { Boot } from './components/light/Boot'
import { TabBar, TABS } from './components/TabBar'
import { refresh } from './data/api'
import { useStore } from './data/store'
import { useUi } from './data/ui'
import { BodyScreen } from './screens/body/BodyScreen'
import { LogBodySheet } from './screens/body/LogBodySheet'
import { ActivityScreen } from './screens/feed/ActivityScreen'
import { FeedScreen } from './screens/feed/FeedScreen'
import { FootballScreen } from './screens/football/FootballScreen'
import { KitScreen } from './screens/football/KitScreen'
import { LogMatchSheet } from './screens/football/LogMatchSheet'
import { MatchReportScreen } from './screens/football/MatchReportScreen'
import { PlayerScreen } from './screens/football/PlayerScreen'
import { RatingReveal } from './screens/football/RatingReveal'
import { RunScreen } from './screens/run/RunScreen'
import { GhostScreen } from './screens/run/GhostScreen'
import { RunMapScreen } from './screens/run/RunMapScreen'
import { RaceReportScreen } from './screens/run/RaceReportScreen'
import { ExerciseScreen } from './screens/lift/ExerciseScreen'
import { ExerciseSheet, PickExerciseSheet } from './screens/lift/ExerciseSheets'
import { ExercisesScreen, LiftHistoryScreen, LiftScreen } from './screens/lift/LiftScreen'
import { RoutineScreen } from './screens/lift/RoutineScreen'
import { ProgrammeScreen } from './screens/lift/ProgrammeScreen'
import { MiniWorkoutBar, WorkoutOverlay } from './screens/lift/WorkoutOverlay'
import { WorkoutScreen } from './screens/lift/WorkoutScreen'
import { HelpScreen } from './screens/settings/HelpScreen'
import { SettingsScreen } from './screens/settings/SettingsScreen'
import { LogSheet } from './screens/today/LogSheet'
import { TodayScreen } from './screens/today/TodayScreen'

const routes: RouteObject[] = [
  {
    element: <Shell />,
    children: [
      { path: '/', element: <TodayScreen /> },
      { path: '/run', element: <RunScreen /> },
      { path: '/run/map', element: <RunMapScreen /> },
      { path: '/race/:id', element: <RaceReportScreen /> },
      { path: '/ghost/:id', element: <GhostScreen /> },
      { path: '/feed', element: <FeedScreen /> },
      { path: '/activity/:id', element: <ActivityScreen /> },
      { path: '/football', element: <FootballScreen /> },
      { path: '/football/player', element: <PlayerScreen /> },
      { path: '/football/kit', element: <KitScreen /> },
      { path: '/match/:id', element: <MatchReportScreen /> },
      { path: '/lift', element: <LiftScreen /> },
      { path: '/lift/workout/:id', element: <RoutineScreen /> },
      { path: '/lift/programme/:id', element: <ProgrammeScreen /> },
      { path: '/lift/exercises', element: <ExercisesScreen /> },
      { path: '/lift/exercise/:id', element: <ExerciseScreen /> },
      { path: '/lift/history', element: <LiftHistoryScreen /> },
      { path: '/lift/history/:id', element: <WorkoutScreen /> },
      { path: '/body', element: <BodyScreen /> },
      { path: '/settings', element: <SettingsScreen /> },
      { path: '/help', element: <HelpScreen /> },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]

// The preview build lives in a sandboxed frame with no real URL to route on,
// so it keeps history in memory. Only a bare #token survives the frame, so
// #run, #football, #body, #feed, #lift, #prefs or #help picks the first screen.
const PREVIEW_START: Record<string, string> = { run: '/run', feed: '/feed', football: '/football', lift: '/lift', body: '/body', prefs: '/settings', help: '/help' }
const preview = import.meta.env.VITE_PREVIEW === '1'
// a typed address with a slash at the end is the same screen, and the tabs go by the one without
if (!preview && /.\/$/.test(location.pathname)) history.replaceState(history.state, '', location.pathname.replace(/\/+$/, '') + location.search + location.hash)
const router = preview ? createMemoryRouter(routes, { initialEntries: [PREVIEW_START[location.hash.slice(1)] ?? '/'] }) : createBrowserRouter(routes)

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <RouterProvider router={router} />
      <Boot />
    </MotionConfig>
  )
}

/** the five tabs' own screens: everything else is pushed over one of them */
const TAB_PATHS = new Set(TABS.map((t) => t.to))

/**
 * A screen, and how it arrives: settled as it comes up and kept while it's there. A pick on it (a workout under the
 * ring, the feed's filter) or a second tap on its tab goes somewhere too, but the screen hasn't arrived again.
 */
function Arriving({ how, children }: { how: string; children: ReactNode }) {
  const [came] = useState(how)
  return <main className={came}>{children}</main>
}

function Shell() {
  const hydrated = useStore((s) => s.hydrated)
  const loc = useLocation()
  const type = useNavigationType()
  const outlet = useOutlet()
  const active = useStore((s) => !!s.active)
  const workoutOpen = useUi((s) => s.workoutOpen)
  const mini = active && !workoutOpen
  const tab = TAB_PATHS.has(loc.pathname)
  // the first screen rises into place like a tab's, whatever it is
  const first = useRef(true)
  const arrival = type === 'POP' && !first.current ? 'in-pop' : tab || first.current ? 'enter' : 'in-push'
  useEffect(() => {
    if (hydrated) first.current = false
  }, [hydrated, loc.pathname])

  // On a pushed screen the tab bar is away, and nothing keeps room for it.
  useLayoutEffect(() => {
    document.documentElement.toggleAttribute('data-deep', !tab)
  }, [tab])

  // Screens pad their bottom by this so the minimised workout never covers content.
  useEffect(() => {
    document.documentElement.style.setProperty('--mini-h', mini ? '62px' : '0px')
  }, [mini])

  // Pick up new Garmin data when the app opens or comes back to the foreground.
  useEffect(() => {
    if (!hydrated) return
    let last = 0
    const go = () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < 10 * 60_000) return
      last = Date.now()
      void refresh()
    }
    go()
    document.addEventListener('visibilitychange', go)
    return () => document.removeEventListener('visibilitychange', go)
  }, [hydrated])

  // until what's saved on the phone has been read there's only the dark, which the start-up plays over
  if (!hydrated) return null
  return (
    <>
      {TABS.map((t) => (
        <div key={t.hue} className={`fog h-${t.hue}`} />
      ))}
      <Arriving key={loc.pathname} how={arrival}>
        {outlet}
      </Arriving>
      <div className={mini ? 'foot kb-hide up' : 'foot kb-hide'} />
      <MiniWorkoutBar />
      <TabBar />
      <LogSheet />
      <LogMatchSheet />
      <LogBodySheet />
      <ExerciseSheet />
      <PickExerciseSheet />
      <WorkoutOverlay />
      <RatingReveal />
      <Toast />
      <ScrollRestoration />
    </>
  )
}

/** A word from the app, over the tabs for a moment: what was just done, and Undo where it can be. */
function Toast() {
  const toast = useUi((s) => s.toast)
  return (
    <AnimatePresence>
      {toast && (
        <motion.div
          key={toast.id}
          role="status"
          className="toast"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ type: 'spring', stiffness: 500, damping: 34 }}
        >
          {toast.text}
          {toast.undo && (
            <button
              className="press"
              onClick={() => {
                toast.undo?.()
                useUi.setState({ toast: null })
              }}
            >
              Undo
            </button>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  )
}
