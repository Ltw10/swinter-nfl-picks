const KEY = 'swinter-must-set-password'
const PENDING = 'pending'

type PasswordStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

function store(): PasswordStorage | null {
  try {
    return localStorage
  } catch {
    return null
  }
}

export function beginCodeSignIn(storage: PasswordStorage | null = store()) {
  storage?.setItem(KEY, PENDING)
}

export function requirePasswordAfterCode(userId: string, storage: PasswordStorage | null = store()) {
  storage?.setItem(KEY, userId)
}

export function clearPasswordRequirement(storage: PasswordStorage | null = store()) {
  storage?.removeItem(KEY)
}

export function passwordRequiredFor(userId: string | null | undefined, storage: PasswordStorage | null = store()): boolean {
  if (!userId || !storage) return false
  const value = storage.getItem(KEY)
  return value === PENDING || value === userId
}

export function passwordProblem(password: string, confirm: string): string | null {
  if (password.length < 8) return 'Use a password of at least 8 characters.'
  if (password !== confirm) return 'The two passwords do not match.'
  return null
}
