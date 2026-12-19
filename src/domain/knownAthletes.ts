import { namesMatch, pickNamed } from './names'
import type { Pick, Side, StatKey } from './types'

export interface KnownLeg {
  subjectName: string | null
  team: string | null
  espnAthleteId: string | null
  statKey: StatKey | null
  line: number | null
  side: Side | null
}

interface Athlete {
  name: string
  team: string
  id: string
}

/** Sheet spellings that resolve to one ESPN player. Longer tokens are matched first. */
const ATHLETES: Record<string, Athlete> = {
  'A. Jeanty': { name: 'Ashton Jeanty', team: 'LV', id: '4890973' },
  Jeanty: { name: 'Ashton Jeanty', team: 'LV', id: '4890973' },
  'A. Richardson': { name: 'Anthony Richardson Sr.', team: 'IND', id: '4429084' },
  'A.J. Brown': { name: 'A.J. Brown', team: 'NE', id: '4047646' },
  'Amon Ra': { name: 'Amon-Ra St. Brown', team: 'DET', id: '4374302' },
  'B. Allen': { name: 'Braelon Allen', team: 'NYJ', id: '4685247' },
  'B. Bowers': { name: 'Brock Bowers', team: 'LV', id: '4432665' },
  'B. Corum': { name: 'Blake Corum', team: 'LAR', id: '4429096' },
  'B. Hall': { name: 'Breece Hall', team: 'NYJ', id: '4427366' },
  'B. Irving': { name: 'Bucky Irving', team: 'TB', id: '4596448' },
  Bijan: { name: 'Bijan Robinson', team: 'ATL', id: '4430807' },
  'L. Burden': { name: 'Luther Burden III', team: 'CHI', id: '4685278' },
  Burden: { name: 'Luther Burden III', team: 'CHI', id: '4685278' },
  'C. Brown': { name: 'Chase Brown', team: 'CIN', id: '4362238' },
  'C. Godwin': { name: 'Chris Godwin Jr.', team: 'TB', id: '3116165' },
  'C. Hubbard': { name: 'Chuba Hubbard', team: 'CAR', id: '4241416' },
  'C. Lamb': { name: 'CeeDee Lamb', team: 'DAL', id: '4241389' },
  'C. Parkinson': { name: 'Colby Parkinson', team: 'LAR', id: '4242557' },
  'C. Rod': { name: 'Chris Rodriguez Jr.', team: 'JAX', id: '4362619' },
  'C. Stroud': { name: 'C.J. Stroud', team: 'HOU', id: '4432577' },
  'C. Tate': { name: 'Carnell Tate', team: 'TEN', id: '4871023' },
  'C. Watson': { name: 'Christian Watson', team: 'GB', id: '4248528' },
  'C. Williams': { name: 'Caleb Williams', team: 'CHI', id: '4431611' },
  CMC: { name: 'Christian McCaffrey', team: 'SF', id: '3117251' },
  'D. Adams': { name: 'Davante Adams', team: 'LAR', id: '16800' },
  Davante: { name: 'Davante Adams', team: 'LAR', id: '16800' },
  'D. Henry': { name: 'Derrick Henry', team: 'BAL', id: '3043078' },
  'D. Maye': { name: 'Drake Maye', team: 'NE', id: '4431452' },
  'D. Singletary': { name: 'Devin Singletary', team: 'KC', id: '4040761' },
  'D. Swift': { name: "D'Andre Swift", team: 'CHI', id: '4259545' },
  Swift: { name: "D'Andre Swift", team: 'CHI', id: '4259545' },
  'D. Waller': { name: 'Darren Waller', team: 'CAR', id: '2576925' },
  'J. Downs': { name: 'Josh Downs', team: 'KC', id: '4688813' },
  Downs: { name: 'Josh Downs', team: 'KC', id: '4688813' },
  'E. Johnson': { name: 'Emmett Johnson', team: 'KC', id: '4832955' },
  Flournoy: { name: 'Ryan Flournoy', team: 'DAL', id: '5083754' },
  'G. Kittle': { name: 'George Kittle', team: 'SF', id: '3040151' },
  'G. Pickens': { name: 'George Pickens', team: 'DAL', id: '4426354' },
  Pickens: { name: 'George Pickens', team: 'DAL', id: '4426354' },
  'Germie Bernard': { name: 'Germie Bernard', team: 'PIT', id: '4685261' },
  Gibbs: { name: 'Jahmyr Gibbs', team: 'DET', id: '4429795' },
  'H. Fannin': { name: 'Harold Fannin Jr.', team: 'CLE', id: '5083076' },
  Hockenson: { name: 'T.J. Hockenson', team: 'MIN', id: '4036133' },
  'I. Likely': { name: 'Isaiah Likely', team: 'NYG', id: '4361050' },
  'J. Allen': { name: 'Josh Allen', team: 'BUF', id: '3918298' },
  'J. Chase': { name: "Ja'Marr Chase", team: 'CIN', id: '4362628' },
  'J. Cook': { name: 'James Cook III', team: 'BUF', id: '4379399' },
  'J. Cuevas': { name: 'Josh Cuevas', team: 'BAL', id: '4876132' },
  'J. Goff': { name: 'Jared Goff', team: 'DET', id: '3046779' },
  'J. Jefferson': { name: 'Justin Jefferson', team: 'MIN', id: '4262921' },
  'J. Love': { name: 'Jordan Love', team: 'GB', id: '4036378' },
  'J. Price': { name: 'Jadarian Price', team: 'SEA', id: '4685512' },
  'J. Taylor': { name: 'Jonathan Taylor', team: 'IND', id: '4242335' },
  'J. Warren': { name: 'Jaylen Warren', team: 'PIT', id: '4569987' },
  'Ja. Williams': { name: 'Jameson Williams', team: 'DET', id: '4426388' },
  Juwan: { name: 'Juwan Johnson', team: 'NO', id: '3929645' },
  'K. Gainwell': { name: 'Kenny Gainwell', team: 'TB', id: '4371733' },
  'K. Monongai': { name: 'Kyle Monangai', team: 'CHI', id: '4608686' },
  Monongai: { name: 'Kyle Monangai', team: 'CHI', id: '4608686' },
  'K. Murray': { name: 'Kyler Murray', team: 'MIN', id: '3917315' },
  'K. Williams': { name: 'Kyren Williams', team: 'LAR', id: '4430737' },
  'M. Fields': { name: 'Malachi Fields', team: 'NYG', id: '4682648' },
  'M. Gesicki': { name: 'Mike Gesicki', team: 'CIN', id: '3116164' },
  'M. Nabers': { name: 'Malik Nabers', team: 'NYG', id: '4595348' },
  'T. McBride': { name: 'Trey McBride', team: 'ARI', id: '4361307' },
  McBride: { name: 'Trey McBride', team: 'ARI', id: '4361307' },
  'N. Collins': { name: 'Nico Collins', team: 'HOU', id: '4258173' },
  Nico: { name: 'Nico Collins', team: 'HOU', id: '4258173' },
  'O. Gordon': { name: 'Ollie Gordon II', team: 'MIA', id: '4711533' },
  Olave: { name: 'Chris Olave', team: 'NO', id: '4361370' },
  'P. Friermuth': { name: 'Pat Freiermuth', team: 'PIT', id: '4361411' },
  Puka: { name: 'Puka Nacua', team: 'LAR', id: '4426515' },
  'R. Doubs': { name: 'Romeo Doubs', team: 'NE', id: '4361432' },
  'S. Diggs': { name: 'Stefon Diggs', team: 'WSH', id: '2976212' },
  'S. McGowan': { name: 'Seth McGowan', team: 'IND', id: '4686468' },
  'S. Perine': { name: 'Samaje Perine', team: 'CIN', id: '3116389' },
  Saquon: { name: 'Saquon Barkley', team: 'PHI', id: '3929630' },
  'T. Shough': { name: 'Tyler Shough', team: 'NO', id: '4360689' },
  Shough: { name: 'Tyler Shough', team: 'NO', id: '4360689' },
  Skattebo: { name: 'Cam Skattebo', team: 'NYG', id: '4696981' },
  'T. Henderson': { name: 'TreVeyon Henderson', team: 'NE', id: '4432710' },
  'T. Higbee': { name: 'Tyler Higbee', team: 'LAR', id: '2573401' },
  'T. Higgins': { name: 'Tee Higgins', team: 'CIN', id: '4239993' },
  'T. Kelce': { name: 'Travis Kelce', team: 'KC', id: '15847' },
  'T. Law': { name: 'Trevor Lawrence', team: 'JAX', id: '4360310' },
  'T. McMillan': { name: 'Tetairoa McMillan', team: 'CAR', id: '4685472' },
  'T. Warren': { name: 'Tyler Warren', team: 'IND', id: '4431459' },
  'Tank Dell': { name: 'Tank Dell', team: 'HOU', id: '4366031' },
  'Z. Flowers': { name: 'Zay Flowers', team: 'BAL', id: '4429615' },
}

