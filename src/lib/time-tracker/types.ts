export type RolePermission = 'OWNER' | 'ADMIN' | 'MANAGER' | 'EMPLOYEE'

export type ViewMode = 'day' | 'week' | 'month' | 'all'

export type TimeEntrySource = 'TIMER' | 'MANUAL'

export type Workspace = {
  id: string
  name: string
  timezone: string
  defaultBillableRate: number
  billableCurrency: string
  googleSheetUrl: string | null
  googleSheetSyncedAt: string | null
  locationTrackingEnabled: boolean
  expectedDailyHours: number
  payrollCutoffDays: number[]
}

export type WorkspaceRole = {
  id: string
  name: string
  permissionLevel: RolePermission
  color: string
}

export type Department = {
  id: string
  name: string
  description: string
  color: string
}

export type Cohort = {
  id: string
  name: string
  departmentId: string
}

export type Project = {
  id: string
  name: string
  color: string
  clientId: string
}

export type ProjectTask = {
  id: string
  projectId: string
  name: string
  archived: boolean
}

export type Client = {
  id: string
  name: string
  clientStatus: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED'
  defaultBillableRate: number | null
}

export type Tag = {
  id: string
  name: string
  color: string
}

export type Member = {
  id: string
  name: string
  email: string
  image: string | null
  workspaceRoleId: string
  roleName: string
  permissionLevel: RolePermission
  departmentId: string
  cohortIds: string[]
  status: 'ACTIVE' | 'INVITED' | 'DISABLED'
  billableRate: number | null
}

export type MemberClientBillableRate = {
  workspaceMemberId: string
  clientId: string
  billableRate: number
  effectiveFrom: string
  effectiveTo: string | null
}

export type TimeEntry = {
  id: string
  workspaceMemberId: string
  description: string
  projectId: string
  taskId: string | null
  tagIds: string[]
  billable: boolean
  // 25% overtime label. Missing on partial row conversions and on copies
  // persisted offline before the field existed.
  overtime25?: boolean
  startedAt: string
  endedAt: string | null
  durationSeconds: number
  notes: string
  entrySource: TimeEntrySource | null
  // When the row was created; orders entries inside a grouped task. Always
  // provided by the tracker's server serializers. Missing on partial row
  // conversions and on copies persisted offline before the field existed.
  createdAt?: string
  // Origin metadata — always provided by server serializers; omitted by
  // client-side optimistic entries and partial row conversions (reports,
  // analytics) until real data is available.
  ipAddress?: string | null
  location?: string | null
  latitude?: number | null
  longitude?: number | null
  locationSource?: 'device' | 'network' | null
  locationAccuracyM?: number | null
  userAgent?: string | null
}

export type TrackerState = {
  workspace: Workspace
  currentMemberId: string
  roles: WorkspaceRole[]
  departments: Department[]
  cohorts: Cohort[]
  projects: Project[]
  projectTasks: ProjectTask[]
  clients: Client[]
  tags: Tag[]
  members: Member[]
  memberClientBillableRates: MemberClientBillableRate[]
  entries: TimeEntry[]
}

export type MemberStat = {
  memberId: string
  totalSeconds: number
  billableSeconds: number
  entryCount: number
  thisWeekSeconds: number
  thisMonthSeconds: number
  topProjects: Array<{ projectId: string; seconds: number }>
}
