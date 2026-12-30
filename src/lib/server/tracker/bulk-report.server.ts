import '@tanstack/react-start/server-only'
import { db } from '#/db'
import {
  workspaces,
  workspaceMembers,
  users,
  departments,
  timeEntries,
  projectTasks,
  projects,
  clients,
  tags,
  timeEntryTags,
} from '#/db/schema'
import {
  and,
  asc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lt,
  sql,
} from 'drizzle-orm'
import type { SQL } from 'drizzle-orm'
import { requireWorkspaceAccess } from '../workspace-access.server'
import { createAuditLog } from './audit/audit-logger.server'
import { chunkArray } from '../shared/import-utils.server'
import { getWorkspaceDateRange } from './shared/dates'
import {
  splitWorkIntervalByDay,
  summarizeWorkIntervals,
} from '#/lib/time-tracker/work-intervals'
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

export type BulkReportScopeType = 'all' | 'client' | 'department' | 'tag'

export type BulkReportEntry = {
  id: string
  date: string // YYYY-MM-DD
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

export type BulkReportGroup = {
  key: string
  label: string // member name
  email: string
  entries: BulkReportEntry[]
  /** Every calendar day in the range, including days with no logs (TIM-24). */
  days: ReportDay[]
  subtotal: {
    totalSeconds: number
    actualSeconds: number
    overlapSeconds: number
    billableSeconds: number
    billableAmount: number
    entryCount: number
  }
}

export type BulkReport = {
  scopeType: BulkReportScopeType
  scopeLabel: string
  startDate: string
  endDate: string
  currency: string
  timezone: string
  groups: BulkReportGroup[]
  /** Holidays inside the range (API + `DAILY_REPORT_HOLIDAYS`). */
  holidays: Holiday[]
  summary: {
    totalSeconds: number
    actualSeconds: number
    overlapSeconds: number
    billableSeconds: number
    nonBillableSeconds: number
    billableAmount: number
    entryCount: number
  }
}

type BulkReportInput = {
  startDate: string
  endDate: string
  scopeType: BulkReportScopeType
  scopeId?: string
  memberId?: string
  clientId?: string
  sortBy?: ExportSortBy
  sortOrder?: ExportSortOrder
}

async function applyBulkReportAccessAndFilters({
  access,
  level,
  data,
  entryConditions,
}: {
  access: Awaited<ReturnType<typeof requireWorkspaceAccess>>
  level: string
  data: BulkReportInput
  entryConditions: SQL[]
}) {
  if (level === 'OWNER' || level === 'ADMIN') {
    // no restriction
  } else if (level === 'MANAGER' && access.member.departmentId) {
    const deptMemberIds = db
      .select({ id: workspaceMembers.id })
      .from(workspaceMembers)
      .where(eq(workspaceMembers.departmentId, access.member.departmentId))
    entryConditions.push(inArray(timeEntries.workspaceMemberId, deptMemberIds))
  } else {
    entryConditions.push(eq(timeEntries.workspaceMemberId, access.member.id))
  }

  if (data.scopeType === 'client' && data.scopeId) {
    const projectIdsWithClient = db
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.clientId, data.scopeId))
    entryConditions.push(inArray(timeEntries.projectId, projectIdsWithClient))
  } else if (data.scopeType === 'department' && data.scopeId) {
    const deptMemberIds = db
      .select({ id: workspaceMembers.id })
      .from(workspaceMembers)
      .where(eq(workspaceMembers.departmentId, data.scopeId))
    entryConditions.push(inArray(timeEntries.workspaceMemberId, deptMemberIds))
  } else if (data.scopeType === 'tag' && data.scopeId) {
    const entryIdsWithTag = db
      .select({ timeEntryId: timeEntryTags.timeEntryId })
      .from(timeEntryTags)
      .where(eq(timeEntryTags.tagId, data.scopeId))
    entryConditions.push(inArray(timeEntries.id, entryIdsWithTag))
  }

  if (data.memberId) {
    entryConditions.push(eq(timeEntries.workspaceMemberId, data.memberId))
  }

  if (data.clientId && data.scopeType !== 'client') {
    const projectIdsWithClient = db
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.clientId, data.clientId))
    entryConditions.push(inArray(timeEntries.projectId, projectIdsWithClient))
  }
}

