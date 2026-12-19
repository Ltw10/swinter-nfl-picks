export function formatAmerican(odds: number): string {
  if (odds > 0) return `+${odds}`
  return String(odds)
}

export function parseAmerican(value: string): number | null {
  const trimmed = value.trim().replace(/^\+/, '')
  if (!/^-?\d+$/.test(trimmed)) return null
  const odds = Number(trimmed)
  if (odds === 0 || !Number.isFinite(odds)) return null
  return odds
}

/** -300 or longer means -300, -150, and +100 are allowed. -400 is not. */
export function isOddsAllowed(odds: number, floor: number): boolean {
  return Number.isFinite(odds) && odds !== 0 && odds >= floor
}

export function americanToDecimal(odds: number): number {
  if (odds > 0) return 1 + odds / 100
  return 1 + 100 / Math.abs(odds)
}

export function decimalToAmerican(decimal: number): number {
  if (decimal <= 1) return 0
  if (decimal >= 2) return Math.round((decimal - 1) * 100)
  return Math.round(-100 / (decimal - 1))
}

export function parlayDecimal(prices: number[]): number | null {
  if (prices.length === 0) return null
  return prices.reduce((product, price) => product * americanToDecimal(price), 1)
}

/** FanDuel payout includes the stake coming back. */
export function payoutCentsFor(stakeCents: number, odds: number): number {
  return Math.round(stakeCents * americanToDecimal(odds))
}

export function impliedProbability(odds: number): number {
  if (odds > 0) return 100 / (odds + 100)
  return Math.abs(odds) / (Math.abs(odds) + 100)
}
