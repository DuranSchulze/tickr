import '@tanstack/react-start/server-only'
import type { ZodError, z } from 'zod'
import {
  ExternalApiError,
  authenticateApiKeyCredential,
  authenticateDeveloperCredentials,
  authenticateUserCredentials,
  externalApiErrorResponse,
  jsonResponse,
  requireExternalApiKey,
  resolveUserContext,
} from './external-api-auth.server'
import { developerSignInSchema } from './developer-accounts.shared'
import { registerTracklyUserAccount } from './external-api-user-auth.server'
import { recordAuthResult, reserveAuthAttempt } from '../auth-abuse.server'
import {
  clientsListQuerySchema,
  departmentsListQuerySchema,
  dtrIntegrationQuerySchema,
  externalApiLoginSchema,
  externalApiRegisterSchema,
  externalApiSignInSchema,
  listPayload,
  memberDayActivityQuerySchema,
  membersListQuerySchema,
  projectsListQuerySchema,
  tagsListQuerySchema,
  tasksListQuerySchema,
  timeEntriesQuerySchema,
  personalTimeEntriesQuerySchema,
  timeEntriesPayload,
} from './external-api.shared'
import type { ExternalApiContext } from './external-api-auth.server'
import type { ListQuery, MembersListQuery } from './external-api.shared'

function queryObject(request: Request): Record<string, string> {
  const url = new URL(request.url)
  return Object.fromEntries(url.searchParams.entries())
}

function validationError(error: ZodError): Response {
  return jsonResponse(
    {
      error: {
        code: 'invalid_query',
        message: error.issues[0]?.message ?? 'Invalid query parameters.',
      },
    },
    { status: 400 },
  )
}

function invalidBodyResponse(): Response {
  return jsonResponse(
    {
      error: {
        code: 'invalid_body',
        message: 'Request body must be valid JSON.',
      },
    },
    { status: 400 },
  )
}

/**
 * 429 for a reserved-but-denied attempt. `Retry-After` is the only signal a
 * client needs; the body stays generic so it cannot be used to enumerate
 * accounts.
 */
function rateLimitedResponse(retryAfterSeconds: number): Response {
  return jsonResponse(
    {
      error: {
        code: 'rate_limited',
        message: 'Too many authentication attempts. Please try again later.',
      },
    },
    {
      status: 429,
      headers: { 'Retry-After': String(Math.max(1, retryAfterSeconds)) },
    },
  )
}

/**
 * Translates a Better Auth `APIError` from account creation into the public
 * API's error envelope. Duplicate emails map to 409 so integrations can react
 * without parsing a message string.
 */
function registrationErrorResponse(error: unknown): Response {
  if (typeof error === 'object' && error !== null) {
    const status =
      'statusCode' in error
        ? (error as { statusCode?: unknown }).statusCode
        : undefined
    const body =
      'body' in error
        ? (error as { body?: { code?: string; message?: string } }).body
        : undefined

    if (
      body?.code === 'USER_ALREADY_EXISTS' ||
      body?.code === 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL'
    ) {
      return jsonResponse(
        {
          error: {
            code: 'email_in_use',
            message: 'An account with this email already exists.',
          },
        },
        { status: 409 },
      )
    }

    if (status === 400 || status === 422) {
      return jsonResponse(
        {
          error: {
            code: 'invalid_registration',
            message:
              body?.message ??
              'Could not create the account with the provided details.',
          },
        },
        { status: 400 },
      )
    }
  }

  console.error('[external-api] Registration failed', error)
  return jsonResponse(
    {
      error: {
        code: 'internal_error',
        message: 'The account could not be created.',
      },
    },
    { status: 500 },
  )
}

type ListResult<TData> = { data: TData[]; total: number }

async function handleList<TQuery extends ListQuery, TData>(
  request: Request,
  schema: z.ZodType<TQuery>,
  load: (workspaceId: string, query: TQuery) => Promise<ListResult<TData>>,
): Promise<Response> {
  try {
    const context = await requireExternalApiKey(request)
    const parsed = schema.safeParse(queryObject(request))
    if (!parsed.success) return validationError(parsed.error)
    const result = await load(context.workspaceId, parsed.data)
    return jsonResponse(listPayload(result.data, parsed.data, result.total))
  } catch (error) {
    return externalApiErrorResponse(error)
  }
}

