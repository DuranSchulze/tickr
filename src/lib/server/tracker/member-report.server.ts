import '@tanstack/react-start/server-only'
import { db } from '#/db'
import {
  timeEntries,
  timeEntryTags,
  tags,
  projects,
  projectTasks,
  clients,
  workspaceMembers,
  users,
  workspaces,
} from '#/db/schema'
import {
  and,
  asc,
  eq,
  exists,
  gt,
  lt,
  inArray,
  isNotNull,
  isNull,
  or,
  sql,
} from 'drizzle-orm'
import type { SQL } from 'drizzle-orm'
import { requireWorkspaceAccess } from '../workspace-access.server'
import {
  splitWorkIntervalByDay,
  summarizeWorkIntervals,
} from '#/lib/time-tracker/work-intervals'
import { getWorkspaceDateRange } from './shared/dates'
import { resolveEntryRateMap } from './rates.server'
import { sortReportEntries } from './report-sort.server'
import type {
  ExportSortBy,
  ExportSortOrder,
} from '#/lib/time-tracker/export-sort'
import type { ExportOngoingTaskSummary } from '#/lib/time-tracker/export-ongoing-tasks'
import type { TimeEntrySource } from '#/lib/time-tracker/entry-source'
import { buildReportDays } from '#/lib/time-tracker/holidays'
import type { Holiday, ReportDay } from '#/lib/time-tracker/holidays'
import { getHolidaysForRange } from '../holidays.server'

export type MemberMonthlyReportEntry = {
  id: string
  date: string
  startedAt: string
  endedAt: string
  projectName: string | null
  clientName: string | null
  taskName: string | null
  tagNames: string[]
  description: string
  durationSeconds: number
  entrySource: TimeEntrySource | null
  billable: boolean
  overtime25: boolean
  effectiveRate: number
  billableAmount: number | null
}

export type MemberMonthlyReport = {
  memberId: string
  memberName: string
  memberEmail: string
  startDate: string // YYYY-MM-DD
  endDate: string // YYYY-MM-DD
  currency: string
  timezone: string
  entries: MemberMonthlyReportEntry[]
  /** Every calendar day in the range, including days with no logs (TIM-24). */
  days: ReportDay[]
  /** Holidays inside the range (API + `DAILY_REPORT_HOLIDAYS`). */
  holidays: Holiday[]
  summary: {
    totalSeconds: number
    actualSeconds: number
    overlapSeconds: number
    billableSeconds: number
    nonBillableSeconds: number
    entryCount: number
    totalBillableAmount: number
  }
}

type MemberMonthlyReportInput = {
  memberId: string
  startDate: string
  endDate: string
  sortBy?: ExportSortBy
  sortOrder?: ExportSortOrder
  clientIds?: string[]
  projectIds?: string[]
  tagIds?: string[]
}

export type MemberReportFilterOptions = {
  clients: { id: string; name: string }[]
  projects: {
    id: string
    name: string
    color: string
    clientId: string | null
  }[]
  tags: { id: string; name: string; color: string }[]
}

/**
 * Optional client / project / tag narrowing. Filters combine with AND across
 * types and OR within a type (e.g. "client A or B" AND "tag X or Y"). Every
 * query using these conditions must left-join `projects` on the entry.
 */
function buildEntryFilterConditions(data: MemberMonthlyReportInput): SQL[] {
  const conditions: SQL[] = []
  if (data.clientIds?.length) {
    conditions.push(inArray(projects.clientId, data.clientIds))
  }
  if (data.projectIds?.length) {
    conditions.push(inArray(timeEntries.projectId, data.projectIds))
  }
  if (data.tagIds?.length) {
    conditions.push(
      exists(
        db
          .select({ one: sql`1` })
          .from(timeEntryTags)
          .where(
            and(
              eq(timeEntryTags.timeEntryId, timeEntries.id),
              inArray(timeEntryTags.tagId, data.tagIds),
            ),
          ),
      ),
    )
  }
  return conditions
}

