import { useNavigate } from '@tanstack/react-router'
import { ClipboardList } from 'lucide-react'
import type { GetAuditLogsResult } from '#/lib/server/tracker/audit/audit-logger.server'
import { Page } from '../shared/Page'
import { AuditLogsFilterBar } from './AuditLogsFilterBar'
import type { AuditLogsFilters } from './AuditLogsFilterBar'

// ─── Action metadata ──────────────────────────────────────────────────────────

// Tone says what kind of event it is: something added, needs attention, or
// removed/failed. Everything routine stays neutral; the label names the area.
type ActionTone = 'success' | 'warning' | 'destructive' | 'neutral'
type ActionMeta = { label: string; tone: ActionTone }

const TONE_CLASSES: Record<ActionTone, string> = {
  success: 'bg-success/10 text-success',
  warning: 'bg-warning/10 text-warning',
  destructive: 'bg-destructive/10 text-destructive',
  neutral: 'bg-stone text-graphite',
}

const ACTION_META: Record<string, ActionMeta> = {
  // Members
  MEMBER_INVITE: { label: 'Member invited', tone: 'neutral' },
  MEMBER_INVITE_RESEND: { label: 'Invite resent', tone: 'neutral' },
  MEMBER_INVITE_REVOKE: { label: 'Invite revoked', tone: 'destructive' },
  MEMBER_INVITE_ACCEPT: { label: 'Invite accepted', tone: 'success' },
  MEMBER_ROLE_CHANGE: { label: 'Role changed', tone: 'neutral' },
  MEMBER_DEPT_CHANGE: { label: 'Dept. changed', tone: 'neutral' },
  MEMBER_STATUS_CHANGE: { label: 'Status changed', tone: 'neutral' },
  // Catalogs — clients
  CLIENT_CREATE: { label: 'Client added', tone: 'success' },
  CLIENT_EDIT: { label: 'Client edited', tone: 'neutral' },
  CLIENT_ARCHIVE: { label: 'Client archived', tone: 'destructive' },
  CLIENT_SUSPEND: { label: 'Client suspended', tone: 'warning' },
  // Catalogs — projects
  PROJECT_CREATE: { label: 'Project added', tone: 'success' },
  PROJECT_EDIT: { label: 'Project edited', tone: 'neutral' },
  PROJECT_ARCHIVE: { label: 'Project archived', tone: 'destructive' },
  // Catalogs — tags
  TAG_CREATE: { label: 'Tag added', tone: 'success' },
  TAG_EDIT: { label: 'Tag edited', tone: 'neutral' },
  TAG_ARCHIVE: { label: 'Tag archived', tone: 'destructive' },
  // Catalogs — departments
  DEPT_CREATE: { label: 'Dept. added', tone: 'success' },
  DEPT_EDIT: { label: 'Dept. edited', tone: 'neutral' },
  DEPT_DELETE: { label: 'Dept. deleted', tone: 'destructive' },
  // Catalogs — roles & cohorts
  ROLE_CREATE: { label: 'Role created', tone: 'success' },
  COHORT_CREATE: { label: 'Cohort added', tone: 'success' },
  COHORT_EDIT: { label: 'Cohort edited', tone: 'neutral' },
  COHORT_DELETE: { label: 'Cohort deleted', tone: 'destructive' },
  // Time entries
  ENTRY_CREATE: { label: 'Entry created', tone: 'success' },
  ENTRY_EDIT: { label: 'Entry edited', tone: 'neutral' },
  ENTRY_DELETE: { label: 'Entry deleted', tone: 'destructive' },
  // Workspace & Sheets
  WORKSPACE_UPDATE: { label: 'Workspace updated', tone: 'neutral' },
  LOCATION_DATA_PURGE: {
    label: 'Location history erased',
    tone: 'destructive',
  },
  GSHEET_URL_UPDATE: { label: 'Sheet URL changed', tone: 'neutral' },
  GSHEET_SYNC: { label: 'Sheet synced', tone: 'neutral' },
  GSHEET_IMPORT: { label: 'Catalogs imported', tone: 'neutral' },
  // Exports
  EXPORT_MEMBERS: { label: 'Members exported', tone: 'neutral' },
  EXPORT_ANALYTICS: { label: 'Analytics exported', tone: 'neutral' },
  // Automated emails
  DAILY_REPORT_EMAIL: { label: 'Daily report emailed', tone: 'neutral' },
  DAILY_REPORT_EMAIL_FAILED: {
    label: 'Daily report email failed',
    tone: 'destructive',
  },
  // Attendance
  DAY_LEAVE_DECLARED: { label: 'Leave declared', tone: 'neutral' },
  DAY_LEAVE_WITHDRAWN: { label: 'Leave withdrawn', tone: 'neutral' },
  // Security
  API_KEY_AUTH_FAILURE: { label: 'API key rejected', tone: 'destructive' },
  API_KEY_REVOKE: { label: 'API key revoked', tone: 'destructive' },
  DEVELOPER_ACCOUNT_REVOKE: {
    label: 'Developer account revoked',
    tone: 'destructive',
  },
  SUSPICIOUS_LOGIN_ALERT: { label: 'Suspicious sign-in', tone: 'warning' },
}

