import { createAuthClient } from 'better-auth/react'
import type { changeSignInEmail } from '#/lib/server/change-sign-in-email.server'

export const authClient = createAuthClient({
  baseURL: typeof window !== 'undefined' ? window.location.origin : undefined,
  plugins: [
    {
      id: 'change-sign-in-email',
      $InferServerPlugin: {} as ReturnType<typeof changeSignInEmail>,
      atomListeners: [
        {
          matcher: (path) => path === '/change-sign-in-email',
          signal: '$sessionSignal',
        },
      ],
    },
  ],
})
