import { describe, expect, it } from 'vitest'
import {
  buildDateKeyRange,
  buildReportDays,
  describeDay,
  filterHolidaysInRange,
  holidayBadgeLabel,
  holidayTitle,
  mergeHolidays,
  parseNagerHolidays,
  weekdayName,
  yearsInRange,
} from './holidays'
import type { Holiday } from './holidays'

describe('parseNagerHolidays', () => {
  it('keeps valid nationwide holidays and skips bad or regional items', () => {
    expect(
      parseNagerHolidays([
        { date: '2026-12-25', name: 'Christmas Day', global: true },
        { date: '2026-12-30', localName: 'Rizal Day', name: '' },
        { date: '2026-02-30', name: 'Invalid date' },
        { date: '2026-06-01', name: 'Regional', global: false },
        null,
        'nope',
      ]),
    ).toEqual([
      { date: '2026-12-25', name: 'Christmas Day', source: 'api' },
      { date: '2026-12-30', name: 'Rizal Day', source: 'api' },
    ])
  })

  it('returns an empty list for a non-array payload', () => {
    expect(parseNagerHolidays({ error: 'x' })).toEqual([])
    expect(parseNagerHolidays(null)).toEqual([])
  })
})

describe('mergeHolidays', () => {
  const api: Holiday[] = [
    { date: '2026-12-25', name: 'Christmas Day', source: 'api' },
    { date: '2026-04-03', name: 'Good Friday', source: 'api' },
  ]

  it('adds env-only dates as generic holidays and sorts by date', () => {
    expect(mergeHolidays(api, ['2026-03-20', 'not-a-date'])).toEqual([
      { date: '2026-03-20', name: 'Holiday', source: 'env' },
      { date: '2026-04-03', name: 'Good Friday', source: 'api' },
      { date: '2026-12-25', name: 'Christmas Day', source: 'api' },
    ])
  })

  it('prefers the API name when both sources list a date', () => {
    expect(mergeHolidays(api, ['2026-12-25'])).toContainEqual({
      date: '2026-12-25',
      name: 'Christmas Day',
      source: 'api',
    })
    expect(mergeHolidays(api, ['2026-12-25'])).toHaveLength(2)
  })

  it('joins distinct API names on the same date without duplicating', () => {
    const merged = mergeHolidays(
      [
        { date: '2027-04-09', name: 'Day of Valor', source: 'api' },
        { date: '2027-04-09', name: 'Maundy Thursday', source: 'api' },
        { date: '2027-04-09', name: 'Day of Valor', source: 'api' },
      ],
      [],
    )
    expect(merged).toEqual([
      {
        date: '2027-04-09',
        name: 'Day of Valor / Maundy Thursday',
        source: 'api',
      },
    ])
  })
})

describe('date helpers', () => {
  it('filters holidays to an inclusive range', () => {
    const holidays: Holiday[] = [
      { date: '2026-12-24', name: 'Eve', source: 'api' },
      { date: '2026-12-25', name: 'Day', source: 'api' },
      { date: '2027-01-01', name: 'New Year', source: 'api' },
    ]
    expect(
      filterHolidaysInRange(holidays, '2026-12-25', '2027-01-01').map(
        (h) => h.date,
      ),
    ).toEqual(['2026-12-25', '2027-01-01'])
  })

  it('lists years and every date key in a range', () => {
    expect(yearsInRange('2026-12-28', '2027-01-02')).toEqual([2026, 2027])
    expect(buildDateKeyRange('2026-12-30', '2027-01-02')).toEqual([
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ])
    expect(buildDateKeyRange('2026-12-30', '2026-12-29')).toEqual([])
    expect(buildDateKeyRange('bad', '2026-12-29')).toEqual([])
  })

  it('names weekdays independent of timezone', () => {
    expect(weekdayName('2026-12-19')).toBe('Saturday')
    expect(weekdayName('2026-12-20')).toBe('Sunday')
    expect(weekdayName('2026-12-21')).toBe('Monday')
  })
})

