import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import {
  OTHER_WORKSPACE_ID,
  TEST_JWT_SECRET,
  WORKSPACE_ID,
  apiRequest,
  createMigratedPglite,
  createTestDb,
  seedWorkspaces,
} from './fixtures/external-api-pg'

/**
 * TIM-27: every documented /api/v1 filter, run through the real handler,
 * authentication, and SQL against the real migrations. The other workspace
 * holds rows that match the same filters, so a leak fails these tests too.
 */
const database = vi.hoisted(() => ({ db: undefined as unknown }))
vi.mock('@tanstack/react-start/server-only', () => ({}))
vi.mock('#/db', () => ({
  get db() {
    return database.db
  },
}))
// Pulls in the Better Auth server, which these read endpoints never use.
vi.mock('../integrations/external-api-user-auth.server', () => ({
  registerTracklyUserAccount: vi.fn(),
  resolveTracklyWorkspaceMembership: vi.fn(),
  verifyTracklyUserCredentials: vi.fn(),
}))

const routes = await import('../integrations/external-api-routes.server')
const { signUserJwt } = await import('../integrations/external-api-jwt.server')

const handlers = {
  members: routes.handleMembersRequest,
  clients: routes.handleClientsRequest,
  projects: routes.handleProjectsRequest,
  tasks: routes.handleTasksRequest,
  tags: routes.handleTagsRequest,
  departments: routes.handleDepartmentsRequest,
  'time-entries': routes.handleTimeEntriesRequest,
} as const
type Endpoint = keyof typeof handlers
type Item = Record<string, unknown> & { id: string }
type ListBody = {
  data: Item[]
  pagination: {
    page: number
    limit: number
    total: number
    totalPages: number
    hasMore: boolean
    nextCursor?: string | null
  }
}

let client: PGlite

async function list(
  endpoint: Endpoint,
  params: Record<string, string> = {},
  credential?: string,
): Promise<ListBody> {
  const response = await handlers[endpoint](
    apiRequest(endpoint, params, credential),
  )
  const body = await response.json()
  expect(response.status, JSON.stringify(body)).toBe(200)
  return body as ListBody
}
const ids = (body: ListBody) => body.data.map((item) => item.id)

