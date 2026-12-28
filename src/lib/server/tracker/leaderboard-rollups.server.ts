import { addDateKeyDays, dateKeyInTimeZone } from '#/lib/time-tracker/dates'
/**
 * Local-day rollup behind the logging-reward leaderboard (TIM-1).
 *
 * Rows are keyed by the entry's start date in the *workspace* timezone. The
 * existing analytics rollup targets (`entryRollupTarget`) are UTC dates, so
 * they are never reused here: every hook passes the entry's own `startedAt`
 * and this module maps it to the local day.
 *
 * Writes follow enqueue → recompute → dequeue. A failed recompute leaves a
 * `pending_leaderboard_rollups` row that the leaderboard-rollups cron drains.
 */
import { db } from '#/db'
import {
  leaderboardMemberDaily,
  pendingLeaderboardRollups,
  timeEntries,
  workspaces,
} from '#/db/schema'
import { and, asc, eq, gte, inArray, isNotNull, lt, sql } from 'drizzle-orm'

import { zonedDateTimeToUtc } from './shared/dates'
import { invalidateLeaderboardCache } from './leaderboard-cache.server'

export type LeaderboardEntryRef = {
  workspaceId: string
  workspaceMemberId: string
  startedAt: Date | string
}

export type LeaderboardDayTarget = {
  workspaceId: string
  workspaceMemberId: string
  localDate: string
}

function targetKey(target: LeaderboardDayTarget) {
  return `${target.workspaceId}:${target.workspaceMemberId}:${target.localDate}`
}

/** Instants bounding a workspace-local day: [start, endExclusive). */
export function localDayBounds(localDate: string, timezone: string) {
  return {
    start: zonedDateTimeToUtc(localDate, timezone),
    endExclusive: zonedDateTimeToUtc(addDateKeyDays(localDate, 1), timezone),
  }
}

/** The local day an entry belongs to (its start date in the workspace tz). */
export function leaderboardDayForEntry(
  entry: LeaderboardEntryRef,
  timezone: string,
): LeaderboardDayTarget {
  return {
    workspaceId: entry.workspaceId,
    workspaceMemberId: entry.workspaceMemberId,
    localDate: dateKeyInTimeZone(entry.startedAt, timezone),
  }
}

async function workspaceTimezones(workspaceIds: string[]) {
  const rows = await db
    .select({ id: workspaces.id, timezone: workspaces.timezone })
    .from(workspaces)
    .where(inArray(workspaces.id, workspaceIds))
  return new Map(rows.map((row) => [row.id, row.timezone]))
}

async function enqueueLeaderboardDay(target: LeaderboardDayTarget) {
  await db
    .insert(pendingLeaderboardRollups)
    .values(target)
    .onConflictDoNothing()
}

async function dequeueLeaderboardDay(target: LeaderboardDayTarget) {
  await db
    .delete(pendingLeaderboardRollups)
    .where(
      and(
        eq(pendingLeaderboardRollups.workspaceId, target.workspaceId),
        eq(
          pendingLeaderboardRollups.workspaceMemberId,
          target.workspaceMemberId,
        ),
        eq(pendingLeaderboardRollups.localDate, target.localDate),
      ),
    )
}

/**
 * Recompute one member's local day from `time_entries` (completed entries
 * started within the local day). Deletes the row when nothing remains.
 */
