import { parseCsv } from './importSpreadsheet'
import { fanduelWagerCents, parseDollarsCell, stakeCents } from './money'
import { payoutCentsFor } from './odds'
import { stakeBpsFor, ticketFromResults } from './rules'
import type { Pick, PoolState, TicketStatus, Week } from './types'

export interface PotPoint {
  label: string
  potCents: number
  /** Pot if each one-miss loss had won that bet. */
  altCents: number
  oneLeg: boolean
}

interface SheetMoney {
  stakeCents: number | null
  missCents: number | null
  currentCents: number | null
  nextCents: number | null
}

interface ReplayWeek {
  oneLeg: boolean
  ticket: TicketStatus | 'pending'
  actualStake: number | null
  odds: number | null
  missFee: number
  impliedPayout: number | null
}

/** A $5 miss row is one person. A real parlay win would add far more than a dollar of sheet error. */
function lostByOneLeg(row: SheetMoney): boolean {
  if (row.missCents !== 500 || row.currentCents == null || row.nextCents == null || row.stakeCents == null) return false
  const profit = row.nextCents - (row.currentCents - row.stakeCents) - row.missCents
  return profit <= 150
}

function sheetFee(row: SheetMoney | undefined, missFeeCents: number): number {
  if (row?.missCents == null || missFeeCents <= 0) return 0
  return row.missCents % missFeeCents === 0 ? row.missCents : 0
}

function sheetTicket(row: SheetMoney | undefined): TicketStatus | 'pending' {
  if (row == null || row.currentCents == null || row.nextCents == null || row.stakeCents == null) return 'pending'
  if (lostByOneLeg(row)) return 'lost'
  const added = row.nextCents - (row.currentCents - row.stakeCents) - sheetFee(row, 500)
  return added > 150 ? 'won' : 'lost'
}

function impliedPayout(row: SheetMoney | undefined): number | null {
  if (row?.currentCents == null || row.stakeCents == null || row.nextCents == null) return null
  return row.nextCents - row.currentCents + row.stakeCents
}

export function sheetMoneyColumns(csv: string): (SheetMoney | undefined)[] {
  const rows = parseCsv(csv)
  const headers = (rows[0] ?? []).slice(1).map((header) => header.trim())
  const labeled = new Map<string, string[]>()
  for (const row of rows.slice(1)) {
    const label = (row[0] ?? '').trim().replace(/:$/, '')
    if (label === 'Current Pot Amount' || label === 'Bet Amount' || label === 'Misses ($5 each)' || label === 'Next Week Pot') {
      labeled.set(label, row)
    }
  }
  return headers.map((label, index) => {
    if (!label) return undefined
    const column = index + 1
    return {
      stakeCents: parseDollarsCell(labeled.get('Bet Amount')?.[column] ?? ''),
      missCents: parseDollarsCell(labeled.get('Misses ($5 each)')?.[column] ?? ''),
      currentCents: parseDollarsCell(labeled.get('Current Pot Amount')?.[column] ?? ''),
      nextCents: parseDollarsCell(labeled.get('Next Week Pot')?.[column] ?? ''),
    }
  })
}

function picksFor(state: PoolState, weekId: string): Pick[] {
  return state.picks.filter((pick) => pick.weekId === weekId)
}

function replayWeek(state: PoolState, week: Week | undefined, row: SheetMoney | undefined): ReplayWeek {
  const picks = week ? picksFor(state, week.id) : []
  const graded = picks.length > 0 && picks.every((pick) => pick.result !== 'pending')
  const misses = picks.filter((pick) => pick.result === 'miss').length
  const ticket = week?.settledTicketStatus ?? (graded ? ticketFromResults(picks.map((pick) => pick.result)) : sheetTicket(row))
  const oneLeg = ticket === 'lost' && (graded || week?.settledTicketStatus != null ? misses === 1 : row != null && lostByOneLeg(row))
  const official = week?.type !== 'special'
  const missFee = !official
    ? 0
    : graded
      ? misses * state.settings.missFeeCents
      : sheetFee(row, state.settings.missFeeCents)
  return {
    oneLeg,
    ticket: oneLeg ? 'lost' : ticket,
    actualStake: row?.stakeCents ?? week?.settledStakeCents ?? null,
    odds: week?.settledOdds ?? null,
    missFee,
    impliedPayout: week?.settledPayoutCents ?? impliedPayout(row),
  }
}