beforeAll(async () => {
  vi.stubEnv('EXTERNAL_API_JWT_SECRET', TEST_JWT_SECRET)
  client = await createMigratedPglite()
  database.db = createTestDb(client)
  await seedWorkspaces(client)
  // created_at/updated_at climb with the row number: *_1 is the oldest.
  await client.exec(`
    insert into users (id, name, email) values
      ('u1', 'alice', 'alice@main.test'),
      ('u2', 'bob', 'bob@main.test'),
      ('u3', 'carol', 'carol-login@main.test'),
      ('u4', 'alice other', 'alice@other.test');
    insert into departments (id, workspace_id, name, created_at, updated_at) values
      ('dep_1', '${WORKSPACE_ID}', 'support', '2026-01-01Z', '2026-02-01Z'),
      ('dep_2', '${WORKSPACE_ID}', 'design', '2026-01-02Z', '2026-02-02Z'),
      ('dep_x', '${OTHER_WORKSPACE_ID}', 'support', '2026-01-01Z', '2026-02-02Z');
    insert into workspace_members
      (id, workspace_id, user_id, email, workspace_role_id, status, department_id, created_at, updated_at) values
      ('m_1', '${WORKSPACE_ID}', 'u1', 'alice@main.test', 'role_owner', 'ACTIVE', 'dep_1', '2026-01-01Z', '2026-02-01Z'),
      ('m_2', '${WORKSPACE_ID}', 'u2', 'bob@main.test', 'role_staff', 'ACTIVE', 'dep_2', '2026-01-02Z', '2026-02-02Z'),
      ('m_3', '${WORKSPACE_ID}', 'u3', 'zed@main.test', 'role_staff', 'DISABLED', 'dep_1', '2026-01-03Z', '2026-02-03Z'),
      ('m_x', '${OTHER_WORKSPACE_ID}', 'u4', 'alice@other.test', 'role_other', 'ACTIVE', 'dep_x', '2026-01-01Z', '2026-02-03Z');
    insert into clients (id, workspace_id, name, client_status, created_at, updated_at) values
      ('c_1', '${WORKSPACE_ID}', 'globex', 'ACTIVE', '2026-01-01Z', '2026-02-01Z'),
      ('c_2', '${WORKSPACE_ID}', 'acme', 'INACTIVE', '2026-01-02Z', '2026-02-02Z'),
      ('c_3', '${WORKSPACE_ID}', 'initech', 'SUSPENDED', '2026-01-03Z', '2026-02-03Z'),
      ('c_x', '${OTHER_WORKSPACE_ID}', 'acme', 'INACTIVE', '2026-01-01Z', '2026-02-03Z');
    insert into projects (id, workspace_id, client_id, name, archived, created_at, updated_at) values
      ('p_1', '${WORKSPACE_ID}', 'c_1', 'website', false, '2026-01-01Z', '2026-02-01Z'),
      ('p_2', '${WORKSPACE_ID}', 'c_2', 'mobile app', false, '2026-01-02Z', '2026-02-02Z'),
      ('p_3', '${WORKSPACE_ID}', 'c_1', 'audit', true, '2026-01-03Z', '2026-02-03Z'),
      ('p_x', '${OTHER_WORKSPACE_ID}', 'c_x', 'website', true, '2026-01-01Z', '2026-02-03Z');
    insert into project_tasks (id, workspace_id, project_id, name, archived, created_at, updated_at) values
      ('t_1', '${WORKSPACE_ID}', 'p_1', 'review', false, '2026-01-01Z', '2026-02-01Z'),
      ('t_2', '${WORKSPACE_ID}', 'p_2', 'build', false, '2026-01-02Z', '2026-02-02Z'),
      ('t_3', '${WORKSPACE_ID}', 'p_1', 'archive old pages', true, '2026-01-03Z', '2026-02-03Z'),
      ('t_x', '${OTHER_WORKSPACE_ID}', 'p_x', 'review', true, '2026-01-01Z', '2026-02-03Z');
    insert into tags (id, workspace_id, name, archived, created_at, updated_at) values
      ('g_1', '${WORKSPACE_ID}', 'urgent', false, '2026-01-01Z', '2026-02-01Z'),
      ('g_2', '${WORKSPACE_ID}', 'meeting', true, '2026-01-02Z', '2026-02-02Z'),
      ('g_x', '${OTHER_WORKSPACE_ID}', 'urgent', true, '2026-01-01Z', '2026-02-02Z');
    insert into time_entries
      (id, workspace_id, workspace_member_id, description, project_id, task_id, billable,
       started_at, ended_at, duration_seconds, created_at, updated_at) values
      ('e_1', '${WORKSPACE_ID}', 'm_1', 'Kickoff call', 'p_1', 't_1', true,
       '2026-03-01T00:00Z', '2026-03-01T01:00Z', 3600, '2026-03-05Z', '2026-04-01Z'),
      ('e_2', '${WORKSPACE_ID}', 'm_1', 'Build login', 'p_2', 't_2', false,
       '2026-03-02T00:00Z', '2026-03-02T00:30Z', 1800, '2026-03-04Z', '2026-04-02Z'),
      ('e_3', '${WORKSPACE_ID}', 'm_2', 'Review call', 'p_1', 't_1', true,
       '2026-03-03T00:00Z', '2026-03-03T02:00Z', 7200, '2026-03-03Z', '2026-04-03Z'),
      ('e_4', '${WORKSPACE_ID}', 'm_2', 'Running now', null, null, false,
       '2026-03-04T00:00Z', null, 0, '2026-03-04Z', '2026-04-04Z'),
      ('e_x', '${OTHER_WORKSPACE_ID}', 'm_x', 'Kickoff call', 'p_x', 't_x', true,
       '2026-03-02T00:00Z', '2026-03-02T01:00Z', 3600, '2026-03-04Z', '2026-04-04Z');
    insert into time_entry_tags values ('e_1', 'g_1'), ('e_3', 'g_1'), ('e_3', 'g_2');
  `)
}, 60_000)