export async function getBulkReportOngoingTaskSummary(
  data: BulkReportInput,
): Promise<ExportOngoingTaskSummary> {
  const access = await requireWorkspaceAccess()
  const level = access.member.workspaceRole?.permissionLevel ?? 'EMPLOYEE'
  const timezone = access.workspace.timezone || 'UTC'
  const range = getWorkspaceDateRange(data, timezone)

  const entryConditions: SQL[] = [
    eq(timeEntries.workspaceId, access.workspace.id),
    isNull(timeEntries.endedAt),
    lt(timeEntries.startedAt, range.endExclusive),
  ]

  await applyBulkReportAccessAndFilters({
    access,
    level,
    data,
    entryConditions,
  })

  const [summary] = await db
    .select({
      count: sql<number>`count(${timeEntries.id})::int`,
      memberCount: sql<number>`count(distinct ${timeEntries.workspaceMemberId})::int`,
    })
    .from(timeEntries)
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
 * Builds a bulk time report across many members/entries, grouped by member,
 * for a single scope (everything, one client, one department, or one tag).
 *
 * Role-scoped, mirroring the analytics export:
 * - OWNER/ADMIN: the whole workspace
 * - MANAGER: their department only (scope filter is applied on top)
 * - EMPLOYEE: their own entries only
 */
export async function getBulkReport(data: {
  startDate: string
  endDate: string
  scopeType: BulkReportScopeType
  scopeId?: string
  memberId?: string
  clientId?: string
  sortBy?: ExportSortBy
  sortOrder?: ExportSortOrder
}): Promise<BulkReport> {
  const access = await requireWorkspaceAccess()
  const level = access.member.workspaceRole?.permissionLevel ?? 'EMPLOYEE'
  const timezone = access.workspace.timezone || 'UTC'
  const range = getWorkspaceDateRange(data, timezone)

  const entryConditions: SQL[] = [
    eq(timeEntries.workspaceId, access.workspace.id),
    isNotNull(timeEntries.endedAt),
    lt(timeEntries.startedAt, range.endExclusive),
    gt(timeEntries.endedAt, range.start),
  ]

  // Role-based member restriction.
  if (level === 'OWNER' || level === 'ADMIN') {
    // no restriction
  } else if (level === 'MANAGER' && access.member.departmentId) {
    const deptMemberIds = db
      .select({ id: workspaceMembers.id })
      .from(workspaceMembers)
      .where(eq(workspaceMembers.departmentId, access.member.departmentId))
    entryConditions.push(inArray(timeEntries.workspaceMemberId, deptMemberIds))
  } else {
    entryConditions.push(eq(timeEntries.workspaceMemberId, access.member.id))
  }

  // Scope filter + label.
  let scopeLabel = 'All workspace activity'
  if (data.scopeType === 'client' && data.scopeId) {
    const projectIdsWithClient = db
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.clientId, data.scopeId))
    entryConditions.push(inArray(timeEntries.projectId, projectIdsWithClient))
    const [client] = await db
      .select({ name: clients.name })
      .from(clients)
      .where(eq(clients.id, data.scopeId))
      .limit(1)
    scopeLabel = `Client: ${client?.name ?? 'Unknown'}`
  } else if (data.scopeType === 'department' && data.scopeId) {
    const deptMemberIds = db
      .select({ id: workspaceMembers.id })
      .from(workspaceMembers)
      .where(eq(workspaceMembers.departmentId, data.scopeId))
    entryConditions.push(inArray(timeEntries.workspaceMemberId, deptMemberIds))
    const [dept] = await db
      .select({ name: departments.name })
      .from(departments)
      .where(eq(departments.id, data.scopeId))
      .limit(1)
    scopeLabel = `Department: ${dept?.name ?? 'Unknown'}`
  } else if (data.scopeType === 'tag' && data.scopeId) {
    const entryIdsWithTag = db
      .select({ timeEntryId: timeEntryTags.timeEntryId })
      .from(timeEntryTags)
      .where(eq(timeEntryTags.tagId, data.scopeId))
    entryConditions.push(inArray(timeEntries.id, entryIdsWithTag))
    const [tag] = await db
      .select({ name: tags.name })
      .from(tags)
      .where(eq(tags.id, data.scopeId))
      .limit(1)
    scopeLabel = `Tag: ${tag?.name ?? 'Unknown'}`
  }

  const filterLabels: string[] = []
  if (data.memberId) {
    entryConditions.push(eq(timeEntries.workspaceMemberId, data.memberId))
    const [member] = await db
      .select({
        name: users.name,
        email: workspaceMembers.email,
      })
      .from(workspaceMembers)
      .leftJoin(users, eq(workspaceMembers.userId, users.id))
      .where(
        and(
          eq(workspaceMembers.id, data.memberId),
          eq(workspaceMembers.workspaceId, access.workspace.id),
        ),
      )
      .limit(1)
    filterLabels.push(`Member: ${member?.name ?? member?.email ?? 'Unknown'}`)
  }

  if (data.clientId && data.scopeType !== 'client') {
    const projectIdsWithClient = db
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.clientId, data.clientId))
    entryConditions.push(inArray(timeEntries.projectId, projectIdsWithClient))
    const [client] = await db
      .select({ name: clients.name })
      .from(clients)
      .where(eq(clients.id, data.clientId))
      .limit(1)
    filterLabels.push(`Client: ${client?.name ?? 'Unknown'}`)
  }

  if (filterLabels.length > 0) {
    scopeLabel = `${scopeLabel} · ${filterLabels.join(' · ')}`
  }

  // Workspace billing defaults.
  const [workspaceRow] = await db
    .select({
      defaultBillableRate: workspaces.defaultBillableRate,
      billableCurrency: workspaces.billableCurrency,
    })
    .from(workspaces)
    .where(eq(workspaces.id, access.workspace.id))
    .limit(1)

  const defaultRate = workspaceRow
    ? Number(workspaceRow.defaultBillableRate)
    : 0
  const currency = workspaceRow?.billableCurrency ?? 'PHP'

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
      memberId: timeEntries.workspaceMemberId,
      memberEmail: workspaceMembers.email,
      memberUserName: users.name,
      memberRate: workspaceMembers.billableRate,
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

  // Tags for all returned entries. Chunked to stay under PostgreSQL's 65,535
  // bind-parameter ceiling — a report range can return more entry ids than a
  // single statement can carry. See plans/database-performance Workstream B1.
  const entryIds = rawEntries.map((e) => e.id)
  const tagRows =
    entryIds.length > 0
      ? (
          await Promise.all(
            chunkArray(entryIds).map((ids) =>
              db
                .select({
                  timeEntryId: timeEntryTags.timeEntryId,
                  tagName: tags.name,
                })
                .from(timeEntryTags)
                .innerJoin(tags, eq(timeEntryTags.tagId, tags.id))
                .where(inArray(timeEntryTags.timeEntryId, ids)),
            ),
          )
        ).flat()
      : []

  const tagsByEntry = new Map<string, string[]>()
  for (const row of tagRows) {
    const list = tagsByEntry.get(row.timeEntryId) ?? []
    list.push(row.tagName)
    tagsByEntry.set(row.timeEntryId, list)
  }

  // Group by member.
  const groupMap = new Map<string, BulkReportGroup>()
  let totalSeconds = 0
  let billableSeconds = 0
  let billableAmount = 0
  const memberRateById = new Map(
    rawEntries.map((entry) => [
      entry.memberId,
      entry.memberRate ? Number(entry.memberRate) : null,
    ]),
  )
  const entryRateMap = await resolveEntryRateMap({
    workspaceId: access.workspace.id,
    defaultRate,
    memberRateById,
    entries: rawEntries.map((entry) => ({
      id: entry.id,
      workspaceMemberId: entry.memberId,
      clientId: entry.clientId ?? null,
      date: entry.startedAt,
    })),
  })

  for (const e of rawEntries) {
    const key = e.memberId
    let group = groupMap.get(key)
    if (!group) {
      group = {
        key,
        label: e.memberUserName ?? e.memberEmail ?? 'Unknown',
        email: e.memberEmail ?? '',
        entries: [],
        days: [],
        subtotal: {
          totalSeconds: 0,
          actualSeconds: 0,
          overlapSeconds: 0,
          billableSeconds: 0,
          billableAmount: 0,
          entryCount: 0,
        },
      }
      groupMap.set(key, group)
    }

    const effectiveRate = entryRateMap.get(e.id)?.effectiveRate ?? defaultRate
    const slices = splitWorkIntervalByDay(
      {
        memberId: e.memberId,
        startedAt: e.startedAt,
        endedAt: e.endedAt,
      },
      range.start,
      range.endExclusive,
      timezone,
    )
    for (const slice of slices) {
      const hours = slice.seconds / 3600
      const amount = e.billable ? hours * effectiveRate : null

      group.entries.push({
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
        billableAmount: amount,
      })

      group.subtotal.totalSeconds += slice.seconds
      group.subtotal.entryCount++
      totalSeconds += slice.seconds
      if (e.billable) {
        group.subtotal.billableSeconds += slice.seconds
        billableSeconds += slice.seconds
        if (amount) {
          group.subtotal.billableAmount += amount
          billableAmount += amount
        }
      }
    }
  }

  // Members in scope with no entries still get a full day grid (TIM-24).
  // Only member-defined scopes have a roster: "everything" and "department".
  // Client and tag scopes are defined by entries, so a member without a
  // matching entry is not "in scope" there — and neither is a client filter.
  const rosterScope =
    (data.scopeType === 'all' || data.scopeType === 'department') &&
    !data.clientId
  if (rosterScope) {
    const rosterConditions: SQL[] = [
      eq(workspaceMembers.workspaceId, access.workspace.id),
      eq(workspaceMembers.status, 'ACTIVE'),
    ]
    if (level === 'OWNER' || level === 'ADMIN') {
      // whole workspace
    } else if (level === 'MANAGER' && access.member.departmentId) {
      rosterConditions.push(
        eq(workspaceMembers.departmentId, access.member.departmentId),
      )
    } else {
      rosterConditions.push(eq(workspaceMembers.id, access.member.id))
    }
    if (data.scopeType === 'department' && data.scopeId) {
      rosterConditions.push(eq(workspaceMembers.departmentId, data.scopeId))
    }
    if (data.memberId) {
      rosterConditions.push(eq(workspaceMembers.id, data.memberId))
    }
    const roster = await db
      .select({
        id: workspaceMembers.id,
        email: workspaceMembers.email,
        name: users.name,
      })
      .from(workspaceMembers)
      .leftJoin(users, eq(workspaceMembers.userId, users.id))
      .where(and(...rosterConditions))
    for (const member of roster) {
      if (groupMap.has(member.id)) continue
      groupMap.set(member.id, {
        key: member.id,
        label: member.name ?? member.email,
        email: member.email,
        entries: [],
        days: [],
        subtotal: {
          totalSeconds: 0,
          actualSeconds: 0,
          overlapSeconds: 0,
          billableSeconds: 0,
          billableAmount: 0,
          entryCount: 0,
        },
      })
    }
  }

  const holidays = await getHolidaysForRange(range.startDate, range.endDate)

  const groups = Array.from(groupMap.values()).sort((a, b) =>
    a.label.localeCompare(b.label),
  )
  for (const group of groups) {
    group.days = buildReportDays(
      range.startDate,
      range.endDate,
      group.entries,
      holidays,
    )
    sortReportEntries(group.entries, data.sortBy, data.sortOrder)
    const groupSummary = summarizeWorkIntervals(
      group.entries.map((entry) => ({
        memberId: group.key,
        startedAt: entry.startedAt,
        endedAt: entry.endedAt,
      })),
      range.start,
      range.endExclusive,
    )
    group.subtotal.actualSeconds = groupSummary.actualSeconds
    group.subtotal.overlapSeconds = groupSummary.overlapSeconds
  }
  const workSummary = summarizeWorkIntervals(
    groups.flatMap((group) =>
      group.entries.map((entry) => ({
        memberId: group.key,
        startedAt: entry.startedAt,
        endedAt: entry.endedAt,
      })),
    ),
    range.start,
    range.endExclusive,
  )

  void createAuditLog({
    workspaceId: access.workspace.id,
    actorId: access.user.id,
    actorEmail: access.user.email,
    action: 'EXPORT_BULK_REPORT',
    targetType: 'workspace',
    targetId: access.workspace.id,
    details: `${scopeLabel} · ${range.startDate} → ${range.endDate}`,
  })

  return {
    scopeType: data.scopeType,
    scopeLabel,
    startDate: range.startDate,
    endDate: range.endDate,
    currency,
    timezone,
    groups,
    holidays,
    summary: {
      totalSeconds,
      actualSeconds: workSummary.actualSeconds,
      overlapSeconds: workSummary.overlapSeconds,
      billableSeconds,
      nonBillableSeconds: totalSeconds - billableSeconds,
      billableAmount,
      entryCount: groups.reduce(
        (count, group) => count + group.subtotal.entryCount,
        0,
      ),
    },
  }
}
