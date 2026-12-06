import { ArrowLeftRight } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { Sheet } from '../../components/ui/Sheet'
import { Segmented, Stepper, inputCls } from '../../components/ui/bits'
import { useStore } from '../../data/store'
import type { Activity, Format, Match, MatchPoint, Position } from '../../data/types'
import { useUi } from '../../data/ui'
import { loadFootballAnalysis, useWorld } from '../../data/world'
import { FEEL, FORMATS, POSITIONS, baselineFor, formatOf, rateMatch, suggestPoints, usualOf } from '../../lib/football'
import { dur, fmt, km } from '../../lib/format'
import { uid } from '../../lib/rng'
import { PointsEditor } from './PointsEditor'
import { rowsFor } from './season'

export function LogMatchSheet() {
  const sheet = useUi((s) => s.sheet)
  const close = useUi((s) => s.close)
  const open = sheet?.type === 'logMatch'
  // a session you said was training opens as one
  const training = useStore((s) => open && !sheet.matchId && !!sheet.activityId && s.training.includes(sheet.activityId))
  return (
    <Sheet open={open} onClose={close} title={open && sheet.matchId ? 'Edit match' : training ? 'Training' : 'Log a match'}>
      {open && <Form key={(sheet.activityId ?? '') + (sheet.matchId ?? '')} activityId={sheet.activityId} matchId={sheet.matchId} />}
    </Sheet>
  )
}

