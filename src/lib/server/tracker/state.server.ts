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
  cohorts,
  workspaceMembers,
  cohortMembers,
  users,
  timeEntries,
  timeEntryTags,
  memberClientBillableRates,
} from '#/db/schema'
import { and, eq, gte, isNull, or, asc } from 'drizzle-orm'
import type { TrackerState } from '#/lib/time-tracker/types'
import { requireWorkspaceAccess } from '../workspace-access.server'
import {
  timeEntryListColumns,
  toTrackerTimeEntry,
} from './shared/time-entry-columns'

// 62 days guarantees the month view can navigate one full month back even
// from the last day of a 31-day month (31 + 31). Older entries live in the
// paginated "all" view, so a bigger window only inflates every dashboard load.
const ENTRIES_WINDOW_DAYS = 62

export async function getTrackerState(): Promise<TrackerState> {
  const access = await requireWorkspaceAccess()
  const scope = getTrackerStateScope(access)
  const { workspaceId, memberId, visibleMemberCondition } = scope

  const windowStart = new Date()
  windowStart.setUTCDate(windowStart.getUTCDate() - ENTRIES_WINDOW_DAYS)
  windowStart.setUTCHours(0, 0, 0, 0)

  // Everything runs as ONE parallel wave. Lookups that used to need a second
  // wave (users, roles, cohort members, entry tags) are joined or derived
  // instead — on the Neon HTTP driver each wave is a full network round trip.
  const entriesWhere = and(
    eq(timeEntries.workspaceId, workspaceId),
    eq(timeEntries.workspaceMemberId, memberId),
    or(
      gte(timeEntries.startedAt, windowStart),
      gte(timeEntries.endedAt, windowStart),
      isNull(timeEntries.endedAt),
    ),
  )

  const [
    catalogs,
    memberRows,
    entryRows,
    cohortMemberData,
    entryTagData,
    memberClientRateRows,
  ] = await Promise.all([
    loadTrackerCatalogs(access, scope),
    // Members with their linked user resolved in the same query.
    db
      .select({
        member: trackerMemberColumns,
        userName: users.name,
        userImage: users.image,
      })
      .from(workspaceMembers)
      .leftJoin(users, eq(workspaceMembers.userId, users.id))
      .where(visibleMemberCondition)
      .orderBy(asc(workspaceMembers.email)),
    db
      .select(timeEntryListColumns)
      .from(timeEntries)
      .where(entriesWhere)
      .orderBy(asc(timeEntries.startedAt)),
    // Cohort memberships scoped through the workspace's cohorts.
    db
      .select({
        memberId: cohortMembers.memberId,
        cohortId: cohortMembers.cohortId,
      })
      .from(cohortMembers)
      .innerJoin(cohorts, eq(cohortMembers.cohortId, cohorts.id))
      .where(eq(cohorts.workspaceId, workspaceId)),
    // Tag links for exactly the entries the entries query returns.
    db
      .select({
        timeEntryId: timeEntryTags.timeEntryId,
        tagId: timeEntryTags.tagId,
      })
      .from(timeEntryTags)
      .innerJoin(timeEntries, eq(timeEntryTags.timeEntryId, timeEntries.id))
      .where(entriesWhere),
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

  // Member roles are always roles of this workspace, so the full roles list
  // already fetched above doubles as the lookup table.
  const roleMap = new Map(catalogs.rolesRows.map((r) => [r.id, r]))
  const cohortsByMember = groupTrackerMemberCohorts(cohortMemberData)
  const tagsByEntry = new Map<string, string[]>()
  for (const et of entryTagData) {
    const list = tagsByEntry.get(et.timeEntryId) ?? []
    list.push(et.tagId)
    tagsByEntry.set(et.timeEntryId, list)
  }

  return projectTrackerState(access, scope, {
    ...catalogs,
    memberClientRateRows,
    members: memberRows.map(({ member, userName, userImage }) => {
      const role = member.workspaceRoleId
        ? roleMap.get(member.workspaceRoleId)
        : null
      return projectTrackerMember({
        member,
        userName,
        userImage,
        role: role ?? undefined,
        cohortIds: cohortsByMember.get(member.id),
      })
    }),
    entries: entryRows.map((entry) =>
      toTrackerTimeEntry(entry, tagsByEntry.get(entry.id) ?? []),
    ),
  })
}
