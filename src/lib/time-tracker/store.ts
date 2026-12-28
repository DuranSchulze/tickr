import { getLocalDateKey, parseLocalDateKey } from './dates'
import type { TimeEntry, ViewMode } from './types'

export function getEntrySeconds(entry: TimeEntry, tick = Date.now()) {
  if (entry.endedAt) {
    return entry.durationSeconds
  }

  return Math.max(0, (tick - new Date(entry.startedAt).getTime()) / 1000)
}

export function formatDuration(seconds: number) {
  const safeSeconds = Math.max(0, Math.floor(seconds))
  const hours = Math.floor(safeSeconds / 3600)
  const minutes = Math.floor((safeSeconds % 3600) / 60)
  const remainder = safeSeconds % 60

  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`
}

/**
 * DD:HH:MM:SS — days roll past 24h so long durations stay exact.
 * Shared by analytics and reports so both pages render durations the same way.
 */
export function formatDurationDdhms(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds))
  const days = Math.floor(safe / 86400)
  const hours = Math.floor((safe % 86400) / 3600)
  const minutes = Math.floor((safe % 3600) / 60)
  const secs = safe % 60
  return [days, hours, minutes, secs]
    .map((part) => String(part).padStart(2, '0'))
    .join(':')
}

export function formatDurationPrecise(seconds: number) {
  const safe = Math.max(0, seconds)
  const totalMs = Math.floor(safe * 1000)
  const hours = Math.floor(totalMs / 3_600_000)
  const minutes = Math.floor((totalMs % 3_600_000) / 60_000)
  const secs = Math.floor((totalMs % 60_000) / 1000)
  const centis = Math.floor((totalMs % 1000) / 10)

  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}:${String(centis).padStart(2, '0')}`
}

export function formatHours(seconds: number) {
  return `${(seconds / 3600).toFixed(2)}h`
}

export function getViewRange(view: ViewMode, date = new Date()) {
  const start = new Date(date)
  start.setHours(0, 0, 0, 0)

  if (view === 'week') {
    const day = start.getDay()
    const offset = day === 0 ? -6 : 1 - day
    start.setDate(start.getDate() + offset)
  }

  if (view === 'month') {
    start.setDate(1)
  }

  const end = new Date(start)

  if (view === 'day') {
    end.setDate(start.getDate() + 1)
  } else if (view === 'week') {
    end.setDate(start.getDate() + 7)
  } else {
    end.setMonth(start.getMonth() + 1)
  }

  return { start, end }
}

export function moveViewDate(
  view: ViewMode,
  dateKey: string,
  direction: -1 | 1,
): string {
  const date = parseLocalDateKey(dateKey)

  if (view === 'day') {
    date.setDate(date.getDate() + direction)
  } else if (view === 'week') {
    date.setDate(date.getDate() + direction * 7)
  } else {
    date.setMonth(date.getMonth() + direction)
  }

  return getLocalDateKey(date)
}

export function formatViewRangeLabel(view: ViewMode, dateKey: string): string {
  const { start, end } = getViewRange(view, parseLocalDateKey(dateKey))
  const inclusiveEnd = new Date(end.getTime() - 1)

  if (view === 'day') {
    return start.toLocaleDateString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    })
  }

  if (view === 'month') {
    return start.toLocaleDateString(undefined, {
      month: 'long',
      year: 'numeric',
    })
  }

  return `${start.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  })} – ${inclusiveEnd.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })}`
}

export function entryOverlapsRange(
  entry: Pick<TimeEntry, 'startedAt' | 'endedAt'>,
  start: Date,
  end: Date,
  now = new Date(),
) {
  const entryStart = new Date(entry.startedAt)
  const entryEnd = entry.endedAt ? new Date(entry.endedAt) : now
  return entryStart < end && entryEnd >= start
}

export function getEntrySecondsInRange(
  entry: Pick<TimeEntry, 'startedAt' | 'endedAt'>,
  start: Date,
  end: Date,
  now = new Date(),
) {
  const entryStart = Math.max(
    new Date(entry.startedAt).getTime(),
    start.getTime(),
  )
  const entryEnd = Math.min(
    entry.endedAt ? new Date(entry.endedAt).getTime() : now.getTime(),
    end.getTime(),
  )
  return Math.max(0, (entryEnd - entryStart) / 1000)
}

/** Use recorded durations for completed entries, prorated across day boundaries. */
export function getRecordedEntrySecondsInRange(
  entry: TimeEntry,
  start: Date,
  end: Date,
  now = new Date(),
) {
  const overlap = getEntrySecondsInRange(entry, start, end, now)
  if (!entry.endedAt || overlap === 0) return overlap
  const elapsed =
    (new Date(entry.endedAt).getTime() - new Date(entry.startedAt).getTime()) /
    1000
  return getEntrySeconds(entry) * (overlap / elapsed)
}

export function formatCompactDuration(seconds: number): string {
  if (seconds === 0) return '—'
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  if (h === 0) return `${m}m`
  if (m === 0) return `${h}h`
  return `${h}h ${m}m`
}
