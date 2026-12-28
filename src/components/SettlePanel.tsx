import { useEffect, useMemo, useState } from 'react'
import { fetchEspnWeek, savedActualRows, suggestLeg } from '../domain/espn'
import { fanduelParlayUrl } from '../domain/fanduel'
import { fanduelWagerCents, formatUsd, stakeCents } from '../domain/money'
import { decimalToAmerican, formatAmerican, parlayDecimal, parseAmerican, payoutCentsFor } from '../domain/odds'
import { isCommissioner, pickFor, stakeBpsFor, ticketFromResults } from '../domain/rules'
import { potBeforeWeek } from '../domain/reduce'
import { type LegResult, type TicketStatus, type Week } from '../domain/types'
import { saveLegActuals } from '../db'
import { usePool } from '../store'

function ticketLabel(status: TicketStatus | 'pending'): string {
  if (status === 'won') return 'Won'
  if (status === 'lost') return 'Lost'
  if (status === 'void') return 'Void'
  return 'Pending'
}

export function SettlePanel({ week }: { week: Week }) {
  const { state, dispatch, actor } = usePool()
  const commissioner = isCommissioner(state, actor.id)
  const players = useMemo(() => {
    const active = state.players.filter((player) => player.active)
    if (week.type === 'official') return active
    const ids = new Set([...(week.eligiblePlayerIds ?? []), ...state.picks.filter((pick) => pick.weekId === week.id).map((pick) => pick.playerId)])
    return active.filter((player) => ids.has(player.id))
  }, [state.players, state.picks, week])

  const bankroll = potBeforeWeek(state, week.id)
  const suggested = week.settledStakeCents ?? stakeCents(bankroll, stakeBpsFor(week, state.settings))
  const fanduelWager = week.ledgerMode === 'sheet' ? suggested : fanduelWagerCents(suggested)
  const derived = ticketFromResults(players.map((player) => pickFor(state, week.id, player.id)?.result ?? 'pending'))
  const ticket = week.settledTicketStatus ?? (derived === 'pending' ? null : derived)
  const [odds, setOdds] = useState(week.settledOdds != null ? formatAmerican(week.settledOdds) : '')
  const [editing, setEditing] = useState(false)
  const [stake, setStake] = useState(((week.settledStakeCents ?? suggested) / 100).toFixed(2))
  const [ticketStatus, setTicketStatus] = useState<TicketStatus>(ticket === 'won' || ticket === 'void' ? ticket : 'lost')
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

  useEffect(() => {
    if (!editing) return
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setEditing(false)
    }
    document.addEventListener('keydown', onKey)
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = previous
    }
  }, [editing])

  function gradesFromPicks() {
    return players.map((player) => {
      const pick = pickFor(state, week.id, player.id)
      return { playerId: player.id, result: (pick?.result ?? 'pending') as LegResult, note: pick?.resultNote ?? null }
    })
  }

  function settle(
    nextTicket: TicketStatus,
    stakeCentsValue: number,
    post: boolean,
    grades = gradesFromPicks(),
  ) {
    const oddsValue = week.settledOdds
    if (post && nextTicket === 'won' && oddsValue == null) {
      setMessage('Save the final parlay odds before posting a win.')
      return false
    }
    const payoutStake = week.ledgerMode === 'sheet' ? stakeCentsValue : fanduelWagerCents(stakeCentsValue)
    const payoutCents = nextTicket === 'won' && oddsValue != null ? payoutCentsFor(payoutStake, oddsValue) : 0
    dispatch({
      type: 'settle-week',
      actorId: actor.id,
      at: new Date().toISOString(),
      weekId: week.id,
      grades,
      stakeCents: stakeCentsValue,
      payoutCents,
      ticketStatus: nextTicket,
      ticketOdds: oddsValue,
      postMoney: post,
    })
    return true
  }

  function saveOdds() {
    const parsed = parseAmerican(odds)
    if (parsed == null) {
      setMessage('Enter the final parlay odds as an American price, such as +800.')
      return
    }
    dispatch({ type: 'save-ticket-odds', actorId: actor.id, weekId: week.id, odds: parsed })
    setOdds(formatAmerican(parsed))
    setMessage(`Saved final parlay odds ${formatAmerican(parsed)}.`)
  }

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
      const weekPicks = state.picks.filter((pick) => pick.weekId === week.id)
      await saveLegActuals(savedActualRows(weekPicks, games))
      const grades = players.map((player) => {
        const pick = pickFor(state, week.id, player.id)
        const current = { playerId: player.id, result: pick?.result ?? 'pending', note: pick?.resultNote ?? null }
        if (!pick?.statKey) return current
        const suggestion = suggestLeg(pick, games)
        if (!suggestion || suggestion.result === 'pending') {
          return { ...current, note: suggestion?.note ?? current.note }
        }
        return { playerId: player.id, result: suggestion.result, note: suggestion.note }
      })
      dispatch({ type: 'save-grades', actorId: actor.id, weekId: week.id, grades })
      const nextTicket = ticketFromResults(grades.map((grade) => grade.result))
      if (nextTicket === 'pending' || grades.some((grade) => grade.result === 'pending')) {
        setMessage(
          nextTicket === 'lost'
            ? 'ESPN graded a loss, so the parlay is a loss. Finish the other legs, then post from Edit if you need to change the ticket or stake.'
            : 'ESPN filled the grades it could. The parlay stays pending until every leg is graded.',
        )
        return
      }
      if (nextTicket === 'won' && week.ledgerMode === 'app' && week.settledOdds == null) {
        setMessage('ESPN graded every leg as a win. Save the final parlay odds, then post from Edit.')
        return
      }
      const posted = settle(nextTicket, week.settledStakeCents ?? suggested, week.ledgerMode === 'app', grades)
      if (!posted) return
      setMessage(
        week.ledgerMode === 'app'
          ? `ESPN graded the parlay as ${ticketLabel(nextTicket).toLowerCase()}. Settlement posted.`
          : `ESPN graded the parlay as ${ticketLabel(nextTicket).toLowerCase()}. The imported pot was left as it is.`,
      )
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'ESPN could not be reached.')
    } finally {
      setBusy(false)
    }
  }

  function openEdit() {
    setStake(((week.settledStakeCents ?? suggested) / 100).toFixed(2))
    setTicketStatus(ticket === 'won' || ticket === 'void' ? ticket : derived === 'won' ? 'won' : 'lost')
    setPostMoney(week.ledgerMode === 'app')
    setEditing(true)
  }

  function postEdit() {
    const stakeCentsValue = Math.round(Number(stake) * 100)
    if (!Number.isFinite(stakeCentsValue) || stakeCentsValue < 0) {
      setMessage('Stake needs to be a dollar amount.')
      return
    }
    if (postMoney && ticketStatus === 'won' && week.settledOdds == null) {
      setMessage('Save the final parlay odds before posting a win.')
      return
    }
    if (postMoney && ticketStatus === 'won') {
      const payoutStake = week.ledgerMode === 'sheet' ? stakeCentsValue : fanduelWagerCents(stakeCentsValue)
      const payoutCents = payoutCentsFor(payoutStake, week.settledOdds as number)
      const ok = window.confirm(`Post this win with a ${formatUsd(payoutCents)} payout?`)
      if (!ok) return
    }
    if (!settle(ticketStatus, stakeCentsValue, postMoney)) return
    setEditing(false)
    setMessage(postMoney ? 'Settlement posted.' : 'Grades saved. The pot was left as it is.')
  }

  const fanduelButton = link ? (
    <a className="btn primary" href={link} target="_blank" rel="noreferrer">
      Open in FanDuel
    </a>
  ) : (
    <button className="btn" type="button" disabled>
      Open in FanDuel
    </button>
  )

  if (!commissioner) {
    return <section className="card">{fanduelButton}</section>
  }

  return (
    <section className="card">
      <div className="card-section">
        <h2>Bet slip</h2>
        <dl className="slip-facts">
          <div>
            <dt>Weekly Cost</dt>
            <dd>{formatUsd(suggested)}</dd>
          </div>
          <div>
            <dt>{week.label} Pot</dt>
            <dd>{formatUsd(bankroll)}</dd>
          </div>
          {estimate != null && (
            <div>
              <dt>Estimated Parlay Price</dt>
              <dd>{formatAmerican(decimalToAmerican(estimate))}</dd>
            </div>
          )}
          <div>
            <dt>Bet Amount</dt>
            <dd>{formatUsd(fanduelWager)}</dd>
          </div>
          {week.settledOdds != null && (
            <div>
              <dt>Saved Parlay Odds</dt>
              <dd>{formatAmerican(week.settledOdds)}</dd>
            </div>
          )}
        </dl>
        <div className="row">{fanduelButton}</div>
        {!state.settings.fanduelState && <p className="tiny">Set the FanDuel state on the Settings tab before the bet-slip link will build. Market ids are different in each state.</p>}
        {missingIds.length > 0 && (
          <p className="tiny">
            {missingIds.length === 1
              ? '1 leg still needs a FanDuel market id and selection id, so it stays off the link.'
              : `${missingIds.length} legs still need a FanDuel market id and selection id, so they stay off the link.`}
          </p>
        )}
        <div className="odds-save-block">
          <label className="field" htmlFor="parlay-odds">
            Final parlay odds
          </label>
          <div className="odds-save">
            <input id="parlay-odds" value={odds} onChange={(event) => setOdds(event.target.value)} placeholder="+800" />
            <button className="btn" type="button" onClick={saveOdds}>
              Save odds
            </button>
          </div>
        </div>
      </div>
      <div className="card-section">
        <h2>Settlement</h2>
        <p className="tiny">
          {ticket
            ? `Parlay ${ticketLabel(ticket).toLowerCase()}.`
            : derived === 'lost'
              ? 'One graded leg missed, so the parlay is a loss.'
              : 'Grade the legs from ESPN. One miss makes the parlay a loss.'}
        </p>
        <div className="row">
          <button className="btn" type="button" onClick={() => void suggest()} disabled={busy}>
            {busy ? 'Checking ESPN…' : 'Grade Results from ESPN'}
          </button>
          <button className="btn" type="button" onClick={openEdit}>
            Edit
          </button>
        </div>
        {week.type === 'official' && <p className="tiny">A blank grade on a regular week is posted as a miss. A special, where only part of the group picks, does not charge the miss fee.</p>}
      </div>
      {message && <p className="note">{message}</p>}
      {editing && (
        <div className="modal-backdrop" onClick={() => setEditing(false)}>
          <div className="modal" role="dialog" aria-modal="true" aria-label="Edit settlement" onClick={(event) => event.stopPropagation()}>
            <h2>Edit settlement</h2>
            <div className="fields">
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
            </div>
            <label className="check" style={{ marginTop: 12 }}>
              <input type="checkbox" checked={postMoney} onChange={(event) => setPostMoney(event.target.checked)} />
              Post settlement
            </label>
            {week.ledgerMode === 'sheet' && (
              <p className="tiny">This week came from the spreadsheet. Leave the box unchecked to keep the imported pot.</p>
            )}
            <div className="row" style={{ marginTop: 12 }}>
              <button className="btn primary" type="button" onClick={postEdit}>
                {week.status === 'settled' ? 'Update settlement' : 'Post settlement'}
              </button>
              <button className="btn" type="button" onClick={() => setEditing(false)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
