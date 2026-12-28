import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { formatLegActual, gamelogWeekStat, legActual, parseSummary, suggestLeg, scorerFromPlay, type ParsedGame } from './espn'
import { fanduelLegKey, fanduelParlayUrl } from './fanduel'
import { importSpreadsheet } from './importSpreadsheet'
import { formatUsd, stakeCents } from './money'
import { isOddsAllowed, parlayDecimal, payoutCentsFor } from './odds'
import { reduce, potBeforeWeek, potExcludingWeek } from './reduce'
import { currentWeek, mondayShouldOpen, stakeBpsFor, ticketFromResults } from './rules'
import { gradedRecord, missFeesCents, officialMisses, payoutPerPlayerCents, playerNetCents, unpaidOfficialMisses } from './standings'
import { DEFAULT_SETTINGS } from './importSpreadsheet'
import type { Pick, Player, PoolState, Week } from './types'

const csv = readFileSync(new URL('../../Swinter Picks Pool 2026 - Sheet1.csv', import.meta.url), 'utf8')

describe('spreadsheet import', () => {
  const state = importSpreadsheet(csv)

  it('loads the eight players and makes Luke the commissioner', () => {
    expect(state.players.map((player) => player.name)).toEqual([
      'Jordan M.',
      'Jacob M',
      'Blake R.',
      'Luke W.',
      'Gio C.',
      'JD S.',
      'Allen J.',
      'Jacob S.',
    ])
    expect(state.players.find((player) => player.isCommissioner)?.name).toBe('Luke W.')
    expect(state.players.find((player) => player.name === 'Allen J.')?.sheetOfficial).toBe('12 - 3')
    expect(state.players.find((player) => player.name === 'Allen J.')?.sheetSpecials).toBe('1 - 1')
  })

  it('keeps the sheet pot and opens week 15', () => {
    expect(state.ledger.reduce((sum, entry) => sum + entry.amountCents, 0)).toBe(9343)
    const week15 = state.weeks.find((week) => week.label === 'Week 15')
    expect(week15?.status).toBe('open')
    expect(week15?.ledgerMode).toBe('app')
    expect(state.weeks.find((week) => week.label === 'Week 16')?.status).toBe('scheduled')
    expect(formatUsd(stakeCents(9343, state.settings.weeklyStakeBps))).toBe('$14.01')
  })

  it('imports pick text without treating the record table as picks', () => {
    const opening = state.weeks.find((week) => week.label === 'Opening Day')
    const thanksgiving = state.weeks.find((week) => /thank/i.test(week.label))
    const jordan = state.players.find((player) => player.name === 'Jordan M.')
    const pick = state.picks.find((item) => item.weekId === opening?.id && item.playerId === jordan?.id)
    expect(opening?.espnWeek).toBe(1)
    expect(thanksgiving?.espnWeek).toBe(12)
    expect(pick?.description).toBe('K. Williams ATD')
    expect(state.picks.some((item) => item.description === '12 - 3')).toBe(false)
    expect(state.players.some((player) => player.name === 'Mar')).toBe(false)
  })

  it('splits the pot and nets the buy-in plus five dollars per official miss', () => {
    const payout = payoutPerPlayerCents(9343, state.players.length)
    expect(payout).toBe(1168)
    expect(playerNetCents(1168, 1000, 500, 3)).toBe(-1332)
    expect(playerNetCents(1168, 1000, 500, 9)).toBe(-4332)
  })

  it('sets each settled week stake from that week of the spreadsheet', () => {
    const opening = state.weeks.find((week) => week.label === 'Opening Day')
    const monday = state.weeks.find((week) => week.label === 'Week 2: MNF Special')
    const thanksgiving = state.weeks.find((week) => /thank/i.test(week.label))
    const week7 = state.weeks.find((week) => week.label === 'Week 7')
    const week14 = state.weeks.find((week) => week.label === 'Week 14')
    const week15 = state.weeks.find((week) => week.label === 'Week 15')
    expect(opening?.settledStakeCents).toBe(1200)
    expect(opening?.stakeBps).toBe(1500)
    expect(monday?.settledStakeCents).toBe(291)
    expect(monday?.stakeBps).toBe(300)
    expect(thanksgiving?.settledStakeCents).toBe(1747)
    expect(thanksgiving?.stakeBps).toBe(1545)
    expect(week7?.settledStakeCents).toBe(1289)
    expect(week7?.stakeBps).toBe(1500)
    expect(week14?.settledStakeCents).toBe(1616)
    expect(week14?.stakeBps).toBe(1545)
    expect(week15?.settledStakeCents).toBeNull()
    expect(week15?.stakeBps).toBeNull()
  })

  it('treats Monday columns and subset slates as specials, and Thanksgiving as an official week', () => {
    const week2 = state.weeks.find((week) => week.label === 'Week 2')
    const week10 = state.weeks.find((week) => week.label === 'Week 10')
    const monday = state.weeks.find((week) => week.label === 'Week 2: MNF Special')
    const thursday = state.weeks.find((week) => week.label === 'TNF Special')
    expect(monday?.type).toBe('special')
    expect(monday?.parentWeekId).toBe(week2?.id)
    expect(thursday?.type).toBe('special')
    expect(thursday?.parentWeekId).toBe(week10?.id)
    expect(thursday?.espnWeek).toBe(10)
    expect(state.weeks.find((week) => week.label.includes('Thank'))?.type).toBe('official')
  })
})

