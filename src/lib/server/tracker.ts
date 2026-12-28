import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import {
  inviteMemberSchema,
  createRoleSchema,
  updateRolePermissionsSchema,
  analyticsRangeSchema,
  analyticsOverviewSchema,
  reportsRangeSchema,
  timesheetQuerySchema,
  calendarMonthSchema,
  deviceLocationSchema,
  createProjectSchema,
  updateProjectSchema,
  idSchema,
  createClientSchema,
  updateClientSchema,
  createTagSchema,
  updateTagSchema,
  createDepartmentSchema,
  updateDepartmentSchema,
  createCohortSchema,
  updateCohortSchema,
  updateWorkspaceMemberSchema,
  setMemberStatusSchema,
  updateWorkspaceBillingSchema,
  updateMemberBillableRateSchema,
  memberIdSchema,
  setMemberClientBillableRateSchema,
  unsetMemberClientBillableRateSchema,
  updateMemberDetailSchema,
  timerPresetInputSchema,
  timerPresetIdSchema,
  entryIdSchema,
  entryInputSchema,
  bulkEntryIdsSchema,
  overlapCheckSchema,
  startTimerSchema,
  stopTimerSchema,
  updateActiveTimerSchema,
  updateEntrySchema,
  updateWorkspaceSettingsSchema,
  updateProfileSchema,
} from './tracker/shared/schemas'
import {
  exportSortByValues,
  exportSortOrderValues,
} from '#/lib/time-tracker/export-sort'

const calendarPageSchema = calendarMonthSchema.extend({
  memberId: z.string().trim().min(1).max(128).optional(),
})

const departmentMemberCalendarSchema = calendarMonthSchema.extend({
  memberId: z.string().min(1),
})

const paginatedEntriesSchema = z.object({
  cursor: z
    .string()
    .refine((cursor) => {
      const separator = cursor.indexOf('|')
      const timestamp = separator === -1 ? cursor : cursor.slice(0, separator)
      const id = separator === -1 ? undefined : cursor.slice(separator + 1)
      return (
        z.string().datetime().safeParse(timestamp).success &&
        (id === undefined || (id.length > 0 && id.length <= 30))
      )
    }, 'Invalid entries cursor')
    .optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  startDate: z.string().date().optional(),
  endDate: z.string().date().optional(),
})

const departmentDashboardSchema = z.object({
  startDate: z.string().date(),
  endDate: z.string().date(),
  departmentId: z.string().optional(),
  memberId: z.string().optional(),
  q: z.string().trim().max(120).optional(),
  projectPage: z.coerce.number().int().min(1).optional(),
})

const departmentMemberActivitySchema = z.object({
  memberId: z.string().min(1),
})

const departmentMemberDetailSchema = z.object({
  memberId: z.string().min(1),
  startDate: z.string().date().optional(),
  endDate: z.string().date().optional(),
  page: z.coerce.number().int().min(1).optional(),
  description: z.string().trim().max(200).optional(),
})

const workspaceActivitySchema = z.object({
  departmentId: z.string().optional(),
  q: z.string().trim().max(120).optional(),
})

const locationHistorySchema = z.object({
  memberId: z.string().trim().min(1).optional(),
})

const refreshEntryLocationSchema = z.object({
  id: z.string().min(1),
  deviceLocation: deviceLocationSchema,
})

const attachEntryOriginSchema = z.object({
  entryId: z.string().min(1),
  deviceLocation: deviceLocationSchema.optional(),
})

const myLocationSchema = z.object({
  deviceLocation: deviceLocationSchema.optional(),
})

const reportSortSchema = z.object({
  sortBy: z.enum(exportSortByValues).optional(),
  sortOrder: z.enum(exportSortOrderValues).optional(),
})

const memberReportRangeSchema = z.object({
  memberId: z.string().min(1),
  startDate: z.string().date(), // YYYY-MM-DD
  endDate: z.string().date(), // YYYY-MM-DD
})

const reportFilterIdsSchema = z.array(z.string().min(1)).max(500).optional()

const memberMonthlyReportSchema = memberReportRangeSchema
  .extend({
    clientIds: reportFilterIdsSchema,
    projectIds: reportFilterIdsSchema,
    tagIds: reportFilterIdsSchema,
  })
  .merge(reportSortSchema)

const MAX_HOLIDAY_RANGE_DAYS = 400

