import { espnIdForPlayerName, knownLeg, TEAM_NAMES, teamAbbreviation } from './knownAthletes'
import { pickNamed } from './names'
import type { StatKey } from './types'

export interface SearchHit {
  id?: string
  displayName?: string
  league?: string
  type?: string
  teamRelationships?: { core?: { abbreviation?: string } }[]
}

export interface MarkInput {
  kind: 'player' | 'team' | 'total'
  name: string | null
  team: string | null
  athleteId: string | null
  game: string | null
}

export function playerHeadshotUrl(athleteId: string): string | null {
  if (!/^\d{1,12}$/.test(athleteId)) return null
  return `https://a.espncdn.com/combiner/i?img=/i/headshots/nfl/players/full/${athleteId}.png&h=64&w=64`
}

export function teamLogoUrl(abbreviation: string): string | null {
  const abbr = abbreviation.trim().toUpperCase()
  if (!TEAM_NAMES[abbr]) return null
  return `https://a.espncdn.com/combiner/i?img=/i/teamlogos/nfl/500/${abbr.toLowerCase()}.png&h=64&w=64`
}

function espnTeam(abbreviation: string | null | undefined): string | null {
  const upper = abbreviation?.trim().toUpperCase() ?? ''
  if (!upper) return null
  if (TEAM_NAMES[upper]) return upper
  if (upper === 'WAS') return 'WSH'
  if (upper === 'JAC') return 'JAX'
  return teamAbbreviation(abbreviation)
}

function nflPlayersNamed(items: SearchHit[], name: string): { id: string; team: string | null }[] {
  const players = items
    .filter((item) => item.league === 'nfl' && item.type === 'player' && item.id && item.displayName)
    .map((item) => ({
      id: item.id as string,
      name: item.displayName as string,
      team: espnTeam(item.teamRelationships?.[0]?.core?.abbreviation),
    }))
  return pickNamed(players, name, (player) => player.name).map(({ id, team }) => ({ id, team }))
}

/** NFL player whose name matches, using the team when more than one player shares the name. */
export function athleteFromSearch(items: SearchHit[], name: string, team: string | null): string | null {
  return playerFromSearch(items, name, team ? [team] : null)?.id ?? null
}

/** ESPN player and team for an exact NFL name. Game teams break a tie when two players share the name. */
export function playerFromSearch(items: SearchHit[], name: string, teams: string[] | null): { id: string; team: string | null } | null {
  const found = nflPlayersNamed(items, name)
  const wanted = (teams ?? []).map((team) => team.trim().toUpperCase()).filter(Boolean)
  if (wanted.length > 0) {
    const matched = found.filter((player) => player.team && wanted.includes(player.team))
    if (matched.length === 1) return matched[0]
  }
  return found.length === 1 ? found[0] : null
}

const playerLookup = new Map<string, { id: string; team: string | null } | null>()

/** Look up a missing team from ESPN when FanDuel did not send one. */
export async function lookupEspnPlayer(name: string, teams: string[] | null, signal?: AbortSignal): Promise<{ id: string; team: string | null } | null> {
  const key = `${name.trim().toLowerCase()}|${(teams ?? []).map((team) => team.trim().toUpperCase()).sort().join(',')}`
  const cached = playerLookup.get(key)
  if (cached !== undefined) return cached
  const url = new URL('https://site.web.api.espn.com/apis/common/v3/search')
  url.searchParams.set('query', name)
  url.searchParams.set('limit', '8')
  url.searchParams.set('type', 'player')
  const response = await fetch(url, { signal })
  const body = (await response.json()) as { items?: SearchHit[] }
  const found = playerFromSearch(body.items ?? [], name, teams)
  playerLookup.set(key, found)
  return found
}

/** The one full team name written in a label, such as a team defense. */
export function teamMentioned(text: string | null | undefined): string | null {
  const lower = text?.toLowerCase() ?? ''
  if (!lower) return null
  const hits = Object.entries(TEAM_NAMES).filter(([, name]) => lower.includes(name.toLowerCase()))
  return hits.length === 1 ? hits[0][0] : null
}

export function teamsInGame(label: string | null | undefined): string[] {
  if (!label) return []
  const parts = label.split(/\s+at\s+/i)
  if (parts.length !== 2) return []
  return [teamAbbreviation(parts[0]), teamAbbreviation(parts[1])].filter((team): team is string => Boolean(team))
}

function validTeam(team: string | null | undefined): string | null {
  const abbr = team?.trim().toUpperCase() ?? ''
  return TEAM_NAMES[abbr] ? abbr : null
}

/** Headshot or logo fields for a stored pick, including sheet nicknames. */
export function markForPick(pick: {
  description: string
  statKey: StatKey | null
  subjectName: string | null
  team: string | null
  espnAthleteId: string | null
}): MarkInput {
  const known = knownLeg(pick.description)
  const stat = pick.statKey ?? known?.statKey ?? null
  const team = validTeam(pick.team) ?? validTeam(known?.team)
  const name = pick.subjectName?.trim() || known?.subjectName || null
  if (stat === 'total') return { kind: 'total', name: null, team: null, athleteId: null, game: name }
  if (stat === 'moneyline' || stat === 'spread') return { kind: 'team', name: null, team, athleteId: null, game: null }
  const athleteId = pick.espnAthleteId || known?.espnAthleteId || (name ? espnIdForPlayerName(name, team) : null)
  if (!name && team) return { kind: 'team', name: null, team, athleteId: null, game: null }
  return { kind: 'player', name, team, athleteId, game: null }
}
