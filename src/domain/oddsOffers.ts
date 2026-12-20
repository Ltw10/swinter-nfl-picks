import { catalogTeam, espnIdForPlayerName, formatPickDescription, formatPropLine, TEAM_NAMES, teamAbbreviation } from './knownAthletes'
import { namesFuzzyMatch } from './names'
import { STAT_LABELS, type Side, type StatKey } from './types'

/** Markets this pool can grade. Alternate keys cover the 70+ and 5+ lines. */
export const ODDS_MARKETS = [
  'h2h',
  'spreads',
  'alternate_spreads',
  'totals',
  'alternate_totals',
  'player_pass_yds',
  'player_pass_yds_alternate',
  'player_pass_tds',
  'player_pass_tds_alternate',
  'player_rush_yds',
  'player_rush_yds_alternate',
  'player_reception_yds',
  'player_reception_yds_alternate',
  'player_receptions',
  'player_receptions_alternate',
  'player_rush_reception_yds',
  'player_rush_reception_yds_alternate',
  'player_anytime_td',
] as const

/** Yard, catch, and touchdown bets shown after a player is chosen. Odds load after that choice. */
export const PLAYER_PROP_STATS: StatKey[] = [
  'passing_yards',
  'passing_tds',
  'rushing_yards',
  'rush_rec_yards',
  'receiving_yards',
  'receptions',
  'anytime_td',
]

/** Team and game bets shown after a team is chosen. */
export const TEAM_BET_STATS: StatKey[] = ['moneyline', 'spread', 'total']

const STAT_MARKETS: Record<StatKey, readonly string[]> = {
  moneyline: ['h2h'],
  spread: ['spreads', 'alternate_spreads'],
  total: ['totals', 'alternate_totals'],
  passing_yards: ['player_pass_yds', 'player_pass_yds_alternate'],
  passing_tds: ['player_pass_tds', 'player_pass_tds_alternate'],
  rushing_yards: ['player_rush_yds', 'player_rush_yds_alternate'],
  rush_rec_yards: ['player_rush_reception_yds', 'player_rush_reception_yds_alternate'],
  receiving_yards: ['player_reception_yds', 'player_reception_yds_alternate'],
  receptions: ['player_receptions', 'player_receptions_alternate'],
  anytime_td: ['player_anytime_td'],
}

const MARKET_STAT: Record<string, StatKey> = {
  h2h: 'moneyline',
  spreads: 'spread',
  alternate_spreads: 'spread',
  totals: 'total',
  alternate_totals: 'total',
  player_pass_yds: 'passing_yards',
  player_pass_yds_alternate: 'passing_yards',
  player_pass_tds: 'passing_tds',
  player_pass_tds_alternate: 'passing_tds',
  player_rush_yds: 'rushing_yards',
  player_rush_yds_alternate: 'rushing_yards',
  player_reception_yds: 'receiving_yards',
  player_reception_yds_alternate: 'receiving_yards',
  player_receptions: 'receptions',
  player_receptions_alternate: 'receptions',
  player_rush_reception_yds: 'rush_rec_yards',
  player_rush_reception_yds_alternate: 'rush_rec_yards',
  player_anytime_td: 'anytime_td',
}

export interface OddsGame {
  id: string
  awayTeam: string
  homeTeam: string
  commenceTime: string
}

export interface OddsOffer {
  key: string
  label: string
  searchText: string
  price: number
  statKey: StatKey
  subjectName: string | null
  team: string | null
  line: number | null
  side: Side | null
  fanduelMarketId: string | null
  fanduelSelectionId: string | null
}

export interface PickSeed {
  description: string
  americanOdds: number
  subjectName: string | null
  team: string | null
  statKey: StatKey
  line: number | null
  side: Side | null
  fanduelMarketId: string | null
  fanduelSelectionId: string | null
  espnAthleteId: string | null
}

interface RawOutcome {
  name?: string | null
  description?: string | null
  price?: number | null
  point?: number | null
  team?: string | null
  sid?: string | number | null
  link?: string | null
}

interface RawMarket {
  key?: string | null
  sid?: string | number | null
  outcomes?: RawOutcome[] | null
}