const holidayRangeSchema = z
  .object({
    startDate: z.string().date(), // YYYY-MM-DD
    endDate: z.string().date(), // YYYY-MM-DD
  })
  .refine(
    ({ startDate, endDate }) => {
      const days =
        (Date.parse(`${endDate}T00:00:00Z`) -
          Date.parse(`${startDate}T00:00:00Z`)) /
        86_400_000
      return days >= 0 && days <= MAX_HOLIDAY_RANGE_DAYS
    },
    { message: 'Invalid holiday date range.' },
  )

const bulkReportSchema = z
  .object({
    startDate: z.string().date(), // YYYY-MM-DD
    endDate: z.string().date(), // YYYY-MM-DD
    scopeType: z.enum(['all', 'client', 'department', 'tag']),
    scopeId: z.string().optional(),
    memberId: z.string().optional(),
    clientId: z.string().optional(),
  })
  .merge(reportSortSchema)

const paginatedMembersSchema = z.object({
  page: z.number().int().min(0),
  pageSize: z.number().int().min(1).max(100),
  search: z.string().optional(),
  roleId: z.string().optional(),
  departmentId: z.string().optional(),
  cohortId: z.string().optional(),
  status: z.string().optional(),
})

export const getTrackerStateFn = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { getTrackerState } = await import('./tracker/state.server')
    return getTrackerState()
  },
)

/**
 * Cross-device sync heartbeat — a per-member change stamp (running entry +
 * max updated_at + entry count), NOT entry data. Polled by
 * TaskSyncCoordinator while a task-data route is visible so a page left open
 * on another device picks up remote starts/stops/edits within one poll
 * interval. Kept deliberately tiny; do not grow it into a state payload.
 */
export const getTrackerPulseFn = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { getTrackerPulse } = await import('./tracker/pulse.server')
    return getTrackerPulse()
  },
)

/**
 * Lite version — skips the time-entry query entirely.
 * Use on every route that does NOT render the timer dashboard:
 * analytics, catalogs, members, settings, profile.
 */
export const getTrackerStateLiteFn = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { getTrackerStateLite } = await import('./tracker/state-lite.server')
    return getTrackerStateLite()
  },
)

export const getCatalogBootstrapStateFn = createServerFn({
  method: 'GET',
}).handler(async () => {
  const { getTrackerStateLite } = await import('./tracker/state-lite.server')
  return getTrackerStateLite('catalogs.view')
})

export const getMemberDirectoryStateFn = createServerFn({
  method: 'GET',
}).handler(async () => {
  const { getTrackerStateLite } = await import('./tracker/state-lite.server')
  return getTrackerStateLite('members.view')
})

export const getWorkspaceSettingsStateFn = createServerFn({
  method: 'GET',
}).handler(async () => {
  const { getTrackerStateLite } = await import('./tracker/state-lite.server')
  return getTrackerStateLite('workspace.settings.view')
})

export const getMemberAnalyticsFn = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { getMemberAnalytics } =
      await import('./tracker/members/member-analytics.server')
    return getMemberAnalytics()
  },
)

export const getPaginatedMembersFn = createServerFn({ method: 'GET' })
  .inputValidator((input) => paginatedMembersSchema.parse(input))
  .handler(async ({ data }) => {
    const { getPaginatedMembers } =
      await import('./tracker/members/paginated-members.server')
    return getPaginatedMembers(data)
  })

export const getAnalyticsFn = createServerFn({ method: 'GET' })
  .inputValidator((input) => analyticsRangeSchema.parse(input))
  .handler(async ({ data }) => {
    const { getAnalytics } = await import('./tracker/analytics.server')
    return getAnalytics(data)
  })

export const getAnalyticsOverviewFn = createServerFn({ method: 'GET' })
  .inputValidator((input) => analyticsOverviewSchema.parse(input))
  .handler(async ({ data }) => {
    const { getAnalyticsOverview } =
      await import('./tracker/analytics-overview.server')
    return getAnalyticsOverview(data)
  })

export const getReportsFn = createServerFn({ method: 'GET' })
  .inputValidator((input) => reportsRangeSchema.parse(input))
  .handler(async ({ data }) => {
    const { getReports } = await import('./tracker/reports.server')
    return getReports(data)
  })

export const getTimesheetFn = createServerFn({ method: 'GET' })
  .inputValidator((input) => timesheetQuerySchema.parse(input))
  .handler(async ({ data }) => {
    const { getTimesheet } = await import('./tracker/timesheet.server')
    return getTimesheet(data)
  })

export const getTimesheetExportFn = createServerFn({ method: 'GET' })
  .inputValidator((input) =>
    timesheetQuerySchema.omit({ page: true }).parse(input),
  )
  .handler(async ({ data }) => {
    const { getTimesheetExport } = await import('./tracker/timesheet.server')
    return getTimesheetExport(data)
  })

