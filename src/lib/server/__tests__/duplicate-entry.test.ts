import { beforeEach, describe, expect, it, vi } from 'vitest'

/** TIM-25: Duplicate is a true copy at the original's date and time. */
const state = vi.hoisted(() => ({
  selects: new Map<unknown, unknown[][]>(),
  inserts: [] as Array<{ table: unknown; values: unknown }>,
}))

const CREATED_AT = new Date('2026-12-18T03:00:00.000Z')

vi.mock('#/db', () => {
  const selectChain = (table: unknown) => {
    const self: Record<string, unknown> = {}
    for (const method of ['where', 'limit']) self[method] = () => self
    self.then = (resolve: (rows: unknown[]) => unknown) =>
      resolve(state.selects.get(table)?.shift() ?? [])
    return self
  }
  const insert = (table: unknown) => ({
    values: (values: unknown) => {
      state.inserts.push({ table, values })
      return {
        returning: async () => [
          { ...(values as object), id: 'entry-copy', createdAt: CREATED_AT },
        ],
        then: (resolve: (v: unknown) => unknown) => resolve(undefined),
      }
    },
  })
  return { db: { select: () => ({ from: selectChain }), insert } }
})

vi.mock('../workspace-access.server', () => ({
  requireWorkspaceMembership: vi.fn(async () => ({
    workspace: { id: 'ws1', locationTrackingEnabled: false },
    member: { id: 'm1' },
    user: { id: 'u1', email: 'me@example.com' },
  })),
}))
vi.mock('../tracker/shared/catalogs.server', () => ({
  assertWorkspaceCatalogs: vi.fn(async () => undefined),
}))
vi.mock('../tracker/shared/origin.server', () => ({
  captureEntryOrigin: () => ({}),
}))
const analytics = vi.hoisted(() => vi.fn(async () => undefined))
vi.mock('../tracker/analytics-rollups.server', () => ({
  safeRefreshAnalyticsRollups: analytics,
  entryRollupTarget: (entry: { startedAt: Date }) => ({
    startedAt: entry.startedAt,
  }),
}))
const leaderboard = vi.hoisted(() => vi.fn(async () => undefined))
vi.mock('../tracker/leaderboard-rollups.server', () => ({
  safeRefreshLeaderboardForEntries: leaderboard,
}))

const { duplicateEntry } = await import('../tracker/timer.server')
const { timeEntries, timeEntryTags } = await import('#/db/schema')

const copied = {
  workspaceId: 'ws1',
  workspaceMemberId: 'm1',
  description: 'Site visit',
  projectId: 'p1',
  taskId: 'task1',
  billable: true,
  overtime25: true,
  startedAt: new Date('2026-11-27T01:05:12.345Z'),
  endedAt: new Date('2026-11-27T01:35:12.345Z'),
  durationSeconds: 1800,
  notes: 'Brought the forms',
  ipAddress: '203.0.113.7',
  location: 'Manila',
  latitude: 14.6,
  longitude: 121,
  locationSource: 'device',
  locationAccuracyM: 12,
  userAgent: 'test-agent',
}

const original = {
  ...copied,
  id: 'entry-1',
  entrySource: 'TIMER',
  clientMutationId: 'mutation-1',
  createdAt: new Date('2026-11-27T01:05:12.345Z'),
  updatedAt: new Date('2026-11-27T01:35:12.345Z'),
}

beforeEach(() => {
  state.selects.clear()
  state.inserts = []
  analytics.mockClear()
  leaderboard.mockClear()
})

describe('duplicateEntry', () => {
  it('copies the exact schedule, details, and tags as a MANUAL entry', async () => {
    state.selects.set(timeEntries, [[original]])
    state.selects.set(timeEntryTags, [[{ tagId: 't1' }, { tagId: 't2' }]])

    const result = await duplicateEntry({ id: 'entry-1' })

    expect(state.inserts).toEqual([
      { table: timeEntries, values: { ...copied, entrySource: 'MANUAL' } },
      {
        table: timeEntryTags,
        values: [
          { timeEntryId: 'entry-copy', tagId: 't1' },
          { timeEntryId: 'entry-copy', tagId: 't2' },
        ],
      },
    ])
    expect(result).toMatchObject({
      id: 'entry-copy',
      startedAt: '2026-11-27T01:05:12.345Z',
      endedAt: '2026-11-27T01:35:12.345Z',
      durationSeconds: 1800,
      overtime25: true,
      tagIds: ['t1', 't2'],
      entrySource: 'MANUAL',
      createdAt: CREATED_AT.toISOString(),
    })
  })

  it("refreshes rollups for the original entry's date", async () => {
    state.selects.set(timeEntries, [[original]])

    await duplicateEntry({ id: 'entry-1' })

    expect(analytics).toHaveBeenCalledWith([{ startedAt: copied.startedAt }])
    expect(leaderboard).toHaveBeenCalledWith([
      expect.objectContaining({ startedAt: copied.startedAt }),
    ])
  })

  it('rejects a running entry without inserting anything', async () => {
    state.selects.set(timeEntries, [
      [{ ...original, endedAt: null, durationSeconds: 0 }],
    ])

    await expect(duplicateEntry({ id: 'entry-1' })).rejects.toThrow(
      'Stop this timer before duplicating it.',
    )
    expect(state.inserts).toHaveLength(0)
  })
})
