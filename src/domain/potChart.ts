import { parseCsv } from './importSpreadsheet'
import { parseDollarsCell } from './money'
import { payoutCentsFor } from './odds'
import type { PoolState, PotSnapshot } from './types'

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

/** A $5 miss row is one person. A real parlay win would add far more than a dollar of sheet error. */
function lostByOneLeg(row: SheetMoney): boolean {
  if (row.missCents !== 500 || row.currentCents == null || row.nextCents == null || row.stakeCents == null) return false
  const profit = row.nextCents - (row.currentCents - row.stakeCents) - row.missCents
  return profit <= 150
}

export function sheetMoneyByLabel(csv: string): Map<string, SheetMoney> {
  const rows = parseCsv(csv)
  const headers = (rows[0] ?? []).slice(1).map((header) => header.trim())
  const labeled = new Map<string, string[]>()
  for (const row of rows.slice(1)) {
    const label = (row[0] ?? '').trim().replace(/:$/, '')
    if (label === 'Current Pot Amount' || label === 'Bet Amount' || label === 'Misses ($5 each)' || label === 'Next Week Pot') {
      labeled.set(label, row)
    }
  }
  const money = new Map<string, SheetMoney>()
  headers.forEach((label, index) => {
    if (!label) return
    const column = index + 1
    money.set(label, {
      stakeCents: parseDollarsCell(labeled.get('Bet Amount')?.[column] ?? ''),
      missCents: parseDollarsCell(labeled.get('Misses ($5 each)')?.[column] ?? ''),
      currentCents: parseDollarsCell(labeled.get('Current Pot Amount')?.[column] ?? ''),
      nextCents: parseDollarsCell(labeled.get('Next Week Pot')?.[column] ?? ''),
    })
  })
  return money
}

function weekLabel(snapshot: PotSnapshot): string {
  return snapshot.label.replace(/^After\s+/, '')
}

/**
 * Change in the pot if that week's one miss had been a hit.
 * Saved parlay odds pay the real return. The spreadsheet did not record a price,
 * so those weeks put the stake back and leave out the $5.
 */
function altDelta(stakeCents: number | null, odds: number | null): number {
  if (stakeCents != null && odds != null && odds !== 0) return -stakeCents + payoutCentsFor(stakeCents, odds)
  return 0
}

export function buildPotSeries(state: PoolState, csv: string): PotPoint[] {
  const sheet = sheetMoneyByLabel(csv)
  const snapshots = state.snapshots.filter((point) => point.potCents > 0)
  const opening = sheet.get(weekLabel(snapshots[0] ?? { label: '', potCents: 0, kind: 'sheet' }))?.currentCents
  const start = opening ?? snapshots[0]?.potCents ?? 0
  if (snapshots.length === 0 && start === 0) return []

  const points: PotPoint[] = [{ label: 'Opening', potCents: start, altCents: start, oneLeg: false }]
  let actual = start
  let alt = start
  for (const snapshot of snapshots) {
    const label = weekLabel(snapshot)
    const delta = snapshot.potCents - actual
    actual = snapshot.potCents
    const week = state.weeks.find((item) => item.label === label)
    const fromApp = week != null && week.ledgerMode === 'app' && week.settledTicketStatus != null
    let oneLeg = false
    let stake: number | null = null
    let odds: number | null = null
    if (fromApp && week) {
      const misses = state.picks.filter((pick) => pick.weekId === week.id && pick.result === 'miss')
      oneLeg = week.settledTicketStatus === 'lost' && misses.length === 1
      stake = week.settledStakeCents
      odds = week.settledOdds
    } else {
      const row = sheet.get(label)
      oneLeg = row != null && lostByOneLeg(row)
      stake = row?.stakeCents ?? null
    }
    alt += oneLeg ? altDelta(stake, odds) : delta
    points.push({ label, potCents: actual, altCents: alt, oneLeg })
  }
  const live = state.ledger.reduce((sum, entry) => sum + entry.amountCents, 0)
  const last = points[points.length - 1]
  if (last && live !== last.potCents) {
    const delta = live - last.potCents
    points.push({ label: 'Now', potCents: live, altCents: last.altCents + delta, oneLeg: false })
  }
  return points
}
