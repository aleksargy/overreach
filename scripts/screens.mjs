// Screenshots of every screen at 390 × 844, to check a UI change the way it looks on
// the phone, in three modes: sample (the Demo switch on), live on the fake Garmin,
// and blank (a first visit with no Garmin: only what you log). Runs its own Vite and
// fake API on spare ports, so it can run next to `npm run dev`.
//   npm run screens                      every screen, all three modes
//   npm run screens -- settings run      just those screens
//   npm run screens -- --live            one mode (or --sample, --blank)
//   npm run screens -- --race            with "Training for a race" on: a marathon two weeks out, goal 3:30
//   npm run screens -- --vienna          live, with forty made-up runs from Praterstern in the data (tests/vienna-runs.json), so fog of war shows
//                                        (and a loop from home, vienna-loop, and one that didn't load, vienna-loop-offline),
//                                        and Vienna's streets under the runs on the run map (run-map-vienna, and run-map-streets nearer still)
//   npm run screens -- --coast           live, with the fake's runs along a made-up seafront and the map service's coast for it, so the
//                                        run map's coastline close in shows (run-map, and run-map-close nearer still)
//   npm run screens -- --bar             the first screenful only, with the tab bar left in
//   npm run screens -- --webkit          in Safari's engine, into screens/<mode>-webkit (once: npx playwright install webkit)
//   npm run screens -- --phone           as Alex's iPhone 16 Pro shows it, into screens/<mode>-phone: 402 × 874, a screenful
//                                        with the tab bar, the status bar, the frost iOS puts under it and the home indicator
// A stand-in keyboard comes up whenever a field has focus, the way iOS reports it: the visual viewport
// ends where it starts (the …-typing and lift-search shots).
// Writes screens/<mode>/<screen>.png. Needs Chromium once: npx playwright install chromium
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer as listen } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, webkit } from 'playwright'
import { createServer } from 'vite'

/** A port nothing is using, so two runs (or a run next to `npm run dev`) never collide. */
const sparePort = () =>
  new Promise((resolve, reject) => {
    const s = listen().once('error', reject)
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address()
      s.close(() => resolve(port))
    })
  })
const API = await sparePort()
const WEB = await sparePort()
const base = `http://127.0.0.1:${WEB}`
const args = process.argv.slice(2)
const picked = ['sample', 'live', 'blank'].filter((m) => args.includes(`--${m}`))
const modes = picked.length ? picked : ['sample', 'live', 'blank']
const race = args.includes('--race')
const vienna = args.includes('--vienna')
const coast = args.includes('--coast')
// Alex's phone: its screen, its status bar and home indicator, and the band under the status bar that iOS frosts
const phone = args.includes('--phone') && { width: 402, height: 874, top: 62, bottom: 34, frost: 30 }
const bar = args.includes('--bar') || !!phone
// the app lives on an iPhone home screen, so Safari's engine is the one that counts when something looks off
const safari = args.includes('--webkit')
const dirOf = (mode) => join('screens', [mode, safari && 'webkit', phone && 'phone'].filter(Boolean).join('-'))
const only = args.filter((a) => !a.startsWith('--'))