function stakeBps(week: Week | undefined, state: PoolState): number {
  if (!week) return state.settings.weeklyStakeBps
  return stakeBpsFor(week, state.settings)
}

function payoutStake(stake: number, week: Week): number {
  return week.ledgerMode === 'sheet' ? stake : fanduelWagerCents(stake)
}

function winPayout(stake: number, replay: ReplayWeek, week: Week): number | null {
  const wager = payoutStake(stake, week)
  if (replay.odds != null && replay.odds !== 0) return payoutCentsFor(wager, replay.odds)
  if (replay.impliedPayout != null && replay.actualStake != null && replay.actualStake > 0) {
    return Math.round((stake * replay.impliedPayout) / replay.actualStake)
  }
  return replay.impliedPayout
}

function startingPot(state: PoolState, columns: (SheetMoney | undefined)[], weeks: Week[]): number {
  const roster = state.players.filter((player) => player.active).length
  const buyInPot = state.settings.buyInCents * roster
  if (buyInPot > 0) return buyInPot
  return columns[weeks[0]?.sortOrder ?? 0]?.currentCents ?? 0
}

/** Apply the week's stake, miss fees, and ticket result to the pot that entered the week. */
export function potAfterWeek(potCents: number, week: Week, state: PoolState, row?: SheetMoney): number {
  if (week.ledgerMode === 'sheet' && row?.nextCents != null) return row.nextCents
  const replay = replayWeek(state, week, row)
  if (replay.ticket === 'pending') return potCents
  if (replay.ticket === 'void') return potCents
  const stake = week.settledStakeCents ?? replay.actualStake ?? stakeCents(potCents, stakeBps(week, state))
  if (replay.ticket === 'won') {
    const payout = week.settledPayoutCents ?? winPayout(stake, replay, week)
    return payout == null ? potCents : potCents - stake + payout
  }
  return potCents - stake + replay.missFee
}

export function buildPotSeries(state: PoolState, csv: string): PotPoint[] {
  const columns = sheetMoneyColumns(csv)
  const weeks = [...state.weeks].sort((a, b) => a.sortOrder - b.sortOrder)
  const settled = weeks.filter((week) => week.status === 'settled')
  const start = startingPot(state, columns, weeks)
  if (start === 0 && settled.length === 0) return []

  const points: PotPoint[] = [{ label: 'Opening', potCents: start, altCents: start, oneLeg: false }]
  let actual = start
  let alt = start
  let diverged = false
  let sheetIntact = true
  for (const week of settled) {
    if (week.ledgerMode !== 'sheet') sheetIntact = false
    const row = sheetIntact && Number.isInteger(week.sortOrder) ? columns[week.sortOrder] : undefined
    const replay = replayWeek(state, week, row)
    const previousActual = actual
    actual = potAfterWeek(actual, week, state, row)

    if (replay.oneLeg && replay.odds != null && replay.odds !== 0 && replay.actualStake != null) {
      const stake = diverged ? stakeCents(alt, stakeBps(week, state)) : replay.actualStake
      alt = alt - stake + payoutCentsFor(payoutStake(stake, week), replay.odds)
      diverged = true
    } else if (!diverged) {
      alt = replay.oneLeg ? alt : alt + (actual - previousActual)
    } else if (replay.ticket === 'won') {
      const stake = stakeCents(alt, stakeBps(week, state))
      const payout = winPayout(stake, replay, week)
      if (payout != null) alt = alt - stake + payout
    } else if (replay.ticket === 'lost') {
      const stake = stakeCents(alt, stakeBps(week, state))
      alt = alt - stake + replay.missFee
    }

    points.push({ label: week.label, potCents: actual, altCents: alt, oneLeg: replay.oneLeg })
  }
  const live = state.ledger.reduce((sum, entry) => sum + entry.amountCents, 0)
  const last = points[points.length - 1]
  if (last && live !== last.potCents) {
    const delta = live - last.potCents
    points.push({ label: 'Now', potCents: live, altCents: last.altCents + delta, oneLeg: false })
  }
  return points
}
