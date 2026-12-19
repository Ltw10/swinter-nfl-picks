import { useEffect, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import fanduelLogo from './assets/fanduel.svg'
import nflLogo from './assets/nfl.svg'
import { isCommissioner } from './domain/rules'
import { usePool } from './store'

export function Shell({ children }: { children: React.ReactNode }) {
  const { state, actor, signOut, saveError } = usePool()
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const links = [
    ['/', 'Board'],
    ['/standings', 'Standings'],
    ['/stats', 'Stats'],
    ...(isCommissioner(state, actor.id) ? [['/users', 'Users']] : []),
    ['/settings', 'Settings'],
  ] as const

  useEffect(() => {
    setMenuOpen(false)
  }, [location.pathname])

  useEffect(() => {
    if (!menuOpen) return
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setMenuOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [menuOpen])

  return (
    <>
      <header className="topbar">
        <Link className="brand" to="/">
          <strong>Swinter NFL Picks</strong>
          <span>{state.settings.seasonName}</span>
        </Link>
        <div className="brand-marks">
          <img src={nflLogo} alt="NFL" />
          <img src={fanduelLogo} alt="FanDuel" />
        </div>
        <button
          className={menuOpen ? 'menu-toggle is-open' : 'menu-toggle'}
          type="button"
          aria-expanded={menuOpen}
          aria-controls="site-menu"
          aria-label={menuOpen ? 'Close menu' : 'Open menu'}
          onClick={() => setMenuOpen((open) => !open)}
        >
          <span />
          <span />
          <span />
        </button>
      </header>
      {saveError && <p className="note page-note">{saveError}</p>}
      <nav className={menuOpen ? 'nav is-open' : 'nav'} id="site-menu">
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
