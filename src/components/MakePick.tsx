import { useEffect, useState } from 'react'
import {
  formatChoiceLine,
  gameHasStarted,
  lineNeedsSideChoice,
  lineSides,
  gameLabel,
  gamesThroughSundayNight,
  linesForSelection,
  marketsForStat,
  offersForSelection,
  searchSubjects,
  seedFromOffer,
  selectionNeedsLine,
  selectionNeedsSide,
  statsForPickSubject,
  type OddsGame,
  type OddsOffer,
  type PickSeed,
  type PickSubject,
} from '../domain/oddsOffers'
import { formatAmerican } from '../domain/odds'
import { loadGameRoster, subjectsForGame } from '../domain/roster'
import { loadOddsGame, loadOddsGames } from '../oddsClient'
import { STAT_LABELS, type StatKey } from '../domain/types'
import { teamAbbreviation } from '../domain/knownAthletes'
import { Mark } from './Mark'

function linePrices(offers: OddsOffer[], subject: PickSubject, stat: StatKey, line: number): string {
  const choices = offersForSelection(offers, subject, stat, line)
  if (!selectionNeedsSide(stat)) return choices.map((offer) => formatAmerican(offer.price)).join(' · ')
  const over = choices.filter((offer) => offer.side === 'over').map((offer) => formatAmerican(offer.price))
  const under = choices.filter((offer) => offer.side === 'under').map((offer) => formatAmerican(offer.price))
  return [over.length ? `Over ${over.join(' / ')}` : '', under.length ? `Under ${under.join(' / ')}` : ''].filter(Boolean).join(' · ')
}

function TeamName({ name }: { name: string }) {
  const team = teamAbbreviation(name)
  return (
    <span className="pick-line">
      {team ? <Mark kind="team" team={team} /> : null}
      <span>{name}</span>
    </span>
  )
}

function SubjectMark({ subject }: { subject: PickSubject }) {
  return (
    <Mark
      kind={subject.kind}
      name={subject.kind === 'player' ? subject.label : null}
      team={subject.team}
      athleteId={subject.athleteId}
      game={subject.kind === 'total' ? subject.detail : null}
    />
  )
}

function when(iso: string): string {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(new Date(iso))
}