const SCREENS = [
  ['today', '/'],
  ['run', '/run'],
  ['football', '/football'],
  ['lift', '/lift'],
  ['body', '/body'],
  ['feed', '/feed'],
  ['settings', '/settings'],
  // the first ones listed, found on their screens
  ['activity', { from: '/feed', link: 'a[href^="/activity/"]' }],
  // the latest run's page, where its ghosts are offered
  ['run-activity', { from: '/run', link: 'a[href^="/activity/"]' }],
  // every run on the map, full screen: as it opens on home, then zoomed out so the places away from home show
  [
    'run-map',
    {
      from: '/run',
      async sheet(page) {
        const map = page.locator('a[href="/run/map"]').first()
        if (!(await map.count())) return false
        await map.click()
        await page.waitForTimeout(1500)
      },
    },
  ],
  [
    'run-map-out',
    {
      from: '/run',
      async sheet(page) {
        const map = page.locator('a[href="/run/map"]').first()
        if (!(await map.count())) return false
        await map.click()
        await page.waitForTimeout(1200)
        // out in one scroll to about Europe, where home and the week away both show: sent straight to the map, since
        // mobile WebKit has no wheel to drive and Chromium halves one at 2x
        await page
          .locator('canvas')
          .first()
          .evaluate((c) => {
            const r = c.getBoundingClientRect()
            c.dispatchEvent(new WheelEvent('wheel', { deltaY: 2700, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true, cancelable: true }))
          })
        await page.waitForTimeout(600)
      },
    },
  ],
  ['run-map-away', { from: '/run', sheet: (page) => awayOnMap(page) }],
  // with --coast, the week by the sea nearer still, on the streets: the seafront and its marina, the coast from OpenStreetMap
  [
    'run-map-close',
    {
      from: '/run',
      async sheet(page) {
        const map = page.locator('a[href="/run/map"]').first()
        if (!coast || !(await map.count())) return false
        await map.click()
        await page.waitForTimeout(1200)
        const canvas = page.locator('canvas').first()
        const { width: W, height: H } = await canvas.boundingBox()
        const wheel = (deltaY, [x, y]) =>
          canvas.evaluate(
            (c, [deltaY, x, y]) => {
              const r = c.getBoundingClientRect()
              c.dispatchEvent(new WheelEvent('wheel', { deltaY, clientX: r.left + x, clientY: r.top + y, bubbles: true, cancelable: true }))
            },
            [deltaY, x, y],
          )
        // a finger's drag, as pointer events, which both engines take the same way
        const drag = ([x0, y0], [x1, y1]) =>
          canvas.evaluate(
            (c, [x0, y0, x1, y1]) => {
              const r = c.getBoundingClientRect()
              const at = (type, k) =>
                c.dispatchEvent(
                  new PointerEvent(type, {
                    pointerId: 9,
                    pointerType: 'touch',
                    isPrimary: true,
                    bubbles: true,
                    clientX: r.left + x0 + (x1 - x0) * k,
                    clientY: r.top + y0 + (y1 - y0) * k,
                  }),
                )
              at('pointerdown', 0)
              for (let i = 1; i <= 8; i++) at('pointermove', i / 8)
              at('pointerup', 1)
            },
            [x0, y0, x1, y1],
          )
        // out from home until the seafront's runs show south of it, then in on the middle of them
        await wheel(1700, [W / 2, H / 2])
        await page.waitForTimeout(600)
        const sea = await canvas.evaluate((c) => {
          const { data, width, height } = c.getContext('2d').getImageData(0, 0, c.width, c.height)
          const k = c.width / c.getBoundingClientRect().width
          let [n, sx, sy] = [0, 0, 0]
          for (let y = Math.round(height / 2 + 60 * k); y < height; y++)
            for (let x = 0; x < width; x++) {
              const i = (y * width + x) * 4
              if (data[i + 2] - data[i] >= 8 && data[i + 2] > 60) [n, sx, sy] = [n + 1, sx + x, sy + y]
            }
          return n ? [sx / n / k, sy / n / k] : undefined
        })
        if (!sea) return false
        await wheel(-1000, sea)
        await page.waitForTimeout(800)
        // the marina: where the coast's grey line juts furthest out to sea from either side of it, in the middle of that
        const marina = await canvas.evaluate((c) => {
          const { data, width, height } = c.getContext('2d').getImageData(0, 0, c.width, c.height)
          const k = c.width / c.getBoundingClientRect().width
          // the lowest grey pixel in each column: the coast, below the runs
          const low = new Array(width).fill(-1)
          for (let x = 0; x < width; x++)
            for (let y = height - 1; y >= 0; y--) {
              const i = (y * width + x) * 4
              if (data[i] > 50 && data[i] < 200 && Math.abs(data[i] - data[i + 1]) < 6 && Math.abs(data[i + 1] - data[i + 2]) < 6) {
                low[x] = y
                break
              }
            }
          const d = Math.round(40 * k)
          const out = (x) => (low[x] >= 0 && low[x - d] >= 0 && low[x + d] >= 0 ? low[x] - (low[x - d] + low[x + d]) / 2 : -Infinity)
          let best = -Infinity
          for (let x = d; x < width - d; x++) best = Math.max(best, out(x))
          if (best < 4 * k) return undefined
          const cols = []
          for (let x = d; x < width - d; x++) if (out(x) > best / 2) cols.push(x)
          return [cols.reduce((t, x) => t + x, 0) / cols.length / k, (cols.reduce((t, x) => t + low[x], 0) / cols.length - best / 2) / k]
        })
        if (!marina) return false
        // into the middle, and in on it
        await drag(marina, [W / 2, H / 2])
        await page.waitForTimeout(400)
        for (let i = 0; i < 2; i++) {
          await wheel(-400, [W / 2, H / 2])
          await page.waitForTimeout(300)
        }
        await page.waitForTimeout(1500)
      },
    },
  ],
  // with --vienna, the made-up runs from Praterstern on the map, about as close as it opens on home's runs, and then in
  // on them, where Vienna's streets have come in under the runs
  ['run-map-vienna', { from: '/run', sheet: (page) => vienna && awayOnMap(page, 3400) }],
  [
    'run-map-streets',
    {
      from: '/run',
      async sheet(page) {
        if (!vienna || !(await awayOnMap(page, 3400))) return false
        // two zooms in, round the middle of them
        await page
          .locator('canvas')
          .first()
          .evaluate((c) => {
            const r = c.getBoundingClientRect()
            c.dispatchEvent(new WheelEvent('wheel', { deltaY: -630, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true, cancelable: true }))
          })
        await page.waitForTimeout(900)
        // the streets are OpenStreetMap's, so its credit is in the corner
        await page.getByRole('link', { name: '© OpenStreetMap' }).waitFor({ timeout: 5000 })
      },
    },
  ],
  // fog of war, once there are runs in Vienna (--vienna): the whole city, then the district run most
  ['vienna', { from: '/run', link: 'a[href="/run/vienna"]' }],
  [
    'vienna-district',
    {
      from: '/run',
      async sheet(page) {
        const way = page.locator('a[href="/run/vienna"]').first()
        if (!(await way.count())) return false
        await way.click()
        await page.waitForTimeout(1500)
        await page.locator('button[aria-pressed]').first().click()
        await page.waitForTimeout(900)
      },
    },
  ],
  // and a 10 km loop from home through the streets they left dark
  [
    'vienna-loop',
    {
      from: '/run',
      async sheet(page) {
        const way = page.locator('a[href="/run/vienna"]').first()
        if (!(await way.count())) return false
        await way.click()
        await page.waitForTimeout(1500)
        await page.getByRole('button', { name: '10 km', exact: true }).click()
        await page.getByText('New streets').waitFor({ timeout: 30_000 })
        await page.waitForTimeout(900)
      },
    },
  ],
  // and the same with no signal the first time a loop is asked for: the ways to plan it on don't load
  [
    'vienna-loop-offline',
    {
      from: '/run',
      async sheet(page) {
        const way = page.locator('a[href="/run/vienna"]').first()
        if (!(await way.count())) return false
        await page.context().route('**/vienna-ways*', (r) => r.abort())
        await way.click()
        await page.waitForTimeout(1500)
        await page.getByRole('button', { name: '10 km', exact: true }).click()
        await page.getByText('The loop didn’t load').waitFor({ timeout: 30_000 })
        await page.context().unroute('**/vienna-ways*')
      },
      // and with signal again, Try again plans it
      async after(page) {
        await page.getByRole('button', { name: 'Try again' }).click()
        await page.getByText('New streets').waitFor({ timeout: 30_000 })
      },
    },
  ],
  ['match', { from: '/football', link: 'a[href^="/match/"]' }],
  // the latest game played back for a few seconds, then paused: the dot and the trail behind it
  [
    'match-replay',
    {
      from: '/football',
      async sheet(page) {
        const game = page.locator('a[href^="/match/"]').first()
        if (!(await game.count())) return false
        await game.click()
        await page.waitForTimeout(900)
        const play = page.getByRole('button', { name: 'Play', exact: true })
        if (!(await play.count())) return false
        await play.scrollIntoViewIfNeeded()
        await play.click()
        await page.waitForTimeout(2500)
        await page.getByRole('button', { name: 'Pause', exact: true }).click()
        await page.getByText('Replay', { exact: true }).evaluate((el) => el.closest('section')?.scrollIntoView({ block: 'center' }))
        await page.waitForTimeout(300)
      },
    },
  ],
  // the first game you faded in, at its halves and the fade on its intensity chart (live mode on the fake has no matches)
  [
    'match-fade',
    {
      from: '/football',
      async sheet(page) {
        for (const href of await page.locator('a[href^="/match/"]').evaluateAll((as) => as.map((a) => a.getAttribute('href')))) {
          await page.goto(base + href)
          await page.waitForTimeout(900)
          if (await page.getByText(/^Fade \d+/).count()) {
            await page.getByText('Intensity', { exact: true }).evaluate((el) => el.closest('section')?.scrollIntoView({ block: 'end' }))
            return true
          }
        }
        return false
      },
    },
  ],
  ['race', { from: '/run', link: 'a[href^="/race/"]' }],
  // the latest run's ghosts, found from its page
  ['ghost', { from: '/run', link: ['a[href^="/activity/"]', 'a[href^="/ghost/"]'] }],
  // the latest long run's: it shares its first 8 km with the 8 km runs, so there's a stretch to pick
  ['ghost-stretch', { from: '/feed', link: ['a[href^="/activity/"]:has-text("Long run")', 'a[href^="/ghost/"]'] }],
  // the same run on its next stretch, picked from the options above it
  [
    'ghost-stretch-2',
    {
      from: '/feed',
      async sheet(page) {
        // with nothing synced and Demo off there's no long run to open
        if (!(await page.locator('a[href^="/activity/"]:has-text("Long run")').count())) return false
        await page.locator('a[href^="/activity/"]:has-text("Long run")').first().click()
        await page.waitForTimeout(600)
        await page.locator('a[href^="/ghost/"]').first().click()
        await page.waitForTimeout(900)
        const next = page.locator('button:has-text(" km, ")').nth(1)
        if (await next.count()) await next.click()
      },
    },
  ],
  // the log sheet with a few notes added, scrolled to them
  [
    'log',
    {
      from: '/football',
      async sheet(page) {
        await page.getByRole('button', { name: 'Log a match' }).click()
        await page.waitForTimeout(500)
        const add = page.getByRole('button', { name: 'Add', exact: true })
        await add.first().click()
        await page.keyboard.type('Won every header')
        await page.keyboard.press('Enter')
        await add.last().click()
        await page.keyboard.type('Lost my man at corners')
        await page.keyboard.press('Enter')
        await page.getByText('How it went').click()
        await page.getByRole('button', { name: /^Won every header/ }).click()
        await page.getByText('How it went').scrollIntoViewIfNeeded()
      },
    },
  ],
  // lifting, in the order you'd meet it: make a workout (the picker open on its second exercise), look at it,
  // change it, log it, finish it, and then what that leaves behind. Live mode starts with no workouts at all.
  [
    'lift-new',
    {
      from: '/lift',
      async sheet(page) {
        await makeWorkout(page)
        await page.getByPlaceholder('Search').fill('')
        await blur(page)
      },
    },
  ],
  // searching the picker with the keyboard up: the sheet sits on the keyboard, the search where it was
  [
    'lift-search',
    {
      from: '/lift',
      async sheet(page) {
        await makeWorkout(page)
        await page.getByPlaceholder('Search').fill('Incline')
        await page.waitForTimeout(300)
      },
    },
  ],
  // the workout up next, from the pencil on the Lift tab: changed where it's shown
  ['lift-workout', { from: '/lift', link: 'a[href^="/lift/workout/"]' }],
  // the workout made above, from its chip and the pencil, its two exercises linked as a superset
  [
    'lift-edit',
    {
      from: '/lift',
      async sheet(page) {
        await openUpperA(page)
        const link = page.getByRole('button', { name: 'Superset Bench Press with the next exercise' })
        if (await link.count()) await link.click()
        await blur(page)
      },
    },
  ],
  // a lift's page is where a lift is changed: its name and notes, what it's done with, its step, and what it works (open)
  [
    'lift-setup',
    {
      from: '/lift/exercise/bench-press',
      async sheet(page) {
        // its name cleared and left is its name again
        const title = page.getByRole('textbox', { name: 'Exercise', exact: true })
        const name = await title.inputValue()
        await title.fill('')
        await blur(page)
        if ((await title.inputValue()) !== name) throw new Error(`A lift's name cleared and left reads "${await title.inputValue()}", not "${name}"`)
        await page.getByRole('button', { name: 'Works' }).click()
        await page.waitForTimeout(400)
        await page
          .getByText('Done with', { exact: true })
          .first()
          .evaluate((el) => el.scrollIntoView({ block: 'center' }))
        await page.waitForTimeout(300)
      },
    },
  ],
  // the logger a few sets in
  ['lift-log', { from: '/lift', sheet: openWorkout }],
  // a lift's page over the logger, from its name: Back is the workout
  [
    'lift-log-lift',
    {
      from: '/lift',
      async sheet(page) {
        await openWorkout(page)
        await page.locator('[aria-label="Workout in progress"] h3 button').first().click()
        await page.waitForTimeout(700)
      },
      async after(page) {
        await page.getByRole('button', { name: 'Back to your workout' }).click()
        await page.waitForTimeout(500)
      },
    },
  ],
  // a drop set after the last bench set, ticked
  [
    'lift-log-drop',
    {
      from: '/lift',
      async sheet(page) {
        await openWorkout(page)
        await page.getByRole('button', { name: 'Drop', exact: true }).first().click()
        await page.waitForTimeout(200)
        const tick = page.getByRole('button', { name: 'Mark set done' })
        await tick.first().click()
        await page.waitForTimeout(150)
        await tick.first().click()
        await page.waitForTimeout(300)
      },
    },
  ],
  // typing reps into the third set: the logger ends at the keyboard and the set stays in view
  [
    'lift-log-typing',
    {
      from: '/lift',
      async sheet(page) {
        await openWorkout(page)
        await page.getByLabel('Reps').nth(2).click()
        await page.waitForTimeout(500)
      },
    },
  ],
  // Finish, with a set added to the first lift today, so it offers to keep that in the workout
  [
    'lift-finish',
    {
      from: '/lift',
      async sheet(page) {
        await openWorkout(page)
        await page.getByRole('button', { name: 'Set', exact: true }).first().click()
        await page.waitForTimeout(200)
        await page.getByRole('button', { name: 'Finish', exact: true }).click()
        await page.waitForTimeout(500)
      },
    },
  ],
  [
    'lift-saved',
    {
      from: '/lift',
      async sheet(page) {
        await openWorkout(page)
        await page.getByRole('button', { name: 'Finish', exact: true }).click()
        await page.waitForTimeout(500)
        await page.getByRole('button', { name: 'Save workout' }).click()
        await page.waitForTimeout(1300)
      },
    },
  ],
  // lifts on one belt, logged a round at a time: the sample lifter's pull-ups and dips with the first round ticked
  [
    'lift-log-belt',
    {
      from: '/lift/workout/calisthenics',
      async sheet(page) {
        const start = page.getByRole('button', { name: 'Start workout', exact: true })
        // only the sample lifter does them in turns
        if (!(await start.count())) return false
        await start.click()
        await page.waitForTimeout(700)
        const ticks = page.getByRole('button', { name: 'Mark set done' })
        await ticks.first().click()
        await page.waitForTimeout(200)
        await ticks.first().click()
        await page.waitForTimeout(400)
      },
      // and binned, so the shots after it find no workout running
      async after(page) {
        await page.getByRole('button', { name: 'Finish', exact: true }).click()
        await page.waitForTimeout(500)
        await page.getByRole('button', { name: 'Discard workout' }).click()
        await page.getByRole('button', { name: 'Tap again to discard' }).click()
        await page.waitForTimeout(500)
      },
    },
  ],
  ['lift-exercise', { from: '/lift', link: 'a[href^="/lift/exercise/"]' }],
  ['lift-session', { from: '/lift', link: 'a[href^="/lift/history/"]' }],
  ['lift-history', '/lift/history'],
  // programmes, each changed on its own page: the one you're on, with goals added there, a new one being filled in,
  // and one made and started
  ['lift-programme', { from: '/lift', link: 'a[href^="/lift/programme/"]' }],
  [
    'lift-programme-goals',
    {
      from: '/lift',
      full: true,
      async sheet(page) {
        const tile = page.locator('a[href^="/lift/programme/"]').first()
        if (!(await tile.count())) return false
        await tile.click()
        await page.waitForTimeout(600)
        const add = page.getByRole('button', { name: 'Add a goal' })
        if (!(await add.count())) return false
        // the goals it suggests from the first two lifts, a step heavier on the first
        for (let i = 0; i < 2; i++) {
          if (!(await add.count())) break
          if ((await add.getAttribute('aria-expanded')) !== 'true') await add.click()
          await page.waitForTimeout(200)
          const chip = page
            .locator('section.tile', { has: page.getByRole('heading', { name: /^Goals/ }) })
            .locator('button.chip')
            .first()
          if (!(await chip.count())) break
          await chip.click()
          await page.waitForTimeout(250)
        }
        const heavier = page.getByRole('button', { name: /goal a step heavier$/ }).first()
        if (await heavier.count()) await heavier.click()
        await page.waitForTimeout(300)
      },
    },
  ],
  // a new programme, named, with Add workout open on your workouts
  [
    'lift-programme-new',
    {
      from: '/lift',
      async sheet(page) {
        if (!(await newProgramme(page))) return false
        await page.keyboard.type('Full body')
        await blur(page)
        await page.getByRole('button', { name: 'Add workout' }).click()
        await page.waitForTimeout(400)
      },
    },
  ],
  // a programme of two of your workouts made and started: the Lift tab it leads back to (stopped again afterwards)
  [
    'lift-programme-started',
    {
      from: '/lift',
      async sheet(page) {
        if (!(await newProgramme(page))) return false
        await page.keyboard.type('Full body')
        await blur(page)
        await page.getByRole('button', { name: 'Add workout' }).click()
        await page.waitForTimeout(400)
        // two of your workouts from the chips under it, not the dashed New workout
        const chips = page.locator('section.tile', { has: page.getByRole('heading', { name: 'Workouts', exact: true }) }).locator('button.chip:not(.border-dashed)')
        if (!(await chips.count())) return false
        for (let i = 0; i < 2 && (await chips.count()); i++) {
          await chips.first().click()
          await page.waitForTimeout(250)
        }
        await page.getByRole('button', { name: 'Start programme' }).click()
        await page.waitForTimeout(900)
      },
      async after(page) {
        await page.goto(`${base}/lift`)
        await page.waitForTimeout(700)
        await page.locator('a[href^="/lift/programme/"]').first().click()
        await page.waitForTimeout(600)
        await page.getByRole('button', { name: 'Stop programme' }).click()
        await page.getByRole('button', { name: 'Tap again to stop it' }).click()
        await page.waitForTimeout(300)
      },
    },
  ],
  // the + on Today, the weigh-in, and a new exercise of your own
  [
    'log-sheet',
    {
      from: '/',
      async sheet(page) {
        await page.getByRole('button', { name: 'Log something' }).click()
      },
    },
  ],
  [
    'weigh-in',
    {
      from: '/body',
      async sheet(page) {
        await page.getByRole('button', { name: 'Weigh in' }).first().click()
      },
    },
  ],
  [
    'exercise-sheet',
    {
      from: '/lift/exercises',
      async sheet(page) {
        await page.getByRole('button', { name: 'New exercise' }).click()
        await page.waitForTimeout(500)
        await blur(page)
      },
    },
  ],
  // the same as it opens, with its name ready to type and the keyboard up
  [
    'exercise-typing',
    {
      from: '/lift/exercises',
      async sheet(page) {
        await page.getByRole('button', { name: 'New exercise' }).click()
        await page.waitForTimeout(500)
        await page.keyboard.type('Landmine press')
      },
    },
  ],
  // someone who only lifts: Run and Football hidden in Settings, then Today as it leaves it (put back afterwards)
  [
    'tabs',
    {
      from: '/settings',
      async sheet(page) {
        for (const name of ['Run', 'Football']) await page.getByRole('switch', { name, exact: true }).click()
        await page.goto(`${base}/`)
        await page.waitForTimeout(700)
      },
      async after(page) {
        await page.goto(`${base}/settings`)
        for (const name of ['Run', 'Football']) await page.getByRole('switch', { name, exact: true }).click()
      },
    },
  ],
  // how it works, from the ⓘ in Settings, and with what to lift and the match numbers open
  ['help', '/help'],
  ['help-lift', '/help#lift'],
  ['help-programme', '/help#programme'],
  ['help-football', '/help#football'],
  // a session that was training: Training picked in the sheet a game is rated in, then saved; it's then in All
  // activity, and its page has what the watch saw. Near the end, since it marks the game to rate as training.
  [
    'training-sheet',
    {
      from: '/football',
      async sheet(page) {
        const rate = page.getByRole('button', { name: /^Rate / }).first()
        if (!(await rate.count())) return false
        await rate.click()
        await page.waitForTimeout(500)
        await page.getByRole('button', { name: 'Training', exact: true }).click()
      },
      async after(page) {
        await page.getByRole('button', { name: 'Save as training' }).click()
        await page.waitForTimeout(500)
      },
    },
  ],
  [
    'training-feed',
    {
      from: '/feed',
      async sheet(page) {
        await page.evaluate(() => scrollTo(0, 0))
      },
    },
  ],
  ['training', { from: '/feed', link: 'a[href^="/activity/"]:has(.pill:text-is("Training"))' }],
  // a match logged from scratch and rated: the number counting up on the gold tile. Last, since it saves a match.
  [
    'reveal',
    {
      from: '/football',
      async sheet(page) {
        await page.getByRole('button', { name: 'Log a match' }).click()
        await page.waitForTimeout(500)
        await page.getByLabel('Opponent').fill('Ajax Trays')
        await page.getByRole('button', { name: 'Rate my game' }).click()
        await page.waitForTimeout(2600)
      },
    },
  ],
].filter(([name]) => !only.length || only.includes(name))