afterAll(async () => {
  vi.unstubAllEnvs()
  await client.close()
})

const everything: Record<Endpoint, string[]> = {
  members: ['m_1', 'm_2', 'm_3'],
  clients: ['c_1', 'c_2', 'c_3'],
  projects: ['p_1', 'p_2', 'p_3'],
  tasks: ['t_1', 't_2', 't_3'],
  tags: ['g_1', 'g_2'],
  departments: ['dep_1', 'dep_2'],
  'time-entries': ['e_1', 'e_2', 'e_3', 'e_4'],
}
const endpoints = Object.keys(everything) as Endpoint[]

describe('single filters', () => {
  const cases: Array<[Endpoint, Record<string, string>, string[]]> = [
    ['members', { search: 'ALICE' }, ['m_1']],
    ['members', { search: 'zed@' }, ['m_3']],
    ['members', { search: 'carol-login' }, ['m_3']],
    ['members', { status: 'ACTIVE' }, ['m_1', 'm_2']],
    ['members', { status: 'INVITED' }, []],
    ['members', { roleId: 'role_staff' }, ['m_2', 'm_3']],
    ['members', { departmentId: 'dep_1' }, ['m_1', 'm_3']],
    ['members', { updatedSince: '2026-02-02T00:00:00Z' }, ['m_2', 'm_3']],
    ['clients', { search: 'acme' }, ['c_2']],
    ['clients', { status: 'INACTIVE' }, ['c_2']],
    ['clients', { status: 'SUSPENDED' }, ['c_3']],
    ['clients', { updatedSince: '2026-02-02T00:00:00Z' }, ['c_2', 'c_3']],
    ['projects', { search: 'WEB' }, ['p_1']],
    ['projects', { clientId: 'c_1' }, ['p_1', 'p_3']],
    ['projects', { archived: 'true' }, ['p_3']],
    ['projects', { archived: 'false' }, ['p_1', 'p_2']],
    ['projects', { updatedSince: '2026-02-03T00:00:00Z' }, ['p_3']],
    ['tasks', { search: 'review' }, ['t_1']],
    ['tasks', { projectId: 'p_1' }, ['t_1', 't_3']],
    ['tasks', { archived: 'true' }, ['t_3']],
    ['tasks', { archived: 'false' }, ['t_1', 't_2']],
    ['tasks', { updatedSince: '2026-02-03T00:00:00Z' }, ['t_3']],
    ['tags', { search: 'urg' }, ['g_1']],
    ['tags', { archived: 'true' }, ['g_2']],
    ['tags', { archived: 'false' }, ['g_1']],
    ['tags', { updatedSince: '2026-02-02T00:00:00Z' }, ['g_2']],
    ['departments', { search: 'sup' }, ['dep_1']],
    ['departments', { updatedSince: '2026-02-02T00:00:00Z' }, ['dep_2']],
    ['time-entries', { search: 'CALL' }, ['e_1', 'e_3']],
    ['time-entries', { memberId: 'm_1' }, ['e_1', 'e_2']],
    ['time-entries', { projectId: 'p_1' }, ['e_1', 'e_3']],
    ['time-entries', { taskId: 't_2' }, ['e_2']],
    ['time-entries', { billable: 'true' }, ['e_1', 'e_3']],
    ['time-entries', { billable: 'false' }, ['e_2', 'e_4']],
    ['time-entries', { running: 'true' }, ['e_4']],
    ['time-entries', { running: 'false' }, ['e_1', 'e_2', 'e_3']],
    ['time-entries', { updatedSince: '2026-04-03T00:00:00Z' }, ['e_3', 'e_4']],
    ['time-entries', { startDate: '2026-03-03T00:00:00Z' }, ['e_3', 'e_4']],
    ['time-entries', { endDate: '2026-03-02T00:00:00Z' }, ['e_1', 'e_2']],
  ]
  it.each(cases)('%s %j', async (endpoint, params, expected) => {
    const body = await list(endpoint, params)
    expect(ids(body).sort()).toEqual(expected)
    expect(body.pagination.total).toBe(expected.length)
  })

  it.each([
    ['members', { roleId: 'role_other' }],
    ['members', { departmentId: 'dep_x' }],
    ['projects', { clientId: 'c_x' }],
    ['tasks', { projectId: 'p_x' }],
    ['time-entries', { memberId: 'm_x' }],
    ['time-entries', { projectId: 'p_x' }],
    ['time-entries', { taskId: 't_x' }],
  ] as Array<[Endpoint, Record<string, string>]>)(
    '%s returns nothing for another workspace id %j',
    async (endpoint, params) => {
      const body = await list(endpoint, params)
      expect(body.data).toEqual([])
      expect(body.pagination.total).toBe(0)
    },
  )
})

