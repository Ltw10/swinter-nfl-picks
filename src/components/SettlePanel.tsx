import { useMemo, useState } from 'react'
import { fetchEspnWeek, suggestLeg } from '../domain/espn'
import { betSlipChecklist, fanduelParlayUrl } from '../domain/fanduel'
import { formatUsd, stakeCents } from '../domain/money'
import { decimalToAmerican, formatAmerican, parlayDecimal, parseAmerican } from '../domain/odds'
import { pickFor, stakeBpsFor } from '../domain/rules'
import { potExcludingWeek } from '../domain/reduce'
import { formatResult, type LegResult, type TicketStatus, type Week } from '../domain/types'
import { usePool } from '../store'

const RESULTS: LegResult[] = ['pending', 'hit', 'miss', 'push', 'void']

export function SettlePanel({ week }: { week: Week }) {
  const { state, dispatch, actor } = usePool()
  const players = useMemo(() => {
    const active = state.players.filter((player) => player.active)
    if (week.type === 'official') return active
    const ids = new Set([...(week.eligiblePlayerIds ?? []), ...state.picks.filter((pick) => pick.weekId === week.id).map((pick) => pick.playerId)])
    return active.filter((player) => ids.has(player.id))
  }, [state.players, state.picks, week])

  const [grades, setGrades] = useState(() =>
    players.map((player) => {
      const pick = pickFor(state, week.id, player.id)
      return { playerId: player.id, result: pick?.result ?? 'pending', note: pick?.resultNote ?? '' }
    }),
  )
  const bankroll = potExcludingWeek(state, week.id)
  const suggested = week.settledStakeCents ?? stakeCents(bankroll, stakeBpsFor(week, state.settings))
  const [stake, setStake] = useState(((week.settledStakeCents ?? suggested) / 100).toFixed(2))
  const [payout, setPayout] = useState(((week.settledPayoutCents ?? 0) / 100).toFixed(2))
  const [ticketStatus, setTicketStatus] = useState<TicketStatus>(week.settledTicketStatus ?? 'lost')
  const [odds, setOdds] = useState(week.settledOdds != null ? formatAmerican(week.settledOdds) : '')
  const [postMoney, setPostMoney] = useState(week.ledgerMode === 'app')
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const priced = state.picks.filter((pick) => pick.weekId === week.id && pick.americanOdds != null)
  const estimate = parlayDecimal(priced.map((pick) => pick.americanOdds as number))
  const link = state.settings.fanduelState
    ? fanduelParlayUrl(
        state.settings.fanduelState,
        state.picks
          .filter((pick) => pick.weekId === week.id)
          .map((pick) => ({ marketId: pick.fanduelMarketId ?? '', selectionId: pick.fanduelSelectionId ?? '' })),
      )
    : null
  const missingIds = state.picks.filter(
    (pick) => pick.weekId === week.id && (!pick.fanduelMarketId || !pick.fanduelSelectionId),
  )

  async function suggest() {
    if (week.espnWeek == null) {
      setMessage('This slate has no ESPN week number, so grade it by hand.')
      return
    }
    setBusy(true)
    setMessage(null)
    try {
      const year = Number(state.settings.seasonName) || 2026
      const games = await fetchEspnWeek(year, week.espnWeek)
      if (games.length === 0) {
        setMessage('ESPN has no final games for that week yet.')
        return
      }
      setGrades((current) =>
        current.map((grade) => {
          const pick = pickFor(state, week.id, grade.playerId)
          if (!pick?.statKey) return grade
          const suggestion = suggestLeg(pick, games)
          if (!suggestion || suggestion.result === 'pending') {
            return { ...grade, note: suggestion?.note ?? grade.note }
          }
          return { ...grade, result: suggestion.result, note: suggestion.note }
        }),
      )
      setMessage('ESPN filled the grades it could. Change any of them before you post.')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'ESPN could not be reached.')
    } finally {
      setBusy(false)
    }
  }

  function post() {
    const stakeCentsValue = Math.round(Number(stake) * 100)
    const payoutCents = Math.round(Number(payout) * 100)
    if (!Number.isFinite(stakeCentsValue) || stakeCentsValue < 0 || !Number.isFinite(payoutCents) || payoutCents < 0) {
      setMessage('Stake and payout need to be dollar amounts.')
      return
    }
    if (postMoney && ticketStatus === 'won' && payoutCents === 0) {
      const ok = window.confirm('The ticket is marked won and the payout is $0.00. Post that anyway?')
      if (!ok) return
    }
    dispatch({
      type: 'settle-week',
      actorId: actor.id,
      at: new Date().toISOString(),
      weekId: week.id,
      grades: grades.map((grade) => ({ playerId: grade.playerId, result: grade.result, note: grade.note || null })),
      stakeCents: stakeCentsValue,
      payoutCents,
      ticketStatus,
      ticketOdds: odds.trim() ? parseAmerican(odds) : null,
      postMoney,
    })
    setMessage(postMoney ? 'Settlement posted.' : 'Grades saved. The pot was left as it is.')
  }

  const checklist = betSlipChecklist(
    state.players
      .filter((player) => state.picks.some((pick) => pick.weekId === week.id && pick.playerId === player.id))
      .map((player) => {
        const pick = pickFor(state, week.id, player.id)!
        return {
          who: player.name,
          description: pick.description,
          odds: pick.americanOdds != null ? formatAmerican(pick.americanOdds) : 'no odds',
        }
      }),
  )

  return (
    <section className="card">
      <h2>Bet slip and settlement</h2>
      <p className="tiny">
        Suggested stake is {formatUsd(suggested)} from {formatUsd(bankroll)} before this week&apos;s posted money.
        {estimate != null && ` Estimated parlay price ${formatAmerican(decimalToAmerican(estimate))}, before FanDuel reprices same-game legs.`}
      </p>
      <div className="row">
        {link ? (
          <a className="btn primary" href={link} target="_blank" rel="noreferrer">
            Open in FanDuel
          </a>
        ) : (
          <button className="btn" type="button" disabled>
            Open in FanDuel
          </button>
        )}
        <button
          className="btn"
          type="button"
          onClick={() => {
            void navigator.clipboard.writeText(checklist)
            setMessage('Checklist copied.')
          }}
        >
          Copy checklist
        </button>
        <button className="btn" type="button" onClick={() => void suggest()} disabled={busy}>
          {busy ? 'Checking ESPN…' : 'Suggest grades from ESPN'}
        </button>
      </div>
      {!state.settings.fanduelState && <p className="tiny">Set the FanDuel state on the Settings tab before the bet-slip link will build. Market ids are different in each state.</p>}
      {missingIds.length > 0 && (
        <p className="tiny">
          {missingIds.length === 1
            ? '1 leg still needs a FanDuel market id and selection id, so it stays on the checklist instead of the link.'
            : `${missingIds.length} legs still need a FanDuel market id and selection id, so they stay on the checklist instead of the link.`}
        </p>
      )}
      <div className="table-wrap" style={{ marginTop: 12 }}>
        <table>
          <thead>
            <tr>
              <th>Player</th>
              <th>Leg</th>
              <th>Result</th>
              <th>Note</th>
            </tr>
          </thead>
          <tbody>
            {grades.map((grade) => {
              const player = state.players.find((item) => item.id === grade.playerId)
              const pick = pickFor(state, week.id, grade.playerId)
              return (
                <tr key={grade.playerId}>
                  <td>{player?.name}</td>
                  <td>{pick?.description ?? 'No pick'}</td>
                  <td>
                    <select
                      value={grade.result}
                      onChange={(event) =>
                        setGrades((current) =>
                          current.map((item) =>
                            item.playerId === grade.playerId ? { ...item, result: event.target.value as LegResult } : item,
                          ),
                        )
                      }
                    >
                      {RESULTS.map((result) => (
                        <option key={result} value={result}>
                          {formatResult(result)}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <input
                      value={grade.note}
                      onChange={(event) =>
                        setGrades((current) =>
                          current.map((item) => (item.playerId === grade.playerId ? { ...item, note: event.target.value } : item)),
                        )
                      }
                    />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <div className="fields" style={{ marginTop: 12 }}>
        <label className="field">
          Ticket
          <select value={ticketStatus} onChange={(event) => setTicketStatus(event.target.value as TicketStatus)}>
            <option value="lost">Lost</option>
            <option value="won">Won</option>
            <option value="void">Void</option>
          </select>
        </label>
        <label className="field">
          Stake in dollars
          <input value={stake} onChange={(event) => setStake(event.target.value)} inputMode="decimal" />
        </label>
        <label className="field">
          Payout returned
          <input value={payout} onChange={(event) => setPayout(event.target.value)} inputMode="decimal" />
        </label>
        <label className="field">
          Ticket odds
          <input value={odds} onChange={(event) => setOdds(event.target.value)} placeholder="+800" />
        </label>
      </div>
      <label className="check" style={{ marginTop: 12 }}>
        <input type="checkbox" checked={postMoney} onChange={(event) => setPostMoney(event.target.checked)} />
        Post stake, payout, and miss fees to the pot
      </label>
      {week.ledgerMode === 'sheet' && (
        <p className="tiny">This week came from the spreadsheet. Leave the box unchecked to grade legs without moving the imported pot.</p>
      )}
      {week.type === 'official' && <p className="tiny">A blank official grade is posted as a miss. Specials do not charge the miss fee.</p>}
      {message && <p className="note">{message}</p>}
      <button className="btn primary" type="button" onClick={post} style={{ marginTop: 12 }}>
        {week.status === 'settled' ? 'Update settlement' : 'Post settlement'}
      </button>
    </section>
  )
}
