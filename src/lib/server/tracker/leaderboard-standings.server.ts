import { addDateKeyDays, dateKeyInTimeZone } from '#/lib/time-tracker/dates'
/**
 * Logging-reward standings (TIM-1), independent of the request session so
 * the leaderboard server function and the replay script share one engine.
 * Reads only `leaderboard_member_daily`, members, and leave events.
 */
import { db } from '#/db'
import {
  leaderboardMemberDaily,
  timeEntries,
  workspaceMembers,
  users,
} from '#/db/schema'
import { and, eq, gte, isNotNull, lt, lte } from 'drizzle-orm'
import { zonedDateTimeToUtc } from './shared/dates'

import { buildPayrollPeriods } from '#/lib/time-tracker/payroll-periods'
import { monthDateKeys } from '#/lib/time-tracker/performance-kpi'
import { readDailyReportConfig } from '#/lib/time-tracker/daily-report'
import {
  eligibleDays,
  periodDateKeys,
} from '#/lib/time-tracker/leaderboard-eligibility'
import type { ExcludedDay } from '#/lib/time-tracker/leaderboard-eligibility'
import {
  assignSharedRanks,
  computeRewardScore,
} from '#/lib/time-tracker/leaderboard-reward'
import type { RewardDayInput } from '#/lib/time-tracker/leaderboard-reward'
import { loadPeriodLeave } from './leaderboard-eligibility.server'
import type {
  LeaderboardDayDetail,
  RewardLeaderboardEntry,
} from './leaderboard.server'

export type RewardStanding = RewardLeaderboardEntry & {
  rawScore: number
  totalSeconds: number
  days: LeaderboardDayDetail[]
  excluded: ExcludedDay[]
}

export type RewardStandings = {
  month: string
  periodLabel: string
  periodStart: string
  periodEnd: string
  inProgress: boolean
  standings: RewardStanding[]
}

function round1(value: number) {
  return Math.round(value * 10) / 10
}

/** The pay period containing today, from the admin-configured cutoffs. */
export function resolveLeaderboardPeriod(
  payrollCutoffDays: number[],
  timezone: string,
  now: Date,
) {
  const todayKey = dateKeyInTimeZone(now, timezone)
  const monthKey = todayKey.slice(0, 7)
  const monthKeys = monthDateKeys(monthKey)
  const containing = buildPayrollPeriods(
    payrollCutoffDays,
    monthKey,
    timezone,
  ).find((period) => period.startDate <= todayKey && todayKey <= period.endDate)
  return {
    todayKey,
    monthKey,
    periodStart: containing?.startDate ?? monthKeys[0],
    periodEnd: containing?.endDate ?? monthKeys[monthKeys.length - 1],
    periodLabel: containing?.label ?? 'This month',
    inProgress: !containing?.closed,
  }
}

export type LeaderboardPeriod = ReturnType<typeof resolveLeaderboardPeriod>

/**
 * Workspace reward standings for the current pay period, read only from
 * `leaderboard_member_daily` (no raw `time_entries` scan). Returns null when
 * the workspace has no rollup rows yet but does have entries in the period,
 * so the caller can fall back to the KPI board.
 */
