import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { MakePick } from '../components/MakePick'
import { PickEditor } from '../components/PickEditor'
import type { OddsGame, PickSeed } from '../domain/oddsOffers'
import { SettlePanel } from '../components/SettlePanel'
import { fanduelWagerCents, formatUsd, potCents, stakeCents } from '../domain/money'
import { formatAmerican, payoutCentsFor } from '../domain/odds'
import { canPlayerPick, currentWeek, isCommissioner, pickFor, stakeBpsFor, ticketFromResults } from '../domain/rules'
import { missNeedsPayment } from '../domain/standings'
import { dateLabelForWeek, formatSlateDates, isNumberedWeek, isOpeningDay, knownOpener, knownSunday } from '../domain/weekDates'
import { markForPick } from '../domain/marks'
import { fetchGamesForSlate, savedActualRows } from '../domain/espn'
import { loadLegDisplays, saveLegActuals } from '../db'
import { formatResult, type Pick } from '../domain/types'
import { Mark } from '../components/Mark'
import { fanduelLegKey } from '../domain/fanduel'
import { refreshBetOdds } from '../oddsClient'
import { usePool } from '../store'

function PickFace({ pick }: { pick: Pick | undefined }) {
  if (!pick || pick.description === 'No pick') return pick?.description ?? '—'
  return (
    <span className="pick-line">
      <Mark {...markForPick(pick)} />
      <span>{pick.description}</span>
    </span>
  )
}

