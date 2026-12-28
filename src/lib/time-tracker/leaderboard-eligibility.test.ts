import { describe, expect, it } from 'vitest'
import { eligibleDays, periodDateKeys } from './leaderboard-eligibility'
import type { EligibilityInput } from './leaderboard-eligibility'

// Sep 2026: Tue 1 … Sat 5, Sun 6, Mon 7 … Sat 12.
const CONFIG = {
  holidays: new Set<string>(),
  breakAllowanceHours: 1,
  saturdayMinimumHours: 4,
}

function input(overrides: Partial<EligibilityInput> = {}): EligibilityInput {
  return {
    dateKeys: periodDateKeys('2026-09-01', '2026-09-12'),
    joinDate: null,
    leaveDates: new Set(),
    workedDates: new Set(),
    config: CONFIG,
    expectedDailyHours: 8,
    ...overrides,
  }
}

function reasonFor(result: ReturnType<typeof eligibleDays>, dateKey: string) {
  return result.excluded.find((day) => day.dateKey === dateKey)?.reason
}

describe('eligibleDays (REQ-4, REQ-5)', () => {
  it('counts weekdays with weekday expected time and excludes Sundays', () => {
    const result = eligibleDays(input())
    expect(result.eligible.map((d) => d.dateKey)).toEqual([
      '2026-09-01',
      '2026-09-02',
      '2026-09-03',
      '2026-09-04',
      '2026-09-07',
      '2026-09-08',
      '2026-09-09',
      '2026-09-10',
      '2026-09-11',
    ])
    expect(result.eligible[0].expectedSeconds).toBe(7 * 3600)
    expect(reasonFor(result, '2026-09-06')).toBe('weekend')
  })

  it('excludes a declared leave day and a configured holiday with reasons', () => {
    const result = eligibleDays(
      input({
        leaveDates: new Set(['2026-09-02']),
        config: { ...CONFIG, holidays: new Set(['2026-09-03']) },
      }),
    )
    expect(reasonFor(result, '2026-09-02')).toBe('leave')
    expect(reasonFor(result, '2026-09-03')).toBe('holiday')
    expect(result.eligible.some((d) => d.dateKey === '2026-09-02')).toBe(false)
  })

  it('counts a withdrawn leave day again (no current declaration)', () => {
    const result = eligibleDays(input({ leaveDates: new Set() }))
    expect(result.eligible.some((d) => d.dateKey === '2026-09-02')).toBe(true)
  })

  it('counts a Saturday only after a worked previous Saturday', () => {
    const notWorker = eligibleDays(input())
    expect(reasonFor(notWorker, '2026-09-05')).toBe('not_saturday_worker')

    const worker = eligibleDays(
      input({ workedDates: new Set(['2026-08-29', '2026-09-05']) }),
    )
    const sat5 = worker.eligible.find((d) => d.dateKey === '2026-09-05')
    const sat12 = worker.eligible.find((d) => d.dateKey === '2026-09-12')
    expect(sat5?.expectedSeconds).toBe(4 * 3600)
    expect(sat12?.expectedSeconds).toBe(4 * 3600)
  })

  it('treats Saturday as a rest day when the Saturday minimum is 0', () => {
    const result = eligibleDays(
      input({
        workedDates: new Set(['2026-08-29']),
        config: { ...CONFIG, saturdayMinimumHours: 0 },
      }),
    )
    expect(reasonFor(result, '2026-09-05')).toBe('weekend')
  })

  it('excludes days before the join date', () => {
    const result = eligibleDays(input({ joinDate: '2026-09-03' }))
    expect(reasonFor(result, '2026-09-01')).toBe('before_join')
    expect(result.eligible[0].dateKey).toBe('2026-09-03')
  })

  it('lets leave win over entries logged the same day', () => {
    const result = eligibleDays(
      input({
        leaveDates: new Set(['2026-09-04']),
        workedDates: new Set(['2026-09-04']),
      }),
    )
    expect(reasonFor(result, '2026-09-04')).toBe('leave')
  })
})
