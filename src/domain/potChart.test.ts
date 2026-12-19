import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { importSpreadsheet } from './importSpreadsheet'
import { stakeCents } from './money'
import { payoutCentsFor } from './odds'
import { buildPotSeries } from './potChart'
import type { PoolState } from './types'

const csv = readFileSync(new URL('../../Swinter Picks Pool 2026 - Sheet1.csv', import.meta.url), 'utf8')

function withSavedOdds(state: PoolState, oddsByLabel: Record<string, number>): PoolState {
  return {
    ...state,
    weeks: state.weeks.map((week) => (oddsByLabel[week.label] != null ? { ...week, settledOdds: oddsByLabel[week.label] } : week)),
  }
}

describe('pot chart', () => {
  const state = importSpreadsheet(csv)
  const series = buildPotSeries(state, csv)

  it('starts at the opening pot and keeps the sheet ending pot', () => {
    expect(series[0]).toMatchObject({ label: 'Opening', potCents: 8000, altCents: 8000, oneLeg: false })
    expect(series.at(-1)).toMatchObject({ label: 'Week 14', potCents: 9343 })
  })

  it('marks the weeks lost by a single five-dollar miss', () => {
    expect(series.filter((point) => point.oneLeg).map((point) => point.label)).toEqual(['Week 4', 'Week 8', 'Week 14'])
  })

  it('puts the stake back and leaves out the five dollars when a one-leg week has no saved odds', () => {
    const week4 = series.find((point) => point.label === 'Week 4')
    const week8 = series.find((point) => point.label === 'Week 8')
    const week14 = series.find((point) => point.label === 'Week 14')
    expect(week4).toMatchObject({ potCents: 8741, altCents: 9695 })
    expect(week8).toMatchObject({ potCents: 8321, altCents: 10155 })
    expect(week14).toMatchObject({ potCents: 9343, altCents: 9343 + 954 + 880 + 1116 })
  })

  it('pays the saved odds on a one-leg week, then bets 15% of that pot', () => {
    const priced = withSavedOdds(state, { 'Week 4': 3028, 'Week 8': 4579, 'Week 14': 2437 })
    const pricedSeries = buildPotSeries(priced, csv)
    const week4 = pricedSeries.find((point) => point.label === 'Week 4')
    const week5 = pricedSeries.find((point) => point.label === 'Week 5')
    const payout = payoutCentsFor(1454, 3028)
    expect(week4).toMatchObject({ oneLeg: true, potCents: 8741, altCents: 9695 - 1454 + payout })
    const week5Stake = stakeCents(week4?.altCents ?? 0, 1500)
    expect(week5?.altCents).toBe((week4?.altCents ?? 0) - week5Stake + 1500)
    expect(pricedSeries.at(-1)?.altCents).toBeGreaterThan(pricedSeries.at(-1)?.potCents ?? 0)
  })

  it('uses saved parlay odds when a settled week lost by one leg', () => {
    const settled: PoolState = {
      ...state,
      snapshots: [...state.snapshots, { label: 'After Extra', potCents: 8000, kind: 'app' }],
      weeks: state.weeks.map((week) =>
        week.label === 'Week 15'
          ? { ...week, label: 'Extra', ledgerMode: 'app', settledTicketStatus: 'lost', settledStakeCents: 1000, settledOdds: 100, status: 'settled' }
          : week,
      ),
      picks: [
        {
          ...state.picks[0],
          id: 'miss-leg',
          weekId: state.weeks.find((week) => week.label === 'Week 15')?.id ?? '',
          result: 'miss',
        },
      ],
      ledger: [{ ...state.ledger[0], amountCents: 8000 }],
    }
    const extra = buildPotSeries(settled, csv).find((point) => point.label === 'Extra')
    expect(extra).toMatchObject({ oneLeg: true, potCents: 8000, altCents: expect.any(Number) })
    const previous = buildPotSeries(settled, csv)
    const before = previous[previous.findIndex((point) => point.label === 'Extra') - 1]
    expect(extra && before && extra.altCents - before.altCents).toBe(-1000 + 2000)
  })
})
