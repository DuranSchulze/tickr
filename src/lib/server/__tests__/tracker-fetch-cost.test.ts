/**
 * Read-path fetch cost (.harness/database-fetching REQ-6).
 *
 * Measures each named read path against a seeded fixture with a recording
 * fake `#/db`, prints statements / dependency waves / bytes fetched from the
 * database / response bytes, and pins every response by hash so a narrower
 * projection must reproduce today's output exactly (REQ-1, REQ-2, REQ-4,
 * REQ-5 deep-equality).
 */
import { createHash } from 'node:crypto'
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import type { FakeDbState, Row } from './fixtures/fake-fetch-db'
import {
  CALLER_EMAIL,
  NOW,
  WORKSPACE_ID,
  buildFixture,
  tagIdsFor,
  windowEntries,
} from './fixtures/tracker-fetch-fixture'

vi.mock('@tanstack/react-start/server-only', () => ({}))
vi.mock('#/db', async () => {
  const m = await import('./fixtures/fake-fetch-db')
  const state = m.createFakeDbState()
  return { db: m.createFakeDb(state), __fakeState: state }
})
vi.mock('../workspace-access.server', async () => {
  const f = await import('./fixtures/tracker-fetch-fixture')
  return { requireWorkspaceAccess: async () => f.fakeAccess() }
})

const dbModule = (await import('#/db')) as unknown as {
  __fakeState: FakeDbState
}
const state = dbModule.__fakeState
const { resetFakeDb, summarize } = await import('./fixtures/fake-fetch-db')
const { getTrackerState } = await import('../tracker/state.server')
const { getTrackerStateLite } = await import('../tracker/state-lite.server')
const { getPaginatedEntries } = await import('../tracker/entries-list.server')
const external = await import('../integrations/external-api-data.server')

const fixture = buildFixture()
const byStartDesc = (rows: Row[]) =>
  [...rows].sort(
    (a, b) => (b.startedAt as Date).getTime() - (a.startedAt as Date).getTime(),
  )

/** Tag links for exactly the given entries (the fake ignores `inArray`). */
const linksFor = (rows: Row[]) => {
  const ids = new Set(rows.map((e) => e.id))
  return fixture.entryTags.filter((t) => ids.has(t.timeEntryId))
}

function seed(source: Record<string, Row[]>) {
  resetFakeDb(state)
  state.source = {
    workspace_roles: fixture.roles,
    departments: fixture.departments,
    cohorts: fixture.cohorts,
    projects: fixture.projects,
    clients: fixture.clients,
    tags: fixture.tags,
    project_tasks: fixture.projectTasks,
    users: fixture.users,
    workspace_members: fixture.members,
    cohort_members: fixture.cohortMembers,
    member_client_billable_rates: fixture.memberClientRates,
    ...source,
  }
  state.sqlFields.tagIds = (ctx) => tagIdsFor(fixture, ctx.time_entries?.id)
  state.sqlFields.startedAt = (ctx) =>
    (ctx.time_entries.startedAt as Date).toISOString().replace('Z', '000Z')
  // Selected by the external time-entry list for its paging cursor.
  state.sqlFields.cursorValue = state.sqlFields.startedAt
}

// Manila calendar day 2026-11-30 → [2026-11-29T16:00Z, 2026-11-30T16:00Z).
const DAY_START = Date.UTC(2026, 10, 29, 16)
const dayEntries = fixture.entries.filter((e) => {
  const t = (e.startedAt as Date).getTime()
  return t >= DAY_START && t < DAY_START + 86_400_000
})
const listQuery = { limit: 50, page: 1, sortDir: 'desc' as const }

