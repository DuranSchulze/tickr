import { z } from 'zod'
import { allPasswordRulesPass } from '#/lib/auth-validation'
import { TIME_ENTRY_SORTS, parseCursorParameter } from './external-api-cursor'

export const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  page: z.coerce.number().int().min(1).default(1),
  updatedSince: z.string().datetime().optional(),
})

const searchQuerySchema = z.string().trim().max(255).optional()
const sortDirQuerySchema = z.enum(['asc', 'desc']).default('asc')
const booleanQuerySchema = z
  .enum(['true', 'false'])
  .transform((value) => value === 'true')
  .optional()
const idQuerySchema = z.string().trim().max(30).optional()

export const membersListQuerySchema = listQuerySchema.extend({
  search: searchQuerySchema,
  status: z.enum(['ACTIVE', 'INVITED', 'DISABLED']).optional(),
  roleId: idQuerySchema,
  departmentId: idQuerySchema,
  sortBy: z
    .enum(['name', 'email', 'status', 'createdAt', 'updatedAt'])
    .default('createdAt'),
  sortDir: sortDirQuerySchema,
})

export const clientsListQuerySchema = listQuerySchema.extend({
  search: searchQuerySchema,
  status: z.enum(['ACTIVE', 'INACTIVE', 'SUSPENDED']).optional(),
  sortBy: z.enum(['name', 'status', 'createdAt', 'updatedAt']).default('name'),
  sortDir: sortDirQuerySchema,
})

export const projectsListQuerySchema = listQuerySchema.extend({
  search: searchQuerySchema,
  clientId: idQuerySchema,
  archived: booleanQuerySchema,
  sortBy: z
    .enum(['name', 'clientId', 'archived', 'createdAt', 'updatedAt'])
    .default('name'),
  sortDir: sortDirQuerySchema,
})

export const tasksListQuerySchema = listQuerySchema.extend({
  search: searchQuerySchema,
  projectId: idQuerySchema,
  archived: booleanQuerySchema,
  sortBy: z
    .enum(['name', 'projectId', 'archived', 'createdAt', 'updatedAt'])
    .default('name'),
  sortDir: sortDirQuerySchema,
})

export const tagsListQuerySchema = listQuerySchema.extend({
  search: searchQuerySchema,
  archived: booleanQuerySchema,
  sortBy: z
    .enum(['name', 'archived', 'createdAt', 'updatedAt'])
    .default('name'),
  sortDir: sortDirQuerySchema,
})

export const departmentsListQuerySchema = listQuerySchema.extend({
  search: searchQuerySchema,
  sortBy: z.enum(['name', 'createdAt', 'updatedAt']).default('name'),
  sortDir: sortDirQuerySchema,
})

const timeEntryFiltersSchema = listQuerySchema.extend({
  search: searchQuerySchema,
  memberId: idQuerySchema,
  projectId: idQuerySchema,
  taskId: idQuerySchema,
  billable: booleanQuerySchema,
  running: booleanQuerySchema,
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
  sortBy: z.enum(TIME_ENTRY_SORTS).default('startedAt'),
  sortDir: sortDirQuerySchema,
})

export const timeEntriesQuerySchema = timeEntryFiltersSchema
  .extend({
    cursor: z.string().max(500).transform(parseCursorParameter).optional(),
  })
  .superRefine((query, context) => {
    if (
      query.cursor &&
      (query.cursor.sortBy !== query.sortBy ||
        query.cursor.sortDir !== query.sortDir)
    ) {
      context.addIssue({
        code: 'custom',
        message: 'cursor must be used with the same sortBy and sortDir.',
      })
    }
  })

