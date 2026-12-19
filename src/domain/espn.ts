import { espnWeekFromLabel } from './importSpreadsheet'
import { teamAbbreviation, TEAM_NAMES, withKnownAthlete } from './knownAthletes'
import { teamsInGame } from './marks'
import { namesMatch, pickNamed } from './names'
import { isMondaySpecialLabel } from './rules'
import type { LegResult, Pick, Side, StatKey, Week } from './types'
import { isNumberedWeek, isOpeningDay } from './weekDates'

export { namesMatch, normName } from './names'

export interface PlayerStatLine {
  id: string | null
  name: string
  played: boolean
  receivingYards: number | null
  receptions: number | null
  rushingYards: number | null
  passingYards: number | null
  passingTouchdowns: number | null
  touchdowns: number | null
}

export interface ParsedGame {
  id: string
  name: string
  completed: boolean
  date: string | null
  weekday: string | null
  awayTeam: string | null
  homeTeam: string | null
  awayScore: number | null
  homeScore: number | null
  players: PlayerStatLine[]
  touchdownScorers: string[]
}

export interface GradeSuggestion {
  result: LegResult
  note: string
}

function findByName<T extends { name: string }>(name: string, rows: T[]): T[] {
  return pickNamed(rows, name, (row) => row.name)
}

function findPlayers(pick: Pick, players: PlayerStatLine[]): PlayerStatLine[] {
  if (pick.espnAthleteId) return players.filter((player) => player.id === pick.espnAthleteId)
  if (!pick.subjectName) return []
  return findByName(pick.subjectName, players)
}

function readStat(player: PlayerStatLine, stat: StatKey): number | null {
  switch (stat) {
    case 'receiving_yards':
      return player.receivingYards ?? 0
    case 'receptions':
      return player.receptions ?? 0
    case 'rushing_yards':
      return player.rushingYards ?? 0
    case 'rush_rec_yards': {
      if (player.rushingYards == null && player.receivingYards == null) return 0
      return (player.rushingYards ?? 0) + (player.receivingYards ?? 0)
    }
    case 'passing_yards':
      return player.passingYards ?? 0
    case 'passing_tds':
      return player.passingTouchdowns ?? 0
    case 'anytime_td':
      return player.touchdowns ?? 0
    case 'moneyline':
    case 'spread':
    case 'total':
      return null
  }
}

function nflAbbr(value: string | null | undefined): string | null {
  const upper = value?.trim().toUpperCase() ?? ''
  if (!upper) return null
  if (upper === 'WAS') return 'WSH'
  if (upper === 'JAC') return 'JAX'
  if (TEAM_NAMES[upper]) return upper
  return teamAbbreviation(value)
}

function easternWeekday(iso: string | null): { date: string; weekday: string } | null {
  if (!iso) return null
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    weekday: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? ''
  return { date: `${value('year')}-${value('month')}-${value('day')}`, weekday: value('weekday') }
}

function scoreNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value !== 'string' || value === '') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

function formatScore(game: ParsedGame): string | null {
  if (!game.awayTeam || !game.homeTeam || game.awayScore == null || game.homeScore == null) return null
  return `${game.awayTeam} ${game.awayScore}, ${game.homeTeam} ${game.homeScore}`
}

function gameForTeam(games: ParsedGame[], team: string | null): ParsedGame | null {
  if (!team) return null
  const matches = games.filter((game) => game.completed && (game.awayTeam === team || game.homeTeam === team))
  return matches.length === 1 ? matches[0] : null
}

function gameForTotal(pick: Pick, games: ParsedGame[]): ParsedGame | null {
  const teams = teamsInGame(pick.subjectName) 
  const wanted = teams.length === 2 ? teams : teamsInGame(pick.description)
  if (wanted.length !== 2) return null
  const matches = games.filter(
    (game) =>
      game.completed &&
      ((game.awayTeam === wanted[0] && game.homeTeam === wanted[1]) || (game.awayTeam === wanted[1] && game.homeTeam === wanted[0])),
  )
  return matches.length === 1 ? matches[0] : null
}

function touchdownsFor(player: PlayerStatLine, scorers: string[]): number {
  if (player.touchdowns != null) return player.touchdowns
  return scorers.filter((name) => namesMatch(name, player.name)).length
}

function compare(value: number, line: number, side: Side): LegResult {
  if (side === 'yes') return value >= 1 ? 'hit' : 'miss'
  if (side === 'at_least') return value >= line ? 'hit' : 'miss'
  if (side === 'over') {
    if (value > line) return 'hit'
    if (value < line) return 'miss'
    return 'push'
  }
  if (value < line) return 'hit'
  if (value > line) return 'miss'
  return 'push'
}

