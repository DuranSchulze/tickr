import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { drizzle } from 'drizzle-orm/pglite'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { accounts, sessions, users, verifications } from '#/db/schema'
import { changeSignInEmail } from '../change-sign-in-email.server'

vi.mock('#/db', () => ({
  db: {
    execute: (query: Parameters<typeof db.execute>[0]) => db.execute(query),
  },
}))

const postgres = new PGlite()
const db = drizzle(postgres)
const baseURL = 'http://localhost:3000'
const password = 'Test-account-password1!'
const sendVerificationEmail = vi.fn()
const auth = betterAuth({
  baseURL,
  secret: 'change-email-integration-test-secret-value',
  database: drizzleAdapter(db, {
    provider: 'pg',
    schema: {
      user: users,
      account: accounts,
      session: sessions,
      verification: verifications,
    },
  }),
  advanced: {
    database: { generateId: () => crypto.randomUUID().slice(0, 24) },
  },
  emailAndPassword: { enabled: true },
  emailVerification: { sendVerificationEmail },
  plugins: [changeSignInEmail()],
})

beforeAll(async () => {
  const migration = readFileSync(
    new URL(
      '../../../../drizzle/0000_fancy_golden_guardian.sql',
      import.meta.url,
    ),
    'utf8',
  )
  await postgres.exec(migration)
})

afterAll(() => postgres.close())

function post(path: string, body: object, cookie?: string) {
  return auth.handler(
    new Request(`${baseURL}/api/auth/${path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: baseURL,
        ...(cookie && { cookie }),
      },
      body: JSON.stringify(body),
    }),
  )
}

it('changes the email on the same account without sending mail or carrying over verification', async () => {
  const originalEmail = 'original@example.com'
  const newEmail = 'updated@example.com'
  const signup = await post('sign-up/email', {
    email: originalEmail,
    password,
    name: 'Test user',
  })
  expect(signup.status).toBe(200)
  const cookie = signup.headers.getSetCookie()[0].split(';')[0]
  const { user } = await signup.json()
  expect(
    (
      await post('sign-up/email', {
        email: 'taken@example.com',
        password,
        name: 'Other user',
      })
    ).status,
  ).toBe(200)
  await postgres.query('update users set email_verified = true where id = $1', [
    user.id,
  ])
  await db.insert(verifications).values({
    id: 'reset',
    identifier: 'reset-password:old-token',
    value: user.id,
    expiresAt: new Date(Date.now() + 60_000),
  })

  const change = (email: string, currentPassword: string, session?: string) =>
    post('change-sign-in-email', { newEmail: email, currentPassword }, session)

  expect((await change(newEmail, password)).status).toBe(401)
  expect((await change(newEmail, 'wrong password', cookie)).status).toBe(400)
  expect(
    (await change(originalEmail.toUpperCase(), password, cookie)).status,
  ).toBe(400)
  expect((await change('taken@example.com', password, cookie)).status).toBe(409)
  expect((await db.select().from(verifications)).map(({ id }) => id)).toContain(
    'reset',
  )

  const changed = await change(` ${newEmail.toUpperCase()} `, password, cookie)
  expect(changed.status).toBe(200)
  expect(await changed.json()).toEqual({ email: newEmail })
  expect(sendVerificationEmail).not.toHaveBeenCalled()
  expect(await db.select().from(verifications)).toHaveLength(0)
  expect(
    await auth.api.getSession({ headers: new Headers({ cookie }) }),
  ).toMatchObject({
    user: { id: user.id, email: newEmail, emailVerified: false },
  })
  expect(
    (await post('sign-in/email', { email: originalEmail, password })).status,
  ).toBe(401)
  const signIn = await post('sign-in/email', { email: newEmail, password })
  expect(signIn.status).toBe(200)
  expect(await signIn.json()).toMatchObject({
    user: { id: user.id, email: newEmail },
  })
})