export function WeekPage() {
  const { weekId } = useParams()
  const { state, dispatch, actor } = usePool()
  const week = state.weeks.find((item) => item.id === weekId)
  const [chosenId, setChosenId] = useState<string | null>(actor.id)
  const [modal, setModal] = useState<null | 'choose' | 'form'>(null)
  const [editing, setEditing] = useState(false)
  const [seed, setSeed] = useState<PickSeed | null>(null)
  const [pickedGame, setPickedGame] = useState<OddsGame | null>(null)
  const [locking, setLocking] = useState(false)
  const [lockNote, setLockNote] = useState<string | null>(null)
  const [slateDate, setSlateDate] = useState<string | null>(null)
  const [displays, setDisplays] = useState<Record<string, string>>({})
  const lockingRef = useRef(false)
  const commissioner = isCommissioner(state, actor.id)

  async function lockPicks() {
    if (!week || lockingRef.current) return
    lockingRef.current = true
    setLocking(true)
    setLockNote(null)
    const filed = state.picks.filter((pick) => pick.weekId === week.id && pick.fanduelMarketId && pick.fanduelSelectionId)
    const odds: { pickId: string; americanOdds: number }[] = []
    try {
      const refreshed = await refreshBetOdds(
        filed.map((pick) => ({ marketId: pick.fanduelMarketId as string, selectionId: pick.fanduelSelectionId as string })),
      )
      const priceFor = new Map(refreshed.updates.map((item) => [fanduelLegKey(item.marketId, item.selectionId), item.americanOdds]))
      for (const pick of filed) {
        const price = priceFor.get(fanduelLegKey(pick.fanduelMarketId as string, pick.fanduelSelectionId as string))
        if (price == null) continue
        odds.push({ pickId: pick.id, americanOdds: price })
      }
      const missed = filed.length - odds.length
      if (refreshed.warning) setLockNote(`${refreshed.warning} Those picks were locked with the saved prices.`)
      else if (missed > 0) {
        setLockNote(missed === 1 ? 'One pick kept its saved price. FanDuel no longer lists that line.' : `${missed} picks kept their saved price. FanDuel no longer lists those lines.`)
      }
    } catch (err) {
      setLockNote(err instanceof Error ? `${err.message} Picks were locked with the saved prices.` : 'Picks were locked with the saved prices.')
    }
    dispatch({ type: 'lock-picks', actorId: actor.id, weekId: week.id, odds })
    lockingRef.current = false
    setLocking(false)
  }

  useEffect(() => {
    setChosenId(actor.id)
    setModal(null)
    setEditing(false)
    setSeed(null)
    setPickedGame(null)
  }, [weekId, actor.id])

  useEffect(() => {
    if (!week) {
      setSlateDate(null)
      return
    }
    const seasonYear = Number(state.settings.seasonName) || 2026
    const sunday = isNumberedWeek(week.label) ? knownSunday(seasonYear, week.espnWeek) : null
    const opener = isOpeningDay(week.label) ? knownOpener(seasonYear) : null
    const initial = sunday ?? opener
    setSlateDate(initial ? formatSlateDates([initial]) : null)
    let alive = true
    void dateLabelForWeek(week, state.picks, seasonYear).then((label) => {
      if (alive) setSlateDate(label)
    })
    return () => {
      alive = false
    }
  }, [week, state.picks, state.settings.seasonName])

  useEffect(() => {
    if (!week) {
      setDisplays({})
      return
    }
    const seasonYear = Number(state.settings.seasonName) || 2026
    const weekPicks = state.picks.filter((pick) => pick.weekId === week.id)
    let alive = true
    void (async () => {
      let saved: Record<string, string> = {}
      try {
        saved = await loadLegDisplays()
      } catch {
        saved = {}
      }
      if (!alive) return
      setDisplays(saved)
      const missing = weekPicks.filter((pick) => pick.statKey && !saved[pick.id])
      if (missing.length === 0) return
      try {
        const games = await fetchGamesForSlate(week, state.picks, seasonYear)
        if (!alive) return
        const rows = savedActualRows(weekPicks, games)
        if (rows.length === 0) return
        setDisplays((current) => {
          const next = { ...current }
          for (const row of rows) next[row.pick_id] = row.display
          return next
        })
        if (commissioner) await saveLegActuals(rows.filter((row) => !saved[row.pick_id]))
      } catch {
        // Keep any saved values already on screen.
      }
    })()
    return () => {
      alive = false
    }
  }, [week, state.picks, state.settings.seasonName, commissioner])

  useEffect(() => {
    if (!modal) return
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setModal(null)
        setSeed(null)
      }
    }
    document.addEventListener('keydown', onKey)
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = previous
    }
  }, [modal])

  if (!week) {
    return (
      <>
        <h1>Week not found</h1>
        <Link to="/">Back to the board</Link>
      </>
    )
  }

  const pot = potCents(state.ledger)
  const stake = week.settledStakeCents ?? (week.status === 'settled' ? null : stakeCents(pot, stakeBpsFor(week, state.settings)))
  const winningStake = stake == null ? null : week.ledgerMode === 'sheet' ? stake : fanduelWagerCents(stake)
  const winningTotal = week.settledOdds != null && winningStake != null ? payoutCentsFor(winningStake, week.settledOdds) : null
  const ticketPlayers = state.players.filter((player) => {
    if (!player.active) return false
    if (week.type === 'official') return true
    return Boolean(week.eligiblePlayerIds?.includes(player.id) || state.picks.some((pick) => pick.weekId === week.id && pick.playerId === player.id))
  })
  const derivedTicket = ticketFromResults(ticketPlayers.map((player) => pickFor(state, week.id, player.id)?.result ?? 'pending'))
  const ticket = week.settledTicketStatus ?? (derivedTicket === 'pending' ? null : derivedTicket)
  const winningClass = ticket === 'won' ? 'pos' : ticket === 'lost' ? 'neg' : undefined
  const ownBlock = canPlayerPick(state, actor.id, week, actor.id)
  const monday = state.weeks.find((item) => item.parentWeekId === week.id && item.mondayRule)
  const orderedWeeks = [...state.weeks].sort((a, b) => a.sortOrder - b.sortOrder)
  const weekIndex = orderedWeeks.findIndex((item) => item.id === week.id)
  const previousWeek = weekIndex > 0 ? orderedWeeks[weekIndex - 1] : undefined
  const nextWeek = weekIndex >= 0 ? orderedWeeks[weekIndex + 1] : undefined

  return (
    <>
      <div className="week-switch">
        {previousWeek ? (
          <Link className="btn" to={`/week/${previousWeek.id}`}>
            Previous week
          </Link>
        ) : (
          <button className="btn" type="button" disabled>
            Previous week
          </button>
        )}
        <div className="week-title">
          <h1>{week.label}</h1>
          {slateDate && <p className="week-date">{slateDate}</p>}
        </div>
        {nextWeek ? (
          <Link className="btn" to={`/week/${nextWeek.id}`}>
            Next week
          </Link>
        ) : (
          <button className="btn" type="button" disabled>
            Next week
          </button>
        )}
      </div>
      <div className="spread">
        <div>
          <p className="lede">
            <span className={`pill ${week.status}`}>{week.status === 'locked' ? 'Locked' : week.status}</span>
          </p>
          {lockNote && <p className="note">{lockNote}</p>}
        </div>
        {commissioner && (
          <div className="row">
            {week.status !== 'open' && week.status !== 'void' && (
              <button className="btn" type="button" onClick={() => dispatch({ type: 'set-week-status', actorId: actor.id, weekId: week.id, status: 'open' })}>
                Open
              </button>
            )}
            {week.status === 'open' && (
              <button className="btn" type="button" disabled={locking} onClick={() => void lockPicks()}>
                {locking ? 'Checking FanDuel…' : 'Lock picks'}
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
          <b>{stake == null ? '—' : formatUsd(stake)}</b>
        </div>
        {week.settledOdds != null && (
          <div className="metric">
            <span>Parlay odds</span>
            <b>{formatAmerican(week.settledOdds)}</b>
          </div>
        )}
        {winningTotal != null && (
          <div className="metric">
            <span>Winning total</span>
            <b className={winningClass}>{formatUsd(winningTotal)}</b>
          </div>
        )}
      </div>
      {monday && (
        <p className="note">
          Monday is {monday.status}.{' '}
          <Link to={`/week/${monday.id}`}>Open {monday.label}</Link>
        </p>
      )}
      {week.status === 'open' && currentWeek(state.weeks)?.id === week.id && chosenId && canPlayerPick(state, actor.id, week, chosenId) == null && !modal && !editing && (
        <div className="row" style={{ marginTop: 16 }}>
          <button
            className="btn primary"
            type="button"
            onClick={() => {
              setModal('choose')
              setEditing(false)
              setSeed(null)
            }}
          >
            Make pick
          </button>
        </div>
      )}
      {chosenId && modal && (
        <div
          className="modal-backdrop"
          onClick={() => {
            setModal(null)
            setSeed(null)
          }}
        >
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-label="Make pick"
            onClick={(event) => event.stopPropagation()}
          >
            <div hidden={modal !== 'choose'}>
              <MakePick
                playerName={state.players.find((player) => player.id === chosenId)?.name ?? 'pick'}
                locksAt={week.locksAt}
                onChoose={(next) => {
                  setSeed(next)
                  setModal('form')
                }}
                onCancel={() => {
                  setModal(null)
                  setSeed(null)
                  setPickedGame(null)
                }}
                onType={() => {
                  setSeed(null)
                  setModal('form')
                }}
                onGame={setPickedGame}
              />
            </div>
            {modal === 'form' && (
              <PickEditor
                key={`${chosenId}-${seed?.fanduelSelectionId ?? seed?.description ?? 'typed'}`}
                week={week}
                playerId={chosenId}
                seed={seed}
                game={pickedGame}
                onBack={() => setModal('choose')}
                onDone={() => {
                  setModal(null)
                  setSeed(null)
                  setPickedGame(null)
                  setChosenId(actor.id)
                }}
              />
            )}
          </div>
        </div>
      )}
      {chosenId && editing && !modal && (
        <PickEditor
          key={`edit-${chosenId}`}
          week={week}
          playerId={chosenId}
          onDone={() => {
            setEditing(false)
            setChosenId(actor.id)
          }}
        />
      )}
      {chosenId === actor.id && ownBlock && !modal && <p className="note">{ownBlock}</p>}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Player</th>
              <th>Leg</th>
              <th>Actual</th>
              <th>Odds</th>
              <th>Result</th>
              <th className="paid-col">Paid Up</th>
            </tr>
          </thead>
          <tbody>
            {state.players.filter((player) => player.active).map((player) => {
              const pick = state.picks.find((item) => item.weekId === week.id && item.playerId === player.id)
              const eligible = !week.eligiblePlayerIds || week.eligiblePlayerIds.includes(player.id)
              const canEdit = canPlayerPick(state, actor.id, week, player.id) == null
              const resultClass =
                pick?.result === 'hit' ? 'row-hit' : pick?.result === 'miss' ? 'row-miss' : !pick || pick.result === 'pending' ? 'row-pending' : ''
              return (
                <tr key={player.id} className={[chosenId === player.id ? 'is-selected' : '', resultClass].filter(Boolean).join(' ') || undefined}>
                  <td>
                    {canEdit ? (
                      <button
                        className={chosenId === player.id ? 'name-btn is-on' : 'name-btn'}
                        type="button"
                        onClick={() => {
                          setChosenId(player.id)
                          setModal(null)
                          setEditing(false)
                          setSeed(null)
                        }}
                      >
                        {player.name}
                      </button>
                    ) : (
                      player.name
                    )}
                    {!eligible && <div className="tiny">Not eligible</div>}
                  </td>
                  <td>
                    {canEdit && pick ? (
                      <button
                        className="pick-cell"
                        type="button"
                        onClick={() => {
                          setChosenId(player.id)
                          setModal(null)
                          setEditing(true)
                          setSeed(null)
                        }}
                      >
                        <PickFace pick={pick} />
                      </button>
                    ) : (
                      <PickFace pick={pick} />
                    )}
                  </td>
                  <td className="odds">{pick ? (displays[pick.id] ?? '—') : '—'}</td>
                  <td className="odds">{pick?.americanOdds != null ? formatAmerican(pick.americanOdds) : '—'}</td>
                  <td>{pick ? formatResult(pick.result) : '—'}</td>
                  <td className="paid-col">
                    {missNeedsPayment(week, pick) ? (
                      <label className="check">
                        <input
                          type="checkbox"
                          checked={pick?.paidUp === true}
                          disabled={!commissioner}
                          aria-label={`${player.name} paid up`}
                          onChange={(event) =>
                            dispatch({
                              type: 'set-paid-up',
                              actorId: actor.id,
                              weekId: week.id,
                              playerId: player.id,
                              paidUp: event.target.checked,
                            })
                          }
                        />
                      </label>
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {week.status !== 'scheduled' && week.status !== 'void' && <SettlePanel key={week.id} week={week} />}
    </>
  )
}