/** Put the keyboard away. */
async function blur(page) {
  await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur())
  await page.waitForTimeout(300)
}

/** A workout of your own, made the way you would: named, with two exercises. Leaves you on its page, the picker open. */
async function makeWorkout(page) {
  await page.goto(`${base}/lift`)
  await page.waitForTimeout(700)
  // the first is made from the empty Lift tab, the next from the dashed chip, and on a programme from its page
  const first = page.getByRole('button', { name: 'New workout', exact: true })
  const chip = page.getByRole('button', { name: 'New', exact: true })
  if (await first.count()) await first.click()
  else if (await chip.count()) await chip.click()
  else {
    await page.locator('a[href^="/lift/programme/"]').first().click()
    await page.waitForTimeout(600)
    await page.getByRole('button', { name: 'Add workout' }).click()
    await page.waitForTimeout(300)
    // with workouts of yours to add, it offers them and a new one; with none, it's a new one straight away
    const fresh = page.getByRole('button', { name: 'New workout', exact: true })
    if (await fresh.count()) await fresh.click()
  }
  await page.waitForTimeout(600)
  // the stand-in name is picked as the page opens, so typing replaces it
  await page.keyboard.type('Upper A')
  // the picker stays open while a workout is being built, so both go in at one sitting
  await page.getByRole('button', { name: 'Add exercise' }).click()
  await page.waitForTimeout(450)
  for (const name of ['Bench Press', 'Barbell Row']) {
    await page.getByPlaceholder('Search').fill(name)
    await page
      .getByRole('dialog')
      .getByRole('button', { name: new RegExp(`^${name}`) })
      .first()
      .click()
    await page.waitForTimeout(250)
  }
}

