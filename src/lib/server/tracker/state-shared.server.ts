import '@tanstack/react-start/server-only'
import { and, asc, eq } from 'drizzle-orm'
import { db } from '#/db'
import {
  workspaceRoles,
  departments,
  cohorts,
  projects,
  clients,
  tags,
  workspaceMembers,
  projectTasks,
} from '#/db/schema'
import type { memberClientBillableRates } from '#/db/schema'
import type { TrackerState } from '#/lib/time-tracker/types'
import type { WorkspaceAccess } from '../workspace-access.server'
import { can, permissionScope } from './shared/role-gates.server'
import { memberScopeCondition } from './shared/member-scope.server'

// Each catalog select requests exactly the fields `projectTrackerState` emits,
// so stored-but-unused columns (timestamps, overrides, workspace ids) never
// leave the database on a tracker-state load.
const roleColumns = {
  id: workspaceRoles.id,
  name: workspaceRoles.name,
  permissionLevel: workspaceRoles.permissionLevel,
  color: workspaceRoles.color,
} as const
const departmentColumns = {
  id: departments.id,
  name: departments.name,
  description: departments.description,
  color: departments.color,
} as const
const cohortColumns = {
  id: cohorts.id,
  name: cohorts.name,
  departmentId: cohorts.departmentId,
} as const
const projectColumns = {
  id: projects.id,
  name: projects.name,
  color: projects.color,
  clientId: projects.clientId,
} as const
const clientColumns = {
  id: clients.id,
  name: clients.name,
  clientStatus: clients.clientStatus,
  defaultBillableRate: clients.defaultBillableRate,
} as const
const tagColumns = {
  id: tags.id,
  name: tags.name,
  color: tags.color,
} as const
const projectTaskColumns = {
  id: projectTasks.id,
  projectId: projectTasks.projectId,
  name: projectTasks.name,
  archived: projectTasks.archived,
} as const

/**
 * The `workspace_members` fields `projectTrackerMember` reads, plus `userId`
 * for the user-name lookup.
 */
export const trackerMemberColumns = {
  id: workspaceMembers.id,
  userId: workspaceMembers.userId,
  email: workspaceMembers.email,
  workspaceRoleId: workspaceMembers.workspaceRoleId,
  departmentId: workspaceMembers.departmentId,
  status: workspaceMembers.status,
  billableRate: workspaceMembers.billableRate,
} as const

export type TrackerMemberRow = Pick<
  typeof workspaceMembers.$inferSelect,
  keyof typeof trackerMemberColumns
>

export function getTrackerStateScope(access: WorkspaceAccess) {
  const workspaceId = access.workspace.id
  const memberId = access.member.id
  const canViewMembers = can(access, 'members.view')
  const canViewCatalogs = can(access, 'catalogs.view')
  const canManageCatalogs = can(access, 'catalogs.manage')
  const canViewSettings = can(access, 'workspace.settings.view')
  const memberVisibilityScope = canViewMembers
    ? permissionScope(access, 'members.view')
    : 'self'
  const visibleMemberCondition = canViewMembers
    ? memberScopeCondition(access, 'members.view')
    : and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.id, memberId),
      )

  return {
    workspaceId,
    memberId,
    canViewMembers,
    canViewCatalogs,
    canManageCatalogs,
    canViewSettings,
    memberVisibilityScope,
    visibleMemberCondition,
  }
}

export async function loadTrackerCatalogs(
  access: WorkspaceAccess,
  scope: ReturnType<typeof getTrackerStateScope>,
) {
  const {
    workspaceId,
    canViewCatalogs,
    canViewMembers,
    memberVisibilityScope,
  } = scope
  const [
    rolesRows,
    departmentsRows,
    cohortsRows,
    projectsRows,
    clientsRows,
    tagsRows,
    projectTasksRows,
  ] = await Promise.all([
    db
      .select(roleColumns)
      .from(workspaceRoles)
      .where(
        canViewCatalogs || canViewMembers
          ? eq(workspaceRoles.workspaceId, workspaceId)
          : and(
              eq(workspaceRoles.workspaceId, workspaceId),
              eq(workspaceRoles.id, access.member.workspaceRoleId ?? ''),
            ),
      )
      .orderBy(asc(workspaceRoles.permissionLevel), asc(workspaceRoles.name)),
    db
      .select(departmentColumns)
      .from(departments)
      .where(
        canViewCatalogs || memberVisibilityScope === 'workspace'
          ? eq(departments.workspaceId, workspaceId)
          : access.member.departmentId
            ? and(
                eq(departments.workspaceId, workspaceId),
                eq(departments.id, access.member.departmentId),
              )
            : and(
                eq(departments.workspaceId, workspaceId),
                eq(departments.id, ''),
              ),
      )
      .orderBy(asc(departments.name)),
    db
      .select(cohortColumns)
      .from(cohorts)
      .where(
        canViewCatalogs || memberVisibilityScope === 'workspace'
          ? eq(cohorts.workspaceId, workspaceId)
          : access.member.departmentId
            ? and(
                eq(cohorts.workspaceId, workspaceId),
                eq(cohorts.departmentId, access.member.departmentId),
              )
            : and(eq(cohorts.workspaceId, workspaceId), eq(cohorts.id, '')),
      )
      .orderBy(asc(cohorts.name)),
    db
      .select(projectColumns)
      .from(projects)
      .where(
        and(
          eq(projects.workspaceId, workspaceId),
          eq(projects.archived, false),
        ),
      )
      .orderBy(asc(projects.name)),
    db
      .select(clientColumns)
      .from(clients)
      .where(eq(clients.workspaceId, workspaceId))
      .orderBy(asc(clients.name)),
    db
      .select(tagColumns)
      .from(tags)
      .where(and(eq(tags.workspaceId, workspaceId), eq(tags.archived, false)))
      .orderBy(asc(tags.name)),
    db
      .select(projectTaskColumns)
      .from(projectTasks)
      .where(
        and(
          eq(projectTasks.workspaceId, workspaceId),
          eq(projectTasks.archived, false),
        ),
      )
      .orderBy(asc(projectTasks.name)),
  ])
  return {
    rolesRows,
    departmentsRows,
    cohortsRows,
    projectsRows,
    clientsRows,
    tagsRows,
    projectTasksRows,
  }
}

