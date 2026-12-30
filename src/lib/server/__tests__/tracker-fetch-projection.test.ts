/**
 * Projection and statement-count guards for the tracker read paths
 * (.harness/database-fetching REQ-1 … REQ-5). They fail if a bare `select()`,
 * a whole-table projection, the unused entries count, or the duplicate roles
 * statement comes back.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { FakeDbState, Row, Statement } from './fixtures/fake-fetch-db'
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

const state = (
  (await import('#/db')) as unknown as { __fakeState: FakeDbState }
).__fakeState
const { resetFakeDb } = await import('./fixtures/fake-fetch-db')
const { getTrackerState } = await import('../tracker/state.server')
const { getTrackerStateLite } = await import('../tracker/state-lite.server')
const { getPaginatedEntries, normalizeTagIds, entryTagIds } =
  await import('../tracker/entries-list.server')
const { PgDialect } = await import('drizzle-orm/pg-core')
const external = await import('../integrations/external-api-data.server')

const fixture = buildFixture()

const ENTRY_KEYS = [
  'id',
  'workspaceMemberId',
  'description',
  'projectId',
  'taskId',
  'billable',
  'overtime25',
  'startedAt',
  'endedAt',
  'durationSeconds',
  'notes',
  'entrySource',
  'createdAt',
]
const MEMBER_KEYS = [
  'id',
  'userId',
  'email',
  'workspaceRoleId',
  'departmentId',
  'status',
  'billableRate',
]
const CATALOG_KEYS: Record<string, string[]> = {
  workspace_roles: ['id', 'name', 'permissionLevel', 'color'],
  departments: ['id', 'name', 'description', 'color'],
  cohorts: ['id', 'name', 'departmentId'],
  projects: ['id', 'name', 'color', 'clientId'],
  clients: ['id', 'name', 'clientStatus', 'defaultBillableRate'],
  tags: ['id', 'name', 'color'],
  project_tasks: ['id', 'projectId', 'name', 'archived'],
}

function seed(source: Record<string, Row[]> = {}) {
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
    time_entry_tags: fixture.entryTags,
    ...source,
  }
  state.sqlFields.tagIds = (ctx) => tagIdsFor(fixture, ctx.time_entries?.id)
  state.sqlFields.startedAt = (ctx) =>
    (ctx.time_entries.startedAt as Date).toISOString().replace('Z', '000Z')
  // Selected by the external time-entry list for its paging cursor.
  state.sqlFields.cursorValue = state.sqlFields.startedAt
}

const on = (table: string) => state.statements.filter((s) => s.table === table)

/** Tables whose rows are wider than any tracker read path needs. */
const WIDE_TABLES = [
  'time_entries',
  'workspace_members',
  ...Object.keys(CATALOG_KEYS),
]
function expectNoWideRows(statements: Statement[]) {
  for (const s of statements) {
    if (WIDE_TABLES.includes(s.table)) expect(s.fields, s.table).not.toBe('*')
    expect(
      Object.values(s.expanded).filter((t) => WIDE_TABLES.includes(t)),
      `${s.table} expands a whole table`,
    ).toEqual([])
  }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
})

describe('[REQ-1] getTrackerState entry projection', () => {
  it('selects exactly the mapped time_entries columns', async () => {
    const entries = windowEntries(fixture)
    seed({ time_entries: entries })
    const result = await getTrackerState()

    const entryStatement = on('time_entries').find((s) => s.joins.length === 0)
    expect(entryStatement?.fields).toEqual(ENTRY_KEYS)
    expect(result.entries).toHaveLength(entries.length)
    const running = result.entries.find((e) => e.endedAt == null)
    expect(running).toBeDefined()
    expect(result.entries.some((e) => e.projectId === '')).toBe(true)
    expect(result.entries[1].tagIds).toEqual(
      tagIdsFor(fixture, result.entries[1].id),
    )
  })
})

describe('[REQ-2] catalog and member projections', () => {
  it('projects every catalog to the fields projectTrackerState emits', async () => {
    seed({ time_entries: [] })
    await getTrackerState()
    for (const [table, keys] of Object.entries(CATALOG_KEYS)) {
      expect(on(table).map((s) => s.fields)).toEqual([keys])
    }
    expectNoWideRows(state.statements)
    const memberJoin = on('workspace_members')[0]
    expect(memberJoin.nested.member).toEqual(MEMBER_KEYS)
  })

  it('projects the lite member select', async () => {
    seed()
    await getTrackerStateLite()
    expect(on('workspace_members').map((s) => s.fields)).toEqual([MEMBER_KEYS])
    expectNoWideRows(state.statements)
  })

  it('keeps the client rate gated to catalog managers', async () => {
    seed()
    const result = await getTrackerStateLite()
    const rated = fixture.clients.find((c) => c.defaultBillableRate != null)
    expect(
      result.clients.find((c) => c.id === rated?.id)?.defaultBillableRate,
    ).toBeTypeOf('number')
  })
})

describe('[REQ-4] lite state statements', () => {
  it('reads workspace roles once and keeps member roles', async () => {
    seed()
    const result = await getTrackerStateLite()
    expect(on('workspace_roles')).toHaveLength(1)
    expect(state.statements).toHaveLength(11)
    const admin = result.members.find((m) => m.id === 'mem_000')
    expect(admin).toMatchObject({ roleName: 'Admin', permissionLevel: 'ADMIN' })
    expect(result.members.every((m) => m.roleName !== 'No role')).toBe(true)
  })
})