function player(id: string, commissioner = false): Player {
  return {
    id,
    name: id.toUpperCase(),
    email: '',
    isCommissioner: commissioner,
    active: true,
    sheetOfficial: null,
    sheetSpecials: null,
  }
}

function week(overrides: Partial<Week> = {}): Week {
  return {
    id: 'w1',
    label: 'Week 1',
    type: 'official',
    status: 'locked',
    ledgerMode: 'app',
    sortOrder: 1,
    locksAt: null,
    parentWeekId: null,
    eligiblePlayerIds: null,
    mondayRule: false,
    espnWeek: 1,
    slateDate: null,
    stakeBps: null,
    settledStakeCents: null,
    settledMissFeeCents: null,
    settledTicketStatus: null,
    settledPayoutCents: null,
    settledOdds: null,
    ...overrides,
  }
}

function pool(): PoolState {
  return {
    settings: { ...DEFAULT_SETTINGS },
    players: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((id) => player(id, id === 'a')),
    weeks: [week()],
    picks: [],
    ledger: [
      {
        id: 'open',
        weekId: null,
        type: 'import',
        amountCents: 8000,
        playerId: null,
        note: 'open',
        createdAt: '2026-01-01T00:00:00.000Z',
        createdBy: null,
        generated: false,
      },
    ],
    snapshots: [],
  }
}

function grade(playerId: string, result: 'hit' | 'miss') {
  return { playerId, result, note: null }
}

