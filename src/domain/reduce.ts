import type { Action, GradeInput, LedgerEntry, Pick, PoolState, Week } from './types'
import { activePlayers, canPlayerPick, classifiedWeekType, classifyWeeks, hitters, isCommissioner, isStandardOfficialLabel, mondayShouldOpen, pickBlockReason, pickFor, weekById } from './rules'
import { addDays, knownSunday, placementForDate } from './weekDates'

function withPick(state: PoolState, pick: Pick): PoolState {
  const picks = state.picks.filter((existing) => existing.id !== pick.id)
  picks.push(pick)
  return { ...state, picks }
}

function resultFor(grades: GradeInput[], playerId: string, existing: Pick | undefined, required: boolean): GradeInput['result'] | null {
  const grade = grades.find((item) => item.playerId === playerId)
  if (grade) return grade.result
  if (existing) return existing.result
  return required ? 'miss' : null
}

export function ledgerWithoutWeek(state: PoolState, weekId: string): LedgerEntry[] {
  return state.ledger.filter((entry) => !(entry.generated && entry.weekId === weekId))
}

export function potExcludingWeek(state: PoolState, weekId: string): number {
  return ledgerWithoutWeek(state, weekId).reduce((sum, entry) => sum + entry.amountCents, 0)
}

/** Pot after every earlier week on the board, before this week and any later week. */
export function potBeforeWeek(state: PoolState, weekId: string): number {
  const week = state.weeks.find((item) => item.id === weekId)
  if (!week) return state.ledger.reduce((sum, entry) => sum + entry.amountCents, 0)
  const later = new Set(state.weeks.filter((item) => item.sortOrder > week.sortOrder).map((item) => item.id))
  return state.ledger
    .filter((entry) => !(entry.generated && entry.weekId != null && (entry.weekId === weekId || later.has(entry.weekId))))
    .reduce((sum, entry) => sum + entry.amountCents, 0)
}

function applyGrades(
  state: PoolState,
  week: Week,
  grades: GradeInput[],
  fillMisses: boolean,
  at: string,
  actorId: string,
): PoolState {
  let next = state
  const players =
    week.type === 'official' && fillMisses
      ? activePlayers(state)
      : activePlayers(state).filter((player) => grades.some((grade) => grade.playerId === player.id) || pickFor(state, week.id, player.id))
  for (const player of players) {
    const existing = pickFor(next, week.id, player.id)
    let result = resultFor(grades, player.id, existing, fillMisses && week.type === 'official')
    if (fillMisses && week.type === 'official' && (result == null || result === 'pending')) result = 'miss'
    if (!result || result === 'pending') continue
    const grade = grades.find((item) => item.playerId === player.id)
    if (!existing) {
      next = withPick(next, {
        id: `pick-${week.id}-${player.id}`,
        weekId: week.id,
        playerId: player.id,
        description: result === 'miss' ? 'No pick' : 'Graded leg',
        americanOdds: null,
        statKey: null,
        subjectName: null,
        team: null,
        espnAthleteId: null,
        line: null,
        side: null,
        fanduelMarketId: null,
        fanduelSelectionId: null,
        result,
        resultNote: grade?.note ?? 'No pick at lock.',
        paidUp: false,
        updatedAt: at,
        updatedBy: actorId,
      })
      continue
    }
    next = withPick(next, {
      ...existing,
      result,
      resultNote: grade?.note ?? existing.resultNote,
      paidUp: result === 'miss' ? existing.paidUp === true : false,
    })
  }
  return next
}

