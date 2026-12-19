import { describe, expect, it } from 'vitest'
import {
  beginCodeSignIn,
  clearPasswordRequirement,
  passwordProblem,
  passwordRequiredFor,
  requirePasswordAfterCode,
} from './authPassword'

function memoryStorage() {
  const data = new Map<string, string>()
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value)
    },
    removeItem: (key: string) => {
      data.delete(key)
    },
  }
}

describe('password after an email code', () => {
  it('holds the gate from the moment the code is submitted until that account saves a password', () => {
    const storage = memoryStorage()
    expect(passwordRequiredFor('user-1', storage)).toBe(false)
    beginCodeSignIn(storage)
    expect(passwordRequiredFor('user-1', storage)).toBe(true)
    requirePasswordAfterCode('user-1', storage)
    expect(passwordRequiredFor('user-1', storage)).toBe(true)
    expect(passwordRequiredFor('user-2', storage)).toBe(false)
    clearPasswordRequirement(storage)
    expect(passwordRequiredFor('user-1', storage)).toBe(false)
  })

  it('rejects a short or mismatched password', () => {
    expect(passwordProblem('short', 'short')).toBe('Use a password of at least 8 characters.')
    expect(passwordProblem('longenough', 'different')).toBe('The two passwords do not match.')
    expect(passwordProblem('longenough', 'longenough')).toBeNull()
  })
})