/** Box-score number for a yard, reception, or touchdown leg. Null when the player or stat is missing. */
export function legActual(pick: Pick, games: ParsedGame[]): number | null {
  const filled = withKnownAthlete(pick)
  if (!filled.statKey || filled.statKey === 'moneyline' || filled.statKey === 'spread' || filled.statKey === 'total') {
    return null
  }
  if (!filled.subjectName && !filled.espnAthleteId) return null
  const completed = games.filter((game) => game.completed)
  const players = completed.flatMap((game) => game.players)
  const matches = findPlayers(filled, players)
  if (matches.length !== 1) return null
  if (filled.statKey === 'anytime_td') return touchdownsFor(matches[0], completed.flatMap((game) => game.touchdownScorers))
  return readStat(matches[0], filled.statKey)
}

/** Week-page actual: yards, receptions, touchdowns, a final score, or a game total. */
export function formatLegActual(pick: Pick, games: ParsedGame[]): string | null {
  const filled = withKnownAthlete(pick)
  if (!filled.statKey) return null
  const completed = games.filter((game) => game.completed)
  if (filled.statKey === 'moneyline' || filled.statKey === 'spread') {
    const game = gameForTeam(completed, nflAbbr(filled.team))
    return game ? formatScore(game) : null
  }
  if (filled.statKey === 'total') {
    const game = gameForTotal(filled, completed)
    if (!game || game.awayScore == null || game.homeScore == null) return null
    return String(game.awayScore + game.homeScore)
  }
  const actual = legActual(filled, completed)
  return actual == null ? null : String(actual)
}

export interface SavedActualRow {
  pick_id: string
  actual: number | null
  display: string
}

/** Saved week-page values for picks whose games are already final. */
export function savedActualRows(picks: Pick[], games: ParsedGame[]): SavedActualRow[] {
  const rows: SavedActualRow[] = []
  for (const pick of picks) {
    const display = formatLegActual(pick, games)
    if (!display) continue
    const filled = withKnownAthlete(pick)
    const actual =
      filled.statKey === 'total'
        ? Number(display)
        : filled.statKey === 'moneyline' || filled.statKey === 'spread'
          ? null
          : legActual(filled, games)
    rows.push({
      pick_id: pick.id,
      actual: actual != null && Number.isFinite(actual) ? actual : null,
      display,
    })
  }
  return rows
}

export function suggestLeg(pick: Pick, games: ParsedGame[]): GradeSuggestion | null {
  if (!pick.statKey || pick.statKey === 'moneyline' || pick.statKey === 'spread' || pick.statKey === 'total') return null
  if (!pick.subjectName && !pick.espnAthleteId) return null
  const completed = games.filter((game) => game.completed)
  if (completed.length === 0) return null

  const players = completed.flatMap((game) => game.players)
  const matches = findPlayers(pick, players)
  const label = pick.subjectName || 'This player'
  if (matches.length > 1) {
    return { result: 'pending', note: `More than one box-score match for ${label}. Grade this leg yourself.` }
  }
  const player = matches[0]

  if (pick.statKey === 'anytime_td') {
    const scorers = completed.flatMap((game) => game.touchdownScorers)
    if (pick.espnAthleteId) {
      if (!player) return { result: 'void', note: `${label} is not in the box score. Confirm they played before posting a miss.` }
      const scored = scorers.some((name) => namesMatch(name, player.name))
      if (scored) return { result: 'hit', note: `${player.name} scored a touchdown.` }
      return { result: 'miss', note: `${player.name} is in the box score without a touchdown.` }
    }
    const scored = pick.subjectName ? findByName(pick.subjectName, scorers.map((name) => ({ name }))) : []
    if (scored.length > 1) {
      return { result: 'pending', note: `More than one box-score match for ${label}. Grade this leg yourself.` }
    }
    if (scored.length === 1) return { result: 'hit', note: `${scored[0].name} scored a touchdown.` }
    if (player) return { result: 'miss', note: `${player.name} is in the box score without a touchdown.` }
    return { result: 'void', note: `${label} is not in the box score. Confirm they played before posting a miss.` }
  }

  if (!player) {
    return { result: 'void', note: `${label} is not in the box score. Confirm they played before posting a miss.` }
  }
  if (pick.line == null || pick.side == null || pick.side === 'yes') {
    return { result: 'pending', note: 'This leg needs a line and a side before it can be graded.' }
  }
  const value = readStat(player, pick.statKey)
  if (value == null) return null
  const result = compare(value, pick.line, pick.side)
  return { result, note: `${player.name} finished with ${value}.` }
}

interface JsonRecord {
  [key: string]: unknown
}

