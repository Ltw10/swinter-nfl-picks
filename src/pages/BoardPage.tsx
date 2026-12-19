import { useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { PickEditor } from '../components/PickEditor'
import { formatUsd, potCents, stakeCents } from '../domain/money'
import { formatAmerican } from '../domain/odds'
import { canPlayerPick, currentWeek, stakeBpsFor } from '../domain/rules'
import type { Pick, Player, PoolState, Week } from '../domain/types'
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
  const stake = open ? stakeCents(pot, stakeBpsFor(open, state.settings)) : null
  const selectedWeek = selected ? weeks.find((week) => week.id === selected.weekId) : undefined
  const editor =
    selected && selectedWeek ? (
      <PickEditor
        key={`${selected.weekId}-${selected.playerId}`}
        week={selectedWeek}
        playerId={selected.playerId}
        onDone={() => setSelected(null)}
      />
    ) : null

  useLayoutEffect(() => {
    const wrap = boardScroll.current
    if (!wrap) return
    const column = current ? wrap.querySelector(`[data-week="${current.id}"]`) : null
    if (!(column instanceof HTMLElement)) {
      wrap.scrollLeft = wrap.scrollWidth - wrap.clientWidth
      return
    }
    const sticky = wrap.querySelector('.board th:first-child')
    const stickyWidth = sticky instanceof HTMLElement ? sticky.getBoundingClientRect().width : 0
    wrap.scrollLeft += column.getBoundingClientRect().left - wrap.getBoundingClientRect().left - stickyWidth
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
                  <th key={player.id}>{player.name}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {currentWeeks.map((week) => (
                <tr key={week.id}>
                  <th>
                    <Link to={`/week/${week.id}`}>{week.label}</Link>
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
                  <Link to={`/week/${week.id}`}>{week.label}</Link>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {players.map((player) => (
              <tr key={player.id}>
                <td>{player.name}</td>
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
