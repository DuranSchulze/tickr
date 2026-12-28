import { z } from 'zod'

/** Max length for a time-entry / task description (kept in sync with client inputs). */
export const MAX_DESCRIPTION_LENGTH = 2000

const descriptionRequired = z.string().trim().min(1).max(MAX_DESCRIPTION_LENGTH)
const descriptionOptional = z.string().trim().max(MAX_DESCRIPTION_LENGTH)

const entryTimesAreOrdered = {
  check: (data: { startedAt: string; endedAt: string | null }) =>
    !data.endedAt ||
    new Date(data.endedAt).getTime() > new Date(data.startedAt).getTime(),
  params: {
    message: 'End time must be after start time.',
    path: ['endedAt'],
  },
}

export const deviceLocationSchema = z.object({
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
  accuracyMeters: z.number().finite().min(0).max(100_000),
  capturedAt: z.string().datetime(),
})

/**
 * 25% overtime label. Optional so that callers which don't know about it
 * (older tabs, queued offline items, the Analytics editor, API tools) leave
 * the stored value alone instead of clearing it.
 */
const overtime25Schema = z.boolean().optional()

const entryInputShape = z.object({
  description: descriptionRequired,
  projectId: z.string().default(''),
  taskId: z.string().nullable().default(null),
  tagIds: z.array(z.string().min(1)).default([]),
  billable: z.boolean().default(false),
  overtime25: overtime25Schema,
  startedAt: z.string().datetime(),
  endedAt: z.string().datetime().nullable(),
  durationSeconds: z.number().int().min(0),
  notes: z.string().trim().default(''),
})

/** Offline replay idempotency key (the client queue item id). */
const clientMutationIdSchema = z.string().uuid().optional()

export const entryInputSchema = entryInputShape
  .extend({
    deviceLocation: deviceLocationSchema.optional(),
    clientMutationId: clientMutationIdSchema,
  })
  .refine(entryTimesAreOrdered.check, entryTimesAreOrdered.params)

export const startTimerSchema = z.object({
  description: descriptionOptional.default(''),
  projectId: z.string().default(''),
  taskId: z.string().nullable().default(null),
  tagIds: z.array(z.string().min(1)).default([]),
  billable: z.boolean().default(false),
  overtime25: overtime25Schema,
  // Offline replay: the real client-side start time. Server clamps to now.
  startedAt: z.string().datetime().optional(),
  deviceLocation: deviceLocationSchema.optional(),
  clientMutationId: clientMutationIdSchema,
})

/**
 * Tolerated difference between a client-supplied timestamp and the server
 * clock. A few seconds of drift is normal; anything beyond this is treated as
 * an untrusted client clock rather than a deliberate correction.
 */
export const CLOCK_SKEW_TOLERANCE_MS = 60_000

export const updateActiveTimerSchema = z
  .object({
    id: z.string().min(1),
    description: descriptionOptional.default(''),
    projectId: z.string().default(''),
    taskId: z.string().nullable().default(null),
    tagIds: z.array(z.string().min(1)).default([]),
    billable: z.boolean().default(false),
    overtime25: overtime25Schema,
    // An explicit user edit — unlike offline replay, a future value is a
    // client-clock error, so reject it (bounded by clock skew) instead of
    // silently substituting the server clock. See startTimer/stopTimer for the
    // equivalent clamps on the other two timestamp paths.
    startedAt: z.string().datetime().optional(),
  })
  .refine(
    (data) =>
      !data.startedAt ||
      new Date(data.startedAt).getTime() <=
        Date.now() + CLOCK_SKEW_TOLERANCE_MS,
    {
      message: 'Start time cannot be in the future.',
      path: ['startedAt'],
    },
  )

export const entryIdSchema = z.object({
  id: z.string().min(1),
})

export const bulkEntryIdsSchema = z.object({
  ids: z.array(z.string().min(1)).min(1).max(100),
})

export const stopTimerSchema = z.object({
  id: z.string().min(1),
  description: descriptionOptional.optional(),
  projectId: z.string().optional(),
  taskId: z.string().nullable().optional(),
  tagIds: z.array(z.string().min(1)).optional(),
  billable: z.boolean().optional(),
  overtime25: overtime25Schema,
  // Offline replay: the real client-side stop time. Server clamps to
  // [startedAt, now] and falls back to now when the value is implausible.
  endedAt: z.string().datetime().optional(),
})

export const updateEntrySchema = entryInputShape
  .extend({
    id: z.string().min(1),
  })
  .refine(entryTimesAreOrdered.check, entryTimesAreOrdered.params)

