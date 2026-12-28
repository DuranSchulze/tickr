export type CalendarEntry = {
  id: string
  description: string
  startedAt: string
  endedAt: string | null
  // Original (unclipped) bounds of the underlying time entry. For a slice of a
  // multi-day entry these point at the real start/end, while startedAt/endedAt
  // are clamped to this calendar day's midnight boundaries.
  sourceStartedAt: string
  sourceEndedAt: string | null
  durationSeconds: number
  taskName: string | null
  billable: boolean
  project: {
    name: string
    color: string
  } | null
}

export type CalendarEntriesPayload = {
  todayDate: string
  month: string
  workspaceId: string
  timezone: string
  member: {
    id: string
    name: string
    email: string
    departmentName: string | null
    departmentColor: string | null
  }
  entriesByDate: Record<string, CalendarEntry[]>
}

export type CalendarMemberOption = CalendarEntriesPayload['member']

export type CalendarPagePayload = {
  calendar: CalendarEntriesPayload
  canViewTeamCalendars: boolean
  currentMemberId: string
  memberOptions: CalendarMemberOption[]
}
