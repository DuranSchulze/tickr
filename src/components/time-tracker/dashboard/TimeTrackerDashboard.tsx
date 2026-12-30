import { parseLocalDateKey } from '#/lib/time-tracker/dates'
import { WeeklyReportEmailsButton } from '#/components/time-tracker/shared/WeeklyReportEmailsButton'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { Play, Square, X } from 'lucide-react'
import {
  formatDuration,
  getEntrySeconds,
  entryOverlapsRange,
} from '#/lib/time-tracker/store'
import { useTimeFormat } from '#/lib/time-tracker/useTimeFormat'
import {
  computeBillableRate,
  normalizeCurrency,
} from '#/lib/time-tracker/billing'
import type { TimeEntry, TrackerState } from '#/lib/time-tracker/types'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '#/components/ui/dialog'
import { DashboardHeader } from './DashboardHeader'
import { LocationBadge } from '#/components/time-tracker/LocationBadge'
import { SyncStatusPill } from '#/components/time-tracker/offline/SyncStatusPill'
import { InputSection } from './InputSection'
import { AllEntriesSection } from './AllEntriesSection'
import type { EntriesDateRange } from './EntriesDateRangeFilter'
import { EditEntryDrawer } from './EditEntryDrawer'
import { SubsecondStopDialog } from './SubsecondStopDialog'
import { useTrackerMutations } from './hooks/useTrackerMutations'
import { useEntriesFilterSort } from './hooks/useEntriesFilterSort'
import { mergeEntriesPage } from './entries-merge'
import { useDraftAndEdit } from './hooks/useDraftAndEdit'
import { useTimerCore } from './hooks/useTimerCore'
import { useRemoteTaskDataSync } from './hooks/useRemoteTaskDataSync'
import { useTimerKeyboard } from './hooks/useTimerKeyboard'
import { useNetworkStatus } from '#/lib/time-tracker/useNetworkStatus'
import { getPaginatedEntriesFn } from '#/lib/server/tracker'
import { BRAND } from '#/lib/brand'
import { MemberExportButton } from '#/components/time-tracker/shared/MemberExportDialog'
import { FeedbackFloatingPanel } from './FeedbackForm'
import { RunningTimer } from './RunningTimer'
import { subscribeToTaskSyncCompleted } from '#/lib/time-tracker/task-sync'

// Rows requested per page from getPaginatedEntriesFn (server clamps to 100).
const ALL_ENTRIES_PAGE_SIZE = 50

