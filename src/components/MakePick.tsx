import { useEffect, useState } from 'react'
import {
  formatChoiceLine,
  gameHasStarted,
  lineNeedsSideChoice,
  lineSides,
  gameLabel,
  gamesThroughSundayNight,
  linesForSelection,
  offersForSelection,
  pickSubjects,
  searchSubjects,
  seedFromOffer,
  selectionNeedsLine,
  selectionNeedsSide,
  statsForSubject,
  type OddsGame,
  type OddsOffer,
  type PickSeed,
  type PickSubject,
} from '../domain/oddsOffers'
import { formatAmerican } from '../domain/odds'
import { loadOddsGame, loadOddsGames } from '../oddsClient'
import { STAT_LABELS, type StatKey } from '../domain/types'
import { teamAbbreviation } from '../domain/knownAthletes'
import { Mark } from './Mark'

function linePrices(offers: OddsOffer[], subjectKey: string, stat: StatKey, line: number): string {
  const choices = offersForSelection(offers, subjectKey, stat, line)
  if (!selectionNeedsSide(stat)) return choices.map((offer) => formatAmerican(offer.price)).join(' · ')
  const over = choices.filter((offer) => offer.side === 'over').map((offer) => formatAmerican(offer.price))
  const under = choices.filter((offer) => offer.side === 'under').map((offer) => formatAmerican(offer.price))
  return [over.length ? `Over ${over.join(' / ')}` : '', under.length ? `Under ${under.join(' / ')}` : ''].filter(Boolean).join(' · ')
}

function anytimeTouchdownPrice(offers: OddsOffer[], subjectKey: string): string {
  return offersForSelection(offers, subjectKey, 'anytime_td', null)
    .map((offer) => formatAmerican(offer.price))
    .join(' · ')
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
  const [offers, setOffers] = useState<OddsOffer[] | null>(null)
  const [savedAt, setSavedAt] = useState<string | null>(null)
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
    setOffers(null)
    resetPick()
    setError(null)
    setBusy(true)
    loadOddsGame(next.id)
      .then((result) => {
        setOffers(result.offers)
        setSavedAt(result.fetchedAt)
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'FanDuel lines for that game could not be loaded.')
      })
      .finally(() => setBusy(false))
  }

  const subjects = offers ? pickSubjects(offers) : []
  const subjectMatches = searchSubjects(subjects, query)
  const stats = offers && subject ? statsForSubject(offers, subject.key) : []
  const lines = offers && subject && stat ? linesForSelection(offers, subject.key, stat) : []
  const sideOffers = offers && subject && stat && line != null ? offersForSelection(offers, subject.key, stat, line) : []

  function chooseStat(next: StatKey) {
    if (!offers || !subject) return
    setStat(next)
    setLine(null)
    if (selectionNeedsLine(next)) return
    const choices = offersForSelection(offers, subject.key, next, null)
    if (choices.length === 1) onChoose(seedFromOffer(choices[0]))
  }

  function chooseLine(next: number) {
    if (!offers || !subject || !stat) return
    if (lineNeedsSideChoice(offers, subject.key, stat, next)) {
      setLine(next)
      return
    }
    const choices = offersForSelection(offers, subject.key, stat, next)
    if (choices.length === 1) {
      onChoose(seedFromOffer(choices[0]))
      return
    }
    setLine(next)
  }

  const finishedWithoutLine = offers && subject && stat && !selectionNeedsLine(stat) ? offersForSelection(offers, subject.key, stat, null) : []
  const finishedLine =
    offers && subject && stat && line != null && !lineNeedsSideChoice(offers, subject.key, stat, line)
      ? offersForSelection(offers, subject.key, stat, line)
      : []

  return (
    <section className="card">
      <h2>
        Make pick <span className="tiny">{playerName}</span>
      </h2>
      {!game && (
        <>
          <p className="tiny">Choose the game. Lines already saved for that game are reused for the week.</p>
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
          <p className="tiny">
            {gameLabel(game)}. Search for a player or team.
            {savedAt ? ` Saved ${when(savedAt)}.` : ''}
          </p>
          <label className="field">
            Player or team
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Chase Brown" autoFocus />
          </label>
          {busy && <p className="note">Loading FanDuel lines…</p>}
          {offers && !busy && offers.length === 0 && <p className="note">FanDuel has no lines for that game yet.</p>}
          {query.trim() && !busy && subjectMatches.length === 0 && offers && offers.length > 0 && <p className="note">No player or team matches that search.</p>}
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
                {item === 'anytime_td' && offers && subject ? (
                  <span className="tiny">{anytimeTouchdownPrice(offers, subject.key)}</span>
                ) : null}
              </button>
            ))}
          </div>
        </>
      )}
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
              <button className="btn" type="button" key={offer.key} onClick={() => onChoose(seedFromOffer(offer))}>
                {offer.label}
                <span className="tiny">{formatAmerican(offer.price)}</span>
              </button>
            ))}
          </div>
        </>
      )}
      {game && subject && stat && selectionNeedsLine(stat) && line == null && (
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
                {formatChoiceLine(stat, item, offers && subject ? lineSides(offers, subject.key, stat, item) : undefined)}
                <span className="tiny">{offers && subject ? linePrices(offers, subject.key, stat, item) : ''}</span>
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
              {subject.label} · {STAT_LABELS[stat]} {formatChoiceLine(stat, line, offers && subject ? lineSides(offers, subject.key, stat, line) : undefined)}. Choose the price.
            </span>
          </p>
          <div className="choice-list">
            {finishedLine.map((offer) => (
              <button className="btn" type="button" key={offer.key} onClick={() => onChoose(seedFromOffer(offer))}>
                {offer.label}
                <span className="tiny">{formatAmerican(offer.price)}</span>
              </button>
            ))}
          </div>
        </>
      )}
      {game && subject && stat && line != null && offers && lineNeedsSideChoice(offers, subject.key, stat, line) && (
        <>
          <p className="tiny pick-line">
            <SubjectMark subject={subject} />
            <span>
              {subject.label} · {STAT_LABELS[stat]} {formatChoiceLine(stat, line, offers && subject ? lineSides(offers, subject.key, stat, line) : undefined)}. Choose over or under.
            </span>
          </p>
          <div className="choice-list">
            {sideOffers.map((offer) => (
              <button className="btn" type="button" key={offer.key} onClick={() => onChoose(seedFromOffer(offer))}>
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
