import { NavLink } from 'react-router-dom'
import fanduelLogo from './assets/fanduel.svg'
import nflLogo from './assets/nfl.svg'
import { isCommissioner } from './domain/rules'
import { usePool } from './store'

export function Shell({ children }: { children: React.ReactNode }) {
  const { state, actor, signOut, saveError } = usePool()
  const links = [
    ['/', 'Board'],
    ['/standings', 'Standings'],
    ['/stats', 'Stats'],
    ...(isCommissioner(state, actor.id) ? [['/users', 'Users']] : []),
    ['/settings', 'Settings'],
  ] as const

  return (
    <>
      <header className="topbar">
        <div className="brand">
          <strong>Swinter NFL Picks</strong>
          <span>{state.settings.seasonName}</span>
        </div>
        <div className="brand-marks">
          <img src={nflLogo} alt="NFL" />
          <img src={fanduelLogo} alt="FanDuel" />
        </div>
      </header>
      {saveError && <p className="note page-note">{saveError}</p>}
      <nav className="nav">
        <div className="nav-links">
          {links.map(([to, label]) => (
            <NavLink key={to} to={to} end={to === '/'}>
              {label}
            </NavLink>
          ))}
        </div>
        <div className="nav-user">
          <span className="nav-name">{actor.name}</span>
          <button className="btn" type="button" onClick={signOut}>
            Log out
          </button>
        </div>
      </nav>
      <main className="page">{children}</main>
    </>
  )
}
