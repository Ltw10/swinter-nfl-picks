import type { LegResult, Pick, Side, StatKey } from './types'

export interface PlayerStatLine {
  id: string | null
  name: string
  played: boolean
  receivingYards: number | null
  receptions: number | null
  rushingYards: number | null
  passingYards: number | null
  passingTouchdowns: number | null
}

export interface ParsedGame {
  id: string
  name: string
  completed: boolean
  players: PlayerStatLine[]
  touchdownScorers: string[]
}

export interface GradeSuggestion {
  result: LegResult
  note: string
}

export function normName(value: string): string {
  return value
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
}

export function namesMatch(left: string, right: string): boolean {
  const a = normName(left)
  const b = normName(right)
  return Boolean(a && b && a === b)
}

function findByName<T extends { name: string }>(name: string, rows: T[]): T[] {
  return rows.filter((row) => namesMatch(name, row.name))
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
    case 'moneyline':
    case 'spread':
    case 'total':
      return null
  }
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

  return { id, name, completed, players: [...players.values()], touchdownScorers }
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

export async function fetchEspnWeek(year: number, week: number): Promise<ParsedGame[]> {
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
}
