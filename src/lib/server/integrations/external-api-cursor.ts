import type { z } from 'zod'

export const TIME_ENTRY_SORTS = [
  'startedAt',
  'createdAt',
  'updatedAt',
  'durationSeconds',
] as const

/**
 * Position of the last entry on a page. `value` is the entry's sort value as
 * text, because timestamps have microseconds that a JavaScript Date drops.
 */
export type TimeEntryCursor = {
  sortBy: (typeof TIME_ENTRY_SORTS)[number]
  sortDir: 'asc' | 'desc'
  value: string
  id: string
}

/**
 * Converts a sort value exactly as Postgres returned it, for example
 * `2026-03-01 08:00:00.123456+08`, to UTC text that keeps the microseconds.
 */
export function toCursorValue(
  sortBy: TimeEntryCursor['sortBy'],
  raw: string | number,
): string {
  if (sortBy === 'durationSeconds') return String(raw)
  const match =
    /^(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d:\d\d)(?:\.(\d{1,6}))?(Z|[+-]\d\d(?::?\d\d)?)$/.exec(
      String(raw),
    )
  if (!match) throw new Error('Unexpected timestamp format from the database')
  const [, date, time, fraction = '', zone] = match
  const offset = /^[+-]\d\d$/.test(zone) ? `${zone}:00` : zone
  const seconds = new Date(`${date}T${time}${offset}`).toISOString()
  return `${seconds.slice(0, 19)}.${fraction.padEnd(6, '0')}Z`
}

export function encodeTimeEntryCursor(cursor: TimeEntryCursor): string {
  const { sortBy, sortDir, value, id } = cursor
  return Buffer.from(JSON.stringify([sortBy, sortDir, value, id])).toString(
    'base64url',
  )
}

function isSortValue(sortBy: string, value: string) {
  if (sortBy === 'durationSeconds') {
    return /^-?\d{1,10}$/.test(value) && Math.abs(Number(value)) < 2 ** 31
  }
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/.test(value)) return false
  // Date rolls 30 February over to March, where Postgres would throw.
  const date = new Date(value)
  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 19) === value.slice(0, 19)
  )
}

/** Returns null for anything this API could not have issued. */
export function decodeTimeEntryCursor(cursor: string): TimeEntryCursor | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'))
  } catch {
    return null
  }
  if (!Array.isArray(parsed) || parsed.length !== 4) return null
  const [sortBy, sortDir, value, id] = parsed as unknown[]
  const knownSort = TIME_ENTRY_SORTS.find((sort) => sort === sortBy)
  if (!knownSort || (sortDir !== 'asc' && sortDir !== 'desc')) return null
  if (typeof value !== 'string' || !isSortValue(knownSort, value)) return null
  if (typeof id !== 'string' || !/^[\x21-\x7e]{1,30}$/.test(id)) return null
  return { sortBy: knownSort, sortDir, value, id }
}

/** Zod transform for the `cursor` query parameter. */
export function parseCursorParameter(
  value: string,
  context: z.RefinementCtx,
): TimeEntryCursor {
  const cursor = decodeTimeEntryCursor(value)
  if (cursor) return cursor
  context.addIssue({
    code: 'custom',
    message: 'cursor is invalid. Use pagination.nextCursor unchanged.',
  })
  return { sortBy: 'startedAt', sortDir: 'asc', value: '', id: '' }
}