export const getCalendarEntriesFn = createServerFn({ method: 'GET' })
  .inputValidator((input) => calendarMonthSchema.parse(input))
  .handler(async ({ data }) => {
    const { getCalendarEntries } = await import('./tracker/calendar.server')
    return getCalendarEntries(data)
  })

export const getCalendarPageFn = createServerFn({ method: 'GET' })
  .inputValidator((input) => calendarPageSchema.parse(input))
  .handler(async ({ data }) => {
    const { getCalendarPage } = await import('./tracker/calendar.server')
    return getCalendarPage(data)
  })

export const getDepartmentMemberCalendarEntriesFn = createServerFn({
  method: 'GET',
})
  .inputValidator((input) => departmentMemberCalendarSchema.parse(input))
  .handler(async ({ data }) => {
    const { getDepartmentMemberCalendarEntries } =
      await import('./tracker/calendar.server')
    return getDepartmentMemberCalendarEntries(data)
  })

export const getPaginatedEntriesFn = createServerFn({ method: 'GET' })
  .inputValidator((input) => paginatedEntriesSchema.parse(input))
  .handler(async ({ data }) => {
    const { getPaginatedEntries } =
      await import('./tracker/entries-list.server')
    return getPaginatedEntries(data)
  })

export const getDepartmentDashboardFn = createServerFn({ method: 'GET' })
  .inputValidator((input) => departmentDashboardSchema.parse(input))
  .handler(async ({ data }) => {
    const { getDepartmentDashboard } =
      await import('./tracker/department-dashboard.server')
    return getDepartmentDashboard(data)
  })

export const getDepartmentMemberTodayActivityFn = createServerFn({
  method: 'GET',
})
  .inputValidator((input) => departmentMemberActivitySchema.parse(input))
  .handler(async ({ data }) => {
    const { getDepartmentMemberTodayActivity } =
      await import('./tracker/department-dashboard.server')
    return getDepartmentMemberTodayActivity(data)
  })

export const getDepartmentMemberDetailFn = createServerFn({ method: 'GET' })
  .inputValidator((input) => departmentMemberDetailSchema.parse(input))
  .handler(async ({ data }) => {
    const { getDepartmentMemberDetail } =
      await import('./tracker/department-dashboard.server')
    return getDepartmentMemberDetail(data)
  })

export const getMemberMonthlyReportFn = createServerFn({ method: 'GET' })
  .inputValidator((input) => memberMonthlyReportSchema.parse(input))
  .handler(async ({ data }) => {
    const { getMemberMonthlyReport } =
      await import('./tracker/member-report.server')
    return getMemberMonthlyReport(data)
  })

export const getMemberReportOngoingTaskSummaryFn = createServerFn({
  method: 'GET',
})
  .inputValidator((input) => memberMonthlyReportSchema.parse(input))
  .handler(async ({ data }) => {
    const { getMemberReportOngoingTaskSummary } =
      await import('./tracker/member-report.server')
    return getMemberReportOngoingTaskSummary(data)
  })

export const getMemberReportFilterOptionsFn = createServerFn({
  method: 'GET',
})
  .inputValidator((input) => memberReportRangeSchema.parse(input))
  .handler(async ({ data }) => {
    const { getMemberReportFilterOptions } =
      await import('./tracker/member-report.server')
    return getMemberReportFilterOptions(data)
  })

/**
 * Holidays for a date range (TIM-24): public holidays from the holiday API
 * merged with `DAILY_REPORT_HOLIDAYS`. Signed-in workspace members only, so
 * the endpoint is not an open proxy to the upstream API.
 */
export const getHolidaysFn = createServerFn({ method: 'GET' })
  .inputValidator((input) => holidayRangeSchema.parse(input))
  .handler(async ({ data }) => {
    const { requireWorkspaceAccess } = await import('./workspace-access.server')
    await requireWorkspaceAccess()
    const { getHolidaysForRange } = await import('./holidays.server')
    return getHolidaysForRange(data.startDate, data.endDate)
  })

export const getBulkReportFn = createServerFn({ method: 'GET' })
  .inputValidator((input) => bulkReportSchema.parse(input))
  .handler(async ({ data }) => {
    const { getBulkReport } = await import('./tracker/bulk-report.server')
    return getBulkReport(data)
  })

export const getBulkReportOngoingTaskSummaryFn = createServerFn({
  method: 'GET',
})
  .inputValidator((input) => bulkReportSchema.parse(input))
  .handler(async ({ data }) => {
    const { getBulkReportOngoingTaskSummary } =
      await import('./tracker/bulk-report.server')
    return getBulkReportOngoingTaskSummary(data)
  })