describe('combined filters', () => {
  it.each([
    ['members', { status: 'ACTIVE', departmentId: 'dep_1' }, ['m_1']],
    ['members', { search: 'main.test', roleId: 'role_owner' }, ['m_1']],
    ['projects', { clientId: 'c_1', archived: 'false' }, ['p_1']],
    ['tasks', { projectId: 'p_1', archived: 'true', search: 'old' }, ['t_3']],
    ['time-entries', { memberId: 'm_1', billable: 'true' }, ['e_1']],
    [
      'time-entries',
      {
        projectId: 'p_1',
        running: 'false',
        search: 'call',
        startDate: '2026-03-02T00:00:00Z',
        endDate: '2026-03-03T00:00:00Z',
      },
      ['e_3'],
    ],
    ['time-entries', { running: 'true', billable: 'true' }, []],
  ] as Array<[Endpoint, Record<string, string>, string[]]>)(
    '%s %j must match every filter',
    async (endpoint, params, expected) => {
      const body = await list(endpoint, params)
      expect(ids(body).sort()).toEqual(expected)
      expect(body.pagination.total).toBe(expected.length)
    },
  )
})

describe('sorting', () => {
  // Expected ascending order. Equal values always fall back to ascending id.
  const cases: Array<[Endpoint, string, string[], string[]]> = [
    ['members', 'name', ['m_1', 'm_2', 'm_3'], ['m_3', 'm_2', 'm_1']],
    ['members', 'email', ['m_1', 'm_2', 'm_3'], ['m_3', 'm_2', 'm_1']],
    ['members', 'status', ['m_1', 'm_2', 'm_3'], ['m_3', 'm_1', 'm_2']],
    ['members', 'createdAt', ['m_1', 'm_2', 'm_3'], ['m_3', 'm_2', 'm_1']],
    ['members', 'updatedAt', ['m_1', 'm_2', 'm_3'], ['m_3', 'm_2', 'm_1']],
    ['clients', 'name', ['c_2', 'c_1', 'c_3'], ['c_3', 'c_1', 'c_2']],
    ['clients', 'status', ['c_1', 'c_2', 'c_3'], ['c_3', 'c_2', 'c_1']],
    ['clients', 'createdAt', ['c_1', 'c_2', 'c_3'], ['c_3', 'c_2', 'c_1']],
    ['clients', 'updatedAt', ['c_1', 'c_2', 'c_3'], ['c_3', 'c_2', 'c_1']],
    ['projects', 'name', ['p_3', 'p_2', 'p_1'], ['p_1', 'p_2', 'p_3']],
    ['projects', 'clientId', ['p_1', 'p_3', 'p_2'], ['p_2', 'p_1', 'p_3']],
    ['projects', 'archived', ['p_1', 'p_2', 'p_3'], ['p_3', 'p_1', 'p_2']],
    ['projects', 'createdAt', ['p_1', 'p_2', 'p_3'], ['p_3', 'p_2', 'p_1']],
    ['projects', 'updatedAt', ['p_1', 'p_2', 'p_3'], ['p_3', 'p_2', 'p_1']],
    ['tasks', 'name', ['t_3', 't_2', 't_1'], ['t_1', 't_2', 't_3']],
    ['tasks', 'projectId', ['t_1', 't_3', 't_2'], ['t_2', 't_1', 't_3']],
    ['tasks', 'archived', ['t_1', 't_2', 't_3'], ['t_3', 't_1', 't_2']],
    ['tasks', 'createdAt', ['t_1', 't_2', 't_3'], ['t_3', 't_2', 't_1']],
    ['tasks', 'updatedAt', ['t_1', 't_2', 't_3'], ['t_3', 't_2', 't_1']],
    ['tags', 'name', ['g_2', 'g_1'], ['g_1', 'g_2']],
    ['tags', 'archived', ['g_1', 'g_2'], ['g_2', 'g_1']],
    ['tags', 'createdAt', ['g_1', 'g_2'], ['g_2', 'g_1']],
    ['tags', 'updatedAt', ['g_1', 'g_2'], ['g_2', 'g_1']],
    ['departments', 'name', ['dep_2', 'dep_1'], ['dep_1', 'dep_2']],
    ['departments', 'createdAt', ['dep_1', 'dep_2'], ['dep_2', 'dep_1']],
    ['departments', 'updatedAt', ['dep_1', 'dep_2'], ['dep_2', 'dep_1']],
    [
      'time-entries',
      'startedAt',
      ['e_1', 'e_2', 'e_3', 'e_4'],
      ['e_4', 'e_3', 'e_2', 'e_1'],
    ],
    [
      'time-entries',
      'createdAt',
      ['e_3', 'e_2', 'e_4', 'e_1'],
      ['e_1', 'e_2', 'e_4', 'e_3'],
    ],
    [
      'time-entries',
      'updatedAt',
      ['e_1', 'e_2', 'e_3', 'e_4'],
      ['e_4', 'e_3', 'e_2', 'e_1'],
    ],
    [
      'time-entries',
      'durationSeconds',
      ['e_4', 'e_2', 'e_1', 'e_3'],
      ['e_3', 'e_1', 'e_2', 'e_4'],
    ],
  ]
  it.each(cases)('%s by %s', async (endpoint, sortBy, asc, desc) => {
    expect(ids(await list(endpoint, { sortBy }))).toEqual(asc)
    expect(ids(await list(endpoint, { sortBy, sortDir: 'desc' }))).toEqual(desc)
  })
})