describe('describeDay', () => {
  it('labels holidays even when time was logged', () => {
    expect(describeDay('2026-12-25', 'Christmas Day', true)).toBe(
      'Holiday – Christmas Day',
    )
    expect(describeDay('2026-12-25', 'Christmas Day', false)).toBe(
      'Holiday – Christmas Day',
    )
  })

  it('appends the weekday for a holiday on a weekend', () => {
    expect(describeDay('2026-12-26', 'Boxing Day', false)).toBe(
      'Holiday – Boxing Day (Saturday)',
    )
  })

  it('uses a plain label for unnamed env-only holidays', () => {
    expect(describeDay('2026-12-21', 'Holiday', false)).toBe('Holiday')
    expect(describeDay('2026-12-26', 'Holiday', false)).toBe(
      'Holiday (Saturday)',
    )
  })

  it('explains empty weekends and working days', () => {
    expect(describeDay('2026-12-19', null, false)).toBe('Saturday')
    expect(describeDay('2026-12-20', null, false)).toBe('Sunday')
    expect(describeDay('2026-12-21', null, false)).toBe('No logs')
  })

  it('is blank for a normal working day with logs, and a worked weekend', () => {
    expect(describeDay('2026-12-21', null, true)).toBe('')
    expect(describeDay('2026-12-19', null, true)).toBe('')
  })
})

describe('buildReportDays', () => {
  const holidays: Holiday[] = [
    { date: '2026-12-25', name: 'Christmas Day', source: 'api' },
  ]

  it('returns every day in the range, including weekends and empty days', () => {
    const days = buildReportDays(
      '2026-12-20',
      '2026-12-26',
      [
        { date: '2026-12-21', durationSeconds: 3600, billable: true },
        { date: '2026-12-21', durationSeconds: 1800, billable: false },
        { date: '2026-12-25', durationSeconds: 7200, billable: true },
        // Outside the range: ignored.
        { date: '2026-12-27', durationSeconds: 999, billable: true },
      ],
      holidays,
    )

    expect(days.map((d) => [d.date, d.weekday, d.details])).toEqual([
      ['2026-12-20', 'Sunday', 'Sunday'],
      ['2026-12-21', 'Monday', ''],
      ['2026-12-22', 'Tuesday', 'No logs'],
      ['2026-12-23', 'Wednesday', 'No logs'],
      ['2026-12-24', 'Thursday', 'No logs'],
      ['2026-12-25', 'Friday', 'Holiday – Christmas Day'],
      ['2026-12-26', 'Saturday', 'Saturday'],
    ])
    expect(days[1]).toMatchObject({
      entryCount: 2,
      totalSeconds: 5400,
      billableSeconds: 3600,
      holidayName: null,
    })
    expect(days[5]).toMatchObject({
      entryCount: 1,
      totalSeconds: 7200,
      holidayName: 'Christmas Day',
    })
    expect(days[0]).toMatchObject({ entryCount: 0, totalSeconds: 0 })
  })

  it('reconciles day totals with in-range entry totals', () => {
    const entries = [
      { date: '2026-12-21', durationSeconds: 3600, billable: true },
      { date: '2026-12-22', durationSeconds: 120, billable: false },
    ]
    const days = buildReportDays('2026-12-21', '2026-12-27', entries, [])
    expect(days).toHaveLength(7)
    expect(days.reduce((sum, d) => sum + d.totalSeconds, 0)).toBe(3720)
  })

  it('gives a member with no entries a full grid', () => {
    const days = buildReportDays('2026-12-21', '2026-12-27', [], holidays)
    expect(days).toHaveLength(7)
    expect(days.every((d) => d.entryCount === 0)).toBe(true)
    expect(days.map((d) => d.details)).toEqual([
      'No logs',
      'No logs',
      'No logs',
      'No logs',
      'Holiday – Christmas Day',
      'Saturday',
      'Sunday',
    ])
  })
})

describe('holiday badge labels', () => {
  it('names API holidays and avoids repeating the generic name', () => {
    expect(holidayBadgeLabel('Christmas Day')).toBe('Holiday · Christmas Day')
    expect(holidayTitle('Christmas Day')).toBe('Holiday: Christmas Day')
    expect(holidayBadgeLabel('Holiday')).toBe('Holiday')
    expect(holidayTitle('Holiday')).toBe('Holiday')
  })
})
