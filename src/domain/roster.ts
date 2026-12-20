import { TEAM_NAMES, teamAbbreviation } from './knownAthletes'
import type { OddsGame } from './oddsOffers'
import type { PickSubject } from './oddsOffers'

const SKILL_POSITIONS = new Set(['QB', 'RB', 'WR', 'TE'])
const SKIP_GROUPS = new Set(['defense', 'specialteam', 'specialteams', 'practicesquad'])

export interface RosterPlayer {
  id: string
  name: string
  team: string
  position: string
}

interface EspnTeamRow {
  team?: { id?: string; abbreviation?: string; displayName?: string }
  id?: string
  abbreviation?: string
  displayName?: string
}

interface EspnRosterAthlete {
  id?: string
  displayName?: string
  fullName?: string
  position?: { abbreviation?: string }
}

interface EspnRosterGroup {
  position?: string
  items?: EspnRosterAthlete[]
}

interface EspnRosterPayload {
  athletes?: EspnRosterGroup[]
}

let teamIds: Promise<Map<string, string>> | null = null
const rosters = new Map<string, Promise<RosterPlayer[]>>()

function groupKey(value: string | null | undefined): string {
  return (value ?? '').toLowerCase().replace(/[^a-z]+/g, '')
}

function teamRow(row: EspnTeamRow): { id: string; abbreviation: string } | null {
  const team = row.team ?? row
  const id = team.id?.trim()
  const abbreviation = teamAbbreviation(team.abbreviation) ?? teamAbbreviation(team.displayName)
  if (!id || !abbreviation) return null
  return { id, abbreviation }
}

/** ESPN team ids keyed by this app's abbreviations. */
export function espnTeamIdsFromPayload(payload: unknown): Map<string, string> {
  const root = payload as { sports?: { leagues?: { teams?: EspnTeamRow[] }[] }[] }
  const rows = root.sports?.[0]?.leagues?.[0]?.teams ?? []
  const ids = new Map<string, string>()
  for (const row of rows) {
    const team = teamRow(row)
    if (team) ids.set(team.abbreviation, team.id)
  }
  return ids
}

/** Quarterbacks, running backs, receivers, and tight ends, including injured players FanDuel may still list. */
export function skillPlayersFromRoster(payload: unknown, team: string): RosterPlayer[] {
  const groups = (payload as EspnRosterPayload).athletes ?? []
  const players: RosterPlayer[] = []
  const seen = new Set<string>()
  for (const group of groups) {
    if (SKIP_GROUPS.has(groupKey(group.position))) continue
    for (const item of group.items ?? []) {
      const id = item.id?.trim()
      const name = (item.displayName ?? item.fullName)?.trim()
      const position = item.position?.abbreviation?.trim().toUpperCase() ?? ''
      if (!id || !name || !SKILL_POSITIONS.has(position) || seen.has(id)) continue
      seen.add(id)
      players.push({ id, name, team, position })
    }
  }
  return players.sort((a, b) => a.name.localeCompare(b.name))
}

async function loadTeamIds(): Promise<Map<string, string>> {
  if (!teamIds) {
    teamIds = fetch('https://site.api.espn.com/apis/site/v2/sports/football/nfl/teams?limit=50')
      .then(async (response) => {
        if (!response.ok) throw new Error('The ESPN team list could not be loaded.')
        return espnTeamIdsFromPayload(await response.json())
      })
      .catch((error) => {
        teamIds = null
        throw error
      })
  }
  return teamIds
}

async function loadTeamRoster(abbreviation: string): Promise<RosterPlayer[]> {
  const cached = rosters.get(abbreviation)
  if (cached) return cached
  const pending = (async () => {
    const ids = await loadTeamIds()
    const teamId = ids.get(abbreviation)
    if (!teamId) throw new Error('That team is not on the ESPN roster list.')
    const response = await fetch(`https://site.api.espn.com/apis/site/v2/sports/football/nfl/teams/${teamId}/roster?limit=200`)
    if (!response.ok) throw new Error('The ESPN roster could not be loaded.')
    return skillPlayersFromRoster(await response.json(), abbreviation)
  })().catch((error) => {
    rosters.delete(abbreviation)
    throw error
  })
  rosters.set(abbreviation, pending)
  return pending
}

export function subjectsForGame(game: OddsGame, players: RosterPlayer[]): PickSubject[] {
  const teams = [game.awayTeam, game.homeTeam]
    .map((name) => {
      const abbreviation = teamAbbreviation(name)
      const label = (abbreviation && TEAM_NAMES[abbreviation]) || name
      return {
        key: `team:${abbreviation ?? name}`,
        label,
        detail: 'Team',
        searchText: `${label} ${abbreviation ?? ''} ${name}`.toLowerCase(),
        kind: 'team' as const,
        team: abbreviation,
        athleteId: null,
      }
    })
  const roster = players.map((player) => {
    const teamName = TEAM_NAMES[player.team] ?? player.team
    return {
      key: `player:${player.id}`,
      label: player.name,
      detail: teamName,
      searchText: `${player.name} ${player.team} ${teamName} ${player.position}`.toLowerCase(),
      kind: 'player' as const,
      team: player.team,
      athleteId: player.id,
    }
  })
  return [...teams, ...roster].sort((a, b) => a.label.localeCompare(b.label))
}

/** Skill players on both teams in the chosen game. */
export async function loadGameRoster(game: OddsGame): Promise<RosterPlayer[]> {
  const away = teamAbbreviation(game.awayTeam)
  const home = teamAbbreviation(game.homeTeam)
  if (!away || !home) throw new Error('Those teams could not be matched to ESPN.')
  const [awayPlayers, homePlayers] = await Promise.all([loadTeamRoster(away), loadTeamRoster(home)])
  return [...awayPlayers, ...homePlayers]
}
