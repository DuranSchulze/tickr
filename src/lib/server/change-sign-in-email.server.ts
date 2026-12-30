import type { BetterAuthPlugin } from 'better-auth'
import {
  APIError,
  createAuthEndpoint,
  sensitiveSessionMiddleware,
} from 'better-auth/api'
import { sql } from 'drizzle-orm'
import { z } from 'zod'
import { db } from '#/db'
import { users, verifications } from '#/db/schema'
import { isBlockedDomain } from '#/lib/auth-validation'

export function changeSignInEmail() {
  return {
    id: 'change-sign-in-email',
    endpoints: {
      changeSignInEmail: createAuthEndpoint(
        '/change-sign-in-email',
        {
          method: 'POST',
          use: [sensitiveSessionMiddleware],
          body: z.object({
            newEmail: z.string().trim().toLowerCase().pipe(z.email().max(255)),
            currentPassword: z.string().min(1).max(128),
          }),
        },
        async ({ body, context, json }) => {
          const { user } = context.session
          const { newEmail, currentPassword } = body
          const accounts = await context.internalAdapter.findAccounts(user.id)
          const hash = accounts.find(
            (a) => a.providerId === 'credential',
          )?.password
          if (
            !hash ||
            !(await context.password.verify({
              hash,
              password: currentPassword,
            }))
          ) {
            throw new APIError('BAD_REQUEST', {
              message: 'Your current password is incorrect.',
            })
          }

          if (newEmail === user.email.toLowerCase()) {
            throw new APIError('BAD_REQUEST', {
              message:
                'Enter an email address different from your current one.',
            })
          }
          if (isBlockedDomain(newEmail)) {
            throw new APIError('BAD_REQUEST', {
              message: 'Enter an email address from an allowed domain.',
            })
          }

          const unavailable = () =>
            new APIError('CONFLICT', {
              message:
                'This email address could not be used. Try another address or reload your profile.',
            })
          try {
            // Reset links sent to the previous address are tied to the user ID.
            // Remove them in the same statement as the address change.
            const { rows } = await db.execute<{ email: string }>(sql`
              with changed_user as (
                update ${users}
                set email = ${newEmail}, email_verified = false, updated_at = now()
                where id = ${user.id} and email = ${user.email}
                  and not exists (
                    select 1 from ${users} where lower(email) = ${newEmail}
                  )
                returning id, email
              ), cleared_reset_links as (
                delete from ${verifications}
                using changed_user
                where ${verifications.value} = changed_user.id
                  and ${verifications.identifier} like 'reset-password:%'
              )
              select email from changed_user
            `)
            const changed = rows[0]
            if (!changed) throw unavailable()
            return json({ email: changed.email })
          } catch (error) {
            // The unique constraint also covers two accounts racing for an address.
            const cause = error instanceof Error ? error.cause : undefined
            if (
              cause &&
              typeof cause === 'object' &&
              'code' in cause &&
              cause.code === '23505'
            ) {
              throw unavailable()
            }
            throw error
          }
        },
      ),
    },
  } satisfies BetterAuthPlugin
}
