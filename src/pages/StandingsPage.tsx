import { formatUsd, potCents } from '../domain/money'
import { formatRecord, formatSignedUsd, gradedRecord, missFeesPaid, officialMisses, payoutPerPlayerCents, playerNetCents } from '../domain/standings'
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
        fees: missFeesPaid(state.ledger, player.id),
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
      <p className="lede">
        Current payout is the pot divided by the active players. Net is that payout minus the {formatUsd(state.settings.buyInCents)} buy-in and {formatUsd(state.settings.missFeeCents)} for each official miss. Graded here counts only legs marked hit or miss in the app. The sheet column is the record that was already written down.
      </p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Player</th>
              <th>Net</th>
              <th>Graded</th>
              <th>Specials</th>
              <th>Hit rate</th>
              <th>Miss fees</th>
              <th>Sheet</th>
              <th>Sheet specials</th>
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
                <td>{row.player.sheetOfficial ?? '—'}</td>
                <td>{row.player.sheetSpecials ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
