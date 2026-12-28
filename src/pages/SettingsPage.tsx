import { useState } from 'react'
import { friendlyAuthError } from '../authErrors'
import { saveRefreshedStats } from '../db'
import { supabase } from '../supabase'
import { centsToDollarInput, dollarsToCents, formatUsd, potCents } from '../domain/money'
import { collectRefreshedStats } from '../domain/refreshStats'
import { isCommissioner } from '../domain/rules'
import type { Settings } from '../domain/types'
import { usePool } from '../store'

function dollars(cents: number): string {
  return centsToDollarInput(cents)
}

export function SettingsPage() {
  const { state, dispatch, actor, reload } = usePool()
  const commissioner = isCommissioner(state, actor.id)
  const [seasonName, setSeasonName] = useState(state.settings.seasonName)
  const [buyIn, setBuyIn] = useState(dollars(state.settings.buyInCents))
  const [missFee, setMissFee] = useState(dollars(state.settings.missFeeCents))
  const [weeklyStake, setWeeklyStake] = useState(String(state.settings.weeklyStakeBps / 100))
  const [mondayStake, setMondayStake] = useState(String(state.settings.mondayStakeBps / 100))
  const [oddsFloor, setOddsFloor] = useState(String(state.settings.oddsFloor))
  const [mondayThreshold, setMondayThreshold] = useState(String(state.settings.mondayThresholdBps / 100))
  const [fanduelState, setFanduelState] = useState(state.settings.fanduelState.toUpperCase())
  const [pot, setPot] = useState(dollars(potCents(state.ledger)))
  const [potNote, setPotNote] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const [specialLabel, setSpecialLabel] = useState('')
  const [specialDate, setSpecialDate] = useState('')
  const [specialStake, setSpecialStake] = useState(String(state.settings.mondayStakeBps / 100))
  const [refreshing, setRefreshing] = useState(false)
  const [nextPassword, setNextPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [savingPassword, setSavingPassword] = useState(false)

  function saveRules() {
    const buyInCents = dollarsToCents(buyIn)
    const missFeeCents = dollarsToCents(missFee)
    const weekly = Number(weeklyStake)
    const monday = Number(mondayStake)
    const floor = Number(oddsFloor)
    const threshold = Number(mondayThreshold)
    if (buyInCents == null || missFeeCents == null || buyInCents < 0 || missFeeCents < 0) {
      setMessage('Buy-in and miss fee need to be dollar amounts.')
      return
    }
    if (![weekly, monday, threshold].every((value) => Number.isFinite(value) && value >= 0 && value <= 100) || !Number.isFinite(floor)) {
      setMessage('Stakes and the Monday cutoff are percents from 0 to 100. The odds floor is an American price.')
      return
    }
    const settings: Settings = {
      seasonName: seasonName.trim() || state.settings.seasonName,
      buyInCents,
      missFeeCents,
      weeklyStakeBps: Math.round(weekly * 100),
      mondayStakeBps: Math.round(monday * 100),
      oddsFloor: floor,
      mondayThresholdBps: Math.round(threshold * 100),
      fanduelState: fanduelState.trim().toLowerCase(),
    }
    dispatch({ type: 'save-settings', actorId: actor.id, settings })
    setMessage('Rules saved. Open weeks use them. Settled weeks keep the numbers they were closed with.')
  }

  function savePot() {
    const amount = dollarsToCents(pot)
    if (amount == null) {
      setMessage('Enter the pot in dollars.')
      return
    }
    if (!potNote.trim()) {
      setMessage('Add a note so the pot change is explained later.')
      return
    }
    dispatch({ type: 'set-pot', actorId: actor.id, at: new Date().toISOString(), amountCents: amount, note: potNote.trim() })
    setPotNote('')
    setMessage('Pot updated.')
  }

  async function savePassword(event: React.FormEvent) {
    event.preventDefault()
    if (nextPassword.length < 8) {
      setMessage('Use a password of at least 8 characters.')
      return
    }
    if (nextPassword !== confirmPassword) {
      setMessage('The two passwords do not match.')
      return
    }
    setSavingPassword(true)
    const { error } = await supabase.auth.updateUser({ password: nextPassword })
    setSavingPassword(false)
    if (error) {
      setMessage(friendlyAuthError(error, 'set-password'))
      return
    }
    setNextPassword('')
    setConfirmPassword('')
    setMessage('Password saved. Use it the next time you sign in.')
  }

  return (
    <>
      <h1>Settings</h1>
      {!commissioner && <p className="note">You are viewing the rules. Only an admin can edit them.</p>}

      <section className="card">
        <h2>Rules</h2>
        <div className="fields">
          <label className="field">
            Season name
            <input value={seasonName} disabled={!commissioner} onChange={(event) => setSeasonName(event.target.value)} />
          </label>
          <label className="field">
            Buy-in ($)
            <input value={buyIn} disabled={!commissioner} onChange={(event) => setBuyIn(event.target.value)} />
          </label>
          <label className="field">
            Miss fee ($)
            <input value={missFee} disabled={!commissioner} onChange={(event) => setMissFee(event.target.value)} />
          </label>
          <label className="field">
            Weekly stake (%)
            <input value={weeklyStake} disabled={!commissioner} onChange={(event) => setWeeklyStake(event.target.value)} />
          </label>
          <label className="field">
            Monday stake (%)
            <input value={mondayStake} disabled={!commissioner} onChange={(event) => setMondayStake(event.target.value)} />
          </label>
          <label className="field">
            Odds floor
            <input value={oddsFloor} disabled={!commissioner} onChange={(event) => setOddsFloor(event.target.value)} />
          </label>
          <label className="field">
            Monday opens at or below (% of roster who hit)
            <input value={mondayThreshold} disabled={!commissioner} onChange={(event) => setMondayThreshold(event.target.value)} />
          </label>
          <label className="field">
            FanDuel state
            <input value={fanduelState} disabled={!commissioner} placeholder="KY" maxLength={2} onChange={(event) => setFanduelState(event.target.value.toUpperCase())} />
          </label>
        </div>
        {commissioner && (
          <button className="btn primary" type="button" onClick={saveRules} style={{ marginTop: 12 }}>
            Save rules
          </button>
        )}
      </section>

      <section className="card">
        <h2>Password</h2>
        <p className="tiny">Save a password for this signed-in account. The next sign-in will use it.</p>
        <form className="fields" onSubmit={(event) => void savePassword(event)}>
          <label className="field">
            New password
            <input
              type="password"
              autoComplete="new-password"
              value={nextPassword}
              onChange={(event) => setNextPassword(event.target.value)}
              required
            />
          </label>
          <label className="field">
            Confirm password
            <input
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              required
            />
          </label>
          <button className="btn" type="submit" disabled={savingPassword}>
            {savingPassword ? 'Saving…' : 'Save password'}
          </button>
        </form>
      </section>

      {commissioner && (
        <section className="card">
          <h2>Pot</h2>
          <p className="tiny">Current balance {formatUsd(potCents(state.ledger))}. Setting a new amount writes the difference as an adjustment.</p>
          <div className="fields">
            <label className="field">
              Pot ($)
              <input value={pot} onChange={(event) => setPot(event.target.value)} />
            </label>
            <label className="field">
              Note
              <input value={potNote} onChange={(event) => setPotNote(event.target.value)} placeholder="Why the pot changed" />
            </label>
          </div>
          <button className="btn" type="button" onClick={savePot} style={{ marginTop: 12 }}>
            Set pot
          </button>
        </section>
      )}

      {commissioner && (
        <section className="card">
          <h2>Stats</h2>
          <p className="tiny">Refresh reloads the pool and pulls this season’s player yards and each graded leg’s actual from ESPN. Week pages show an actual only after a commissioner grades that week from ESPN. The Stats page uses the saved copy, and the pot chart uses the parlay odds saved on each week.</p>
          <button
            className="btn"
            type="button"
            disabled={refreshing}
            onClick={() => {
              setRefreshing(true)
              setMessage('Refreshing stats…')
              void (async () => {
                try {
                  const fresh = await reload()
                  const collected = await collectRefreshedStats(fresh, setMessage)
                  await saveRefreshedStats(collected.seasonYear, collected.seasonRows, collected.actualRows)
                  await reload()
                  const missed = collected.missedWeeks.length > 0 ? ` ESPN did not return ${collected.missedWeeks.join(', ')}.` : ''
                  setMessage(`Saved season stats for ${collected.seasonRows.length} players and box scores for ${collected.actualRows.length} legs.${missed}`)
                } catch (error) {
                  const detail = error instanceof Error ? error.message : error && typeof error === 'object' && 'message' in error ? String(error.message) : ''
                  setMessage(detail || 'Stats did not refresh.')
                } finally {
                  setRefreshing(false)
                }
              })()
            }}
          >
            {refreshing ? 'Refreshing…' : 'Refresh stats'}
          </button>
        </section>
      )}

      {commissioner && (
        <section className="card">
          <h2>Extra slate</h2>
          <p className="tiny">Use this for a Thursday slate or any bet that is not the automatic Monday. If the whole group chooses, it counts as a regular week. If only a subset picks, it is a special. The date places the column on the board, and later weeks stake from the pot after the weeks before them.</p>
          <form
            className="row end"
            onSubmit={(event) => {
              event.preventDefault()
              const stake = Number(specialStake)
              if (!specialLabel.trim()) {
                setMessage('Name the extra slate.')
                return
              }
              if (!/^\d{4}-\d{2}-\d{2}$/.test(specialDate)) {
                setMessage('Pick the date of the extra slate.')
                return
              }
              if (!Number.isFinite(stake) || stake < 0 || stake > 100) {
                setMessage('The extra slate stake is a percent of the pot from 0 to 100.')
                return
              }
              dispatch({
                type: 'open-special',
                actorId: actor.id,
                label: specialLabel,
                parentWeekId: null,
                eligiblePlayerIds: null,
                espnWeek: null,
                slateDate: specialDate,
                stakeBps: Math.round(stake * 100),
              })
              setSpecialLabel('')
              setSpecialDate('')
              setMessage(`${specialLabel.trim()} is open.`)
            }}
          >
            <label className="field">
              Name
              <input value={specialLabel} onChange={(event) => setSpecialLabel(event.target.value)} placeholder="TNF special" required />
            </label>
            <label className="field">
              Date
              <input type="date" value={specialDate} onChange={(event) => setSpecialDate(event.target.value)} required />
            </label>
            <label className="field">
              Stake (% of pot)
              <input value={specialStake} onChange={(event) => setSpecialStake(event.target.value)} inputMode="decimal" required />
            </label>
            <button className="btn" type="submit">
              Open slate
            </button>
          </form>
        </section>
      )}

      {message && <p className="note">{message}</p>}
    </>
  )
}