describe('paging', () => {
  it.each(endpoints)(
    '%s returns each record exactly once',
    async (endpoint) => {
      const expected = everything[endpoint]
      const seen: string[] = []
      for (let page = 1; page <= expected.length; page++) {
        const body = await list(endpoint, { limit: '1', page: String(page) })
        expect(body.pagination).toMatchObject({
          page,
          limit: 1,
          total: expected.length,
          totalPages: expected.length,
          hasMore: page < expected.length,
        })
        seen.push(...ids(body))
      }
      expect([...seen].sort()).toEqual(expected)
      expect(seen).toEqual(ids(await list(endpoint)))
    },
  )

  it('keeps the exact total on a page past the end', async () => {
    const body = await list('time-entries', { page: '99' })
    expect(body.data).toEqual([])
    expect(body.pagination).toMatchObject({ total: 4, hasMore: false })
  })

  it('counts only matching records when filters are combined with paging', async () => {
    const body = await list('time-entries', {
      billable: 'true',
      limit: '1',
      page: '2',
    })
    expect(ids(body)).toEqual(['e_3'])
    expect(body.pagination.total).toBe(2)
    expect(body.data[0].tagIds).toHaveLength(2)
  })
})

describe('time entry cursor', () => {
  // c_a and c_b start at the same microsecond; c_c starts one later.
  beforeAll(() =>
    client.exec(`
      insert into time_entries
        (id, workspace_id, workspace_member_id, description, started_at, ended_at, duration_seconds, created_at, updated_at)
      select id, '${WORKSPACE_ID}', 'm_3', 'Tied', s::timestamptz, s::timestamptz, 60, s::timestamptz, s::timestamptz
      from (values
        ('c_b', '2026-05-01T00:00:00.123456Z'),
        ('c_a', '2026-05-01T00:00:00.123456Z'),
        ('c_c', '2026-05-01T00:00:00.123457Z')) v(id, s)`),
  )
  afterAll(() =>
    client.exec(`delete from time_entries where workspace_member_id = 'm_3'`),
  )

  async function walk(params: Record<string, string>) {
    const seen: string[] = []
    let cursor: string | null | undefined
    for (let request = 0; request < 20; request++) {
      const body: ListBody = await list('time-entries', {
        ...params,
        ...(cursor ? { cursor } : {}),
      })
      expect(body.pagination.page).toBe(cursor ? null : 1)
      seen.push(...ids(body))
      cursor = body.pagination.nextCursor
      expect(body.pagination.hasMore).toBe(cursor !== null)
      if (cursor === null) return seen
    }
    throw new Error('The cursor never ended')
  }

  const sorts = ['startedAt', 'createdAt', 'updatedAt', 'durationSeconds']
  it.each(
    sorts.flatMap((sortBy) =>
      ['asc', 'desc'].flatMap((sortDir) =>
        ['1', '2', '7'].map((limit) => ({ sortBy, sortDir, limit })),
      ),
    ),
  )('reads every entry once, in list order: %j', async (params) => {
    const full = ids(await list('time-entries', { ...params, limit: '100' }))
    expect(full).toHaveLength(7)
    expect(await walk(params)).toEqual(full)
  })

  it('keeps filters and the exact total on every page', async () => {
    const params = { memberId: 'm_3', limit: '1' }
    expect(await walk(params)).toEqual(['c_a', 'c_b', 'c_c'])
    const first = await list('time-entries', params)
    const second = await list('time-entries', {
      ...params,
      cursor: first.pagination.nextCursor!,
    })
    expect(second.pagination).toMatchObject({
      page: null,
      limit: 1,
      total: 3,
      totalPages: 3,
      hasMore: true,
    })
  })

  it('does not repeat or skip entries when a newer one is added', async () => {
    const params = { limit: '2', sortDir: 'desc' }
    const first = await list('time-entries', params)
    await client.exec(`
      insert into time_entries (id, workspace_id, workspace_member_id, description, started_at)
      values ('c_new', '${WORKSPACE_ID}', 'm_3', 'New', '2026-06-01Z')`)
    const second = await list('time-entries', {
      ...params,
      cursor: first.pagination.nextCursor!,
    })
    await client.exec(`delete from time_entries where id = 'c_new'`)
    expect([...ids(first), ...ids(second)]).toEqual([
      'c_c',
      'c_a',
      'c_b',
      'e_4',
    ])
  })

  it('returns a cursor from a numbered page too', async () => {
    const page = await list('time-entries', { limit: '2', page: '2' })
    expect(ids(page)).toEqual(['e_3', 'e_4'])
    const next = await list('time-entries', {
      limit: '2',
      cursor: page.pagination.nextCursor!,
    })
    expect(ids(next)).toEqual(['c_a', 'c_b'])
  })

  const encode = (value: unknown) =>
    Buffer.from(JSON.stringify(value)).toString('base64url')
  const start = '2026-03-01T00:00:00.000000Z'
  const valid = encode(['startedAt', 'asc', start, 'e_1'])

  it('never crosses workspaces, even with a hand-made cursor', async () => {
    const cursor = encode(['startedAt', 'asc', start, 'e_0'])
    const body = await list('time-entries', { cursor })
    expect(ids(body)).toEqual([
      ...['e_1', 'e_2', 'e_3', 'e_4'],
      ...['c_a', 'c_b', 'c_c'],
    ])
  })

  const badDate = '2026-02-30T00:00:00.000000Z'
  it.each([
    ['empty', { cursor: '' }],
    ['not a cursor', { cursor: 'hello' }],
    ['the wrong shape', { cursor: encode({ id: 'e_1' }) }],
    ['for an unknown sort', { cursor: encode(['notes', 'asc', start, 'e']) }],
    ['not a date', { cursor: encode(['startedAt', 'asc', 'today', 'e']) }],
    [
      'an impossible date',
      { cursor: encode(['startedAt', 'asc', badDate, 'e']) },
    ],
    [
      'too large a number',
      {
        cursor: encode(['durationSeconds', 'asc', '9999999999', 'e']),
        sortBy: 'durationSeconds',
      },
    ],
    [
      'holding a null byte',
      { cursor: encode(['startedAt', 'asc', start, 'e\u0000']) },
    ],
    ['for the other direction', { cursor: valid, sortDir: 'desc' }],
    ['for another sort', { cursor: valid, sortBy: 'createdAt' }],
    ['combined with page', { cursor: valid, page: '1' }],
  ] as Array<[string, Record<string, string>]>)(
    'rejects a cursor that is %s',
    async (_name, params) => {
      const response = await routes.handleTimeEntriesRequest(
        apiRequest('time-entries', params),
      )
      expect(response.status).toBe(400)
      expect((await response.json()).error.code).toBe('invalid_query')
    },
  )

  it('is refused for user tokens instead of being ignored', async () => {
    const { token } = await signUserJwt({
      userId: 'u1',
      workspaceId: WORKSPACE_ID,
    })
    const response = await routes.handleTimeEntriesRequest(
      apiRequest('time-entries', { cursor: valid }, token),
    )
    expect(response.status).toBe(400)
  })
})