export function TimeTrackerDashboard({
  state,
  focusTimer = false,
  canManageCatalog = false,
}: {
  state: TrackerState
  /** Deep link from reminder emails — scroll to and focus the timer input. */
  focusTimer?: boolean
  canManageCatalog?: boolean
}) {
  const mutations = useTrackerMutations(
    state.workspace.id,
    state.workspace.locationTrackingEnabled,
  )
  const { isOnline } = useNetworkStatus()
  const { formatTime } = useTimeFormat()

  useEffect(() => {
    if (!focusTimer) return
    const section = document.getElementById('timer-input-section')
    if (!section) return
    section.scrollIntoView({ behavior: 'smooth', block: 'center' })
    if (window.matchMedia('(min-width: 640px)').matches) {
      const input = section.querySelector<HTMLInputElement>('input')
      const timeoutId = window.setTimeout(() => {
        input?.focus({ preventScroll: true })
      }, 400)
      return () => window.clearTimeout(timeoutId)
    }
  }, [focusTimer])

  // ── "All entries" paginated state ────────────────────────────────────────────
  // Declared before useDraftAndEdit so edits in the "all" view can resolve
  // entries that fall outside state.entries' 90-day window, and so mutations can
  // refresh this locally-held list (router.invalidate only refreshes state).
  const [allEntries, setAllEntries] = useState<TimeEntry[]>([])
  const [allEntriesCursor, setAllEntriesCursor] = useState<string | null>(null)
  const [allEntriesLoading, setAllEntriesLoading] = useState(false)
  const [allEntriesHasMore, setAllEntriesHasMore] = useState(false)
  const [entriesDateRange, setEntriesDateRange] =
    useState<EntriesDateRange | null>(null)
  const allEntriesInitialized = useRef(false)
  const allEntriesRequestId = useRef(0)
  const allEntriesRefreshId = useRef(0)

  const loadAllEntries = useCallback(
    async (
      reset = false,
      range: EntriesDateRange | null = entriesDateRange,
    ) => {
      if (allEntriesLoading && !reset) return
      const requestId = ++allEntriesRequestId.current
      setAllEntriesLoading(true)
      try {
        const cursor = reset ? undefined : (allEntriesCursor ?? undefined)
        const result = await getPaginatedEntriesFn({
          data: {
            cursor,
            limit: ALL_ENTRIES_PAGE_SIZE,
            startDate: range?.startDate,
            endDate: range?.endDate,
          },
        })
        if (requestId !== allEntriesRequestId.current) return
        if (reset) {
          setAllEntries(result.entries)
        } else {
          setAllEntries((prev) => [...prev, ...result.entries])
        }
        setAllEntriesCursor(result.nextCursor)
        setAllEntriesHasMore(result.nextCursor !== null)
      } catch {
        // silently fail — user can retry via "Load more"
      } finally {
        if (requestId === allEntriesRequestId.current) {
          setAllEntriesLoading(false)
        }
      }
    },
    [allEntriesLoading, allEntriesCursor, entriesDateRange],
  )

  // After a mutation or a cross-tab change, refresh the "all" view's
  // locally-paginated list (it isn't backed by the route loader, so
  // router.invalidate alone leaves it stale).
  const refreshAllEntries = useCallback(() => {
    if (!allEntriesInitialized.current) return
    const loadGeneration = allEntriesRequestId.current
    const refreshId = ++allEntriesRefreshId.current

    void (async () => {
      try {
        const result = await getPaginatedEntriesFn({
          data: {
            limit: ALL_ENTRIES_PAGE_SIZE,
            startDate: entriesDateRange?.startDate,
            endDate: entriesDateRange?.endDate,
          },
        })
        // A reset (date range change) or a newer refresh superseded this one.
        if (
          refreshId !== allEntriesRefreshId.current ||
          loadGeneration !== allEntriesRequestId.current
        ) {
          return
        }
        setAllEntries((prev) => mergeEntriesPage(prev, result.entries))
      } catch {
        // Keep the rows already loaded; the next sync or mutation retries.
      }
    })()
  }, [entriesDateRange])

  useEffect(
    () =>
      subscribeToTaskSyncCompleted((event) => {
        if (
          event.workspaceId === state.workspace.id &&
          allEntriesInitialized.current
        ) {
          refreshAllEntries()
        }
      }),
    [refreshAllEntries, state.workspace.id],
  )

  // Independent refresh leg for the locally-paginated list: reacts to the
  // cross-tab broadcast directly instead of relying solely on the coordinator's
  // completion notification, so a failed coordinator refresh can no longer
  // leave stale rows (e.g. an entry still "running" after another tab stopped
  // it) next to fresh route-loader state.
  useRemoteTaskDataSync(state.workspace.id, refreshAllEntries)

  const patchAllEntries = useCallback((updated: TimeEntry) => {
    setAllEntries((prev) =>
      prev.map((entry) => (entry.id === updated.id ? updated : entry)),
    )
  }, [])

  // Delete/duplicate go straight through mutations (they don't read entry
  // state), then patch the "all" list and refresh it on success.
  const handleDeleteEntry = useCallback(
    (id: string) =>
      mutations.deleteEntry(id, {
        onSuccess: () => {
          setAllEntries((prev) => prev.filter((entry) => entry.id !== id))
          refreshAllEntries()
        },
      }),
    [mutations, refreshAllEntries],
  )
  const handleDuplicateEntry = useCallback(
    (id: string) =>
      mutations.duplicateEntry(id, {
        onSuccess: (duplicated) => {
          // The refresh only refetches page one. A copy of an older entry
          // lives on a deeper page, so add it here.
          setAllEntries((prev) => mergeEntriesPage(prev, [duplicated]))
          refreshAllEntries()
        },
      }),
    [mutations, refreshAllEntries],
  )

  // Entries to resolve edits against: state.entries (last 90 days) plus the
  // paginated "all" list, which can include older entries. state.entries wins
  // on conflict since it's refreshed by the route loader.
  const lookupEntries = useMemo(() => {
    if (allEntries.length === 0) return state.entries
    const byId = new Map<string, TimeEntry>()
    for (const e of allEntries) byId.set(e.id, e)
    for (const e of state.entries) byId.set(e.id, e)
    return Array.from(byId.values())
  }, [state.entries, allEntries])

  const {
    timerDescription,
    timerClientId,
    timerProjectId,
    timerTaskId,
    timerTagIds,
    timerBillable,
    timerOvertime25,
    activeEntry,
    stopBlocked,
    optimisticStoppedEntries,
    subsecondStopRequestedAt,
    upsertOptimisticStoppedEntry,
    isTimerStarting,
    isTimerStopping,
    descriptionSuggestions,
    changeTimerDescription,
    applyDescriptionSuggestion,
    changeTimerClient,
    changeTimerProject,
    changeTimerTask,
    changeTimerTagIds,
    changeTimerBillable,
    changeTimerOvertime25,
    applyPreset,
    startTimer,
    stopTimer,
    discardTimer,
    keepSubsecondEntry,
    discardSubsecondEntry,
    cancelSubsecondStop,
    resumeEntry,
    flushDescriptionSave,
    persistActiveTimerStartedAt,
  } = useTimerCore({ state, mutations, isOnline, onMutated: refreshAllEntries })

  const {
    draft,
    setDraft,
    editingId,
    setEditingId,
    mobileTimerOpen,
    setMobileTimerOpen,
    editingDraft,
    setEditingDraft,
    editingEntry,
    addManualEntry,
    startEdit,
    saveEdit,
    handleInlineUpdate,
  } = useDraftAndEdit({
    state,
    mutations,
    lookupEntries,
    onMutated: refreshAllEntries,
    onEntryPatched: patchAllEntries,
    isOnline,
    onOfflineCreate: upsertOptimisticStoppedEntry,
  })

  // The timer's own values win over the running entry's row, and are what Stop
  // saves. Toggles on that row therefore have to change the timer itself.
  function handleRowUpdate(
    ...[entryId, patch]: Parameters<typeof handleInlineUpdate>
  ) {
    if (entryId === activeEntry?.id) {
      if (patch.billable !== undefined) {
        changeTimerBillable(patch.billable)
        return
      }
      if (patch.overtime25 !== undefined) {
        changeTimerOvertime25(patch.overtime25)
        return
      }
    }
    handleInlineUpdate(entryId, patch)
  }

  useTimerKeyboard({
    activeEntry,
    stopBlocked,
    startTimer,
    stopTimer,
    discardTimer,
  })

  const currentUser = state.members.find(
    (member) => member.id === state.currentMemberId,
  )!

  useEffect(() => {
    if (!allEntriesInitialized.current) {
      allEntriesInitialized.current = true
      void loadAllEntries(true)
    }
  }, [loadAllEntries])

  // Update the browser tab title and emit state to the Chrome extension side panel.
  // Owns its own interval so the dashboard doesn't re-render every second.
  // The entry is read through a ref so the interval survives dashboard
  // re-renders (activeEntry gets a fresh identity on each one) and is only
  // re-created when the timer actually starts or stops.
  const activeEntryRef = useRef(activeEntry)
  useLayoutEffect(() => {
    activeEntryRef.current = activeEntry
  })
  const activeEntryId = activeEntry?.id
  useEffect(() => {
    function update() {
      const entry = activeEntryRef.current
      const elapsedSeconds = entry ? getEntrySeconds(entry, Date.now()) : 0

      if (entry) {
        const elapsed = formatDuration(elapsedSeconds)
        const desc = entry.description.trim() || 'Timer running'
        document.title = `${elapsed} · ${desc} — ${BRAND.name}`
      } else {
        const now = new Date()
        const timeString = now.toLocaleTimeString('en-US', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
        })
        document.title = `${timeString} — ${BRAND.name}`
      }

      if (typeof window !== 'undefined' && window.parent !== window) {
        window.parent.postMessage(
          {
            type: 'TRACKLY_TIMER_STATE',
            running: !!entry,
            elapsedSeconds,
          },
          '*',
        )
      }
    }

    update()
    const id = setInterval(update, 1000)
    return () => clearInterval(id)
  }, [activeEntryId])

  const pendingEntryIds = useMemo(
    () => new Set(optimisticStoppedEntries.map((e) => e.id)),
    [optimisticStoppedEntries],
  )

  const pendingInRange = useMemo(() => {
    if (!entriesDateRange) return optimisticStoppedEntries
    const start = parseLocalDateKey(entriesDateRange.startDate)
    const end = parseLocalDateKey(entriesDateRange.endDate)
    end.setDate(end.getDate() + 1)
    return optimisticStoppedEntries.filter((e) =>
      entryOverlapsRange(e, start, end),
    )
  }, [entriesDateRange, optimisticStoppedEntries])

  const visibleEntriesSource = useMemo(() => {
    const byId = new Map(allEntries.map((entry) => [entry.id, entry]))
    for (const entry of pendingInRange) byId.set(entry.id, entry)
    if (
      activeEntry &&
      (!entriesDateRange ||
        entryOverlapsRange(
          activeEntry,
          parseLocalDateKey(entriesDateRange.startDate),
          new Date(
            parseLocalDateKey(entriesDateRange.endDate).getTime() +
              24 * 60 * 60 * 1000,
          ),
        ))
    ) {
      byId.set(activeEntry.id, activeEntry)
    }
    return Array.from(byId.values())
  }, [activeEntry, allEntries, entriesDateRange, pendingInRange])

  const {
    filteredEntries,
    activeFilterCount,
    clearFilters,
    controls: filterControls,
  } = useEntriesFilterSort(visibleEntriesSource)

  const currency = normalizeCurrency(state.workspace.billableCurrency)
  const defaultRate = state.workspace.defaultBillableRate
  const rateLookup = useMemo(() => {
    const byMember = new Map(
      state.members.map((m) => [m.id, m.billableRate ?? null]),
    )
    const projectClient = new Map(
      state.projects.map((project) => [project.id, project.clientId]),
    )
    const clientDefaultRate = new Map(
      state.clients.map((client) => [client.id, client.defaultBillableRate]),
    )
    return (memberId: string, projectId?: string, dateIso?: string) => {
      const memberRate = byMember.get(memberId) ?? null
      const clientId = projectId ? projectClient.get(projectId) : null
      const dateKey = dateIso ? dateIso.slice(0, 10) : null
      const clientRate =
        clientId && dateKey
          ? (state.memberClientBillableRates
              .filter(
                (rate) =>
                  rate.workspaceMemberId === memberId &&
                  rate.clientId === clientId &&
                  rate.effectiveFrom <= dateKey &&
                  (rate.effectiveTo == null || rate.effectiveTo >= dateKey),
              )
              .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0]
              ?.billableRate ?? null)
          : null
      return computeBillableRate({
        memberClientRate: clientRate,
        clientDefaultRate: clientId
          ? (clientDefaultRate.get(clientId) ?? null)
          : null,
        memberRate,
        workspaceDefaultRate: defaultRate,
      })
    }
  }, [
    defaultRate,
    state.clients,
    state.memberClientBillableRates,
    state.members,
    state.projects,
  ])

  const summaryEntries = useMemo(() => {
    const byId = new Map(state.entries.map((entry) => [entry.id, entry]))
    for (const entry of optimisticStoppedEntries) byId.set(entry.id, entry)
    return Array.from(byId.values())
  }, [optimisticStoppedEntries, state.entries])

  const combinedActiveFilterCount =
    activeFilterCount + (entriesDateRange ? 1 : 0)

  function handleClearFilters() {
    clearFilters()
    if (entriesDateRange) {
      setEntriesDateRange(null)
      void loadAllEntries(true, null)
    }
  }

  function handleDateRangeChange(range: EntriesDateRange | null) {
    setEntriesDateRange(range)
    void loadAllEntries(true, range)
  }

  const handleCreateTask = useCallback(
    (projectId: string, name: string) => mutations.createTask(projectId, name),
    [mutations.createTask],
  )
  const handleDeleteTask = useCallback(
    (id: string) => mutations.deleteTask(id).then(() => undefined as void),
    [mutations.deleteTask],
  )

  const inputSectionProps = useMemo(
    () => ({
      workspaceId: state.workspace.id,
      clients: state.clients,
      projects: state.projects,
      tags: state.tags,
      description: timerDescription,
      onDescriptionChange: changeTimerDescription,
      onDescriptionBlur: flushDescriptionSave,
      descriptionSuggestions,
      onApplySuggestion: applyDescriptionSuggestion,
      clientId: timerClientId,
      onClientIdChange: changeTimerClient,
      projectId: timerProjectId,
      onProjectIdChange: changeTimerProject,
      taskId: timerTaskId,
      onTaskIdChange: changeTimerTask,
      projectTasks: state.projectTasks,
      tagIds: timerTagIds,
      onTagIdsChange: changeTimerTagIds,
      billable: timerBillable,
      onBillableChange: changeTimerBillable,
      overtime25: timerOvertime25,
      onOvertime25Change: changeTimerOvertime25,
      activeEntry,
      onApplyPreset: applyPreset,
      onStart: startTimer,
      onStop: stopTimer,
      onDiscard: discardTimer,
      onUpdateStartedAt: persistActiveTimerStartedAt,
      locationStatus: mutations.timerLocationStatus,
      draft,
      setDraft,
      onAddManual: addManualEntry,
      onCreateTask: handleCreateTask,
      onDeleteTask: handleDeleteTask,
      onCreateTag: mutations.createTag,
      canManageCatalog,
      pending: mutations.pending,
      startPending: isTimerStarting,
      stopPending: isTimerStopping,
      formatTime,
    }),
    [
      state.workspace.id,
      state.clients,
      state.projects,
      state.tags,
      timerDescription,
      changeTimerDescription,
      flushDescriptionSave,
      descriptionSuggestions,
      applyDescriptionSuggestion,
      timerClientId,
      changeTimerClient,
      timerProjectId,
      changeTimerProject,
      timerTaskId,
      changeTimerTask,
      state.projectTasks,
      timerTagIds,
      changeTimerTagIds,
      timerBillable,
      changeTimerBillable,
      timerOvertime25,
      changeTimerOvertime25,
      activeEntry,
      applyPreset,
      startTimer,
      stopTimer,
      discardTimer,
      persistActiveTimerStartedAt,
      mutations.timerLocationStatus,
      draft,
      setDraft,
      addManualEntry,
      handleCreateTask,
      handleDeleteTask,
      mutations.createTag,
      canManageCatalog,
      mutations.pending,
      isTimerStarting,
      isTimerStopping,
      formatTime,
    ],
  )

  const exportButton = useMemo(
    () => (
      <div className="flex flex-wrap items-center gap-2">
        {/* Mobile shows the pill in the AppShell top bar already. */}
        <div className="hidden lg:flex lg:empty:hidden">
          <SyncStatusPill workspaceId={state.workspace.id} />
        </div>
        <MemberExportButton
          memberId={state.currentMemberId}
          label="Export my time"
        />
        {(currentUser.permissionLevel === 'OWNER' ||
          currentUser.permissionLevel === 'ADMIN') && (
          <WeeklyReportEmailsButton memberId={state.currentMemberId} />
        )}
      </div>
    ),
    [state.currentMemberId, currentUser.permissionLevel, state.workspace.id],
  )

  return (
    <div className="grid min-w-0 gap-6 max-sm:pb-24">
      {!isOnline && (
        <output
          aria-live="polite"
          className="rounded-lg border border-warning/30 bg-warning/10 px-4 py-2.5 text-sm font-medium text-warning"
        >
          You&apos;re offline. Actions are queued and will sync when you
          reconnect.
        </output>
      )}
      <DashboardHeader
        userName={currentUser.name}
        userRoleName={currentUser.roleName}
        locationSlot={
          <LocationBadge enabled={state.workspace.locationTrackingEnabled} />
        }
        expectedDailyHours={state.workspace.expectedDailyHours}
        entries={summaryEntries}
        formatTime={formatTime}
        trailing={exportButton}
      />

      {/* Desktop: inline input section */}
      <div id="timer-input-section" className="hidden min-w-0 sm:block">
        <InputSection {...inputSectionProps} />
      </div>

      <AllEntriesSection
        entries={filteredEntries}
        activeEntry={activeEntry}
        hasMore={allEntriesHasMore}
        loadingMore={allEntriesLoading}
        onLoadMore={() => void loadAllEntries(false)}
        dateRange={entriesDateRange}
        onDateRangeChange={handleDateRangeChange}
        activeFilterCount={combinedActiveFilterCount}
        clearFilters={handleClearFilters}
        filterControls={filterControls}
        clients={state.clients}
        projects={state.projects}
        projectTasks={state.projectTasks}
        tags={state.tags}
        currency={currency}
        rateLookup={rateLookup}
        pending={mutations.pending}
        pendingEntryIds={pendingEntryIds}
        deletingEntryId={mutations.deletingEntryId}
        formatTime={formatTime}
        expectedDailyHours={state.workspace.expectedDailyHours}
        onStartEdit={startEdit}
        onUpdate={handleRowUpdate}
        onResume={resumeEntry}
        onDuplicate={handleDuplicateEntry}
        onDelete={handleDeleteEntry}
      />

      <EditEntryDrawer
        open={!!editingId}
        onOpenChange={(open) => {
          if (!open) setEditingId(null)
        }}
        entry={editingEntry}
        editingDraft={editingDraft}
        setEditingDraft={setEditingDraft}
        clients={state.clients}
        projects={state.projects}
        projectTasks={state.projectTasks}
        tags={state.tags}
        canManageCatalog={canManageCatalog}
        pending={mutations.pending}
        onSave={saveEdit}
        onCancel={() => setEditingId(null)}
        onCreateTask={handleCreateTask}
        onDeleteTask={(id) => mutations.deleteTask(id).then(() => undefined)}
        onCreateTag={mutations.createTag}
      />

      <SubsecondStopDialog
        open={!!subsecondStopRequestedAt}
        onContinue={cancelSubsecondStop}
        onKeep={keepSubsecondEntry}
        onDiscard={discardSubsecondEntry}
      />

      {/* Phones: sticky timer bar above the Android gesture area. */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-stone bg-eggshell/95 px-3 pt-2 pb-[calc(env(safe-area-inset-bottom)+0.5rem)] backdrop-blur sm:hidden">
        {activeEntry ? (
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileTimerOpen(true)}
              className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl px-1 py-1 text-left"
              aria-label="Open running timer"
            >
              <span
                aria-hidden="true"
                className="size-2.5 shrink-0 animate-pulse rounded-full bg-primary"
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-foreground">
                  {activeEntry.description || 'No description'}
                </span>
                <span className="block font-mono text-xs tabular-nums text-smoke">
                  <RunningTimer
                    entry={activeEntry}
                    formatTime={formatTime}
                    inline
                  />
                </span>
              </span>
            </button>
            <button
              type="button"
              onClick={() =>
                stopBlocked ? setMobileTimerOpen(true) : stopTimer()
              }
              className="inline-flex h-control shrink-0 items-center gap-2 rounded-full bg-destructive px-5 text-sm font-semibold text-destructive-foreground"
            >
              <Square className="size-4 fill-current" />
              {stopBlocked ? 'Finish' : 'Stop'}
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setMobileTimerOpen(true)}
            className="flex h-12 w-full items-center gap-3 rounded-full bg-primary-action pr-2 pl-5 text-left text-primary-action-foreground"
          >
            <span className="min-w-0 flex-1 truncate text-sm font-semibold">
              What are you working on?
            </span>
            <span className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-primary-action-foreground/15 px-3 text-sm font-semibold">
              <Play className="size-4" />
              Track time
            </span>
          </button>
        )}
      </div>

      {/* Mobile: full-screen dialog for timer / manual entry */}
      <Dialog open={mobileTimerOpen} onOpenChange={setMobileTimerOpen}>
        <DialogContent
          className="sm:hidden fixed inset-0 z-50 m-0 flex flex-col max-w-none translate-x-0 translate-y-0 gap-0 bg-eggshell p-0 duration-200 outline-none data-open:animate-in data-open:slide-in-from-bottom data-closed:animate-out data-closed:slide-out-to-bottom"
          showCloseButton={false}
        >
          <DialogTitle className="sr-only">
            {activeEntry ? 'Timer running' : 'Track time'}
          </DialogTitle>
          <DialogDescription className="sr-only">
            {activeEntry
              ? 'Review and stop the current timer.'
              : 'Start a timer or create a manual time entry.'}
          </DialogDescription>
          <div className="flex shrink-0 items-center justify-between border-b border-stone px-4 py-3">
            <h2 className="text-lg font-bold text-foreground">
              {activeEntry ? 'Timer running' : 'Track time'}
            </h2>
            <button
              type="button"
              onClick={() => setMobileTimerOpen(false)}
              className="grid size-control place-items-center rounded-full text-smoke hover:bg-accent hover:text-foreground"
              aria-label="Close"
            >
              <X className="size-5" />
            </button>
          </div>

          {/* Body — pushed to bottom so inputs are near the keyboard */}
          <div className="mt-auto w-full overflow-y-auto px-4 pb-8 pt-4">
            <InputSection {...inputSectionProps} descriptionDropdownUp />
          </div>
        </DialogContent>
      </Dialog>

      {/* Floating feedback form — accessible anywhere on the dashboard */}
      <FeedbackFloatingPanel />
    </div>
  )
}
