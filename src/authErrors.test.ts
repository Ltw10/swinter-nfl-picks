import { describe, expect, it } from 'vitest'
import { friendlyAuthError } from './authErrors'

describe('friendly auth errors', () => {
  it('explains a bad password without the raw Supabase wording', () => {
    expect(friendlyAuthError({ code: 'invalid_credentials', message: 'Invalid login credentials' }, 'sign-in')).toBe(
      'That email or password is not right. Try again, or use Forgot password.',
    )
  })

  it('tells a new player to create an account when forgot password finds no user', () => {
    expect(friendlyAuthError({ message: 'Signups not allowed for otp' }, 'forgot-send')).toBe(
      'No account uses that email yet. Create an account first.',
    )
  })

  it('points an existing email at sign-in or forgot password', () => {
    expect(friendlyAuthError({ code: 'user_already_exists', message: 'User already registered' }, 'sign-up')).toBe(
      'That email already has an account. Sign in with your password, or use Forgot password.',
    )
  })

  it('asks for a new code when the emailed code is expired', () => {
    expect(friendlyAuthError({ code: 'otp_expired', message: 'Token has expired or is invalid' }, 'forgot-verify')).toBe(
      'That code is wrong or expired. Request a new one and try again.',
    )
  })

  it('asks the player to wait after too many code emails', () => {
    expect(friendlyAuthError({ message: 'For security purposes, you can only request this after 51 seconds.' }, 'forgot-send')).toBe(
      'Wait a minute before requesting another code.',
    )
  })
})
