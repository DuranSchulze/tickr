/**
 * Public API response-time baseline (TIM-27). Run with `pnpm perf:api`.
 *
 * Calls the real /api/v1 handlers, including API-key authentication, against
 * an in-memory Postgres with the real migrations and a large workspace. Use the
 * numbers to compare requests and changes, not to predict production latency:
 * there is no network, and PGlite is slower than a Postgres server.
 */
import { performance } from 'node:perf_hooks'
import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import {
  OTHER_WORKSPACE_ID,
  TEST_JWT_SECRET,
  WORKSPACE_ID,
  apiRequest,
  createMigratedPglite,
  createTestDb,
  seedWorkspaces,
} from '../src/lib/server/__tests__/fixtures/external-api-pg'

const database = vi.hoisted(() => ({ db: undefined as unknown }))
vi.mock('@tanstack/react-start/server-only', () => ({}))
vi.mock('#/db', () => ({
  get db() {
    return database.db
  },
}))
vi.mock('#/lib/server/integrations/external-api-user-auth.server', () => ({
  registerTracklyUserAccount: vi.fn(),
  resolveTracklyWorkspaceMembership: vi.fn(),
  verifyTracklyUserCredentials: vi.fn(),
}))

const routes =
  await import('#/lib/server/integrations/external-api-routes.server')
const { signUserJwt } =
  await import('#/lib/server/integrations/external-api-jwt.server')

const ENTRIES = 100_000
const WARMUP = 3
const ITERATIONS = 20

let client: PGlite
type Statement = { sql: string; params: unknown[] }
let statements: Statement[] = []
let roundTrips = 0
let inFlight = 0

/** Records statements, and groups overlapping ones into one round trip. */
function recordQueries(target: PGlite): PGlite {
  return new Proxy(target, {
    get(object, key) {
      const value = Reflect.get(object, key, object)
      if (typeof value !== 'function') return value
      if (key !== 'query') return value.bind(object)
      return async (sql: string, params: unknown[] = [], options?: object) => {
        statements.push({ sql, params })
        if (inFlight === 0) roundTrips++
        inFlight++
        try {
          return await object.query(sql, params, options)
        } finally {
          inFlight--
        }
      }
    },
  })
}

beforeAll(async () => {
  vi.stubEnv('EXTERNAL_API_JWT_SECRET', TEST_JWT_SECRET)
  client = await createMigratedPglite()
  await seedWorkspaces(client)
  // Members 1-200, clients 1-200, projects 1-1000, tasks 1-5000 are in the main
  // workspace. Entries cover two years; every fourth one is in the other one.
  await client.exec(`
    insert into users (id, name, email)
      select 'u' || i, 'Member ' || i, 'member' || i || '@example.test' from generate_series(1, 200) i;
    insert into departments (id, workspace_id, name)
      select 'd' || i, '${WORKSPACE_ID}', 'Department ' || i from generate_series(1, 20) i;
    insert into workspace_members (id, workspace_id, user_id, email, workspace_role_id, status, department_id)
      select 'm' || i, '${WORKSPACE_ID}', 'u' || i, 'member' || i || '@example.test', 'role_staff', 'ACTIVE', 'd' || (1 + i % 20)
      from generate_series(1, 200) i;
    insert into workspace_members (id, workspace_id, email, workspace_role_id, status)
      values ('mx', '${OTHER_WORKSPACE_ID}', 'other@example.test', 'role_other', 'ACTIVE');
    insert into clients (id, workspace_id, name)
      select 'c' || i, '${WORKSPACE_ID}', 'Client ' || i from generate_series(1, 200) i;
    insert into projects (id, workspace_id, client_id, name, archived)
      select 'p' || i, '${WORKSPACE_ID}', 'c' || (1 + i % 200), 'Project ' || i, i % 10 = 0 from generate_series(1, 1000) i;
    insert into project_tasks (id, workspace_id, project_id, name, archived)
      select 't' || i, '${WORKSPACE_ID}', 'p' || (1 + i % 1000), 'Task ' || i, i % 10 = 0 from generate_series(1, 5000) i;
    insert into tags (id, workspace_id, name)
      select 'g' || i, '${WORKSPACE_ID}', 'Tag ' || i from generate_series(1, 100) i;
    insert into time_entries (id, workspace_id, workspace_member_id, description, project_id, task_id, billable,
        started_at, ended_at, duration_seconds, created_at, updated_at)
      select 'e' || i, '${WORKSPACE_ID}', 'm' || (1 + i % 200),
        'Work item ' || i || case when i % 1000 = 0 then ' invoice review' else ' daily delivery' end,
        'p' || (1 + (i * 7) % 1000), 't' || (1 + (i * 7) % 5000), i % 3 = 0, s, s + interval '30 minutes', 1800, s, s
      from generate_series(1, ${ENTRIES}) i,
        lateral (select timestamptz '2024-12-01Z' + i * interval '10.5 minutes' as s) start;
    insert into time_entries (id, workspace_id, workspace_member_id, description, billable, started_at, ended_at, duration_seconds)
      select 'x' || i, '${OTHER_WORKSPACE_ID}', 'mx', 'Other work ' || i, false, s, s + interval '30 minutes', 1800
      from generate_series(1, ${ENTRIES / 4}) i,
        lateral (select timestamptz '2024-12-01Z' + i * interval '42 minutes' as s) start;
    insert into time_entry_tags
      select 'e' || i, 'g' || (1 + i % 100) from generate_series(1, ${ENTRIES}) i;
    analyze;
  `)
  database.db = createTestDb(recordQueries(client))
}, 600_000)

