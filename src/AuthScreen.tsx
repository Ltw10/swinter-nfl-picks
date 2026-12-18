import { useState } from 'react'
import { supabase } from './supabase'

export function AuthScreen({
  mode,
  email,
  error,
  onClaim,
  onSignOut,
}: {
  mode: 'booting' | 'signed-out' | 'unlinked'
  email: string | null
  error: string | null
  onClaim: (code: string) => Promise<void>
  onSignOut: () => void
}) {
  const [address, setAddress] = useState('')
  const [otp, setOtp] = useState('')
  const [sent, setSent] = useState(false)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)
  const message = localError ?? error

  async function send(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setLocalError(null)
    const { error: sendError } = await supabase.auth.signInWithOtp({
      email: address.trim(),
      options: { shouldCreateUser: true },
    })
    setBusy(false)
    if (sendError) {
      setLocalError(sendError.message)
      return
    }
    setSent(true)
  }

  async function verify(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setLocalError(null)
    const emailAddress = address.trim()
    const token = otp.trim()
    const typed = await supabase.auth.verifyOtp({ email: emailAddress, token, type: 'email' })
    if (typed.error) {
      const signup = await supabase.auth.verifyOtp({ email: emailAddress, token, type: 'signup' })
      if (signup.error) {
        setLocalError(typed.error.message)
        setBusy(false)
        return
      }
    }
    setBusy(false)
  }

  async function claim(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setLocalError(null)
    try {
      await onClaim(code.trim())
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Could not link this account.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="page">
      <h1>Swinter pool</h1>
      {mode === 'booting' && <p className="lede">Loading the pool…</p>}
      {mode === 'signed-out' && (
        <>
          <p className="lede">Sign in with the six-digit code from your email. The first commissioner uses the setup code after that.</p>
          <form className="card stack" onSubmit={sent ? verify : send}>
            <label className="field">
              Email
              <input
                type="email"
                autoComplete="email"
                value={address}
                onChange={(event) => setAddress(event.target.value)}
                required
              />
            </label>
            {sent && (
              <label className="field">
                Code
                <input
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={otp}
                  onChange={(event) => setOtp(event.target.value)}
                  required
                />
              </label>
            )}
            <button className="btn primary" type="submit" disabled={busy}>
              {sent ? 'Sign in' : 'Email me a code'}
            </button>
            {sent && <p className="tiny">The code expires in an hour. Requesting another one waits a minute.</p>}
          </form>
        </>
      )}
      {mode === 'unlinked' && (
        <>
          <p className="lede">
            Signed in as {email}. This account is not on the roster yet. Enter the setup code to take the commissioner seat, or ask a commissioner to save your email on your player row and sign in again.
          </p>
          <form className="card stack" onSubmit={claim}>
            <label className="field">
              Setup code
              <input value={code} onChange={(event) => setCode(event.target.value)} autoComplete="off" required />
            </label>
            <div className="row">
              <button className="btn primary" type="submit" disabled={busy}>
                Link my account
              </button>
              <button className="btn" type="button" onClick={onSignOut}>
                Sign out
              </button>
            </div>
          </form>
        </>
      )}
      {message && <p className="note">{message}</p>}
    </main>
  )
}
