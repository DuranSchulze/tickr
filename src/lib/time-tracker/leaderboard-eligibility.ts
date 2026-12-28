import { addDateKeyDays } from '#/lib/time-tracker/dates'
/**
 * Which days count toward the logging-reward score (TIM-1). Pure.
 *
 * Reuses the daily-report day rules: weekdays count; Saturdays count only for
 * members who logged time the previous Saturday (and only when Saturdays have
 * a minimum); Sundays and configured holidays are rest days; declared leave
 * and days before the join date never count.
 */
import {
  getDayKind,
  memberMinimumSeconds,
  minimumSecondsFor,
} from './daily-report'
import type { DailyReportConfig } from './daily-report'

export type ExclusionReason =
  | 'before_join'
  | 'holiday'
  | 'weekend'
  | 'not_saturday_worker'
  | 'leave'

export type EligibleDay = { dateKey: string; expectedSeconds: number }
export type ExcludedDay = { dateKey: string; reason: ExclusionReason }

export type EligibilityInput = {
  /** Period dates already elapsed (period start → min(period end, today)). */
  dateKeys: string[]
  /** Workspace-local join date; days before it never count. */
  joinDate: string | null
  /** Local dates the member currently has declared as leave. */
  leaveDates: Set<string>
  /** Local dates with logged time (must include the Saturday before the period). */
  workedDates: Set<string>
  config: Pick<
    DailyReportConfig,
    'holidays' | 'breakAllowanceHours' | 'saturdayMinimumHours'
  >
  expectedDailyHours: number
}

export function periodDateKeys(start: string, end: string): string[] {
  const keys: string[] = []
  for (let key = start; key <= end; key = addDateKeyDays(key, 1)) {
    keys.push(key)
  }
  return keys
}

export function eligibleDays(input: EligibilityInput): {
  eligible: EligibleDay[]
  excluded: ExcludedDay[]
} {
  const eligible: EligibleDay[] = []
  const excluded: ExcludedDay[] = []

  for (const dateKey of input.dateKeys) {
    if (input.joinDate && dateKey < input.joinDate) {
      excluded.push({ dateKey, reason: 'before_join' })
      continue
    }
    const kind = getDayKind(dateKey, input.config.holidays)
    if (kind === 'holiday') {
      excluded.push({ dateKey, reason: 'holiday' })
      continue
    }
    const dayMinimum = minimumSecondsFor(
      kind,
      input.config,
      input.expectedDailyHours,
    )
    if (kind === 'sunday' || dayMinimum <= 0) {
      excluded.push({ dateKey, reason: 'weekend' })
      continue
    }
    const saturdayWorker =
      kind === 'saturday' && input.workedDates.has(addDateKeyDays(dateKey, -7))
    const expectedSeconds = memberMinimumSeconds(
      kind,
      dayMinimum,
      saturdayWorker,
    )
    if (expectedSeconds <= 0) {
      excluded.push({ dateKey, reason: 'not_saturday_worker' })
      continue
    }
    // Leave wins over any entry logged the same day.
    if (input.leaveDates.has(dateKey)) {
      excluded.push({ dateKey, reason: 'leave' })
      continue
    }
    eligible.push({ dateKey, expectedSeconds })
  }

  return { eligible, excluded }
}
