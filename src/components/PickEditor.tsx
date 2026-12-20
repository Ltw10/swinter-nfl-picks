import { useEffect, useState } from 'react'
import { athleteIdFor, knownLeg, teamAbbreviation } from '../domain/knownAthletes'
import { lookupEspnPlayer, teamMentioned } from '../domain/marks'
import type { OddsGame, PickSeed } from '../domain/oddsOffers'
import { formatResult, STAT_LABELS, type LegResult, type Side, type StatKey, type Week } from '../domain/types'
import { formatAmerican, parseAmerican } from '../domain/odds'
import { canPlayerPick, isCommissioner, pickBlockReason, pickFor } from '../domain/rules'
import { usePool } from '../store'
import { Mark } from './Mark'

const RESULTS: LegResult[] = ['pending', 'hit', 'miss', 'push', 'void']

export function PickEditor({
  week,
  playerId,
  seed,
  game,
  onDone,
  onBack,
}: {
  week: Week
  playerId: string
  seed?: PickSeed | null
  game?: OddsGame | null
  onDone?: () => void
  onBack?: () => void
}) {
  const { state, dispatch, actor } = usePool()
  const existing = pickFor(state, week.id, playerId)
  const known = knownLeg(existing?.description ?? '')
  const [description, setDescription] = useState(seed?.description ?? (existing?.description === 'No pick' ? '' : existing?.description ?? ''))
  const [odds, setOdds] = useState(seed ? formatAmerican(seed.americanOdds) : existing?.americanOdds != null ? formatAmerican(existing.americanOdds) : '')
  const [subjectName, setSubjectName] = useState(seed?.subjectName ?? existing?.subjectName ?? known?.subjectName ?? '')
  const [team, setTeam] = useState(seed?.team ?? existing?.team ?? known?.team ?? '')
  const [statKey, setStatKey] = useState<StatKey | ''>(seed?.statKey ?? existing?.statKey ?? known?.statKey ?? '')
  const [line, setLine] = useState(
    seed ? (seed.line == null ? '' : String(seed.line)) : existing?.line != null ? String(existing.line) : known?.line != null ? String(known.line) : '',
  )
  const [side, setSide] = useState<Side>(seed?.side ?? existing?.side ?? known?.side ?? 'over')
  const [fanduelMarketId, setFanduelMarketId] = useState(seed?.fanduelMarketId ?? existing?.fanduelMarketId ?? null)
  const [fanduelSelectionId, setFanduelSelectionId] = useState(seed?.fanduelSelectionId ?? existing?.fanduelSelectionId ?? null)
  const [result, setResult] = useState<LegResult>(existing?.result ?? 'pending')
  const [error, setError] = useState<string | null>(null)
  const player = state.players.find((item) => item.id === playerId)
  const commissioner = isCommissioner(state, actor.id)
  const canGrade = commissioner && !onBack
  const [lookedUpId, setLookedUpId] = useState<string | null>(null)
  const espnAthleteId = seed?.espnAthleteId || (athleteIdFor(description, subjectName, existing ?? null, team) ?? lookedUpId)
  const gameTeams = game ? [teamAbbreviation(game.awayTeam), teamAbbreviation(game.homeTeam)].filter((item): item is string => Boolean(item)) : null

  useEffect(() => {
    if (team.trim() || !subjectName.trim()) return
    if (statKey === 'moneyline' || statKey === 'spread' || statKey === 'total') return
    const mentioned = teamMentioned(subjectName)
    if (mentioned) {
      setTeam(mentioned)
      return
    }
    const controller = new AbortController()
    lookupEspnPlayer(subjectName, gameTeams, controller.signal)
      .then((found) => {
        if (!found) return
        if (found.team) setTeam(found.team)
        setLookedUpId(found.id)
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
      })
    return () => controller.abort()
  }, [team, subjectName, statKey, gameTeams?.join(',')])

  function diverge() {
    if (!seed) return
    setFanduelMarketId(null)
    setFanduelSelectionId(null)
  }

  function save() {
    const americanOdds = odds.trim() ? parseAmerican(odds) : null
    if (odds.trim() && americanOdds == null) {
      setError('Enter American odds, like -150 or +120.')
      return
    }
    const block = pickBlockReason(state, actor.id, week, playerId, americanOdds)
    if (block) {
      setError(block)
      return
    }
    if (!description.trim()) {
      setError('Write the pick the way it should read on the board.')
      return
    }
    const teamMarket = statKey === 'moneyline' || statKey === 'spread'
    const gameTotal = statKey === 'total'
    const wantsLine = statKey === 'spread' || (Boolean(statKey) && statKey !== 'anytime_td' && statKey !== 'moneyline')
    const parsedLine = line.trim() ? Number(line) : null
    if (wantsLine && line.trim() && !Number.isFinite(parsedLine)) {
      setError('The line has to be a number.')
      return
    }
    const savedSide: Side | null =
      statKey === 'anytime_td' ? 'yes' : statKey === 'moneyline' || statKey === 'spread' || !statKey ? null : side === 'under' ? 'under' : 'over'
    dispatch({
      type: 'save-pick',
      actorId: actor.id,
      at: new Date().toISOString(),
      pick: {
        weekId: week.id,
        playerId,
        description,
        americanOdds,
        statKey: statKey || null,
        subjectName: teamMarket ? null : subjectName,
        team: gameTotal ? null : team,
        espnAthleteId: teamMarket || gameTotal ? null : espnAthleteId,
        line: wantsLine ? parsedLine : null,
        side: savedSide,
        fanduelMarketId,
        fanduelSelectionId,
        result: canGrade ? result : existing?.result ?? 'pending',
        resultNote: existing?.resultNote ?? null,
      },
    })
    setError(null)
    onDone?.()
  }

  function clear() {
    if (!existing) return
    const block = canPlayerPick(state, actor.id, week, playerId)
    if (block) {
      setError(block)
      return
    }
    if (!window.confirm('Clear this leg?')) return
    dispatch({ type: 'clear-pick', actorId: actor.id, weekId: week.id, playerId })
    setError(null)
    onDone?.()
  }

  return (
    <form
      className="card"
      onSubmit={(event) => {
        event.preventDefault()
        save()
      }}
    >
      <h2>
        {existing ? 'Edit' : 'Submit'} {player?.name ?? 'pick'}
        <span className="tiny"> {week.label}</span>
      </h2>
      {(description || subjectName || team) && (
        <p className="pick-line">
          <Mark
            kind={statKey === 'moneyline' || statKey === 'spread' ? 'team' : statKey === 'total' ? 'total' : 'player'}
            name={statKey === 'moneyline' || statKey === 'spread' || statKey === 'total' ? null : subjectName}
            team={team}
            athleteId={statKey === 'moneyline' || statKey === 'spread' || statKey === 'total' ? null : espnAthleteId}
            game={statKey === 'total' ? subjectName : null}
          />
          <span>{description || subjectName || 'Pick'}</span>
        </p>
      )}
      <div className="fields">
        <label className="field">
          Pick
          <input
            value={description}
            onChange={(event) => {
              diverge()
              setDescription(event.target.value)
            }}
            placeholder="Puka Nacua 70+ Receiving Yards Over"
          />
        </label>
        <label className="field">
          American odds
          <input
            value={odds}
            onChange={(event) => {
              diverge()
              setOdds(event.target.value)
            }}
            placeholder="-150"
            inputMode="text"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
          />
        </label>
      </div>
      {canGrade && (
        <div className="fields" style={{ marginTop: 12 }}>
          <label className="field">
            Result
            <select value={result} onChange={(event) => setResult(event.target.value as LegResult)}>
              {RESULTS.map((value) => (
                <option key={value} value={value}>
                  {formatResult(value)}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      <details open={Boolean(seed)}>
        <summary>Stat for ESPN grading</summary>
        <div className="fields" style={{ marginTop: 12 }}>
          {statKey === 'total' ? (
            <label className="field">
              Game
              <input
                value={subjectName}
                onChange={(event) => {
                  diverge()
                  setSubjectName(event.target.value)
                }}
                placeholder="Buffalo Bills at Kansas City Chiefs"
              />
            </label>
          ) : statKey !== 'moneyline' && statKey !== 'spread' ? (
            <label className="field">
              Player name
              <input
                value={subjectName}
                onChange={(event) => {
                  diverge()
                  setSubjectName(event.target.value)
                }}
                placeholder="Puka Nacua"
              />
            </label>
          ) : null}
          {statKey !== 'total' && (
            <label className="field">
              Team
              <input
                value={team}
                onChange={(event) => {
                  diverge()
                  setTeam(event.target.value)
                }}
                placeholder="LAR"
              />
            </label>
          )}
          {espnAthleteId && statKey !== 'moneyline' && statKey !== 'spread' && statKey !== 'total' && (
            <p className="tiny">ESPN player id {espnAthleteId}</p>
          )}
          <label className="field">
            Stat
            <select
              value={statKey}
              onChange={(event) => {
                diverge()
                setStatKey(event.target.value as StatKey | '')
              }}
            >
              <option value="">None</option>
              {Object.entries(STAT_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {(statKey === 'spread' || (statKey && statKey !== 'anytime_td' && statKey !== 'moneyline')) && (
            <label className="field">
              Line
              <input
                value={line}
                onChange={(event) => {
                  diverge()
                  setLine(event.target.value)
                }}
                placeholder={statKey === 'spread' ? '-1.5' : '59.5'}
                inputMode="decimal"
              />
            </label>
          )}
          {statKey && statKey !== 'anytime_td' && statKey !== 'moneyline' && statKey !== 'spread' && (
            <label className="field">
              Side
              <select
                value={side === 'under' ? 'under' : 'over'}
                onChange={(event) => {
                  diverge()
                  setSide(event.target.value as Side)
                }}
              >
                <option value="over">Over</option>
                <option value="under">Under</option>
              </select>
            </label>
          )}
        </div>
      </details>
      {error && <p className="error">{error}</p>}
      <div className="row" style={{ marginTop: 12 }}>
        {onBack && (
          <button className="btn" type="button" onClick={onBack}>
            Back
          </button>
        )}
        <button className="btn primary" type="submit">
          Save leg
        </button>
        {existing && (
          <button className="btn danger" type="button" onClick={clear}>
            Clear leg
          </button>
        )}
        {onDone && (
          <button className="btn" type="button" onClick={onDone}>
            Cancel
          </button>
        )}
      </div>
    </form>
  )
}