async function issueTokenResponse(
  context: ExternalApiContext,
  claims: {
    keyId?: string
    developerId?: string
    permissionLevel?: 'OWNER' | 'ADMIN'
    user?: { id: string; name: string; email: string }
  },
  status = 200,
) {
  const { signApiKeyJwt, signDeveloperJwt, signUserJwt } =
    await import('./external-api-jwt.server')
  const { token, expiresInSeconds, expiresAt } = claims.user
    ? await signUserJwt({
        userId: claims.user.id,
        workspaceId: context.workspaceId,
      })
    : claims.developerId
      ? await signDeveloperJwt({
          developerId: claims.developerId,
          workspaceId: context.workspaceId,
          permissionLevel: claims.permissionLevel ?? 'OWNER',
        })
      : await signApiKeyJwt({
          keyId: claims.keyId ?? '',
          workspaceId: context.workspaceId,
        })

  return jsonResponse(
    {
      data: {
        token,
        tokenType: 'Bearer',
        expiresInSeconds,
        expiresAt: expiresAt.toISOString(),
        ...(claims.developerId
          ? { permissionLevel: claims.permissionLevel ?? 'OWNER' }
          : {}),
        ...(claims.user ? { user: claims.user } : {}),
        workspace: {
          id: context.workspace.id,
          name: context.workspace.name,
          slug: context.workspace.slug,
        },
      },
    },
    { status },
  )
}

async function readJsonBody(request: Request): Promise<unknown | null> {
  try {
    return await request.json()
  } catch {
    return null
  }
}

export async function handleSignInRequest(request: Request): Promise<Response> {
  const body = await readJsonBody(request)
  if (body == null) return invalidBodyResponse()

  const parsed = externalApiSignInSchema.safeParse(body)
  if (!parsed.success) return validationError(parsed.error)

  try {
    const context = await authenticateApiKeyCredential(
      parsed.data.apiKey,
      request,
    )
    if (!context.keyId) {
      return jsonResponse(
        { error: { code: 'invalid_api_key', message: 'Invalid API key.' } },
        { status: 401 },
      )
    }
    return await issueTokenResponse(context, { keyId: context.keyId })
  } catch (error) {
    return externalApiErrorResponse(error)
  }
}

/**
 * Signs a Trackly account in with its email + password and issues a
 * workspace-scoped bearer JWT usable on every protected /api/v1 endpoint.
 */
export async function handleLoginRequest(request: Request): Promise<Response> {
  const body = await readJsonBody(request)
  if (body == null) return invalidBodyResponse()

  const parsed = externalApiLoginSchema.safeParse(body)
  if (!parsed.success) return validationError(parsed.error)

  const attempt = await reserveAuthAttempt({
    operation: 'login',
    email: parsed.data.email,
    request,
  })
  if (!attempt.admitted) return rateLimitedResponse(attempt.retryAfterSeconds)

  try {
    const { context, user } = await authenticateUserCredentials(
      parsed.data.email,
      parsed.data.password,
    )
    await recordAuthResult(attempt, 'success')
    return await issueTokenResponse(context, { user })
  } catch (error) {
    await recordAuthResult(attempt, 'failure')
    return externalApiErrorResponse(error)
  }
}

/**
 * Creates a Trackly account using the same credentials the web sign-up form
 * accepts, then issues a token when the new account already belongs to a
 * workspace (e.g. it was invited by email). Accounts without workspace access
 * are returned with `token: null` so the caller can onboard them first.
 */
