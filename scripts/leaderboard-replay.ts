/**
 * Replay closed pay periods with three leaderboard formulas (TIM-1, REQ-9):
 *   1. current KPI        (depth 60 / consistency 25 / timeliness 15)
 *   2. logging reward     (coverage 70 + on-time 30)
 *   3. coverage only      (coverage scaled to 100)
 *
 * Read-only. Writes a Markdown report with rank deltas per cohort. Members
 * are pseudonymised (M01, M02, …) so the report holds no names or emails.
 *
 *   pnpm leaderboard:replay [--months 3] [--workspace <id>] [--out <path>]
 *
 * Requires `leaderboard_member_daily` to be backfilled first
 * (pnpm db:backfill-leaderboard:apply).
 */
import { writeFileSync } from 'node:fs'
import { db } from '#/db'
import {
  leaderboardMemberDaily,
  timeEntries,
  workspaceMembers,
  workspaces,
} from '#/db/schema'
import { and, eq, gte, isNotNull, lt, lte } from 'drizzle-orm'
import { zonedDateTimeToUtc } from '#/lib/server/tracker/shared/dates'
import { computeRewardStandings } from '#/lib/server/tracker/leaderboard-standings.server'
import type { RewardStanding } from '#/lib/server/tracker/leaderboard-standings.server'
import { buildPayrollPeriods } from '#/lib/time-tracker/payroll-periods'
import {
  aggregatePerformanceDays,
  computeKpiForPeriod,
  dayFacts,
  isWeekdayDateKey,
  shiftMonthKey,
} from '#/lib/time-tracker/performance-kpi'
import { assignSharedRanks } from '#/lib/time-tracker/leaderboard-reward'
import { periodDateKeys } from '#/lib/time-tracker/leaderboard-eligibility'
import { addDateKeyDays, dateKeyInTimeZone } from '#/lib/time-tracker/dates'

function arg(name: string, fallback?: string) {
  const index = process.argv.indexOf(`--${name}`)
  return index >= 0 ? process.argv[index + 1] : fallback
}

const MONTHS = Math.max(1, Number(arg('months', '3')))
const ONLY_WORKSPACE = arg('workspace')
const OUT = arg('out', '.harness/tim-1-leaderboard/replay.md')!

type Cohort =
  | 'manual-heavy'
  | 'leave'
  | 'holiday'
  | 'saturday-worker'
  | 'late-sync'
const COHORTS: Cohort[] = [
  'manual-heavy',
  'leave',
  'holiday',
  'saturday-worker',
  'late-sync',
]

type MemberResult = {
  memberId: string
  kpiRank: number | null
  rewardRank: number | null
  coverageRank: number | null
  kpiScore: number | null
  rewardScore: number | null
  coverageScore: number | null
  cohorts: Set<Cohort>
}

function isSaturday(dateKey: string) {
  return new Date(`${dateKey}T00:00:00.000Z`).getUTCDay() === 6
}

async function kpiStandings(input: {
  workspaceId: string
  timezone: string
  expectedDailyHours: number
  periodStart: string
  periodEnd: string
}) {
  const { workspaceId, timezone, periodStart, periodEnd } = input
  const start = zonedDateTimeToUtc(periodStart, timezone)
  const end = zonedDateTimeToUtc(addDateKeyDays(periodEnd, 1), timezone)
  const [entries, members] = await Promise.all([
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
          eq(timeEntries.workspaceId, workspaceId),
          isNotNull(timeEntries.endedAt),
          gte(timeEntries.startedAt, start),
          lt(timeEntries.startedAt, end),
        ),
      ),
    db
      .select({ id: workspaceMembers.id, joinedAt: workspaceMembers.createdAt })
      .from(workspaceMembers)
      .where(eq(workspaceMembers.workspaceId, workspaceId)),
  ])

  const byMember = new Map<string, typeof entries>()
  for (const entry of entries) {
    const list = byMember.get(entry.workspaceMemberId) ?? []
    list.push(entry)
    byMember.set(entry.workspaceMemberId, list)
  }

  const scored: Array<{ memberId: string; score: number; raw: number }> = []
  for (const member of members) {
    const join = dateKeyInTimeZone(member.joinedAt, timezone)
    const elapsed = periodDateKeys(periodStart, periodEnd).filter(
      (key) => isWeekdayDateKey(key) && key >= join,
    )
    if (elapsed.length === 0) continue
    const kpi = computeKpiForPeriod(
      dayFacts(
        aggregatePerformanceDays(byMember.get(member.id) ?? [], timezone),
      ),
      elapsed,
      input.expectedDailyHours,
    )
    if (kpi.elapsedWorkdays === 0 || kpi.activeDays === 0) continue
    scored.push({
      memberId: member.id,
      score: kpi.score,
      raw: kpi.calculation.unroundedScore,
    })
  }
  // The current board ranks sequentially by the uncapped composite.
  scored.sort((a, b) => b.raw - a.raw)
  return new Map(
    scored.map((row, index) => [
      row.memberId,
      { rank: index + 1, score: row.score },
    ]),
  )
}

