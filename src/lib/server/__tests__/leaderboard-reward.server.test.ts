import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Logging-reward leaderboard server checks (TIM-1). The database is mocked:
 * `select().from(table)` resolves to the next queued result for that table
 * (or throws when a failure is queued), and every read/write is recorded so
 * tests can assert which tables a request touched.
 */
const state = vi.hoisted(() => ({
  selects: new Map<unknown, unknown[]>(),
  log: [] as Array<{ op: string; table: unknown; values?: unknown }>,
}))

vi.mock('#/db', () => {
  const chain = (table: unknown) => {
    const self: Record<string, unknown> = {}
    for (const method of [
      'where',
      'limit',
      'orderBy',
      'groupBy',
      'leftJoin',
      'innerJoin',
    ])
      self[method] = () => self
    self.then = (
      resolve: (rows: unknown) => unknown,
      reject: (error: unknown) => unknown,
    ) => {
      state.log.push({ op: 'select', table })
      const next = state.selects.get(table)?.shift()
      if (next instanceof Error) return reject(next)
      return resolve(next ?? [])
    }
    return self
  }
  const write = (op: string, table: unknown, values?: unknown) => {
    const result: Record<string, unknown> = {
      then: (resolve: (v: unknown) => unknown) => {
        state.log.push({ op, table, values })
        return resolve(undefined)
      },
    }
    result.onConflictDoNothing = () => result
    result.onConflictDoUpdate = () => result
    result.where = () => result
    return result
  }
  return {
    db: {
      select: () => ({ from: chain }),
      insert: (table: unknown) => ({
        values: (values: unknown) => write('insert', table, values),
      }),
      delete: (table: unknown) => write('delete', table),
      execute: async () => ({ rows: [] }),
    },
  }
})

const access = vi.hoisted(() => ({
  current: {
    workspace: {
      id: 'ws1',
      timezone: 'Asia/Manila',
      expectedDailyHours: '8.00',
      payrollCutoffDays: [15],
    },
    member: { id: 'm1' },
  } as Record<string, any>,
}))
vi.mock('../workspace-access.server', () => ({
  requireWorkspaceAccess: vi.fn(async () => access.current),
}))

const leave = vi.hoisted(() => ({ map: new Map<string, Set<string>>() }))
vi.mock('../tracker/leaderboard-eligibility.server', () => ({
  loadPeriodLeave: vi.fn(async () => leave.map),
}))

const schema = await import('#/db/schema')
const rollups = await import('../tracker/leaderboard-rollups.server')
const cache = await import('../tracker/leaderboard-cache.server')
const board = await import('../tracker/leaderboard.server')
const { handleLeaderboardRollupsCron } =
  await import('../../../routes/api/cron/leaderboard-rollups')

function queue(table: unknown, ...results: unknown[]) {
  state.selects.set(table, [...(state.selects.get(table) ?? []), ...results])
}

function tablesSelected() {
  return state.log.filter((e) => e.op === 'select').map((e) => e.table)
}