const TOKENS = Object.entries(ATHLETES).sort((a, b) => b[0].length - a[0].length)

const TEAM_NICKNAMES: Record<string, string> = {
  Bears: 'CHI',
  Bills: 'BUF',
  Cardinals: 'ARI',
  Giants: 'NYG',
  Jags: 'JAX',
  Lions: 'DET',
  Panthers: 'CAR',
  Saints: 'NO',
}

/** Full names used in the pick text. The team field stays the ESPN abbreviation. */
export const TEAM_NAMES: Record<string, string> = {
  ARI: 'Arizona Cardinals',
  ATL: 'Atlanta Falcons',
  BAL: 'Baltimore Ravens',
  BUF: 'Buffalo Bills',
  CAR: 'Carolina Panthers',
  CHI: 'Chicago Bears',
  CIN: 'Cincinnati Bengals',
  CLE: 'Cleveland Browns',
  DAL: 'Dallas Cowboys',
  DEN: 'Denver Broncos',
  DET: 'Detroit Lions',
  GB: 'Green Bay Packers',
  HOU: 'Houston Texans',
  IND: 'Indianapolis Colts',
  JAX: 'Jacksonville Jaguars',
  KC: 'Kansas City Chiefs',
  LAC: 'Los Angeles Chargers',
  LAR: 'Los Angeles Rams',
  LV: 'Las Vegas Raiders',
  MIA: 'Miami Dolphins',
  MIN: 'Minnesota Vikings',
  NE: 'New England Patriots',
  NO: 'New Orleans Saints',
  NYG: 'New York Giants',
  NYJ: 'New York Jets',
  PHI: 'Philadelphia Eagles',
  PIT: 'Pittsburgh Steelers',
  SEA: 'Seattle Seahawks',
  SF: 'San Francisco 49ers',
  TB: 'Tampa Bay Buccaneers',
  TEN: 'Tennessee Titans',
  WSH: 'Washington Commanders',
}