describe('API key last-used time', () => {
  const useKey = (ip: string) => {
    const request = apiRequest('tags')
    request.headers.set('x-forwarded-for', ip)
    return routes.handleTagsRequest(request)
  }
  const setKey = (seconds: number, ip: string) =>
    client.query(
      `update workspace_api_keys set last_used_ip = $2,
         last_used_at = now() - make_interval(secs => $1)`,
      [seconds, ip],
    )
  async function saved() {
    const { rows } = await client.query<{ age: number; ip: string }>(
      `select extract(epoch from clock_timestamp() - last_used_at)::float as age,
         last_used_ip as ip from workspace_api_keys`,
    )
    return rows[0]
  }

  it('saves the first use', async () => {
    await client.exec(
      'update workspace_api_keys set last_used_at = null, last_used_ip = null',
    )
    await useKey('10.0.0.1')
    const { age, ip } = await saved()
    expect(ip).toBe('10.0.0.1')
    expect(age).toBeLessThan(10)
  })

  it('skips saving again within a minute', async () => {
    await setKey(30, '10.0.0.1')
    expect((await useKey('10.0.0.1')).status).toBe(200)
    expect((await saved()).age).toBeGreaterThanOrEqual(30)
  })

  it('saves again after a minute', async () => {
    await setKey(61, '10.0.0.1')
    await useKey('10.0.0.1')
    expect((await saved()).age).toBeLessThan(10)
  })

  it('saves a new IP address straight away', async () => {
    await setKey(30, '10.0.0.1')
    await useKey('10.0.0.2')
    const { age, ip } = await saved()
    expect(ip).toBe('10.0.0.2')
    expect(age).toBeLessThan(10)
  })

  it('still rejects a key the moment it is revoked', async () => {
    await setKey(1, '10.0.0.1')
    await client.exec('update workspace_api_keys set revoked_at = now()')
    const response = await useKey('10.0.0.1')
    await client.exec('update workspace_api_keys set revoked_at = null')
    expect(response.status).toBe(401)
    expect((await response.json()).error.code).toBe('revoked_api_key')
  })
})