export const overlapCheckSchema = z
  .object({
    memberId: z.string().min(1).optional(),
    entryId: z.string().min(1).optional(),
    excludeEntryId: z.string().min(1).optional(),
    startedAt: z.string().datetime().optional(),
    endedAt: z.string().datetime().optional(),
  })
  .refine(
    (data) => data.entryId || (data.startedAt && data.endedAt),
    'Provide an entry or a start and end time.',
  )

export const analyticsRangeSchema = z.object({
  startDate: z.string().date(),
  endDate: z.string().date(),
  scope: z.enum(['personal', 'organization', 'department']).optional(),
  projectId: z.string().optional(),
  clientId: z.string().optional(),
  tagIds: z.string().optional(), // comma-separated tag IDs
  memberIds: z.string().optional(), // comma-separated member IDs
  billable: z.enum(['true', 'false']).optional(),
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(10).max(100).optional(),
})

export const analyticsOverviewSchema = z.object({
  scope: z.enum(['personal', 'organization', 'department']).optional(),
  asOfDate: z.string().date().optional(),
})

export const reportsRangeSchema = z.object({
  startDate: z.string().date(),
  endDate: z.string().date(),
  departmentId: z.string().optional(),
  clientId: z.string().optional(),
  projectId: z.string().optional(),
  taskId: z.string().optional(),
  tagIds: z.string().optional(), // comma-separated tag IDs
  memberIds: z.string().optional(), // comma-separated member IDs
  status: z.enum(['all', 'completed', 'running']).optional().default('all'),
  description: z.string().optional(), // ILIKE search
  billable: z.enum(['true', 'false']).optional(),
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(10).max(100).optional(),
})

export const timesheetQuerySchema = z.object({
  weekStart: z.iso.date().optional(),
  memberId: z.string().optional(),
  departmentId: z.string().optional(),
  q: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(10).max(100).optional(),
})

export const calendarMonthSchema = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
})

export const inviteMemberSchema = z.object({
  email: z.string().trim().email(),
  workspaceRoleId: z.string().min(1),
  departmentId: z.string().optional(),
})

export const createRoleSchema = z.object({
  name: z.string().trim().min(1).max(100),
  permissionLevel: z.enum(['OWNER', 'ADMIN', 'MANAGER', 'EMPLOYEE']),
  color: z.string().default('#6366f1'),
})

export const updateRolePermissionsSchema = z.object({
  roleId: z.string().min(1),
  overrides: z.record(z.string(), z.boolean()),
})

export const updateWorkspaceMemberSchema = z.object({
  memberId: z.string().min(1),
  workspaceRoleId: z.string().optional(),
  departmentId: z.string().optional(),
  cohortIds: z.array(z.string().min(1)).optional(),
})

export const setMemberStatusSchema = z.object({
  memberId: z.string().min(1),
  status: z.enum(['ACTIVE', 'DISABLED']),
})

export const memberIdSchema = z.object({
  memberId: z.string().min(1),
})

export const idSchema = z.object({ id: z.string().min(1) })

export const createProjectSchema = z.object({
  name: z.string().trim().min(1).max(120),
  color: z.string().default('#2563eb'),
  clientId: z.string().min(1),
})

export const updateProjectSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(120),
  color: z.string(),
  clientId: z.string().min(1),
})

export const createClientSchema = z.object({
  name: z.string().trim().min(1).max(120),
  clientStatus: z.enum(['ACTIVE', 'INACTIVE', 'SUSPENDED']).optional(),
  defaultBillableRate: z.number().finite().min(0).nullable().optional(),
})

export const updateClientSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(120),
  clientStatus: z.enum(['ACTIVE', 'INACTIVE', 'SUSPENDED']),
  defaultBillableRate: z.number().finite().min(0).nullable(),
})

export const createTagSchema = z.object({
  name: z.string().trim().min(1).max(80),
  color: z.string().default('#14b8a6'),
})

export const updateTagSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(80),
  color: z.string(),
})

export const createDepartmentSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().optional(),
  color: z.string().default('#6366f1'),
})

export const updateDepartmentSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().optional(),
  color: z.string().optional(),
  /** Empty string clears the head; omitted leaves it unchanged. */
  headMemberId: z.string().max(30).optional(),
})

export const createCohortSchema = z.object({
  name: z.string().trim().min(1).max(120),
  departmentId: z.string().min(1),
})

export const updateCohortSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(120),
  departmentId: z.string().min(1),
})

export const updateWorkspaceBillingSchema = z.object({
  defaultBillableRate: z.number().finite().min(0),
  billableCurrency: z.string().trim().min(3).max(8),
})