async function manualShare(
  workspaceId: string,
  periodStart: string,
  periodEnd: string,
) {
  const rows = await db
    .select({
      memberId: leaderboardMemberDaily.workspaceMemberId,
      tracked: leaderboardMemberDaily.trackedSeconds,
      manual: leaderboardMemberDaily.manualSeconds,
    })
    .from(leaderboardMemberDaily)
    .where(
      and(
        eq(leaderboardMemberDaily.workspaceId, workspaceId),
        gte(leaderboardMemberDaily.localDate, periodStart),
        lte(leaderboardMemberDaily.localDate, periodEnd),
      ),
    )
  const totals = new Map<string, { tracked: number; manual: number }>()
  for (const row of rows) {
    const total = totals.get(row.memberId) ?? { tracked: 0, manual: 0 }
    total.tracked += row.tracked
    total.manual += row.manual
    totals.set(row.memberId, total)
  }
  return new Map(
    [...totals].map(([id, t]) => [
      id,
      t.tracked > 0 ? t.manual / t.tracked : 0,
    ]),
  )
}

function cohortsFor(standing: RewardStanding, manual: number): Set<Cohort> {
  const cohorts = new Set<Cohort>()
  if (manual >= 0.5) cohorts.add('manual-heavy')
  if (standing.excluded.some((day) => day.reason === 'leave'))
    cohorts.add('leave')
  if (standing.excluded.some((day) => day.reason === 'holiday'))
    cohorts.add('holiday')
  if (standing.days.some((day) => isSaturday(day.dateKey)))
    cohorts.add('saturday-worker')
  if (standing.days.some((day) => day.coverage > 0 && !day.onTime))
    cohorts.add('late-sync')
  return cohorts
}

