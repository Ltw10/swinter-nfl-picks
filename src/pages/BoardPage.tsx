import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { PickEditor } from '../components/PickEditor'
import { formatUsd, potCents, stakeCents } from '../domain/money'
import { formatAmerican } from '../domain/odds'
import { potBeforeWeek } from '../domain/reduce'
import { canPlayerPick, currentWeek, stakeBpsFor } from '../domain/rules'
import { formatRecord, gradedRecord } from '../domain/standings'
import type { Pick, Player, PoolState, Week } from '../domain/types'
import { datesForWeek, formatBoardDates, formatSlateDates, knownDatesForWeek } from '../domain/weekDates'
import { usePool } from '../store'

function PickCell({
  state,
  actorId,
  week,
  player,
  selected,
  onSelect,
}: {
  state: PoolState
  actorId: string
  week: Week
  player: Player
  selected: boolean
  onSelect: () => void
}) {
  const pick = state.picks.find((item) => item.weekId === week.id && item.playerId === player.id)
  const editable = canPlayerPick(state, actorId, week, player.id) == null
  return (
    <td
      className={
        [week.status === 'open' ? 'is-open' : '', pick ? `cell-${pick.result}` : '', selected ? 'is-selected' : '', editable ? 'is-clickable' : '']
          .filter(Boolean)
          .join(' ') || undefined
      }
      onClick={editable ? onSelect : undefined}
    >
      {editable ? (
        <button
          className="pick-cell"
          type="button"
          onClick={(event) => {
            event.stopPropagation()
            onSelect()
          }}
        >
          <PickText pick={pick} />
        </button>
      ) : (
        <PickText pick={pick} />
      )}
    </td>
  )
}

function PickText({ pick }: { pick: Pick | undefined }) {
  if (!pick) return <span className="tiny">—</span>
  return (
    <>
      {pick.description}
      {pick.americanOdds != null && <div className="tiny">{formatAmerican(pick.americanOdds)}</div>}
    </>
  )
}

function WeekTitle({ week, date }: { week: Week; date?: string }) {
  return (
    <>
      <Link to={`/week/${week.id}`}>{week.label}</Link>
      {date && <span className="board-date">{date}</span>}
    </>
  )
}

function PlayerName({ state, player }: { state: PoolState; player: Player }) {
  return (
    <>
      {player.name}
      <span className="board-record">{formatRecord(gradedRecord(state.picks, state.weeks, player.id, 'official'))}</span>
    </>
  )
}

export function BoardPage() {
  const { state, actor } = usePool()
  const [selected, setSelected] = useState<{ weekId: string; playerId: string } | null>(null)
  const boardScroll = useRef<HTMLDivElement>(null)
  const weeks = [...state.weeks].sort((a, b) => a.sortOrder - b.sortOrder)
  const players = state.players.filter((player) => player.active)
  const pot = potCents(state.ledger)
  const openWeeks = weeks.filter((week) => week.status === 'open')
  const current = currentWeek(weeks)
  const currentWeeks = openWeeks.length > 0 ? openWeeks : current ? [current] : []
  const open = current?.status === 'open' ? current : undefined
  const stake = open ? stakeCents(potBeforeWeek(state, open.id), stakeBpsFor(open, state.settings)) : null
  const selectedWeek = selected ? weeks.find((week) => week.id === selected.weekId) : undefined
  const seasonYear = Number(state.settings.seasonName) || 2026
  const [weekDates, setWeekDates] = useState<Record<string, { board: string; full: string }>>({})
  const editor =
    selected && selectedWeek ? (
      <PickEditor
        key={`${selected.weekId}-${selected.playerId}`}
        week={selectedWeek}
        playerId={selected.playerId}
        onDone={() => setSelected(null)}
      />
    ) : null

  useEffect(() => {
    const initial: Record<string, { board: string; full: string }> = {}
    for (const week of weeks) {
      const dates = knownDatesForWeek(week, seasonYear)
      const board = formatBoardDates(dates)
      const full = formatSlateDates(dates)
      if (board && full) initial[week.id] = { board, full }
    }
    setWeekDates(initial)
    let alive = true
    void Promise.all(
      weeks.map(async (week) => {
        const dates = await datesForWeek(week, state.picks, seasonYear)
        const board = formatBoardDates(dates)
        const full = formatSlateDates(dates)
        return board && full ? ([week.id, { board, full }] as const) : null
      }),
    ).then((rows) => {
      if (!alive) return
      setWeekDates((current) => {
        const next = { ...current }
        for (const row of rows) {
          if (row) next[row[0]] = row[1]
        }
        return next
      })
    })
    return () => {
      alive = false
    }
  }, [seasonYear, state.picks, weeks.map((week) => week.id).join('|')])

  useLayoutEffect(() => {
    const wrap = boardScroll.current
    if (!wrap || !current) return
    const column = wrap.querySelector(`[data-week="${CSS.escape(current.id)}"]`)
    if (!(column instanceof HTMLElement)) return
    const wrapRight = wrap.getBoundingClientRect().right
    const columnRight = column.getBoundingClientRect().right
    const next = wrap.scrollLeft + columnRight - wrapRight
    const max = wrap.scrollWidth - wrap.clientWidth
    wrap.scrollLeft = Math.max(0, Math.min(max, next))
  }, [current?.id, weeks.length])

  return (
    <>
      <div className="spread">
        <div>
          <h1>The board</h1>
        </div>
        {open && (
          <Link className="btn primary" to={`/week/${open.id}`}>
            Enter {open.label}
          </Link>
        )}
      </div>
      <div className="metrics">
        <div className="metric">
          <span>Pot</span>
          <b>{formatUsd(pot)}</b>
        </div>
        <div className="metric">
          <span>{open ? `${open.label} stake` : 'Stake'}</span>
          <b>{stake == null ? '—' : formatUsd(stake)}</b>
        </div>
      </div>
      {currentWeeks.length > 0 && (
        <div className="table-wrap this-week-wrap">
          <table className="this-week">
            <thead>
              <tr>
                <th>Week</th>
                {players.map((player) => (
                  <th key={player.id}>
                    <PlayerName state={state} player={player} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {currentWeeks.map((week) => (
                <tr key={week.id}>
                  <th>
                    <WeekTitle week={week} date={weekDates[week.id]?.full} />
                  </th>
                  {players.map((player) => (
                    <PickCell
                      key={player.id}
                      state={state}
                      actorId={actor.id}
                      week={week}
                      player={player}
                      selected={selected?.weekId === week.id && selected.playerId === player.id}
                      onSelect={() => setSelected({ weekId: week.id, playerId: player.id })}
                    />
                  ))}
                </tr>
              ))}
            </tbody>
        </table>
      </div>
      )}
      {editor}
      <div className="table-wrap" ref={boardScroll}>
        <table className="board">
          <thead>
            <tr>
              <th>Player</th>
              {weeks.map((week) => (
                <th key={week.id} data-week={week.id} className={week.status === 'open' ? 'is-open' : undefined}>
                  <WeekTitle week={week} date={weekDates[week.id]?.board} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {players.map((player) => (
              <tr key={player.id}>
                <td>
                  <PlayerName state={state} player={player} />
                </td>
                {weeks.map((week) => (
                  <PickCell
                    key={week.id}
                    state={state}
                    actorId={actor.id}
                    week={week}
                    player={player}
                    selected={selected?.weekId === week.id && selected.playerId === player.id}
                    onSelect={() => setSelected({ weekId: week.id, playerId: player.id })}
                  />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