/** Personal requests deliberately have a stricter date contract than service keys. */
export const personalTimeEntriesQuerySchema = timeEntryFiltersSchema
  .extend({
    userId: z.string().trim().min(1).max(255).optional(),
    workspaceId: z.string().trim().min(1).max(30).optional(),
    memberId: z.string().trim().min(1).max(30).optional(),
    date: z.string().date().optional(),
    startDate: z.string().datetime({ offset: true }).optional(),
    endDate: z.string().datetime({ offset: true }).optional(),
  })
  .superRefine((query, context) => {
    if (query.date && (query.startDate || query.endDate)) {
      context.addIssue({
        code: 'custom',
        message: 'Use date or startDate/endDate, not both.',
      })
    }
    if (Boolean(query.startDate) !== Boolean(query.endDate)) {
      context.addIssue({
        code: 'custom',
        message: 'startDate and endDate must be supplied together.',
      })
    }
    if (query.startDate && query.endDate) {
      const duration = Date.parse(query.endDate) - Date.parse(query.startDate)
      if (duration <= 0 || duration > 31 * 24 * 60 * 60 * 1000) {
        context.addIssue({
          code: 'custom',
          message: 'Date range must be positive and no longer than 31 days.',
        })
      }
    }
    if (!Number.isSafeInteger((query.page - 1) * query.limit)) {
      context.addIssue({
        code: 'custom',
        message: 'Pagination offset is too large.',
      })
    }
  })
export type PersonalTimeEntriesQuery = z.infer<
  typeof personalTimeEntriesQuerySchema
>

export const memberDayActivityQuerySchema = z.object({
  user: z.string().trim().min(1).max(255),
  date: z.string().date().optional(),
})

export const dtrIntegrationQuerySchema = memberDayActivityQuerySchema

export const externalApiSignInSchema = z.object({
  apiKey: z.string().trim().min(10).max(500),
})

export const externalApiLoginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(255),
  password: z.string().min(1).max(500),
})

export const externalApiRegisterSchema = z.object({
  name: z.string().trim().min(2).max(150),
  email: z.string().trim().toLowerCase().email().max(255),
  password: z
    .string()
    .min(8)
    .max(128)
    .refine(
      allPasswordRulesPass,
      'Password must include uppercase, lowercase, a number, and a special character.',
    ),
})

export type ListQuery = z.infer<typeof listQuerySchema>
export type MembersListQuery = z.infer<typeof membersListQuerySchema>
export type ClientsListQuery = z.infer<typeof clientsListQuerySchema>
export type ProjectsListQuery = z.infer<typeof projectsListQuerySchema>
export type TasksListQuery = z.infer<typeof tasksListQuerySchema>
export type TagsListQuery = z.infer<typeof tagsListQuerySchema>
export type DepartmentsListQuery = z.infer<typeof departmentsListQuerySchema>
export type TimeEntriesQuery = z.infer<typeof timeEntriesQuerySchema>
export type MemberDayActivityQuery = z.infer<
  typeof memberDayActivityQuerySchema
>
export type DtrIntegrationQuery = z.infer<typeof dtrIntegrationQuerySchema>
export type ExternalApiSignInInput = z.infer<typeof externalApiSignInSchema>
export type ExternalApiLoginInput = z.infer<typeof externalApiLoginSchema>
export type ExternalApiRegisterInput = z.infer<typeof externalApiRegisterSchema>

export function listPayload<T>(data: T[], query: ListQuery, total: number) {
  const totalPages = Math.ceil(total / query.limit)
  return {
    data,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages,
      hasMore: query.page < totalPages,
    },
  }
}

/**
 * Time entries accept `page` or `cursor`. Both report the exact total and a
 * `nextCursor`; a cursor request has no page number.
 */
export function timeEntriesPayload<T>(
  result: { data: T[]; total: number; nextCursor: string | null },
  query: TimeEntriesQuery,
) {
  const { data, pagination } = listPayload(result.data, query, result.total)
  return {
    data,
    pagination: {
      ...pagination,
      ...(query.cursor
        ? { page: null, hasMore: result.nextCursor !== null }
        : {}),
      nextCursor: result.nextCursor,
    },
  }
}