function mean(values: number[]) {
  if (values.length === 0) return null
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

function fmt(value: number | null, digits = 1) {
  if (value === null) return '—'
  const rounded = value.toFixed(digits)
  return value > 0 ? `+${rounded}` : rounded
}

async function main() {
  const targets = await db
    .select({
      id: workspaces.id,
      timezone: workspaces.timezone,
      expectedDailyHours: workspaces.expectedDailyHours,
      payrollCutoffDays: workspaces.payrollCutoffDays,
    })
    .from(workspaces)
    .where(ONLY_WORKSPACE ? eq(workspaces.id, ONLY_WORKSPACE) : undefined)

  const now = new Date()
  const report: string[] = [
    '# Leaderboard replay (TIM-1, REQ-9)',
    '',
    `Generated ${now.toISOString()} by \`scripts/leaderboard-replay.ts\` (read-only). Members are pseudonymised per period.`,
    '',
    '- **KPI**: current board — depth 60 / consistency 25 / timeliness 15, manual at 50%, sequential rank by uncapped composite.',
    '- **Reward**: coverage 70 + on-time 30, manual and timer at full credit, leave/holiday/Saturday rules, shared ranks.',
    '- **Coverage-only**: the reward coverage component scaled to 100, shared ranks.',
    '- Rank delta = new rank − KPI rank (negative = moved up). Cohorts: manual-heavy (≥ 50% manual), leave, holiday, saturday-worker, late-sync (a logged day missed the deadline).',
    '',
  ]

  let periodsReplayed = 0
  for (const workspace of targets) {
    const cutoffs = workspace.payrollCutoffDays
    const expectedDailyHours = Number(workspace.expectedDailyHours)
    const currentMonth = dateKeyInTimeZone(now, workspace.timezone).slice(0, 7)
    const periods = Array.from({ length: MONTHS + 1 }, (_, offset) =>
      shiftMonthKey(currentMonth, -offset),
    )
      .flatMap((monthKey) =>
        buildPayrollPeriods(cutoffs, monthKey, workspace.timezone, now).map(
          (period) => ({ ...period, monthKey }),
        ),
      )
      .filter((period) => period.closed)
      .sort((a, b) => a.startDate.localeCompare(b.startDate))
      .slice(-MONTHS * Math.max(1, cutoffs.length + 1))

    for (const period of periods) {
      // Judge every day as closed: replay "now" sits well past all deadlines.
      const replayNow = new Date(
        zonedDateTimeToUtc(
          addDateKeyDays(period.endDate, 1),
          workspace.timezone,
        ).getTime() +
          72 * 3_600_000,
      )
      const reward = await computeRewardStandings({
        workspaceId: workspace.id,
        timezone: workspace.timezone,
        expectedDailyHours,
        payrollCutoffDays: cutoffs,
        now: replayNow,
        period: {
          todayKey: period.endDate,
          monthKey: period.monthKey,
          periodStart: period.startDate,
          periodEnd: period.endDate,
          periodLabel: period.label,
          inProgress: false,
        },
      })
      const kpi = await kpiStandings({
        workspaceId: workspace.id,
        timezone: workspace.timezone,
        expectedDailyHours,
        periodStart: period.startDate,
        periodEnd: period.endDate,
      })
      if (!reward) {
        report.push(
          `## ${workspace.id} · ${period.label} ${period.monthKey}`,
          '',
          'Skipped: no `leaderboard_member_daily` rows for this period. Run the backfill first.',
          '',
        )
        continue
      }
      if (reward.standings.length === 0 && kpi.size === 0) continue
      periodsReplayed += 1

      const manual = await manualShare(
        workspace.id,
        period.startDate,
        period.endDate,
      )
      const coverage = assignSharedRanks(
        reward.standings
          .map((standing) => ({
            memberId: standing.memberId,
            score: Math.round((standing.coverage / 70) * 100),
          }))
          .sort((a, b) => b.score - a.score),
      )
      const coverageById = new Map(coverage.map((row) => [row.memberId, row]))

      const ids = new Set([
        ...kpi.keys(),
        ...reward.standings.map((standing) => standing.memberId),
      ])
      const results: MemberResult[] = [...ids].map((memberId) => {
        const standing = reward.standings.find((s) => s.memberId === memberId)
        return {
          memberId,
          kpiRank: kpi.get(memberId)?.rank ?? null,
          kpiScore: kpi.get(memberId)?.score ?? null,
          rewardRank: standing?.rank ?? null,
          rewardScore: standing?.score ?? null,
          coverageRank: coverageById.get(memberId)?.rank ?? null,
          coverageScore: coverageById.get(memberId)?.score ?? null,
          cohorts: standing
            ? cohortsFor(standing, manual.get(memberId) ?? 0)
            : new Set<Cohort>(),
        }
      })
      results.sort((a, b) => (a.rewardRank ?? 9999) - (b.rewardRank ?? 9999))

      report.push(
        `## Workspace ${workspace.id.slice(0, 6)}… · ${period.label} (${period.startDate} → ${period.endDate})`,
        '',
        `Ranked members — KPI: ${kpi.size}, reward: ${reward.standings.length}.`,
        '',
        '| Cohort | Members | Mean Δ rank (reward) | Mean Δ rank (coverage-only) |',
        '| --- | --- | --- | --- |',
      )
      for (const cohort of [...COHORTS, 'all' as const]) {
        const members = results.filter(
          (r) =>
            r.kpiRank !== null &&
            r.rewardRank !== null &&
            (cohort === 'all' || r.cohorts.has(cohort)),
        )
        report.push(
          `| ${cohort} | ${members.length} | ${fmt(mean(members.map((m) => m.rewardRank! - m.kpiRank!)))} | ${fmt(mean(members.map((m) => (m.coverageRank ?? m.rewardRank!) - m.kpiRank!)))} |`,
        )
      }
      report.push(
        '',
        '| Member | KPI rank (score) | Reward rank (score) | Coverage-only rank (score) | Cohorts |',
        '| --- | --- | --- | --- | --- |',
      )
      results.forEach((r, index) => {
        const alias = `M${String(index + 1).padStart(2, '0')}`
        const cell = (rank: number | null, score: number | null) =>
          rank === null ? '—' : `${rank} (${score})`
        report.push(
          `| ${alias} | ${cell(r.kpiRank, r.kpiScore)} | ${cell(r.rewardRank, r.rewardScore)} | ${cell(r.coverageRank, r.coverageScore)} | ${[...r.cohorts].join(', ') || '—'} |`,
        )
      })
      report.push('')
    }
  }

  report.push(
    '## Rollout decision',
    '',
    'Pending the user: keep `LEADERBOARD_REWARD_PILOT` off (current KPI board) or enable the pilot per environment based on the deltas above. No historical score is rewritten by this replay.',
    '',
  )
  writeFileSync(OUT, report.join('\n'))
  console.log(`Replayed ${periodsReplayed} period(s); report written to ${OUT}`)
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error)
    process.exit(1)
  })
