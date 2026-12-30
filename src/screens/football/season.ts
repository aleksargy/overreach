import { parseISO } from 'date-fns'
import type { Match } from '../../data/types'
import type { World } from '../../data/world'
import { isGame, playerCard, result, usualOf, type Physical } from '../../lib/football'
import { mean } from '../../lib/math'

export function seasonStart(now: Date): Date {
  const y = now.getMonth() >= 7 ? now.getFullYear() : now.getFullYear() - 1
  return new Date(y, 7, 1)
}

export function seasonLabel(now: Date): string {
  const y = seasonStart(now).getFullYear() % 100
  return `${String(y).padStart(2, '0')}/${String((y + 1) % 100).padStart(2, '0')}`
}

type Seen = Pick<World, 'now' | 'matches' | 'activities' | 'matchByActivity' | 'byId'>

export function rowsFor(w: Pick<World, 'byId'>, matches: Match[]): { match: Match; analysis?: Physical }[] {
  return matches.map((m) => ({ match: m, analysis: m.activityId ? w.byId.get(m.activityId)?.football : undefined }))
}

/**
 * The season, every format you play in one: games, goals, results, records and where you were. A game is still
 * rated against its own format underneath (lib/football), but nothing here is split by it. Alex, 29 Dec: "i also
 * don't want the 11s, 7s distinction in general. i can select it when rating the games".
 */
export function season(w: Seen) {
  const from = seasonStart(w.now)
  // newest first, as the world keeps them
  const matches = w.matches.filter((m) => parseISO(m.date) >= from)
  // physical records come from the watch, so games you haven't rated count too; training doesn't
  const games = w.activities.filter((a) => isGame(a) && parseISO(a.start) >= from)
  const res = matches.map(result)
  const physical = games.filter((a) => a.football).map((a) => ({ m: w.matchByActivity.get(a.id), act: a, a: a.football! }))
  const best = <T>(xs: T[], fn: (x: T) => number) => xs.reduce<T | undefined>((b, x) => (b === undefined || fn(x) > fn(b) ? x : b), undefined)
  const usual = usualOf(matches)
  return {
    label: seasonLabel(w.now),
    matches,
    apps: matches.length,
    goals: matches.reduce((a, m) => a + m.goals, 0),
    assists: matches.reduce((a, m) => a + m.assists, 0),
    w: res.filter((r) => r === 'W').length,
    d: res.filter((r) => r === 'D').length,
    l: res.filter((r) => r === 'L').length,
    avgRating: matches.length ? mean(matches.map((m) => m.rating)) : 0,
    /** the format played most, for the pitch the season's heatmap is drawn on */
    format: usual.format ?? 11,
    // the card is drawn for the position you've played most this season
    card: playerCard(rowsFor(w, matches), usual.position ?? 'MID'),
    /** where you were in each game the watch recorded, rated or not, with the position you logged */
    pitch: games.filter((a) => a.football?.trace).map((a) => ({ trace: a.football!.trace!, position: w.matchByActivity.get(a.id)?.position })),
    records: {
      top: best(physical, (x) => x.a.topSpeedKmh),
      sprints: best(physical, (x) => x.a.sprints),
      bestRating: best(matches, (m) => m.rating),
      ga: best(matches, (m) => m.goals + m.assists),
    },
  }
}

export type Season = ReturnType<typeof season>
