/**
 * Deterministic fixture for the read-path fetch-cost tests
 * (.harness/database-fetching REQ-6): one workspace, 200 members, populated
 * catalogs, and one member with 1,000 entries spread across ~180 days so the
 * 62-day dashboard window holds only part of them.
 */
import type { Row } from './fake-fetch-db'

export const NOW = new Date('2026-12-04T09:00:00.000Z')
export const WORKSPACE_ID = 'ws_fixture_0000000000000001'
export const CALLER_MEMBER_ID = 'mem_000'
export const CALLER_EMAIL = 'member000@example.com'
const DAY = 86_400_000

const pad = (n: number, w = 3) => String(n).padStart(w, '0')
const iso = (ms: number) => new Date(ms)
const stamp = (i: number) => iso(Date.UTC(2025, 0, 1) + i * 3_600_000)

function uuid(i: number) {
  const h = (i * 2654435761) >>> 0
  return `${h.toString(16).padStart(8, '0')}-4b1d-4c2a-9e3f-${pad(i, 12)}`
}

const PERMISSIONS = ['OWNER', 'ADMIN', 'MANAGER', 'EMPLOYEE'] as const

export function buildFixture() {
  const roles: Row[] = PERMISSIONS.map((level, i) => ({
    id: `role_${i}`,
    workspaceId: WORKSPACE_ID,
    name: `${level[0]}${level.slice(1).toLowerCase()}`,
    permissionLevel: level,
    permissionOverrides:
      level === 'MANAGER' ? { 'reports.view': 'department' } : null,
    color: '#6366f1',
    createdAt: stamp(i),
    updatedAt: stamp(i + 1),
  }))

  const departments: Row[] = Array.from({ length: 8 }, (_, i) => ({
    id: `dept_${i}`,
    workspaceId: WORKSPACE_ID,
    name: `Department ${i}`,
    description: i % 2 ? `Handles client delivery stream ${i}` : null,
    color: '#0ea5e9',
    headMemberId: `mem_${pad(i * 10)}`,
    createdAt: stamp(10 + i),
    updatedAt: stamp(20 + i),
  }))

  const cohorts: Row[] = Array.from({ length: 16 }, (_, i) => ({
    id: `cohort_${i}`,
    workspaceId: WORKSPACE_ID,
    departmentId: `dept_${i % 8}`,
    name: `Cohort ${i}`,
    createdAt: stamp(30 + i),
    updatedAt: stamp(40 + i),
  }))

  const clients: Row[] = Array.from({ length: 20 }, (_, i) => ({
    id: `client_${pad(i)}`,
    workspaceId: WORKSPACE_ID,
    name: `Client ${i}`,
    clientStatus: i % 5 === 4 ? 'INACTIVE' : 'ACTIVE',
    defaultBillableRate: i % 3 ? `${40 + i}.50` : null,
    createdAt: stamp(50 + i),
    updatedAt: stamp(70 + i),
  }))

  const projects: Row[] = Array.from({ length: 60 }, (_, i) => ({
    id: `proj_${pad(i)}`,
    workspaceId: WORKSPACE_ID,
    clientId: i % 4 ? `client_${pad(i % 20)}` : null,
    name: `Project ${i}`,
    color: '#2563eb',
    archived: false,
    createdAt: stamp(100 + i),
    updatedAt: stamp(160 + i),
  }))

  const projectTasks: Row[] = Array.from({ length: 200 }, (_, i) => ({
    id: `task_${pad(i)}`,
    workspaceId: WORKSPACE_ID,
    projectId: `proj_${pad(i % 60)}`,
    name: `Task ${i} — implement and review`,
    archived: false,
    createdAt: stamp(300 + i),
    updatedAt: stamp(500 + i),
  }))

  const tags: Row[] = Array.from({ length: 30 }, (_, i) => ({
    id: `tag_${pad(i)}`,
    workspaceId: WORKSPACE_ID,
    name: `tag-${i}`,
    color: '#14b8a6',
    archived: false,
    createdAt: stamp(700 + i),
    updatedAt: stamp(730 + i),
  }))

  const users: Row[] = Array.from({ length: 200 }, (_, i) => ({
    id: `user_${pad(i)}`,
    name: `Member ${pad(i)}`,
    email: `member${pad(i)}@example.com`,
    emailVerified: true,
    image: i % 3 ? `https://cdn.example.com/avatars/${pad(i)}.png` : null,
    createdAt: stamp(800 + i),
    updatedAt: stamp(1000 + i),
  }))

  const members: Row[] = Array.from({ length: 200 }, (_, i) => ({
    id: `mem_${pad(i)}`,
    workspaceId: WORKSPACE_ID,
    userId: i % 17 === 16 ? null : `user_${pad(i)}`,
    email: `member${pad(i)}@example.com`,
    workspaceRoleId: i === 0 ? 'role_1' : `role_${1 + (i % 3)}`,
    status: i % 11 === 10 ? 'INVITED' : 'ACTIVE',
    weeklyReportEmailEnabled: i % 2 === 0,
    weeklyReportEnabledAt: i % 2 === 0 ? stamp(1200 + i) : null,
    billableRate: i % 4 ? `${25 + (i % 20)}.00` : null,
    departmentId: `dept_${i % 8}`,
    departmentAssignedAt: stamp(1400 + i),
    invitedById: 'mem_000',
    createdAt: stamp(1600 + i),
    updatedAt: stamp(1800 + i),
  }))

  const cohortMembers: Row[] = members.map((m, i) => ({
    cohortId: `cohort_${i % 16}`,
    memberId: m.id,
  }))

  const entries: Row[] = []
  const entryTags: Row[] = []
  const firstStart = NOW.getTime() - 180 * DAY
  for (let i = 0; i < 1000; i++) {
    const startedAt = firstStart + i * ((180 * DAY) / 1000) + 9 * 3_600_000
    const running = i === 999
    const duration = 1800 + (i % 7) * 900
    const id = `te_${pad(i, 6)}`
    entries.push({
      id,
      workspaceId: WORKSPACE_ID,
      workspaceMemberId: CALLER_MEMBER_ID,
      description: `Worked on ticket #${4000 + i}: review and follow-ups`,
      projectId: i % 9 === 0 ? null : `proj_${pad(i % 60)}`,
      taskId: i % 3 === 0 ? null : `task_${pad(i % 200)}`,
      billable: i % 2 === 0,
      overtime25: false,
      startedAt: iso(startedAt),
      endedAt: running ? null : iso(startedAt + duration * 1000),
      durationSeconds: running ? 0 : duration,
      entrySource: i % 5 === 0 ? 'MANUAL' : 'TIMER',
      notes: i % 4 === 0 ? 'Paired with QA on the release checklist.' : null,
      ipAddress: `203.177.${i % 255}.${(i * 7) % 255}`,
      location: i % 6 === 0 ? null : 'Makati City, Metro Manila, Philippines',
      latitude: i % 6 === 0 ? null : 14.5547 + (i % 10) / 1000,
      longitude: i % 6 === 0 ? null : 121.0244 + (i % 10) / 1000,
      locationSource: i % 6 === 0 ? null : i % 2 ? 'device' : 'network',
      locationAccuracyM: i % 6 === 0 ? null : 15 + (i % 40),
      userAgent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      clientMutationId: uuid(i),
      createdAt: iso(startedAt),
      updatedAt: iso(startedAt + duration * 1000 + 60_000),
    })
    const tagCount = i % 3
    for (let t = 0; t < tagCount; t++) {
      entryTags.push({ timeEntryId: id, tagId: `tag_${pad((i + t * 7) % 30)}` })
    }
  }

  const memberClientRates: Row[] = [0, 1, 2].map((i) => ({
    id: `rate_${i}`,
    workspaceId: WORKSPACE_ID,
    workspaceMemberId: CALLER_MEMBER_ID,
    clientId: `client_${pad(i)}`,
    billableRate: `${55 + i}.00`,
    effectiveFrom: `2026-0${i + 1}-01`,
    effectiveTo: i === 2 ? null : `2026-0${i + 2}-01`,
    createdAt: stamp(2000 + i),
    updatedAt: stamp(2010 + i),
  }))

  return {
    roles,
    departments,
    cohorts,
    clients,
    projects,
    projectTasks,
    tags,
    users,
    members,
    cohortMembers,
    entries,
    entryTags,
    memberClientRates,
  }
}

