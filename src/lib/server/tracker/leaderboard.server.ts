import { dateKeyInTimeZone } from '#/lib/time-tracker/dates'
import { db } from '#/db'
import { timeEntries, workspaceMembers, users } from '#/db/schema'
import { and, eq, gte, isNotNull } from 'drizzle-orm'
import { requireWorkspaceAccess } from '../workspace-access.server'
import { addUtcDays } from './shared/dates'
import type { ExcludedDay } from '#/lib/time-tracker/leaderboard-eligibility'
import {
  MIN_CLOSED_DAYS,
  ON_TIME_WINDOW_MS,
  REWARD_WEIGHTS,
  SYNC_GRACE_MS,
} from '#/lib/time-tracker/leaderboard-reward'
import {
  leaderboardCacheKey,
  readLeaderboardCache,
  writeLeaderboardCache,
} from './leaderboard-cache.server'
import {
  computeRewardStandings,
  resolveLeaderboardPeriod,
} from './leaderboard-standings.server'
import type {
  RewardStanding,
  RewardStandings,
} from './leaderboard-standings.server'

import { buildPayrollPeriods } from '#/lib/time-tracker/payroll-periods'
import {
  aggregatePerformanceDays,
  badgeForGrade,
  computeKpiForPeriod,
  dayFacts,
  isWeekdayDateKey,
  monthDateKeys,
} from '#/lib/time-tracker/performance-kpi'
import type {
  PerformanceBadge,
  PerformanceGrade,
} from '#/lib/time-tracker/performance-kpi'

export type LeaderboardEntry = {
  memberId: string
  displayName: string
  image: string | null
  rank: number
  score: number
  grade: PerformanceGrade
  badge: PerformanceBadge
  activeDays: number
  elapsedWorkdays: number
}

/** Reward-board extras on each row (TIM-1); absent on the KPI board. */
export type RewardLeaderboardFields = {
  /** Coverage points, 0–70 (one decimal). */
  coverage: number
  /** On-time points, 0–30 (one decimal). */
  onTime: number
  provisional: boolean
  closedDays: number
  onTimeDays: number
}

export type RewardLeaderboardEntry = LeaderboardEntry & RewardLeaderboardFields

export type LeaderboardDayDetail = {
  dateKey: string
  /** 0–1 share of the day's expected time. */
  coverage: number
  onTime: boolean
  closed: boolean
}

export type WorkspaceLeaderboard = {
  /** Absent means the current KPI board (flag off or fallback). */
  formula?: 'kpi' | 'reward'
  /** True while the reward board runs as a flagged pilot. */
  pilot?: boolean
  rules?: {
    coverageWeight: number
    onTimeWeight: number
    onTimeWindowHours: number
    syncGraceMinutes: number
    minClosedDays: number
  }
  /** The viewer's counted and excluded days (reward board only). */
  yourDays?: { counted: LeaderboardDayDetail[]; excluded: ExcludedDay[] }
  month: string
  /** Human label of the ranked pay period, e.g. "Sep 1 – 15". */
  periodLabel: string
  periodStart: string
  periodEnd: string
  inProgress: boolean
  totalRanked: number
  top: Array<LeaderboardEntry & Partial<RewardLeaderboardFields>>
  you: (LeaderboardEntry & Partial<RewardLeaderboardFields>) | null
}

const TOP_COUNT = 10

type RankedMember = LeaderboardEntry & {
  // Sort keys kept out of the response: uncapped composite differentiates
  // members whose display scores are all capped at 100.
  rankScore: number
  avgSpanSeconds: number | null
  totalSeconds: number
}

/**
 * Workspace KPI standings for the pay period containing today, derived from
 * the admin-configured payroll cutoffs.
 *
 * Scores come from the same engine as each member's My Performance page —
 * computed from raw completed entries with workspace-timezone day bucketing —
 * so a member's leaderboard score always matches their own page. Ordering
 * uses the uncapped composite so capped-at-100 members still rank by real
 * depth; the period is in progress until its closing cutoff passes.
 */