async function assertMemberReportAccess(data: MemberMonthlyReportInput) {
  const access = await requireWorkspaceAccess()
  const level = access.member.workspaceRole?.permissionLevel ?? 'EMPLOYEE'
  const currentMemberId = access.member.id

  if (level === 'EMPLOYEE' && data.memberId !== currentMemberId) {
    throw new Error('You can only export your own time entries.')
  }

  if (level === 'MANAGER' && data.memberId !== currentMemberId) {
    const [targetMember] = await db
      .select({ departmentId: workspaceMembers.departmentId })
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.id, data.memberId),
          eq(workspaceMembers.workspaceId, access.workspace.id),
        ),
      )
      .limit(1)

    if (!targetMember) {
      throw new Error('Member not found in this workspace.')
    }

    if (targetMember.departmentId !== access.member.departmentId) {
      throw new Error(
        'You can only export time entries for members in your department.',
      )
    }
  }

  return access
}

export async function getMemberReportOngoingTaskSummary(
  data: MemberMonthlyReportInput,
): Promise<ExportOngoingTaskSummary> {
  const access = await assertMemberReportAccess(data)
  const timezone = access.workspace.timezone || 'UTC'
  const range = getWorkspaceDateRange(data, timezone)

  const entryConditions = [
    eq(timeEntries.workspaceId, access.workspace.id),
    eq(timeEntries.workspaceMemberId, data.memberId),
    isNull(timeEntries.endedAt),
    lt(timeEntries.startedAt, range.endExclusive),
    ...buildEntryFilterConditions(data),
  ]

  const [summary] = await db
    .select({
      count: sql<number>`count(${timeEntries.id})::int`,
      memberCount: sql<number>`count(distinct ${timeEntries.workspaceMemberId})::int`,
    })
    .from(timeEntries)
    .leftJoin(projects, eq(timeEntries.projectId, projects.id))
    .where(and(...entryConditions))

  const examples = await db
    .select({
      id: timeEntries.id,
      memberName: users.name,
      memberEmail: workspaceMembers.email,
      startedAt: timeEntries.startedAt,
      projectName: projects.name,
      clientName: clients.name,
      taskName: projectTasks.name,
      description: timeEntries.description,
    })
    .from(timeEntries)
    .leftJoin(projects, eq(timeEntries.projectId, projects.id))
    .leftJoin(clients, eq(projects.clientId, clients.id))
    .leftJoin(projectTasks, eq(timeEntries.taskId, projectTasks.id))
    .leftJoin(
      workspaceMembers,
      eq(timeEntries.workspaceMemberId, workspaceMembers.id),
    )
    .leftJoin(users, eq(workspaceMembers.userId, users.id))
    .where(and(...entryConditions))
    .orderBy(asc(timeEntries.startedAt), asc(timeEntries.id))
    .limit(5)

  return {
    count: summary?.count ?? 0,
    memberCount: summary?.memberCount ?? 0,
    examples: examples.map((entry) => ({
      id: entry.id,
      memberName: entry.memberName ?? entry.memberEmail ?? 'Unknown',
      startedAt: entry.startedAt.toISOString(),
      projectName: entry.projectName ?? null,
      clientName: entry.clientName ?? null,
      taskName: entry.taskName ?? null,
      description: entry.description,
    })),
  }
}

/**
 * Clients, projects and tags that appear on the member's entries (completed or
 * running) within the range, so the export dialog only offers filters that
 * can actually match something. Uses the same access rules as the report.
 */
