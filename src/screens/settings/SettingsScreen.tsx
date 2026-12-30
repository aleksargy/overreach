import { useEffect, useRef, useState } from 'react'
import { Glyph, type GlyphName } from '../../components/icons/Glyph'
import { TABS } from '../../components/TabBar'
import { Screen } from '../../components/ui/Screen'
import { Field, IconBtn, Lit, Press, Quiet, Row, Rows, Section, Segmented, Toggle, inputCls, plainText } from '../../components/ui/bits'
import { APP_NAME } from '../../config'
import { ApiError, getStatus, syncAll, type ServerStatus } from '../../data/api'
import { useStore } from '../../data/store'
import type { Race, TabKey } from '../../data/types'
import { useUi } from '../../data/ui'
import { backupOf, counts, describe, readBackup } from '../../lib/backup'
import { ago, fmt } from '../../lib/format'
import { DISTANCES, formatGoal, parseGoal, typeGoal } from '../../lib/race'

export function SettingsScreen() {
  return (
    <Screen
      hue="today"
      back
      title="Settings"
      // how everything is worked out lives behind this, so the screens don't have to say
      actions={<IconBtn icon="info" label="How it works" to="/help" />}
    >
      <Profile />
      <Tabs />
      <RaceSettings />
      <Garmin />
      <Demo />
      <YourData />
      <footer className="appname">{APP_NAME}</footer>
    </Screen>
  )
}

/** a glyph leading a row, in the row's colour */
const lead = (name: GlyphName) => (
  <i className="tabi">
    <Glyph name={name} size={22} />
  </i>
)

/** Just what to call you: heart rates and zones come from the watch, and the match log remembers your team, format and position. */
function Profile() {
  const name = useStore((s) => s.profile.name)
  const set = useStore((s) => s.setProfile)
  return (
    <Section title="You">
      {/* no label that says "Name": iOS offers to fill in a contact */}
      <input value={name} onChange={(e) => set({ name: e.target.value })} aria-label="What to call you" autoCapitalize="words" {...plainText} className={inputCls} />
    </Section>
  )
}

/** Which tabs show. Today always does, being home and the way in here; a hidden tab leaves Today and the + sheet too. */
function Tabs() {
  const hidden = useStore((s) => s.profile.hiddenTabs) ?? []
  const set = useStore((s) => s.setProfile)
  const show = (key: TabKey, on: boolean) => set({ hiddenTabs: on ? hidden.filter((k) => k !== key) : [...hidden, key] })
  return (
    <Section title="Tabs">
      <Rows tight>
        {TABS.flatMap(({ key, label, glyph, hue }) =>
          key
            ? [<Row key={key} className={`h-${hue}`} lead={lead(glyph)} title={label} mid={<Toggle label={label} on={!hidden.includes(key)} onChange={(on) => show(key, on)} />} />]
            : [],
        )}
      </Rows>
    </Section>
  )
}

/** Off unless you're training for something: then Run has the countdown and your goal pace, and afterwards the result. */
function RaceSettings() {
  const race = useStore((s) => s.profile.race)
  const set = useStore((s) => s.setProfile)
  const [goal, setGoal] = useState(race?.goalS ? formatGoal(race.goalS) : '')
  const [typing, setTyping] = useState(false)
  const update = (patch: Partial<Race>) => race && set({ race: { ...race, ...patch } })
  const goalOk = typing || !goal || (race && parseGoal(goal, race.distanceM) !== undefined)
  return (
    <Section title="Race" className="h-run">
      <Rows tight>
        <Row
          title="Training for a race"
          mid={<Toggle label="Training for a race" on={!!race} onChange={(on) => set({ race: on ? { date: '', distanceM: 42_195 } : undefined })} />}
        />
      </Rows>
      {race && (
        <>
          <Segmented
            className="mt-2"
            value={race.distanceM}
            onChange={(m: number) => update({ distanceM: m, goalS: parseGoal(goal, m) })}
            options={DISTANCES.map((d) => ({ value: d.m as number, label: d.label }))}
          />
          <div className="two">
            <Field label="Date">
              <input type="date" value={race.date} onChange={(e) => update({ date: e.target.value })} className={`${inputCls} tabular-nums`} />
            </Field>
            <Field label="Goal time">
              <input
                value={goal}
                inputMode="numeric"
                autoComplete="off"
                placeholder={race.distanceM >= 21_000 ? '3:30:00' : '19:30'}
                aria-invalid={!goalOk}
                onFocus={() => setTyping(true)}
                onBlur={() => setTyping(false)}
                onChange={(e) => {
                  const text = typeGoal(e.target.value, race.distanceM)
                  setGoal(text)
                  update({ goalS: parseGoal(text, race.distanceM) })
                }}
                className={`${inputCls} tabular-nums`}
              />
            </Field>
          </div>
        </>
      )}
    </Section>
  )
}

