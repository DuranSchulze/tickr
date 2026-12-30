import { timeEntries } from '#/db/schema'
import type { TimeEntry } from '#/lib/time-tracker/types'
import { toIso } from './dates'

/**
 * The `time_entries` columns the tracker's `TimeEntry` is built from. Read
 * paths that return `TimeEntry` select exactly these so location, device, and
 * audit columns never leave the database for a dashboard load.
 */
export const timeEntryListColumns = {
  id: timeEntries.id,
  workspaceMemberId: timeEntries.workspaceMemberId,
  description: timeEntries.description,
  projectId: timeEntries.projectId,
  taskId: timeEntries.taskId,
  billable: timeEntries.billable,
  overtime25: timeEntries.overtime25,
  startedAt: timeEntries.startedAt,
  endedAt: timeEntries.endedAt,
  durationSeconds: timeEntries.durationSeconds,
  notes: timeEntries.notes,
  entrySource: timeEntries.entrySource,
  createdAt: timeEntries.createdAt,
} as const

export type TimeEntryListRow = {
  [K in keyof typeof timeEntryListColumns]: (typeof timeEntries.$inferSelect)[K]
}

export function toTrackerTimeEntry(
  entry: TimeEntryListRow,
  tagIds: string[],
): TimeEntry {
  return {
    id: entry.id,
    workspaceMemberId: entry.workspaceMemberId,
    description: entry.description,
    projectId: entry.projectId ?? '',
    taskId: entry.taskId ?? null,
    tagIds,
    billable: entry.billable,
    overtime25: entry.overtime25,
    startedAt: entry.startedAt.toISOString(),
    endedAt: toIso(entry.endedAt),
    durationSeconds: entry.durationSeconds,
    notes: entry.notes ?? '',
    entrySource: entry.entrySource,
    createdAt: entry.createdAt.toISOString(),
  }
}