describe('pool rules', () => {
  it('locks an open week and stores the refreshed prices', () => {
    const open = pool()
    open.weeks[0] = week({ status: 'open' })
    open.picks = [
      {
        id: 'p1',
        weekId: 'w1',
        playerId: 'b',
        description: 'Chase Brown 60+ Rushing Yards Over',
        americanOdds: 120,
        statKey: 'rushing_yards',
        subjectName: 'Chase Brown',
        team: 'CIN',
        espnAthleteId: null,
        line: 59.5,
        side: 'over',
        fanduelMarketId: '42.1',
        fanduelSelectionId: '9001',
        result: 'pending',
        resultNote: null,
        updatedAt: '',
        updatedBy: '',
      },
    ]
    const next = reduce(open, { type: 'lock-picks', actorId: 'a', weekId: 'w1', odds: [{ pickId: 'p1', americanOdds: -105 }] })
    expect(next.weeks[0]?.status).toBe('locked')
    expect(next.picks[0]?.americanOdds).toBe(-105)
    const ignored = reduce(open, { type: 'lock-picks', actorId: 'b', weekId: 'w1', odds: [{ pickId: 'p1', americanOdds: -105 }] })
    expect(ignored.weeks[0]?.status).toBe('open')
    expect(ignored.picks[0]?.americanOdds).toBe(120)
  })

  it('accepts -300 and longer, and rejects heavier favorites', () => {
    expect(isOddsAllowed(-300, -300)).toBe(true)
    expect(isOddsAllowed(-150, -300)).toBe(true)
    expect(isOddsAllowed(100, -300)).toBe(true)
    expect(isOddsAllowed(-400, -300)).toBe(false)
  })

  it('opens Monday only for a small group of Sunday hits', () => {
    expect(mondayShouldOpen(4, 8, 5000)).toBe(true)
    expect(mondayShouldOpen(5, 8, 5000)).toBe(false)
    expect(mondayShouldOpen(0, 8, 5000)).toBe(false)
  })

  it('loses the stake and adds miss fees', () => {
    const hits = ['a', 'b', 'c', 'd', 'e']
    const next = reduce(pool(), {
      type: 'settle-week',
      actorId: 'a',
      at: '2026-12-21T00:00:00.000Z',
      weekId: 'w1',
      grades: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((id) => grade(id, hits.includes(id) ? 'hit' : 'miss')),
      stakeCents: 1200,
      payoutCents: 0,
      ticketStatus: 'lost',
      ticketOdds: 800,
      postMoney: true,
    })
    expect(potExcludingWeek(next, 'missing')).toBe(8000 - 1200 + 1500)
    expect(next.weeks.some((item) => item.mondayRule)).toBe(false)
    expect(gradedRecord(next.picks, next.weeks, 'f', 'official')).toEqual({ wins: 0, losses: 1 })
    expect(next.snapshots).toEqual([{ label: 'After Week 1', potCents: 8300, kind: 'app' }])
  })

  it('keeps earlier pot history when a later week is settled', () => {
    const start = pool()
    start.snapshots = [
      { label: 'After Opening Day', potCents: 8300, kind: 'sheet' },
      { label: 'After Week 14', potCents: 9343, kind: 'sheet' },
    ]
    const next = reduce(start, {
      type: 'settle-week',
      actorId: 'a',
      at: '2026-12-21T00:00:00.000Z',
      weekId: 'w1',
      grades: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((id) => grade(id, 'hit')),
      stakeCents: 1200,
      payoutCents: 2400,
      ticketStatus: 'won',
      ticketOdds: 100,
      postMoney: true,
    })
    expect(next.snapshots).toEqual([
      { label: 'After Opening Day', potCents: 8300, kind: 'sheet' },
      { label: 'After Week 14', potCents: 9343, kind: 'sheet' },
      { label: 'After Week 1', potCents: 9200, kind: 'app' },
    ])
  })

  it('opens Monday for the players who hit when half or fewer hit', () => {
    const hits = ['a', 'b', 'c', 'd']
    const next = reduce(pool(), {
      type: 'settle-week',
      actorId: 'a',
      at: '2026-12-21T00:00:00.000Z',
      weekId: 'w1',
      grades: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((id) => grade(id, hits.includes(id) ? 'hit' : 'miss')),
      stakeCents: 1200,
      payoutCents: 0,
      ticketStatus: 'lost',
      ticketOdds: null,
      postMoney: true,
    })
    const monday = next.weeks.find((item) => item.mondayRule)
    expect(monday?.eligiblePlayerIds).toEqual(hits)
    expect(monday?.status).toBe('open')
    const blocked = reduce(next, {
      type: 'save-pick',
      actorId: 'e',
      at: '2026-12-21T01:00:00.000Z',
      pick: {
        weekId: monday!.id,
        playerId: 'e',
        description: 'Chase anytime',
        americanOdds: 120,
        statKey: 'anytime_td',
        subjectName: 'JaMarr Chase',
        team: null,
        espnAthleteId: null,
        line: null,
        side: 'yes',
        fanduelMarketId: null,
        fanduelSelectionId: null,
      },
    })
    expect(blocked.picks.some((pick) => pick.weekId === monday?.id)).toBe(false)
    const allowed = reduce(next, {
      type: 'save-pick',
      actorId: 'a',
      at: '2026-12-21T01:00:00.000Z',
      pick: {
        weekId: monday!.id,
        playerId: 'a',
        description: 'Chase anytime',
        americanOdds: 120,
        statKey: 'anytime_td',
        subjectName: 'JaMarr Chase',
        team: null,
        espnAthleteId: null,
        line: null,
        side: 'yes',
        fanduelMarketId: 'm',
        fanduelSelectionId: 's',
      },
    })
    expect(allowed.picks.some((pick) => pick.weekId === monday?.id && pick.playerId === 'a')).toBe(true)
  })

  it('opens a named full-group slate at the chosen pot percent and places it by date', () => {
    const open = pool()
    open.weeks = [
      week({ id: 'w15', label: 'Week 15', status: 'locked', sortOrder: 21, espnWeek: 15 }),
      week({ id: 'w16', label: 'Week 16', status: 'open', sortOrder: 22, espnWeek: 16 }),
      week({ id: 'w17', label: 'Week 17', status: 'scheduled', sortOrder: 23, espnWeek: 17 }),
    ]
    const next = reduce(open, {
      type: 'open-special',
      actorId: 'a',
      label: 'Christmas Special',
      parentWeekId: null,
      eligiblePlayerIds: null,
      espnWeek: null,
      slateDate: '2026-12-25',
      stakeBps: 500,
    })
    const slate = next.weeks.find((item) => item.label === 'Christmas Special')
    const ordered = [...next.weeks].sort((a, b) => a.sortOrder - b.sortOrder).map((item) => item.label)
    expect(slate?.type).toBe('official')
    expect(slate?.status).toBe('open')
    expect(slate?.slateDate).toBe('2026-12-25')
    expect(slate?.espnWeek).toBe(16)
    expect(slate?.stakeBps).toBe(500)
    expect(stakeBpsFor(slate!, next.settings)).toBe(500)
    expect(stakeCents(8000, stakeBpsFor(slate!, next.settings))).toBe(400)
    expect(ordered).toEqual(['Week 15', 'Christmas Special', 'Week 16', 'Week 17'])
    const settled = reduce(next, {
      type: 'settle-week',
      actorId: 'a',
      at: '2026-12-25T00:00:00.000Z',
      weekId: slate!.id,
      grades: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((id) => grade(id, ['a', 'b', 'c', 'd'].includes(id) ? 'hit' : 'miss')),
      stakeCents: 400,
      payoutCents: 0,
      ticketStatus: 'lost',
      ticketOdds: null,
      postMoney: true,
    })
    expect(settled.weeks.some((item) => item.mondayRule)).toBe(false)
    expect(currentWeek(next.weeks)?.id).toBe('w16')
    expect(next.weeks.map((item) => item.label)).toContain('Christmas Special')
  })

  it('stakes a later week from the pot after an earlier special', () => {
    let state = pool()
    state.weeks = [
      week({ id: 'w15', label: 'Week 15', status: 'settled', sortOrder: 21, espnWeek: 15, settledStakeCents: 1200, settledTicketStatus: 'lost' }),
      week({ id: 'w16', label: 'Week 16', status: 'open', sortOrder: 22, espnWeek: 16 }),
    ]
    state.ledger = [
      { ...state.ledger[0], amountCents: 8000 },
      {
        id: 'gen-w16-stake',
        weekId: 'w16',
        type: 'stake',
        amountCents: -1200,
        playerId: null,
        note: 'Week 16 stake',
        createdAt: '2026-12-27T00:00:00.000Z',
        createdBy: 'a',
        generated: true,
      },
    ]
    state = reduce(state, {
      type: 'open-special',
      actorId: 'a',
      label: 'Christmas Special',
      parentWeekId: null,
      eligiblePlayerIds: null,
      espnWeek: null,
      slateDate: '2026-12-25',
      stakeBps: 300,
    })
    const slate = state.weeks.find((item) => item.label === 'Christmas Special')!
    expect(potBeforeWeek(state, slate.id)).toBe(8000)
    expect(stakeCents(potBeforeWeek(state, slate.id), stakeBpsFor(slate, state.settings))).toBe(240)
    expect(potBeforeWeek(state, 'w16')).toBe(8000)
  })

  it('keeps a slate special when only part of the group can pick', () => {
    const open = pool()
    open.weeks[0] = week({ status: 'open' })
    const next = reduce(open, {
      type: 'open-special',
      actorId: 'a',
      label: 'Sunday hitters',
      parentWeekId: null,
      eligiblePlayerIds: ['a', 'b', 'c'],
      espnWeek: null,
      slateDate: '2026-09-17',
      stakeBps: 300,
    })
    expect(next.weeks.find((item) => item.label === 'Sunday hitters')?.type).toBe('special')
  })

  it('does not charge miss fees on a special, and a settings change leaves a settled week alone', () => {
    let state = pool()
    state = reduce(state, {
      type: 'settle-week',
      actorId: 'a',
      at: '2026-12-21T00:00:00.000Z',
      weekId: 'w1',
      grades: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((id) => grade(id, ['a', 'b', 'c', 'd'].includes(id) ? 'hit' : 'miss')),
      stakeCents: 1200,
      payoutCents: 0,
      ticketStatus: 'lost',
      ticketOdds: null,
      postMoney: true,
    })
    const monday = state.weeks.find((item) => item.mondayRule)!
    state = reduce(state, {
      type: 'settle-week',
      actorId: 'a',
      at: '2026-12-22T00:00:00.000Z',
      weekId: monday.id,
      grades: [{ playerId: 'a', result: 'miss', note: null }],
      stakeCents: 249,
      payoutCents: 0,
      ticketStatus: 'lost',
      ticketOdds: null,
      postMoney: true,
    })
    expect(state.ledger.some((entry) => entry.weekId === monday.id && entry.type === 'miss_fee')).toBe(false)
    const before = state.ledger.reduce((sum, entry) => sum + entry.amountCents, 0)
    state = reduce(state, {
      type: 'save-settings',
      actorId: 'a',
      settings: { ...state.settings, missFeeCents: 900, weeklyStakeBps: 2000 },
    })
    expect(state.ledger.reduce((sum, entry) => sum + entry.amountCents, 0)).toBe(before)
    expect(state.weeks.find((item) => item.id === 'w1')?.settledMissFeeCents).toBe(500)
  })

  it('lets a commissioner correct a grade and rewrite the pot and Monday list', () => {
    let state = pool()
    const grades = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((id) => grade(id, ['a', 'b', 'c', 'd'].includes(id) ? 'hit' : 'miss'))
    state = reduce(state, {
      type: 'settle-week',
      actorId: 'a',
      at: '2026-12-21T00:00:00.000Z',
      weekId: 'w1',
      grades,
      stakeCents: 1200,
      payoutCents: 0,
      ticketStatus: 'lost',
      ticketOdds: null,
      postMoney: true,
    })
    state = reduce(state, {
      type: 'settle-week',
      actorId: 'a',
      at: '2026-12-21T02:00:00.000Z',
      weekId: 'w1',
      grades: grades.map((item) => (item.playerId === 'd' ? grade('d', 'miss') : item)),
      stakeCents: 1200,
      payoutCents: 0,
      ticketStatus: 'lost',
      ticketOdds: null,
      postMoney: true,
    })
    expect(state.ledger.filter((entry) => entry.type === 'miss_fee')).toHaveLength(5)
    expect(state.weeks.find((item) => item.mondayRule)?.eligiblePlayerIds).toEqual(['a', 'b', 'c'])
  })

  it('blocks a player from a heavy favorite and from editing after lock', () => {
    const open = pool()
    open.weeks[0].status = 'open'
    const rejected = reduce(open, {
      type: 'save-pick',
      actorId: 'b',
      at: '2026-12-18T00:00:00.000Z',
      pick: {
        weekId: 'w1',
        playerId: 'b',
        description: 'Mahomes over 0.5 yards',
        americanOdds: -400,
        statKey: 'passing_yards',
        subjectName: 'Patrick Mahomes',
        team: null,
        espnAthleteId: null,
        line: 0.5,
        side: 'over',
        fanduelMarketId: null,
        fanduelSelectionId: null,
      },
    })
    expect(rejected.picks).toHaveLength(0)
    const locked = pool()
    const late = reduce(locked, {
      type: 'save-pick',
      actorId: 'b',
      at: '2026-12-18T00:00:00.000Z',
      pick: {
        weekId: 'w1',
        playerId: 'b',
        description: 'Lamb 70+ receiving',
        americanOdds: -150,
        statKey: null,
        subjectName: null,
        team: null,
        espnAthleteId: null,
        line: null,
        side: null,
        fanduelMarketId: null,
        fanduelSelectionId: null,
      },
    })
    expect(late.picks).toHaveLength(0)
    const fixed = reduce(locked, {
      type: 'save-pick',
      actorId: 'a',
      at: '2026-12-18T00:00:00.000Z',
      pick: {
        weekId: 'w1',
        playerId: 'b',
        description: 'Lamb 70+ receiving',
        americanOdds: -400,
        statKey: null,
        subjectName: null,
        team: null,
        espnAthleteId: null,
        line: null,
        side: null,
        fanduelMarketId: null,
        fanduelSelectionId: null,
      },
    })
    expect(fixed.picks).toHaveLength(1)
  })

  it('lets a player clear their own open leg, and lets an admin clear after lock', () => {
    const open = pool()
    open.weeks[0].status = 'open'
    open.picks = [
      {
        id: 'p1',
        weekId: 'w1',
        playerId: 'b',
        description: 'Chase Brown 60+ Rushing Yards Over',
        americanOdds: -120,
        statKey: 'rushing_yards',
        subjectName: 'Chase Brown',
        team: 'CIN',
        espnAthleteId: null,
        line: 59.5,
        side: 'over',
        fanduelMarketId: null,
        fanduelSelectionId: null,
        result: 'pending',
        resultNote: null,
        updatedAt: '2026-12-18T00:00:00.000Z',
        updatedBy: 'b',
      },
    ]
    const cleared = reduce(open, { type: 'clear-pick', actorId: 'b', weekId: 'w1', playerId: 'b' })
    expect(cleared.picks).toHaveLength(0)
    const other = reduce(open, { type: 'clear-pick', actorId: 'c', weekId: 'w1', playerId: 'b' })
    expect(other.picks).toHaveLength(1)
    const locked = { ...open, weeks: [{ ...open.weeks[0], status: 'locked' as const }] }
    const late = reduce(locked, { type: 'clear-pick', actorId: 'b', weekId: 'w1', playerId: 'b' })
    expect(late.picks).toHaveLength(1)
    const admin = reduce(locked, { type: 'clear-pick', actorId: 'a', weekId: 'w1', playerId: 'b' })
    expect(admin.picks).toHaveLength(0)
  })

  it('lets an admin mark a missed official leg paid up', () => {
    const settled = pool()
    settled.picks = [
      {
        id: 'p1',
        weekId: 'w1',
        playerId: 'b',
        description: 'Chase Brown 60+ Rushing Yards Over',
        americanOdds: -120,
        statKey: 'rushing_yards',
        subjectName: 'Chase Brown',
        team: 'CIN',
        espnAthleteId: null,
        line: 59.5,
        side: 'over',
        fanduelMarketId: null,
        fanduelSelectionId: null,
        result: 'miss',
        resultNote: null,
        paidUp: false,
        updatedAt: '2026-12-18T00:00:00.000Z',
        updatedBy: 'a',
      },
    ]
    const blocked = reduce(settled, { type: 'set-paid-up', actorId: 'b', weekId: 'w1', playerId: 'b', paidUp: true })
    expect(blocked.picks[0]?.paidUp).toBe(false)
    const paid = reduce(settled, { type: 'set-paid-up', actorId: 'a', weekId: 'w1', playerId: 'b', paidUp: true })
    expect(paid.picks[0]?.paidUp).toBe(true)
    expect(unpaidOfficialMisses(paid.picks, paid.weeks, 'b')).toEqual([])
    expect(unpaidOfficialMisses(settled.picks, settled.weeks, 'b').map((week) => week.label)).toEqual(['Week 1'])
  })

  it('sets the pot with a note', () => {
    const next = reduce(pool(), {
      type: 'set-pot',
      actorId: 'a',
      at: '2026-12-18T00:00:00.000Z',
      amountCents: 10000,
      note: 'Correct the buy-in',
    })
    expect(next.ledger.at(-1)?.amountCents).toBe(2000)
    expect(next.ledger.at(-1)?.note).toBe('Correct the buy-in')
  })
})

