import { espnWeekFromLabel, withSheetStakes } from './domain/importSpreadsheet'
import sheetCsv from '../Swinter Picks Pool 2026 - Sheet1.csv?raw'
import { withKnownAthlete } from './domain/knownAthletes'
import { classifyWeeks, dropAddedSlateMondays } from './domain/rules'
import { placeDatedSpecials } from './domain/weekDates'
import type { SeasonProduction } from './domain/playerStats'
import type { LedgerEntry, Pick, Player, PoolState, PotSnapshot, Week } from './domain/types'
import { supabase } from './supabase'

export const SEASON_ID = 'season-2026'

type SeasonRow = {
  id: string
  name: string
  buy_in_cents: number
  miss_fee_cents: number
  weekly_stake_bps: number
  monday_stake_bps: number
  odds_floor: number
  monday_threshold_bps: number
  fanduel_state: string
}

type PlayerRow = {
  id: string
  name: string
  email: string
  is_commissioner: boolean
  active: boolean
  sheet_official: string | null
  sheet_specials: string | null
}

type WeekRow = {
  id: string
  label: string
  type: Week['type']
  status: Week['status']
  ledger_mode: Week['ledgerMode']
  sort_order: number
  locks_at: string | null
  parent_week_id: string | null
  eligible_player_ids: string[] | null
  monday_rule: boolean
  espn_week: number | null
  slate_date: string | null
  stake_bps: number | null
  settled_stake_cents: number | null
  settled_miss_fee_cents: number | null
  settled_ticket_status: Week['settledTicketStatus']
  settled_payout_cents: number | null
  settled_odds: number | null
}

type PickRow = {
  id: string
  week_id: string
  player_id: string
  description: string
  american_odds: number | null
  stat_key: Pick['statKey']
  subject_name: string | null
  team: string | null
  espn_athlete_id: string | null
  line: number | null
  side: Pick['side']
  fanduel_market_id: string | null
  fanduel_selection_id: string | null
  result: Pick['result']
  result_note: string | null
  paid_up: boolean | null
  updated_at: string
  updated_by: string | null
}

type LedgerRow = {
  id: string
  week_id: string | null
  player_id: string | null
  type: LedgerEntry['type']
  amount_cents: number
  note: string
  created_at: string
  created_by: string | null
  generated: boolean
}

type SnapshotRow = {
  id: string
  label: string
  pot_cents: number
  kind: PotSnapshot['kind']
}

export function toPayload(state: PoolState) {
  return { seasonId: SEASON_ID, ...state }
}

function weekFromRow(row: WeekRow): Week {
  return {
    id: row.id,
    label: row.label,
    type: row.type,
    status: row.status,
    ledgerMode: row.ledger_mode,
    sortOrder: Number(row.sort_order),
    locksAt: row.locks_at,
    parentWeekId: row.parent_week_id,
    eligiblePlayerIds: row.eligible_player_ids,
    mondayRule: row.monday_rule,
    espnWeek: row.espn_week ?? espnWeekFromLabel(row.label),
    slateDate: row.slate_date ? row.slate_date.slice(0, 10) : null,
    stakeBps: row.stake_bps,
    settledStakeCents: row.settled_stake_cents,
    settledMissFeeCents: row.settled_miss_fee_cents,
    settledTicketStatus: row.settled_ticket_status,
    settledPayoutCents: row.settled_payout_cents,
    settledOdds: row.settled_odds,
  }
}

function pickFromRow(row: PickRow): Pick {
  return withKnownAthlete({
    id: row.id,
    weekId: row.week_id,
    playerId: row.player_id,
    description: row.description,
    americanOdds: row.american_odds,
    statKey: row.stat_key,
    subjectName: row.subject_name,
    team: row.team,
    espnAthleteId: row.espn_athlete_id,
    line: row.line == null ? null : Number(row.line),
    side: row.side,
    fanduelMarketId: row.fanduel_market_id,
    fanduelSelectionId: row.fanduel_selection_id,
    result: row.result,
    resultNote: row.result_note,
    paidUp: row.paid_up === true,
    updatedAt: row.updated_at,
    updatedBy: row.updated_by ?? '',
  })
}

export async function claimSession(code: string | null): Promise<string | null> {
  const { data, error } = await supabase.rpc('claim_session', { code })
  if (error) throw error
  return data
}