export const checkTimeEntryOverlapFn = createServerFn({ method: 'GET' })
  .inputValidator((input) => overlapCheckSchema.parse(input))
  .handler(async ({ data }) => {
    const { checkTimeEntryOverlap } = await import('./tracker/overlap.server')
    return checkTimeEntryOverlap(data)
  })

export const startTimerFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => startTimerSchema.parse(input))
  .handler(async ({ data }) => {
    const { startTimer } = await import('./tracker/timer.server')
    return startTimer(data)
  })

export const stopTimerFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => stopTimerSchema.parse(input))
  .handler(async ({ data }) => {
    const { stopTimer } = await import('./tracker/timer.server')
    return stopTimer(data)
  })

export const updateActiveTimerFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => updateActiveTimerSchema.parse(input))
  .handler(async ({ data }) => {
    const { updateActiveTimer } = await import('./tracker/timer.server')
    return updateActiveTimer(data)
  })

export const createManualEntryFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => entryInputSchema.parse(input))
  .handler(async ({ data }) => {
    const { createManualEntry } =
      await import('./tracker/manual-entries.server')
    return createManualEntry(data)
  })

export const updateEntryFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => updateEntrySchema.parse(input))
  .handler(async ({ data }) => {
    const { updateEntry } = await import('./tracker/manual-entries.server')
    return updateEntry(data)
  })

export const updateWorkspaceMemberEntryFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => updateEntrySchema.parse(input))
  .handler(async ({ data }) => {
    const { updateWorkspaceMemberEntry } =
      await import('./tracker/manual-entries.server')
    return updateWorkspaceMemberEntry(data)
  })

export const deleteEntryFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => entryIdSchema.parse(input))
  .handler(async ({ data }) => {
    const { deleteEntry } = await import('./tracker/manual-entries.server')
    return deleteEntry(data)
  })

export const deleteWorkspaceMemberEntryFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => entryIdSchema.parse(input))
  .handler(async ({ data }) => {
    const { deleteWorkspaceMemberEntry } =
      await import('./tracker/manual-entries.server')
    return deleteWorkspaceMemberEntry(data)
  })

export const bulkDeleteWorkspaceMemberEntriesFn = createServerFn({
  method: 'POST',
})
  .inputValidator((input) => bulkEntryIdsSchema.parse(input))
  .handler(async ({ data }) => {
    const { bulkDeleteWorkspaceMemberEntries } =
      await import('./tracker/manual-entries.server')
    return bulkDeleteWorkspaceMemberEntries(data)
  })

export const duplicateEntryFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => entryIdSchema.parse(input))
  .handler(async ({ data }) => {
    const { duplicateEntry } = await import('./tracker/timer.server')
    return duplicateEntry(data)
  })

export const listTimerPresetsFn = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { listTimerPresets } = await import('./tracker/presets.server')
    return listTimerPresets()
  },
)

export const saveTimerPresetFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => timerPresetInputSchema.parse(input))
  .handler(async ({ data }) => {
    const { saveTimerPreset } = await import('./tracker/presets.server')
    return saveTimerPreset(data)
  })

export const deleteTimerPresetFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => timerPresetIdSchema.parse(input))
  .handler(async ({ data }) => {
    const { deleteTimerPreset } = await import('./tracker/presets.server')
    return deleteTimerPreset(data)
  })

export const createWorkspaceMemberFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => inviteMemberSchema.parse(input))
  .handler(async ({ data }) => {
    const { createWorkspaceMember } =
      await import('./tracker/members/members.server')
    return createWorkspaceMember(data)
  })

export const createWorkspaceRoleFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => createRoleSchema.parse(input))
  .handler(async ({ data }) => {
    const { createWorkspaceRole } = await import('./tracker/roles.server')
    return createWorkspaceRole(data)
  })

export const updateWorkspaceRolePermissionsFn = createServerFn({
  method: 'POST',
})
  .inputValidator((input) => updateRolePermissionsSchema.parse(input))
  .handler(async ({ data }) => {
    const { updateWorkspaceRolePermissions } =
      await import('./tracker/roles.server')
    return updateWorkspaceRolePermissions(data)
  })

const bulkIdsSchema = z.object({ ids: z.array(z.string()).min(1) })

export const createClientFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => createClientSchema.parse(input))
  .handler(async ({ data }) => {
    const { createClient } = await import('./tracker/catalogs/clients.server')
    return createClient(data)
  })

export const updateClientFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => updateClientSchema.parse(input))
  .handler(async ({ data }) => {
    const { updateClient } = await import('./tracker/catalogs/clients.server')
    return updateClient(data)
  })