type Scenario = { name: string; run: () => Promise<unknown> }
const SCENARIOS: Scenario[] = [
  {
    name: 'getTrackerState',
    run: () => {
      const entries = windowEntries(fixture)
      seed({ time_entries: entries, time_entry_tags: linksFor(entries) })
      return getTrackerState()
    },
  },
  {
    name: 'getTrackerStateLite',
    run: () => {
      seed({})
      return getTrackerStateLite()
    },
  },
  {
    name: 'getPaginatedEntries (page 1)',
    run: () => {
      const sorted = byStartDesc(fixture.entries)
      seed({
        time_entries: sorted,
        time_entry_tags: linksFor(sorted.slice(0, 50)),
      })
      state.aggregates.c = () => fixture.entries.length
      return getPaginatedEntries({ limit: 50 })
    },
  },
  {
    name: 'getPaginatedEntries (cursor page)',
    run: () => {
      const sorted = byStartDesc(fixture.entries)
      const cursor = (sorted[49].startedAt as Date).toISOString()
      seed({
        time_entries: sorted.slice(50),
        time_entry_tags: linksFor(sorted.slice(50, 100)),
      })
      state.aggregates.c = () => fixture.entries.length
      return getPaginatedEntries({ limit: 50, cursor })
    },
  },
  {
    name: 'listExternalTimeEntries',
    run: async () => {
      const sorted = byStartDesc(fixture.entries)
      seed({
        time_entries: sorted,
        time_entry_tags: linksFor(sorted.slice(0, 50)),
      })
      state.aggregates.count = () => fixture.entries.length
      // Added by TIM-27; everything else must still match the original hash.
      const { nextCursor, ...original } =
        await external.listExternalTimeEntries(WORKSPACE_ID, {
          ...listQuery,
          sortBy: 'startedAt',
        } as never)
      expect(nextCursor).toEqual(expect.any(String))
      return original
    },
  },
  {
    name: 'listExternalClients',
    run: () => {
      seed({})
      state.aggregates.count = () => fixture.clients.length
      return external.listExternalClients(WORKSPACE_ID, {
        ...listQuery,
        sortBy: 'name',
      } as never)
    },
  },
  {
    name: 'listExternalTags',
    run: () => {
      seed({})
      state.aggregates.count = () => fixture.tags.length
      return external.listExternalTags(WORKSPACE_ID, {
        ...listQuery,
        sortBy: 'name',
      } as never)
    },
  },
  {
    name: 'listExternalDepartments',
    run: () => {
      seed({})
      state.aggregates.count = () => fixture.departments.length
      return external.listExternalDepartments(WORKSPACE_ID, {
        ...listQuery,
        sortBy: 'name',
      } as never)
    },
  },
  {
    name: 'getExternalMemberDayActivity',
    run: () => {
      seed({ time_entries: dayEntries })
      return external.getExternalMemberDayActivity(
        WORKSPACE_ID,
        'Asia/Manila',
        { user: CALLER_EMAIL, date: '2026-11-30' } as never,
      )
    },
  },
  {
    name: 'getExternalDtrIntegration',
    run: () => {
      seed({ time_entries: dayEntries })
      return external.getExternalDtrIntegration(WORKSPACE_ID, 'Asia/Manila', {
        user: CALLER_EMAIL,
        date: '2026-11-30',
      } as never)
    },
  },
]

/**
 * Baseline recorded on the pre-change working tree (workflow step 1) before
 * any production edit. `fetchedBytes` is JSON of the rows the database
 * returned; `responseBytes` is JSON of the function's result.
 */
const BASELINE: Record<
  string,
  {
    statements: number
    waves: number
    fetchedBytes: number
    responseBytes: number
  }