export async function recomputeLeaderboardMemberDay(
  target: LeaderboardDayTarget,
  timezone: string,
) {
  const { start, endExclusive } = localDayBounds(target.localDate, timezone)
  const [aggregate] = await db
    .select({
      trackedSeconds: sql<number>`coalesce(sum(greatest(${timeEntries.durationSeconds}, 0)), 0)::int`,
      manualSeconds: sql<number>`coalesce(sum(greatest(${timeEntries.durationSeconds}, 0)) filter (where ${timeEntries.entrySource} = 'MANUAL'), 0)::int`,
      timerSeconds: sql<number>`coalesce(sum(greatest(${timeEntries.durationSeconds}, 0)) filter (where ${timeEntries.entrySource} = 'TIMER'), 0)::int`,
      entryCount: sql<number>`count(*)::int`,
      lastCompletedAt: sql<
        string | null
      >`max(greatest(${timeEntries.createdAt}, ${timeEntries.endedAt}))`,
      lastEndedAt: sql<string | null>`max(${timeEntries.endedAt})`,
    })
    .from(timeEntries)
    .where(
      and(
        eq(timeEntries.workspaceId, target.workspaceId),
        eq(timeEntries.workspaceMemberId, target.workspaceMemberId),
        isNotNull(timeEntries.endedAt),
        gte(timeEntries.startedAt, start),
        lt(timeEntries.startedAt, endExclusive),
      ),
    )

  const keyMatch = and(
    eq(leaderboardMemberDaily.workspaceId, target.workspaceId),
    eq(leaderboardMemberDaily.workspaceMemberId, target.workspaceMemberId),
    eq(leaderboardMemberDaily.localDate, target.localDate),
  )

  if (!aggregate || Number(aggregate.entryCount) === 0) {
    await db.delete(leaderboardMemberDaily).where(keyMatch)
    return
  }

  const values = {
    trackedSeconds: Number(aggregate.trackedSeconds),
    manualSeconds: Number(aggregate.manualSeconds),
    timerSeconds: Number(aggregate.timerSeconds),
    entryCount: Number(aggregate.entryCount),
    lastCompletedAt: aggregate.lastCompletedAt
      ? new Date(aggregate.lastCompletedAt)
      : null,
    lastEndedAt: aggregate.lastEndedAt ? new Date(aggregate.lastEndedAt) : null,
    updatedAt: new Date(),
  }
  await db
    .insert(leaderboardMemberDaily)
    .values({ ...target, ...values })
    .onConflictDoUpdate({
      target: [
        leaderboardMemberDaily.workspaceId,
        leaderboardMemberDaily.workspaceMemberId,
        leaderboardMemberDaily.localDate,
      ],
      set: values,
    })
}

/** Enqueue → recompute → dequeue for each distinct local day. Throws. */
export async function refreshLeaderboardDays(
  targets: LeaderboardDayTarget[],
  timezones: Map<string, string>,
) {
  const unique = [
    ...new Map(targets.map((target) => [targetKey(target), target])).values(),
  ]
  await Promise.all(
    unique.map(async (target) => {
      const timezone = timezones.get(target.workspaceId)
      if (!timezone) return
      await enqueueLeaderboardDay(target)
      await recomputeLeaderboardMemberDay(target, timezone)
      await dequeueLeaderboardDay(target)
    }),
  )
  for (const workspaceId of new Set(unique.map((t) => t.workspaceId))) {
    invalidateLeaderboardCache(workspaceId)
  }
}

/**
 * Hook for entry writers: pass every completed entry touched, including an
 * edited entry's *old* and *new* start, so both local days are refreshed.
 * Never throws — a failure leaves a pending row for the cron to repair.
 */
export async function safeRefreshLeaderboardForEntries(
  entries: LeaderboardEntryRef[],
) {
  if (entries.length === 0) return
  try {
    const timezones = await workspaceTimezones([
      ...new Set(entries.map((entry) => entry.workspaceId)),
    ])
    const targets = entries.flatMap((entry) => {
      const timezone = timezones.get(entry.workspaceId)
      return timezone ? [leaderboardDayForEntry(entry, timezone)] : []
    })
    await refreshLeaderboardDays(targets, timezones)
  } catch (error) {
    console.error('Failed to refresh leaderboard rollups.', error)
  }
}

/** Drain pending local days (cron). Returns how many were processed. */
export async function recomputeQueuedLeaderboardDays(limit = 200) {
  const rows = await db
    .select()
    .from(pendingLeaderboardRollups)
    .orderBy(asc(pendingLeaderboardRollups.createdAt))
    .limit(limit)
  if (rows.length === 0) return { processed: 0, failed: 0 }

  const timezones = await workspaceTimezones([
    ...new Set(rows.map((row) => row.workspaceId)),
  ])
  let processed = 0
  let failed = 0
  for (const row of rows) {
    const target = {
      workspaceId: row.workspaceId,
      workspaceMemberId: row.workspaceMemberId,
      localDate: row.localDate,
    }
    const timezone = timezones.get(row.workspaceId)
    try {
      if (timezone) await recomputeLeaderboardMemberDay(target, timezone)
      await dequeueLeaderboardDay(target)
      processed += 1
    } catch (error) {
      failed += 1
      console.error('Failed to recompute queued leaderboard day.', error)
    }
  }
  for (const workspaceId of timezones.keys()) {
    invalidateLeaderboardCache(workspaceId)
  }
  return { processed, failed }
}

/**
 * Rebuild every local-day row for a workspace from `time_entries` — used on
 * a timezone change and by the backfill. One grouped query per workspace;
 * idempotent: existing rows are replaced and orphaned rows removed.
 */