function syncMonday(state: PoolState, parent: Week): PoolState {
  const childId = `monday-${parent.id}`
  if (!isStandardOfficialLabel(parent.label)) {
    const existing = state.weeks.find((week) => week.id === childId)
    if (!existing || existing.status === 'settled' || existing.status === 'locked') return state
    return {
      ...state,
      weeks: state.weeks.filter((week) => week.id !== childId),
      picks: state.picks.filter((pick) => pick.weekId !== childId),
    }
  }
  if (parent.type !== 'official' || parent.ledgerMode !== 'app' || parent.status !== 'settled') return state
  const roster = activePlayers(state)
  const winners = hitters(state, parent.id)
  const shouldOpen = mondayShouldOpen(winners.length, roster.length, state.settings.mondayThresholdBps)
  const existing = state.weeks.find((week) => week.id === childId)
  const eligible = winners.map((player) => player.id)

  if (!shouldOpen) {
    if (!existing || existing.status === 'settled' || existing.status === 'locked') return state
    return {
      ...state,
      weeks: state.weeks.map((week) => (week.id === childId ? { ...week, status: 'void', eligiblePlayerIds: eligible } : week)),
      picks: state.picks.filter((pick) => pick.weekId !== childId),
    }
  }

  if (!existing) {
    const created: Week = {
      id: childId,
      label: `${parent.label}: Monday`,
      type: 'special',
      status: 'open',
      ledgerMode: 'app',
      sortOrder: parent.sortOrder + 0.5,
      locksAt: null,
      parentWeekId: parent.id,
      eligiblePlayerIds: eligible,
      mondayRule: true,
      espnWeek: parent.espnWeek,
      slateDate: (() => {
        const sunday = knownSunday(Number(state.settings.seasonName) || 2026, parent.espnWeek)
        return sunday ? addDays(sunday, 1) : null
      })(),
      stakeBps: null,
      settledStakeCents: null,
      settledMissFeeCents: null,
      settledTicketStatus: null,
      settledPayoutCents: null,
      settledOdds: null,
    }
    return { ...state, weeks: [...state.weeks, created] }
  }

  if (existing.status === 'settled' || existing.status === 'locked') {
    return {
      ...state,
      weeks: state.weeks.map((week) => (week.id === childId ? { ...week, eligiblePlayerIds: eligible } : week)),
    }
  }

  return {
    ...state,
    weeks: state.weeks.map((week) =>
      week.id === childId ? { ...week, status: 'open', eligiblePlayerIds: eligible } : week,
    ),
    picks: state.picks.filter((pick) => pick.weekId !== childId || eligible.includes(pick.playerId)),
  }
}

function countCommissioners(state: PoolState, nextValue: { id: string; isCommissioner: boolean; active: boolean }): number {
  return state.players.filter((player) => {
    if (player.id === nextValue.id) return nextValue.active && nextValue.isCommissioner
    return player.active && player.isCommissioner
  }).length
}

export function reduce(state: PoolState, action: Action): PoolState {
  return classifyWeeks(applyAction(state, action))
}