describe('invalid parameters', () => {
  it.each([
    ['members', { status: 'BANNED' }],
    ['clients', { status: 'ARCHIVED' }],
    ['projects', { archived: 'yes' }],
    ['tasks', { sortBy: 'bogus' }],
    ['tags', { sortDir: 'up' }],
    ['departments', { limit: '101' }],
    ['time-entries', { page: '0' }],
    ['time-entries', { startDate: '03/01/2026' }],
    ['time-entries', { userId: 'u1' }],
    ['time-entries', { date: '2026-03-01' }],
  ] as Array<[Endpoint, Record<string, string>]>)(
    '%s rejects %j with invalid_query',
    async (endpoint, params) => {
      const response = await handlers[endpoint](apiRequest(endpoint, params))
      expect(response.status).toBe(400)
      expect((await response.json()).error.code).toBe('invalid_query')
    },
  )

  it('rejects an unknown API key', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const response = await routes.handleClientsRequest(
      apiRequest('clients', {}, 'tickr_wrong_key'),
    )
    expect(response.status).toBe(401)
    warn.mockRestore()
  })
})

describe('user token', () => {
  const personal = async (params: Record<string, string>) => {
    const { token } = await signUserJwt({
      userId: 'u1',
      workspaceId: WORKSPACE_ID,
    })
    return list('time-entries', params, token)
  }
  const march = {
    startDate: '2026-03-01T00:00:00+08:00',
    endDate: '2026-03-31T00:00:00+08:00',
  }

  it.each([
    [{}, ['e_1', 'e_2']],
    [{ search: 'login' }, ['e_2']],
    [{ projectId: 'p_1' }, ['e_1']],
    [{ taskId: 't_2' }, ['e_2']],
    [{ billable: 'true' }, ['e_1']],
    [{ running: 'true' }, []],
    [{ workspaceId: WORKSPACE_ID, memberId: 'm_1' }, ['e_1', 'e_2']],
    [{ updatedSince: '2026-04-02T00:00:00Z' }, ['e_2']],
  ] as Array<[Record<string, string>, string[]]>)(
    'returns only own entries for %j',
    async (params, expected) => {
      const body = await personal({ ...march, ...params })
      expect(ids(body)).toEqual(expected)
      expect(body.pagination.total).toBe(expected.length)
    },
  )

  it('accepts a workspace-local date', async () => {
    // e_1 runs 08:00-09:00 on 1 March in Manila.
    expect(ids(await personal({ date: '2026-03-01' }))).toEqual(['e_1'])
  })
})