const PICK_STAT_NAMES: Record<StatKey, string> = {
  receiving_yards: 'Receiving Yards',
  receptions: 'Receptions',
  rushing_yards: 'Rushing Yards',
  rush_rec_yards: 'Rushing + Receiving Yards',
  passing_yards: 'Passing Yards',
  passing_tds: 'Passing Touchdowns',
  anytime_td: 'Anytime Touchdown',
  moneyline: 'Moneyline',
  spread: 'Spread',
  total: 'Over/Under',
}

function emptyStat(): { statKey: StatKey | null; line: number | null; side: Side | null } {
  return { statKey: null, line: null, side: null }
}

/** "60+" is the FanDuel over at 59.5. A price that is already on a half point stays there. */
export function fanduelOverLine(line: number): number {
  return Number.isInteger(line) ? line - 0.5 : line
}

function overFromPlus(raw: string): { line: number; side: 'over' } {
  return { line: fanduelOverLine(Number(raw)), side: 'over' }
}

function parseStat(rest: string): { statKey: StatKey | null; line: number | null; side: Side | null } {
  const text = rest.trim()
  if (/^ATD$/i.test(text)) return { statKey: 'anytime_td', line: null, side: 'yes' }
  const rushRec = text.match(/^(\d+(?:\.\d+)?)\s*\+\s*(?:Rushing\/Receiving|R\/R)$/i)
  if (rushRec) return { statKey: 'rush_rec_yards', ...overFromPlus(rushRec[1]) }
  const passTd = text.match(/^(\d+(?:\.\d+)?)\s*\+\s*(?:Passing TDs|TDs)$/i)
  if (passTd) return { statKey: 'passing_tds', ...overFromPlus(passTd[1]) }
  const underPass = text.match(/^under\s+(\d+(?:\.\d+)?)\s*Passing$/i)
  if (underPass) return { statKey: 'passing_yards', line: Number(underPass[1]), side: 'under' }
  const pass = text.match(/^(\d+(?:\.\d+)?)\s*\+\s*Passing$/i)
  if (pass) return { statKey: 'passing_yards', ...overFromPlus(pass[1]) }
  const receiving = text.match(/^(\d+(?:\.\d+)?)\s*\+\s*(?:Receiving|Rec'ving|Recieving)$/i)
  if (receiving) return { statKey: 'receiving_yards', ...overFromPlus(receiving[1]) }
  const receptions = text.match(/^(\d+(?:\.\d+)?)\s*\+\s*(?:Recs|Receptions)$/i)
  if (receptions) return { statKey: 'receptions', ...overFromPlus(receptions[1]) }
  const rushing = text.match(/^(\d+(?:\.\d+)?)\s*\+\s*Rush(?:ing)?$/i)
  if (rushing) return { statKey: 'rushing_yards', ...overFromPlus(rushing[1]) }
  return emptyStat()
}

function nicknameTeam(nickname: string): string {
  const key = nickname[0].toUpperCase() + nickname.slice(1).toLowerCase()
  return TEAM_NICKNAMES[key]
}

function teamBet(text: string): KnownLeg | null {
  const moneyline = text.match(/^(Bears|Jags|Lions)\s+ML$/i)
  if (moneyline) {
    return { subjectName: null, team: nicknameTeam(moneyline[1]), espnAthleteId: null, statKey: 'moneyline', line: null, side: null }
  }
  const spread = text.match(/^(Bills|Giants|Panthers|Saints)\s+([+-]\d+(?:\.\d+)?)$/i)
  if (spread) {
    return {
      subjectName: null,
      team: nicknameTeam(spread[1]),
      espnAthleteId: null,
      statKey: 'spread',
      line: Number(spread[2]),
      side: null,
    }
  }
  if (/^Cardinals\b/i.test(text)) {
    return { subjectName: null, team: 'ARI', espnAthleteId: null, statKey: 'spread', line: null, side: null }
  }
  return null
}

/** The ESPN player and stat written into a sheet pick, when the text is unambiguous. */
export function knownLeg(description: string): KnownLeg | null {
  const text = description.trim()
  if (!text) return null
  const market = teamBet(text)
  if (market) return market
  for (const [token, athlete] of TOKENS) {
    if (text !== token && !text.startsWith(`${token} `)) continue
    return {
      subjectName: athlete.name,
      team: athlete.team,
      espnAthleteId: athlete.id,
      ...parseStat(text.slice(token.length)),
    }
  }
  return null
}

/** Fill a blank name, team, id, or stat from the sheet text. A different typed name is left alone. */
export function withKnownAthlete(pick: Pick): Pick {
  const known = knownLeg(pick.description)
  if (!known) return pick
  const name = pick.subjectName?.trim() || null
  if (name && known.subjectName && name !== known.subjectName) return pick
  if (name && !known.subjectName) return pick
  return {
    ...pick,
    subjectName: name ?? known.subjectName,
    team: pick.team?.trim() || known.team,
    espnAthleteId: pick.espnAthleteId || known.espnAthleteId,
    statKey: pick.statKey ?? known.statKey,
    line: pick.line ?? known.line,
    side: pick.side ?? known.side,
  }
}

const TEAM_BY_NAME = new Map(Object.entries(TEAM_NAMES).map(([abbreviation, name]) => [name.toLowerCase(), abbreviation]))

/** ESPN abbreviation for a full Odds API team name, or an abbreviation that is already one of ours. */
export function teamAbbreviation(name: string | null | undefined): string | null {
  const text = name?.trim()
  if (!text) return null
  const upper = text.toUpperCase()
  if (TEAM_NAMES[upper]) return upper
  return TEAM_BY_NAME.get(text.toLowerCase()) ?? null
}

function catalogPlayers(name: string): Athlete[] {
  const seen = new Set<string>()
  const athletes: Athlete[] = []
  for (const athlete of Object.values(ATHLETES)) {
    if (seen.has(athlete.id)) continue
    seen.add(athlete.id)
    athletes.push(athlete)
  }
  return pickNamed(athletes, name, (athlete) => athlete.name)
}

/** ESPN id for a full player name. A team abbreviation breaks a tie. */
export function espnIdForPlayerName(name: string, team?: string | null): string | null {
  const found = catalogPlayers(name)
  if (found.length === 0) return null
  const abbreviation = team?.trim().toUpperCase()
  if (abbreviation) {
    const match = found.find((athlete) => athlete.team === abbreviation)
    if (match) return match.id
  }
  return found.length === 1 ? found[0].id : null
}

/** Team abbreviation stored for a catalog player, when the odds feed did not send one. */
export function catalogTeam(name: string): string | null {
  const found = catalogPlayers(name)
  return found.length === 1 ? found[0].team : null
}

/** Keep a stored id only while the typed name still belongs to that player. */
export function athleteIdFor(
  description: string,
  subjectName: string,
  stored: { description: string; subjectName: string | null; espnAthleteId: string | null } | null,
  team?: string | null,
): string | null {
  const typed = subjectName.trim()
  if (!typed) return null
  const known = knownLeg(description)
  if (known?.subjectName && namesMatch(known.subjectName, typed) && known.espnAthleteId) return known.espnAthleteId
  const fromName = espnIdForPlayerName(typed, team)
  if (fromName) return fromName
  if (
    stored?.espnAthleteId &&
    stored.subjectName?.trim() === typed &&
    stored.description.trim() === description.trim()
  ) {
    return stored.espnAthleteId
  }
  return null
}

function formatLine(line: number): string {
  return Number.isInteger(line) ? String(line) : String(line)
}

/** 69.5 becomes 70+ when that whole number is a multiple of 5. 3.5 and 31.5 stay as written. */
export function formatPropLine(line: number, side: Side): string {
  if (side !== 'over') return formatLine(line)
  const tenths = Math.round(line * 10)
  if (tenths % 10 === 0) return formatLine(line)
  const roundedUp = (tenths + 5) / 10
  if (Number.isInteger(roundedUp) && roundedUp % 5 === 0) return `${roundedUp}+`
  return formatLine(line)
}

function formatSignedLine(line: number): string {
  const text = formatLine(line)
  return line > 0 ? `+${text}` : text
}

/** Board text: "{Player} {Line} {Stat} {Side}", with shorter forms for touchdowns, moneylines, and spreads. */
export function formatPickDescription(input: {
  subjectName: string | null
  team: string | null
  statKey: StatKey | null
  line: number | null
  side: Side | null
}): string | null {
  if (!input.statKey) return null
  const stat = PICK_STAT_NAMES[input.statKey]
  if (input.statKey === 'moneyline') {
    const team = input.team ? TEAM_NAMES[input.team] : null
    return team ? `${team} Moneyline` : null
  }
  if (input.statKey === 'spread') {
    const team = input.team ? TEAM_NAMES[input.team] : null
    if (!team || input.line == null) return null
    return `${team} ${formatSignedLine(input.line)} Spread`
  }
  if (input.statKey === 'total') {
    const game = input.subjectName?.trim()
    if (!game || input.line == null || (input.side !== 'over' && input.side !== 'under')) return null
    const side = input.side === 'over' ? 'Over' : 'Under'
    return `${game} ${formatPropLine(input.line, input.side)} Over/Under ${side}`
  }
  const name = input.subjectName?.trim()
  if (!name) return null
  if (input.statKey === 'anytime_td') return `${name} Anytime Touchdown`
  if (input.line == null || (input.side !== 'over' && input.side !== 'under')) return null
  const side = input.side === 'over' ? 'Over' : 'Under'
  return `${name} ${formatPropLine(input.line, input.side)} ${stat} ${side}`
}
