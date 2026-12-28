import {
  getTrackerStateScope,
  loadTrackerCatalogs,
  projectTrackerState,
  projectTrackerMember,
  groupTrackerMemberCohorts,
  trackerMemberColumns,
} from './state-shared.server'
import { db } from '#/db'
import {
  workspaceMembers,
  cohortMembers,
  users,
  memberClientBillableRates,
} from '#/db/schema'
import { and, eq, inArray, asc } from 'drizzle-orm'
import type { TrackerState } from '#/lib/time-tracker/types'
import { requireWorkspaceAccess } from '../workspace-access.server'
import { assertPermission } from './shared/role-gates.server'
import type { PermissionKey } from '#/lib/rbac/permissions'

/**
 * Lightweight variant of getTrackerState that skips the time-entry query
 * entirely. Use this on every route that doesn't render the timer dashboard:
 * catalogs, members, settings, profile, analytics.
 */
export async function getTrackerStateLite(
  requiredPermission?: PermissionKey,
): Promise<TrackerState> {
  const access = await requireWorkspaceAccess()
  if (requiredPermission) assertPermission(access, requiredPermission)
  const scope = getTrackerStateScope(access)
  const { workspaceId, memberId, visibleMemberCondition } = scope

  const [catalogs, memberRows, memberClientRateRows] = await Promise.all([
    loadTrackerCatalogs(access, scope),
    db
      .select(trackerMemberColumns)
      .from(workspaceMembers)
      .where(visibleMemberCondition)
      .orderBy(asc(workspaceMembers.email)),
    // Only the caller's own rates are returned; the caller is always one of
    // the visible members, so no visibility subquery is needed.
    db
      .select()
      .from(memberClientBillableRates)
      .where(
        and(
          eq(memberClientBillableRates.workspaceId, workspaceId),
          eq(memberClientBillableRates.workspaceMemberId, memberId),
        ),
      ),
  ])

  const memberIds = memberRows.map((m) => m.id)
  const userIds = memberRows
    .map((m) => m.userId)
    .filter((id): id is string => id != null)

  const [memberUsersData, cohortMemberData] = await Promise.all([
    userIds.length > 0
      ? db
          .select({ id: users.id, name: users.name, image: users.image })
          .from(users)
          .where(inArray(users.id, userIds))
      : Promise.resolve([]),
    memberIds.length > 0
      ? db
          .select()
          .from(cohortMembers)
          .where(inArray(cohortMembers.memberId, memberIds))
      : Promise.resolve([]),
  ])

  const userMap = new Map(memberUsersData.map((u) => [u.id, u]))
  // `loadTrackerCatalogs` already returned every role a visible member can
  // reference: all workspace roles when the caller may view members or
  // catalogs, otherwise only the caller's own role (and the caller is then
  // the only visible member).
  const roleMap = new Map(catalogs.rolesRows.map((r) => [r.id, r]))
  const cohortsByMember = groupTrackerMemberCohorts(cohortMemberData)

  return projectTrackerState(access, scope, {
    ...catalogs,
    memberClientRateRows,
    members: memberRows.map((member) => {
      const user = member.userId ? userMap.get(member.userId) : null
      const role = member.workspaceRoleId
        ? roleMap.get(member.workspaceRoleId)
        : null
      return projectTrackerMember({
        member,
        userName: user?.name,
        userImage: user?.image,
        role: role ?? undefined,
        cohortIds: cohortsByMember.get(member.id),
      })
    }),
    entries: [],
  })
}
