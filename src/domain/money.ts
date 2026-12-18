export function formatUsd(cents: number): string {
  const sign = cents < 0 ? '-' : ''
  const abs = Math.abs(cents)
  const dollars = Math.floor(abs / 100)
  const remainder = abs % 100
  return `${sign}$${dollars.toLocaleString('en-US')}.${String(remainder).padStart(2, '0')}`
}

export function dollarsToCents(value: string): number | null {
  const trimmed = value.trim().replace(/^\$/, '').replace(/,/g, '')
  if (!/^-?\d+(\.\d{1,2})?$/.test(trimmed)) return null
  const negative = trimmed.startsWith('-')
  const [dollars, fraction = ''] = trimmed.replace('-', '').split('.')
  const cents = Number(dollars) * 100 + Number(fraction.padEnd(2, '0'))
  if (!Number.isSafeInteger(cents)) return null
  return negative ? -cents : cents
}

export function centsToDollarInput(cents: number): string {
  const sign = cents < 0 ? '-' : ''
  const abs = Math.abs(cents)
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`
}

export function stakeCents(potCents: number, bps: number): number {
  return Math.round((potCents * bps) / 10000)
}

export function potCents(entries: { amountCents: number }[]): number {
  return entries.reduce((sum, entry) => sum + entry.amountCents, 0)
}

export function parseDollarsCell(value: string): number | null {
  const match = value.replace(/,/g, '').match(/-?\$?\d+(?:\.\d+)?/)
  if (!match) return null
  const amount = Number(match[0].replace('$', ''))
  if (!Number.isFinite(amount)) return null
  return Math.round(amount * 100)
}
