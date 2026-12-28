import { useCallback, useState } from 'react'
import { ArrowLeft, CalendarDays, PanelRightOpen, Timer, X } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useRouter } from '@tanstack/react-router'
import type { DepartmentMemberDetail } from '#/lib/server/tracker/department-dashboard.server'
import { toast } from '#/lib/toast'
import { formatDuration } from '#/lib/time-tracker/store'
import { trackerKeys } from '#/lib/time-tracker/query-keys'
import type { TrackerState } from '#/lib/time-tracker/types'
import { useMemberEntryEditor } from '#/components/time-tracker/shared/useMemberEntryEditor'
import { ConfirmDialog } from '#/components/ui/confirm-dialog'
import { EditEntryDrawer } from '../../dashboard/EditEntryDrawer'
import { MemberExportButton } from '../../shared/MemberExportDialog'
import { AnalyticsDateRange } from '../AnalyticsDateRange'
import { AnalyticsEntriesTable } from '../AnalyticsEntriesTable'
import { DepartmentMemberActivitySheet } from '#/components/time-tracker/shared/DepartmentMemberActivitySheet'

export function DepartmentMemberDetailScreen({
  detail,
  state,
  canEditEntries,
  onBack,
  onViewCalendar,
  onChangeRange,
  onClearRange,
  onChangePage,
}: {
  detail: DepartmentMemberDetail
  state: TrackerState
  canEditEntries: boolean
  onBack: () => void
  onViewCalendar: () => void
  onChangeRange: (
    startDate: string | undefined,
    endDate: string | undefined,
  ) => void
  onClearRange: () => void
  onChangePage: (page: number) => void
}) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const [activitySheetOpen, setActivitySheetOpen] = useState(false)
  const refreshAnalyticsData = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: trackerKeys.departmentMemberDetails,
      }),
      queryClient.invalidateQueries({
        queryKey: trackerKeys.departmentDashboards,
      }),
    ])
    await router.invalidate()
  }, [queryClient, router])

  const {
    editingEntry,
    editingDraft,
    savePending,
    deletePending,
    deleteTarget,
    tableData,
    setEditingDraft,
    openEdit,
    closeEdit,
    openDelete,
    openBulkDelete,
    closeDelete,
    saveEdit,
    deleteEntry,
    bulkDeleteEntries,
    deleteDescription,
    bulkDeleteCount,
  } = useMemberEntryEditor({
    detail,
    state,
    refresh: refreshAnalyticsData,
    onUpdated: () => toast.success('Entry updated'),
  })

  return (
    <div className="space-y-6">
      <MemberDetailHeader
        detail={detail}
        onBack={onBack}
        onViewCalendar={onViewCalendar}
      />

      <MemberSummaryCards summary={detail.summary} />

      <MemberFilterBar
        detail={detail}
        onChangeRange={onChangeRange}
        onClearRange={onClearRange}
      />

      <div className="grid min-w-0 gap-3">
        <CurrentActivityPanel
          activity={detail.activity}
          onOpen={() => setActivitySheetOpen(true)}
        />

        <AnalyticsEntriesTable
          entries={tableData.entries}
          entriesTotal={tableData.total}
          page={detail.page}
          onPageChange={onChangePage}
          timezone={detail.timezone}
          onEditEntry={canEditEntries ? openEdit : undefined}
          onDeleteEntry={
            canEditEntries ? (entry) => openDelete(entry) : undefined
          }
          onBulkDeleteEntries={
            canEditEntries ? (entries) => openBulkDelete(entries) : undefined
          }
        />
      </div>

      <DepartmentMemberActivitySheet
        memberId={activitySheetOpen ? detail.activity.member.id : null}
        onClose={() => setActivitySheetOpen(false)}
      />

      <EditEntryDrawer
        open={!!editingEntry}
        onOpenChange={(open) => {
          if (!open) closeEdit()
        }}
        entry={editingEntry}
        editingDraft={editingDraft}
        setEditingDraft={setEditingDraft}
        clients={state.clients}
        projects={state.projects}
        projectTasks={state.projectTasks}
        tags={state.tags}
        canManageCatalog={false}
        pending={savePending}
        onSave={saveEdit}
        onCancel={() => closeEdit()}
      />

      <DeleteEntryConfirmDialog
        open={!!deleteTarget}
        title="Delete task"
        description={`Delete "${deleteDescription}"? This permanently removes the time entry and updates this member's analytics.`}
        pending={deletePending}
        onClose={closeDelete}
        onConfirm={() => {
          void deleteEntry()
        }}
      />

      <DeleteEntryConfirmDialog
        open={bulkDeleteCount > 0}
        title="Delete selected tasks"
        description={`Delete ${bulkDeleteCount} selected time ${
          bulkDeleteCount === 1 ? 'entry' : 'entries'
        }? This permanently removes them and updates this member's analytics.`}
        pending={deletePending}
        onClose={closeDelete}
        onConfirm={() => {
          void bulkDeleteEntries()
        }}
      />
    </div>
  )
}

