import {
  PASSWORD_RULES,
  allPasswordRulesPass,
  isBlockedDomain,
} from '#/lib/auth-validation'

export type AuthFormMode = 'signin' | 'signup'

export type AuthFormErrors = {
  name: string
  email: string
  password: string
  confirmPassword: string
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Validate the sign-in / sign-up form. An empty string means the field is fine. */
export function validateAuthForm(input: {
  mode: AuthFormMode
  name: string
  email: string
  password: string
  confirmPassword: string
}): AuthFormErrors {
  const errors: AuthFormErrors = {
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
  }
  const email = input.email.trim()

  if (!email) errors.email = 'Enter your email address.'
  else if (!EMAIL_PATTERN.test(email))
    errors.email = 'Enter a valid email address, like name@company.com.'

  if (input.mode === 'signin') {
    if (!input.password) errors.password = 'Enter your password.'
    return errors
  }

  if (input.name.trim().length < 2)
    errors.name = 'Name must be at least 2 characters.'

  if (!errors.email && isBlockedDomain(email))
    errors.email =
      'Please use your company or work email. Personal email providers are not permitted.'

  if (!input.password) {
    errors.password = 'Enter a password.'
  } else if (input.password.length > 128) {
    errors.password = 'Password must be 128 characters or fewer.'
  } else if (!allPasswordRulesPass(input.password)) {
    const missing = PASSWORD_RULES.filter((r) => !r.test(input.password)).map(
      // Lowercase only the leading word so "(A–Z)" keeps its meaning.
      (r) => r.label.charAt(0).toLowerCase() + r.label.slice(1),
    )
    errors.password = `Password still needs: ${missing.join(', ')}.`
  }

  if (!input.confirmPassword)
    errors.confirmPassword = 'Please confirm your password.'
  else if (input.confirmPassword !== input.password)
    errors.confirmPassword = 'Passwords do not match.'

  return errors
}

export type AuthErrorTarget = {
  /** Which field the message belongs under; `form` shows it above the button. */
  field: 'email' | 'password' | 'form'
  message: string
}

/** Turn a Better Auth client error into a message the user can act on. */
export function describeAuthError(
  mode: AuthFormMode,
  error: { code?: string; message?: string; status?: number },
): AuthErrorTarget {
  const code = error.code ?? ''
  const message = error.message ?? ''

  if (error.status === 429 || code === 'TOO_MANY_REQUESTS') {
    return {
      field: 'form',
      message: 'Too many attempts. Please wait a minute and try again.',
    }
  }
  if (code.startsWith('USER_ALREADY_EXISTS')) {
    return {
      field: 'email',
      message:
        'An account with this email already exists. Sign in instead, or use “Forgot password?” to reset it.',
    }
  }
  if (code === 'INVALID_EMAIL') {
    return { field: 'email', message: 'Enter a valid email address.' }
  }
  if (code === 'INVALID_EMAIL_OR_PASSWORD') {
    return { field: 'form', message: 'Incorrect email or password.' }
  }
  if (code === 'EMAIL_NOT_VERIFIED') {
    return {
      field: 'form',
      message:
        'Please verify your email first. Check your inbox for the verification link.',
    }
  }
  if (code.startsWith('PASSWORD_TOO') || /password/i.test(message)) {
    return {
      field: 'password',
      message:
        message ||
        'Password must be 8–128 characters and include uppercase, lowercase, a number, and a special character.',
    }
  }
  if (code === 'FAILED_TO_CREATE_USER') {
    return {
      field: 'form',
      message:
        'We could not create your account with this email. Use your work email, or contact your admin.',
    }
  }

  return {
    field: 'form',
    message:
      message ||
      (mode === 'signup'
        ? 'Could not create your account. Please try again.'
        : 'Sign in failed. Please try again.'),
  }
}