describe('[REQ-3] getPaginatedEntries', () => {
  const sorted = [...fixture.entries].sort(
    (a, b) => (b.startedAt as Date).getTime() - (a.startedAt as Date).getTime(),
  )

  it('returns a page with its tags in one statement and no count', async () => {
    seed({ time_entries: sorted })
    state.aggregates.c = () => {
      throw new Error('count(*) must not run')
    }
    const page = await getPaginatedEntries({ limit: 25 })
    expect(state.statements).toHaveLength(1)
    expect(state.statements[0].fields).toEqual([...ENTRY_KEYS, 'tagIds'])
    expect(Object.keys(page)).toEqual(['entries', 'nextCursor'])
    expect(page.entries).toHaveLength(25)
    expect(page.nextCursor).toBe(
      `${page.entries[24].startedAt.replace('Z', '000Z')}|${page.entries[24].id}`,
    )
    for (const e of page.entries) {
      expect(e.tagIds).toEqual(tagIdsFor(fixture, e.id))
    }
  })

  it('pages to the end without duplicates or gaps', async () => {
    const seen: string[] = []
    let cursor: string | undefined
    for (let guard = 0; guard < 100; guard++) {
      const remaining = cursor
        ? sorted.filter(
            (e) => (e.startedAt as Date) < new Date(cursor!.split('|')[0]),
          )
        : sorted
      seed({ time_entries: remaining })
      const page = await getPaginatedEntries({ limit: 100, cursor })
      expect(state.statements).toHaveLength(1)
      seen.push(...page.entries.map((e) => e.id))
      if (!page.nextCursor) break
      cursor = page.nextCursor
    }
    expect(seen).toEqual(sorted.map((e) => e.id))
  })

  it('returns an empty page', async () => {
    seed({ time_entries: [] })
    await expect(getPaginatedEntries({ limit: 50 })).resolves.toEqual({
      entries: [],
      nextCursor: null,
    })
  })

  it('renders a fully qualified tag subquery', () => {
    const { sql: text } = new PgDialect().sqlToQuery(entryTagIds)
    expect(text).toBe(
      `coalesce((select array_agg("time_entry_tags"."tag_id") from "time_entry_tags" where "time_entry_tags"."time_entry_id" = "time_entries"."id"), '{}')`,
    )
  })

  it('normalizes driver array encodings', () => {
    expect(normalizeTagIds(['tag_1', 'tag_2'])).toEqual(['tag_1', 'tag_2'])
    expect(normalizeTagIds('{tag_1,tag_2}')).toEqual(['tag_1', 'tag_2'])
    expect(normalizeTagIds('{"tag_1"}')).toEqual(['tag_1'])
    expect(normalizeTagIds('{}')).toEqual([])
    expect(normalizeTagIds(null)).toEqual([])
  })
})

describe('[REQ-5] external API projections', () => {
  const query = { limit: 10, page: 1, sortDir: 'asc' as const }
  const reads: [string, () => Promise<unknown>][] = [
    [
      'clients',
      () =>
        external.listExternalClients(WORKSPACE_ID, {
          ...query,
          sortBy: 'name',
        } as never),
    ],
    [
      'tags',
      () =>
        external.listExternalTags(WORKSPACE_ID, {
          ...query,
          sortBy: 'name',
        } as never),
    ],
    [
      'departments',
      () =>
        external.listExternalDepartments(WORKSPACE_ID, {
          ...query,
          sortBy: 'name',
        } as never),
    ],
    [
      'time entries',
      () =>
        external.listExternalTimeEntries(WORKSPACE_ID, {
          ...query,
          sortBy: 'startedAt',
        } as never),
    ],
    [
      'member day activity',
      () =>
        external.getExternalMemberDayActivity(WORKSPACE_ID, 'Asia/Manila', {
          user: CALLER_EMAIL,
          date: '2026-11-30',
        } as never),
    ],
    [
      'DTR integration',
      () =>
        external.getExternalDtrIntegration(WORKSPACE_ID, 'Asia/Manila', {
          user: CALLER_EMAIL,
          date: '2026-11-30',
        } as never),
    ],
  ]

  it.each(reads)('%s selects no whole rows', async (_name, read) => {
    seed({ time_entries: fixture.entries.slice(0, 20) })
    state.aggregates.count = () => 123
    await read()
    expectNoWideRows(state.statements)
    for (const s of state.statements) {
      for (const keys of Object.values(s.nested)) {
        expect(keys.length).toBeGreaterThan(0)
      }
    }
  })

  it('keeps the exact pagination total and the tag lookup', async () => {
    seed({ time_entries: fixture.entries.slice(0, 20) })
    state.aggregates.count = () => 987
    const result = (await external.listExternalTimeEntries(WORKSPACE_ID, {
      ...query,
      sortBy: 'startedAt',
      billable: true,
    } as never)) as { total: number; data: { tagIds: string[]; id: string }[] }
    expect(result.total).toBe(987)
    expect(on('time_entry_tags')).toHaveLength(1)
    for (const row of result.data) {
      expect(row.tagIds).toEqual(tagIdsFor(fixture, row.id))
    }
  })
})