function MemberFilterBar({
  detail,
  onChangeRange,
  onClearRange,
}: {
  detail: DepartmentMemberDetail
  onChangeRange: (
    startDate: string | undefined,
    endDate: string | undefined,
  ) => void
  onClearRange: () => void
}) {
  const hasRange = detail.startDate && detail.endDate

  function applyDefaultRange() {
    const end = new Date()
    const start = new Date(end)
    start.setDate(end.getDate() - 29)
    const toKey = (d: Date) => d.toISOString().slice(0, 10)
    onChangeRange(toKey(start), toKey(end))
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {hasRange ? (
        <>
          <AnalyticsDateRange
            range={{ startDate: detail.startDate!, endDate: detail.endDate! }}
            onChangeRange={(range) =>
              onChangeRange(range.startDate, range.endDate)
            }
          />
          <button
            type="button"
            onClick={onClearRange}
            className="inline-flex h-control items-center gap-1.5 rounded-full border border-stone bg-eggshell px-2.5 text-xs font-semibold text-smoke transition-colors hover:bg-accent hover:text-foreground"
          >
            <X className="size-3.5" />
            Clear filter
          </button>
        </>
      ) : (
        <>
          <span className="text-xs font-semibold text-smoke">
            Showing all records
          </span>
          <button
            type="button"
            onClick={applyDefaultRange}
            className="inline-flex h-control items-center gap-1.5 rounded-full border border-stone bg-eggshell px-3 text-xs font-semibold text-foreground transition-colors hover:bg-accent"
          >
            <CalendarDays className="size-3.5" />
            Filter by date
          </button>
        </>
      )}
    </div>
  )
}

function MemberDetailHeader({
  detail,
  onBack,
  onViewCalendar,
}: {
  detail: DepartmentMemberDetail
  onBack: () => void
  onViewCalendar: () => void
}) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <button
          type="button"
          onClick={onBack}
          className="mb-3 inline-flex h-control items-center gap-2 rounded-full border border-stone bg-eggshell px-3 text-sm font-semibold text-foreground transition-colors hover:bg-accent"
        >
          <ArrowLeft className="size-4" />
          Back
        </button>
        <p
          className="m-0 text-sm font-semibold"
          style={{
            color: detail.activity.member.departmentColor ?? undefined,
          }}
        >
          Member Analytics
        </p>
        <h1 className="m-0 font-display text-heading-sm mt-1 truncate text-foreground">
          {detail.activity.member.name}
        </h1>
        <p className="m-0 mt-1 truncate text-sm text-smoke">
          {detail.activity.member.email}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <MemberExportButton
          memberId={detail.activity.member.id}
          memberName={detail.activity.member.name}
          defaultStartDate={detail.startDate ?? undefined}
          defaultEndDate={detail.endDate ?? undefined}
        />
        <button
          type="button"
          onClick={onViewCalendar}
          className="inline-flex h-control items-center gap-1.5 rounded-full border border-stone bg-eggshell px-3 text-sm font-semibold text-foreground transition-colors hover:bg-accent"
        >
          <CalendarDays className="size-4" />
          Calendar
        </button>
      </div>
    </div>
  )
}

function DeleteEntryConfirmDialog({
  open,
  title,
  description,
  pending,
  onClose,
  onConfirm,
}: {
  open: boolean
  title: string
  description: string
  pending: boolean
  onClose: () => void
  onConfirm: () => void
}) {
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose()
      }}
      title={title}
      description={description}
      confirmLabel="Delete"
      variant="destructive"
      pending={pending}
      onConfirm={onConfirm}
    />
  )
}

function CurrentActivityPanel({
  activity,
  onOpen,
}: {
  activity: DepartmentMemberDetail['activity']
  onOpen: () => void
}) {
  const activeLabel = activity.activeEntry
    ? `Working now: ${
        activity.activeEntry.taskName ?? activity.activeEntry.description
      }`
    : 'Open as a sheet without changing the entries table'

  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-xl border border-stone bg-eggshell px-3 py-2 shadow-[var(--shadow-whisper)] sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-center gap-2">
        <Timer className="size-4 shrink-0 text-primary" />
        <div className="min-w-0">
          <p className="m-0 truncate text-sm font-bold text-foreground">
            Current Activity
          </p>
          <p className="m-0 truncate text-xs text-smoke">{activeLabel}</p>
        </div>
      </div>
      <button
        type="button"
        onClick={onOpen}
        className="inline-flex h-control shrink-0 items-center justify-center gap-1.5 rounded-full border border-stone bg-eggshell px-2.5 text-xs font-semibold text-foreground transition-colors hover:bg-accent sm:w-auto"
      >
        <PanelRightOpen className="size-3.5" />
        Open
      </button>
    </div>
  )
}

function MemberSummaryCards({
  summary,
}: {
  summary: DepartmentMemberDetail['summary']
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <MemberTimeSummary
        label="Tracked hours"
        value={formatDuration(summary.totalSeconds)}
        helper="Sum of all entries"
      />
      <MemberTimeSummary
        label="Actual hours"
        value={formatDuration(summary.actualSeconds)}
        helper="Overlap counted once"
      />
      <MemberTimeSummary
        label="Overlap"
        value={formatDuration(summary.overlapSeconds)}
        helper={
          summary.overlapSeconds > 0
            ? 'Concurrent entries'
            : 'No overlapping time'
        }
      />
    </div>
  )
}

function MemberTimeSummary({
  label,
  value,
  helper,
}: {
  label: string
  value: string
  helper: string
}) {
  return (
    <section className="rounded-xl border border-stone bg-eggshell p-4 shadow-[var(--shadow-whisper)]">
      <p className="m-0 text-xs font-bold uppercase tracking-wide text-smoke">
        {label}
      </p>
      <p className="m-0 mt-1 font-mono text-xl font-black text-foreground">
        {value}
      </p>
      <p className="m-0 mt-1 text-xs text-smoke">{helper}</p>
    </section>
  )
}
