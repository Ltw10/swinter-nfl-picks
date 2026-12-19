import { fetchEspnWeek, gamelogWeekStat, legActual } from './espn'
import { espnWeekFromLabel } from './importSpreadsheet'
import { withKnownAthlete } from './knownAthletes'
import { fetchSeasonProduction, tallyPlayers } from './playerStats'
import type { PoolState, StatKey } from './types'

export interface RefreshedStats {
  seasonYear: number
  seasonRows: { athlete_id: string; games: number; yards: number }[]
  actualRows: { pick_id: string; actual: number }[]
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
    .filter((week) => week.status === 'settled')
    .map((week) => ({ ...week, espnWeek: week.espnWeek ?? espnWeekFromLabel(week.label) }))
    .filter((week) => week.espnWeek != null)
  const espnWeeks = [...new Set(weeks.map((week) => week.espnWeek as number))].sort((a, b) => a - b)
  const gamesByWeek = new Map<number, Awaited<ReturnType<typeof fetchEspnWeek>>>()
  const missedWeeks: string[] = []
  for (const espnWeek of espnWeeks) {
    onProgress?.(`Loading ESPN week ${espnWeek} box scores…`)
    try {
      gamesByWeek.set(espnWeek, await fetchEspnWeek(seasonYear, espnWeek))
    } catch {
      missedWeeks.push(`Week ${espnWeek}`)
    }
  }

  const actualRows: RefreshedStats['actualRows'] = []
  const gamelogs = new Map<string, Promise<unknown>>()
  for (const week of weeks) {
    const games = gamesByWeek.get(week.espnWeek as number)
    if (!games || games.length === 0) {
      if (!missedWeeks.includes(week.label)) missedWeeks.push(week.label)
      continue
    }
    for (const pick of picks.filter((row) => row.weekId === week.id)) {
      let actual = legActual(pick, games)
      if (actual == null && pick.espnAthleteId && pick.statKey) {
        actual = await gamelogActual(gamelogs, pick.espnAthleteId, seasonYear, week.espnWeek as number, pick.statKey)
      }
      if (actual == null) continue
      actualRows.push({ pick_id: pick.id, actual })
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
