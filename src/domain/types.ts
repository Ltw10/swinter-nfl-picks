export type WeekType = 'official' | 'special'
export type WeekStatus = 'scheduled' | 'open' | 'locked' | 'settled' | 'void'
/** sheet weeks keep the imported pot. app weeks post stake, payout, and miss fees. */
export type LedgerMode = 'sheet' | 'app'
export type LegResult = 'pending' | 'hit' | 'miss' | 'push' | 'void'

export function formatResult(result: LegResult): string {
  return result.charAt(0).toUpperCase() + result.slice(1)
}
export type Side = 'over' | 'under' | 'at_least' | 'yes'
export type StatKey =
  | 'receiving_yards'
  | 'receptions'
  | 'rushing_yards'
  | 'rush_rec_yards'
  | 'passing_yards'
  | 'passing_tds'
  | 'anytime_td'
  | 'moneyline'
  | 'spread'
  | 'total'
export type LedgerType = 'import' | 'buy_in' | 'stake' | 'payout' | 'miss_fee' | 'adjustment' | 'distribution'
export type TicketStatus = 'won' | 'lost' | 'void'

export interface Settings {
  seasonName: string
  buyInCents: number
  missFeeCents: number
  /** 1500 = 15% */
  weeklyStakeBps: number
  /** 300 = 3% */
  mondayStakeBps: number
  /** American odds. A leg must be this price or longer. */
  oddsFloor: number
  /** 5000 = Monday opens when hits are at or below half the roster. */
  mondayThresholdBps: number
  /** Two-letter FanDuel state used in the bet-slip host. */
  fanduelState: string
}

export interface Player {
  id: string
  name: string
  email: string
  isCommissioner: boolean
  active: boolean
  /** Record printed on the spreadsheet, before legs were graded in the app. */
  sheetOfficial: string | null
  sheetSpecials: string | null
}

export interface Week {
  id: string
  label: string
  type: WeekType
  status: WeekStatus
  ledgerMode: LedgerMode
  sortOrder: number
  locksAt: string | null
  parentWeekId: string | null
  /** null means every active player may pick. */
  eligiblePlayerIds: string[] | null
  /** Set when this special was created by the Monday rule, so regrading can open or close it. */
  mondayRule: boolean
  espnWeek: number | null
  /** Calendar date of the slate, YYYY-MM-DD. Used to place an added special on the board. */
  slateDate: string | null
  /** Stake percent for this week, in basis points. Null means the season weekly or Monday percent. */
  stakeBps: number | null
  settledStakeCents: number | null
  settledMissFeeCents: number | null
  settledTicketStatus: TicketStatus | null
  settledPayoutCents: number | null
  settledOdds: number | null
}

export interface Pick {
  id: string
  weekId: string
  playerId: string
  description: string
  americanOdds: number | null
  statKey: StatKey | null
  subjectName: string | null
  team: string | null
  /** ESPN athlete id. Set when the name is a known player, so later grading does not depend on the text. */
  espnAthleteId: string | null
  line: number | null
  side: Side | null
  fanduelMarketId: string | null
  fanduelSelectionId: string | null
  result: LegResult
  resultNote: string | null
  /** Admin marked the $5 miss fee as received. */
  paidUp?: boolean
  updatedAt: string
  updatedBy: string
}

export interface LedgerEntry {
  id: string
  weekId: string | null
  type: LedgerType
  amountCents: number
  playerId: string | null
  note: string
  createdAt: string
  createdBy: string | null
  /** Replaced as a group when a week is settled again. */
  generated: boolean
}

export interface PotSnapshot {
  label: string
  potCents: number
  kind: 'sheet' | 'app'
}

export interface PoolState {
  settings: Settings
  players: Player[]
  weeks: Week[]
  picks: Pick[]
  ledger: LedgerEntry[]
  snapshots: PotSnapshot[]
}

export interface GradeInput {
  playerId: string
  result: LegResult
  note: string | null
}

export interface PickInput {
  weekId: string
  playerId: string
  description: string
  americanOdds: number | null
  statKey: StatKey | null
  subjectName: string | null
  team: string | null
  espnAthleteId: string | null
  line: number | null
  side: Side | null
  fanduelMarketId: string | null
  fanduelSelectionId: string | null
  result?: LegResult
  resultNote?: string | null
}

export type Action =
  | { type: 'save-pick'; actorId: string; at: string; pick: PickInput }
  | { type: 'clear-pick'; actorId: string; weekId: string; playerId: string }
  | { type: 'set-paid-up'; actorId: string; weekId: string; playerId: string; paidUp: boolean }
  | { type: 'save-grades'; actorId: string; weekId: string; grades: GradeInput[] }
  | { type: 'save-ticket-odds'; actorId: string; weekId: string; odds: number }
  | {
      type: 'settle-week'
      actorId: string
      at: string
      weekId: string
      grades: GradeInput[]
      stakeCents: number
      payoutCents: number
      ticketStatus: TicketStatus
      ticketOdds: number | null
      postMoney: boolean
    }
  | { type: 'set-week-status'; actorId: string; weekId: string; status: WeekStatus }
  | { type: 'lock-picks'; actorId: string; weekId: string; odds: { pickId: string; americanOdds: number }[] }
  | { type: 'set-lock-time'; actorId: string; weekId: string; locksAt: string | null }
  | { type: 'save-settings'; actorId: string; settings: Settings }
  | { type: 'set-pot'; actorId: string; at: string; amountCents: number; note: string }
  | { type: 'add-player'; actorId: string; at: string; name: string; email: string; isCommissioner: boolean }
  | {
      type: 'update-player'
      actorId: string
      playerId: string
      name: string
      email: string
      isCommissioner: boolean
      active: boolean
    }
  | {
      type: 'open-special'
      actorId: string
      label: string
      parentWeekId: string | null
      eligiblePlayerIds: string[] | null
      espnWeek: number | null
      slateDate: string
      stakeBps: number
    }
  | { type: 'replace'; state: PoolState }

export const STAT_LABELS: Record<StatKey, string> = {
  receiving_yards: 'Receiving yards',
  receptions: 'Receptions',
  rushing_yards: 'Rushing yards',
  rush_rec_yards: 'Rushing + receiving yards',
  passing_yards: 'Passing yards',
  passing_tds: 'Passing touchdowns',
  anytime_td: 'Anytime touchdown',
  moneyline: 'Moneyline',
  spread: 'Spread',
  total: 'Over/Under',
}
