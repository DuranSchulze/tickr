import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/pglite'
import type { PgliteDatabase } from 'drizzle-orm/pglite'
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { timeEntries } from '#/db/schema'

/**
 * TIM-26: the 25% overtime label is stored beside `billable` and only changes
 * when a caller sends it. Runs against the real migrations.
 */
const database = vi.hoisted(() => ({ db: undefined as unknown }))
vi.mock('@tanstack/react-start/server-only', () => ({}))
vi.mock('#/db', () => ({
  get db() {
    return database.db
  },
}))
const access = vi.hoisted(() => ({
  workspace: { id: 'ws1', locationTrackingEnabled: false },
  member: { id: 'm1' },
  user: { id: 'u1', email: 'me@example.com' },
}))
vi.mock('../workspace-access.server', () => ({
  requireWorkspaceMembership: vi.fn(async () => access),
}))
vi.mock('../tracker/shared/catalogs.server', () => ({
  assertWorkspaceCatalogs: vi.fn(async () => undefined),
}))
vi.mock('../tracker/shared/origin.server', () => ({
  captureEntryOrigin: () => ({}),
}))
vi.mock('../tracker/audit/audit-logger.server', () => ({
  createAuditLog: vi.fn(),
}))
vi.mock('../tracker/analytics-rollups.server', () => ({
  safeRefreshAnalyticsRollups: vi.fn(async () => undefined),
  entryRollupTarget: () => ({}),
}))
vi.mock('../tracker/leaderboard-rollups.server', () => ({
  safeRefreshLeaderboardForEntries: vi.fn(async () => undefined),
}))

const { duplicateEntry, startTimer, stopTimer, updateActiveTimer } =
  await import('../tracker/timer.server')
const { createManualEntry, updateEntry } =
  await import('../tracker/manual-entries.server')
const {
  entryInputSchema,
  startTimerSchema,
  stopTimerSchema,
  updateActiveTimerSchema,
  updateEntrySchema,
} = await import('../tracker/shared/schemas')

let client: PGlite
let db: PgliteDatabase

beforeAll(async () => {
  client = new PGlite({ extensions: { pg_trgm } })
  const dir = join(process.cwd(), 'drizzle')
  const journal = JSON.parse(
    readFileSync(join(dir, 'meta/_journal.json'), 'utf8'),
  ) as { entries: Array<{ tag: string }> }
  for (const { tag } of journal.entries) {
    await client.exec(readFileSync(join(dir, `${tag}.sql`), 'utf8'))
  }
  // Only time entries matter here; skip seeding the tables they reference.
  await client.exec('set session_replication_role = replica')
  db = drizzle(client)
  database.db = db
}, 60_000)

afterAll(() => client.close())
beforeEach(() => client.exec('delete from time_entries'))

const details = {
  description: 'Payroll run',
  projectId: 'p1',
  taskId: null,
  tagIds: ['t1'],
  billable: true,
}
const times = {
  startedAt: '2026-12-21T10:00:00.000Z',
  endedAt: '2026-12-21T11:00:00.000Z',
  durationSeconds: 3600,
}

async function stored(id: string) {
  const [row] = await db
    .select({
      billable: timeEntries.billable,
      overtime25: timeEntries.overtime25,
    })
    .from(timeEntries)
    .where(eq(timeEntries.id, id))
  return row
}

it('follows a timer from start to stop', async () => {
  const entry = await startTimer(
    startTimerSchema.parse({ ...details, overtime25: true }),
  )
  expect(entry.overtime25).toBe(true)
  expect(await stored(entry.id)).toEqual({ billable: true, overtime25: true })

  // A caller that doesn't know the field leaves it alone.
  await updateActiveTimer(
    updateActiveTimerSchema.parse({ id: entry.id, ...details }),
  )
  expect((await stored(entry.id)).overtime25).toBe(true)

  await updateActiveTimer(
    updateActiveTimerSchema.parse({
      id: entry.id,
      ...details,
      overtime25: false,
    }),
  )
  expect(await stored(entry.id)).toEqual({ billable: true, overtime25: false })

  // On its own, the flag is enough to count as a stop override.
  const stopped = await stopTimer(
    stopTimerSchema.parse({ id: entry.id, overtime25: true }),
  )
  expect(stopped?.overtime25).toBe(true)
  expect(await stored(entry.id)).toEqual({ billable: true, overtime25: true })
})

it('defaults to off when it is not sent', async () => {
  const timer = await startTimer(startTimerSchema.parse(details))
  expect(timer.overtime25).toBe(false)
  const manual = await createManualEntry(
    entryInputSchema.parse({ ...details, ...times }),
  )
  expect(manual.overtime25).toBe(false)
})

it('saves, edits, and duplicates a manual entry', async () => {
  const entry = await createManualEntry(
    entryInputSchema.parse({ ...details, ...times, overtime25: true }),
  )
  expect(entry.overtime25).toBe(true)

  // The Analytics editor sends no value; the label must survive its edits.
  await updateEntry(
    updateEntrySchema.parse({ id: entry.id, ...details, ...times }),
  )
  expect((await stored(entry.id)).overtime25).toBe(true)

  const copy = await duplicateEntry({ id: entry.id })
  expect(await stored(copy.id)).toEqual({ billable: true, overtime25: true })

  await updateEntry(
    updateEntrySchema.parse({
      id: entry.id,
      ...details,
      ...times,
      overtime25: false,
    }),
  )
  expect(await stored(entry.id)).toEqual({ billable: true, overtime25: false })
  expect((await stored(copy.id)).overtime25).toBe(true)
})
