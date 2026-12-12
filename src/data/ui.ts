import { create } from 'zustand'
import { useStore } from './store'

export type SheetState =
  | { type: 'log' }
  | { type: 'logMatch'; activityId?: string; matchId?: string }
  | { type: 'logBody' }
  // a new exercise of your own; one you have is changed on its page
  | { type: 'exercise'; name?: string; onSaved?: (id: string) => void }
  // `many` keeps the sheet open while you build a workout, so several can go in at one sitting
  | { type: 'pickExercise'; onPick: (id: string) => void; many?: boolean }

interface Ui {
  sheet: SheetState | null
  reveal: string | null
  workoutOpen: boolean
  toast: { id: number; text: string; undo?: () => void } | null
  open: (s: SheetState) => void
  close: () => void
  showReveal: (matchId: string | null) => void
  setWorkoutOpen: (v: boolean) => void
  /** say something for a moment; with `undo`, a way back from what was just done, for a little longer */
  say: (text: string, undo?: () => void) => void
}

export const useUi = create<Ui>()((set) => ({
  sheet: null,
  reveal: null,
  workoutOpen: false,
  toast: null,
  open: (sheet) => set({ sheet }),
  close: () => set({ sheet: null }),
  showReveal: (reveal) => set({ reveal }),
  setWorkoutOpen: (workoutOpen) => set({ workoutOpen }),
  say: (text, undo) => {
    const id = Date.now()
    set({ toast: { id, text, undo } })
    setTimeout(() => set((s) => (s.toast?.id === id ? { toast: null } : {})), undo ? 5000 : 2600)
  },
}))

/** Stop asking to rate a game, and say where it still lives. */
export function useSkipRating() {
  const skip = useStore((s) => s.skipRating)
  const say = useUi((s) => s.say)
  return (activityId: string) => {
    skip(activityId)
    say('Skipped. It’s still in All activity')
  }
}
