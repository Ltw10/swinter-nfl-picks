import { describe, expect, it } from 'vitest'
import { betProtectFeeCents, fanduelWagerCents, formatUsd, stakeCents, weekCostCents } from './money'

describe('FanDuel bet protect', () => {
  it('keeps the week budget at 15% of the pot and backs the 3% fee out of the FanDuel wager', () => {
    const budget = stakeCents(9343, 1500)
    expect(formatUsd(budget)).toBe('$14.01')
    const wager = fanduelWagerCents(budget)
    expect(formatUsd(wager)).toBe('$13.60')
    expect(betProtectFeeCents(wager)).toBe(41)
    expect(weekCostCents(wager)).toBe(budget)
  })

  it('does not let the wager plus protect fee exceed the week budget', () => {
    for (const budget of [1, 249, 400, 1200, 1401, 1616]) {
      const wager = fanduelWagerCents(budget)
      expect(weekCostCents(wager)).toBeLessThanOrEqual(budget)
      expect(weekCostCents(wager + 1)).toBeGreaterThan(budget)
    }
  })
})
