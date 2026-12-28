import { fetchGamesForSlate, gamelogWeekStat, savedActualRows } from './espn'
import { espnWeekFromLabel } from './importSpreadsheet'
import { withKnownAthlete } from './knownAthletes'
import { fetchSeasonProduction, tallyPlayers } from './playerStats'
import type { PoolState, StatKey } from './types'

export interface RefreshedStats {
  seasonYear: number
  seasonRows: { athlete_id: string; games: number; yards: number }[]
  actualRows: { pick_id: string; actual: number | null; display: string }[]
  missedWeeks: string[]
}

/** Pull this season's player yards and each settled leg's box-score number from ESPN. */
export async function collectRefreshedStats(
  state: PoolState,
  onProgress?: (message: string) => void,
): Promise<RefreshedStats> {
  const seasonYear = Number(state.settings.seasonName) || 2026
  const picks = state.picks.map(withKnownAthlete)
  const athleteIds = [...new Set(tallyPlayers(picks).map((row) => row.athleteId).filter((id): id is string => Boolean(id)))]
  const seasonRows: RefreshedStats['seasonRows'] = []
  onProgress?.(`Loading season stats for ${athleteIds.length} players…`)
  for (let index = 0; index < athleteIds.length; index += 6) {
    const batch = athleteIds.slice(index, index + 6)
    const rows = await Promise.all(batch.map(async (id) => [id, await fetchSeasonProduction(id, seasonYear)] as const))
    for (const [id, row] of rows) {
      if (row) seasonRows.push({ athlete_id: id, games: row.games, yards: row.yards })
    }
  }

  const weeks = state.weeks
    .filter((week) => week.status === 'settled' || week.status === 'locked')
    .map((week) => ({ ...week, espnWeek: week.espnWeek ?? espnWeekFromLabel(week.label) }))
    .filter((week) => week.espnWeek != null)
  const actualRows: RefreshedStats['actualRows'] = []
  const gamelogs = new Map<string, Promise<unknown>>()
  const missedWeeks: string[] = []
  for (const week of weeks) {
    onProgress?.(`Loading ${week.label} box scores…`)
    let games: Awaited<ReturnType<typeof fetchGamesForSlate>> = []
    try {
      games = await fetchGamesForSlate(week, picks, seasonYear)
    } catch {
      missedWeeks.push(week.label)
      continue
    }
    if (games.length === 0) {
      missedWeeks.push(week.label)
      continue
    }
    const weekPicks = picks.filter((row) => row.weekId === week.id && row.result !== 'pending')
    const saved = new Map(savedActualRows(weekPicks, games).map((row) => [row.pick_id, row]))
    for (const pick of weekPicks) {
      const row = saved.get(pick.id)
      if (row) {
        actualRows.push(row)
        continue
      }
      if (!pick.espnAthleteId || !pick.statKey || week.espnWeek == null) continue
      const actual = await gamelogActual(gamelogs, pick.espnAthleteId, seasonYear, week.espnWeek, pick.statKey)
      if (actual == null) continue
      actualRows.push({ pick_id: pick.id, actual, display: String(actual) })
    }
  }

  return { seasonYear, seasonRows, actualRows, missedWeeks }
}

async function gamelogActual(
  cache: Map<string, Promise<unknown>>,
  athleteId: string,
  year: number,
  week: number,
  stat: StatKey,
): Promise<number | null> {
  const key = `${athleteId}:${year}`
  let pending = cache.get(key)
  if (!pending) {
    pending = fetch(
      `https://site.web.api.espn.com/apis/common/v3/sports/football/nfl/athletes/${athleteId}/gamelog?season=${year}`,
    ).then(async (response) => (response.ok ? response.json() : null))
    cache.set(key, pending)
  }
  const data = await pending
  if (!data) return null
  return gamelogWeekStat(data, week, stat)
}
