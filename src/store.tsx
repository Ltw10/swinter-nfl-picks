import { createContext, useContext, useEffect, useReducer, useRef, useState, type Dispatch, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { AuthScreen } from './AuthScreen'
import { clearPasswordRequirement, passwordRequiredFor } from './authPassword'
import { claimSession, deleteLegActuals, deleteOrphanLegActuals, deleteOwnPick, loadPool, saveOwnPick, savePool } from './db'
import { SetPasswordScreen } from './SetPasswordScreen'
import { DEFAULT_SETTINGS } from './domain/importSpreadsheet'
import { reduce } from './domain/reduce'
import type { Action, Pick, Player, PoolState } from './domain/types'
import { supabase } from './supabase'

const EMPTY: PoolState = {
  settings: DEFAULT_SETTINGS,
  players: [],
  weeks: [],
  picks: [],
  ledger: [],
  snapshots: [],
}

interface StoreValue {
  state: PoolState
  dispatch: Dispatch<Action>
  actor: Player
  signOut: () => void
  reload: () => Promise<PoolState>
  statsRevision: number
  accountEmail: string | null
  saveError: string | null
}

const StoreContext = createContext<StoreValue | null>(null)

function sameLeg(before: Pick | undefined, after: Pick | undefined): boolean {
  if (!before || !after) return false
  return (
    before.description === after.description &&
    before.statKey === after.statKey &&
    before.subjectName === after.subjectName &&
    before.team === after.team &&
    before.espnAthleteId === after.espnAthleteId &&
    before.line === after.line &&
    before.side === after.side
  )
}

function messageOf(err: unknown): string {
  if (err instanceof Error && err.message) return err.message
  if (err && typeof err === 'object' && 'message' in err && typeof err.message === 'string') return err.message
  return 'Could not link this account.'
}

export function PoolProvider({ children }: { children: ReactNode }) {
  const [state, baseDispatch] = useReducer(reduce, EMPTY)
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [status, setStatus] = useState<'booting' | 'signed-out' | 'unlinked' | 'ready'>('booting')
  const [sessionPlayerId, setSessionPlayerId] = useState<string | null>(null)
  const [gateError, setGateError] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [passwordGate, setPasswordGate] = useState(0)
  const [statsRevision, setStatsRevision] = useState(0)
  const stateRef = useRef(state)
  const sessionPlayerRef = useRef<Player | null>(null)
  const tail = useRef(Promise.resolve())
  const connectedFor = useRef<string | null>(null)
  stateRef.current = state

  useEffect(() => {
    let active = true
    supabase.auth.getSession().then(({ data }) => {
      if (active) setSession(data.session)
    })
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      if (active) setSession(next)
    })
    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [])

  async function connect(code: string | null) {
    setGateError(null)
    setStatus('booting')
    try {
      const playerId = await claimSession(code)
      if (!playerId) {
        setStatus('unlinked')
        if (code) setGateError('That code did not link this account.')
        return
      }
      const loaded = await loadPool()
      baseDispatch({ type: 'replace', state: loaded })
      stateRef.current = loaded
      const me = loaded.players.find((player) => player.id === playerId) ?? null
      sessionPlayerRef.current = me
      setSessionPlayerId(playerId)
      setStatus('ready')
    } catch (err) {
      setGateError(messageOf(err))
      setStatus('unlinked')
    }
  }

  useEffect(() => {
    if (session === undefined) return
    if (!session) {
      connectedFor.current = null
      setStatus('signed-out')
      setSessionPlayerId(null)
      sessionPlayerRef.current = null
      return
    }
    if (connectedFor.current === session.user.id) return
    connectedFor.current = session.user.id
    void connect(null)
  }, [session])

  const actor = state.players.find((player) => player.id === sessionPlayerId) ?? null
  sessionPlayerRef.current = actor

  const dispatch: Dispatch<Action> = (action) => {
    const prev = stateRef.current
    const next = reduce(prev, action)
    if (next === prev) return
    baseDispatch({ type: 'replace', state: next })
    stateRef.current = next
    const me = sessionPlayerRef.current
    setSaveError(null)
    tail.current = tail.current.then(async () => {
      try {
        if (!me) throw new Error('Sign in again before saving.')
        if (me.isCommissioner) {
          await savePool(next)
          if (action.type === 'save-pick') {
            const before = prev.picks.find((item) => item.weekId === action.pick.weekId && item.playerId === action.pick.playerId)
            const after = next.picks.find((item) => item.weekId === action.pick.weekId && item.playerId === action.pick.playerId)
            if (before && after && !sameLeg(before, after)) await deleteLegActuals([after.id])
          }
          if (action.type === 'clear-pick') await deleteOrphanLegActuals()
          return
        }
        if (action.type === 'clear-pick') {
          const pick = prev.picks.find((item) => item.weekId === action.weekId && item.playerId === action.playerId)
          if (!pick) throw new Error('The pick was not cleared.')
          await deleteOwnPick(pick.id)
          await deleteLegActuals([pick.id])
          return
        }
        if (action.type !== 'save-pick') throw new Error('A commissioner has to do that.')
        const pick = next.picks.find((item) => item.weekId === action.pick.weekId && item.playerId === action.pick.playerId)
        if (!pick) throw new Error('The pick was not saved.')
        await saveOwnPick(pick)
        const before = prev.picks.find((item) => item.id === pick.id)
        if (before && !sameLeg(before, pick)) await deleteLegActuals([pick.id])
      } catch (err) {
        try {
          const fresh = await loadPool()
          baseDispatch({ type: 'replace', state: fresh })
          stateRef.current = fresh
        } catch {
          baseDispatch({ type: 'replace', state: prev })
          stateRef.current = prev
        }
        setSaveError(err instanceof Error ? err.message : 'Save failed.')
      }
    })
  }

  const signOut = () => {
    clearPasswordRequirement()
    void supabase.auth.signOut()
  }

  async function reload() {
    const loaded = await loadPool()
    baseDispatch({ type: 'replace', state: loaded })
    stateRef.current = loaded
    setStatsRevision((value) => value + 1)
    return loaded
  }

  if (session && passwordRequiredFor(session.user.id)) {
    return (
      <SetPasswordScreen
        key={passwordGate}
        email={session.user.email ?? null}
        onSaved={() => setPasswordGate((value) => value + 1)}
        onSignOut={signOut}
      />
    )
  }

  if (status !== 'ready' || !actor) {
    return (
      <AuthScreen
        mode={status === 'ready' ? 'booting' : status}
        email={session?.user.email ?? null}
        error={gateError}
        onClaim={connect}
        onSignOut={signOut}
      />
    )
  }

  const value: StoreValue = {
    state,
    dispatch,
    actor,
    signOut,
    reload,
    statsRevision,
    accountEmail: session?.user.email ?? null,
    saveError,
  }

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export function usePool(): StoreValue {
  const value = useContext(StoreContext)
  if (!value) throw new Error('usePool must be used inside PoolProvider')
  return value
}