export async function computeRewardStandings(input: {
  workspaceId: string
  timezone: string
  expectedDailyHours: number
  payrollCutoffDays: number[]
  now: Date
  /** Score a specific (e.g. closed) period instead of the one containing now. */
  period?: LeaderboardPeriod
}): Promise<RewardStandings | null> {
  const { workspaceId, timezone, expectedDailyHours, now } = input
  const period =
    input.period ??
    resolveLeaderboardPeriod(input.payrollCutoffDays, timezone, now)
  // The Saturday before the period decides its first Saturday's eligibility.
  const readFrom = addDateKeyDays(period.periodStart, -7)

  const [dayRows, memberRows, leave] = await Promise.all([
    db
      .select({
        workspaceMemberId: leaderboardMemberDaily.workspaceMemberId,
        localDate: leaderboardMemberDaily.localDate,
        trackedSeconds: leaderboardMemberDaily.trackedSeconds,
        lastCompletedAt: leaderboardMemberDaily.lastCompletedAt,
        lastEndedAt: leaderboardMemberDaily.lastEndedAt,
      })
      .from(leaderboardMemberDaily)
      .where(
        and(
          eq(leaderboardMemberDaily.workspaceId, workspaceId),
          gte(leaderboardMemberDaily.localDate, readFrom),
          lte(leaderboardMemberDaily.localDate, period.periodEnd),
        ),
      ),
    db
      .select({
        id: workspaceMembers.id,
        email: workspaceMembers.email,
        joinedAt: workspaceMembers.createdAt,
        userName: users.name,
        userImage: users.image,
      })
      .from(workspaceMembers)
      .leftJoin(users, eq(workspaceMembers.userId, users.id))
      .where(eq(workspaceMembers.workspaceId, workspaceId)),
    loadPeriodLeave(workspaceId, period.periodStart, period.periodEnd),
  ])

  const periodRows = dayRows.filter(
    (row) => row.localDate >= period.periodStart,
  )
  if (periodRows.length === 0) {
    // Empty table for this period: either nobody logged, or the backfill has
    // not run. Probe one raw row (bounded, indexed) to tell them apart.
    const start = zonedDateTimeToUtc(period.periodStart, timezone)
    const end = zonedDateTimeToUtc(
      addDateKeyDays(period.periodEnd, 1),
      timezone,
    )
    const [anyEntry] = await db
      .select({ id: timeEntries.id })
      .from(timeEntries)
      .where(
        and(
          eq(timeEntries.workspaceId, workspaceId),
          isNotNull(timeEntries.endedAt),
          gte(timeEntries.startedAt, start),
          lt(timeEntries.startedAt, end),
        ),
      )
      .limit(1)
    if (anyEntry) return null
  }

  const rowsByMember = new Map<string, typeof dayRows>()
  for (const row of dayRows) {
    const list = rowsByMember.get(row.workspaceMemberId) ?? []
    list.push(row)
    rowsByMember.set(row.workspaceMemberId, list)
  }

  const config = readDailyReportConfig(process.env)
  const elapsedKeys = periodDateKeys(
    period.periodStart,
    period.periodEnd < period.todayKey ? period.periodEnd : period.todayKey,
  )
  const localDayEnds = new Map(
    elapsedKeys.map((key) => [
      key,
      zonedDateTimeToUtc(addDateKeyDays(key, 1), timezone),
    ]),
  )

  const standings: RewardStanding[] = []
  for (const member of memberRows) {
    const rows = rowsByMember.get(member.id) ?? []
    const byDate = new Map(rows.map((row) => [row.localDate, row]))
    const workedDates = new Set(
      rows.filter((row) => row.trackedSeconds > 0).map((row) => row.localDate),
    )
    const { eligible, excluded } = eligibleDays({
      dateKeys: elapsedKeys,
      joinDate: member.joinedAt
        ? dateKeyInTimeZone(member.joinedAt, timezone)
        : null,
      leaveDates: leave.get(member.id) ?? new Set(),
      workedDates,
      config,
      expectedDailyHours,
    })
    if (eligible.length === 0) continue

    const inputs: RewardDayInput[] = eligible.map((day) => {
      const row = byDate.get(day.dateKey)
      return {
        dateKey: day.dateKey,
        expectedSeconds: day.expectedSeconds,
        loggedSeconds: row?.trackedSeconds ?? 0,
        lastCompletedAt: row?.lastCompletedAt ?? null,
        lastEndedAt: row?.lastEndedAt ?? null,
        localDayEnd: localDayEnds.get(day.dateKey)!,
      }
    })
    const loggedDays = inputs.filter((day) => day.loggedSeconds > 0)
    // Like the KPI board, members with no logged time this period are not
    // ranked (it is a reward for logging, not a list of who did not).
    if (loggedDays.length === 0) continue

    const reward = computeRewardScore(inputs, now)
    standings.push({
      memberId: member.id,
      displayName: member.userName || member.email,
      image: member.userImage ?? null,
      rank: 0,
      score: reward.score,
      grade: reward.grade,
      badge: reward.badge,
      activeDays: loggedDays.length,
      elapsedWorkdays: reward.eligibleDays,
      coverage: round1(reward.coveragePoints),
      onTime: round1(reward.onTimePoints),
      provisional: reward.provisional,
      closedDays: reward.closedDays,
      onTimeDays: reward.onTimeDays,
      rawScore: reward.rawScore,
      totalSeconds: loggedDays.reduce((sum, day) => sum + day.loggedSeconds, 0),
      days: reward.days.map((day) => ({
        dateKey: day.dateKey,
        coverage: Math.round(day.coverage * 100) / 100,
        onTime: day.onTime,
        closed: day.closed,
      })),
      excluded,
    })
  }

  // Displayed score decides the rank; the rest only orders rows within it.
  standings.sort(
    (a, b) =>
      b.score - a.score ||
      b.rawScore - a.rawScore ||
      b.totalSeconds - a.totalSeconds ||
      a.displayName.localeCompare(b.displayName),
  )

  return {
    month: period.monthKey,
    periodLabel: period.periodLabel,
    periodStart: period.periodStart,
    periodEnd: period.periodEnd,
    inProgress: period.inProgress,
    standings: assignSharedRanks(standings),
  }
}