> = {
  getTrackerState: {
    statements: 12,
    waves: 1,
    fetchedBytes: 471662,
    responseBytes: 199155,
  },
  getTrackerStateLite: {
    statements: 12,
    waves: 2,
    fetchedBytes: 184461,
    responseBytes: 83946,
  },
  'getPaginatedEntries (page 1)': {
    statements: 3,
    waves: 2,
    fetchedBytes: 42202,
    responseBytes: 16578,
  },
  'getPaginatedEntries (cursor page)': {
    statements: 3,
    waves: 2,
    fetchedBytes: 42171,
    responseBytes: 16633,
  },
  listExternalTimeEntries: {
    statements: 3,
    waves: 2,
    fetchedBytes: 49294,
    responseBytes: 26777,
  },
  listExternalClients: {
    statements: 2,
    waves: 1,
    fetchedBytes: 4292,
    responseBytes: 3259,
  },
  listExternalTags: {
    statements: 2,
    waves: 1,
    fetchedBytes: 5705,
    responseBytes: 4391,
  },
  listExternalDepartments: {
    statements: 2,
    waves: 1,
    fetchedBytes: 1910,
    responseBytes: 1564,
  },
  getExternalMemberDayActivity: {
    statements: 2,
    waves: 2,
    fetchedBytes: 11938,
    responseBytes: 2974,
  },
  getExternalDtrIntegration: {
    statements: 2,
    waves: 2,
    fetchedBytes: 11436,
    responseBytes: 355,
  },
}

const measured: Record<
  string,
  ReturnType<typeof summarize> & { responseBytes: number }
> = {}

beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
})
afterAll(() => {
  vi.useRealTimers()
  const rows = Object.entries(measured).map(([name, m]) => {
    const b = BASELINE[name]
    const delta = (after: number, before?: number) =>
      before ? `${(((after - before) / before) * 100).toFixed(1)}%` : 'n/a'
    return {
      path: name,
      statements: b ? `${b.statements} → ${m.statements}` : m.statements,
      waves: b ? `${b.waves} → ${m.waves}` : m.waves,
      fetchedBytes: b
        ? `${b.fetchedBytes} → ${m.fetchedBytes}`
        : m.fetchedBytes,
      fetchedDelta: delta(m.fetchedBytes, b?.fetchedBytes),
      responseBytes: b
        ? `${b.responseBytes} → ${m.responseBytes}`
        : m.responseBytes,
    }
  })
  console.table(rows)
  console.log(`FETCH_COST_JSON ${JSON.stringify(measured)}`)
})
beforeEach(() => resetFakeDb(state))

describe('read-path fetch cost', () => {
  it('seeds a representative fixture', () => {
    expect(fixture.members).toHaveLength(200)
    expect(fixture.entries).toHaveLength(1000)
    const inWindow = windowEntries(fixture).length
    expect(inWindow).toBeGreaterThan(200)
    expect(inWindow).toBeLessThan(fixture.entries.length)
    expect(dayEntries.length).toBeGreaterThan(0)
  })

  for (const scenario of SCENARIOS) {
    it(`measures ${scenario.name} and keeps its response unchanged`, async () => {
      const result = await scenario.run()
      const json = JSON.stringify(result)
      measured[scenario.name] = {
        ...summarize(state),
        responseBytes: json.length,
      }
      expect({
        sha256: createHash('sha256').update(json).digest('hex'),
        bytes: json.length,
      }).toMatchSnapshot()
    })
  }

  // REQ-6 / Q4: at least 30% fewer bytes fetched for the dashboard state and
  // no statement-count regression on any path. Runs after the scenarios above.
  it('meets the agreed reduction against the recorded baseline', () => {
    expect(Object.keys(measured)).toEqual(Object.keys(BASELINE))
    for (const [name, m] of Object.entries(measured)) {
      expect(m.statements, name).toBeLessThanOrEqual(BASELINE[name].statements)
      expect(m.fetchedBytes, name).toBeLessThanOrEqual(
        BASELINE[name].fetchedBytes,
      )
    }
    expect(measured.getTrackerState.fetchedBytes).toBeLessThanOrEqual(
      BASELINE.getTrackerState.fetchedBytes * 0.7,
    )
    expect(measured.getTrackerStateLite.statements).toBe(
      BASELINE.getTrackerStateLite.statements - 1,
    )
    expect(measured['getPaginatedEntries (page 1)'].statements).toBe(1)
  })
})