export async function loadPool(): Promise<PoolState> {
  const [seasons, players, weeks, picks, ledger, snapshots] = await Promise.all([
    supabase.from('seasons').select('*').eq('id', SEASON_ID).maybeSingle(),
    supabase.from('players').select('id, name, email, is_commissioner, active, sheet_official, sheet_specials, sort_order').order('sort_order'),
    supabase.from('weeks').select('*').order('sort_order'),
    supabase.from('picks').select('*'),
    supabase.from('ledger_entries').select('*').order('created_at'),
    supabase.from('pot_snapshots').select('*').order('id'),
  ])
  for (const result of [seasons, players, weeks, picks, ledger, snapshots]) {
    if (result.error) throw result.error
  }
  const season = seasons.data as SeasonRow | null
  if (!season) throw new Error('The pool is not in the database yet.')
  return withSheetStakes(dropAddedSlateMondays(classifyWeeks({
    settings: {
      seasonName: season.name,
      buyInCents: season.buy_in_cents,
      missFeeCents: season.miss_fee_cents,
      weeklyStakeBps: season.weekly_stake_bps,
      mondayStakeBps: season.monday_stake_bps,
      oddsFloor: season.odds_floor,
      mondayThresholdBps: season.monday_threshold_bps,
      fanduelState: season.fanduel_state,
    },
    players: ((players.data ?? []) as PlayerRow[]).map(
      (row): Player => ({
        id: row.id,
        name: row.name,
        email: row.email,
        isCommissioner: row.is_commissioner,
        active: row.active,
        sheetOfficial: row.sheet_official,
        sheetSpecials: row.sheet_specials,
      }),
    ),
    weeks: placeDatedSpecials(
      ((weeks.data ?? []) as WeekRow[]).map(weekFromRow),
      Number(season.name) || 2026,
    ),
    picks: ((picks.data ?? []) as PickRow[]).map(pickFromRow),
    ledger: ((ledger.data ?? []) as LedgerRow[]).map(
      (row): LedgerEntry => ({
        id: row.id,
        weekId: row.week_id,
        playerId: row.player_id,
        type: row.type,
        amountCents: row.amount_cents,
        note: row.note,
        createdAt: row.created_at,
        createdBy: row.created_by,
        generated: row.generated,
      }),
    ),
    snapshots: ((snapshots.data ?? []) as SnapshotRow[]).map((row) => ({
      label: row.label,
      potCents: row.pot_cents,
      kind: row.kind,
    })),
  })), sheetCsv)
}

export async function savePool(state: PoolState): Promise<void> {
  const { error } = await supabase.rpc('replace_pool', { payload: toPayload(state) })
  if (error) throw error
}

export async function loadSeasonStats(year: number): Promise<{ production: Record<string, SeasonProduction>; fetchedAt: string | null }> {
  const { data, error } = await supabase.from('player_season_stats').select('athlete_id, games, yards, fetched_at').eq('season_year', year)
  if (error) throw error
  const production: Record<string, SeasonProduction> = {}
  let fetchedAt: string | null = null
  for (const row of data ?? []) {
    const games = Number(row.games)
    const yards = Number(row.yards)
    if (!row.athlete_id || games <= 0) continue
    production[row.athlete_id] = { games, yards, yardsPerGame: yards / games }
    if (!fetchedAt || row.fetched_at > fetchedAt) fetchedAt = row.fetched_at
  }
  return { production, fetchedAt }
}

export async function loadLegActuals(): Promise<Record<string, number>> {
  const { data, error } = await supabase.from('leg_actuals').select('pick_id, actual')
  if (error) throw error
  const actuals: Record<string, number> = {}
  for (const row of data ?? []) {
    const actual = Number(row.actual)
    if (row.pick_id && row.actual != null && Number.isFinite(actual)) actuals[row.pick_id] = actual
  }
  return actuals
}

export async function loadLegDisplays(): Promise<Record<string, string>> {
  const { data, error } = await supabase.from('leg_actuals').select('pick_id, actual, display')
  if (error) throw error
  const displays: Record<string, string> = {}
  for (const row of data ?? []) {
    if (!row.pick_id) continue
    if (typeof row.display === 'string' && row.display.trim()) {
      displays[row.pick_id] = row.display.trim()
      continue
    }
    const actual = Number(row.actual)
    if (row.actual != null && Number.isFinite(actual)) displays[row.pick_id] = String(actual)
  }
  return displays
}

export async function saveRefreshedStats(
  seasonYear: number,
  seasonRows: { athlete_id: string; games: number; yards: number }[],
  actualRows: { pick_id: string; actual: number | null; display: string }[],
): Promise<void> {
  const { error } = await supabase.rpc('save_refreshed_stats', {
    season_year: seasonYear,
    season_rows: seasonRows,
    actual_rows: actualRows,
  })
  if (error) throw new Error(error.message)
}

export async function saveLegActuals(
  actualRows: { pick_id: string; actual: number | null; display: string }[],
): Promise<void> {
  if (actualRows.length === 0) return
  const { error } = await supabase.rpc('save_leg_actuals', { actual_rows: actualRows })
  if (error) throw new Error(error.message)
}

export async function deleteLegActuals(pickIds: string[]): Promise<void> {
  if (pickIds.length === 0) return
  const { error } = await supabase.rpc('delete_leg_actuals', { pick_ids: pickIds })
  if (error) throw new Error(error.message)
}

export async function deleteOrphanLegActuals(): Promise<void> {
  const { error } = await supabase.rpc('delete_orphan_leg_actuals')
  if (error) throw new Error(error.message)
}

export async function deleteOwnPick(pickId: string): Promise<void> {
  const { error, count } = await supabase.from('picks').delete({ count: 'exact' }).eq('id', pickId)
  if (error) throw error
  if (!count) throw new Error('The pick was not cleared.')
}

export async function saveOwnPick(pick: Pick): Promise<void> {
  const { error } = await supabase.from('picks').upsert({
    id: pick.id,
    week_id: pick.weekId,
    player_id: pick.playerId,
    description: pick.description,
    american_odds: pick.americanOdds,
    stat_key: pick.statKey,
    subject_name: pick.subjectName,
    team: pick.team,
    espn_athlete_id: pick.espnAthleteId,
    line: pick.line,
    side: pick.side,
    fanduel_market_id: pick.fanduelMarketId || null,
    fanduel_selection_id: pick.fanduelSelectionId || null,
    result: pick.result,
    result_note: pick.resultNote,
    updated_at: pick.updatedAt,
    updated_by: pick.updatedBy || null,
  })
  if (error) throw error
}