export const updateMemberBillableRateSchema = z.object({
  memberId: z.string().min(1),
  billableRate: z.number().finite().min(0).nullable(),
})

export const setMemberClientBillableRateSchema = z.object({
  memberId: z.string().min(1),
  clientId: z.string().min(1),
  billableRate: z.number().finite().min(0),
  effectiveFrom: z.string().date(),
})

export const unsetMemberClientBillableRateSchema = z.object({
  memberId: z.string().min(1),
  clientId: z.string().min(1),
  effectiveFrom: z.string().date(),
})

export const employeeProfileSchema = z.object({
  employeeNumber: z.string().trim().max(50).optional().or(z.literal('')),
  positionTitle: z.string().trim().max(100).optional().or(z.literal('')),
  employmentType: z
    .enum(['FULL_TIME', 'PART_TIME', 'CONTRACTOR', 'INTERN', 'PROBATIONARY'])
    .optional(),
  employmentStatus: z
    .enum(['ACTIVE', 'ON_LEAVE', 'RESIGNED', 'TERMINATED'])
    .optional(),
  hireDate: z.string().date().optional().or(z.literal('')),
  regularizationDate: z.string().date().optional().or(z.literal('')),
  separationDate: z.string().date().optional().or(z.literal('')),
})

export const governmentIdsSchema = z.object({
  sssNumber: z.string().trim().max(25).optional().or(z.literal('')),
  philHealthNumber: z.string().trim().max(25).optional().or(z.literal('')),
  tinNumber: z.string().trim().max(25).optional().or(z.literal('')),
  pagIbigNumber: z.string().trim().max(25).optional().or(z.literal('')),
})

export const updateMemberDetailSchema = z.object({
  memberId: z.string().min(1),
  employeeProfile: employeeProfileSchema.optional(),
  governmentIds: governmentIdsSchema.optional(),
})

export const addressSchema = z.object({
  buildingNo: z.string().trim().max(50).optional().or(z.literal('')),
  street: z.string().trim().max(100).optional().or(z.literal('')),
  city: z.string().trim().max(100).optional().or(z.literal('')),
  province: z.string().trim().max(100).optional().or(z.literal('')),
  postalCode: z.string().trim().max(20).optional().or(z.literal('')),
  country: z.string().trim().max(100).default('Philippines'),
})

export const updateProfileSchema = z.object({
  name: z.string().trim().min(1).max(150),
  firstName: z.string().trim().min(1).max(50),
  middleName: z.string().trim().max(50).optional().or(z.literal('')),
  lastName: z.string().trim().min(1).max(50),
  employeeNumber: z.string().trim().max(50).optional().or(z.literal('')),
  positionTitle: z.string().trim().max(100).optional().or(z.literal('')),
  contactNumber: z.string().trim().max(50).optional().or(z.literal('')),
  birthDate: z.string().date().optional().or(z.literal('')),
  gender: z
    .enum(['MALE', 'FEMALE', 'NON_BINARY', 'PREFER_NOT_TO_SAY'])
    .optional()
    .or(z.literal('')),
  maritalStatus: z
    .enum(['SINGLE', 'MARRIED', 'SEPARATED', 'WIDOWED', 'DIVORCED'])
    .optional()
    .or(z.literal('')),
  avatarUrl: z.string().url().max(500).optional().or(z.literal('')),
  address: addressSchema.optional(),
})

export const updateWorkspaceSettingsSchema = z
  .object({
    name: z.string().trim().min(1).max(150).optional(),
    timezone: z.string().trim().min(1).max(80).optional(),
    expectedDailyHours: z.number().min(1).max(24).multipleOf(0.5).optional(),
    payrollCutoffDays: z
      .array(z.number().int().min(1).max(28))
      .min(1)
      .max(6)
      .refine((days) => days.every((d, i) => i === 0 || d > days[i - 1]), {
        message: 'Cutoff days must be unique and in ascending order.',
      })
      .optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.timezone !== undefined ||
      data.expectedDailyHours !== undefined ||
      data.payrollCutoffDays !== undefined,
    { message: 'At least one setting is required.' },
  )

export const timerPresetInputSchema = z.object({
  name: z.string().trim().min(1).max(50),
  clientId: z.string().min(1),
  projectId: z.string().min(1),
  taskId: z.string().nullable().default(null),
  tagIds: z.array(z.string().min(1)).default([]),
  billable: z.boolean().default(false),
})

export const timerPresetIdSchema = z.object({
  id: z.string().min(1),
})