export async function handleRegisterRequest(
  request: Request,
): Promise<Response> {
  const body = await readJsonBody(request)
  if (body == null) return invalidBodyResponse()

  const parsed = externalApiRegisterSchema.safeParse(body)
  if (!parsed.success) return validationError(parsed.error)

  const attempt = await reserveAuthAttempt({
    operation: 'register',
    email: parsed.data.email,
    request,
  })
  if (!attempt.admitted) return rateLimitedResponse(attempt.retryAfterSeconds)

  let user: { id: string; name: string; email: string }
  try {
    user = await registerTracklyUserAccount({
      name: parsed.data.name,
      email: parsed.data.email,
      password: parsed.data.password,
      headers: request.headers,
    })
  } catch (error) {
    await recordAuthResult(attempt, 'failure')
    return registrationErrorResponse(error)
  }

  await recordAuthResult(attempt, 'success')

  const context = await resolveUserContext(user.id, user.email)
  if (!context) {
    return jsonResponse(
      { data: { user, token: null, workspace: null } },
      { status: 201 },
    )
  }
  return issueTokenResponse(context, { user }, 201)
}

export async function handleDeveloperSignInRequest(
  request: Request,
): Promise<Response> {
  const body = await readJsonBody(request)
  if (body == null) {
    return jsonResponse(
      {
        error: {
          code: 'invalid_body',
          message: 'Request body must be valid JSON.',
        },
      },
      { status: 400 },
    )
  }

  const parsed = developerSignInSchema.safeParse(body)
  if (!parsed.success) return validationError(parsed.error)

  const attempt = await reserveAuthAttempt({
    operation: 'developer_login',
    email: parsed.data.email,
    request,
  })
  if (!attempt.admitted) return rateLimitedResponse(attempt.retryAfterSeconds)

  try {
    const context = await authenticateDeveloperCredentials(
      parsed.data.email,
      parsed.data.password,
    )
    if (!context.developerId || !context.permissionLevel) {
      await recordAuthResult(attempt, 'failure')
      return jsonResponse(
        {
          error: {
            code: 'invalid_credentials',
            message: 'Invalid credentials.',
          },
        },
        { status: 401 },
      )
    }
    await recordAuthResult(attempt, 'success')
    return await issueTokenResponse(context, {
      developerId: context.developerId,
      permissionLevel: context.permissionLevel,
    })
  } catch (error) {
    await recordAuthResult(attempt, 'failure')
    return externalApiErrorResponse(error)
  }
}

export async function handleWorkspaceRequest(
  request: Request,
): Promise<Response> {
  try {
    const context = await requireExternalApiKey(request)
    const { getExternalWorkspace } = await import('./external-api-data.server')
    const workspace = await getExternalWorkspace(context.workspaceId)
    if (!workspace) {
      return jsonResponse(
        {
          error: {
            code: 'not_found',
            message: 'Workspace not found.',
          },
        },
        { status: 404 },
      )
    }
    return jsonResponse({ data: workspace })
  } catch (error) {
    return externalApiErrorResponse(error)
  }
}

export function handleMembersRequest(request: Request): Promise<Response> {
  return handleList<MembersListQuery, unknown>(
    request,
    membersListQuerySchema,
    async (workspaceId, query) => {
      const { listExternalMembers } = await import('./external-api-data.server')
      return listExternalMembers(workspaceId, query)
    },
  )
}

export function handleClientsRequest(request: Request): Promise<Response> {
  return handleList(
    request,
    clientsListQuerySchema,
    async (workspaceId, query) => {
      const { listExternalClients } = await import('./external-api-data.server')
      return listExternalClients(workspaceId, query)
    },
  )
}

export function handleProjectsRequest(request: Request): Promise<Response> {
  return handleList(
    request,
    projectsListQuerySchema,
    async (workspaceId, query) => {
      const { listExternalProjects } =
        await import('./external-api-data.server')
      return listExternalProjects(workspaceId, query)
    },
  )
}

export function handleTasksRequest(request: Request): Promise<Response> {
  return handleList(
    request,
    tasksListQuerySchema,
    async (workspaceId, query) => {
      const { listExternalTasks } = await import('./external-api-data.server')
      return listExternalTasks(workspaceId, query)
    },
  )
}