afterAll(async () => {
  vi.unstubAllEnvs()
  await client.close()
})

type Handler = (request: Request) => Promise<Response>
type Scenario = {
  name: string
  handler: Handler
  path: string
  params?: Record<string, string>
  /** Uses the cursor that this page returns, to start from the same place. */
  cursorFromPage?: number
  user?: boolean
}
const entries = (name: string, params: Record<string, string>): Scenario => ({
  name: `time-entries: ${name}`,
  handler: routes.handleTimeEntriesRequest,
  path: 'time-entries',
  params,
})
const month = {
  startDate: '2026-10-01T00:00:00Z',
  endDate: '2026-10-31T23:59:59Z',
}
const scenarios: Scenario[] = [
  {
    name: 'workspace (mostly authentication)',
    handler: routes.handleWorkspaceRequest,
    path: 'workspace',
  },
  { name: 'members', handler: routes.handleMembersRequest, path: 'members' },
  {
    name: 'members: search',
    handler: routes.handleMembersRequest,
    path: 'members',
    params: { search: 'member 15' },
  },
  { name: 'clients', handler: routes.handleClientsRequest, path: 'clients' },
  { name: 'projects', handler: routes.handleProjectsRequest, path: 'projects' },
  {
    name: 'projects: search',
    handler: routes.handleProjectsRequest,
    path: 'projects',
    params: { search: 'ject 99' },
  },
  { name: 'tasks', handler: routes.handleTasksRequest, path: 'tasks' },
  {
    name: 'tasks: search',
    handler: routes.handleTasksRequest,
    path: 'tasks',
    params: { search: 'sk 499' },
  },
  { name: 'tags', handler: routes.handleTagsRequest, path: 'tags' },
  {
    name: 'departments',
    handler: routes.handleDepartmentsRequest,
    path: 'departments',
  },
  entries('first page', {}),
  entries('newest first', { sortDir: 'desc' }),
  entries('page 1000 (offset 49,950)', { page: '1000' }),
  entries('last page (offset 99,950)', { page: '2000' }),
  { ...entries('cursor at page 1000', {}), cursorFromPage: 999 },
  { ...entries('cursor at last page', {}), cursorFromPage: 1999 },
  {
    ...entries('cursor at page 1000, by created', { sortBy: 'createdAt' }),
    cursorFromPage: 999,
  },
  entries('one month', month),
  entries('one member', { memberId: 'm7' }),
  entries('one member, one month', { memberId: 'm7', ...month }),
  entries('one project', { projectId: 'p8' }),
  entries('billable', { billable: 'true' }),
  entries('running', { running: 'true' }),
  entries('changed recently', { updatedSince: '2026-11-20T00:00:00Z' }),
  entries('search, rare match', { search: 'invoice' }),
  entries('search, no match', { search: 'zzz-nothing' }),
  entries('sort by duration', { sortBy: 'durationSeconds' }),
  entries('sort by created', { sortBy: 'createdAt' }),
  {
    ...entries('user token, one day', { date: '2026-10-13' }),
    user: true,
  },
  {
    ...entries('user token, 31 days', {
      startDate: '2026-10-01T00:00:00Z',
      endDate: '2026-11-01T00:00:00Z',
    }),
    user: true,
  },
  {
    name: 'member-day-activity',
    handler: routes.handleMemberDayActivityRequest,
    path: 'member-day-activity',
    params: { user: 'member7@example.test', date: '2026-10-13' },
  },
  {
    name: 'dtr-integration',
    handler: routes.handleDtrIntegrationRequest,
    path: 'dtr-integration',
    params: { user: 'member7@example.test', date: '2026-10-13' },
  },
]

