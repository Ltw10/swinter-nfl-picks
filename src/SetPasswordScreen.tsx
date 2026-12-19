import { useState } from 'react'
import { AuthFrame } from './AuthFrame'
import { clearPasswordRequirement, passwordProblem } from './authPassword'
import { supabase } from './supabase'

export function SetPasswordScreen({
  email,
  onSaved,
  onSignOut,
}: {
  email: string | null
  onSaved: () => void
  onSignOut: () => void
}) {
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save(event: React.FormEvent) {
    event.preventDefault()
    const problem = passwordProblem(password, confirm)
    if (problem) {
      setError(problem)
      return
    }
    setBusy(true)
    setError(null)
    const { error: saveError } = await supabase.auth.updateUser({ password })
    setBusy(false)
    if (saveError) {
      setError(saveError.message)
      return
    }
    clearPasswordRequirement()
    onSaved()
  }

  return (
    <AuthFrame
      heading="Set a password"
      lede={
        email
          ? `You signed in as ${email} with an email code. Choose a password so the next sign-in does not need a code.`
          : 'You signed in with an email code. Choose a password so the next sign-in does not need a code.'
      }
    >
      <form className="auth-form" onSubmit={(event) => void save(event)}>
        <label className="field">
          New password
          <input
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            minLength={8}
            required
          />
        </label>
        <label className="field">
          Confirm password
          <input
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            minLength={8}
            required
          />
        </label>
        <button className="btn primary" type="submit" disabled={busy}>
          {busy ? 'Saving…' : 'Save password'}
        </button>
        <div className="auth-links">
          <button className="auth-link" type="button" onClick={onSignOut}>
            Sign out
          </button>
        </div>
      </form>
      {error && <p className="note">{error}</p>}
    </AuthFrame>
  )
}