beforeEach(() => {
  state.selects.clear()
  state.log.length = 0
  leave.map = new Map()
  cache.clearLeaderboardCache()
  access.current.member = { id: 'm1' }
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('local-day mapping (REQ-2, REQ-4, REQ-7)', () => {
  it('maps an entry just after local midnight to the local day, not the UTC day', () => {
    const target = rollups.leaderboardDayForEntry(
      {
        workspaceId: 'ws1',
        workspaceMemberId: 'm1',
        startedAt: new Date('2026-09-02T16:30:00.000Z'), // 00:30 Sep 3 Manila
      },
      'Asia/Manila',
    )
    expect(target.localDate).toBe('2026-09-03')
  })

  it('local day bounds are the workspace-local midnights', () => {
    const { start, endExclusive } = rollups.localDayBounds(
      '2026-09-03',
      'Asia/Manila',
    )
    expect(start.toISOString()).toBe('2026-09-02T16:00:00.000Z')
    expect(endExclusive.toISOString()).toBe('2026-09-03T16:00:00.000Z')
  })

  it('refreshes both local days when an edit moves an entry across local midnight', async () => {
    queue(schema.workspaces, [{ id: 'ws1', timezone: 'Asia/Manila' }])
    queue(schema.timeEntries, [{ entryCount: 0 }], [{ entryCount: 0 }])
    await rollups.safeRefreshLeaderboardForEntries([
      {
        workspaceId: 'ws1',
        workspaceMemberId: 'm1',
        startedAt: new Date('2026-09-02T15:30:00.000Z'), // 23:30 Sep 2
      },
      {
        workspaceId: 'ws1',
        workspaceMemberId: 'm1',
        startedAt: new Date('2026-09-02T16:30:00.000Z'), // 00:30 Sep 3
      },
    ])
    const enqueued = state.log
      .filter(
        (e) =>
          e.op === 'insert' && e.table === schema.pendingLeaderboardRollups,
      )
      .map((e) => (e.values as { localDate: string }).localDate)
      .sort()
    expect(enqueued).toEqual(['2026-09-02', '2026-09-03'])
  })
})

describe('repair (REQ-7)', () => {
  it('leaves a pending row when a recompute fails, and the cron drains it', async () => {
    queue(schema.workspaces, [{ id: 'ws1', timezone: 'Asia/Manila' }])
    queue(schema.timeEntries, new Error('db down'))
    await rollups.safeRefreshLeaderboardForEntries([
      {
        workspaceId: 'ws1',
        workspaceMemberId: 'm1',
        startedAt: new Date('2026-09-03T02:00:00.000Z'),
      },
    ])
    expect(
      state.log.some(
        (e) =>
          e.op === 'insert' && e.table === schema.pendingLeaderboardRollups,
      ),
    ).toBe(true)
    expect(
      state.log.some(
        (e) =>
          e.op === 'delete' && e.table === schema.pendingLeaderboardRollups,
      ),
    ).toBe(false)

    state.log.length = 0
    queue(schema.pendingLeaderboardRollups, [
      { workspaceId: 'ws1', workspaceMemberId: 'm1', localDate: '2026-09-03' },
    ])
    queue(schema.workspaces, [{ id: 'ws1', timezone: 'Asia/Manila' }])
    queue(schema.timeEntries, [
      {
        trackedSeconds: 3600,
        manualSeconds: 0,
        timerSeconds: 3600,
        entryCount: 1,
        lastCompletedAt: '2026-09-03T03:00:00.000Z',
        lastEndedAt: '2026-09-03T03:00:00.000Z',
      },
    ])
    vi.stubEnv('CRON_SECRET', 'secret')
    const response = await handleLeaderboardRollupsCron(
      new Request('http://x/api/cron/leaderboard-rollups', {
        headers: { authorization: 'Bearer secret' },
      }),
    )
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ processed: 1, failed: 0 })
    expect(
      state.log.some(
        (e) => e.op === 'insert' && e.table === schema.leaderboardMemberDaily,
      ),
    ).toBe(true)
    expect(
      state.log.some(
        (e) =>
          e.op === 'delete' && e.table === schema.pendingLeaderboardRollups,
      ),
    ).toBe(true)
  })

  it('rejects the cron without the right bearer', async () => {
    vi.stubEnv('CRON_SECRET', 'secret')
    const missing = await handleLeaderboardRollupsCron(
      new Request('http://x/api/cron/leaderboard-rollups'),
    )
    const wrong = await handleLeaderboardRollupsCron(
      new Request('http://x/api/cron/leaderboard-rollups', {
        headers: { authorization: 'Bearer nope' },
      }),
    )
    expect(missing.status).toBe(401)
    expect(wrong.status).toBe(401)
  })
})

describe('cache keying (REQ-7)', () => {
  const base = {
    workspaceId: 'ws1',
    formula: 'reward',
    periodStart: '2026-09-01',
    periodEnd: '2026-09-15',
    timezone: 'Asia/Manila',
    expectedDailyHours: 8,
    payrollCutoffDays: [15],
  }

  it('changes when expected hours, cutoffs, or timezone change', () => {
    const key = cache.leaderboardCacheKey(base)
    expect(
      cache.leaderboardCacheKey({ ...base, expectedDailyHours: 7 }),
    ).not.toBe(key)
    expect(
      cache.leaderboardCacheKey({ ...base, payrollCutoffDays: [10, 25] }),
    ).not.toBe(key)
    expect(cache.leaderboardCacheKey({ ...base, timezone: 'UTC' })).not.toBe(
      key,
    )
  })

  it('expires after the TTL and is dropped per workspace', () => {
    const key = cache.leaderboardCacheKey(base)
    cache.writeLeaderboardCache(key, { ok: true }, 0)
    expect(cache.readLeaderboardCache(key, 1_000)).toEqual({ ok: true })
    expect(
      cache.readLeaderboardCache(key, cache.LEADERBOARD_CACHE_TTL_MS + 1),
    ).toBeNull()
    cache.writeLeaderboardCache(key, { ok: true }, 0)
    cache.invalidateLeaderboardCache('ws1')
    expect(cache.readLeaderboardCache(key, 1_000)).toBeNull()
  })
})

// Sep 2026, Manila. "now" is Sep 10 10:00 local, so Sep 1–8 have closed.
const NOW = new Date('2026-09-10T02:00:00.000Z')

// Default daily-report break allowance is 0.5 h, so a weekday expects 7.5 h.
function fullDay(memberId: string, localDate: string, seconds = 8 * 3600) {
  const end = new Date(`${localDate}T10:00:00.000Z`) // 18:00 local
  return {
    workspaceMemberId: memberId,
    localDate,
    trackedSeconds: seconds,
    lastCompletedAt: end,
    lastEndedAt: end,
  }
}