/** The workout makeWorkout makes, open on its page: its chip on the Lift tab and the pencil, or made there and then. */
async function openUpperA(page) {
  await page.goto(`${base}/lift`)
  await page.waitForTimeout(700)
  const chip = page.getByRole('button', { name: 'Upper A', exact: true })
  if (!(await chip.count())) {
    await makeWorkout(page)
    await page.getByRole('dialog').getByRole('button', { name: 'Done' }).click()
    await page.waitForTimeout(500)
    return
  }
  await chip.first().click()
  await page.waitForTimeout(300)
  await page.getByRole('link', { name: 'Change Upper A' }).click()
  await page.waitForTimeout(600)
}

/** A new programme, open on its page with its stand-in name picked: from Programmes on the Lift tab, or from Other programmes on the one you're on. */
async function newProgramme(page) {
  await page.goto(`${base}/lift`)
  await page.waitForTimeout(700)
  const add = page.getByRole('button', { name: 'New programme' })
  if (!(await add.count())) {
    const on = page.locator('a[href^="/lift/programme/"]').first()
    // no workouts yet, so no programmes either
    if (!(await on.count())) return false
    await on.click()
    await page.waitForTimeout(600)
  }
  await add.click()
  await page.waitForTimeout(600)
  return true
}

/** Into the logger: back to the workout that's running, or the next one started with its first two sets ticked. */
async function openWorkout(page) {
  const carry = page.getByRole('button', { name: 'Carry on' })
  if (await carry.count()) {
    await carry.click()
    await page.waitForTimeout(500)
    return
  }
  const start = page.getByRole('button', { name: 'Start workout', exact: true })
  // nothing to start yet: a first visit begins with making a workout
  if (!(await start.count())) {
    await makeWorkout(page)
    await page.getByRole('dialog').getByRole('button', { name: 'Done' }).click()
    await page.waitForTimeout(400)
    await page.goto(`${base}/lift`)
    await page.waitForTimeout(700)
  }
  await start.click()
  await page.waitForTimeout(700)
  // a first go at a lift has no weight to tick off yet, so one goes in by hand
  const kg = page.getByLabel('Weight in kg').first()
  if ((await kg.count()) && !(await kg.getAttribute('placeholder'))) await kg.fill('40')
  const ticks = page.getByRole('button', { name: 'Mark set done' })
  await ticks.first().click()
  await page.waitForTimeout(200)
  await ticks.first().click()
  await page.waitForTimeout(400)
}