function Form({ activityId, matchId }: { activityId?: string; matchId?: string }) {
  const w = useWorld()
  const saveMatch = useStore((s) => s.saveMatch)
  const saveTraining = useStore((s) => s.saveTraining)
  const close = useUi((s) => s.close)
  const say = useUi((s) => s.say)
  const showReveal = useUi((s) => s.showReveal)
  const nav = useNavigate()
  const { pathname } = useLocation()
  const editing = matchId ? w.matches.find((m) => m.id === matchId) : undefined

  // your latest recordings not rated yet, and not training, besides the one this is for, however old
  const candidates = useMemo(() => {
    const recent = w.activities.filter((a) => a.sport === 'football').slice(0, 8)
    const own = [activityId, editing?.activityId].flatMap((id) => (id && !recent.some((a) => a.id === id) && w.byId.get(id)) || [])
    return [...recent, ...own].filter(
      (a) => a.id === activityId || a.id === editing?.activityId || (!a.training && (!w.matchByActivity.has(a.id) || w.matchByActivity.get(a.id)?.id === matchId)),
    )
  }, [w, activityId, editing, matchId])

  const [linked, setLinked] = useState<string | undefined>(editing?.activityId ?? activityId ?? candidates.find((a) => !w.matchByActivity.has(a.id))?.id)
  const linkedAct = linked ? w.byId.get(linked) : undefined
  // what you usually play, from your games: there are no football settings
  const usual = useMemo(() => usualOf(w.matches), [w])
  const usualFormat = usual.format ?? 11
  const guess = (a?: Activity) => (a ? formatOf(a, w.matches, w.matchByActivity, usualFormat) : usualFormat)
  // the side and position you last had in this format, since an 11s club and a 7s team usually differ
  const lastIn = (f: Format) => w.matches.find((m) => m.format === f)
  const teamFor = (f: Format) => lastIn(f)?.team ?? usual.team ?? 'My team'
  // training has no format, side or position: they start as the game's would
  const startFormat = editing?.format ?? guess(linkedAct)
  const [format, setFormat] = useState<Format | 'training'>(!editing && linkedAct?.training ? 'training' : startFormat)
  const training = format === 'training'
  const [team, setTeam] = useState(editing?.team ?? teamFor(startFormat))
  const [teamTyped, setTeamTyped] = useState(!!editing)
  const [opponent, setOpponent] = useState(editing?.opponent ?? '')
  const [scoreFor, setFor] = useState(editing?.scoreFor ?? 0)
  const [scoreAgainst, setAgainst] = useState(editing?.scoreAgainst ?? 0)
  const [goals, setGoals] = useState(editing?.goals ?? 0)
  const [assists, setAssists] = useState(editing?.assists ?? 0)
  const [position, setPosition] = useState<Position>(editing?.position ?? lastIn(startFormat)?.position ?? usual.position ?? 'MID')
  const [positionPicked, setPositionPicked] = useState(!!editing)
  const [points, setPoints] = useState<MatchPoint[]>(editing?.points ?? [])
  const [feel, setFeel] = useState(editing?.feel ?? 6)
  const [notes, setNotes] = useState(editing?.notes ?? '')
  const [busy, setBusy] = useState(false)

  const pickFormat = (f: Format | 'training') => {
    setFormat(f)
    if (f === 'training') return
    if (!teamTyped) setTeam(teamFor(f))
    if (!positionPicked) setPosition(lastIn(f)?.position ?? usual.position ?? 'MID')
  }

  useEffect(() => {
    // only when you pick a different recording
    if (!editing && linkedAct) pickFormat(linkedAct.training ? 'training' : guess(linkedAct))
  }, [linked, editing])

  const suggestions = useMemo(() => suggestPoints(w.matches.filter((m) => m.id !== matchId)), [w, matchId])
  const tooMany = goals + assists > scoreFor

  async function submit() {
    if (format === 'training') {
      if (!linkedAct) return
      // a game rated before goes, and the report it had with it
      saveTraining(linkedAct.id, editing?.id)
      close()
      if (editing && pathname === `/match/${editing.id}`) nav(`/activity/${linkedAct.id}`, { replace: true })
      else if (!linkedAct.training && pathname !== `/activity/${linkedAct.id}`) say('Saved as training. It’s in All activity')
      return
    }
    setBusy(true)
    const act = linked ? w.byId.get(linked) : undefined
    const analysis = act ? await loadFootballAnalysis(act, w) : null
    const date = act?.start ?? editing?.date ?? new Date().toISOString()
    const history = rowsFor(
      w,
      w.matches.filter((m) => m.id !== editing?.id && m.date < date),
    )
    const baseline = baselineFor(format, history)
    const { rating, breakdown } = rateMatch({ format, scoreFor, scoreAgainst, goals, assists, points, position, feel, analysis: analysis ?? undefined, baseline })
    const m: Match = {
      id: editing?.id ?? `m-${uid()}`,
      activityId: act?.id,
      date,
      format,
      team: team.trim() || 'My team',
      opponent: opponent.trim() || 'Opposition',
      scoreFor,
      scoreAgainst,
      goals,
      assists,
      points,
      position,
      feel,
      notes: notes.trim() || undefined,
      flip: editing?.flip,
      rating,
      breakdown,
      createdAt: editing?.createdAt ?? new Date().toISOString(),
    }
    saveMatch(m)
    setBusy(false)
    close()
    setTimeout(() => showReveal(m.id), 260)
  }

  return (
    <div className="flex flex-col gap-7 pb-2">
      <div>
        <div className="label mb-2.5">Watch recording</div>
        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
          {candidates.map((a) => (
            <button
              key={a.id}
              onClick={() => setLinked(a.id)}
              className={`press min-w-[150px] shrink-0 rounded-[18px] p-3.5 text-left transition-colors ${linked === a.id ? 'bg-fg text-ink-0' : 'bg-ink-2'}`}
            >
              <span className={`block text-[12.5px] font-semibold ${linked === a.id ? 'text-ink-0/60' : 'text-fg-3'}`}>{fmt(a.start, 'EEE d MMM')}</span>
              <span className="mt-1.5 block truncate text-[15px] font-bold leading-tight">{a.name}</span>
              <span className={`mt-0.5 block text-[13px] font-medium ${linked === a.id ? 'text-ink-0/60' : 'text-fg-3'}`}>
                {dur(a.durationS)} · {km(a.distanceM, 1)} km
              </span>
            </button>
          ))}
          <button
            onClick={() => {
              setLinked(undefined)
              // training is a recording's: with no watch it's a game again
              if (training) pickFormat(editing?.format ?? usualFormat)
            }}
            className={`press min-w-[130px] shrink-0 rounded-[18px] p-3.5 text-left transition-colors ${!linked ? 'bg-fg text-ink-0' : 'bg-ink-2'}`}
          >
            <span className={`text-[12.5px] font-semibold ${!linked ? 'text-ink-0/60' : 'text-fg-3'}`}>No watch</span>
            <span className={`mt-1.5 block text-[13.5px] leading-snug ${!linked ? 'text-ink-0' : 'text-fg-2'}`}>Rate it from what you log</span>
          </button>
        </div>
      </div>

      <div>
        <div className="label mb-2.5">Format</div>
        <Segmented<Format | 'training'>
          size="sm"
          value={format}
          onChange={pickFormat}
          options={[...FORMATS.map((f) => ({ value: f, label: `${f}s` })), ...(linked ? [{ value: 'training' as const, label: 'Training', grow: 1.6 }] : [])]}
        />
      </div>

      {!training && (
        <>
          <div className="ruled py-5">
            <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-2">
              <div className="flex flex-col items-center gap-3">
                <input
                  aria-label="Your team"
                  value={team}
                  onChange={(e) => {
                    setTeam(e.target.value)
                    setTeamTyped(true)
                  }}
                  placeholder="Your team"
                  className="display w-full bg-transparent text-center text-[17px] font-bold text-fg placeholder:text-fg-4 focus:outline-none"
                />
                <Stepper value={scoreFor} onChange={setFor} big stack />
              </div>
              <button
                aria-label="Swap team names"
                onClick={() => (setTeam(opponent), setOpponent(team), setTeamTyped(true))}
                className="press -mt-1 grid h-8 w-8 place-items-center rounded-full text-fg-3"
              >
                <ArrowLeftRight size={15} strokeWidth={1.75} />
              </button>
              <div className="flex flex-col items-center gap-3">
                <input
                  aria-label="Opponent"
                  value={opponent}
                  onChange={(e) => setOpponent(e.target.value)}
                  placeholder="Opponent"
                  className="display w-full bg-transparent text-center text-[17px] font-bold text-fg-2 placeholder:text-fg-4 focus:outline-none"
                />
                <Stepper value={scoreAgainst} onChange={setAgainst} big stack />
              </div>
            </div>
          </div>

          <div className="-mt-2 grid grid-cols-2 gap-2">
            <Stepper label="Your goals" value={goals} onChange={setGoals} />
            <Stepper label="Assists" value={assists} onChange={setAssists} />
          </div>
          {tooMany && <p className="-mt-4 text-[13.5px] text-bad">That’s more goals and assists than your team scored. Check the score.</p>}

          <div>
            <div className="label mb-2.5">Where you played</div>
            <Segmented
              size="sm"
              value={position}
              onChange={(v) => {
                setPosition(v)
                setPositionPicked(true)
              }}
              options={POSITIONS.map((x) => ({ value: x.key, label: x.label }))}
            />
          </div>

          <div>
            <div className="label mb-2.5">How it went</div>
            <PointsEditor points={points} onChange={setPoints} suggestions={suggestions} />
          </div>

          <div>
            <div className="flex items-baseline justify-between gap-3">
              <span className="label">How did you play?</span>
              <span className="display text-[19px] font-bold leading-none">{FEEL[feel]}</span>
            </div>
            <input
              type="range"
              min={1}
              max={10}
              step={1}
              value={feel}
              onChange={(e) => setFeel(Number(e.target.value))}
              aria-label="How did you play, 1 to 10"
              className="feel mt-3 w-full"
              style={{ ['--p' as string]: `${((feel - 1) / 9) * 100}%` }}
            />
            <div className="mt-1 flex justify-between text-[12px] tabular-nums text-fg-4">
              <span>1</span>
              <span>{feel}/10</span>
              <span>10</span>
            </div>
          </div>

          <div>
            <div className="label mb-2.5">Anything else</div>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="Calf was tight, pitch was a swamp…" className={`${inputCls} h-auto py-3`} />
          </div>
        </>
      )}

      <button onClick={submit} disabled={busy} className="btn-primary w-full disabled:opacity-60">
        {training ? 'Save as training' : busy ? 'Crunching…' : editing ? 'Save and re-rate' : 'Rate my game'}
      </button>
    </div>
  )
}