export type Fixture = ReturnType<typeof buildFixture>

export function tagIdsFor(fixture: Fixture, entryId: unknown) {
  return fixture.entryTags
    .filter((t) => t.timeEntryId === entryId)
    .map((t) => t.tagId as string)
}

/** The 62-day window `getTrackerState` applies (mirrors ENTRIES_WINDOW_DAYS). */
export function windowEntries(fixture: Fixture) {
  const start = new Date(NOW)
  start.setUTCDate(start.getUTCDate() - 62)
  start.setUTCHours(0, 0, 0, 0)
  return fixture.entries.filter(
    (e) =>
      (e.startedAt as Date) >= start ||
      e.endedAt == null ||
      (e.endedAt as Date) >= start,
  )
}

export function fakeAccess() {
  return {
    workspace: {
      id: WORKSPACE_ID,
      name: 'Fixture Workspace',
      slug: 'fixture',
      timezone: 'Asia/Manila',
      defaultBillableRate: '35.00',
      billableCurrency: 'PHP',
      googleSheetUrl: null,
      googleSheetSyncedAt: null,
      locationTrackingEnabled: true,
      expectedDailyHours: '8.00',
      payrollCutoffDays: [15, 30],
    },
    member: {
      id: CALLER_MEMBER_ID,
      workspaceId: WORKSPACE_ID,
      userId: 'user_000',
      email: CALLER_EMAIL,
      workspaceRoleId: 'role_1',
      departmentId: 'dept_0',
      status: 'ACTIVE',
      workspaceRole: { permissionLevel: 'ADMIN', permissionOverrides: null },
    },
  }
}