export async function getMemberReportFilterOptions(
  data: Pick<MemberMonthlyReportInput, 'memberId' | 'startDate' | 'endDate'>,
): Promise<MemberReportFilterOptions> {
  const access = await assertMemberReportAccess(data)
  const timezone = access.workspace.timezone || 'UTC'
  const range = getWorkspaceDateRange(data, timezone)

  const entryConditions = and(
    eq(timeEntries.workspaceId, access.workspace.id),
    eq(timeEntries.workspaceMemberId, data.memberId),
    lt(timeEntries.startedAt, range.endExclusive),
    or(isNull(timeEntries.endedAt), gt(timeEntries.endedAt, range.start)),
  )

  const [projectRows, tagRows] = await Promise.all([
    db
      .selectDistinct({
        projectId: projects.id,
        projectName: projects.name,
        projectColor: projects.color,
        clientId: clients.id,
        clientName: clients.name,
      })
      .from(timeEntries)
      .innerJoin(projects, eq(timeEntries.projectId, projects.id))
      .leftJoin(clients, eq(projects.clientId, clients.id))
      .where(entryConditions),
    db
      .selectDistinct({ id: tags.id, name: tags.name, color: tags.color })
      .from(timeEntries)
      .innerJoin(timeEntryTags, eq(timeEntryTags.timeEntryId, timeEntries.id))
      .innerJoin(tags, eq(timeEntryTags.tagId, tags.id))
      .where(entryConditions),
  ])

  const byName = (a: { name: string }, b: { name: string }) =>
    a.name.localeCompare(b.name)
  const clientMap = new Map<string, { id: string; name: string }>()
  for (const row of projectRows) {
    if (row.clientId && row.clientName) {
      clientMap.set(row.clientId, { id: row.clientId, name: row.clientName })
    }
  }

  return {
    clients: [...clientMap.values()].sort(byName),
    projects: projectRows
      .map((row) => ({
        id: row.projectId,
        name: row.projectName,
        color: row.projectColor,
        clientId: row.clientId ?? null,
      }))
      .sort(byName),
    tags: tagRows.sort(byName),
  }
}

/**
 * Returns a monthly time-entry report for a specific member.
 * - OWNER/ADMIN: can target any member in the workspace
 * - MANAGER: can only target members in their own department (or themselves)
 * - EMPLOYEE: can only target themselves
 */
export async function getMemberMonthlyReport(
  data: MemberMonthlyReportInput,
): Promise<MemberMonthlyReport> {
  const access = await assertMemberReportAccess(data)

  return buildMemberReport({ ...data, workspaceId: access.workspace.id })
}