/**
 * Every run on the map, then out to about Europe and in on the place furthest from home, dragged into the middle.
 * Further out (`out`) finds a place further away: Vienna's made-up runs are a day's drive from the fake's London.
 */
async function awayOnMap(page, out = 2700) {
  const map = page.locator('a[href="/run/map"]').first()
  if (!(await map.count())) return false
  await map.click()
  await page.waitForTimeout(1200)
  const canvas = page.locator('canvas').first()
  const wheel = (deltaY, at) =>
    canvas.evaluate(
      (c, [deltaY, at]) => {
        const r = c.getBoundingClientRect()
        const [x, y] = at ?? [r.width / 2, r.height / 2]
        c.dispatchEvent(new WheelEvent('wheel', { deltaY, clientX: r.left + x, clientY: r.top + y, bubbles: true, cancelable: true }))
      },
      [deltaY, at],
    )
  // out to about Europe, as run-map-out goes, then in on the place furthest from home: the dot furthest from the middle, found
  // again after each step in, since a pixel off from that far out is a street off by the end. Runs are the bluish
  // pixels, so the grey country lines aren't taken for them
  await wheel(out)
  await page.waitForTimeout(500)
  const runs = (far) =>
    canvas.evaluate((c, far) => {
      const { data, width, height } = c.getContext('2d').getImageData(0, 0, c.width, c.height)
      const k = c.width / c.getBoundingClientRect().width
      const blue = []
      for (let y = 1; y < height - 1; y++)
        for (let x = 0; x < width; x++) {
          const i = (y * width + x) * 4
          if (data[i + 2] - data[i] >= 8 && data[i + 2] > 60) blue.push([x, y])
        }
      if (!blue.length) return undefined
      const d = (p) => Math.hypot(p[0] - width / 2, p[1] - height / 2)
      const edge = blue.reduce((b, p) => (d(p) > d(b) ? p : b))
      const by = far ? blue.filter((p) => Math.hypot(p[0] - edge[0], p[1] - edge[1]) < 12 * k) : blue
      return [by.reduce((t, p) => t + p[0], 0) / by.length / k, by.reduce((t, p) => t + p[1], 0) / by.length / k]
    }, far)
  let at = await runs(true)
  if (!at) return false
  for (let i = 0; i < 4 && at; i++) {
    await wheel(-700, at)
    await page.waitForTimeout(400)
    at = await runs(false)
  }
  // and dragged into the middle
  const box = await canvas.boundingBox()
  if (at && box) {
    await page.mouse.move(box.x + at[0], box.y + at[1])
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 8 })
    await page.mouse.up()
  }
  await page.waitForTimeout(900)
  return true
}

