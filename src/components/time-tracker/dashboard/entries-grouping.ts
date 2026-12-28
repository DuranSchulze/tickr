import { getLocalDateKey } from '#/lib/time-tracker/dates'

import type { TimeEntry } from '#/lib/time-tracker/types'
import { classifyEntryTimingIssue } from '#/lib/time-tracker/entry-timing'

export type TaskGroup = {
  key: string
  description: string
  projectId: string
  tagIds: string[]
  billable: boolean
  /** How many of the entries carry the 25% overtime label. */
  overtime25Count: number
  /** Oldest-created first. */
  entries: TimeEntry[]
  /** Most recently started entry; what the parent row shows and resumes. */
  latestEntry: TimeEntry
  completedSeconds: number
  totalSeconds: number
  runningEntry: TimeEntry | null
  affectedCount: number
}

export type DayGroup = {
  dateKey: string
  label: string
  taskGroups: TaskGroup[]
  completedSeconds: number
  runningEntry: TimeEntry | null
}

function taskGroupKey(entry: TimeEntry): string {
  return [
    entry.description.trim().toLowerCase(),
    entry.projectId,
    entry.tagIds.toSorted().join(','),
    String(entry.billable),
  ].join('|')
}

/**
 * Creation order, so a duplicate always lands below its source even though
 * both share the same start time. Rows without `createdAt` (offline copies
 * saved by an older client) fall back to their start time.
 */
function compareByCreation(a: TimeEntry, b: TimeEntry): number {
  return (
    Date.parse(a.createdAt ?? a.startedAt) -
      Date.parse(b.createdAt ?? b.startedAt) ||
    Date.parse(a.startedAt) - Date.parse(b.startedAt) ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  )
}

function groupEntriesByTask(entries: TimeEntry[]): TaskGroup[] {
  const map = new Map<string, TimeEntry[]>()
  for (const entry of entries) {
    const key = taskGroupKey(entry)
    if (!map.has(key)) map.set(key, [])
    map.get(key)!.push(entry)
  }
  return Array.from(map.entries()).map(([key, groupEntries]) => {
    const sorted = groupEntries.toSorted(compareByCreation)
    const latestEntry = sorted.reduce((latest, entry) =>
      Date.parse(entry.startedAt) >= Date.parse(latest.startedAt)
        ? entry
        : latest,
    )
    const completedSeconds = sorted
      .filter((entry) => !!entry.endedAt)
      .reduce((sum, entry) => sum + entry.durationSeconds, 0)
    const totalSeconds = sorted.reduce((sum, e) => sum + e.durationSeconds, 0)
    return {
      key,
      description: latestEntry.description,
      projectId: latestEntry.projectId,
      tagIds: latestEntry.tagIds,
      billable: latestEntry.billable,
      overtime25Count: sorted.filter((entry) => entry.overtime25).length,
      entries: sorted,
      latestEntry,
      completedSeconds,
      totalSeconds,
      runningEntry: sorted.find((e) => !e.endedAt) ?? null,
      affectedCount: sorted.filter(classifyEntryTimingIssue).length,
    }
  })
}

function formatDayLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number)
  const date = new Date(y, m - 1, d)
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const yesterday = new Date(today)
  yesterday.setDate(today.getDate() - 1)

  if (date.getTime() === today.getTime()) return 'Today'
  if (date.getTime() === yesterday.getTime()) return 'Yesterday'

  const opts: Intl.DateTimeFormatOptions = {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }
  if (date.getFullYear() !== today.getFullYear()) opts.year = 'numeric'
  return date.toLocaleDateString(undefined, opts)
}

function startOfDay(date: Date): Date {
  const next = new Date(date)
  next.setHours(0, 0, 0, 0)
  return next
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date)
  next.setDate(next.getDate() + days)
  return next
}

function getEntryDisplayDateKeys(
  entry: TimeEntry,
  range?: { start: Date; end: Date },
): string[] {
  if (!range) return [getLocalDateKey(new Date(entry.startedAt))]

  const entryStart = new Date(entry.startedAt)
  const entryEnd = entry.endedAt ? new Date(entry.endedAt) : new Date()
  const start = startOfDay(entryStart > range.start ? entryStart : range.start)
  const endExclusive = entryEnd < range.end ? entryEnd : range.end
  const end = startOfDay(new Date(endExclusive.getTime() - 1))
  const keys: string[] = []

  for (let cursor = start; cursor <= end; cursor = addDays(cursor, 1)) {
    keys.push(getLocalDateKey(cursor))
  }

  return keys.length > 0 ? keys : [getLocalDateKey(entryStart)]
}

// The running entry is excluded from day grouping (it is pinned as its own
// row by DayGroupsList), so a day whose only entry is the running one would
// have no group at all. This ensures its day group exists so the list renders
// a header for it instead of pinning the row under an older day.
export function withActiveEntryDayGroup(
  groups: DayGroup[],
  activeEntry: TimeEntry | null | undefined,
): DayGroup[] {
  if (!activeEntry) return groups
  const dateKey = getLocalDateKey(new Date(activeEntry.startedAt))
  if (groups.some((group) => group.dateKey === dateKey)) return groups
  const group: DayGroup = {
    dateKey,
    label: formatDayLabel(dateKey),
    taskGroups: [],
    completedSeconds: 0,
    runningEntry: activeEntry,
  }
  return [...groups, group].sort((a, b) => b.dateKey.localeCompare(a.dateKey))
}

export function groupEntriesByDay(
  entries: TimeEntry[],
  range?: { start: Date; end: Date },
): DayGroup[] {
  const map = new Map<string, TimeEntry[]>()
  for (const entry of entries) {
    for (const key of getEntryDisplayDateKeys(entry, range)) {
      if (!map.has(key)) map.set(key, [])
      map.get(key)!.push(entry)
    }
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([dateKey, dayEntries]) => {
      const running = dayEntries.find((e) => !e.endedAt) ?? null
      const completedSeconds = dayEntries
        .filter((e) => !!e.endedAt)
        .reduce((sum, e) => sum + e.durationSeconds, 0)
      const taskGroups = groupEntriesByTask(dayEntries)
      return {
        dateKey,
        label: formatDayLabel(dateKey),
        taskGroups,
        completedSeconds,
        runningEntry: running,
      }
    })
}
