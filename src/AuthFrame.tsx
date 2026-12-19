import fanduelLogo from './assets/fanduel.svg'
import nflLogo from './assets/nfl.svg'

export function AuthFrame({
  heading,
  lede,
  children,
}: {
  heading: string
  lede: string
  children: React.ReactNode
}) {
  return (
    <main className="auth-page">
      <header className="auth-brand">
        <div className="auth-brand-copy">
          <img className="auth-mark" src="./favicon.svg?v=2" alt="" />
          <div>
            <strong>Swinter NFL Picks</strong>
            <span>Friends pool</span>
          </div>
        </div>
        <div className="brand-marks">
          <img src={nflLogo} alt="NFL" />
          <img src={fanduelLogo} alt="FanDuel" />
        </div>
      </header>
      <section className="auth-card">
        <h1>{heading}</h1>
        <p className="lede">{lede}</p>
        {children}
      </section>
    </main>
  )
}