export const archiveClientFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => idSchema.parse(input))
  .handler(async ({ data }) => {
    const { archiveClient } = await import('./tracker/catalogs/clients.server')
    return archiveClient(data)
  })

export const activateClientFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => idSchema.parse(input))
  .handler(async ({ data }) => {
    const { activateClient } = await import('./tracker/catalogs/clients.server')
    return activateClient(data)
  })

export const suspendClientFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => idSchema.parse(input))
  .handler(async ({ data }) => {
    const { suspendClient } = await import('./tracker/catalogs/clients.server')
    return suspendClient(data)
  })

export const bulkArchiveClientsFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => bulkIdsSchema.parse(input))
  .handler(async ({ data }) => {
    const { bulkArchiveClients } =
      await import('./tracker/catalogs/clients.server')
    return bulkArchiveClients(data)
  })

export const bulkActivateClientsFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => bulkIdsSchema.parse(input))
  .handler(async ({ data }) => {
    const { bulkActivateClients } =
      await import('./tracker/catalogs/clients.server')
    return bulkActivateClients(data)
  })

export const bulkSuspendClientsFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => bulkIdsSchema.parse(input))
  .handler(async ({ data }) => {
    const { bulkSuspendClients } =
      await import('./tracker/catalogs/clients.server')
    return bulkSuspendClients(data)
  })

export const createProjectFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => createProjectSchema.parse(input))
  .handler(async ({ data }) => {
    const { createProject } = await import('./tracker/catalogs/projects.server')
    return createProject(data)
  })

export const updateProjectFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => updateProjectSchema.parse(input))
  .handler(async ({ data }) => {
    const { updateProject } = await import('./tracker/catalogs/projects.server')
    return updateProject(data)
  })

export const archiveProjectFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => idSchema.parse(input))
  .handler(async ({ data }) => {
    const { archiveProject } =
      await import('./tracker/catalogs/projects.server')
    return archiveProject(data)
  })

export const activateProjectFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => idSchema.parse(input))
  .handler(async ({ data }) => {
    const { activateProject } =
      await import('./tracker/catalogs/projects.server')
    return activateProject(data)
  })

export const bulkArchiveProjectsFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => bulkIdsSchema.parse(input))
  .handler(async ({ data }) => {
    const { bulkArchiveProjects } =
      await import('./tracker/catalogs/projects.server')
    return bulkArchiveProjects(data)
  })

export const bulkActivateProjectsFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => bulkIdsSchema.parse(input))
  .handler(async ({ data }) => {
    const { bulkActivateProjects } =
      await import('./tracker/catalogs/projects.server')
    return bulkActivateProjects(data)
  })

export const createTagFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => createTagSchema.parse(input))
  .handler(async ({ data }) => {
    const { createTag } = await import('./tracker/catalogs/tags.server')
    return createTag(data)
  })

export const updateTagFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => updateTagSchema.parse(input))
  .handler(async ({ data }) => {
    const { updateTag } = await import('./tracker/catalogs/tags.server')
    return updateTag(data)
  })

export const archiveTagFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => idSchema.parse(input))
  .handler(async ({ data }) => {
    const { archiveTag } = await import('./tracker/catalogs/tags.server')
    return archiveTag(data)
  })

export const activateTagFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => idSchema.parse(input))
  .handler(async ({ data }) => {
    const { activateTag } = await import('./tracker/catalogs/tags.server')
    return activateTag(data)
  })

export const bulkArchiveTagsFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => bulkIdsSchema.parse(input))
  .handler(async ({ data }) => {
    const { bulkArchiveTags } = await import('./tracker/catalogs/tags.server')
    return bulkArchiveTags(data)
  })

export const bulkActivateTagsFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => bulkIdsSchema.parse(input))
  .handler(async ({ data }) => {
    const { bulkActivateTags } = await import('./tracker/catalogs/tags.server')
    return bulkActivateTags(data)
  })

export const createDepartmentFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => createDepartmentSchema.parse(input))
  .handler(async ({ data }) => {
    const { createDepartment } =
      await import('./tracker/catalogs/departments.server')
    return createDepartment(data)
  })

export const updateDepartmentFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => updateDepartmentSchema.parse(input))
  .handler(async ({ data }) => {
    const { updateDepartment } =
      await import('./tracker/catalogs/departments.server')
    return updateDepartment(data)
  })

export const deleteDepartmentFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => idSchema.parse(input))
  .handler(async ({ data }) => {
    const { deleteDepartment } =
      await import('./tracker/catalogs/departments.server')
    return deleteDepartment(data)
  })