function asRecord(value: unknown): JsonRecord | null {
  return value != null && typeof value === 'object' ? (value as JsonRecord) : null
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

function num(value: unknown): number | null {
  if (typeof value !== 'string' || value === '' || value === '--') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

function blankLine(): PlayerStatLine {
  return {
    id: null,
    name: '',
    played: true,
    receivingYards: null,
    receptions: null,
    rushingYards: null,
    passingYards: null,
    passingTouchdowns: null,
    touchdowns: null,
  }
}

export function scorerFromPlay(text: string): string | null {
  const pass = text.match(/^(.+?)\s+\d+\s+Yd pass to\s+(.+?)(?:\s+\(|$)/i)
  if (pass) return pass[2].trim()
  const other = text.match(/^(.+?)\s+\d+\s+Yd\b/i)
  if (other) return other[1].trim()
  return null
}

export function parseSummary(data: unknown): ParsedGame | null {
  const root = asRecord(data)
  if (!root) return null
  const header = asRecord(root.header)
  const competitions = asArray(header?.competitions)
  const competition = asRecord(competitions[0])
  const id = typeof competition?.id === 'string' ? competition.id : ''
  const name = typeof header?.name === 'string' ? header.name : 'Game'
  const status = asRecord(asRecord(competition?.status)?.type)
  const completed = status?.completed === true || status?.state === 'post'
  const when = easternWeekday(typeof competition?.date === 'string' ? competition.date : null)
  let awayTeam: string | null = null
  let homeTeam: string | null = null
  let awayScore: number | null = null
  let homeScore: number | null = null
  for (const competitor of asArray(competition?.competitors)) {
    const row = asRecord(competitor)
    const team = nflAbbr(typeof asRecord(row?.team)?.abbreviation === 'string' ? (asRecord(row?.team)?.abbreviation as string) : null)
    const score = scoreNumber(row?.score)
    if (row?.homeAway === 'away') {
      awayTeam = team
      awayScore = score
    }
    if (row?.homeAway === 'home') {
      homeTeam = team
      homeScore = score
    }
  }

  const players = new Map<string, PlayerStatLine>()
  const box = asRecord(root.boxscore)
  for (const team of asArray(box?.players)) {
    const teamRecord = asRecord(team)
    for (const block of asArray(teamRecord?.statistics)) {
      const stat = asRecord(block)
      const keys = asArray(stat?.keys).filter((key): key is string => typeof key === 'string')
      for (const athlete of asArray(stat?.athletes)) {
        const row = asRecord(athlete)
        const person = asRecord(row?.athlete)
        const personName = typeof person?.displayName === 'string' ? person.displayName : ''
        if (!personName) continue
        const rawId = person?.id
        const personId = typeof rawId === 'string' || typeof rawId === 'number' ? String(rawId) : null
        const key = personId ?? personName
        const line = players.get(key) ?? { ...blankLine(), id: personId, name: personName }
        if (!line.id && personId) line.id = personId
        const values = asArray(row?.stats)
        keys.forEach((key, index) => {
          const value = num(values[index])
          if (key === 'receivingYards') line.receivingYards = value
          if (key === 'receptions') line.receptions = value
          if (key === 'rushingYards') line.rushingYards = value
          if (key === 'passingYards') line.passingYards = value
          if (key === 'passingTouchdowns') line.passingTouchdowns = value
          if (
            key === 'rushingTouchdowns' ||
            key === 'receivingTouchdowns' ||
            key === 'kickReturnTouchdowns' ||
            key === 'puntReturnTouchdowns' ||
            key === 'interceptionTouchdowns' ||
            key === 'defensiveTouchdowns'
          ) {
            line.touchdowns = (line.touchdowns ?? 0) + (value ?? 0)
          }
        })
        players.set(key, line)
      }
    }
  }

  const touchdownScorers: string[] = []
  for (const play of asArray(root.scoringPlays)) {
    const record = asRecord(play)
    const type = asRecord(record?.type)
    if (type?.abbreviation !== 'TD') continue
    const text = typeof record?.text === 'string' ? record.text : ''
    const scorer = scorerFromPlay(text)
    if (scorer) touchdownScorers.push(scorer)
  }

  for (const line of players.values()) {
    const scored = touchdownScorers.filter((scorer) => namesMatch(scorer, line.name)).length
    if (scored > 0) line.touchdowns = scored
    else if (line.touchdowns == null) line.touchdowns = 0
  }

  return {
    id,
    name,
    completed,
    date: when?.date ?? null,
    weekday: when?.weekday ?? null,
    awayTeam,
    homeTeam,
    awayScore,
    homeScore,
    players: [...players.values()],
    touchdownScorers,
  }
}

export function parseScoreboard(data: unknown): { id: string; completed: boolean }[] {
  const root = asRecord(data)
  return asArray(root?.events).flatMap((event) => {
    const record = asRecord(event)
    const id = typeof record?.id === 'string' ? record.id : ''
    const status = asRecord(asRecord(record?.status)?.type)
    const completed = status?.completed === true || status?.state === 'post'
    return id ? [{ id, completed }] : []
  })
}

function gamelogNumber(stats: unknown[], names: string[], name: string): number | null {
  const index = names.indexOf(name)
  if (index < 0) return null
  return num(stats[index])
}

/** One week's stat from an ESPN athlete gamelog. Null when that week is missing. */
export function gamelogWeekStat(data: unknown, week: number, stat: StatKey): number | null {
  const root = asRecord(data)
  if (!root) return null
  const names = asArray(root.names).filter((name): name is string => typeof name === 'string')
  const events = asRecord(root.events) ?? {}
  let stats: unknown[] | null = null
  for (const seasonType of asArray(root.seasonTypes)) {
    for (const category of asArray(asRecord(seasonType)?.categories)) {
      for (const event of asArray(asRecord(category)?.events)) {
        const row = asRecord(event)
        const eventId = row?.eventId
        const meta = asRecord(events[String(eventId)])
        const eventWeek = typeof meta?.week === 'number' ? meta.week : Number(meta?.week)
        if (eventWeek === week) stats = asArray(row?.stats)
      }
    }
  }
  if (!stats) return null
  if (stat === 'receiving_yards') return gamelogNumber(stats, names, 'receivingYards')
  if (stat === 'receptions') return gamelogNumber(stats, names, 'receptions')
  if (stat === 'rushing_yards') return gamelogNumber(stats, names, 'rushingYards')
  if (stat === 'passing_yards') return gamelogNumber(stats, names, 'passingYards')
  if (stat === 'passing_tds') return gamelogNumber(stats, names, 'passingTouchdowns')
  if (stat === 'rush_rec_yards') {
    const rushing = gamelogNumber(stats, names, 'rushingYards')
    const receiving = gamelogNumber(stats, names, 'receivingYards')
    if (rushing == null && receiving == null) return null
    return (rushing ?? 0) + (receiving ?? 0)
  }
  return null
}

const weekCache = new Map<string, Promise<ParsedGame[]>>()

export async function fetchEspnWeek(year: number, week: number): Promise<ParsedGame[]> {
  const key = `${year}-${week}`
  const cached = weekCache.get(key)
  if (cached) return cached
  const pending = (async () => {
    const boardResponse = await fetch(
      `https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?dates=${year}&seasontype=2&week=${week}`,
    )
    if (!boardResponse.ok) throw new Error(`ESPN scoreboard returned ${boardResponse.status}`)
    const events = parseScoreboard(await boardResponse.json())
    const finished = events.filter((event) => event.completed)
    const games: ParsedGame[] = []
    for (const event of finished) {
      const response = await fetch(`https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event=${event.id}`)
      if (!response.ok) continue
      const game = parseSummary(await response.json())
      if (game) games.push({ ...game, completed: true })
    }
    return games
  })()
  weekCache.set(key, pending)
  try {
    return await pending
  } catch (error) {
    weekCache.delete(key)
    throw error
  }
}

function nearbyWeeks(espnWeek: number): number[] {
  return [espnWeek - 1, espnWeek, espnWeek + 1].filter((week) => week >= 1 && week <= 18)
}

function gamesForPicks(games: ParsedGame[], picks: Pick[], label: string): ParsedGame[] {
  const teams = new Set(
    picks.flatMap((pick) => {
      const filled = withKnownAthlete(pick)
      const team = nflAbbr(filled.team)
      const totalTeams = filled.statKey === 'total' ? teamsInGame(filled.subjectName) : []
      return [...(team ? [team] : []), ...totalTeams]
    }),
  )
  if (teams.size === 0) return games
  let matched = games.filter((game) => teams.has(game.awayTeam ?? '') || teams.has(game.homeTeam ?? ''))
  if (isMondaySpecialLabel(label)) matched = matched.filter((game) => game.weekday === 'Mon')
  else if (/tnf|thursday|thank/i.test(label)) matched = matched.filter((game) => game.weekday === 'Thu' || game.weekday === 'Wed')
  return matched
}

/** Completed games for this slate, including nearby weeks when a special is dated off its stored ESPN week. */
export async function fetchGamesForSlate(week: Week, picks: Pick[], seasonYear: number): Promise<ParsedGame[]> {
  const espnWeek = week.espnWeek ?? espnWeekFromLabel(week.label)
  if (espnWeek == null) return []
  const slatePicks = picks.filter((pick) => pick.weekId === week.id)
  if (isNumberedWeek(week.label) || isOpeningDay(week.label)) return fetchEspnWeek(seasonYear, espnWeek)
  const weeks = /tnf|thursday/i.test(week.label) ? nearbyWeeks(espnWeek) : [espnWeek]
  const games = (await Promise.all(weeks.map((item) => fetchEspnWeek(seasonYear, item).catch(() => [])))).flat()
  const matched = gamesForPicks(games, slatePicks, week.label)
  return matched.length > 0 ? matched : games
}
