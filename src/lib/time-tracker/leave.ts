import { isValidDateKey } from '#/lib/time-tracker/dates'

/**
 * Leave types a member can answer in the morning check-in (and later plan on
 * the schedule). Stored after `leave:<date>:` in the attendance audit event.
 */
export const LEAVE_TYPES = ['SICK_LEAVE', 'VACATION_LEAVE'] as const
export type LeaveType = (typeof LEAVE_TYPES)[number]

export const LEAVE_TYPE_LABELS: Record<LeaveType, string> = {
  SICK_LEAVE: 'Sick Leave',
  VACATION_LEAVE: 'Vacation Leave',
}

const LEAVE_DETAIL_PREFIX = 'leave:'

/**
 * Audit details for a leave answer. The untyped legacy form `leave:<date>` is
 * still written on withdrawal and accepted on read, so older declarations
 * (and withdrawals of newer typed ones) keep resolving for a date.
 */
export function leaveDetails(date: string, leaveType?: LeaveType | null) {
  return leaveType
    ? `${LEAVE_DETAIL_PREFIX}${date}:${leaveType}`
    : `${LEAVE_DETAIL_PREFIX}${date}`
}

export function parseLeaveDetails(
  details: string | null | undefined,
): { date: string; leaveType: LeaveType | null } | null {
  if (!details || !details.startsWith(LEAVE_DETAIL_PREFIX)) return null
  const parts = details.slice(LEAVE_DETAIL_PREFIX.length).split(':')
  const date = parts[0]
  if (!isValidDateKey(date)) return null
  if (parts.length === 1) return { date, leaveType: null }
  if (parts.length !== 2) return null
  const leaveType = LEAVE_TYPES.find((type) => type === parts[1])
  return leaveType ? { date, leaveType } : null
}

/** Every audit-details form that can carry the answer for a date. */
export function leaveDetailVariants(date: string) {
  return [
    leaveDetails(date),
    ...LEAVE_TYPES.map((leaveType) => leaveDetails(date, leaveType)),
  ]
}