export const createCohortFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => createCohortSchema.parse(input))
  .handler(async ({ data }) => {
    const { createCohort } = await import('./tracker/catalogs/cohorts.server')
    return createCohort(data)
  })

export const updateCohortFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => updateCohortSchema.parse(input))
  .handler(async ({ data }) => {
    const { updateCohort } = await import('./tracker/catalogs/cohorts.server')
    return updateCohort(data)
  })

export const deleteCohortFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => idSchema.parse(input))
  .handler(async ({ data }) => {
    const { deleteCohort } = await import('./tracker/catalogs/cohorts.server')
    return deleteCohort(data)
  })

export const updateWorkspaceMemberFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => updateWorkspaceMemberSchema.parse(input))
  .handler(async ({ data }) => {
    const { updateWorkspaceMember } =
      await import('./tracker/members/members.server')
    return updateWorkspaceMember(data)
  })

export const setMemberStatusFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => setMemberStatusSchema.parse(input))
  .handler(async ({ data }) => {
    const { setMemberStatus } = await import('./tracker/members/members.server')
    return setMemberStatus(data)
  })

export const updateWorkspaceBillingFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => updateWorkspaceBillingSchema.parse(input))
  .handler(async ({ data }) => {
    const { updateWorkspaceBilling } =
      await import('./tracker/workspace-billing.server')
    return updateWorkspaceBilling(data)
  })

export const updateMemberBillableRateFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => updateMemberBillableRateSchema.parse(input))
  .handler(async ({ data }) => {
    const { updateMemberBillableRate } =
      await import('./tracker/members/member-billing.server')
    return updateMemberBillableRate(data)
  })

export const getMemberClientBillableRatesFn = createServerFn({ method: 'GET' })
  .inputValidator((input) => memberIdSchema.parse(input))
  .handler(async ({ data }) => {
    const { getMemberClientBillableRates } =
      await import('./tracker/members/member-billing.server')
    return getMemberClientBillableRates(data)
  })

export const setMemberClientBillableRateFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => setMemberClientBillableRateSchema.parse(input))
  .handler(async ({ data }) => {
    const { setMemberClientBillableRate } =
      await import('./tracker/members/member-billing.server')
    return setMemberClientBillableRate(data)
  })

export const unsetMemberClientBillableRateFn = createServerFn({
  method: 'POST',
})
  .inputValidator((input) => unsetMemberClientBillableRateSchema.parse(input))
  .handler(async ({ data }) => {
    const { unsetMemberClientBillableRate } =
      await import('./tracker/members/member-billing.server')
    return unsetMemberClientBillableRate(data)
  })

export const getMemberDetailFn = createServerFn({ method: 'GET' })
  .inputValidator((input) => memberIdSchema.parse(input))
  .handler(async ({ data }) => {
    const { getMemberDetail } =
      await import('./tracker/members/member-detail.server')
    return getMemberDetail(data)
  })

export const getCurrencyOptionsFn = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { getCurrencyOptions } =
      await import('./tracker/workspace-billing.server')
    return getCurrencyOptions()
  },
)

export const updateMemberDetailFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => updateMemberDetailSchema.parse(input))
  .handler(async ({ data }) => {
    const { updateMemberDetail } =
      await import('./tracker/members/member-detail.server')
    return updateMemberDetail(data)
  })

const selfProfileUpdateSchema = updateProfileSchema.omit({
  employeeNumber: true,
})

export const updateProfileFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => selfProfileUpdateSchema.parse(input))
  .handler(async ({ data }) => {
    const { updateProfile } = await import('./tracker/profile.server')
    return updateProfile(data)
  })

export const getSelfProfileFn = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { getSelfProfile } = await import('./tracker/profile.server')
    return getSelfProfile()
  },
)

export const isImageKitConfiguredFn = createServerFn({
  method: 'GET',
}).handler(async () => {
  return !!(
    process.env.IMAGEKIT_PRIVATE_KEY &&
    process.env.IMAGEKIT_PUBLIC_KEY &&
    process.env.IMAGEKIT_URL_ENDPOINT
  )
})

export const getImageKitTokenFn = createServerFn({
  method: 'GET',
}).handler(async () => {
  const { requireWorkspaceAccess } = await import('./workspace-access.server')
  await requireWorkspaceAccess()

  const privateKey = process.env.IMAGEKIT_PRIVATE_KEY!
  const publicKey = process.env.IMAGEKIT_PUBLIC_KEY!
  const urlEndpoint = process.env.IMAGEKIT_URL_ENDPOINT!

  const { createHmac, randomUUID } = await import('node:crypto')
  const token = randomUUID()
  const expire = Math.floor(Date.now() / 1000) + 30 * 60
  const signature = createHmac('sha1', privateKey)
    .update(token + expire)
    .digest('hex')

  return { token, expire, signature, publicKey, urlEndpoint }
})

export const updateWorkspaceSettingsFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => updateWorkspaceSettingsSchema.parse(input))
  .handler(async ({ data }) => {
    const { updateWorkspaceSettings } =
      await import('./tracker/workspace-settings.server')
    return updateWorkspaceSettings(data)
  })

export const updateWorkspaceLocationTrackingFn = createServerFn({
  method: 'POST',
})
  .inputValidator((input) => z.object({ enabled: z.boolean() }).parse(input))
  .handler(async ({ data }) => {
    const { updateWorkspaceLocationTracking } =
      await import('./tracker/workspace-settings.server')
    return updateWorkspaceLocationTracking(data.enabled)
  })

export const getWorkspaceLocationDataSummaryFn = createServerFn({
  method: 'GET',
}).handler(async () => {
  const { getWorkspaceLocationDataSummary } =
    await import('./tracker/workspace-settings.server')
  return getWorkspaceLocationDataSummary()
})

export const purgeWorkspaceLocationDataFn = createServerFn({ method: 'POST' })
  .inputValidator((input) =>
    z.object({ confirmation: z.string().trim().min(1).max(150) }).parse(input),
  )
  .handler(async ({ data }) => {
    const { purgeWorkspaceLocationData } =
      await import('./tracker/workspace-settings.server')
    return purgeWorkspaceLocationData(data.confirmation)
  })

const shareTokenSchema = z.object({ token: z.string().min(64).max(64) })

export const getMyPerformanceFn = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { getMyPerformance } = await import('./tracker/performance.server')
    return getMyPerformance()
  },
)

export const generateShareTokenFn = createServerFn({ method: 'POST' }).handler(
  async () => {
    const { generateShareToken } = await import('./tracker/performance.server')
    return generateShareToken()
  },
)

export const revokeShareTokenFn = createServerFn({ method: 'POST' }).handler(
  async () => {
    const { revokeShareToken } = await import('./tracker/performance.server')
    return revokeShareToken()
  },
)

export const getPublicPerformanceFn = createServerFn({ method: 'GET' })
  .inputValidator((input) => shareTokenSchema.parse(input))
  .handler(async ({ data }) => {
    const { getPublicPerformance } =
      await import('./tracker/performance.server')
    return getPublicPerformance(data.token)
  })

export const getWorkspaceLeaderboardFn = createServerFn({
  method: 'GET',
}).handler(async () => {
  const { getWorkspaceLeaderboard } =
    await import('./tracker/leaderboard.server')
  return getWorkspaceLeaderboard()
})

export const getWorkspaceActivityFn = createServerFn({ method: 'GET' })
  .inputValidator((input) => workspaceActivitySchema.parse(input ?? {}))
  .handler(async ({ data }) => {
    const { getWorkspaceActivity } = await import('./tracker/activity.server')
    return getWorkspaceActivity(data)
  })

export const getLocationHistoryFn = createServerFn({ method: 'GET' })
  .inputValidator((input) => locationHistorySchema.parse(input ?? {}))
  .handler(async ({ data }) => {
    const { getLocationHistory } =
      await import('./tracker/location-history.server')
    return getLocationHistory(data)
  })

export const refreshEntryLocationFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => refreshEntryLocationSchema.parse(input))
  .handler(async ({ data }) => {
    const { refreshOwnEntryLocation } =
      await import('./tracker/location-history.server')
    return refreshOwnEntryLocation(data)
  })

export const attachEntryOriginFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => attachEntryOriginSchema.parse(input))
  .handler(async ({ data }) => {
    const { attachOwnEntryOrigin } =
      await import('./tracker/location-history.server')
    return attachOwnEntryOrigin(data)
  })

export const getMyLocationFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => myLocationSchema.parse(input ?? {}))
  .handler(async ({ data }) => {
    const { getMyLocation } = await import('./tracker/my-location.server')
    return getMyLocation(data.deviceLocation)
  })

const auditLogFiltersSchema = z.object({
  action: z.string().optional(),
  actorEmail: z.string().optional(),
  fromDate: z.string().optional(),
  toDate: z.string().optional(),
  page: z.number().optional(),
})