export async function getWorkspaceKpiLeaderboard(): Promise<WorkspaceLeaderboard> {
  const access = await requireWorkspaceAccess()
  const timezone = access.workspace.timezone
  const expectedDailyHours = Number(access.workspace.expectedDailyHours)

  const now = new Date()
  const todayKey = dateKeyInTimeZone(now, timezone)
  const monthKey = todayKey.slice(0, 7)
  const [year, month] = monthKey.split('-').map(Number)
  // One day of over-fetch slack: entries are bucketed by workspace-timezone
  // date key afterwards, so the UTC query bound only needs to be safe.
  const monthStartBound = addUtcDays(new Date(Date.UTC(year, month - 1, 1)), -1)

  // Standings follow the payroll cutoffs the admin configured (e.g. ranks
  // reset on the 1st and again after the 15th for a [15] schedule). Without
  // cutoffs the whole calendar month is one period.
  const monthKeys = monthDateKeys(monthKey)
  const containing = buildPayrollPeriods(
    access.workspace.payrollCutoffDays ?? [],
    monthKey,
    timezone,
  ).find((period) => period.startDate <= todayKey && todayKey <= period.endDate)
  const periodStart = containing?.startDate ?? monthKeys[0]
  const periodEnd = containing?.endDate ?? monthKeys[monthKeys.length - 1]
  const periodLabel = containing?.label ?? 'This month'

  const [entryRows, memberRows] = await Promise.all([
    db
      .select({
        workspaceMemberId: timeEntries.workspaceMemberId,
        startedAt: timeEntries.startedAt,
        endedAt: timeEntries.endedAt,
        durationSeconds: timeEntries.durationSeconds,
        createdAt: timeEntries.createdAt,
        entrySource: timeEntries.entrySource,
      })
      .from(timeEntries)
      .where(
        and(
          eq(timeEntries.workspaceId, access.workspace.id),
          isNotNull(timeEntries.endedAt),
          gte(timeEntries.startedAt, monthStartBound),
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
      .where(eq(workspaceMembers.workspaceId, access.workspace.id)),
  ])

  const entriesByMember = new Map<string, typeof entryRows>()
  for (const entry of entryRows) {
    // Bucket by workspace-timezone date and keep only the pay period's days.
    const dateKey = dateKeyInTimeZone(entry.startedAt, timezone)
    if (dateKey < periodStart || dateKey > periodEnd) continue
    const list = entriesByMember.get(entry.workspaceMemberId) ?? []
    list.push(entry)
    entriesByMember.set(entry.workspaceMemberId, list)
  }

  const ranked: RankedMember[] = []
  for (const member of memberRows) {
    const elapsedKeys = monthDateKeys(monthKey).filter(
      (key) =>
        isWeekdayDateKey(key) &&
        key >= periodStart &&
        key <= periodEnd &&
        key <= todayKey &&
        key >=
          (member.joinedAt
            ? dateKeyInTimeZone(member.joinedAt, timezone)
            : '0000-00-00'),
    )
    if (elapsedKeys.length === 0) continue

    const days = aggregatePerformanceDays(
      entriesByMember.get(member.id) ?? [],
      timezone,
    )
    const kpi = computeKpiForPeriod(
      dayFacts(days),
      elapsedKeys,
      expectedDailyHours,
    )
    if (kpi.elapsedWorkdays === 0 || kpi.activeDays === 0) continue

    ranked.push({
      memberId: member.id,
      displayName: member.userName || member.email,
      image: member.userImage ?? null,
      rank: 0,
      score: kpi.score,
      grade: kpi.grade,
      badge: badgeForGrade(kpi.grade),
      activeDays: kpi.activeDays,
      elapsedWorkdays: kpi.elapsedWorkdays,
      rankScore: kpi.calculation.unroundedScore,
      avgSpanSeconds: kpi.avgSpanSeconds,
      totalSeconds: kpi.totalSeconds,
    })
  }

  // Uncapped composite first: many members sit at the capped 100 early in a
  // period, and falling back to names there made the board read A→Z. Span
  // and volume break the remaining ties; the name is only final determinism.
  ranked.sort(
    (a, b) =>
      b.rankScore - a.rankScore ||
      (b.avgSpanSeconds ?? 0) - (a.avgSpanSeconds ?? 0) ||
      b.totalSeconds - a.totalSeconds ||
      a.displayName.localeCompare(b.displayName),
  )
  const standings: LeaderboardEntry[] = ranked.map((member) => ({
    memberId: member.memberId,
    displayName: member.displayName,
    image: member.image,
    rank: 0,
    score: member.score,
    grade: member.grade,
    badge: member.badge,
    activeDays: member.activeDays,
    elapsedWorkdays: member.elapsedWorkdays,
  }))
  standings.forEach((entry, index) => {
    entry.rank = index + 1
  })

  return {
    month: monthKey,
    periodLabel,
    periodStart,
    periodEnd,
    inProgress: !containing?.closed,
    totalRanked: standings.length,
    top: standings.slice(0, TOP_COUNT),
    you: standings.find((entry) => entry.memberId === access.member.id) ?? null,
  }
}

// ── Logging-reward board (TIM-1) ────────────────────────────────────────────

/** Pilot flag: the reward board replaces the KPI board only when enabled. */
export function isRewardPilotEnabled(env = process.env) {
  return env.LEADERBOARD_REWARD_PILOT === 'true'
}

function publicEntry(standing: RewardStanding): RewardLeaderboardEntry {
  return {
    memberId: standing.memberId,
    displayName: standing.displayName,
    image: standing.image,
    rank: standing.rank,
    score: standing.score,
    grade: standing.grade,
    badge: standing.badge,
    activeDays: standing.activeDays,
    elapsedWorkdays: standing.elapsedWorkdays,
    coverage: standing.coverage,
    onTime: standing.onTime,
    provisional: standing.provisional,
    closedDays: standing.closedDays,
    onTimeDays: standing.onTimeDays,
  }
}

/**
 * Logging-reward standings for the viewer's workspace. Workspace standings
 * are cached per process (keyed by period and score settings); the viewer's
 * own row and day breakdown are derived per request.
 */
export async function getWorkspaceRewardLeaderboard(
  options: { now?: Date } = {},
): Promise<WorkspaceLeaderboard> {
  const access = await requireWorkspaceAccess()
  const now = options.now ?? new Date()
  const workspace = access.workspace
  const expectedDailyHours = Number(workspace.expectedDailyHours)
  const payrollCutoffDays = workspace.payrollCutoffDays ?? []
  const period = resolveLeaderboardPeriod(
    payrollCutoffDays,
    workspace.timezone,
    now,
  )
  const key = leaderboardCacheKey({
    workspaceId: workspace.id,
    formula: 'reward',
    periodStart: period.periodStart,
    periodEnd: period.periodEnd,
    timezone: workspace.timezone,
    expectedDailyHours,
    payrollCutoffDays,
  })

  let standings = readLeaderboardCache<RewardStandings>(key, now.getTime())
  if (!standings) {
    const computed = await computeRewardStandings({
      workspaceId: workspace.id,
      timezone: workspace.timezone,
      expectedDailyHours,
      payrollCutoffDays,
      now,
    })
    if (!computed) {
      console.warn(
        `[leaderboard] No reward rollup rows for workspace ${workspace.id}; serving the KPI board. Run pnpm db:backfill-leaderboard:apply.`,
      )
      return getWorkspaceKpiLeaderboard()
    }
    standings = computed
    writeLeaderboardCache(key, standings, now.getTime())
  }

  const mine = standings.standings.find(
    (standing) => standing.memberId === access.member.id,
  )
  return {
    formula: 'reward',
    pilot: true,
    rules: {
      coverageWeight: REWARD_WEIGHTS.coverage,
      onTimeWeight: REWARD_WEIGHTS.onTime,
      onTimeWindowHours: ON_TIME_WINDOW_MS / 3_600_000,
      syncGraceMinutes: SYNC_GRACE_MS / 60_000,
      minClosedDays: MIN_CLOSED_DAYS,
    },
    yourDays: mine
      ? { counted: mine.days, excluded: mine.excluded }
      : undefined,
    month: standings.month,
    periodLabel: standings.periodLabel,
    periodStart: standings.periodStart,
    periodEnd: standings.periodEnd,
    inProgress: standings.inProgress,
    totalRanked: standings.standings.length,
    top: standings.standings.slice(0, TOP_COUNT).map(publicEntry),
    you: mine ? publicEntry(mine) : null,
  }
}

/**
 * Entry point for `getWorkspaceLeaderboardFn`. With the pilot flag off this
 * returns the current KPI board unchanged.
 */
export async function getWorkspaceLeaderboard(): Promise<WorkspaceLeaderboard> {
  if (!isRewardPilotEnabled()) return getWorkspaceKpiLeaderboard()
  return getWorkspaceRewardLeaderboard()
}
