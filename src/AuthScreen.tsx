import { useState } from 'react'
import { AuthFrame } from './AuthFrame'
import { friendlyAuthError } from './authErrors'
import { beginCodeSignIn, clearPasswordRequirement, requirePasswordAfterCode } from './authPassword'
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
  const [password, setPassword] = useState('')
  const [otp, setOtp] = useState('')
  const [creating, setCreating] = useState(false)
  const [forgot, setForgot] = useState(false)
  const [codeSent, setCodeSent] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)
  const message = localError ?? error

  async function signIn(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setLocalError(null)
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: address.trim(),
      password,
    })
    setBusy(false)
    if (signInError) setLocalError(friendlyAuthError(signInError, 'sign-in'))
    else clearPasswordRequirement()
  }

  async function createAccount(event: React.FormEvent) {
    event.preventDefault()
    if (password.length < 8) {
      setLocalError('Use a password of at least 8 characters.')
      return
    }
    setBusy(true)
    setLocalError(null)
    const { data, error: signUpError } = await supabase.auth.signUp({
      email: address.trim(),
      password,
    })
    setBusy(false)
    if (signUpError) {
      setLocalError(friendlyAuthError(signUpError, 'sign-up'))
      return
    }
    clearPasswordRequirement()
    if (!data.session) {
      setConfirming(true)
      setLocalError('Check your email for a one-time code to finish creating the account. After that, sign in with the password.')
    }
  }

  async function confirmSignup(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setLocalError(null)
    const { error: verifyError } = await supabase.auth.verifyOtp({
      email: address.trim(),
      token: otp.trim(),
      type: 'signup',
    })
    setBusy(false)
    if (verifyError) setLocalError(friendlyAuthError(verifyError, 'confirm'))
    else clearPasswordRequirement()
  }

  async function sendCode(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setLocalError(null)
    const { error: sendError } = await supabase.auth.signInWithOtp({
      email: address.trim(),
      options: { shouldCreateUser: false },
    })
    setBusy(false)
    if (sendError) {
      setLocalError(friendlyAuthError(sendError, 'forgot-send'))
      return
    }
    setCodeSent(true)
  }

  async function verifyCode(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setLocalError(null)
    beginCodeSignIn()
    const { data, error: verifyError } = await supabase.auth.verifyOtp({
      email: address.trim(),
      token: otp.trim(),
      type: 'email',
    })
    setBusy(false)
    if (verifyError) {
      clearPasswordRequirement()
      setLocalError(friendlyAuthError(verifyError, 'forgot-verify'))
      return
    }
    if (data.user) requirePasswordAfterCode(data.user.id)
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

  const heading =
    mode === 'booting'
      ? 'Loading the pool'
      : confirming
        ? 'Confirm your account'
        : forgot
          ? 'Forgot password'
          : creating
            ? 'Create an account'
            : mode === 'unlinked'
              ? 'Link your account'
              : 'Sign in'

  const lede =
    mode === 'booting'
      ? 'Checking your sign-in…'
      : confirming
        ? 'Enter the one-time code from your email. After that, sign in with your password.'
        : forgot
          ? codeSent
            ? 'Enter the code from your email, then choose a new password.'
            : 'Use this only if you cannot sign in with your password. We will email a one-time code, then you will choose a new password.'
          : creating
            ? 'Use the email a commissioner saved on the roster. The password needs at least 8 characters.'
            : mode === 'unlinked'
              ? `Signed in as ${email}. Ask a commissioner to save this email on your player row, then sign in again.`
              : 'Use the email and password for your pool account.'

  return (
    <AuthFrame heading={heading} lede={lede}>
        {mode === 'signed-out' && confirming && (
          <form className="auth-form" onSubmit={confirmSignup}>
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
            <button className="btn primary" type="submit" disabled={busy}>
              Finish account
            </button>
          </form>
        )}
        {mode === 'signed-out' && !confirming && forgot && (
          <form className="auth-form" onSubmit={codeSent ? verifyCode : sendCode}>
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
            {codeSent && (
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
              {codeSent ? 'Continue' : 'Email me a code'}
            </button>
            <div className="auth-links">
              <button
                className="auth-link"
                type="button"
                onClick={() => {
                  setForgot(false)
                  setCodeSent(false)
                  setOtp('')
                  setLocalError(null)
                }}
              >
                Back to sign in
              </button>
            </div>
          </form>
        )}
        {mode === 'signed-out' && !confirming && !forgot && (
          <form className="auth-form" onSubmit={creating ? createAccount : signIn}>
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
            <label className="field">
              Password
              <input
                type="password"
                autoComplete={creating ? 'new-password' : 'current-password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                minLength={creating ? 8 : undefined}
                required
              />
            </label>
            <button className="btn primary" type="submit" disabled={busy}>
              {creating ? 'Create account' : 'Sign in'}
            </button>
            <div className="auth-links">
              <button
                className="auth-link"
                type="button"
                onClick={() => {
                  setCreating((value) => !value)
                  setLocalError(null)
                }}
              >
                {creating ? 'I already have a password' : 'Create an account'}
              </button>
              {!creating && (
                <button
                  className="auth-link"
                  type="button"
                  onClick={() => {
                    setForgot(true)
                    setCodeSent(false)
                    setOtp('')
                    setLocalError(null)
                  }}
                >
                  Forgot password
                </button>
              )}
            </div>
          </form>
        )}
        {mode === 'unlinked' && (
          <form className="auth-form" onSubmit={claim}>
            <label className="field">
              Setup code
              <input value={code} onChange={(event) => setCode(event.target.value)} autoComplete="off" />
            </label>
            <button className="btn primary" type="submit" disabled={busy || !code.trim()}>
              Link my account
            </button>
            <div className="auth-links">
              <button className="auth-link" type="button" onClick={onSignOut}>
                Sign out
              </button>
            </div>
          </form>
        )}
        {message && <p className="note">{message}</p>}
    </AuthFrame>
  )
}
