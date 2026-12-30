import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { Glyph } from '../../components/icons/Glyph'
import { Sprite } from '../../components/light/Sprite'
import { Sheet } from '../../components/ui/Sheet'
import { Lit, Row, Rows, Segmented, Stepper, inputCls, plainText } from '../../components/ui/bits'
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
    <Sheet open={open} onClose={close} hue="football" title={open && sheet.matchId ? 'Edit match' : training ? 'Training' : 'Match'}>
      {open && <Form key={(sheet.activityId ?? '') + (sheet.matchId ?? '')} activityId={sheet.activityId} matchId={sheet.matchId} />}
    </Sheet>
  )
}

/** a recording in a line: when, how far, and its sprints (how long, before its stream's been read) */
const about = (a: Activity) => [fmt(a.start, 'EEE d MMM'), `${km(a.distanceM, 1)} km`, a.football ? `${a.football.sprints} sprints` : dur(a.durationS)].join(' · ')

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
  // the recording is a row; a tap on it lists the others, and No watch
  const [picking, setPicking] = useState(false)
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

  const pickRecording = (id?: string) => {
    setLinked(id)
    setPicking(false)
    // training is a recording's: with no watch it's a game again
    if (!id && training) pickFormat(editing?.format ?? usualFormat)
  }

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

  const others = candidates.filter((a) => a.id !== linked)
  return (
    <>
      {(linkedAct || candidates.length > 0) && (
        <Rows>
          <Row
            onClick={() => setPicking(!picking)}
            lead={linkedAct && <Sprite name={training ? 'cone' : 'ball'} id={linkedAct.id} />}
            title={linkedAct ? linkedAct.name : 'No watch'}
            sub={linkedAct && about(linkedAct)}
            mid={<Glyph name={picking ? 'up' : 'down'} size={18} />}
            chev={false}
          />
          {picking && others.map((a) => <Row key={a.id} onClick={() => pickRecording(a.id)} lead={<Sprite name="ball" id={a.id} />} title={a.name} sub={about(a)} chev={false} />)}
          {picking && linked && <Row onClick={() => pickRecording()} title="No watch" chev={false} className="nolead" />}
        </Rows>
      )}

      <div className="lab">Format</div>
      <Segmented<Format | 'training'>
        kind="pick"
        value={format}
        onChange={pickFormat}
        options={[...FORMATS.map((f) => ({ value: f, label: `${f}s` })), ...(linked ? [{ value: 'training' as const, label: 'Training' }] : [])]}
      />

      {!training && (
        <>
          {/* the score, as it's read out: a side's name on its line and what it scored at the end of it; then yours */}
          <div className="lab">Your team</div>
          <div className="side">
            <input
              className={inputCls}
              aria-label="Your team"
              value={team}
              onChange={(e) => {
                setTeam(e.target.value)
                setTeamTyped(true)
              }}
              autoCapitalize="words"
              {...plainText}
            />
            <Stepper label="goals for your team" value={scoreFor} onChange={setFor} />
          </div>
          <div className="lab">Against</div>
          <div className="side">
            <input className={inputCls} aria-label="Who you played" value={opponent} onChange={(e) => setOpponent(e.target.value)} autoCapitalize="words" {...plainText} />
            <Stepper label="goals against" value={scoreAgainst} onChange={setAgainst} />
          </div>
          <div className="side gap">
            <span className="lab">Your goals</span>
            <Stepper label="goals" value={goals} onChange={setGoals} />
          </div>
          <div className="side">
            <span className="lab">Assists</span>
            <Stepper label="assists" value={assists} onChange={setAssists} />
          </div>
          {tooMany && <p className="bad text-[14px] font-medium">More than your team scored</p>}

          <div className="lab">Where you played</div>
          <Segmented
            kind="pick"
            value={position}
            onChange={(v) => {
              setPosition(v)
              setPositionPicked(true)
            }}
            options={POSITIONS.map((x) => ({ value: x.key, label: x.label }))}
          />

          <div className="lab felt">
            How it felt<b>{FEEL[feel]}</b>
          </div>
          <input
            type="range"
            min={1}
            max={10}
            step={1}
            value={feel}
            onChange={(e) => setFeel(Number(e.target.value))}
            aria-label="How it felt, 1 to 10"
            aria-valuetext={FEEL[feel]}
            className="feel"
            style={{ '--p': `${((feel - 1) / 9) * 100}%` } as CSSProperties}
          />

          <PointsEditor points={points} onChange={setPoints} suggestions={suggestions} />

          <div className="lab">Notes</div>
          <textarea className={inputCls} rows={2} aria-label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </>
      )}

      <Lit onClick={submit} disabled={busy} ctr className="gap2">
        {training ? 'Save as training' : 'Save'}
      </Lit>
    </>
  )
}