const OFFLINE = 'Can’t reach the sync functions. They go live once the app is deployed to Netlify.'
const PREVIEW = import.meta.env.VITE_PREVIEW === '1'

/** What the server says about itself, checked whenever the passphrase settles. */
function useServerStatus(pass: string | undefined, bump: number) {
  const [st, setSt] = useState<{ ok?: ServerStatus; error?: string } | null>(null)
  useEffect(() => {
    if (!pass || PREVIEW) return setSt(null)
    let alive = true
    const t = setTimeout(() => {
      getStatus()
        .then((ok) => alive && setSt({ ok }))
        .catch((e: unknown) => {
          if (!alive) return
          const offline = !(e instanceof ApiError) || e.status === 404
          setSt({ error: offline ? OFFLINE : e.message })
        })
    }, 500)
    return () => {
      alive = false
      clearTimeout(t)
    }
  }, [pass, bump])
  return st
}

/**
 * Garmin is optional: without it the app holds what you log, on this phone. Until it's connected it's one line
 * and Connect; then how to connect, the passphrase and Sync now. Once it's connected it's one line again, with
 * Sync now beside it, and the rest comes back if a sync fails (a key that's run out, a passphrase that changed).
 */
function Garmin() {
  const sync = useStore((s) => s.sync)
  const setSync = useStore((s) => s.setSync)
  const garmin = useStore((s) => s.garmin)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<string | null>(null)
  const [bump, setBump] = useState(0)
  const [connecting, setConnecting] = useState(false)
  const server = useServerStatus(sync.passphrase, bump)
  const connected = !!sync.lastSync
  // the passphrase shows once you ask to connect, and stays until a sync has worked
  const setUp = (!connected && (connecting || !!sync.passphrase)) || sync.status === 'error'

  const run = async () => {
    setBusy(true)
    setProgress('Connecting…')
    try {
      const added = await syncAll((s) => setProgress(s.done ? 'Loading it into the app…' : s.message))
      setProgress(added ? `Done: ${added} new ${added === 1 ? 'activity' : 'activities'}` : 'Up to date')
    } catch (e) {
      setProgress(null)
      const offline = !(e instanceof ApiError) || e.status === 404
      setSync({ status: 'error', message: offline ? OFFLINE : e.message })
    } finally {
      setBusy(false)
      setBump((n) => n + 1)
    }
  }

  return (
    <Section title="Garmin">
      <Rows tight>
        <Row
          title={connected ? 'Connected' : 'Not connected'}
          sub={sync.lastSync ? `Last sync ${ago(sync.lastSync)}${garmin ? ` · ${garmin.activities.length} activities` : ''}` : undefined}
          mid={
            setUp ? undefined : connected ? (
              <Press icon="sync" onClick={run} disabled={busy || !sync.passphrase} className={busy ? 'spin' : ''}>
                {busy ? 'Syncing' : 'Sync now'}
              </Press>
            ) : (
              <Press onClick={() => setConnecting(true)}>Connect</Press>
            )
          }
        />
      </Rows>
      {/* how to connect, until it's connected, and again if a sync fails */}
      {setUp && (
        <>
          <ol className="how">
            <li>
              Make a Personal API key in{' '}
              <a href="https://connect.garmin.com/app/settings/personalApiToken" target="_blank" rel="noreferrer">
                Garmin Connect <Glyph name="ext" size={14} />
              </a>
              .
            </li>
            <li>
              In Netlify, add two environment variables: <code>GARMIN_PERSONAL_API_KEY</code> and a passphrase of your choice as <code>OVERREACH_PASSPHRASE</code>.
            </li>
            <li>Type the same passphrase here and sync. The key never leaves the server.</li>
          </ol>
          <Field label="Passphrase">
            <input type="password" autoComplete="current-password" value={sync.passphrase ?? ''} onChange={(e) => setSync({ passphrase: e.target.value })} className={inputCls} />
          </Field>
          <Lit ctr onClick={run} disabled={busy || !sync.passphrase}>
            {busy ? 'Syncing' : 'Sync now'}
          </Lit>
        </>
      )}
      {progress && <p className="under l">{progress}</p>}
      {sync.status === 'error' && sync.message && !busy && <p className="under l bad">{sync.message}</p>}
      {PREVIEW && setUp && <p className="under l">This preview runs on sample data. Sync works once the app is on Netlify.</p>}
      {server && !busy && <ServerLine st={server} settingUp={setUp} />}
    </Section>
  )
}

/** The made-up athlete's runs, games, lifts and nights instead of Garmin's, to show the app off. What you log stays as it is. */
function Demo() {
  const demo = useStore((s) => !!s.sync.demo)
  const setSync = useStore((s) => s.setSync)
  return (
    <Section title="Demo">
      <Rows tight>
        <Row title="Sample data" mid={<Toggle label="Sample data" on={demo} onChange={(on) => setSync({ demo: on || undefined })} />} />
      </Rows>
    </Section>
  )
}