describe('FanDuel and ESPN', () => {
  it('builds an indexed FanDuel parlay link for the selected state', () => {
    expect(
      fanduelParlayUrl('ky', [
        { marketId: '42.1', selectionId: '10' },
        { marketId: '42.2', selectionId: '20' },
      ]),
    ).toBe(
      'https://ky.sportsbook.fanduel.com/addToBetslip?marketId[0]=42.1&selectionId[0]=10&marketId[1]=42.2&selectionId[1]=20',
    )
  })

  it('keeps two FanDuel legs apart when they share a selection id', () => {
    expect(fanduelLegKey('42.1', '9001')).not.toBe(fanduelLegKey('42.2', '9001'))
  })

  it('reads a scoring play and a receiving line', () => {
    expect(scorerFromPlay('Dak Prescott 12 Yd pass to CeeDee Lamb (Brandon Aubrey Kick)')).toBe('CeeDee Lamb')
    const games: ParsedGame[] = [
      {
        id: '1',
        name: 'DAL @ PHI',
        completed: true,
        date: '2026-11-22',
        weekday: 'Sun',
        awayTeam: 'DAL',
        homeTeam: 'PHI',
        awayScore: 20,
        homeScore: 24,
        touchdownScorers: ['Javonte Williams'],
        players: [
          {
            id: '4241389',
            name: 'CeeDee Lamb',
            played: true,
            receivingYards: 110,
            receptions: 7,
            rushingYards: null,
            passingYards: null,
            passingTouchdowns: null,
            touchdowns: 0,
          },
        ],
      },
    ]
    const leg = {
      id: 'p',
      weekId: 'w',
      playerId: 'a',
      description: 'Lamb 70+ receiving',
      americanOdds: -120,
      statKey: 'receiving_yards' as const,
      subjectName: 'CeeDee',
      team: 'DAL',
      espnAthleteId: null,
      line: 70,
      side: 'at_least' as const,
      fanduelMarketId: null,
      fanduelSelectionId: null,
      result: 'pending' as const,
      resultNote: null,
      updatedAt: '',
      updatedBy: '',
    } satisfies Pick
    expect(suggestLeg(leg, games)?.result).toBe('void')
    expect(suggestLeg({ ...leg, subjectName: 'CeeDee Lamb' }, games)?.result).toBe('hit')
    expect(suggestLeg({ ...leg, subjectName: 'CeeDee Lamb', line: 150 }, games)?.result).toBe('miss')
    expect(legActual({ ...leg, espnAthleteId: '4241389' }, games)).toBe(110)
    expect(legActual({ ...leg, statKey: 'anytime_td', side: 'yes', line: null, subjectName: 'CeeDee Lamb' }, games)).toBe(0)
    expect(formatLegActual({ ...leg, espnAthleteId: '4241389' }, games)).toBe('110')
    expect(formatLegActual({ ...leg, statKey: 'anytime_td', side: 'yes', line: null, subjectName: 'CeeDee Lamb' }, games)).toBe('0')
    expect(
      formatLegActual(
        { ...leg, statKey: 'spread', subjectName: null, team: 'DAL', line: -1.5, side: null, description: 'Dallas Cowboys -1.5 Spread' },
        games,
      ),
    ).toBe('DAL 20, PHI 24')
    expect(
      formatLegActual(
        {
          ...leg,
          statKey: 'total',
          subjectName: 'Dallas Cowboys at Philadelphia Eagles',
          team: null,
          line: 47.5,
          side: 'over',
          description: 'Dallas Cowboys at Philadelphia Eagles 47.5 Over/Under Over',
        },
        games,
      ),
    ).toBe('44')
    expect(
      parseSummary({
        header: {
          competitions: [
            {
              id: '401',
              date: '2026-09-13T17:00Z',
              status: { type: { completed: true } },
              competitors: [
                { homeAway: 'away', score: '36', team: { abbreviation: 'BUF' } },
                { homeAway: 'home', score: '31', team: { abbreviation: 'HOU' } },
              ],
            },
          ],
        },
        boxscore: { players: [] },
        scoringPlays: [{ type: { abbreviation: 'TD' }, text: 'Josh Allen 21 Yd Rush (Tyler Bass Kick)' }],
      }),
    ).toMatchObject({ awayTeam: 'BUF', homeTeam: 'HOU', awayScore: 36, homeScore: 31, weekday: 'Sun' })
    expect(
      gamelogWeekStat(
        {
          names: ['receptions', 'receivingYards'],
          events: { '401873080': { week: 12 } },
          seasonTypes: [{ categories: [{ events: [{ eventId: '401873080', stats: ['0', '0'] }] }] }],
        },
        12,
        'receiving_yards',
      ),
    ).toBe(0)
    expect(suggestLeg({ ...leg, espnAthleteId: '4241389' }, games)?.result).toBe('hit')
    expect(suggestLeg({ ...leg, subjectName: 'CeeDee Lamb', espnAthleteId: 'someone-else' }, games)?.result).toBe('void')
    expect(suggestLeg({ ...leg, statKey: 'anytime_td', side: 'yes', line: null, subjectName: 'Javonte' }, games)?.result).toBe('void')
    expect(
      suggestLeg({ ...leg, statKey: 'anytime_td', side: 'yes', line: null, subjectName: 'Javonte Williams' }, games)?.result,
    ).toBe('hit')
  })

  it('prices a two-leg parlay', () => {
    expect(parlayDecimal([-110, -110])).toBeCloseTo(americanToDecimalProduct(), 5)
  })

  it('loses the parlay as soon as one leg misses', () => {
    expect(ticketFromResults(['hit', 'pending', 'miss'])).toBe('lost')
    expect(ticketFromResults(['hit', 'pending'])).toBe('pending')
    expect(ticketFromResults(['hit', 'push', 'void'])).toBe('won')
    expect(ticketFromResults(['push', 'void'])).toBe('void')
    expect(payoutCentsFor(1401, 800)).toBe(12609)
  })

  it('saves the final parlay odds before settlement', () => {
    const open = pool()
    open.weeks[0].status = 'locked'
    const next = reduce(open, { type: 'save-ticket-odds', actorId: 'a', weekId: 'w1', odds: 650 })
    expect(next.weeks[0]?.settledOdds).toBe(650)
    expect(next.weeks[0]?.status).toBe('locked')
    const ignored = reduce(open, { type: 'save-ticket-odds', actorId: 'b', weekId: 'w1', odds: 650 })
    expect(ignored.weeks[0]?.settledOdds).toBeNull()
  })
})

it('counts official graded misses and ignores specials', () => {
  const person = player('a')
  const official = week({ id: 'official', ledgerMode: 'sheet', type: 'official' })
  const appWeek = week({ id: 'app', ledgerMode: 'app', type: 'official' })
  const special = week({ id: 'tnf', ledgerMode: 'sheet', type: 'special', parentWeekId: 'official', label: 'TNF Special' })
  const picks = [official, appWeek, special].map((item) => ({
    id: item.id,
    weekId: item.id,
    playerId: 'a',
    description: 'leg',
    americanOdds: null,
    statKey: null,
    subjectName: null,
    team: null,
    espnAthleteId: null,
    line: null,
    side: null,
    fanduelMarketId: null,
    fanduelSelectionId: null,
    result: 'miss' as const,
    resultNote: null,
    updatedAt: '',
    updatedBy: '',
  }))
  expect(officialMisses(picks, [official, appWeek, special], person)).toBe(2)
  expect(missFeesCents(2, 500)).toBe(1000)
})

function americanToDecimalProduct(): number {
  const one = 1 + 100 / 110
  return one * one
}
