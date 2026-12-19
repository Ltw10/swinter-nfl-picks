import { espnIdForPlayerName, knownLeg } from './knownAthletes'
import type { Pick, Week } from './types'

export interface PlayerTally {
  key: string
  name: string
  athleteId: string | null
  bets: number
  hits: number
  misses: number
}

export interface SeasonProduction {
  games: number
  yards: number
  yardsPerGame: number
}

function playerFromPick(pick: Pick): { key: string; name: string; athleteId: string | null } | null {
  const known = knownLeg(pick.description)
  const name = pick.subjectName?.trim() || known?.subjectName || null
  if (!name) return null
  const athleteId = pick.espnAthleteId || known?.espnAthleteId || espnIdForPlayerName(name, pick.team)
  return { key: athleteId ?? name.toLowerCase(), name: known?.subjectName && !pick.subjectName ? known.subjectName : name, athleteId }
}

export function tallyPlayers(picks: Pick[]): PlayerTally[] {
  const rows = new Map<string, PlayerTally>()
  for (const pick of picks) {
    const player = playerFromPick(pick)
    if (!player) continue
    const row = rows.get(player.key) ?? { ...player, bets: 0, hits: 0, misses: 0 }
    row.bets += 1
    if (pick.result === 'hit') row.hits += 1
    if (pick.result === 'miss') row.misses += 1
    if (player.athleteId && !row.athleteId) row.athleteId = player.athleteId
    if (player.name.length > row.name.length) row.name = player.name
    rows.set(player.key, row)
  }
  return [...rows.values()]
}

export function topBy(rows: PlayerTally[], field: 'bets' | 'hits' | 'misses', limit = 3): PlayerTally[] {
  return rows
    .filter((row) => row[field] > 0)
    .sort((a, b) => b[field] - a[field] || a.name.localeCompare(b.name))
    .slice(0, limit)
}

function numberStat(value: string | undefined): number {
  if (!value) return 0
  const parsed = Number(value.replace(/,/g, ''))
  return Number.isFinite(parsed) ? parsed : 0
}

/** 2026-style ESPN season stats: passing, rushing, and receiving yards per game played. */
export function seasonProduction(data: unknown, year: number): SeasonProduction | null {
  if (!data || typeof data !== 'object') return null
  const categories = (data as { categories?: unknown }).categories
  if (!Array.isArray(categories)) return null
  let games = 0
  let yards = 0
  for (const category of categories) {
    if (!category || typeof category !== 'object') continue
    const name = (category as { name?: string }).name
    if (name !== 'passing' && name !== 'rushing' && name !== 'receiving') continue
    const labels = (category as { labels?: string[] }).labels ?? []
    const gameIndex = labels.indexOf('GP')
    const yardIndex = labels.indexOf('YDS')
    if (gameIndex < 0 || yardIndex < 0) continue
    for (const row of (category as { statistics?: unknown[] }).statistics ?? []) {
      if (!row || typeof row !== 'object') continue
      const season = (row as { season?: { year?: number } }).season
      if (season?.year !== year) continue
      const stats = (row as { stats?: string[] }).stats ?? []
      games = Math.max(games, numberStat(stats[gameIndex]))
      yards += numberStat(stats[yardIndex])
    }
  }
  if (games <= 0) return null
  return { games, yards, yardsPerGame: yards / games }
}

export interface FarMiss {
  pickId: string
  name: string
  weekLabel: string
  actual: number
  line: number
  /** Share of the line the leg reached. Lower means further from hitting. */
  achieved: number
}

const YARD_STATS = new Set(['receiving_yards', 'rushing_yards', 'rush_rec_yards', 'passing_yards'])

/** Missed yard and reception legs, furthest from the line first. Goose eggs stay on their own list. */
export function furthestMisses(
  picks: Pick[],
  weeks: Week[],
  actuals: Record<string, number>,
  limit = 3,
): FarMiss[] {
  const labels = new Map(weeks.map((week) => [week.id, week.label]))
  const rows: FarMiss[] = []
  for (const pick of picks) {
    if (pick.result !== 'miss' || pick.line == null || pick.line <= 0) continue
    if (pick.side !== 'over' && pick.side !== 'under' && pick.side !== 'at_least') continue
    const actual = actuals[pick.id]
    if (actual == null || !Number.isFinite(actual)) continue
    if (actual === 0 && pick.statKey && YARD_STATS.has(pick.statKey)) continue
    const player = playerFromPick(pick)
    if (!player) continue
    const achieved = pick.side === 'under' ? (actual === 0 ? 0 : pick.line / actual) : actual / pick.line
    if (pick.side === 'under' ? actual <= pick.line : actual >= pick.line) continue
    rows.push({
      pickId: pick.id,
      name: player.name,
      weekLabel: labels.get(pick.weekId) ?? 'Week',
      actual,
      line: pick.line,
      achieved,
    })
  }
  return rows.sort((a, b) => a.achieved - b.achieved || a.name.localeCompare(b.name)).slice(0, limit)
}

export interface GooseEgg {
  pickId: string
  name: string
  weekLabel: string
  statLabel: string
}

const YARD_LABELS: Record<string, string> = {
  receiving_yards: 'receiving yards',
  rushing_yards: 'rushing yards',
  rush_rec_yards: 'rushing and receiving yards',
  passing_yards: 'passing yards',
}

/** Yard bets where the box score shows 0. Receptions and touchdowns are left out. */
export function gooseEggs(picks: Pick[], weeks: Week[], actuals: Record<string, number>): GooseEgg[] {
  const labels = new Map(weeks.map((week) => [week.id, week.label]))
  const order = new Map(weeks.map((week) => [week.id, week.sortOrder]))
  const rows: (GooseEgg & { sortOrder: number })[] = []
  for (const pick of picks) {
    if (!pick.statKey || !YARD_STATS.has(pick.statKey)) continue
    if (actuals[pick.id] !== 0) continue
    const player = playerFromPick(pick)
    if (!player) continue
    rows.push({
      pickId: pick.id,
      name: player.name,
      weekLabel: labels.get(pick.weekId) ?? 'Week',
      statLabel: YARD_LABELS[pick.statKey] ?? 'yards',
      sortOrder: order.get(pick.weekId) ?? 0,
    })
  }
  return rows
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
    .map(({ sortOrder: _sortOrder, ...row }) => row)
}

export async function fetchSeasonProduction(athleteId: string, year: number, signal?: AbortSignal): Promise<SeasonProduction | null> {
  if (!/^\d{1,12}$/.test(athleteId)) return null
  const response = await fetch(
    `https://site.web.api.espn.com/apis/common/v3/sports/football/nfl/athletes/${athleteId}/stats?season=${year}`,
    { signal },
  )
  if (!response.ok) return null
  return seasonProduction(await response.json(), year)
}
