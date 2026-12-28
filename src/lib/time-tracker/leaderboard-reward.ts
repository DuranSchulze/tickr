/**
 * Logging-reward leaderboard score (TIM-1).
 *
 * The board rewards consistent, complete logging — not productivity:
 *   coverage (70) — average of min(1, logged ÷ expected) over eligible days
 *   on time  (30) — share of eligible days completed by the deadline
 *
 * Manual, timer, and legacy (unknown-source) time all earn coverage. Pure
 * functions only; the server supplies day rows and local-day boundaries.
 */
import { badgeForGrade, gradeForScore } from './performance-kpi'
import type { PerformanceBadge, PerformanceGrade } from './performance-kpi'

export const REWARD_WEIGHTS = { coverage: 70, onTime: 30 } as const

/** Deadline = max(local end of day, last entry end) + this window. */
export const ON_TIME_WINDOW_MS = 24 * 60 * 60 * 1000

/** A queued entry that syncs within this grace after the deadline counts. */
export const SYNC_GRACE_MS = 15 * 60 * 1000

/** Below this many closed eligible days a member's score is provisional. */
export const MIN_CLOSED_DAYS = 3

export type RewardDayInput = {
  /** Workspace-local date key (YYYY-MM-DD). */
  dateKey: string
  /** Seconds the member is expected to log that day; 0 means no target. */
  expectedSeconds: number
  /** Seconds of completed entries started on the local day. */
  loggedSeconds: number
  /** Latest greatest(createdAt, endedAt) among the day's entries. */
  lastCompletedAt: Date | null
  /** Latest endedAt among the day's entries. */
  lastEndedAt: Date | null
  /** Instant the local day ends (next local midnight). */
  localDayEnd: Date
}

export type RewardDayResult = {
  dateKey: string
  coverage: number
  onTime: boolean
  closed: boolean
  deadline: Date
}

export type RewardScore = {
  /** 0–70, unrounded. */
  coveragePoints: number
  /** 0–30, unrounded. */
  onTimePoints: number
  /** Whole points, 0–100; ranks are shared on this value. */
  score: number
  /** Unrounded total, used only to order rows within a shared rank. */
  rawScore: number
  grade: PerformanceGrade
  badge: PerformanceBadge
  eligibleDays: number
  closedDays: number
  onTimeDays: number
  provisional: boolean
  days: RewardDayResult[]
}

/** Per-day coverage, capped at 100% so a long day cannot offset a missed one. */
export function dayCoverage(loggedSeconds: number, expectedSeconds: number) {
  if (expectedSeconds <= 0) return loggedSeconds > 0 ? 1 : 0
  return Math.min(1, Math.max(0, loggedSeconds) / expectedSeconds)
}

/**
 * Logging deadline for a local day: 24 h after the later of local end of day
 * and the last entry's end (so an overnight shift gets 24 h after it ends).
 */
export function dayDeadline(localDayEnd: Date, lastEndedAt: Date | null) {
  const base = Math.max(localDayEnd.getTime(), lastEndedAt?.getTime() ?? 0)
  return new Date(base + ON_TIME_WINDOW_MS)
}

/**
 * A day is on time when it has logged time and its entries were all
 * completed by the deadline plus the sync grace. A late backfill makes the
 * day late (it still adds coverage).
 */
export function isDayOnTime(day: RewardDayInput) {
  if (day.loggedSeconds <= 0 || !day.lastCompletedAt) return false
  const deadline = dayDeadline(day.localDayEnd, day.lastEndedAt)
  return day.lastCompletedAt.getTime() <= deadline.getTime() + SYNC_GRACE_MS
}

/** A day closes once its deadline and grace have passed. */
export function isDayClosed(day: RewardDayInput, now: Date) {
  const deadline = dayDeadline(day.localDayEnd, day.lastEndedAt)
  return now.getTime() > deadline.getTime() + SYNC_GRACE_MS
}

export function gradeForRewardScore(score: number): PerformanceGrade {
  return gradeForScore(score)
}

export function badgeForRewardScore(score: number): PerformanceBadge {
  return badgeForGrade(gradeForScore(score))
}

/**
 * Score a member over their eligible days. Open (not yet closed) days with
 * full coverage still count, but an open day with a shortfall is left out so
 * an in-progress day never drags the score down before its deadline.
 */
export function computeRewardScore(
  eligibleDays: RewardDayInput[],
  now: Date,
): RewardScore {
  const days: RewardDayResult[] = []
  let coverageSum = 0
  let onTimeCount = 0
  let counted = 0
  let closedDays = 0

  for (const day of eligibleDays) {
    const coverage = dayCoverage(day.loggedSeconds, day.expectedSeconds)
    const closed = isDayClosed(day, now)
    const onTime = isDayOnTime(day)
    days.push({
      dateKey: day.dateKey,
      coverage,
      onTime,
      closed,
      deadline: dayDeadline(day.localDayEnd, day.lastEndedAt),
    })
    if (closed) closedDays += 1
    if (!closed && !(coverage >= 1 && onTime)) continue
    counted += 1
    coverageSum += coverage
    if (onTime) onTimeCount += 1
  }

  const coveragePoints =
    counted > 0 ? (coverageSum / counted) * REWARD_WEIGHTS.coverage : 0
  const onTimePoints =
    counted > 0 ? (onTimeCount / counted) * REWARD_WEIGHTS.onTime : 0
  const rawScore = coveragePoints + onTimePoints
  const score = Math.max(0, Math.min(100, Math.round(rawScore)))

  return {
    coveragePoints,
    onTimePoints,
    score,
    rawScore,
    grade: gradeForRewardScore(score),
    badge: badgeForRewardScore(score),
    eligibleDays: counted,
    closedDays,
    onTimeDays: onTimeCount,
    provisional: closedDays < MIN_CLOSED_DAYS,
    days,
  }
}

/**
 * Competition ranking on the displayed score: equal scores share a rank and
 * the next rank skips (1, 1, 3). Input must already be sorted by score desc;
 * tie-breaks only decide row order and never change a rank.
 */
export function assignSharedRanks<T extends { score: number }>(
  sorted: T[],
): Array<T & { rank: number }> {
  let previousScore: number | null = null
  let previousRank = 0
  return sorted.map((row, index) => {
    const rank = row.score === previousScore ? previousRank : index + 1
    previousScore = row.score
    previousRank = rank
    return { ...row, rank }
  })
}