export const getAuditLogsFn = createServerFn({ method: 'GET' })
  .inputValidator((input) => auditLogFiltersSchema.parse(input))
  .handler(async ({ data }) => {
    const { getWorkspaceAuditLogs } =
      await import('./tracker/audit/audit-logger.server')
    return getWorkspaceAuditLogs(data)
  })

const paginatedCatalogBaseSchema = z.object({
  page: z.number().int().min(0),
  pageSize: z.number().int().min(1).max(100),
  search: z.string().optional(),
})

const nameSortSchema = z.enum(['name_asc', 'name_desc']).optional()

export const getPaginatedClientsFn = createServerFn({ method: 'GET' })
  .inputValidator((input) =>
    paginatedCatalogBaseSchema
      .extend({ status: z.string().optional(), sort: nameSortSchema })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const { getPaginatedClients } =
      await import('./tracker/catalogs/paginated.server')
    return getPaginatedClients(data)
  })

export const getClientDetailFn = createServerFn({ method: 'GET' })
  .inputValidator((input) =>
    z.object({ clientId: z.string().trim().min(1) }).parse(input),
  )
  .handler(async ({ data }) => {
    const { getClientDetail } =
      await import('./tracker/catalogs/client-detail.server')
    return getClientDetail(data)
  })

export const getPaginatedProjectsFn = createServerFn({ method: 'GET' })
  .inputValidator((input) =>
    paginatedCatalogBaseSchema
      .extend({
        clientId: z.string().optional(),
        includeArchived: z.boolean().optional(),
        sort: nameSortSchema,
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const { getPaginatedProjects } =
      await import('./tracker/catalogs/paginated.server')
    return getPaginatedProjects(data)
  })

export const getPaginatedTagsFn = createServerFn({ method: 'GET' })
  .inputValidator((input) =>
    paginatedCatalogBaseSchema
      .extend({ includeArchived: z.boolean().optional(), sort: nameSortSchema })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const { getPaginatedTags } =
      await import('./tracker/catalogs/paginated.server')
    return getPaginatedTags(data)
  })

export const getPaginatedDepartmentsFn = createServerFn({ method: 'GET' })
  .inputValidator((input) =>
    paginatedCatalogBaseSchema
      .extend({
        hasDescription: z.enum(['yes', 'no']).optional(),
        hasMembers: z.enum(['yes', 'no']).optional(),
        sort: z
          .enum(['name_asc', 'name_desc', 'members_desc', 'members_asc'])
          .optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const { getPaginatedDepartments } =
      await import('./tracker/catalogs/paginated.server')
    return getPaginatedDepartments(data)
  })

export const getPaginatedCohortsFn = createServerFn({ method: 'GET' })
  .inputValidator((input) =>
    paginatedCatalogBaseSchema
      .extend({ departmentId: z.string().optional(), sort: nameSortSchema })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const { getPaginatedCohorts } =
      await import('./tracker/catalogs/paginated.server')
    return getPaginatedCohorts(data)
  })

export const getPaginatedRolesFn = createServerFn({ method: 'GET' })
  .inputValidator((input) =>
    paginatedCatalogBaseSchema
      .extend({
        permissionLevel: z
          .enum(['OWNER', 'ADMIN', 'MANAGER', 'EMPLOYEE'])
          .optional(),
        sort: z.enum(['permission', 'name_asc', 'name_desc']).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const { getPaginatedRoles } =
      await import('./tracker/catalogs/paginated.server')
    return getPaginatedRoles(data)
  })

const createTaskSchema = z.object({
  projectId: z.string().min(1),
  name: z.string().trim().min(1).max(200),
})

const updateTaskSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(200),
})

export const createTaskFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => createTaskSchema.parse(input))
  .handler(async ({ data }) => {
    const { createTask } = await import('./tracker/catalogs/tasks.server')
    return createTask(data)
  })

export const updateTaskFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => updateTaskSchema.parse(input))
  .handler(async ({ data }) => {
    const { updateTask } = await import('./tracker/catalogs/tasks.server')
    return updateTask(data)
  })

export const archiveTaskFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => idSchema.parse(input))
  .handler(async ({ data }) => {
    const { archiveTask } = await import('./tracker/catalogs/tasks.server')
    return archiveTask(data)
  })

export const activateTaskFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => idSchema.parse(input))
  .handler(async ({ data }) => {
    const { activateTask } = await import('./tracker/catalogs/tasks.server')
    return activateTask(data)
  })

export const deleteTaskFn = createServerFn({ method: 'POST' })
  .inputValidator((input) => idSchema.parse(input))
  .handler(async ({ data }) => {
    const { deleteTask } = await import('./tracker/catalogs/tasks.server')
    return deleteTask(data)
  })