/**
 * Known gaps, pinned so TIM-27 changes them on purpose. When one is fixed its
 * test should fail; replace it with the new behavior.
 */
describe('known gaps (current behavior)', () => {
  it.each([
    ['time-entries', { clientId: 'c_2' }],
    ['time-entries', { tagId: 'g_1' }],
    ['time-entries', { memberId: '' }],
    ['projects', { status: 'ACTIVE' }],
    ['projects', { clientId: '' }],
  ] as Array<[Endpoint, Record<string, string>]>)(
    '%s ignores %j and returns every record',
    async (endpoint, params) => {
      expect(ids(await list(endpoint, params)).sort()).toEqual(
        everything[endpoint],
      )
    },
  )

  it('rejects timezone offsets for API keys but accepts them for user tokens', async () => {
    const response = await routes.handleTimeEntriesRequest(
      apiRequest('time-entries', { startDate: '2026-03-01T00:00:00+08:00' }),
    )
    expect(response.status).toBe(400)
  })

  it('includes an entry starting exactly at endDate for API keys only', async () => {
    const range = {
      startDate: '2026-03-01T00:00:00Z',
      endDate: '2026-03-02T00:00:00Z',
    }
    const { token } = await signUserJwt({
      userId: 'u1',
      workspaceId: WORKSPACE_ID,
    })
    expect(ids(await list('time-entries', range))).toEqual(['e_1', 'e_2'])
    expect(ids(await list('time-entries', range, token))).toEqual(['e_1'])
  })

  it('accepts a reversed date range and returns nothing for API keys', async () => {
    const body = await list('time-entries', {
      startDate: '2026-03-04T00:00:00Z',
      endDate: '2026-03-01T00:00:00Z',
    })
    expect(body.data).toEqual([])
  })

  it('treats % in search as a wildcard instead of a literal character', async () => {
    expect(ids(await list('clients', { search: '%' }))).toHaveLength(3)
  })
})