/** Internal background-job entry point; callers must establish membership eligibility. */
export async function buildMemberReport(
  data: MemberMonthlyReportInput & { workspaceId: string; timezone?: string },
): Promise<MemberMonthlyReport> {
  const [workspace] = await db
    .select({ timezone: workspaces.timezone })
    .from(workspaces)
    .where(eq(workspaces.id, data.workspaceId))
    .limit(1)
  if (!workspace) throw new Error('Workspace not found.')
  const timezone = data.timezone ?? workspace.timezone ?? 'UTC'
  const range = getWorkspaceDateRange(data, timezone)

  // Get workspace defaults
  const [workspaceRow] = await db
    .select({
      defaultBillableRate: workspaces.defaultBillableRate,
      billableCurrency: workspaces.billableCurrency,
    })
    .from(workspaces)
    .where(eq(workspaces.id, data.workspaceId))
    .limit(1)

  const defaultRate = workspaceRow
    ? Number(workspaceRow.defaultBillableRate)
    : 0
  const currency = workspaceRow?.billableCurrency ?? 'PHP'

  const [memberRow] = await db
    .select({
      name: users.name,
      email: workspaceMembers.email,
      billableRate: workspaceMembers.billableRate,
    })
    .from(workspaceMembers)
    .leftJoin(users, eq(workspaceMembers.userId, users.id))
    .where(
      and(
        eq(workspaceMembers.id, data.memberId),
        eq(workspaceMembers.workspaceId, data.workspaceId),
      ),
    )
    .limit(1)

  if (!memberRow) {
    throw new Error('Member not found.')
  }

  // Fetch completed time entries for the month
  const rawEntries = await db
    .select({
      id: timeEntries.id,
      description: timeEntries.description,
      startedAt: timeEntries.startedAt,
      endedAt: timeEntries.endedAt,
      durationSeconds: timeEntries.durationSeconds,
      entrySource: timeEntries.entrySource,
      billable: timeEntries.billable,
      overtime25: timeEntries.overtime25,
      projectName: projects.name,
      clientId: projects.clientId,
      clientName: clients.name,
      taskName: projectTasks.name,
    })
    .from(timeEntries)
    .leftJoin(projects, eq(timeEntries.projectId, projects.id))
    .leftJoin(clients, eq(projects.clientId, clients.id))
    .leftJoin(projectTasks, eq(timeEntries.taskId, projectTasks.id))
    .where(
      and(
        eq(timeEntries.workspaceId, data.workspaceId),
        eq(timeEntries.workspaceMemberId, data.memberId),
        isNotNull(timeEntries.endedAt),
        lt(timeEntries.startedAt, range.endExclusive),
        gt(timeEntries.endedAt, range.start),
        ...buildEntryFilterConditions(data),
      ),
    )
    .orderBy(asc(timeEntries.startedAt), asc(timeEntries.id))

  // Fetch tags for all returned entries
  const entryIds = rawEntries.map((e) => e.id)
  const tagRows =
    entryIds.length > 0
      ? await db
          .select({
            timeEntryId: timeEntryTags.timeEntryId,
            tagName: tags.name,
          })
          .from(timeEntryTags)
          .innerJoin(tags, eq(timeEntryTags.tagId, tags.id))
          .where(inArray(timeEntryTags.timeEntryId, entryIds))
      : []

  const tagsByEntry = new Map<string, string[]>()
  for (const row of tagRows) {
    const list = tagsByEntry.get(row.timeEntryId) ?? []
    list.push(row.tagName)
    tagsByEntry.set(row.timeEntryId, list)
  }

  const entryRateMap = await resolveEntryRateMap({
    workspaceId: data.workspaceId,
    defaultRate,
    memberRateById: new Map([
      [
        data.memberId,
        memberRow.billableRate ? Number(memberRow.billableRate) : null,
      ],
    ]),
    entries: rawEntries.map((entry) => ({
      id: entry.id,
      workspaceMemberId: data.memberId,
      clientId: entry.clientId ?? null,
      date: entry.startedAt,
    })),
  })

  let totalSeconds = 0
  let billableSeconds = 0
  let totalBillableAmount = 0

  const entries: MemberMonthlyReportEntry[] = rawEntries.flatMap((e) => {
    const slices = splitWorkIntervalByDay(
      {
        memberId: data.memberId,
        startedAt: e.startedAt,
        endedAt: e.endedAt,
      },
      range.start,
      range.endExclusive,
      timezone,
    )
    const effectiveRate = entryRateMap.get(e.id)?.effectiveRate ?? defaultRate

    return slices.map((slice) => {
      const hours = slice.seconds / 3600
      const billableAmount = e.billable ? hours * effectiveRate : null

      totalSeconds += slice.seconds
      if (e.billable) {
        billableSeconds += slice.seconds
        if (billableAmount) totalBillableAmount += billableAmount
      }

      return {
        id: e.id,
        date: slice.date,
        startedAt: slice.startedAt.toISOString(),
        endedAt: slice.endedAt.toISOString(),
        projectName: e.projectName ?? null,
        clientName: e.clientName ?? null,
        taskName: e.taskName ?? null,
        tagNames: tagsByEntry.get(e.id) ?? [],
        description: e.description,
        durationSeconds: slice.seconds,
        entrySource: e.entrySource,
        billable: e.billable,
        overtime25: e.overtime25,
        effectiveRate,
        billableAmount,
      }
    })
  })

  sortReportEntries(entries, data.sortBy, data.sortOrder)

  const workSummary = summarizeWorkIntervals(
    entries.map((entry) => ({
      memberId: data.memberId,
      startedAt: entry.startedAt,
      endedAt: entry.endedAt,
    })),
    range.start,
    range.endExclusive,
  )

  const holidays = await getHolidaysForRange(range.startDate, range.endDate)
  const days = buildReportDays(
    range.startDate,
    range.endDate,
    entries,
    holidays,
  )

  return {
    memberId: data.memberId,
    memberName: memberRow.name ?? memberRow.email,
    memberEmail: memberRow.email,
    startDate: data.startDate,
    endDate: data.endDate,
    currency,
    timezone,
    entries,
    days,
    holidays,
    summary: {
      totalSeconds,
      actualSeconds: workSummary.actualSeconds,
      overlapSeconds: workSummary.overlapSeconds,
      billableSeconds,
      nonBillableSeconds: totalSeconds - billableSeconds,
      entryCount: entries.length,
      totalBillableAmount,
    },
  }
}