const TARGET_LABELS: Record<string, string> = {
  workspace: 'Workspace',
  member: 'Member',
  invite: 'Invite',
  time_entry: 'Time entry',
  client: 'Client',
  project: 'Project',
  tag: 'Tag',
  department: 'Department',
  role: 'Role',
  cohort: 'Cohort',
  mailbox: 'Mailbox',
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function relativeTime(value: Date | string): string {
  const ms = Date.now() - new Date(value).getTime()
  const s = Math.floor(ms / 1000)
  if (s < 60) return 'just now'
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h ago`
  const d = Math.floor(h / 24)
  if (d < 30) return `${d}d ago`
  return new Date(value).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

function absoluteTime(value: Date | string): string {
  return new Date(value).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function ActionBadge({ action }: { action: string }) {
  const meta: ActionMeta = ACTION_META[action] ?? {
    label: action.replace(/_/g, ' '),
    tone: 'neutral',
  }
  return (
    <span
      className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONE_CLASSES[meta.tone]}`}
    >
      {meta.label}
    </span>
  )
}

// ─── Main screen ──────────────────────────────────────────────────────────────

export function AuditLogsScreen({
  result,
  filters,
}: {
  result: GetAuditLogsResult
  filters: AuditLogsFilters & { page?: number }
}) {
  const navigate = useNavigate()
  const currentPage = filters.page ?? 0
  const hasFilters = !!(
    filters.action ||
    filters.actorEmail ||
    filters.fromDate ||
    filters.toDate
  )

  function applyFilters(next: AuditLogsFilters) {
    void navigate({
      to: '/app/audit-logs',
      search: { ...next, page: undefined },
    })
  }

  function goToPage(page: number) {
    void navigate({
      to: '/app/audit-logs',
      search: { ...filters, page: page === 0 ? undefined : page },
    })
  }

  return (
    <Page title="Audit Log" eyebrow="Owner / Admin">
      <div className="flex flex-col gap-5">
        {/* Stats strip */}
        <div className="flex flex-wrap items-center gap-4 rounded-xl border border-stone bg-eggshell px-5 py-3 text-sm">
          <div className="flex items-center gap-2">
            <ClipboardList className="size-4 text-primary" />
            <span className="font-semibold text-foreground">
              {result.totalCount}
            </span>
            <span className="text-smoke">
              {hasFilters ? 'matching events' : 'total events'}
            </span>
          </div>
          {result.totalPages > 1 && (
            <span className="text-smoke">
              Page {currentPage + 1} of {result.totalPages}
            </span>
          )}
        </div>

        <AuditLogsFilterBar filters={filters} onChange={applyFilters} />

        {/* Table */}
        <div className="overflow-x-auto rounded-xl border border-stone">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-stone bg-warm-taupe text-left text-xs font-semibold uppercase tracking-wide text-smoke">
                <th className="px-4 py-3 whitespace-nowrap">Time</th>
                <th className="px-4 py-3 whitespace-nowrap">Event</th>
                <th className="px-4 py-3 whitespace-nowrap">Who</th>
                <th className="px-4 py-3 whitespace-nowrap">Target</th>
                <th className="px-4 py-3">Details</th>
              </tr>
            </thead>
            <tbody>
              {result.logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-16 text-center">
                    <div className="flex flex-col items-center gap-2 text-smoke">
                      <ClipboardList className="size-8 opacity-30" />
                      <p className="font-medium">No events found</p>
                      {hasFilters && (
                        <p className="text-xs">
                          Try adjusting or clearing the filters above.
                        </p>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                result.logs.map((log) => (
                  <tr
                    key={log.id}
                    className="border-b border-stone last:border-0 hover:bg-warm-taupe transition-colors"
                  >
                    {/* Time */}
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className="cursor-default text-xs font-medium text-foreground"
                        title={absoluteTime(log.createdAt)}
                      >
                        {relativeTime(log.createdAt)}
                      </span>
                      <p className="text-[11px] text-smoke">
                        {absoluteTime(log.createdAt)}
                      </p>
                    </td>

                    {/* Event */}
                    <td className="px-4 py-3 whitespace-nowrap">
                      <ActionBadge action={log.action} />
                    </td>

                    {/* Who */}
                    <td className="px-4 py-3 whitespace-nowrap">
                      {log.actorEmail ? (
                        <span className="font-medium text-foreground">
                          {log.actorEmail}
                        </span>
                      ) : (
                        <span className="text-smoke">System</span>
                      )}
                    </td>

                    {/* Target */}
                    <td className="px-4 py-3 whitespace-nowrap text-sm text-smoke">
                      {log.targetType ? (
                        <span className="inline-flex items-center gap-1">
                          <span className="text-xs font-medium text-foreground">
                            {TARGET_LABELS[log.targetType] ?? log.targetType}
                          </span>
                          {log.targetId && (
                            <code className="rounded bg-warm-taupe px-1 py-0.5 font-mono text-[10px] text-smoke">
                              {log.targetId.slice(-6)}
                            </code>
                          )}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>

                    {/* Details */}
                    <td
                      className="max-w-[260px] truncate px-4 py-3 text-smoke"
                      title={log.details ?? undefined}
                    >
                      {log.details ?? '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {result.totalPages > 1 && (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-sm text-smoke">
              Showing {currentPage * 25 + 1}–
              {Math.min((currentPage + 1) * 25, result.totalCount)} of{' '}
              {result.totalCount} events
            </span>
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                disabled={currentPage === 0}
                onClick={() => goToPage(0)}
                className="rounded-xl border border-stone px-3 py-1.5 text-sm text-smoke hover:bg-accent hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
              >
                First
              </button>
              <button
                type="button"
                disabled={currentPage === 0}
                onClick={() => goToPage(currentPage - 1)}
                className="rounded-xl border border-stone px-3 py-1.5 text-sm text-smoke hover:bg-accent hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
              >
                Previous
              </button>
              <span className="px-3 text-sm font-medium text-foreground">
                {currentPage + 1} / {result.totalPages}
              </span>
              <button
                type="button"
                disabled={currentPage >= result.totalPages - 1}
                onClick={() => goToPage(currentPage + 1)}
                className="rounded-xl border border-stone px-3 py-1.5 text-sm text-smoke hover:bg-accent hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
              >
                Next
              </button>
              <button
                type="button"
                disabled={currentPage >= result.totalPages - 1}
                onClick={() => goToPage(result.totalPages - 1)}
                className="rounded-xl border border-stone px-3 py-1.5 text-sm text-smoke hover:bg-accent hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
              >
                Last
              </button>
            </div>
          </div>
        )}
      </div>
    </Page>
  )
}
