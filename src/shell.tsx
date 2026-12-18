import { NavLink } from 'react-router-dom'
import { potCents, formatUsd } from './domain/money'
import { isCommissioner } from './domain/rules'
import { usePool } from './store'

export function Shell({ children }: { children: React.ReactNode }) {
  const { state, actor, signOut, accountEmail, saveError } = usePool()
  const links = [
    ['/', 'Board'],
    ['/standings', 'Standings'],
    ['/pot', 'Pot'],
    ...(isCommissioner(state, actor.id) ? [['/users', 'Users']] : []),
    ['/settings', 'Settings'],
  ] as const
  const pot = potCents(state.ledger)

  return (
    <>
      <header className="topbar">
        <div className="brand">
          <p className="eyebrow">Swinter pool</p>
          <strong>{state.settings.seasonName}</strong>
        </div>
        <div className="pot-readout">
          <span>Pot</span>
          <b>{formatUsd(pot)}</b>
        </div>
        <div className="actor">
          <span>{actor.name}</span>
          <button className="text-btn" type="button" onClick={signOut}>
            Sign out{accountEmail ? ` ${accountEmail}` : ''}
          </button>
        </div>
      </header>
      {saveError && <p className="note page-note">{saveError}</p>}
      <nav className="nav">
        {links.map(([to, label]) => (
          <NavLink key={to} to={to} end={to === '/'}>
            {label}
          </NavLink>
        ))}
      </nav>
      <main className="page">{children}</main>
    </>
  )
}
