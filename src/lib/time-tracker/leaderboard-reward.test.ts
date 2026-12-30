import { describe, expect, it } from 'vitest'
import {
  assignSharedRanks,
  computeRewardScore,
  dayCoverage,
  dayDeadline,
  isDayOnTime,
} from './leaderboard-reward'
import type { RewardDayInput } from './leaderboard-reward'

const HOUR = 3_600_000
const EXPECTED = 7 * 3600

/** A Manila-local day: ends at the next local midnight (UTC+8). */
function day(
  dateKey: string,
  overrides: Partial<RewardDayInput> = {},
): RewardDayInput {
  const localDayEnd = new Date(`${dateKey}T16:00:00.000Z`) // next 00:00 +08
  return {
    dateKey,
    expectedSeconds: EXPECTED,
    loggedSeconds: EXPECTED,
    lastCompletedAt: new Date(localDayEnd.getTime() - 2 * HOUR),
    lastEndedAt: new Date(localDayEnd.getTime() - 2 * HOUR),
    localDayEnd,
    ...overrides,
  }
}

const LATER = new Date('2026-10-30T00:00:00.000Z') // every day closed

describe('coverage (REQ-2)', () => {
  it('scores 90% coverage on every day as 63/70', () => {
    const days = ['2026-09-01', '2026-09-02', '2026-09-03'].map((d) =>
      day(d, { loggedSeconds: EXPECTED * 0.9 }),
    )
    expect(computeRewardScore(days, LATER).coveragePoints).toBeCloseTo(63)
  })

  it('caps a 120% day so it cannot offset a 0% day', () => {
    expect(dayCoverage(EXPECTED * 1.2, EXPECTED)).toBe(1)
    const result = computeRewardScore(
      [
        day('2026-09-01', { loggedSeconds: EXPECTED * 1.2 }),
        day('2026-09-02', {
          loggedSeconds: 0,
          lastCompletedAt: null,
          lastEndedAt: null,
        }),
      ],
      LATER,
    )
    expect(result.coveragePoints).toBeCloseTo(35)
  })
})

describe('on-time logging (REQ-3)', () => {
  it('counts a record completed before the deadline', () => {
    expect(isDayOnTime(day('2026-09-01'))).toBe(true)
  })

  it('rejects a timer started on time but stopped after the deadline', () => {
    const d = day('2026-09-01')
    const late = new Date(d.localDayEnd.getTime() + 30 * HOUR)
    // Completion is greatest(createdAt, endedAt): the late stop decides it.
    expect(
      isDayOnTime({ ...d, lastCompletedAt: late, lastEndedAt: d.lastEndedAt }),
    ).toBe(false)
  })

  it('gives an overnight shift 24 h after the shift ends', () => {
    const d = day('2026-09-01')
    const shiftEnd = new Date(d.localDayEnd.getTime() + 6 * HOUR)
    expect(dayDeadline(d.localDayEnd, shiftEnd).getTime()).toBe(
      shiftEnd.getTime() + 24 * HOUR,
    )
    const completed = new Date(shiftEnd.getTime() + 23 * HOUR)
    expect(
      isDayOnTime({ ...d, lastEndedAt: shiftEnd, lastCompletedAt: completed }),
    ).toBe(true)
  })

  it('accepts a sync 10 min after the deadline and rejects one 20 min after', () => {
    const d = day('2026-09-01')
    const deadline = dayDeadline(d.localDayEnd, d.lastEndedAt).getTime()
    expect(
      isDayOnTime({ ...d, lastCompletedAt: new Date(deadline + 10 * 60_000) }),
    ).toBe(true)
    expect(
      isDayOnTime({ ...d, lastCompletedAt: new Date(deadline + 20 * 60_000) }),
    ).toBe(false)
  })

  it('a day with no logged time is not on time', () => {
    expect(
      isDayOnTime(
        day('2026-09-01', {
          loggedSeconds: 0,
          lastCompletedAt: null,
          lastEndedAt: null,
        }),
      ),
    ).toBe(false)
  })
})

describe('manual and timer both earn coverage (REQ-5)', () => {
  it('lets a manual-only day reach full coverage', () => {
    // The engine only sees logged seconds; the source split never discounts.
    const result = computeRewardScore([day('2026-09-01')], LATER)
    expect(result.coveragePoints).toBe(70)
    expect(result.score).toBe(100)
  })
})

describe('provisional and open days (REQ-4)', () => {
  it('is provisional below three closed days and scored at three', () => {
    const two = [day('2026-09-01'), day('2026-09-02')]
    expect(computeRewardScore(two, LATER).provisional).toBe(true)
    const three = [...two, day('2026-09-03')]
    expect(computeRewardScore(three, LATER).provisional).toBe(false)
  })

  it('does not let an open day with a shortfall lower the score', () => {
    const now = new Date('2026-09-03T10:00:00.000Z') // Sep 3 still open
    const result = computeRewardScore(
      [
        day('2026-09-01'),
        day('2026-09-03', {
          loggedSeconds: 3600,
          lastCompletedAt: new Date('2026-09-03T09:00:00.000Z'),
          lastEndedAt: new Date('2026-09-03T09:00:00.000Z'),
        }),
      ],
      now,
    )
    expect(result.score).toBe(100)
    expect(result.days.find((d) => d.dateKey === '2026-09-03')?.closed).toBe(
      false,
    )
  })
})

describe('shared ranks (REQ-6)', () => {
  it('gives equal displayed scores the same rank and skips the next', () => {
    const ranked = assignSharedRanks([
      { id: 'a', score: 95 },
      { id: 'b', score: 95 },
      { id: 'c', score: 80 },
      { id: 'd', score: 80 },
      { id: 'e', score: 70 },
    ])
    expect(ranked.map((r) => r.rank)).toEqual([1, 1, 3, 3, 5])
  })
})
