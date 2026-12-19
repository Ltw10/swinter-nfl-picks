import { formatUsd, potCents } from '../domain/money'
import { usePool } from '../store'

export function PotPage() {
  const { state } = usePool()
  const pot = potCents(state.ledger)
  const points = [...state.snapshots].filter((point) => point.potCents > 0)
  const values = points.map((point) => point.potCents)
  const min = Math.min(...values, pot)
  const max = Math.max(...values, pot)
  const span = Math.max(max - min, 1)
  const width = 640
  const height = 160
  const coords = points.map((point, index) => {
    const x = points.length === 1 ? width / 2 : (index / (points.length - 1)) * width
    const y = height - ((point.potCents - min) / span) * (height - 16) - 8
    return `${x},${y}`
  })

  return (
    <>
      <h1>Pot</h1>
      <p className="lede">
        The live balance is {formatUsd(pot)}. The line below is the spreadsheet&apos;s pot after each week, plus any week settled in the app.
      </p>
      {points.length > 1 && (
        <svg className="chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Pot after each week">
          <polyline fill="none" stroke="var(--green)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" points={coords.join(' ')} />
        </svg>
      )}
      <div className="table-wrap">
        <table className="ledger">
          <thead>
            <tr>
              <th>When</th>
              <th>What</th>
              <th>Amount</th>
              <th>Note</th>
            </tr>
          </thead>
          <tbody>
            {[...state.ledger].reverse().map((entry) => (
              <tr key={entry.id}>
                <td className="tiny">{entry.createdAt.slice(0, 10)}</td>
                <td>{entry.type.replace('_', ' ')}</td>
                <td className={entry.amountCents < 0 ? 'neg num' : 'pos num'}>{formatUsd(entry.amountCents)}</td>
                <td>{entry.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
