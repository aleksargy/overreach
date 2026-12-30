import { useEffect, useState } from 'react'
import { useLocation } from 'react-router'
import { Glyph } from '../../components/icons/Glyph'
import { Screen } from '../../components/ui/Screen'

/**
 * How things are worked out, in one place, so the screens can stay numbers and labels. Opened from the ⓘ in
 * Settings; `/help#lift` opens on a topic. Keep each line short and true to the code it describes.
 */
const TOPICS: { key: string; title: string; lines: string[] }[] = [
  {
    key: 'lift',
    title: 'What to lift',
    lines: [
      'The ring on Lift is the workout that’s up next: a cube for each of its sets, lit as you do them.',
      'Each lift has a rep range and one working weight: your heaviest working set. Warm-ups don’t count.',
      'There’s no range to set. A lift starts from the one it comes with and learns yours: put the weight up before it said to and the top of the range is where you went up from; keep the weight when it said to go up and the top is past what you did. Doing what it says changes nothing, and a week on other equipment (the weight 30% off) says nothing.',
      'Lighter sets before your first at the working weight are your ramp up to it. They keep their weight and reps, and don’t move the target.',
      'A heavier set three reps or more short of the range, done beside two or more sets at one lighter weight that made it, was a go at more weight: your working weight stays the lighter one.',
      'The range goes by your first set when your sets usually fall from one to the next, since that’s the one you go up from, and by your weakest when they come out level.',
      'That set aims for one more rep than last time, and the others for at least what they did, or your usual fall under your first if they gave up more.',
      'Each week (Monday to Sunday) counts once, as your best session of a lift that week. Do a lift twice in a week and it goes on from the better one, so a tired second go doesn’t pull it down.',
      'At the top of the range: the weight goes up a step, or more if a step would leave you over the top. The reps start again from what that weight should leave you, never under the bottom of the range.',
      'What a weight should leave you starts from the usual formula (Epley’s) and becomes yours as you lift: each time the weight moved, from one session to the next or down your sets, says how many reps the change was worth to you. All your lifts together first, then each lift its own. Older sessions count for less.',
      'At a new weight your first set aims for that, and each set after it for the reps your sets usually give up to the next fewer.',
      'A step too big to make the bottom of the range waits: more reps first, until the heavier weight is in reach.',
      'Every set at the working weight three reps or more under the range: the weight is set again from the set the range goes by, aiming for the middle. One set falling away doesn’t.',
      'Under the range two weeks running: a tenth off, then build back up.',
      'A best in the latest week (the heaviest yet, more reps at a weight than ever, or a higher estimated max) takes nothing off, whatever the range says. Under the range, it asks for one more rep at that weight.',
      'Five weeks at one weight with nothing gained: up a step if the set the range goes by would still make it there, a tenth off if it wouldn’t.',
      'Four weeks off, or three times your usual gap if that’s longer: a tenth off.',
      'Fewer sets than the workout has, or a set done lighter after the working weight: the weight waits until they’re all done at the top.',
      'Bodyweight: one more rep each time. Holds: five more seconds. Weight added to you counts with your body weight.',
      'Reverse pyramid, when two of your last three sessions of a lift were one: your top set first, then each set a tenth lighter and two reps higher. Lighter sets before the top one are a warm-up to it.',
      'The top set moves by the rules above: at the top of its range it goes up a step, or more if a step would leave it over the top, and the sets after it go up with it.',
      'A set after the top one that was already a step down keeps its weight and adds a rep. Any other goes a tenth under the set above, at the reps its last go says you’d get there.',
      'A superset is exercises linked in a workout and done in turns, A1 then A2. Each still moves on its own.',
      'Two lifts that add weight to you, done in turns, share the belt: the weaker one sets the weight and the other does more reps. A lift is only ever held back that way, and three reps over its range it goes its own way.',
      'The columns beside a lift are its sets, each as tall as its weight against the heaviest. On the lift’s own page, sets at more than one weight are steps with their numbers.',
      'A lift keeps a history for each thing it’s done with. Put it on other equipment and it starts again there, with the sessions before set aside until you go back. Its goal goes too: Undo, straight after, brings both back.',
      'Equipment, beside a lift’s sessions, is for the ones that were on something else: say what, and the last session that was. It and the ones before it move.',
    ],
  },
  {
    key: 'log',
    title: 'In the logger',
    lines: [
      'The reps follow the weight: change it on a set and its reps change with it (lighter, never past the top of the set’s range), the sets under it in a pyramid are placed again under it, and the other lift on the belt takes it too.',
      'What’s done today counts first: a set at a weight you’ve done today asks for what you got there, a rep fewer for each set since (or what your sessions say a set usually gives up). At the planned weight that only ever asks for more.',
      'Type the working weight or more on a ramp set and the ramp is skipped: the sets after it take that weight too.',
      'A warm-up or a drop set on a lift with weight can be bodyweight: type 0.',
      'Lifts on one belt are logged a round at a time, with one box for the belt: type it once and it goes on each of them. The link on the card gives each its own card again.',
      'Tap a set’s number (in a round, the lift’s tag) to make it a warm-up (W) or a drop set (D). A drop set starts a fifth lighter, or as far down as last time. Warm-ups and drop sets count as work but never move a target or set a best.',
      'On a barbell lift the plates drawn are what goes on each side for your next set, on a 20 kg bar: the fewest that make it, 2 kg plates included. A weight they can’t make has none drawn.',
      'A set that’s a new best turns its cube yellow, at the session’s heaviest weight.',
      'What you change in the logger is today’s: a lift or a set added or taken out, one moved, two joined. Finish offers to keep it in the workout; switch that off and the workout stays as it was.',
    ],
  },
  {
    key: 'progress',
    title: 'Bests and progress',
    lines: [
      'A best is the heaviest you’ve lifted, or the most reps at that weight or heavier.',
      'A finished session is drawn as its sets: a column for each beside its lift, as tall as its weight, a new best in yellow.',
      'Progress is your estimated max: what your best set says you could lift once, a thirtieth more for every rep. So reps gained at one weight count, and what a lift has gained is said as weight, or as reps at the same weight.',
      'Weight added to you counts with your body weight, and its estimated max is said as what you’d add.',
    ],
  },
  {
    key: 'programme',
    title: 'Programmes',
    lines: [
      'A programme is some of your workouts in order, for a number of weeks.',
      'How many a week isn’t set: it’s what your whole weeks of it have been, the middle of the last eight. Before there are any, it’s one a week for each workout in it.',
      'Next up only comes from the programme you’re on: the workout that’s waited longest. Your other workouts stay saved for when you go back to them.',
      'Weeks run Monday to Sunday, from the week it started. The cubes beside its week are this week’s sessions, lit for each one done.',
      'Starting a programme ends the one you were on. When its weeks are up it carries on until you run it again, start another or stop it.',
      'Each lift’s target follows it from programme to programme, so switching doesn’t start anything over.',
      'On its page each week is a column: a cube for each session a week of it usually has, lit for each one done.',
      'Goals, set on the programme’s page: a set to reach on a lift by the end of the run. The one suggested keeps the reps of your best set that week and adds weight at the rate the lift has gone up over the last twelve weeks: a quarter to one and a half percent a week, half a percent with less to go on, and each week past eight counting half.',
      'Move a goal a step either way. Stretch means it needs half as fast again as you’ve been going on that lift, or over a percent a week.',
      'A goal’s line is how close your best set since you set it is to the goal, by estimated one-rep max: full at the goal, empty a fifth under it, or where the lift stood if that was further. Done is the goal’s weight lifted for its reps. Behind shows after three weeks, when your weekly bests are heading short of it.',
      'A goal sits ahead of the line on its lift’s chart until you reach it.',
      'Sets a week: every set counts for the lift’s main muscle and half for each one that helps (Also works, on the exercise), and a workout comes round as often as your sessions a week share out between the programme’s workouts. A muscle left dark gets nothing.',
      'A run that’s over stays on the programme’s page: its weeks, its sessions and how each goal ended.',
    ],
  },
  {
    key: 'rating',
    title: 'Match rating',
    lines: [
      'The ring on Football is your season: a pillar a game, as tall as its rating and in the colour of how it ended. It turns with a finger, and the game at the front is the one it shows.',
      'Everyone starts on 6.0.',
      'A win adds 0.5, a draw 0.1, and a defeat takes off 0.4. Winning or losing by four or more in 11s (five in 7s) counts a little more.',
      'Goals and assists count against the share of your team’s goals your position would usually have.',
      'Goals conceded count against your usual, more for keepers and defenders, and a clean sheet adds a little.',
      'Each thing that went well or badly counts 0.15, a big one 0.3, and all of them 0.6 at most. Tap one in the log to make it big.',
      'From the watch: metres a minute and sprints against your usual, and a new top speed.',
      'Fading late takes off 0.1: the last ten minutes or more under 85% of your first half’s metres a minute, and no five minutes of them back over 90%.',
      'How you say you played moves it too.',
      'Each game is judged against games of its own format.',
      'A session that was training isn’t rated: pick Training for its format. It stays out of the season, its records, the heatmap and what gets picked out, and its page has what the watch saw.',
    ],
  },
  {
    key: 'football',
    title: 'From the watch',
    lines: [
      'Half time is when you paused the watch between the halves, and any standing about either side.',
      'Without a pause, it’s the longest spell of standing about with play either side, the two halves about the same length.',
      'Minutes and metres a minute run from kick-off to the final whistle, without half time. A warm-up and the walk off don’t count.',
      'Walking is under 7 km/h, jogging to 14.4, running to 18, and sprinting faster. High intensity is running and sprinting.',
      'A sprint is 18 km/h or more for two seconds.',
      'Replay plays your game back from the watch’s GPS, placed the way the heatmap is. Its minutes are minutes played, without half time, and each tick on its track is a sprint.',
    ],
  },
  {
    key: 'card',
    title: 'Player',
    lines: [
      'You’re on the Football tab after three rated games, in the position you’ve played most this season.',
      'Pace is your top speeds. Stamina is metres a minute, less for fading late. Work rate is sprints per 10 minutes.',
      'Shooting and Passing are goals and assists a game against what’s normal in the format. Form is your average rating over the last five.',
      'Each game is judged against its own format first, so a goal in 11s counts for more than one in 7s.',
      'A stat is green from 80 and gold from 90. You’re in form when Form is 85 or more.',
    ],
  },
  {
    key: 'run',
    title: 'Running',
    lines: [
      'The ring is your last twelve weeks, this week at the top: a rod a week, lit as far as its distance, with the day it began beside it. The dotted circle is your usual week, and a tap on a week shows it.',
      'Fitness is the pace you hold at an easy heart rate (68% of your reserve), with heat, hills and the day after football taken out.',
      'Bests are your fastest 1 km, 5 km, 10 km, half and marathon inside any run, race or not, by the clock: the fastest stretch of that distance on the watch, not a race’s finish, since you run a little more than the course.',
      'A race is a run marked as one on the watch, or your run on race day.',
      'Training for a race: Run counts down under its ring, in weeks until three weeks out and then in days, with your goal pace, and for a month afterwards it has the result.',
      'Ghosts are your earlier runs that shared at least 3 km of this one, the same way round, raced on moving time. Stretches that are much the same are one, raced over the part they all ran.',
      'Where you run is every run that started around where most of yours do, drawn together. The streets you run most come out brightest.',
      'Tap it for every run, wherever it was, on a map to move about on: drag, pinch, or double-tap to zoom in. Places you ran away from home are lights until you zoom in on them, and a tap on one goes there. The country lines are Natural Earth’s, and close in around where you’ve run, OpenStreetMap’s (© OpenStreetMap contributors), fetched once for each place. Zoomed in on Vienna, its streets are drawn faintly under your runs.',
    ],
  },
  {
    key: 'body',
    title: 'Last night',
    lines: [
      'The ring on Body is last night on a clock face, an hour of sleep an hour of the face: deep sleep first and thickest, then REM, light, and the time you lay awake.',
      'It shows how long each was, not when in the night it came.',
    ],
  },
  {
    key: 'news',
    title: 'What gets picked out',
    lines: [
      'Only what’s rare for you: the highest or lowest in a while, against your own readings.',
      'A morning has to be the most extreme in three weeks. A run has to beat the ten before it, a game the eight before it, a lift its last three sessions, by its best set’s estimated max.',
      'Today shows one only when it’s twice as rare, and from the last day or so. Most days nothing is.',
    ],
  },
  {
    key: 'load',
    title: 'Training load',
    lines: [
      'On Today each day of the week is a light, as big as its load against your biggest day of the last four weeks, in the colour of what you did. A tap on a day shows its sessions.',
      'Garmin’s training load when the watch worked one out, otherwise your time in each heart-rate zone.',
      'A workout counts how hard it felt times its minutes.',
      'Your zones and your resting and maximum heart rate come from the watch.',
    ],
  },
  {
    key: 'sync',
    title: 'Sync and backups',
    lines: [
      'The app checks Garmin when you open it, at most every 10 minutes, and once early every morning.',
      'What you type is copied to your server a few seconds after each change, and comes back on a new phone.',
      'Export saves your matches, workouts, exercises and weigh-ins as a file. Restoring adds what’s in it and replaces nothing.',
      'Garmin is optional. Without it, what you log stays on this phone, so export a backup now and then.',
      'Sample data (Settings, Demo) shows the app with a made-up athlete instead of your Garmin data. What you log stays as it is.',
    ],
  },
]

/** How it works: one topic open at a time. */
export function HelpScreen() {
  const { hash } = useLocation()
  const [open, setOpen] = useState<string | null>(hash.slice(1) || null)
  // a link to a topic opens it, even with the page already up
  useEffect(() => {
    if (hash) setOpen(hash.slice(1))
  }, [hash])
  return (
    <Screen hue="today" back title="How it works">
      <div className="rows">
        {TOPICS.map((t) => {
          const on = open === t.key
          return (
            <section key={t.key} className={`acc ${on ? 'on' : ''}`}>
              <button onClick={() => setOpen(on ? null : t.key)} aria-expanded={on} className="row">
                <h2 className="m">
                  <b>{t.title}</b>
                </h2>
                <Glyph name="down" size={18} />
              </button>
              {on && (
                <ul>
                  {t.lines.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              )}
            </section>
          )
        })}
      </div>
    </Screen>
  )
}
