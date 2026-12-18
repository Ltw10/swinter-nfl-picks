export interface OddsOutcomeIdentity {
  subjectName: string | null
  team: string | null
}

function clean(value: string | null | undefined): string | null {
  const text = value?.trim()
  return text ? text : null
}

/**
 * Player props put the player in `description` and the team in `team` when the feed sends one.
 * Moneyline and spread outcomes put the team in `name`. The event's home and away teams are not the player's team.
 */
export function identityFromOddsOutcome(
  outcome: { name?: string | null; description?: string | null; team?: string | null },
  marketKey: string,
): OddsOutcomeIdentity {
  const teamMarket = marketKey === 'h2h' || marketKey === 'spreads' || marketKey.endsWith('_spreads')
  if (teamMarket) return { subjectName: null, team: clean(outcome.name) }
  return { subjectName: clean(outcome.description), team: clean(outcome.team) }
}
