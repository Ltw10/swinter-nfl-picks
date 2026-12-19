export function fanduelLegKey(marketId: string, selectionId: string): string {
  return `${marketId.trim()}\t${selectionId.trim()}`
}

export function fanduelParlayUrl(
  stateCode: string,
  legs: { marketId: string; selectionId: string }[],
): string | null {
  const ready = legs.filter((leg) => leg.marketId.trim() && leg.selectionId.trim())
  if (ready.length === 0) return null
  const state = stateCode.trim().toLowerCase()
  const host = state
    ? `https://${state}.sportsbook.fanduel.com`
    : 'https://sportsbook.fanduel.com'
  const query = ready
    .map(
      (leg, index) =>
        `marketId[${index}]=${encodeURIComponent(leg.marketId.trim())}&selectionId[${index}]=${encodeURIComponent(leg.selectionId.trim())}`,
    )
    .join('&')
  return `${host}/addToBetslip?${query}`
}
