import { describe, expect, it } from 'vitest'
import { describeAuthError, validateAuthForm } from '../auth-form-errors'

const base = {
  name: 'Jane Doe',
  email: 'jane@company.com',
  password: 'Str0ng!pass',
  confirmPassword: 'Str0ng!pass',
}

describe('validateAuthForm', () => {
  it('accepts a valid sign-up', () => {
    expect(validateAuthForm({ mode: 'signup', ...base })).toEqual({
      name: '',
      email: '',
      password: '',
      confirmPassword: '',
    })
  })

  it('lists the password rules still missing', () => {
    const errors = validateAuthForm({
      mode: 'signup',
      ...base,
      password: 'weakpass',
      confirmPassword: 'weakpass',
    })
    expect(errors.password).toMatch(/uppercase/)
    expect(errors.password).toMatch(/number/)
    expect(errors.password).not.toMatch(/8 characters/)
  })

  it('reports every bad field at once', () => {
    const errors = validateAuthForm({
      mode: 'signup',
      name: 'J',
      email: 'not-an-email',
      password: '',
      confirmPassword: 'x',
    })
    expect(errors.name).not.toBe('')
    expect(errors.email).not.toBe('')
    expect(errors.password).toBe('Enter a password.')
    expect(errors.confirmPassword).toBe('Passwords do not match.')
  })

  it('only checks email and password presence on sign-in', () => {
    const errors = validateAuthForm({
      mode: 'signin',
      name: '',
      email: 'jane@company.com',
      password: 'weak',
      confirmPassword: '',
    })
    expect(errors).toEqual({
      name: '',
      email: '',
      password: '',
      confirmPassword: '',
    })
  })
})

describe('describeAuthError', () => {
  it('puts an existing account under the email field', () => {
    expect(
      describeAuthError('signup', {
        code: 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL',
        status: 422,
      }),
    ).toMatchObject({
      field: 'email',
      message: expect.stringMatching(/already exists/),
    })
  })

  it('shows wrong credentials on the form', () => {
    expect(
      describeAuthError('signin', {
        code: 'INVALID_EMAIL_OR_PASSWORD',
        status: 401,
      }),
    ).toEqual({ field: 'form', message: 'Incorrect email or password.' })
  })

  it('handles rate limiting', () => {
    expect(describeAuthError('signin', { status: 429 }).message).toMatch(
      /Too many attempts/,
    )
  })

  it('routes the server password rule to the password field', () => {
    expect(
      describeAuthError('signup', {
        status: 400,
        message: 'Password must be 8–128 characters and include uppercase',
      }).field,
    ).toBe('password')
  })
})
