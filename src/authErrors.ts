export type AuthErrorContext = 'sign-in' | 'sign-up' | 'confirm' | 'forgot-send' | 'forgot-verify' | 'set-password'

interface AuthLikeError {
  message?: string
  code?: string
}

function textOf(error: unknown): { message: string; code: string } {
  if (!error) return { message: '', code: '' }
  if (typeof error === 'string') return { message: error, code: '' }
  if (typeof error === 'object') {
    const value = error as AuthLikeError
    return {
      message: typeof value.message === 'string' ? value.message : '',
      code: typeof value.code === 'string' ? value.code : '',
    }
  }
  return { message: '', code: '' }
}

function includes(message: string, snippet: string): boolean {
  return message.toLowerCase().includes(snippet)
}

/** Turn a Supabase Auth error into wording a pool member can act on. */
export function friendlyAuthError(error: unknown, context: AuthErrorContext): string {
  const { message, code } = textOf(error)
  const raw = `${code} ${message}`.toLowerCase()

  if (code === 'invalid_credentials' || includes(message, 'invalid login credentials')) {
    return 'That email or password is not right. Try again, or use Forgot password.'
  }
  if (code === 'email_not_confirmed' || includes(message, 'email not confirmed')) {
    return 'Finish creating the account with the code from your email, then sign in with your password.'
  }
  if (
    code === 'user_already_exists' ||
    code === 'email_exists' ||
    includes(message, 'already registered') ||
    includes(message, 'already exists')
  ) {
    return 'That email already has an account. Sign in with your password, or use Forgot password.'
  }
  if (
    code === 'user_not_found' ||
    includes(message, 'signups not allowed for otp') ||
    includes(message, 'user not found')
  ) {
    return context === 'forgot-send' || context === 'forgot-verify'
      ? 'No account uses that email yet. Create an account first.'
      : 'That email or password is not right. Try again, or use Forgot password.'
  }
  if (code === 'otp_expired' || includes(message, 'token has expired') || includes(message, 'otp_expired') || includes(message, 'invalid otp')) {
    return 'That code is wrong or expired. Request a new one and try again.'
  }
  if (
    code === 'over_email_send_rate_limit' ||
    includes(message, 'only request this after') ||
    includes(message, 'email rate limit')
  ) {
    return 'Wait a minute before requesting another code.'
  }
  if (code === 'over_request_rate_limit' || includes(message, 'rate limit')) {
    return 'Too many tries. Wait a few minutes and try again.'
  }
  if (code === 'weak_password' || includes(message, 'password should be') || includes(message, 'weak password')) {
    return 'Use a password of at least 8 characters.'
  }
  if (code === 'same_password' || includes(message, 'should be different from the old password')) {
    return 'Choose a different password from the one already on the account.'
  }
  if (code === 'email_address_invalid' || includes(message, 'unable to validate email') || includes(message, 'invalid email')) {
    return 'Enter a valid email address.'
  }
  if (code === 'signup_disabled' || code === 'email_provider_disabled' || includes(message, 'signups not allowed')) {
    return 'New accounts are not open right now. Ask a commissioner.'
  }
  if (code === 'email_address_not_authorized' || includes(message, 'email address not authorized')) {
    return 'That email cannot receive a code from this app yet. Ask a commissioner.'
  }
  if (code === 'otp_disabled') {
    return 'Email codes are turned off right now. Sign in with your password, or ask a commissioner.'
  }
  if (includes(raw, 'failed to fetch') || includes(raw, 'network')) {
    return 'Could not reach the sign-in service. Check your connection and try again.'
  }
  if (code === 'validation_failed') {
    return 'Check the email and password and try again.'
  }

  if (context === 'sign-up') return 'The account could not be created. Check the email and password and try again.'
  if (context === 'confirm' || context === 'forgot-verify') return 'That code did not work. Request a new one and try again.'
  if (context === 'forgot-send') return 'The code could not be sent. Check the email and try again.'
  if (context === 'set-password') return 'The password could not be saved. Try again.'
  return 'Sign-in did not work. Try again, or use Forgot password.'
}