const MEMBERS = [
  {
    id: 'm1',
    email: 'a@x',
    joinedAt: new Date('2026-01-01'),
    userName: 'Alice',
    userImage: null,
  },
  {
    id: 'm2',
    email: 'b@x',
    joinedAt: new Date('2026-01-01'),
    userName: 'Beto',
    userImage: null,
  },
  {
    id: 'm3',
    email: 'c@x',
    joinedAt: new Date('2026-01-01'),
    userName: 'Cara',
    userImage: null,
  },
]
const WEEKDAYS = [
  '2026-09-01',
  '2026-09-02',
  '2026-09-03',
  '2026-09-04',
  '2026-09-07',
  '2026-09-08',
]

function seedRewardReads() {
  queue(schema.leaderboardMemberDaily, [
    ...WEEKDAYS.map((d) => fullDay('m1', d)),
    ...WEEKDAYS.map((d) => fullDay('m2', d)),
    ...WEEKDAYS.map((d) => fullDay('m3', d, 3.75 * 3600)), // 50% coverage
  ])
  queue(schema.workspaceMembers, MEMBERS)
}

describe('reward standings (REQ-4, REQ-6, REQ-7)', () => {
  it('reads only the rollup table, shares ranks, and excludes leave', async () => {
    seedRewardReads()
    leave.map = new Map([['m3', new Set(['2026-09-02'])]])
    vi.stubEnv('LEADERBOARD_REWARD_PILOT', 'true')
    const result = await board.getWorkspaceRewardLeaderboard({ now: NOW })

    expect(tablesSelected()).not.toContain(schema.timeEntries)
    expect(result.formula).toBe('reward')
    expect(result.pilot).toBe(true)
    expect(result.top.map((e) => [e.displayName, e.rank, e.score])).toEqual([
      ['Alice', 1, 100],
      ['Beto', 1, 100],
      ['Cara', 3, 65],
    ])
    expect(result.you?.memberId).toBe('m1')
    expect(result.you?.provisional).toBe(false)
  })

  it('caches workspace standings but derives "you" per viewer', async () => {
    seedRewardReads()
    await board.getWorkspaceRewardLeaderboard({ now: NOW })
    const readsAfterFirst = tablesSelected().length

    access.current.member = { id: 'm3' }
    const second = await board.getWorkspaceRewardLeaderboard({ now: NOW })
    expect(tablesSelected().length).toBe(readsAfterFirst) // served from cache
    expect(second.you?.memberId).toBe('m3')
    expect(second.yourDays?.counted.length).toBeGreaterThan(0)
  })

  it('falls back to the KPI board when the rollup is empty but entries exist', async () => {
    queue(schema.leaderboardMemberDaily, [])
    queue(schema.workspaceMembers, MEMBERS)
    queue(schema.timeEntries, [{ id: 'e1' }]) // probe: entries exist
    queue(schema.timeEntries, []) // KPI board's entry read
    queue(schema.workspaceMembers, [])
    const result = await board.getWorkspaceRewardLeaderboard({ now: NOW })
    expect(result.formula).toBeUndefined()
    expect(console.warn).toHaveBeenCalled()
  })
})

describe('pilot isolation (REQ-9)', () => {
  it('with the flag off returns exactly the KPI board', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
    vi.stubEnv('LEADERBOARD_REWARD_PILOT', '')
    const entries = [
      {
        workspaceMemberId: 'm1',
        startedAt: new Date('2026-09-01T01:00:00.000Z'),
        endedAt: new Date('2026-09-01T08:00:00.000Z'),
        durationSeconds: 7 * 3600,
        createdAt: new Date('2026-09-01T01:00:00.000Z'),
        entrySource: 'TIMER',
      },
    ]
    queue(schema.timeEntries, entries, entries)
    queue(schema.workspaceMembers, MEMBERS, MEMBERS)
    const viaDispatcher = await board.getWorkspaceLeaderboard()
    const direct = await board.getWorkspaceKpiLeaderboard()
    vi.useRealTimers()
    expect(viaDispatcher).toEqual(direct)
    expect(viaDispatcher.totalRanked).toBe(1)
    expect(viaDispatcher.formula).toBeUndefined()
    expect(tablesSelected()).not.toContain(schema.leaderboardMemberDaily)
  })

  it('reads the pilot flag strictly', () => {
    expect(
      board.isRewardPilotEnabled({ LEADERBOARD_REWARD_PILOT: 'true' }),
    ).toBe(true)
    expect(board.isRewardPilotEnabled({ LEADERBOARD_REWARD_PILOT: '1' })).toBe(
      false,
    )
    expect(board.isRewardPilotEnabled({})).toBe(false)
  })
})
