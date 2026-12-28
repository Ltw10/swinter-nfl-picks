import type { LegResult, Pick, Player, PoolState, Settings, TicketStatus, Week, WeekType } from './types'
import { isOddsAllowed } from './odds'

export function isMondaySpecialLabel(label: string): boolean {
  return /\bmnf\b|monday/i.test(label)
}

/** Added slates such as TNF Special sit beside a numbered week and reuse that ESPN week. */
export function isAddedSlateLabel(label: string): boolean {
  return /tnf|special/i.test(label) && !isMondaySpecialLabel(label)
}

export function isStandardOfficialLabel(label: string): boolean {
  const text = label.trim()
  return /^week\s+\d+$/i.test(text) || /^opening day$/i.test(text) || /thank/i.test(text)
}

/** A special is a slate where only part of the group picks. Everyone choosing makes a regular week. */
export function classifiedWeekType(
  week: { label: string; status: Week['status']; mondayRule: boolean; eligiblePlayerIds: string[] | null },
  rosterCount: number,
  pickerCount: number,
): WeekType {
  if (week.mondayRule || isMondaySpecialLabel(week.label)) return 'special'
  if (week.eligiblePlayerIds != null && rosterCount > 0 && week.eligiblePlayerIds.length < rosterCount) return 'special'
  const closed = week.status === 'locked' || week.status === 'settled'
  if (!isStandardOfficialLabel(week.label) && closed && pickerCount > 0 && rosterCount > 0 && pickerCount < rosterCount) {
    return 'special'
  }
  return 'official'
}

/** Monday opens only after a normal week. An added slate such as Christmas Special does not open one. */
export function dropAddedSlateMondays(state: PoolState): PoolState {
  const drop = new Set(
    state.weeks
      .filter((week) => week.mondayRule && week.status !== 'settled' && week.status !== 'locked')
      .filter((week) => {
        const parent = state.weeks.find((item) => item.id === week.parentWeekId)
        return !parent || !isStandardOfficialLabel(parent.label)
      })
      .map((week) => week.id),
  )
  if (drop.size === 0) return state
  return {
    ...state,
    weeks: state.weeks.filter((week) => !drop.has(week.id)),
    picks: state.picks.filter((pick) => !drop.has(pick.weekId)),
    ledger: state.ledger.filter((entry) => entry.weekId == null || !drop.has(entry.weekId)),
  }
}

export function isCommissioner(state: PoolState, playerId: string): boolean {
  return state.players.some((player) => player.id === playerId && player.isCommissioner && player.active)
}

export function activePlayers(state: PoolState): Player[] {
  return state.players.filter((player) => player.active)
}

export function classifyWeeks(state: PoolState): PoolState {
  const roster = activePlayers(state).length
  return {
    ...state,
    weeks: state.weeks.map((week) => {
      const pickers = new Set(
        state.picks.filter((pick) => pick.weekId === week.id && pick.description.trim()).map((pick) => pick.playerId),
      ).size
      return { ...week, type: classifiedWeekType(week, roster, pickers) }
    }),
  }
}

export function weekById(state: PoolState, weekId: string): Week | undefined {
  return state.weeks.find((week) => week.id === weekId)
}

export function pickFor(state: PoolState, weekId: string, playerId: string): Pick | undefined {
  return state.picks.find((pick) => pick.weekId === weekId && pick.playerId === playerId)
}

export function picksForWeek(state: PoolState, weekId: string): Pick[] {
  return state.picks.filter((pick) => pick.weekId === weekId)
}

/** Monday opens only when someone hit, and the hit count is at or below the roster threshold. */
export function mondayShouldOpen(hitCount: number, rosterCount: number, thresholdBps: number): boolean {
  if (hitCount <= 0 || rosterCount <= 0) return false
  const limit = Math.floor((rosterCount * thresholdBps) / 10000)
  return hitCount <= limit
}

export function stakeBpsFor(week: Week, settings: Settings): number {
  if (week.stakeBps != null) return week.stakeBps
  return week.type === 'special' ? settings.mondayStakeBps : settings.weeklyStakeBps
}

/** The latest open week on the board is current. */
export function currentWeek(weeks: Week[]): Week | undefined {
  const ordered = [...weeks].sort((a, b) => a.sortOrder - b.sortOrder)
  const open = ordered.filter((week) => week.status === 'open')
  if (open.length > 0) return open[open.length - 1]
  return ordered.filter((week) => week.status !== 'scheduled').at(-1)
}

export function canPlayerPick(state: PoolState, actorId: string, week: Week, targetPlayerId: string): string | null {
  const commissioner = isCommissioner(state, actorId)
  if (!commissioner && actorId !== targetPlayerId) return 'You can only file your own leg.'
  if (!state.players.some((player) => player.id === targetPlayerId && player.active)) {
    return 'That player is not in the pool.'
  }
  if (week.status === 'void') return 'This week is void.'
  if (week.status === 'scheduled') return 'This week is not open yet.'
  if (!commissioner && week.status !== 'open') return 'Picks are locked.'
  if (week.eligiblePlayerIds && !week.eligiblePlayerIds.includes(targetPlayerId) && !commissioner) {
    return 'Monday is only open to players who hit on Sunday.'
  }
  return null
}

export function pickBlockReason(
  state: PoolState,
  actorId: string,
  week: Week,
  targetPlayerId: string,
  odds: number | null,
): string | null {
  const eligibility = canPlayerPick(state, actorId, week, targetPlayerId)
  if (eligibility) return eligibility
  if (odds == null && !isCommissioner(state, actorId)) return 'Enter the FanDuel odds for this leg.'
  if (odds != null && !isCommissioner(state, actorId) && !isOddsAllowed(odds, state.settings.oddsFloor)) {
    return `Odds have to be ${state.settings.oddsFloor} or longer.`
  }
  return null
}

export function hitters(state: PoolState, weekId: string): Player[] {
  return activePlayers(state).filter((player) => pickFor(state, weekId, player.id)?.result === 'hit')
}

/** One missed leg loses the parlay. A win waits until every leg is graded. */
export function ticketFromResults(results: LegResult[]): TicketStatus | 'pending' {
  if (results.some((result) => result === 'miss')) return 'lost'
  if (results.length === 0 || results.some((result) => result === 'pending')) return 'pending'
  if (results.every((result) => result === 'push' || result === 'void')) return 'void'
  return 'won'
}
