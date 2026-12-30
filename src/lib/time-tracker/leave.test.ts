import { describe, expect, it } from 'vitest'
import { leaveDetails, leaveDetailVariants, parseLeaveDetails } from './leave'

describe('leave audit details', () => {
  it('formats typed leave and keeps the legacy untyped form', () => {
    expect(leaveDetails('2026-12-21', 'SICK_LEAVE')).toBe(
      'leave:2026-12-21:SICK_LEAVE',
    )
    expect(leaveDetails('2026-12-21', 'VACATION_LEAVE')).toBe(
      'leave:2026-12-21:VACATION_LEAVE',
    )
    expect(leaveDetails('2026-12-21')).toBe('leave:2026-12-21')
    expect(leaveDetails('2026-12-21', null)).toBe('leave:2026-12-21')
  })

  it('parses typed answers and legacy untyped answers', () => {
    expect(parseLeaveDetails('leave:2026-12-21:SICK_LEAVE')).toEqual({
      date: '2026-12-21',
      leaveType: 'SICK_LEAVE',
    })
    expect(parseLeaveDetails('leave:2026-12-21:VACATION_LEAVE')).toEqual({
      date: '2026-12-21',
      leaveType: 'VACATION_LEAVE',
    })
    expect(parseLeaveDetails('leave:2026-12-21')).toEqual({
      date: '2026-12-21',
      leaveType: null,
    })
  })

  it('rejects malformed, non-leave, and unknown-type details', () => {
    expect(parseLeaveDetails(null)).toBeNull()
    expect(parseLeaveDetails('holiday:2026-12-21')).toBeNull()
    expect(parseLeaveDetails('leave:not-a-date')).toBeNull()
    expect(parseLeaveDetails('leave:2026-12-21:EMERGENCY_LEAVE')).toBeNull()
    expect(parseLeaveDetails('leave:2026-12-21:SICK_LEAVE:extra')).toBeNull()
  })

  it('lists every details variant that can answer for a date', () => {
    expect(leaveDetailVariants('2026-12-21')).toEqual([
      'leave:2026-12-21',
      'leave:2026-12-21:SICK_LEAVE',
      'leave:2026-12-21:VACATION_LEAVE',
    ])
  })
})
