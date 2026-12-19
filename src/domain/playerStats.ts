import { espnIdForPlayerName, formatPropLine, knownLeg } from './knownAthletes'
import { decimalToAmerican, impliedProbability } from './odds'
import type { Pick, Player, Week } from './types'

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
  pickerName: string
  weekLabel: string
  actual: number
  line: number
  /** Share of the posted line the leg reached. Lower means further from hitting. */
  achieved: number
  /** Whole-number percent of the posted line. */
  percent: number
}

function poolName(players: Player[], playerId: string): string {
  return players.find((player) => player.id === playerId)?.name ?? 'Unknown'
}

const YARD_STATS = new Set(['receiving_yards', 'rushing_yards', 'rush_rec_yards', 'passing_yards'])
const PERCENT_STATS = new Set([...YARD_STATS, 'receptions'])

/** The number shown on the pick: 4.5 over is 5+, 3.5 stays 3.5. */
export function postedLine(line: number, side: Pick['side']): number {
  if (side == null) return line
  const text = formatPropLine(line, side)
  return text.endsWith('+') ? Number(text.slice(0, -1)) : line
}

/** Missed yard and reception legs, lowest share of the posted line first. Goose eggs stay on their own list. */
export function furthestMisses(
  picks: Pick[],
  weeks: Week[],
  actuals: Record<string, number>,
  players: Player[] = [],
  limit = 3,
): FarMiss[] {
  const labels = new Map(weeks.map((week) => [week.id, week.label]))
  const rows: FarMiss[] = []
  for (const pick of picks) {
    if (pick.result !== 'miss' || pick.line == null || pick.line <= 0) continue
    if (!pick.statKey || !PERCENT_STATS.has(pick.statKey)) continue
    if (pick.side !== 'over' && pick.side !== 'under' && pick.side !== 'at_least') continue
    const actual = actuals[pick.id]
    if (actual == null || !Number.isFinite(actual)) continue
    if (actual === 0 && YARD_STATS.has(pick.statKey)) continue
    const player = playerFromPick(pick)
    if (!player) continue
    const line = postedLine(pick.line, pick.side)
    if (line <= 0) continue
    const achieved = pick.side === 'under' ? (actual === 0 ? 0 : line / actual) : actual / line
    if (pick.side === 'under' ? actual <= pick.line : actual >= pick.line) continue
    rows.push({
      pickId: pick.id,
      name: player.name,
      pickerName: poolName(players, pick.playerId),
      weekLabel: labels.get(pick.weekId) ?? 'Week',
      actual,
      line,
      achieved,
      percent: Math.round(achieved * 100),
    })
  }
  return rows.sort((a, b) => a.achieved - b.achieved || a.name.localeCompare(b.name)).slice(0, limit)
}

export interface GooseEgg {
  pickId: string
  name: string
  pickerName: string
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
export function gooseEggs(picks: Pick[], weeks: Week[], actuals: Record<string, number>, players: Player[] = []): GooseEgg[] {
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
      pickerName: poolName(players, pick.playerId),
      weekLabel: labels.get(pick.weekId) ?? 'Week',
      statLabel: YARD_LABELS[pick.statKey] ?? 'yards',
      sortOrder: order.get(pick.weekId) ?? 0,
    })
  }
  return rows
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
    .map(({ sortOrder: _sortOrder, ...row }) => row)
}

export interface PlayerOddsAverage {
  key: string
  name: string
  legs: number
  /** American price of the average implied chance across priced legs. */
  averageOdds: number
  implied: number
}

export interface OddsLegAward {
  pickId: string
  name: string
  pickerName: string
  weekLabel: string
  description: string
  odds: number
}

/** Pool members who bet on this NFL player, A to Z. */
export function pickerNamesForPlayer(picks: Pick[], players: Player[], athleteKey: string): string[] {
  const names = new Set<string>()
  for (const pick of picks) {
    if (playerFromPick(pick)?.key !== athleteKey) continue
    names.add(poolName(players, pick.playerId))
  }
  return [...names].sort((a, b) => a.localeCompare(b))
}

function pricedOdds(pick: Pick): number | null {
  return pick.americanOdds != null && pick.americanOdds !== 0 && Number.isFinite(pick.americanOdds) ? pick.americanOdds : null
}

function awardName(pick: Pick): string {
  return playerFromPick(pick)?.name ?? pick.description
}

/** Pool members with at least one saved pick price, including team bets. */
export function playerOddsAverages(picks: Pick[], players: Player[]): PlayerOddsAverage[] {
  const rows = new Map<string, { key: string; name: string; implied: number[] }>()
  for (const pick of picks) {
    const odds = pricedOdds(pick)
    if (odds == null) continue
    const name = poolName(players, pick.playerId)
    const row = rows.get(pick.playerId) ?? { key: pick.playerId, name, implied: [] }
    row.implied.push(impliedProbability(odds))
    rows.set(pick.playerId, row)
  }
  return [...rows.values()].map((row) => {
    const implied = row.implied.reduce((sum, value) => sum + value, 0) / row.implied.length
    return {
      key: row.key,
      name: row.name,
      legs: row.implied.length,
      averageOdds: decimalToAmerican(1 / implied),
      implied,
    }
  })
}

/** Highest average odds means the longest average price. Lowest means the shortest. */
export function playersByAverageOdds(picks: Pick[], players: Player[], end: 'highest' | 'lowest', limit = 3): PlayerOddsAverage[] {
  return playerOddsAverages(picks, players)
    .sort((a, b) => (end === 'highest' ? a.implied - b.implied : b.implied - a.implied) || a.name.localeCompare(b.name))
    .slice(0, limit)
}

function oddsAwards(
  picks: Pick[],
  weeks: Week[],
  players: Player[],
  result: 'hit' | 'miss',
  end: 'longest' | 'shortest',
  limit: number,
): OddsLegAward[] {
  const labels = new Map(weeks.map((week) => [week.id, week.label]))
  const order = new Map(weeks.map((week) => [week.id, week.sortOrder]))
  return picks
    .flatMap((pick) => {
      const odds = pricedOdds(pick)
      if (pick.result !== result || odds == null) return []
      return [{ pick, odds, sortOrder: order.get(pick.weekId) ?? 0 }]
    })
    .sort((a, b) => (end === 'longest' ? b.odds - a.odds : a.odds - b.odds) || a.sortOrder - b.sortOrder || awardName(a.pick).localeCompare(awardName(b.pick)))
    .slice(0, limit)
    .map(({ pick, odds }) => ({
      pickId: pick.id,
      name: awardName(pick),
      pickerName: poolName(players, pick.playerId),
      weekLabel: labels.get(pick.weekId) ?? 'Week',
      description: pick.description,
      odds,
    }))
}

/** Hits with the longest saved odds. */
export function biggestWins(picks: Pick[], weeks: Week[], players: Player[] = [], limit = 3): OddsLegAward[] {
  return oddsAwards(picks, weeks, players, 'hit', 'longest', limit)
}

/** Misses with the shortest saved odds. */
export function lowestLosses(picks: Pick[], weeks: Week[], players: Player[] = [], limit = 3): OddsLegAward[] {
  return oddsAwards(picks, weeks, players, 'miss', 'shortest', limit)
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