const WARN_LABEL: Record<string, string> = {
  activities: 'activities',
  dailies: 'daily summaries',
  hrv: 'HRV',
  sleep: 'sleep',
  weight: 'weight',
  zones: 'heart rate zones',
  fit: 'a FIT file',
}

/** What the server has to say: that it's ready while you set it up, and after that only what's wrong or still to come. */
function ServerLine({ st, settingUp }: { st: { ok?: ServerStatus; error?: string }; settingUp: boolean }) {
  if (st.error) return <p className="under l bad">{st.error}</p>
  const s = st.ok!
  if (!s.hasKey) return <p className="under l bad">The passphrase works. Now add GARMIN_PERSONAL_API_KEY in Netlify and redeploy.</p>
  // Garmin's endpoints only: the weather and the map are extras that try again on their own
  const warn = Object.keys(s.warnings ?? {}).filter((k) => k !== 'weather' && k !== 'map')
  return (
    <>
      {settingUp && (
        <p className="under l">
          Server ready · {s.activities} activities · {s.days} days
        </p>
      )}
      {!s.backfillDone && s.activities > 0 && <p className="under l">History still coming in</p>}
      {s.message && <p className="under l bad">{s.message}</p>}
      {warn.length > 0 && <p className="under l bad">Garmin didn’t send {warn.map((k) => WARN_LABEL[k] ?? k).join(', ')}. The rest synced fine.</p>}
    </>
  )
}

/** "today at 14:32", "yesterday at 09:10", "3d ago" */
const when = (iso: string) => {
  const a = ago(iso)
  return a === 'today' || a === 'yesterday' ? `${a} at ${fmt(iso, 'HH:mm')}` : a
}

function YourData() {
  const sync = useStore((s) => s.sync)
  const mergeBackup = useStore((s) => s.mergeBackup)
  const reset = useStore((s) => s.resetAll)
  const say = useUi((s) => s.say)
  const backupFile = useRef<HTMLInputElement>(null)
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)
  const [sure, setSure] = useState(false)
  const connected = !!sync.passphrase && !!sync.lastSync

  const onBackup = async (f: File) => {
    let saved = null
    try {
      saved = readBackup(JSON.parse(await f.text()))
    } catch {
      /* not JSON */
    }
    if (!saved) return setResult({ ok: false, text: 'That file isn’t a backup from this app.' })
    const before = counts(backupOf(useStore.getState()))
    mergeBackup(saved)
    const after = counts(backupOf(useStore.getState()))
    const added = describe({ matches: after.matches - before.matches, workouts: after.workouts - before.workouts, body: after.body - before.body })
    setResult(added ? { ok: true, text: `Added ${added} from the backup.` } : { ok: true, text: 'Everything in that backup was already here.' })
  }

  const exportData = async () => {
    // the preview frame can't hand out files, so the button explains instead
    if (PREVIEW) return say('Backups download from the installed app')
    const name = `${APP_NAME.toLowerCase()}-backup-${fmt(new Date().toISOString(), 'yyyy-MM-dd')}.json`
    const file = new File([JSON.stringify({ app: APP_NAME, v: 1, exportedAt: new Date().toISOString(), ...backupOf(useStore.getState()) }, null, 2)], name, {
      type: 'application/json',
    })
    // a home-screen app on the phone can't always download, but the share sheet can save to Files
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file] }).catch(() => {})
      return
    }
    const url = URL.createObjectURL(file)
    const a = document.createElement('a')
    a.href = url
    a.download = name
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <Section title="Your data">
      <Rows tight>
        {connected && (
          <Row
            lead={lead(sync.copyPending ? 'sync' : 'check')}
            title="Copy on your server"
            sub={sync.copyPending ? 'Waiting to go up' : sync.copyAt ? `Up to date · ${when(sync.copyAt)}` : undefined}
          />
        )}
        <Row lead={lead('out')} title="Export a backup" onClick={() => void exportData()} chev={false} />
        <Row lead={lead('inn')} title="Restore from a backup" onClick={() => backupFile.current?.click()} chev={false} />
      </Rows>
      <input ref={backupFile} type="file" accept=".json,application/json" className="hidden" onChange={(e) => e.target.files?.[0] && void onBackup(e.target.files[0])} />
      {result && <p className={`under l ${result.ok ? '' : 'bad'}`}>{result.text}</p>}
      <Quiet
        bad
        onClick={() => {
          if (!sure) return setSure(true)
          reset()
          setSure(false)
          say('Everything reset')
        }}
      >
        {sure ? 'Tap again to wipe everything on this phone' : 'Reset all data'}
      </Quiet>
    </Section>
  )
}