export function projectTrackerState(
  access: WorkspaceAccess,
  scope: ReturnType<typeof getTrackerStateScope>,
  rows: Awaited<ReturnType<typeof loadTrackerCatalogs>> & {
    memberClientRateRows: (typeof memberClientBillableRates.$inferSelect)[]
    members: TrackerState['members']
    entries: TrackerState['entries']
  },
): TrackerState {
  const { memberId, canViewSettings, canManageCatalogs } = scope
  const {
    rolesRows,
    departmentsRows,
    cohortsRows,
    projectsRows,
    clientsRows,
    tagsRows,
    projectTasksRows,
    memberClientRateRows,
    members,
    entries,
  } = rows
  return {
    workspace: {
      id: access.workspace.id,
      name: access.workspace.name,
      timezone: access.workspace.timezone,
      defaultBillableRate: Number(access.workspace.defaultBillableRate),
      billableCurrency: access.workspace.billableCurrency,
      googleSheetUrl: canViewSettings ? access.workspace.googleSheetUrl : null,
      googleSheetSyncedAt:
        canViewSettings && access.workspace.googleSheetSyncedAt
          ? access.workspace.googleSheetSyncedAt.toISOString()
          : null,
      locationTrackingEnabled: access.workspace.locationTrackingEnabled,
      expectedDailyHours: Number(access.workspace.expectedDailyHours),
      payrollCutoffDays: access.workspace.payrollCutoffDays,
    },
    currentMemberId: memberId,
    roles: rolesRows.map((role) => ({
      id: role.id,
      name: role.name,
      permissionLevel: role.permissionLevel,
      color: role.color,
    })),
    departments: departmentsRows.map((d) => ({
      id: d.id,
      name: d.name,
      description: d.description ?? '',
      color: d.color,
    })),
    cohorts: cohortsRows.map((c) => ({
      id: c.id,
      name: c.name,
      departmentId: c.departmentId ?? '',
    })),
    projects: projectsRows.map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      clientId: p.clientId,
    })),
    projectTasks: projectTasksRows.map((t) => ({
      id: t.id,
      projectId: t.projectId,
      name: t.name,
      archived: t.archived,
    })),
    clients: clientsRows.map((c) => ({
      id: c.id,
      name: c.name,
      clientStatus: c.clientStatus,
      defaultBillableRate:
        canManageCatalogs && c.defaultBillableRate != null
          ? Number(c.defaultBillableRate)
          : null,
    })),
    tags: tagsRows.map((t) => ({
      id: t.id,
      name: t.name,
      color: t.color,
    })),
    members,
    memberClientBillableRates: memberClientRateRows.map((rate) => ({
      workspaceMemberId: rate.workspaceMemberId,
      clientId: rate.clientId,
      billableRate: Number(rate.billableRate),
      effectiveFrom: rate.effectiveFrom,
      effectiveTo: rate.effectiveTo,
    })),
    entries,
  }
}

export function groupTrackerMemberCohorts(
  rows: { memberId: string; cohortId: string }[],
) {
  const cohortsByMember = new Map<string, string[]>()
  for (const cm of rows) {
    const list = cohortsByMember.get(cm.memberId) ?? []
    list.push(cm.cohortId)
    cohortsByMember.set(cm.memberId, list)
  }
  return cohortsByMember
}

export function projectTrackerMember({
  member,
  userName,
  userImage,
  role,
  cohortIds,
}: {
  member: Omit<TrackerMemberRow, 'userId'>
  userName?: string | null
  userImage?: string | null
  role?: Pick<typeof workspaceRoles.$inferSelect, 'name' | 'permissionLevel'>
  cohortIds?: string[]
}): TrackerState['members'][number] {
  return {
    id: member.id,
    name: userName ?? member.email,
    email: member.email,
    image: userImage ?? null,
    workspaceRoleId: member.workspaceRoleId ?? '',
    roleName: role?.name ?? 'No role',
    permissionLevel: role?.permissionLevel ?? 'EMPLOYEE',
    departmentId: member.departmentId ?? '',
    cohortIds: cohortIds ?? [],
    status: member.status,
    billableRate:
      member.billableRate == null ? null : Number(member.billableRate),
  }
}