export async function rebuildWorkspaceLeaderboardDays(
  workspaceId: string,
  options: { since?: Date } = {},
) {
  const [workspace] = await db
    .select({ timezone: workspaces.timezone })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
  if (!workspace) return { rows: 0 }
  const timezone = workspace.timezone

  const localDate = sql<string>`to_char((${timeEntries.startedAt} at time zone ${timezone})::date, 'YYYY-MM-DD')`
  const conditions = [
    eq(timeEntries.workspaceId, workspaceId),
    isNotNull(timeEntries.endedAt),
  ]
  if (options.since) conditions.push(gte(timeEntries.startedAt, options.since))

  const grouped = await db
    .select({
      workspaceMemberId: timeEntries.workspaceMemberId,
      localDate,
      trackedSeconds: sql<number>`coalesce(sum(greatest(${timeEntries.durationSeconds}, 0)), 0)::int`,
      manualSeconds: sql<number>`coalesce(sum(greatest(${timeEntries.durationSeconds}, 0)) filter (where ${timeEntries.entrySource} = 'MANUAL'), 0)::int`,
      timerSeconds: sql<number>`coalesce(sum(greatest(${timeEntries.durationSeconds}, 0)) filter (where ${timeEntries.entrySource} = 'TIMER'), 0)::int`,
      entryCount: sql<number>`count(*)::int`,
      lastCompletedAt: sql<
        string | null
      >`max(greatest(${timeEntries.createdAt}, ${timeEntries.endedAt}))`,
      lastEndedAt: sql<string | null>`max(${timeEntries.endedAt})`,
    })
    .from(timeEntries)
    .where(and(...conditions))
    // Positional: the timezone binds as a separate parameter in SELECT and
    // GROUP BY, so Postgres would not treat the expressions as identical.
    .groupBy(timeEntries.workspaceMemberId, sql`2`)

  // No transactions on the HTTP driver, so never delete first: upsert the
  // fresh set, then prune only rows this run did not touch. A failure midway
  // leaves old-but-present rows (repaired by a rerun), never an empty board.
  const now = new Date()
  const values = grouped.map((row) => ({
    workspaceId,
    workspaceMemberId: row.workspaceMemberId,
    localDate: row.localDate,
    trackedSeconds: Number(row.trackedSeconds),
    manualSeconds: Number(row.manualSeconds),
    timerSeconds: Number(row.timerSeconds),
    entryCount: Number(row.entryCount),
    lastCompletedAt: row.lastCompletedAt ? new Date(row.lastCompletedAt) : null,
    lastEndedAt: row.lastEndedAt ? new Date(row.lastEndedAt) : null,
    updatedAt: now,
  }))
  for (let index = 0; index < values.length; index += 500) {
    await db
      .insert(leaderboardMemberDaily)
      .values(values.slice(index, index + 500))
      .onConflictDoUpdate({
        target: [
          leaderboardMemberDaily.workspaceId,
          leaderboardMemberDaily.workspaceMemberId,
          leaderboardMemberDaily.localDate,
        ],
        set: {
          trackedSeconds: sql`excluded.tracked_seconds`,
          manualSeconds: sql`excluded.manual_seconds`,
          timerSeconds: sql`excluded.timer_seconds`,
          entryCount: sql`excluded.entry_count`,
          lastCompletedAt: sql`excluded.last_completed_at`,
          lastEndedAt: sql`excluded.last_ended_at`,
          updatedAt: sql`excluded.updated_at`,
        },
      })
  }

  // Rows older than this run had no entries left (or moved days): remove.
  const pruneConditions = [
    eq(leaderboardMemberDaily.workspaceId, workspaceId),
    lt(leaderboardMemberDaily.updatedAt, now),
  ]
  if (options.since) {
    pruneConditions.push(
      gte(
        leaderboardMemberDaily.localDate,
        dateKeyInTimeZone(options.since, timezone),
      ),
    )
  }
  await db.delete(leaderboardMemberDaily).where(and(...pruneConditions))

  invalidateLeaderboardCache(workspaceId)
  return { rows: values.length }
}

/** Never throws; used from settings writes. */
export async function safeRebuildWorkspaceLeaderboardDays(workspaceId: string) {
  try {
    await rebuildWorkspaceLeaderboardDays(workspaceId)
  } catch (error) {
    console.error('Failed to rebuild leaderboard rollups.', error)
  }
}
