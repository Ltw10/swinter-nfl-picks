import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { PickEditor } from '../components/PickEditor'
import { SettlePanel } from '../components/SettlePanel'
import { formatUsd, potCents, stakeCents } from '../domain/money'
import { formatAmerican } from '../domain/odds'
import { canPlayerPick, isCommissioner, pickFor, stakeBpsFor } from '../domain/rules'
import { formatResult } from '../domain/types'
import { usePool } from '../store'

function when(iso: string | null): string {
  if (!iso) return 'No lock time'
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(new Date(iso))
}

export function WeekPage() {
  const { weekId } = useParams()
  const { state, dispatch, actor } = usePool()
  const week = state.weeks.find((item) => item.id === weekId)
  const [editing, setEditing] = useState<string | null>(null)
  const commissioner = isCommissioner(state, actor.id)

  if (!week) {
    return (
      <>
        <h1>Week not found</h1>
        <Link to="/">Back to the board</Link>
      </>
    )
  }

  const pot = potCents(state.ledger)
  const stake = stakeCents(pot, stakeBpsFor(week, state.settings))
  const ownBlock = canPlayerPick(state, actor.id, week, actor.id)
  const monday = state.weeks.find((item) => item.parentWeekId === week.id && item.mondayRule)

  return (
    <>
      <p className="tiny">
        <Link to="/">Board</Link>
      </p>
      <div className="spread">
        <div>
          <h1>{week.label}</h1>
          <p className="lede">
            <span className={`pill ${week.status}`}>{week.status}</span> Lock {when(week.locksAt)}. Picks stay visible through the week.
          </p>
        </div>
        {commissioner && (
          <div className="row">
            {week.status !== 'open' && week.status !== 'void' && (
              <button className="btn" type="button" onClick={() => dispatch({ type: 'set-week-status', actorId: actor.id, weekId: week.id, status: 'open' })}>
                Open
              </button>
            )}
            {week.status === 'open' && (
              <button className="btn" type="button" onClick={() => dispatch({ type: 'set-week-status', actorId: actor.id, weekId: week.id, status: 'locked' })}>
                Lock picks
              </button>
            )}
            {week.status === 'locked' && (
              <button className="btn" type="button" onClick={() => dispatch({ type: 'set-week-status', actorId: actor.id, weekId: week.id, status: 'open' })}>
                Unlock
              </button>
            )}
            {week.status !== 'void' && (
              <button
                className="btn danger"
                type="button"
                onClick={() => {
                  if (window.confirm(`Void ${week.label}?`)) {
                    dispatch({ type: 'set-week-status', actorId: actor.id, weekId: week.id, status: 'void' })
                  }
                }}
              >
                Void
              </button>
            )}
          </div>
        )}
      </div>
      <div className="metrics">
        <div className="metric">
          <span>{week.type === 'special' ? 'Special stake' : 'Weekly stake'}</span>
          <b>{formatUsd(stake)}</b>
        </div>
        <div className="metric">
          <span>Odds floor</span>
          <b>{formatAmerican(state.settings.oddsFloor)}</b>
        </div>
      </div>
      {week.status === 'open' && week.locksAt && new Date(week.locksAt).getTime() < Date.now() && (
        <p className="note">The planned lock time has passed. Picks stay open until a commissioner locks them.</p>
      )}
      {monday && (
        <p className="note">
          Monday is {monday.status}.{' '}
          <Link to={`/week/${monday.id}`}>Open {monday.label}</Link>
        </p>
      )}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Player</th>
              <th>Leg</th>
              <th>Odds</th>
              <th>Result</th>
            </tr>
          </thead>
          <tbody>
            {state.players.filter((player) => player.active).map((player) => {
              const pick = state.picks.find((item) => item.weekId === week.id && item.playerId === player.id)
              const eligible = !week.eligiblePlayerIds || week.eligiblePlayerIds.includes(player.id)
              return (
                <tr key={player.id}>
                  <td>
                    {player.name}
                    {!eligible && <div className="tiny">Not eligible</div>}
                  </td>
                  <td>
                    {canPlayerPick(state, actor.id, week, player.id) == null ? (
                      <button className="pick-cell" type="button" onClick={() => setEditing(player.id)}>
                        {pick?.description ?? '—'}
                      </button>
                    ) : (
                      (pick?.description ?? '—')
                    )}
                  </td>
                  <td className="num">{pick?.americanOdds != null ? formatAmerican(pick.americanOdds) : '—'}</td>
                  <td>{pick ? formatResult(pick.result) : '—'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {editing && <PickEditor key={editing} week={week} playerId={editing} onDone={() => setEditing(null)} />}
      {!editing && !ownBlock && !pickFor(state, week.id, actor.id) && (
        <PickEditor key={actor.id} week={week} playerId={actor.id} />
      )}
      {!editing && ownBlock && <p className="note">{ownBlock}</p>}
      {commissioner && week.status !== 'scheduled' && week.status !== 'void' && <SettlePanel key={week.id} week={week} />}
    </>
  )
}
