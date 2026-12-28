/**
 * Period-wide leave lookup for the logging-reward leaderboard (TIM-1).
 *
 * One query for the whole period instead of `onLeaveSql` per member per day:
 * the latest DAY_LEAVE_DECLARED / DAY_LEAVE_WITHDRAWN event per member and
 * `leave:<date>` wins, matching daily-report semantics.
 */
import { sql } from 'drizzle-orm'
import { db } from '#/db'
import { periodDateKeys } from '#/lib/time-tracker/leaderboard-eligibility'
import {
  LEAVE_DECLARED,
  LEAVE_WITHDRAWN,
  leaveDetails,
} from './daily-report-data.server'

/** Map of memberId → set of local dates currently declared as leave. */
export async function loadPeriodLeave(
  workspaceId: string,
  startDate: string,
  endDate: string,
): Promise<Map<string, Set<string>>> {
  const details = periodDateKeys(startDate, endDate).map(leaveDetails)
  const leave = new Map<string, Set<string>>()
  if (details.length === 0) return leave

  const { rows } = await db.execute<{
    target_id: string
    details: string
    action: string
  }>(sql`
    select distinct on (a.target_id, a.details) a.target_id, a.details, a.action
    from audit_logs a
    where a.workspace_id = ${workspaceId}
      and a.target_type = 'member'
      and a.action in (${LEAVE_DECLARED}, ${LEAVE_WITHDRAWN})
      and a.details in (${sql.join(
        details.map((value) => sql`${value}`),
        sql`, `,
      )})
    order by a.target_id, a.details, a.created_at desc, a.id desc
  `)

  for (const row of rows) {
    if (row.action !== LEAVE_DECLARED) continue
    const date = row.details.slice('leave:'.length)
    const dates = leave.get(row.target_id) ?? new Set<string>()
    dates.add(date)
    leave.set(row.target_id, dates)
  }
  return leave
}