export function handleTagsRequest(request: Request): Promise<Response> {
  return handleList(
    request,
    tagsListQuerySchema,
    async (workspaceId, query) => {
      const { listExternalTags } = await import('./external-api-data.server')
      return listExternalTags(workspaceId, query)
    },
  )
}

export function handleDepartmentsRequest(request: Request): Promise<Response> {
  return handleList(
    request,
    departmentsListQuerySchema,
    async (workspaceId, query) => {
      const { listExternalDepartments } =
        await import('./external-api-data.server')
      return listExternalDepartments(workspaceId, query)
    },
  )
}

export async function handleTimeEntriesRequest(
  request: Request,
): Promise<Response> {
  try {
    const context = await requireExternalApiKey(request)
    const input = queryObject(request)
    if (context.userId !== null) {
      if ('cursor' in input) {
        throw new ExternalApiError(
          400,
          'invalid_query',
          'cursor is not available for user JWTs. Use page and limit.',
        )
      }
      const parsed = personalTimeEntriesQuerySchema.safeParse(input)
      if (!parsed.success) return validationError(parsed.error)
      if (parsed.data.userId && parsed.data.userId !== context.userId) {
        throw new ExternalApiError(
          403,
          'user_scope_denied',
          'Only your own time entries are accessible.',
        )
      }
      const { listPersonalTimeEntries } =
        await import('./personal-time-entries.server')
      const generatedAt = new Date()
      const result = await listPersonalTimeEntries(
        context.userId,
        parsed.data,
        generatedAt,
      )
      return jsonResponse({
        ...listPayload(result.data, parsed.data, result.total),
        summaries: result.summaries,
        generatedAt: generatedAt.toISOString(),
      })
    }
    if (['userId', 'workspaceId', 'date'].some((key) => key in input)) {
      throw new ExternalApiError(
        400,
        'invalid_query',
        'userId, workspaceId, and date require a user JWT.',
      )
    }
    if ('cursor' in input && 'page' in input) {
      throw new ExternalApiError(
        400,
        'invalid_query',
        'Use cursor or page, not both.',
      )
    }
    const parsed = timeEntriesQuerySchema.safeParse(input)
    if (!parsed.success) return validationError(parsed.error)
    const { listExternalTimeEntries } =
      await import('./external-api-data.server')
    const result = await listExternalTimeEntries(
      context.workspaceId,
      parsed.data,
    )
    return jsonResponse(timeEntriesPayload(result, parsed.data))
  } catch (error) {
    return externalApiErrorResponse(error)
  }
}

export async function handleDtrIntegrationRequest(
  request: Request,
): Promise<Response> {
  try {
    const context = await requireExternalApiKey(request)
    const parsed = dtrIntegrationQuerySchema.safeParse(queryObject(request))
    if (!parsed.success) return validationError(parsed.error)

    const { getExternalDtrIntegration } =
      await import('./external-api-data.server')
    const dtr = await getExternalDtrIntegration(
      context.workspaceId,
      context.workspace.timezone,
      parsed.data,
    )

    if (!dtr) {
      return jsonResponse(
        {
          error: {
            code: 'member_not_found',
            message: 'No workspace member matched the provided user.',
          },
        },
        { status: 404 },
      )
    }

    return jsonResponse({ data: dtr })
  } catch (error) {
    return externalApiErrorResponse(error)
  }
}

export async function handleMemberDayActivityRequest(
  request: Request,
): Promise<Response> {
  try {
    const context = await requireExternalApiKey(request)
    const parsed = memberDayActivityQuerySchema.safeParse(queryObject(request))
    if (!parsed.success) return validationError(parsed.error)

    const { getExternalMemberDayActivity } =
      await import('./external-api-data.server')
    const activity = await getExternalMemberDayActivity(
      context.workspaceId,
      context.workspace.timezone,
      parsed.data,
    )

    if (!activity) {
      return jsonResponse(
        {
          error: {
            code: 'member_not_found',
            message: 'No workspace member matched the provided user.',
          },
        },
        { status: 404 },
      )
    }

    return jsonResponse({ data: activity })
  } catch (error) {
    return externalApiErrorResponse(error)
  }
}