function applyAction(state: PoolState, action: Action): PoolState {
  switch (action.type) {
    case 'replace':
      return action.state
    case 'save-settings':
      if (!isCommissioner(state, action.actorId)) return state
      return { ...state, settings: action.settings }
    case 'set-pot': {
      if (!isCommissioner(state, action.actorId)) return state
      const note = action.note.trim()
      if (!note) return state
      const current = state.ledger.reduce((sum, entry) => sum + entry.amountCents, 0)
      const delta = action.amountCents - current
      if (delta === 0) return state
      return {
        ...state,
        ledger: [
          ...state.ledger,
          {
            id: `adjust-${action.at}`,
            weekId: null,
            type: 'adjustment',
            amountCents: delta,
            playerId: null,
            note,
            createdAt: action.at,
            createdBy: action.actorId,
            generated: false,
          },
        ],
      }
    }
    case 'add-player': {
      if (!isCommissioner(state, action.actorId)) return state
      const name = action.name.trim()
      if (!name) return state
      const idBase = slugSafe(name)
      const id = state.players.some((player) => player.id === idBase) ? `${idBase}-${action.at.slice(11, 19)}` : idBase
      return {
        ...state,
        players: [
          ...state.players,
          {
            id,
            name,
            email: action.email.trim(),
            isCommissioner: action.isCommissioner,
            active: true,
            sheetOfficial: null,
            sheetSpecials: null,
          },
        ],
      }
    }
    case 'update-player': {
      if (!isCommissioner(state, action.actorId)) return state
      const current = state.players.find((player) => player.id === action.playerId)
      if (!current) return state
      if (countCommissioners(state, { id: action.playerId, isCommissioner: action.isCommissioner, active: action.active }) < 1) return state
      return {
        ...state,
        players: state.players.map((player) =>
          player.id === action.playerId
            ? {
                ...player,
                name: action.name.trim() || player.name,
                email: action.email.trim(),
                isCommissioner: action.isCommissioner,
                active: action.active,
              }
            : player,
        ),
      }
    }
    case 'set-week-status': {
      if (!isCommissioner(state, action.actorId)) return state
      return {
        ...state,
        weeks: state.weeks.map((week) => (week.id === action.weekId ? { ...week, status: action.status } : week)),
      }
    }
    case 'lock-picks': {
      if (!isCommissioner(state, action.actorId)) return state
      const week = state.weeks.find((item) => item.id === action.weekId)
      if (!week || week.status !== 'open') return state
      const prices = new Map(action.odds.map((item) => [item.pickId, item.americanOdds]))
      return {
        ...state,
        weeks: state.weeks.map((item) => (item.id === action.weekId ? { ...item, status: 'locked' } : item)),
        picks: state.picks.map((pick) => {
          if (pick.weekId !== action.weekId) return pick
          const price = prices.get(pick.id)
          if (price == null || !Number.isFinite(price)) return pick
          return { ...pick, americanOdds: price }
        }),
      }
    }
    case 'set-lock-time': {
      if (!isCommissioner(state, action.actorId)) return state
      return {
        ...state,
        weeks: state.weeks.map((week) => (week.id === action.weekId ? { ...week, locksAt: action.locksAt } : week)),
      }
    }
    case 'open-special': {
      if (!isCommissioner(state, action.actorId)) return state
      const label = action.label.trim()
      if (!label) return state
      if (!Number.isFinite(action.stakeBps) || action.stakeBps < 0 || action.stakeBps > 10000) return state
      if (!/^\d{4}-\d{2}-\d{2}$/.test(action.slateDate)) return state
      const seasonYear = Number(state.settings.seasonName) || 2026
      const slot = placementForDate(state.weeks, action.slateDate, seasonYear)
      const sort = slot.sortOrder
      const week: Week = {
        id: `special-${slugSafe(label)}-${action.slateDate}`,
        label,
        type: classifiedWeekType(
          { label, status: 'open', mondayRule: false, eligiblePlayerIds: action.eligiblePlayerIds },
          activePlayers(state).length,
          0,
        ),
        status: 'open',
        ledgerMode: 'app',
        sortOrder: sort,
        locksAt: null,
        parentWeekId: action.parentWeekId ?? slot.parentWeekId,
        eligiblePlayerIds: action.eligiblePlayerIds,
        mondayRule: false,
        espnWeek: action.espnWeek ?? slot.espnWeek,
        slateDate: action.slateDate,
        stakeBps: Math.round(action.stakeBps),
        settledStakeCents: null,
        settledMissFeeCents: null,
        settledTicketStatus: null,
        settledPayoutCents: null,
        settledOdds: null,
      }
      return { ...state, weeks: [...state.weeks, week] }
    }
    case 'save-pick': {
      const week = weekById(state, action.pick.weekId)
      if (!week) return state
      const description = action.pick.description.trim()
      if (!description) return state
      const block = pickBlockReason(state, action.actorId, week, action.pick.playerId, action.pick.americanOdds)
      if (block) return state
      const existing = pickFor(state, week.id, action.pick.playerId)
      const commissioner = isCommissioner(state, action.actorId)
      const pick: Pick = {
        id: existing?.id ?? `pick-${week.id}-${action.pick.playerId}`,
        weekId: week.id,
        playerId: action.pick.playerId,
        description,
        americanOdds: action.pick.americanOdds,
        statKey: action.pick.statKey,
        subjectName: action.pick.subjectName?.trim() || null,
        team: action.pick.team?.trim() || null,
        espnAthleteId: action.pick.espnAthleteId?.trim() || null,
        line: action.pick.line,
        side: action.pick.side,
        fanduelMarketId: action.pick.fanduelMarketId?.trim() || null,
        fanduelSelectionId: action.pick.fanduelSelectionId?.trim() || null,
        result: commissioner && action.pick.result ? action.pick.result : existing?.result ?? 'pending',
        resultNote: commissioner ? action.pick.resultNote ?? existing?.resultNote ?? null : existing?.resultNote ?? null,
        paidUp:
          (commissioner && action.pick.result ? action.pick.result : existing?.result ?? 'pending') === 'miss'
            ? existing?.paidUp === true
            : false,
        updatedAt: action.at,
        updatedBy: action.actorId,
      }
      const next = withPick(state, pick)
      return commissioner ? syncMonday(next, week) : next
    }
    case 'clear-pick': {
      const week = weekById(state, action.weekId)
      if (!week) return state
      if (canPlayerPick(state, action.actorId, week, action.playerId)) return state
      const existing = pickFor(state, week.id, action.playerId)
      if (!existing) return state
      const next = { ...state, picks: state.picks.filter((pick) => pick.id !== existing.id) }
      return isCommissioner(state, action.actorId) ? syncMonday(next, week) : next
    }
    case 'set-paid-up': {
      if (!isCommissioner(state, action.actorId)) return state
      const week = weekById(state, action.weekId)
      const existing = week ? pickFor(state, week.id, action.playerId) : undefined
      if (!week || !existing || week.type !== 'official' || week.status === 'void' || existing.result !== 'miss') return state
      return withPick(state, { ...existing, paidUp: action.paidUp })
    }
    case 'save-grades': {
      if (!isCommissioner(state, action.actorId)) return state
      const week = weekById(state, action.weekId)
      if (!week || week.status === 'void') return state
      return applyGrades(state, week, action.grades, false, new Date().toISOString(), action.actorId)
    }
    case 'save-ticket-odds': {
      if (!isCommissioner(state, action.actorId)) return state
      const week = weekById(state, action.weekId)
      if (!week || week.status === 'void' || week.status === 'scheduled') return state
      if (!Number.isFinite(action.odds) || action.odds === 0) return state
      return {
        ...state,
        weeks: state.weeks.map((item) => (item.id === week.id ? { ...item, settledOdds: action.odds } : item)),
      }
    }
    case 'settle-week': {
      if (!isCommissioner(state, action.actorId)) return state
      const week = weekById(state, action.weekId)
      if (!week || week.status === 'void' || week.status === 'scheduled') return state
      let next = applyGrades(state, week, action.grades, true, action.at, action.actorId)
      const settled: Week = {
        ...week,
        status: 'settled',
        settledStakeCents: action.postMoney ? action.stakeCents : week.settledStakeCents,
        settledMissFeeCents: action.postMoney ? (week.type === 'official' ? state.settings.missFeeCents : 0) : week.settledMissFeeCents,
        settledTicketStatus: action.ticketStatus,
        settledPayoutCents: action.postMoney ? action.payoutCents : week.settledPayoutCents,
        settledOdds: action.ticketOdds ?? week.settledOdds,
      }
      next = { ...next, weeks: next.weeks.map((item) => (item.id === week.id ? settled : item)) }
      if (!action.postMoney) return syncMonday(next, settled)

      const fee = settled.settledMissFeeCents ?? 0
      const misses = activePlayers(next).filter((player) => {
        if (week.type !== 'official') return false
        return pickFor(next, week.id, player.id)?.result === 'miss'
      })
      const generated: LedgerEntry[] = [
        {
          id: `gen-${week.id}-stake`,
          weekId: week.id,
          type: 'stake',
          amountCents: -Math.abs(action.stakeCents),
          playerId: null,
          note: `${week.label} stake`,
          createdAt: action.at,
          createdBy: action.actorId,
          generated: true,
        },
      ]
      if (action.ticketStatus === 'won' && action.payoutCents > 0) {
        generated.push({
          id: `gen-${week.id}-payout`,
          weekId: week.id,
          type: 'payout',
          amountCents: action.payoutCents,
          playerId: null,
          note: `${week.label} payout`,
          createdAt: action.at,
          createdBy: action.actorId,
          generated: true,
        })
      }
      if (action.ticketStatus === 'void') {
        generated[0] = { ...generated[0], amountCents: 0, note: `${week.label} stake voided` }
      }
      for (const player of misses) {
        generated.push({
          id: `gen-${week.id}-miss-${player.id}`,
          weekId: week.id,
          type: 'miss_fee',
          amountCents: fee,
          playerId: player.id,
          note: `${player.name} missed ${week.label}`,
          createdAt: action.at,
          createdBy: action.actorId,
          generated: true,
        })
      }
      const snapshots = next.snapshots.filter((snapshot) => !(snapshot.kind === 'app' && snapshot.label === `After ${week.label}`))
      const pot = [...ledgerWithoutWeek(next, week.id), ...generated].reduce((sum, entry) => sum + entry.amountCents, 0)
      snapshots.push({ label: `After ${week.label}`, potCents: pot, kind: 'app' })
      next = { ...next, ledger: [...ledgerWithoutWeek(next, week.id), ...generated], snapshots }
      return syncMonday(next, settled)
    }
    default:
      return state
  }
}

function slugSafe(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

