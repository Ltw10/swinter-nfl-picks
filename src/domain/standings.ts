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

export function missFeesCents(misses: number, missFeeCents: number): number {
  return misses * missFeeCents
}

export function formatRecord(record: { wins: number; losses: number }): string {
  if (record.wins === 0 && record.losses === 0) return '—'
  return `${record.wins}-${record.losses}`
}

export function payoutPerPlayerCents(pot: number, playerCount: number): number | null {
  if (playerCount <= 0) return null
  return Math.round(pot / playerCount)
}

export function officialMisses(picks: Pick[], weeks: Week[], player: Player): number {
  return gradedRecord(picks, weeks, player.id, 'official').losses
}

/** Official-week misses still waiting on the $5 payment. Specials do not charge that fee. */
export function unpaidOfficialMisses(picks: Pick[], weeks: Week[], playerId: string): Week[] {
  const official = weeks
    .filter((week) => week.type === 'official' && week.status !== 'void')
    .sort((a, b) => a.sortOrder - b.sortOrder)
  return official.filter((week) => {
    const pick = picks.find((item) => item.weekId === week.id && item.playerId === playerId)
    return pick?.result === 'miss' && pick.paidUp !== true
  })
}

export function missNeedsPayment(week: Week, pick: Pick | undefined): boolean {
  return Boolean(pick && week.type === 'official' && week.status !== 'void' && pick.result === 'miss')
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