const blobs = mkdtempSync(join(tmpdir(), 'overreach-screens-'))
const api = spawn(process.execPath, ['--import', 'jiti/register', 'scripts/dev-api.ts', '--port', String(API), '--blobs', blobs, ...(coast ? ['--seaside'] : [])], {
  stdio: ['ignore', 'pipe', 'inherit'],
})
await new Promise((resolve, reject) => {
  api.stdout.on('data', (d) => String(d).includes('API on') && resolve())
  api.on('exit', (code) => reject(new Error(`the fake API stopped (${code})`)))
})
const vite = await createServer({ logLevel: 'error', server: { host: '127.0.0.1', port: WEB, strictPort: true, proxy: { '/api': `http://127.0.0.1:${API}` } } })
await vite.listen()
const browser = await (safari ? webkit : chromium).launch()

try {
  for (const mode of modes) {
    // a fresh profile each time: sample data until it syncs
    const viewport = phone ? { width: phone.width, height: phone.height } : { width: 390, height: 844 }
    const context = await browser.newContext({ viewport, deviceScaleFactor: phone ? 3 : 2, isMobile: true, hasTouch: true, colorScheme: 'dark' })
    const page = await context.newPage()
    // a stand-in for the iPhone's keyboard: while a field you type into has focus, the visual viewport ends
    // where the keyboard starts, as iOS reports it, and a keyboard sits over the foot of the screen
    await page.addInitScript((kb) => {
      const real = window.visualViewport
      if (!real) return
      let up = false
      const fake = new EventTarget()
      for (const k of ['width', 'scale', 'offsetLeft', 'pageLeft', 'pageTop']) Object.defineProperty(fake, k, { get: () => real[k] })
      Object.defineProperty(fake, 'offsetTop', { get: () => 0 })
      Object.defineProperty(fake, 'height', { get: () => real.height - (up ? kb : 0) })
      Object.defineProperty(window, 'visualViewport', { value: fake, configurable: true })
      const typing = (el) => el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !['checkbox', 'radio', 'range', 'date', 'file', 'button'].includes(el.type))
      const key = (style) => `<span style="height: 42px; border-radius: 8px; background: #4b4b50; ${style}"></span>`
      const row = (keys, pad = 3) => `<div style="display: flex; gap: 6px; padding: 0 ${pad}px; margin-top: 11px">${keys.join('')}</div>`
      const board = document.createElement('div')
      board.style.cssText = `position: fixed; inset: auto 0 0; height: ${kb}px; z-index: 2147483646; pointer-events: none; display: none; border-radius: 28px 28px 0 0; background: #232326`
      board.innerHTML =
        '<div style="height: 46px; margin: 8px 10px 0; border-radius: 23px; background: #38383c"></div>' +
        row(Array(10).fill(key('flex: 1'))) +
        row(Array(9).fill(key('flex: 1')), 20) +
        row([key('width: 44px; background: #38383c'), ...Array(7).fill(key('flex: 1')), key('width: 44px; background: #38383c')]) +
        row([key('width: 92px; background: #38383c'), key('flex: 1'), key('width: 92px; background: #38383c')])
      const sync = () => {
        const next = typing(document.activeElement)
        if (next === up) return
        up = next
        board.style.display = up ? 'block' : 'none'
        fake.dispatchEvent(new Event('resize'))
      }
      document.addEventListener('focusin', () => setTimeout(sync))
      document.addEventListener('focusout', () => setTimeout(sync))
      addEventListener('DOMContentLoaded', () => document.body.append(board))
    }, 390)
    // the phone's insets stand in for env(), and over the page go the frost iOS draws under the status bar
    // (anything in it comes out blurred, as on the phone), the status bar and the home indicator
    if (phone)
      await page.addInitScript((p) => {
        addEventListener('DOMContentLoaded', () => {
          document.head.append(
            Object.assign(document.createElement('style'), { textContent: `:root { --safe-top: ${p.top}px !important; --safe-bottom: ${p.bottom}px !important }` }),
          )
          const over = 'position: fixed; z-index: 2147483647; pointer-events: none;'
          const frost = document.createElement('div')
          const mask = `linear-gradient(#000 ${p.top}px, transparent ${p.top + p.frost}px)`
          frost.style.cssText = `${over} inset: 0 0 auto; height: ${p.top + p.frost}px; -webkit-backdrop-filter: blur(5px); backdrop-filter: blur(5px); -webkit-mask-image: ${mask}; mask-image: ${mask}`
          const status = document.createElement('div')
          status.style.cssText = `${over} inset: 0 0 auto; height: 59px; display: flex; align-items: center; justify-content: space-between; padding: 0 30px 0 50px; font: 600 17px system-ui, sans-serif; color: #fff`
          status.innerHTML =
            '<span>9:41</span><span style="width: 27px; height: 13px; padding: 2px; border: 1px solid #fff8; border-radius: 4px; box-sizing: border-box"><span style="display: block; height: 100%; border-radius: 2px; background: #fff"></span></span>'
          const island = document.createElement('div')
          island.style.cssText = `${over} top: 11px; left: calc(50% - 63px); width: 126px; height: 37px; border-radius: 19px; background: #000`
          const home = document.createElement('div')
          home.style.cssText = `${over} left: calc(50% - 67px); bottom: 8px; width: 134px; height: 5px; border-radius: 3px; background: #fff`
          document.body.append(frost, status, island, home)
        })
      }, phone)
    // a full-page capture pins fixed bars mid-page, over the content; the tab bar is the same everywhere
    if (!bar)
      await page.addInitScript(() => {
        addEventListener('DOMContentLoaded', () =>
          document.head.append(Object.assign(document.createElement('style'), { textContent: 'nav[aria-label="Main"] { display: none }' })),
        )
      })
    // a fresh install starts blank: sample data is the Demo switch
    if (mode === 'sample') {
      await page.goto(`${base}/settings`)
      await page.getByRole('switch', { name: 'Sample data' }).click()
      await page.waitForTimeout(300)
    }
    // the fake's runs are round London: forty made-up ones from Praterstern join them, a few days apart up to yesterday
    if (mode === 'live' && vienna) {
      const made = JSON.parse(readFileSync(new URL('../tests/vienna-runs.json', import.meta.url), 'utf8'))
      await page.route('**/api/data', async (route) => {
        const res = await route.fetch()
        const body = await res.json()
        const like = body.activities.find((a) => a.sport === 'run' && a.run)
        if (like)
          body.activities = [
            ...made.map((r, i) => ({
              ...like,
              id: `g-vienna-${i}`,
              start: new Date(Date.now() - (1 + 4 * i) * 86_400_000).toISOString(),
              distanceM: r.distanceM,
              run: { ...like.run, at: r.at, route: r.route },
            })),
            ...body.activities,
          ].sort((a, b) => b.start.localeCompare(a.start))
        await route.fulfill({ response: res, json: body })
      })
    }
    if (mode === 'live') {
      await page.goto(`${base}/settings`)
      await page.getByRole('button', { name: 'Connect' }).click()
      await page.getByPlaceholder('The one you set in Netlify').fill('dev')
      await page.getByRole('button', { name: 'Sync now' }).click()
      await page
        .locator('p.meta', { hasText: /^(Done: \d+ new|Up to date)/ })
        .waitFor({ timeout: 180_000 })
        .catch(async (e) => {
          mkdirSync('screens', { recursive: true })
          await page.screenshot({ path: join('screens', 'sync-failed.png'), fullPage: true })
          throw new Error(`Sync didn't finish. The screen said: ${await page.locator('main').innerText()}`, { cause: e })
        })
    }
    if (race) {
      await page.goto(`${base}/settings`)
      await page.getByRole('switch', { name: 'Training for a race' }).click()
      await page.locator('input[type="date"]').fill(new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10))
      // typed the way the number pad does it, with no colons
      await page.getByPlaceholder('3:30:00').pressSequentially('33000')
      await page.waitForTimeout(400)
    }
    mkdirSync(dirOf(mode), { recursive: true })
    for (const [name, where] of SCREENS) {
      let path = where
      if (where.sheet) {
        await page.goto(base + where.from)
        await page.waitForTimeout(900)
        // a shot can find there's nothing to show yet
        if ((await where.sheet(page)) === false) {
          console.log(`${join(dirOf(mode), name)}: nothing to open yet`)
          continue
        }
        await page.waitForTimeout(400)
        const file = join(dirOf(mode), `${name}.png`)
        // a page changed in place is shot whole; a sheet or the logger is what's on the screen
        await page.screenshot({ path: file, fullPage: !!where.full && !bar })
        console.log(file)
        // anything to finish once the shot's taken, like saving a sheet
        await where.after?.(page)
        continue
      }
      if (typeof where === 'object') {
        await page.goto(base + where.from)
        // follow each link in turn: a screen that's only reached from another one
        for (const [k, sel] of [where.link].flat().entries()) {
          if (k) await page.goto(base + path)
          await page.waitForTimeout(900)
          const link = page.locator(sel).first()
          // live mode on the fake has no logged matches, so no match report yet
          if (!(await link.count())) {
            path = undefined
            break
          }
          path = await link.getAttribute('href')
        }
        if (!path) {
          console.log(`${join(dirOf(mode), name)}: nothing to open yet`)
          continue
        }
      }
      await page.goto(base + path)
      // let the springs settle and the charts draw
      await page.waitForTimeout(900)
      // once loaded, the router restores the last screen's scroll position in this tab; shots start at the top
      await page.evaluate(() => scrollTo(0, 0))
      await page.waitForTimeout(300)
      const file = join(dirOf(mode), `${name}.png`)
      await page.screenshot({ path: file, fullPage: !bar })
      console.log(file)
    }
    await context.close()
  }
} finally {
  await browser.close()
  await vite.close()
  api.kill()
  rmSync(blobs, { recursive: true, force: true })
}
