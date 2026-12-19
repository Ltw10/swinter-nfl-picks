import { formatUsd, potCents } from '../domain/money'
import { formatRecord, formatSignedUsd, gradedRecord, missFeesCents, officialMisses, payoutPerPlayerCents, playerNetCents } from '../domain/standings'
import { usePool } from '../store'

export function StandingsPage() {
  const { state } = usePool()
  const players = state.players.filter((player) => player.active)
  const payout = payoutPerPlayerCents(potCents(state.ledger), players.length)
  const rows = players
    .map((player) => {
      const official = gradedRecord(state.picks, state.weeks, player.id, 'official')
      const specials = gradedRecord(state.picks, state.weeks, player.id, 'special')
      const decided = official.wins + official.losses
      const misses = officialMisses(state.picks, state.weeks, player)
      return {
        player,
        official,
        specials,
        hitRate: decided === 0 ? null : official.wins / decided,
        fees: missFeesCents(misses, state.settings.missFeeCents),
        net: payout == null ? null : playerNetCents(payout, state.settings.buyInCents, state.settings.missFeeCents, misses),
      }
    })
    .sort((a, b) => b.official.wins - b.official.losses - (a.official.wins - a.official.losses) || a.player.name.localeCompare(b.player.name))

  return (
    <>
      <h1>Standings</h1>
      <div className="metrics">
        <div className="metric">
          <span>Current payout per player</span>
          <b>{payout == null ? '—' : formatUsd(payout)}</b>
        </div>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Player</th>
              <th>Net</th>
              <th>Official graded</th>
              <th>Specials graded</th>
              <th>Hit rate</th>
              <th>Miss fees</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.player.id}>
                <td>{row.player.name}</td>
                <td className={row.net == null ? 'num' : row.net > 0 ? 'num pos' : row.net < 0 ? 'num neg' : 'num'}>
                  {row.net == null ? '—' : formatSignedUsd(row.net)}
                </td>
                <td>{formatRecord(row.official)}</td>
                <td>{formatRecord(row.specials)}</td>
                <td>{row.hitRate == null ? '—' : `${Math.round(row.hitRate * 100)}%`}</td>
                <td className="num">{formatUsd(row.fees)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