export interface RawBookmaker {
  key?: string | null
  markets?: RawMarket[] | null
}

function clean(value: string | null | undefined): string | null {
  const text = value?.trim()
  return text ? text : null
}

function sid(value: string | number | null | undefined): string | null {
  if (value == null) return null
  const text = String(value).trim()
  return text ? text : null
}

/** FanDuel puts the market id on the bet-slip link. The Odds API market sid is often empty. */
export function idsFromFanDuelLink(link: string | null | undefined): { marketId: string | null; selectionId: string | null } {
  const text = clean(link)
  if (!text) return { marketId: null, selectionId: null }
  try {
    const url = new URL(text)
    return {
      marketId: clean(url.searchParams.get('marketId')),
      selectionId: clean(url.searchParams.get('selectionId')),
    }
  } catch {
    return { marketId: null, selectionId: null }
  }
}

export function gameLabel(game: Pick<OddsGame, 'awayTeam' | 'homeTeam'>): string {
  return `${game.awayTeam} at ${game.homeTeam}`
}

function easternParts(iso: string): { date: string; weekday: string } | null {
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

/** The Sunday of the week being picked, in Eastern time. */
function weekSunday(locksAt: string | null): string | null {
  if (!locksAt) return null
  const start = easternParts(locksAt)
  if (!start) return null
  let cursor = new Date(locksAt)
  for (let day = 0; day < 8; day += 1) {
    const parts = easternParts(cursor.toISOString())
    if (parts && parts.weekday === 'Sun' && parts.date >= start.date) return parts.date
    cursor = new Date(cursor.getTime() + 24 * 60 * 60 * 1000)
  }
  return null
}

const STAT_ORDER = Object.keys(STAT_LABELS) as StatKey[]

export interface PickSubject {
  key: string
  label: string
  detail: string
  searchText: string
  kind: 'player' | 'team' | 'total'
  team: string | null
  athleteId: string | null
}

/** Player, team, or the game total a FanDuel line belongs to. */
export function subjectFor(offer: OddsOffer): PickSubject {
  if (offer.statKey === 'total') {
    const game = offer.subjectName ?? ''
    return { key: 'total', label: 'Over/Under', detail: game, searchText: `over under total ${game}`.toLowerCase(), kind: 'total', team: null, athleteId: null }
  }
  if (offer.statKey === 'moneyline' || offer.statKey === 'spread') {
    const name = (offer.team && TEAM_NAMES[offer.team]) || offer.label.replace(/ Moneyline$/, '').replace(/ [+-]?\d.* Spread$/, '')
    return {
      key: `team:${offer.team ?? name}`,
      label: name,
      detail: 'Team',
      searchText: `${name} ${offer.team ?? ''}`.toLowerCase(),
      kind: 'team',
      team: offer.team,
      athleteId: null,
    }
  }
  const teamName = offer.team ? (TEAM_NAMES[offer.team] ?? offer.team) : ''
  const name = offer.subjectName ?? 'Player'
  return {
    key: `player:${name}`,
    label: name,
    detail: teamName,
    searchText: `${name} ${offer.team ?? ''} ${teamName}`.toLowerCase(),
    kind: 'player',
    team: offer.team,
    athleteId: espnIdForPlayerName(name, offer.team),
  }
}

export function pickSubjects(offers: OddsOffer[]): PickSubject[] {
  const subjects = new Map<string, PickSubject>()
  for (const offer of offers) {
    const subject = subjectFor(offer)
    if (!subjects.has(subject.key)) subjects.set(subject.key, subject)
  }
  return [...subjects.values()].sort((a, b) => a.label.localeCompare(b.label))
}

export function searchSubjects(subjects: PickSubject[], query: string): PickSubject[] {
  const tokens = query.toLowerCase().split(/\s+/).filter((token) => token.length > 0)
  if (tokens.length === 0) return []
  return subjects.filter((subject) => tokens.every((token) => subject.searchText.includes(token))).slice(0, 20)
}

export function statsForSubject(offers: OddsOffer[], subjectKey: string): StatKey[] {
  const found = new Set(offers.filter((offer) => subjectFor(offer).key === subjectKey).map((offer) => offer.statKey))
  return STAT_ORDER.filter((stat) => found.has(stat))
}

export function statsForPickSubject(subject: PickSubject): StatKey[] {
  return subject.kind === 'player' ? PLAYER_PROP_STATS : TEAM_BET_STATS
}

export function marketsForStat(stat: StatKey): string[] {
  return [...STAT_MARKETS[stat]]
}

function offerMatchesSubject(offer: OddsOffer, subject: PickSubject): boolean {
  if (subject.kind === 'team') {
    if (offer.statKey === 'total') return true
    return (offer.statKey === 'moneyline' || offer.statKey === 'spread') && offer.team === subject.team
  }
  if (subject.kind !== 'player' || !offer.subjectName) return false
  if (subject.team && offer.team && subject.team !== offer.team) return false
  return namesFuzzyMatch(offer.subjectName, subject.label)
}

export function selectionNeedsLine(stat: StatKey): boolean {
  return stat !== 'anytime_td' && stat !== 'moneyline'
}

export function selectionNeedsSide(stat: StatKey): boolean {
  return stat !== 'anytime_td' && stat !== 'moneyline' && stat !== 'spread'
}

export function linesForSelection(offers: OddsOffer[], subject: PickSubject, stat: StatKey): number[] {
  const lines = new Set<number>()
  for (const offer of offers) {
    if (!offerMatchesSubject(offer, subject) || offer.statKey !== stat || offer.line == null) continue
    lines.add(offer.line)
  }
  return [...lines].sort((a, b) => a - b)
}

export function offersForSelection(offers: OddsOffer[], subject: PickSubject, stat: StatKey, line: number | null): OddsOffer[] {
  return offers
    .filter((offer) => offerMatchesSubject(offer, subject) && offer.statKey === stat && (line == null ? offer.line == null : offer.line === line))
    .sort((a, b) => (a.side ?? '').localeCompare(b.side ?? '') || a.price - b.price)
}

/** Line buttons: over-only lines like 24.5 show as 25+. A line with both over and under stays the decimal. */
export function formatChoiceLine(stat: StatKey, line: number, sides?: { over: boolean; under: boolean }): string {
  if (stat === 'spread') return line > 0 ? `+${line}` : String(line)
  if (sides?.over && !sides.under) return formatPropLine(line, 'over')
  return String(line)
}

export function lineSides(offers: OddsOffer[], subject: PickSubject, stat: StatKey, line: number): { over: boolean; under: boolean } {
  const choices = offersForSelection(offers, subject, stat, line)
  return {
    over: choices.some((offer) => offer.side === 'over'),
    under: choices.some((offer) => offer.side === 'under'),
  }
}

/** Ask over or under only when FanDuel lists both sides of that line. */
export function lineNeedsSideChoice(offers: OddsOffer[], subject: PickSubject, stat: StatKey, line: number): boolean {
  if (!selectionNeedsSide(stat)) return false
  const sides = lineSides(offers, subject, stat, line)
  return sides.over && sides.under
}

/** A game whose kickoff has passed should not be opened, so it cannot spend odds credits. */
export function gameHasStarted(commenceTime: string, now = Date.now()): boolean {
  const start = new Date(commenceTime).getTime()
  return Number.isFinite(start) && start <= now
}

/** Keep this week's games through Sunday night. Monday and the next week stay off the list. */
export function gamesThroughSundayNight(games: OddsGame[], locksAt: string | null): OddsGame[] {
  const sunday = weekSunday(locksAt)
  if (!sunday) return games
  return games.filter((game) => {
    const played = easternParts(game.commenceTime)
    return played != null && played.date <= sunday
  })
}

function playerName(outcome: RawOutcome): string | null {
  const described = clean(outcome.description)
  if (described) return described
  const name = clean(outcome.name)
  if (!name || name === 'Over' || name === 'Under' || name === 'Yes' || name === 'No') return null
  return name
}

function offerFromOutcome(game: OddsGame, market: RawMarket, outcome: RawOutcome, index: number): OddsOffer | null {
  const marketKey = market.key ?? ''
  const statKey = MARKET_STAT[marketKey]
  if (!statKey || outcome.price == null || !Number.isFinite(outcome.price)) return null
  const teamMarket = statKey === 'moneyline' || statKey === 'spread'
  const player = playerName(outcome)
  const teamName = teamMarket ? clean(outcome.name) : clean(outcome.team)
  const team = teamAbbreviation(teamName) ?? (player ? catalogTeam(player) : null)
  const side: Side | null =
    statKey === 'anytime_td' ? 'yes' : statKey === 'moneyline' || statKey === 'spread' ? null : outcome.name === 'Under' ? 'under' : outcome.name === 'Over' ? 'over' : null
  const line = statKey === 'anytime_td' || statKey === 'moneyline' ? null : outcome.point ?? null
  if ((statKey === 'spread' || statKey === 'total' || (side && statKey !== 'anytime_td')) && line == null) return null
  if (statKey !== 'moneyline' && statKey !== 'spread' && statKey !== 'anytime_td' && statKey !== 'total' && !side) return null
  const subjectName = statKey === 'total' ? gameLabel(game) : teamMarket ? null : player
  const label = formatPickDescription({ subjectName, team: team ? team : teamName, statKey, line, side })
  const description =
    label ??
    (statKey === 'moneyline' && teamName ? `${teamName} Moneyline` : null) ??
    (statKey === 'spread' && teamName && line != null ? `${teamName} ${line > 0 ? `+${line}` : line} Spread` : null)
  if (!description || (statKey !== 'moneyline' && statKey !== 'spread' && statKey !== 'total' && !player)) return null
  const pointText = line == null ? '' : ` ${line}`
  const fromLink = idsFromFanDuelLink(outcome.link)
  return {
    key: `${marketKey}:${sid(outcome.sid) ?? fromLink.selectionId ?? index}:${description}:${outcome.price}`,
    label: description,
    searchText: `${description} ${player ?? ''} ${teamName ?? ''} ${team ?? ''}${pointText}`.toLowerCase(),
    price: outcome.price,
    statKey,
    subjectName,
    team,
    line,
    side,
    fanduelMarketId: fromLink.marketId ?? sid(market.sid),
    fanduelSelectionId: sid(outcome.sid) ?? fromLink.selectionId,
  }
}

/** FanDuel outcomes for one game, turned into the fields a pick stores. */
export function offersFromBook(game: OddsGame, bookmaker: RawBookmaker | null | undefined): OddsOffer[] {
  const offers: OddsOffer[] = []
  const seen = new Set<string>()
  for (const market of bookmaker?.markets ?? []) {
    market.outcomes?.forEach((outcome, index) => {
      const offer = offerFromOutcome(game, market, outcome, index)
      if (!offer || seen.has(offer.key)) return
      seen.add(offer.key)
      offers.push(offer)
    })
  }
  return offers.sort((a, b) => a.label.localeCompare(b.label) || a.price - b.price)
}

/** Every word in the query has to appear in the line, the player, or the raw point. */
export function searchOffers(offers: OddsOffer[], query: string): OddsOffer[] {
  const tokens = query.toLowerCase().split(/\s+/).filter((token) => token.length > 0)
  if (tokens.length === 0) return []
  return offers.filter((offer) => tokens.every((token) => offer.searchText.includes(token))).slice(0, 40)
}

export function seedFromOffer(offer: OddsOffer, subject?: PickSubject | null): PickSeed {
  const subjectName = subject?.kind === 'player' ? subject.label : offer.subjectName
  const team = subject?.kind === 'player' || subject?.kind === 'team' ? (subject.team ?? offer.team) : offer.team
  const description =
    formatPickDescription({
      subjectName: offer.statKey === 'total' ? offer.subjectName : subjectName,
      team,
      statKey: offer.statKey,
      line: offer.line,
      side: offer.side,
    }) ?? offer.label
  return {
    description,
    americanOdds: offer.price,
    subjectName: offer.statKey === 'total' ? offer.subjectName : subjectName,
    team: offer.statKey === 'total' ? offer.team : team,
    statKey: offer.statKey,
    line: offer.line,
    side: offer.side,
    fanduelMarketId: offer.fanduelMarketId,
    fanduelSelectionId: offer.fanduelSelectionId,
    espnAthleteId: subject?.kind === 'player' ? subject.athleteId : null,
  }
}
