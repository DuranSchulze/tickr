import { beforeEach, describe, expect, it, vi } from 'vitest'
import { timeEntries, timerReminderEmails } from '#/db/schema'

/**
 * Timer reminder milestones. The database is mocked: `select().from(table)`
 * resolves to the rows queued for that table, and inserts are recorded.
 */
const state = vi.hoisted(() => ({
  selects: new Map<unknown, unknown[]>(),
  inserts: [] as Array<{ table: unknown; values: unknown }>,
  sent: [] as Array<{ milestoneHours: number }>,
}))

vi.mock('@tanstack/react-start/server-only', () => ({}))
vi.mock('#/db', () => {
  const selectChain = (table: unknown) => {
    const self: Record<string, unknown> = {}
    for (const method of ['where', 'innerJoin', 'leftJoin'])
      self[method] = () => self
    self.then = (resolve: (rows: unknown[]) => unknown) =>
      resolve(state.selects.get(table) ?? [])
    return self
  }
  const insert = (table: unknown) => ({
    values: (values: unknown) => ({
      onConflictDoNothing: async () => {
        state.inserts.push({ table, values })
      },
    }),
  })
  return { db: { select: () => ({ from: selectChain }), insert } }
})
vi.mock('../mailer', () => ({
  sendTimerReminderEmail: vi.fn(async (input: { milestoneHours: number }) => {
    state.sent.push(input)
  }),
}))

const { sendTimerReminders } = await import('../tracker/timer-reminders.server')

const NOW = new Date('2026-12-02T12:00:00Z')

function runningFor(hours: number) {
  return {
    entryId: 'entry-1',
    workspaceId: 'ws-1',
    workspaceName: 'Acme',
    timezone: 'Asia/Manila',
    workspaceMemberId: 'member-1',
    memberEmail: 'member@example.test',
    memberName: 'Member',
    description: 'Work',
    startedAt: new Date(NOW.getTime() - hours * 3600 * 1000),
    projectName: null,
    taskName: null,
    clientName: null,
  }
}

function recordedKinds() {
  return state.inserts.flatMap((i) =>
    (i.values as Array<{ kind: string }>).map((v) => v.kind),
  )
}

beforeEach(() => {
  state.selects.clear()
  state.inserts = []
  state.sent = []
})

describe('sendTimerReminders', () => {
  it('sends only the highest overdue milestone and records the lower ones', async () => {
    state.selects.set(timeEntries, [runningFor(9)])

    const result = await sendTimerReminders(NOW)

    expect(state.sent.map((s) => s.milestoneHours)).toEqual([8])
    expect(recordedKinds()).toEqual(['4h', '6h', '8h'])
    expect(result.sent).toBe(1)
  })

  it('sends the next milestone when earlier ones were already sent', async () => {
    state.selects.set(timeEntries, [runningFor(6.5)])
    state.selects.set(timerReminderEmails, [
      { timeEntryId: 'entry-1', kind: '4h' },
    ])

    await sendTimerReminders(NOW)

    expect(state.sent.map((s) => s.milestoneHours)).toEqual([6])
    expect(recordedKinds()).toEqual(['6h'])
  })

  it('sends nothing when every reached milestone was already sent', async () => {
    state.selects.set(timeEntries, [runningFor(5)])
    state.selects.set(timerReminderEmails, [
      { timeEntryId: 'entry-1', kind: '4h' },
    ])

    const result = await sendTimerReminders(NOW)

    expect(state.sent).toEqual([])
    expect(result.skippedAlreadySent).toBe(1)
  })

  it('sends nothing before the first milestone', async () => {
    state.selects.set(timeEntries, [runningFor(3.9)])

    await sendTimerReminders(NOW)

    expect(state.sent).toEqual([])
    expect(state.inserts).toEqual([])
  })
})
