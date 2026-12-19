import { useEffect, useState } from 'react'
import { formatUsd } from '../domain/money'
import { isCommissioner } from '../domain/rules'
import { unpaidOfficialMisses } from '../domain/standings'
import type { Player, PoolState } from '../domain/types'
import { usePool } from '../store'

export function UsersPage() {
  const { state, dispatch, actor } = usePool()
  const commissioner = isCommissioner(state, actor.id)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [admin, setAdmin] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  if (!commissioner) {
    return (
      <>
        <h1>Users</h1>
        <p className="note">Only an admin can manage users.</p>
      </>
    )
  }

  return (
    <>
      <h1>Users</h1>
      <p className="lede">
        Set each player's sign-in email and choose who else is an admin. An admin can edit any pick. The pool keeps at least one admin.
      </p>
      <div className="table-wrap">
        <table className="users">
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th className="admin-col">Admin</th>
              <th>Money Due</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {state.players.map((player) => (
              <UserRow key={player.id} player={player} onMessage={setMessage} />
            ))}
          </tbody>
        </table>
      </div>
      <section className="card">
        <h2>Add a player</h2>
        <form
          className="fields"
          onSubmit={(event) => {
            event.preventDefault()
            dispatch({
              type: 'add-player',
              actorId: actor.id,
              at: new Date().toISOString(),
              name,
              email,
              isCommissioner: admin,
            })
            setName('')
            setEmail('')
            setAdmin(false)
            setMessage(`${name.trim()} is in the pool.`)
          }}
        >
          <label className="field">
            Name
            <input value={name} onChange={(event) => setName(event.target.value)} required />
          </label>
          <label className="field">
            Email
            <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@email.com" />
          </label>
          <label className="check">
            <input type="checkbox" checked={admin} onChange={(event) => setAdmin(event.target.checked)} />
            Admin
          </label>
          <button className="btn" type="submit">
            Add player
          </button>
        </form>
      </section>
      {message && <p className="note">{message}</p>}
    </>
  )
}

function moneyDueLabel(state: PoolState, player: Player): string {
  const weeks = unpaidOfficialMisses(state.picks, state.weeks, player.id)
  if (weeks.length === 0) return '—'
  return `${weeks.map((week) => week.label).join(', ')} · ${formatUsd(weeks.length * state.settings.missFeeCents)}`
}

function UserRow({ player, onMessage }: { player: Player; onMessage: (message: string) => void }) {
  const { state, dispatch, actor } = usePool()
  const [name, setName] = useState(player.name)
  const [email, setEmail] = useState(player.email)
  const [admin, setAdmin] = useState(player.isCommissioner)

  useEffect(() => {
    setName(player.name)
    setEmail(player.email)
    setAdmin(player.isCommissioner)
  }, [player.name, player.email, player.isCommissioner])

  function save(active = player.active) {
    const remaining = state.players.filter((item) => {
      if (item.id === player.id) return active && admin
      return item.active && item.isCommissioner
    }).length
    if (remaining < 1) {
      onMessage('The pool needs at least one admin.')
      setAdmin(player.isCommissioner)
      return
    }
    dispatch({
      type: 'update-player',
      actorId: actor.id,
      playerId: player.id,
      name,
      email,
      isCommissioner: admin,
      active,
    })
    onMessage(active ? `Saved ${name.trim() || player.name}.` : `${player.name} is removed from new weeks.`)
  }

  return (
    <tr className={player.active ? undefined : 'is-removed'}>
      <td>
        <input value={name} onChange={(event) => setName(event.target.value)} aria-label={`${player.name} name`} />
        {player.id === actor.id && <div className="tiny">You</div>}
        {!player.active && <div className="tiny">Removed</div>}
      </td>
      <td>
        <input
          type="email"
          value={email}
          placeholder="name@email.com"
          onChange={(event) => setEmail(event.target.value)}
          aria-label={`${player.name} email`}
        />
      </td>
      <td className="admin-col">
        <label className="check">
          <input
            type="checkbox"
            checked={admin}
            onChange={(event) => setAdmin(event.target.checked)}
            aria-label={`${player.name} admin`}
          />
        </label>
      </td>
      <td className="money-due">{moneyDueLabel(state, player)}</td>
      <td>
        <div className="row">
          <button className="btn" type="button" onClick={() => save()}>
            Save
          </button>
          <button className="btn" type="button" onClick={() => save(!player.active)}>
            {player.active ? 'Remove' : 'Restore'}
          </button>
        </div>
      </td>
    </tr>
  )
}
