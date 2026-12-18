import { useState } from 'react'
import { athleteIdFor, knownLeg } from '../domain/knownAthletes'
import { formatResult, STAT_LABELS, type LegResult, type Side, type StatKey, type Week } from '../domain/types'
import { formatAmerican, parseAmerican } from '../domain/odds'
import { isCommissioner, pickBlockReason, pickFor } from '../domain/rules'
import { usePool } from '../store'

const RESULTS: LegResult[] = ['pending', 'hit', 'miss', 'push', 'void']

export function PickEditor({ week, playerId, onDone }: { week: Week; playerId: string; onDone?: () => void }) {
  const { state, dispatch, actor } = usePool()
  const existing = pickFor(state, week.id, playerId)
  const known = knownLeg(existing?.description ?? '')
  const [description, setDescription] = useState(existing?.description === 'No pick' ? '' : existing?.description ?? '')
  const [odds, setOdds] = useState(existing?.americanOdds != null ? formatAmerican(existing.americanOdds) : '')
  const [subjectName, setSubjectName] = useState(existing?.subjectName || known?.subjectName || '')
  const [team, setTeam] = useState(existing?.team || known?.team || '')
  const [statKey, setStatKey] = useState<StatKey | ''>(existing?.statKey || known?.statKey || '')
  const [line, setLine] = useState(
    existing?.line != null ? String(existing.line) : known?.line != null ? String(known.line) : '',
  )
  const [side, setSide] = useState<Side>(existing?.side || known?.side || 'over')
  const [result, setResult] = useState<LegResult>(existing?.result ?? 'pending')
  const [resultNote, setResultNote] = useState(existing?.resultNote ?? '')
  const [error, setError] = useState<string | null>(null)
  const player = state.players.find((item) => item.id === playerId)
  const commissioner = isCommissioner(state, actor.id)
  const espnAthleteId = athleteIdFor(description, subjectName, existing ?? null)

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
        fanduelMarketId: existing?.fanduelMarketId ?? null,
        fanduelSelectionId: existing?.fanduelSelectionId ?? null,
        result: commissioner ? result : existing?.result ?? 'pending',
        resultNote: commissioner ? resultNote.trim() || null : existing?.resultNote ?? null,
      },
    })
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
      <div className="fields">
        <label className="field">
          Pick
          <input value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Puka Nacua 70+ Receiving Yards Over" />
        </label>
        <label className="field">
          American odds
          <input value={odds} onChange={(event) => setOdds(event.target.value)} placeholder="-150" inputMode="numeric" />
        </label>
      </div>
      {commissioner && (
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
          <label className="field">
            Result note
            <input value={resultNote} onChange={(event) => setResultNote(event.target.value)} placeholder="Optional" />
          </label>
        </div>
      )}
      <details>
        <summary>Stat for ESPN grading</summary>
        <div className="fields" style={{ marginTop: 12 }}>
          {statKey === 'total' ? (
            <label className="field">
              Game
              <input value={subjectName} onChange={(event) => setSubjectName(event.target.value)} placeholder="Buffalo Bills at Kansas City Chiefs" />
            </label>
          ) : statKey !== 'moneyline' && statKey !== 'spread' ? (
            <label className="field">
              Player name
              <input value={subjectName} onChange={(event) => setSubjectName(event.target.value)} placeholder="Puka Nacua" />
            </label>
          ) : null}
          {statKey !== 'total' && (
            <label className="field">
              Team
              <input value={team} onChange={(event) => setTeam(event.target.value)} placeholder="LAR" />
            </label>
          )}
          {espnAthleteId && statKey !== 'moneyline' && statKey !== 'spread' && statKey !== 'total' && (
            <p className="tiny">ESPN player id {espnAthleteId}</p>
          )}
          <label className="field">
            Stat
            <select value={statKey} onChange={(event) => setStatKey(event.target.value as StatKey | '')}>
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
              <input value={line} onChange={(event) => setLine(event.target.value)} placeholder={statKey === 'spread' ? '-1.5' : '59.5'} inputMode="decimal" />
            </label>
          )}
          {statKey && statKey !== 'anytime_td' && statKey !== 'moneyline' && statKey !== 'spread' && (
            <label className="field">
              Side
              <select value={side === 'under' ? 'under' : 'over'} onChange={(event) => setSide(event.target.value as Side)}>
                <option value="over">Over</option>
                <option value="under">Under</option>
              </select>
            </label>
          )}
        </div>
      </details>
      {error && <p className="error">{error}</p>}
      <div className="row" style={{ marginTop: 12 }}>
        <button className="btn primary" type="submit">
          Save leg
        </button>
        {onDone && (
          <button className="btn" type="button" onClick={onDone}>
            Cancel
          </button>
        )}
      </div>
    </form>
  )
}
