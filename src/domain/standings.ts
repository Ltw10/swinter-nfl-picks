import { formatUsd } from './money'
import type { Pick, Player, Week, WeekType } from './types'

export function gradedRecord(picks: Pick[], weeks: Week[], playerId: string, type: WeekType): { wins: number; losses: number } {
  const ids = new Set(weeks.filter((week) => week.type === type && week.status !== 'void').map((week) => week.id))
  let wins = 0
  let losses = 0
  for (const pick of picks) {
    if (pick.playerId !== playerId || !ids.has(pick.weekId)) continue
    if (pick.result === 'hit') wins += 1
    if (pick.result === 'miss') losses += 1
  }
  return { wins, losses }
}

export function missFeesPaid(entries: { playerId: string | null; type: string; amountCents: number }[], playerId: string): number {
  return entries
    .filter((entry) => entry.playerId === playerId && entry.type === 'miss_fee' && entry.amountCents > 0)
    .reduce((sum, entry) => sum + entry.amountCents, 0)
}

export function formatRecord(record: { wins: number; losses: number }): string {
  if (record.wins === 0 && record.losses === 0) return '—'
  return `${record.wins}-${record.losses}`
}

export function payoutPerPlayerCents(pot: number, playerCount: number): number | null {
  if (playerCount <= 0) return null
  return Math.round(pot / playerCount)
}

/** Losses in a sheet record such as "12 - 3". Specials are not official misses. */
export function sheetLosses(record: string | null): number {
  if (!record) return 0
  const match = record.trim().match(/^(\d+)\s*-\s*(\d+)$/)
  return match ? Number(match[2]) : 0
}

export function officialMisses(picks: Pick[], weeks: Week[], player: Player): number {
  const appWeekIds = new Set(
    weeks.filter((week) => week.type === 'official' && week.ledgerMode === 'app' && week.status !== 'void').map((week) => week.id),
  )
  let appMisses = 0
  for (const pick of picks) {
    if (pick.playerId === player.id && appWeekIds.has(pick.weekId) && pick.result === 'miss') appMisses += 1
  }
  return sheetLosses(player.sheetOfficial) + appMisses
}

export function playerNetCents(payoutCents: number, buyInCents: number, missFeeCents: number, misses: number): number {
  return payoutCents - buyInCents - missFeeCents * misses
}

export function formatSignedUsd(cents: number): string {
  if (cents > 0) return `+${formatUsd(cents)}`
  return formatUsd(cents)
}

export function playerName(players: Player[], playerId: string): string {
  return players.find((player) => player.id === playerId)?.name ?? 'Player'
}