function describeStatement(sql: string) {
  if (/^update/i.test(sql)) return 'key write'
  if (/from "workspace_api_keys"/.test(sql)) return 'key lookup'
  if (/^\s*with scope/i.test(sql)) return 'personal query'
  if (/count\(\*\)/.test(sql)) return 'count'
  if (/from "time_entry_tags"/.test(sql)) return 'tags'
  if (/from "cohort_members"/.test(sql)) return 'cohorts'
  return 'rows'
}

/** Slowest read in the request, timed by Postgres itself, with its scans. */
async function slowestStatement(recorded: Statement[]) {
  let slowest = { label: '-', ms: 0, scans: '' }
  for (const { sql, params } of recorded) {
    if (/^update/i.test(sql)) continue
    const runs: number[] = []
    let plan = ''
    for (let i = 0; i < 3; i++) {
      const result = await client.query<{ 'QUERY PLAN': string }>(
        `explain (analyze, timing off) ${sql}`,
        params,
      )
      plan = result.rows.map((row) => row['QUERY PLAN']).join('\n')
      runs.push(Number(/Execution Time: ([\d.]+)/.exec(plan)?.[1]))
    }
    const ms = runs.sort((a, b) => a - b)[1]
    if (ms > slowest.ms) {
      const scans = plan.match(
        /(Seq Scan on \w+|Index (Only )?Scan( Backward)? using \w+|Bitmap Index Scan on \w+|Sort Method: .*)/g,
      )
      slowest = {
        label: describeStatement(sql),
        ms,
        scans: [...new Set(scans ?? [])].join('; '),
      }
    }
  }
  return slowest
}

it('measures every public API endpoint', async () => {
  const { token } = await signUserJwt({
    userId: 'u7',
    workspaceId: WORKSPACE_ID,
  })
  const rows: string[] = []
  const plans: string[] = []
  const only = new RegExp(process.env.API_PERF_ONLY ?? '')
  for (const scenario of scenarios.filter(({ name }) => only.test(name))) {
    const samples: number[] = []
    let body = ''
    let params = scenario.params
    if (scenario.cursorFromPage) {
      const page = await scenario.handler(
        apiRequest(scenario.path, {
          ...params,
          page: String(scenario.cursorFromPage),
        }),
      )
      const { pagination } = await page.json()
      params = { ...params, cursor: pagination.nextCursor }
    }
    for (let i = 0; i < WARMUP + ITERATIONS; i++) {
      statements = []
      roundTrips = 0
      const request = apiRequest(
        scenario.path,
        params,
        scenario.user ? token : undefined,
      )
      const started = performance.now()
      const response = await scenario.handler(request)
      body = await response.text()
      const elapsed = performance.now() - started
      expect(response.status, `${scenario.name}: ${body}`).toBe(200)
      if (i >= WARMUP) samples.push(elapsed)
    }
    samples.sort((a, b) => a - b)
    const recorded = statements
    const trips = roundTrips
    const slowest = await slowestStatement(recorded)
    const total = JSON.parse(body).pagination?.total ?? '-'
    const median = samples[Math.floor(ITERATIONS / 2)]
    const p95 = samples[Math.ceil(ITERATIONS * 0.95) - 1]
    rows.push(
      `| ${scenario.name} | ${total} | ${median.toFixed(1)} | ${p95.toFixed(1)} | ${recorded.length} | ${trips} | ${(body.length / 1024).toFixed(1)} | ${slowest.label} (${slowest.ms.toFixed(1)} ms) |`,
    )
    plans.push(`${scenario.name}\n    ${slowest.label}: ${slowest.scans}`)
  }
  console.log(
    [
      '',
      '| Request | Matches | Median ms | p95 ms | Statements | Round trips | Response KB | Slowest read |',
      '| --- | --: | --: | --: | --: | --: | --: | --- |',
      ...rows,
      '',
      'Scans used by the slowest read:',
      ...plans,
    ].join('\n'),
  )
})
