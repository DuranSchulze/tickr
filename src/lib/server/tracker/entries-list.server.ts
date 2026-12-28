import '@tanstack/react-start/server-only'
import { db } from '#/db'
import { timeEntries, timeEntryTags } from '#/db/schema'
import { and, desc, eq, gte, isNull, lt, or, sql } from 'drizzle-orm'
import type { TimeEntry } from '#/lib/time-tracker/types'
import { requireWorkspaceAccess } from '../workspace-access.server'
import { addUtcDays, parseDateOnly } from './shared/dates'
import {
  timeEntryListColumns,
  toTrackerTimeEntry,
} from './shared/time-entry-columns'

// No range-wide count: the only caller (`TimeTrackerDashboard`) pages by
// `nextCursor` and never read a total. Add an explicit opt-in flag if a
// caller ever needs one (.harness/database-fetching Q1).
export type PaginatedEntriesResult = {
  entries: TimeEntry[]
  nextCursor: string | null
}

// Tag ids ride along with each page row, so a page is one round trip. The
// lookup is backed by the (time_entry_id, tag_id) primary key. Every name is
// table-qualified: in a single-table select Drizzle renders bare column
// names, which would let the subquery resolve them against the wrong table.
const col = (table: typeof timeEntries | typeof timeEntryTags, name: string) =>
  sql`${table}.${sql.identifier(name)}`
export const entryTagIds = sql<unknown>`coalesce((select array_agg(${col(timeEntryTags, timeEntryTags.tagId.name)}) from ${timeEntryTags} where ${col(timeEntryTags, timeEntryTags.timeEntryId.name)} = ${col(timeEntries, timeEntries.id.name)}), '{}')`

/**
 * Drivers normally decode `varchar[]` into a string array; tolerate the raw
 * Postgres array literal (`{a,b}`) too so tags can never silently vanish.
 */
export function normalizeTagIds(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String)
  if (typeof value === 'string') {
    const inner = value.replace(/^\{|\}$/g, '')
    return inner === ''
      ? []
      : inner.split(',').map((id) => id.replace(/^"|"$/g, ''))
  }
  return []
}

export async function getPaginatedEntries(data: {
  cursor?: string
  limit: number
  startDate?: string
  endDate?: string
}): Promise<PaginatedEntriesResult> {
  const access = await requireWorkspaceAccess()
  const memberId = access.member.id
  const workspaceId = access.workspace.id
  const limit = Math.min(Math.max(1, data.limit), 100)

  const rangeConditions = [
    eq(timeEntries.workspaceId, workspaceId),
    eq(timeEntries.workspaceMemberId, memberId),
  ]

  if (data.startDate && data.endDate) {
    const rangeStart = parseDateOnly(data.startDate)
    const rangeEnd = addUtcDays(parseDateOnly(data.endDate), 1)
    rangeConditions.push(
      lt(timeEntries.startedAt, rangeEnd),
      or(gte(timeEntries.endedAt, rangeStart), isNull(timeEntries.endedAt))!,
    )
  }

  const pageConditions = [...rangeConditions]
  if (data.cursor) {
    const separator = data.cursor.indexOf('|')
    if (separator === -1) {
      // A dashboard opened before deployment may still hold a timestamp cursor.
      pageConditions.push(lt(timeEntries.startedAt, new Date(data.cursor)))
    } else {
      const startedAt = data.cursor.slice(0, separator)
      const id = data.cursor.slice(separator + 1)
      pageConditions.push(
        sql`(${timeEntries.startedAt}, ${timeEntries.id}) < (${startedAt}::timestamptz, ${id}::varchar)`,
      )
    }
  }

  const rawRows = await db
    .select({
      ...timeEntryListColumns,
      // PostgreSQL timestamps retain microseconds that a JavaScript Date drops.
      startedAt: sql<string>`to_char(${timeEntries.startedAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
      tagIds: entryTagIds,
    })
    .from(timeEntries)
    .where(and(...pageConditions))
    .orderBy(desc(timeEntries.startedAt), desc(timeEntries.id))
    .limit(limit + 1)

  const hasMore = rawRows.length > limit
  const rows = hasMore ? rawRows.slice(0, limit) : rawRows
  const lastRow = rows.at(-1)
  const nextCursor =
    hasMore && lastRow ? `${lastRow.startedAt}|${lastRow.id}` : null

  const entries: TimeEntry[] = rows.map(({ tagIds, ...entry }) =>
    toTrackerTimeEntry(
      { ...entry, startedAt: new Date(entry.startedAt) },
      normalizeTagIds(tagIds),
    ),
  )

  return {
    entries,
    nextCursor,
  }
}