export function MakePick({
  playerName,
  locksAt,
  onChoose,
  onCancel,
  onType,
  onGame,
}: {
  playerName: string
  locksAt: string | null
  onChoose: (seed: PickSeed) => void
  onCancel: () => void
  onType: () => void
  onGame?: (game: OddsGame | null) => void
}) {
  const [games, setGames] = useState<OddsGame[] | null>(null)
  const [game, setGame] = useState<OddsGame | null>(null)
  const [subjects, setSubjects] = useState<PickSubject[] | null>(null)
  const [offers, setOffers] = useState<OddsOffer[] | null>(null)
  const [query, setQuery] = useState('')
  const [subject, setSubject] = useState<PickSubject | null>(null)
  const [stat, setStat] = useState<StatKey | null>(null)
  const [line, setLine] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    setBusy(true)
    loadOddsGames()
      .then((rows) => {
        if (alive) setGames(gamesThroughSundayNight(rows, locksAt))
      })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof Error ? err.message : 'The game list could not be loaded.')
      })
      .finally(() => {
        if (alive) setBusy(false)
      })
    return () => {
      alive = false
    }
  }, [locksAt])

  function resetPick() {
    setQuery('')
    setSubject(null)
    setStat(null)
    setLine(null)
  }

  function chooseGame(next: OddsGame) {
    if (gameHasStarted(next.commenceTime)) return
    setGame(next)
    onGame?.(next)
    setSubjects(null)
    setOffers(null)
    resetPick()
    setError(null)
    setBusy(true)
    loadGameRoster(next)
      .then((players) => setSubjects(subjectsForGame(next, players)))
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'The ESPN roster for that game could not be loaded.')
      })
      .finally(() => setBusy(false))
  }

  function chooseSeed(offer: OddsOffer) {
    onChoose(seedFromOffer(offer, subject))
  }

  const subjectMatches = subjects ? searchSubjects(subjects, query) : []
  const stats = subject ? statsForPickSubject(subject) : []
  const lines = offers && subject && stat ? linesForSelection(offers, subject, stat) : []
  const sideOffers = offers && subject && stat && line != null ? offersForSelection(offers, subject, stat, line) : []

  useEffect(() => {
    if (!game || !stat) return
    let alive = true
    setOffers(null)
    setLine(null)
    setError(null)
    setBusy(true)
    loadOddsGame(game.id, marketsForStat(stat))
      .then((result) => {
        if (alive) setOffers(result.offers)
      })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof Error ? err.message : 'FanDuel lines for that bet could not be loaded.')
      })
      .finally(() => {
        if (alive) setBusy(false)
      })
    return () => {
      alive = false
    }
  }, [game, stat])

  function chooseStat(next: StatKey) {
    setStat(next)
    setLine(null)
    setOffers(null)
  }

  function chooseLine(next: number) {
    if (!offers || !subject || !stat) return
    if (lineNeedsSideChoice(offers, subject, stat, next)) {
      setLine(next)
      return
    }
    const choices = offersForSelection(offers, subject, stat, next)
    if (choices.length === 1) {
      chooseSeed(choices[0])
      return
    }
    setLine(next)
  }

  useEffect(() => {
    if (!offers || !subject || !stat || busy) return
    if (selectionNeedsLine(stat)) return
    const choices = offersForSelection(offers, subject, stat, null)
    if (choices.length === 1) chooseSeed(choices[0])
  }, [offers, subject, stat, busy])

  const finishedWithoutLine = offers && subject && stat && !selectionNeedsLine(stat) ? offersForSelection(offers, subject, stat, null) : []
  const finishedLine =
    offers && subject && stat && line != null && !lineNeedsSideChoice(offers, subject, stat, line)
      ? offersForSelection(offers, subject, stat, line)
      : []
  const noLines = Boolean(offers && subject && stat && !busy && finishedWithoutLine.length === 0 && lines.length === 0)

  return (
    <section className="card">
      <h2>
        Make pick <span className="tiny">{playerName}</span>
      </h2>
      {!game && (
        <>
          <p className="tiny">Choose the game. Player names come from ESPN. FanDuel lines load after the bet is chosen.</p>
          {busy && <p className="note">Loading games…</p>}
          <div className="choice-list">
            {games?.map((item) => {
              const started = gameHasStarted(item.commenceTime)
              return (
                <button className="btn" type="button" key={item.id} disabled={started} onClick={() => chooseGame(item)}>
                  <span className="pick-line matchup">
                    <TeamName name={item.awayTeam} />
                    <span>at</span>
                    <TeamName name={item.homeTeam} />
                  </span>
                  <span className="tiny">{started ? 'Started' : when(item.commenceTime)}</span>
                </button>
              )
            })}
          </div>
          {games && games.length === 0 && !busy && <p className="note">No upcoming games are listed.</p>}
        </>
      )}
      {game && !subject && (
        <>
          <p className="tiny">{gameLabel(game)}. Search for a player or team.</p>
          <label className="field">
            Player or team
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Chase Brown" autoFocus />
          </label>
          {busy && <p className="note">Loading players…</p>}
          {subjects && !busy && subjects.length === 0 && <p className="note">No players or teams are listed for that game.</p>}
          {query.trim() && !busy && subjectMatches.length === 0 && subjects && subjects.length > 0 && (
            <p className="note">No player or team matches that search.</p>
          )}
          <div className="choice-list">
            {subjectMatches.map((item) => (
              <button className="btn" type="button" key={item.key} onClick={() => setSubject(item)}>
                <span className="pick-line">
                  <SubjectMark subject={item} />
                  <span>{item.label}</span>
                </span>
                {item.detail ? <span className="tiny">{item.detail}</span> : null}
              </button>
            ))}
          </div>
        </>
      )}
      {game && subject && !stat && (
        <>
          <p className="tiny pick-line">
            <SubjectMark subject={subject} />
            <span>
              {gameLabel(game)} · {subject.label}. Choose the bet.
            </span>
          </p>
          <div className="choice-list">
            {stats.map((item) => (
              <button className="btn" type="button" key={item} onClick={() => chooseStat(item)}>
                {STAT_LABELS[item]}
              </button>
            ))}
          </div>
        </>
      )}
      {game && subject && stat && busy && <p className="note">Loading FanDuel lines…</p>}
      {game && subject && stat && noLines && <p className="note">FanDuel has no line for that bet.</p>}
      {game && subject && stat && finishedWithoutLine.length > 1 && (
        <>
          <p className="tiny pick-line">
            <SubjectMark subject={subject} />
            <span>
              {subject.label} · {STAT_LABELS[stat]}. Choose the price.
            </span>
          </p>
          <div className="choice-list">
            {finishedWithoutLine.map((offer) => (
              <button className="btn" type="button" key={offer.key} onClick={() => chooseSeed(offer)}>
                {offer.label}
                <span className="tiny">{formatAmerican(offer.price)}</span>
              </button>
            ))}
          </div>
        </>
      )}
      {game && subject && stat && selectionNeedsLine(stat) && line == null && offers && !busy && lines.length > 0 && (
        <>
          <p className="tiny pick-line">
            <SubjectMark subject={subject} />
            <span>
              {subject.label} · {STAT_LABELS[stat]}. Choose the line.
            </span>
          </p>
          <div className="choice-list">
            {lines.map((item) => (
              <button className="btn" type="button" key={item} onClick={() => chooseLine(item)}>
                {formatChoiceLine(stat, item, lineSides(offers, subject, stat, item))}
                <span className="tiny">{linePrices(offers, subject, stat, item)}</span>
              </button>
            ))}
          </div>
        </>
      )}
      {game && subject && stat && line != null && finishedLine.length > 1 && (
        <>
          <p className="tiny pick-line">
            <SubjectMark subject={subject} />
            <span>
              {subject.label} · {STAT_LABELS[stat]} {formatChoiceLine(stat, line, offers ? lineSides(offers, subject, stat, line) : undefined)}. Choose the price.
            </span>
          </p>
          <div className="choice-list">
            {finishedLine.map((offer) => (
              <button className="btn" type="button" key={offer.key} onClick={() => chooseSeed(offer)}>
                {offer.label}
                <span className="tiny">{formatAmerican(offer.price)}</span>
              </button>
            ))}
          </div>
        </>
      )}
      {game && subject && stat && line != null && offers && lineNeedsSideChoice(offers, subject, stat, line) && (
        <>
          <p className="tiny pick-line">
            <SubjectMark subject={subject} />
            <span>
              {subject.label} · {STAT_LABELS[stat]} {formatChoiceLine(stat, line, lineSides(offers, subject, stat, line))}. Choose over or under.
            </span>
          </p>
          <div className="choice-list">
            {sideOffers.map((offer) => (
              <button className="btn" type="button" key={offer.key} onClick={() => chooseSeed(offer)}>
                {offer.side === 'under' ? 'Under' : 'Over'}
                <span className="tiny">{formatAmerican(offer.price)}</span>
              </button>
            ))}
          </div>
        </>
      )}
      {game && (
        <div className="row" style={{ marginTop: 12 }}>
          {subject && (
            <button
              className="btn"
              type="button"
              onClick={() => {
                if (line != null) {
                  setLine(null)
                  return
                }
                if (stat) {
                  setStat(null)
                  setOffers(null)
                  return
                }
                setSubject(null)
              }}
            >
              Back
            </button>
          )}
          <button
            className="btn"
            type="button"
            onClick={() => {
              setGame(null)
              onGame?.(null)
              setSubjects(null)
              setOffers(null)
              resetPick()
              setError(null)
            }}
          >
            Back to All Games
          </button>
        </div>
      )}
      {error && <p className="error">{error}</p>}
      <div className="row" style={{ marginTop: 12 }}>
        <button className="btn" type="button" onClick={onType}>
          Type the pick instead
        </button>
        <button className="btn" type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </section>
  )
}
