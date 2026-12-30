import { notifyTracker } from '#/lib/time-tracker/notifications'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from '@tanstack/react-router'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from '#/lib/toast'
import {
  reconcilePendingEntries,
  removePendingEntry,
  replacePendingEntries,
  savePendingEntry,
} from '#/lib/time-tracker/pending-entries'
import {
  enqueueOfflineMutation,
  getQueuedEntryIds,
  hasQueuedStart,
  removeQueuedItemsForEntry,
  setOfflineEntryDeviceLocation,
} from '#/lib/time-tracker/offline-queue'
import { captureDeviceLocation } from '#/lib/time-tracker/device-location'
import { reportOfflineSaveFailure } from '#/lib/time-tracker/offline-alerts'
import { useOfflineOwner } from '#/lib/time-tracker/useOfflineOwner'
import type { TimeEntry, TrackerState } from '#/lib/time-tracker/types'
import { confirmTimeEntryOverlap } from '#/components/time-tracker/shared/overlap-confirmation'
import { deleteEntryFn, stopTimerFn } from '#/lib/server/tracker'
import {
  invalidateTrackerState,
  removeTrackerStateEntry,
  upsertTrackerStateEntry,
} from '#/lib/time-tracker/query-keys'
import type { useTrackerMutations } from './useTrackerMutations'
import { useDescriptionSuggestions } from './useDescriptionSuggestions'
import { singleTagIds } from '#/lib/time-tracker/entry-draft'
import { publishTaskDataChange } from '#/lib/time-tracker/task-sync'
import { stopEntryAt } from '#/lib/time-tracker/entry-timing'

type StopFields = {
  description: string
  projectId: string
  taskId: string | null
  tagIds: string[]
  billable: boolean
  overtime25?: boolean
}

type TimerOperation =
  | { kind: 'idle' }
  | { kind: 'starting'; token: number; optimisticId: string }
  | { kind: 'runningOptimistic'; token: number; entryId: string }
  | {
      kind: 'stopping'
      token: number
      entryId: string
      endedAt: string
      fields: StopFields
    }
  | { kind: 'discarding'; token: number; entryId: string }

export type { TimerOperation }

export function useTimerCore({
  state,
  mutations,
  isOnline,
  onMutated,
}: {
  state: TrackerState
  mutations: ReturnType<typeof useTrackerMutations>
  isOnline: boolean
  // Called after a stop is confirmed by the server, so views backed by their
  // own list (the "all" view's paginated state) can refresh — router.invalidate
  // alone only refreshes the route loader's state.entries.
  onMutated?: () => void
}) {
  const router = useRouter()
  const queryClient = useQueryClient()

  // Refresh the dashboard after a confirmed timer action: mark the cached
  // tracker state stale so router.invalidate() refetches instead of serving the
  // still-fresh (60s) cache entry.
  function invalidateDashboard() {
    void invalidateTrackerState(queryClient)
    void router.invalidate()
  }

  // --- Operation state machine ---
  const [timerOperation, setTimerOperationState] = useState<TimerOperation>({
    kind: 'idle',
  })
  const timerOperationRef = useRef<TimerOperation>({ kind: 'idle' })
  const operationTokenRef = useRef(0)

  function setTimerOperation(next: TimerOperation) {
    timerOperationRef.current = next
    setTimerOperationState(next)
  }

  function nextOperationToken() {
    operationTokenRef.current += 1
    return operationTokenRef.current
  }

  function operationHasToken(operation: TimerOperation, token: number) {
    return operation.kind !== 'idle' && operation.token === token
  }

  // --- Optimistic entries ---
  const [optimisticActiveEntry, setOptimisticActiveEntry] =
    useState<TimeEntry | null>(null)
  // Display copies live in the encrypted offline store, so replay running
  // from the root shell can clear them without this hook being involved.
  const offlineOwner = useOfflineOwner(
    state.workspace.id,
    state.currentMemberId,
  )
  const optimisticStoppedEntries = useMemo(
    () =>
      offlineOwner.pendingDisplay.filter(
        (entry) => entry.workspaceMemberId === state.currentMemberId,
      ),
    [offlineOwner.pendingDisplay, state.currentMemberId],
  )
  const reconciledPendingScopeRef = useRef<string | null>(null)

  // A browser can retain optimistic display rows after an older request or app
  // version loses its corresponding queue item. Reconcile once per member and
  // workspace on load: queued work remains visible, while redundant confirmed
  // copies and un-replayable orphans are removed from this browser only.
  useEffect(() => {
    // Wait until the stored queue and copies are loaded, or every copy would
    // look like an orphan.
    if (!offlineOwner.ready) return
    const scope = `${state.workspace.id}:${state.currentMemberId}`
    if (reconciledPendingScopeRef.current === scope) return
    reconciledPendingScopeRef.current = scope

    const pendingEntries = optimisticStoppedEntries
    if (pendingEntries.length === 0) return

    const reconciliation = reconcilePendingEntries(
      pendingEntries,
      state.entries,
      getQueuedEntryIds(state.workspace.id, state.currentMemberId),
    )
    replacePendingEntries(
      state.workspace.id,
      state.currentMemberId,
      reconciliation.retained,
    )

    if (reconciliation.orphaned.length > 0) {
      const count = reconciliation.orphaned.length
      toast.success('Local entries refreshed', {
        description: `${count} stale local ${count === 1 ? 'entry was' : 'entries were'} removed. Your server records are unchanged.`,
      })
    }

    if (
      reconciliation.orphaned.length > 0 ||
      reconciliation.confirmed.length > 0
    ) {
      void invalidateTrackerState(queryClient)
      void router.invalidate()
    }
  }, [
    offlineOwner.ready,
    optimisticStoppedEntries,
    queryClient,
    router,
    state.currentMemberId,
    state.entries,
    state.workspace.id,
  ])

  function upsertOptimisticStoppedEntry(entry: TimeEntry) {
    savePendingEntry(state.workspace.id, state.currentMemberId, entry)
  }

  function removeOptimisticStoppedEntry(entryId: string) {
    removePendingEntry(state.workspace.id, state.currentMemberId, entryId)
  }

  // --- Derived active-entry base ---
  const serverActiveEntry = state.entries.find(
    (e) => e.workspaceMemberId === state.currentMemberId && !e.endedAt,
  )
  const serverActiveIsLocallyHidden =
    !!serverActiveEntry &&
    (timerOperation.kind === 'stopping' ||
      timerOperation.kind === 'discarding') &&
    timerOperation.entryId === serverActiveEntry.id
  const activeEntryBase =
    optimisticActiveEntry ??
    (serverActiveIsLocallyHidden ? undefined : serverActiveEntry)

  // --- Timer input state ---
  const [timerDescription, setTimerDescription] = useState('')
  const [timerClientId, setTimerClientId] = useState('')
  const [timerProjectId, setTimerProjectId] = useState('')
  const [timerTaskId, setTimerTaskId] = useState('')
  const [timerTagIds, setTimerTagIds] = useState<string[]>([])
  const [timerBillable, setTimerBillable] = useState(false)
  const [timerOvertime25, setTimerOvertime25] = useState(false)
  const [timerStartedAt, setTimerStartedAt] = useState<string | null>(null)
  const [subsecondStopRequestedAt, setSubsecondStopRequestedAt] = useState<
    string | null
  >(null)

  const lastSyncedEntryIdRef = useRef<string | null>(null)
  const timerInputDirtyRef = useRef(false)
  const isApplyingPresetRef = useRef(false)

  // Combine activeEntryBase with local input overrides to get final activeEntry.
  // Memoised on the primitive timer fields so unrelated dashboard renders
  // (pending flags, dialogs, filter UI) keep the same object — this value feeds
  // the entries list's merge, filter/sort, and grouping, which would otherwise
  // redo that work on every render while a timer runs.
  const activeEntry = useMemo(() => {
    if (!activeEntryBase) return undefined
    if (lastSyncedEntryIdRef.current !== activeEntryBase.id) {
      return activeEntryBase
    }
    return {
      ...activeEntryBase,
      description: timerDescription,
      projectId: timerProjectId,
      taskId: timerTaskId || null,
      tagIds: singleTagIds(timerTagIds),
      billable: timerBillable,
      overtime25: timerOvertime25,
      ...(timerStartedAt ? { startedAt: timerStartedAt } : {}),
    }
  }, [
    activeEntryBase,
    timerBillable,
    timerDescription,
    timerOvertime25,
    timerProjectId,
    timerStartedAt,
    timerTagIds,
    timerTaskId,
  ])

  const stopBlocked =
    !!activeEntry &&
    (!timerDescription.trim() ||
      !timerClientId ||
      !timerProjectId ||
      timerTagIds.filter(Boolean).length === 0)

  // --- Description suggestions ---
  const { suggestions: descriptionSuggestions, lookupEntry } =
    useDescriptionSuggestions(
      state.entries,
      state.currentMemberId,
      timerDescription,
    )

  // Server sync effect — suppress: timer op state machine is inherently imperative
  // react-doctor-disable-next-line react-doctor/no-adjust-state-on-prop-change
  useEffect(() => {
    const op = timerOperationRef.current
    if (
      (op.kind === 'stopping' || op.kind === 'discarding') &&
      serverActiveEntry?.id !== op.entryId
    ) {
      setTimerOperation({ kind: 'idle' })
    }

    if (!serverActiveEntry) return

    if (optimisticActiveEntry?.id === serverActiveEntry.id) {
      setOptimisticActiveEntry(null)
    }

    if (
      op.kind === 'runningOptimistic' &&
      op.entryId === serverActiveEntry.id
    ) {
      setTimerOperation({ kind: 'idle' })
    }
  }, [optimisticActiveEntry?.id, serverActiveEntry])

  // Drop pending entries that have been confirmed by the server.
  useEffect(() => {
    if (optimisticStoppedEntries.length === 0) return
    // Only treat an entry as confirmed once the server reports it as *stopped*.
    // A running entry shares its id with its optimistic stopped copy, so keying
    // off id alone would drop the optimistic row while the server still has it
    // running — flickering the row back to "running" until the next refetch.
    const confirmedIds = new Set(
      state.entries.filter((e) => e.endedAt).map((e) => e.id),
    )
    const toRemove = optimisticStoppedEntries.filter((e) =>
      confirmedIds.has(e.id),
    )
    if (toRemove.length === 0) return
    for (const entry of toRemove) {
      removePendingEntry(state.workspace.id, state.currentMemberId, entry.id)
    }
  }, [state.entries, state.workspace.id, optimisticStoppedEntries.length])

  // Sync timer-input state from the active entry without overwriting local edits.
  // react-doctor-disable-next-line react-doctor/no-adjust-state-on-prop-change
  useEffect(() => {
    if (isApplyingPresetRef.current) return
    if (activeEntryBase) {
      const isNewEntry = activeEntryBase.id !== lastSyncedEntryIdRef.current
      if (!isNewEntry && timerInputDirtyRef.current) return

      lastSyncedEntryIdRef.current = activeEntryBase.id
      timerInputDirtyRef.current = false
      const entryProject = state.projects.find(
        (p) => p.id === activeEntryBase.projectId,
      )
      setTimerDescription(activeEntryBase.description)
      setTimerClientId(entryProject?.clientId ?? '')
      setTimerProjectId(activeEntryBase.projectId)
      setTimerTaskId(activeEntryBase.taskId ?? '')
      setTimerTagIds(singleTagIds(activeEntryBase.tagIds))
      setTimerBillable(activeEntryBase.billable)
      setTimerOvertime25(activeEntryBase.overtime25 ?? false)
      setTimerStartedAt(null)
    } else if (lastSyncedEntryIdRef.current && timerOperation.kind === 'idle') {
      // Reset the sync reference so the next active entry is treated as new.
      // Deliberately do NOT clear the form here — the user may already be typing
      // their next entry, and clearing would race against any server response timing.
      // startTimer() captures whatever is in the form when the user presses Start.
      lastSyncedEntryIdRef.current = null
    }
  }, [activeEntryBase, state.projects, timerOperation.kind])

  // --- Debounced autosave ---
  const saveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(
    () => () => {
      if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current)
    },
    [],
  )

  function persistActiveTimer(
    next: {
      description: string
      projectId: string
      taskId: string | null
      tagIds: string[]
      billable: boolean
      /** Defaults to the timer's current value. */
      overtime25?: boolean
    },
    delay = 0,
  ) {
    if (!activeEntryBase) return
    if (activeEntryBase.id.startsWith('optimistic-')) return
    const op = timerOperationRef.current
    if (
      (op.kind === 'stopping' || op.kind === 'discarding') &&
      op.entryId === activeEntryBase.id
    ) {
      return
    }
    const id = activeEntryBase.id
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current)
    saveTimeoutRef.current = setTimeout(() => {
      void mutations.updateActiveTimer(
        { id, overtime25: timerOvertime25, ...next },
        { invalidate: false, successMessage: '' },
      )
    }, delay)
  }

  function flushDescriptionSave() {
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current)
    saveTimeoutRef.current = null
    if (!activeEntryBase || activeEntryBase.id.startsWith('optimistic-')) return
    const op = timerOperationRef.current
    if (op.kind === 'stopping' || op.kind === 'discarding') return
    const nextDescription = timerDescription.trim()
    if (
      nextDescription === activeEntryBase.description &&
      timerProjectId === activeEntryBase.projectId &&
      (timerTaskId || null) === activeEntryBase.taskId &&
      singleTagIds(timerTagIds).join(',') ===
        singleTagIds(activeEntryBase.tagIds).join(',') &&
      timerBillable === activeEntryBase.billable &&
      timerOvertime25 === (activeEntryBase.overtime25 ?? false)
    ) {
      return
    }
    const id = activeEntryBase.id
    const next = {
      description: nextDescription,
      projectId: timerProjectId,
      taskId: timerTaskId || null,
      tagIds: singleTagIds(timerTagIds),
      billable: timerBillable,
      overtime25: timerOvertime25,
    }
    saveTimeoutRef.current = setTimeout(() => {
      void mutations.updateActiveTimer(
        { id, ...next },
        { invalidate: false, successMessage: '' },
      )
    }, 0)
  }

  // --- Clear all timer inputs (called on stop so the form feels instantly fresh) ---
  function clearTimerInputs() {
    setTimerDescription('')
    setTimerClientId('')
    setTimerProjectId('')
    setTimerTagIds([])
    setTimerBillable(false)
    setTimerOvertime25(false)
    setTimerStartedAt(null)
    // Mark as not-dirty so the sync effect correctly treats the next entry as new.
    timerInputDirtyRef.current = false
  }

  // --- Timer input change handlers ---
  function changeTimerDescription(value: string) {
    timerInputDirtyRef.current = true
    setTimerDescription(value)
  }

  function applyDescriptionSuggestion(description: string) {
    const matchingEntry = lookupEntry(description)
    timerInputDirtyRef.current = true
    setTimerDescription(description)
    let nextProjectId = timerProjectId
    let nextTaskId = timerTaskId
    let nextTagIds = timerTagIds
    let nextBillable = timerBillable
    if (matchingEntry) {
      const matchingProject = state.projects.find(
        (p) => p.id === matchingEntry.projectId,
      )
      if (matchingProject) {
        nextProjectId = matchingProject.id
        setTimerClientId(matchingProject.clientId)
        setTimerProjectId(matchingProject.id)
      }
      nextTaskId = matchingEntry.taskId ?? ''
      setTimerTaskId(nextTaskId)
      nextTagIds = singleTagIds(matchingEntry.tagIds)
      nextBillable = matchingEntry.billable
      setTimerTagIds(nextTagIds)
      setTimerBillable(matchingEntry.billable)
    }
    if (activeEntry) {
      persistActiveTimer({
        description: description.trim(),
        projectId: nextProjectId,
        taskId: nextTaskId || null,
        tagIds: nextTagIds,
        billable: nextBillable,
      })
    }
  }

  function changeTimerClient(nextClientId: string) {
    timerInputDirtyRef.current = true
    setTimerClientId(nextClientId)
    const stillValid = state.projects.some(
      (p) => p.id === timerProjectId && p.clientId === nextClientId,
    )
    const nextProjectId = stillValid ? timerProjectId : ''
    if (!stillValid) setTimerProjectId('')
    if (!stillValid) setTimerTaskId('')
    if (activeEntry) {
      persistActiveTimer({
        description: timerDescription.trim(),
        projectId: nextProjectId,
        taskId: stillValid ? timerTaskId || null : null,
        tagIds: timerTagIds,
        billable: timerBillable,
      })
    }
  }

  function changeTimerProject(nextProjectId: string) {
    timerInputDirtyRef.current = true
    setTimerProjectId(nextProjectId)
    const taskStillValid = state.projectTasks.some(
      (task) => task.id === timerTaskId && task.projectId === nextProjectId,
    )
    const nextTaskId = taskStillValid ? timerTaskId : ''
    if (!taskStillValid) setTimerTaskId('')
    if (activeEntry) {
      persistActiveTimer({
        description: timerDescription.trim(),
        projectId: nextProjectId,
        taskId: nextTaskId || null,
        tagIds: timerTagIds,
        billable: timerBillable,
      })
    }
  }

  function changeTimerTask(nextTaskId: string) {
    timerInputDirtyRef.current = true
    setTimerTaskId(nextTaskId)
    if (activeEntry) {
      persistActiveTimer({
        description: timerDescription.trim(),
        projectId: timerProjectId,
        taskId: nextTaskId || null,
        tagIds: timerTagIds,
        billable: timerBillable,
      })
    }
  }

  function changeTimerTagIds(nextTagIds: string[]) {
    const nextSingleTagIds = singleTagIds(nextTagIds)
    timerInputDirtyRef.current = true
    setTimerTagIds(nextSingleTagIds)
    if (activeEntry) {
      persistActiveTimer({
        description: timerDescription.trim(),
        projectId: timerProjectId,
        taskId: timerTaskId || null,
        tagIds: nextSingleTagIds,
        billable: timerBillable,
      })
    }
  }

  function changeTimerBillable(nextBillable: boolean) {
    timerInputDirtyRef.current = true
    setTimerBillable(nextBillable)
    if (activeEntry) {
      persistActiveTimer({
        description: timerDescription.trim(),
        projectId: timerProjectId,
        taskId: timerTaskId || null,
        tagIds: timerTagIds,
        billable: nextBillable,
      })
    }
  }

  function changeTimerOvertime25(nextOvertime25: boolean) {
    timerInputDirtyRef.current = true
    setTimerOvertime25(nextOvertime25)
    if (activeEntry) {
      persistActiveTimer({
        description: timerDescription.trim(),
        projectId: timerProjectId,
        taskId: timerTaskId || null,
        tagIds: timerTagIds,
        billable: timerBillable,
        overtime25: nextOvertime25,
      })
    }
  }

  function applyPreset(preset: {
    clientId: string
    projectId: string
    taskId: string
    tagIds: string[]
    billable: boolean
  }) {
    isApplyingPresetRef.current = true
    timerInputDirtyRef.current = true
    const presetTagIds = singleTagIds(preset.tagIds)
    setTimerClientId(preset.clientId)
    setTimerProjectId(preset.projectId)
    setTimerTaskId(preset.taskId)
    setTimerTagIds(presetTagIds)
    setTimerBillable(preset.billable)
    // Allow the sync-back effect to run again after this render cycle.
    Promise.resolve().then(() => {
      isApplyingPresetRef.current = false
    })
    if (activeEntry && !activeEntry.id.startsWith('optimistic-')) {
      persistActiveTimer({
        description: timerDescription.trim(),
        projectId: preset.projectId,
        taskId: preset.taskId || null,
        tagIds: presetTagIds,
        billable: preset.billable,
      })
    }
  }

  // --- Timer actions ---
  function performOptimisticStop(
    entryToStop: TimeEntry,
    token?: number,
    fields: StopFields = {
      description: entryToStop.description,
      projectId: entryToStop.projectId,
      taskId: entryToStop.taskId,
      tagIds: entryToStop.tagIds,
      billable: entryToStop.billable,
      overtime25: entryToStop.overtime25,
    },
    requestedEndedAt = new Date().toISOString(),
    showNotice = true,
  ) {
    const operationToken = token ?? nextOperationToken()
    const stoppedEntry = stopEntryAt(entryToStop, requestedEndedAt)

    setOptimisticActiveEntry(null)
    setTimerOperation({
      kind: 'stopping',
      token: operationToken,
      entryId: entryToStop.id,
      endedAt: stoppedEntry.endedAt!,
      fields,
    })
    upsertOptimisticStoppedEntry(stoppedEntry)

    if (showNotice)
      notifyTracker({
        action: 'stopped',
        task: fields.description,
        durationSeconds: stoppedEntry.durationSeconds,
        offline: !isOnline,
      })

    if (!isOnline) {
      void enqueueOfflineMutation(state.workspace.id, state.currentMemberId, {
        type: 'stopTimer',
        payload: {
          id: entryToStop.id,
          endedAt: stoppedEntry.endedAt!,
          ...fields,
        },
      }).catch((error: unknown) => {
        // Not saved: put the running timer back rather than show a stop
        // that would never sync (offline-mode REQ-1).
        removeOptimisticStoppedEntry(entryToStop.id)
        const op = timerOperationRef.current
        if (op.kind === 'stopping' && op.token === operationToken) {
          setTimerOperation({ kind: 'idle' })
          setOptimisticActiveEntry(entryToStop)
        }
        reportOfflineSaveFailure({
          title: 'Timer stop not saved',
          error,
          retry: async () =>
            performOptimisticStop(
              entryToStop,
              undefined,
              fields,
              requestedEndedAt,
              false,
            ),
        })
      })
      return
    }

    void stopTimerFn({
      data: { id: entryToStop.id, endedAt: stoppedEntry.endedAt!, ...fields },
    })
      .then((confirmedEntry) => {
        publishTaskDataChange(state.workspace.id)
        const op = timerOperationRef.current
        if (
          op.kind !== 'stopping' ||
          op.token !== operationToken ||
          op.entryId !== entryToStop.id
        ) {
          return
        }

        if (confirmedEntry) {
          // Splice the finalized row into the cache instead of refetching the
          // whole dashboard. The optimistic copy stays visible until the
          // reconciliation effect drops it (now that state.entries reports the
          // entry as stopped) — no spinner-until-refetch, no cost that scales
          // with the number of entries.
          upsertOptimisticStoppedEntry(confirmedEntry)
          upsertTrackerStateEntry(queryClient, confirmedEntry)
        } else {
          removeOptimisticStoppedEntry(entryToStop.id)
          removeTrackerStateEntry(queryClient, entryToStop.id)
        }
        void router.invalidate()
        onMutated?.()
      })
      .catch((err: unknown) => {
        const op = timerOperationRef.current
        if (
          op.kind !== 'stopping' ||
          op.token !== operationToken ||
          op.entryId !== entryToStop.id
        ) {
          return
        }

        removeOptimisticStoppedEntry(entryToStop.id)
        setTimerOperation({ kind: 'idle' })
        setOptimisticActiveEntry(entryToStop)
        toast.error('Failed to stop timer', {
          description: err instanceof Error ? err.message : 'Please try again.',
        })
      })
  }

  function launchTimer(
    input: {
      description: string
      projectId: string
      taskId: string | null
      tagIds: string[]
      billable: boolean
      overtime25: boolean
    },
    noticeAction: 'started' | 'resumed' = 'started',
  ) {
    const { description, projectId, taskId, tagIds, billable, overtime25 } =
      input
    const project = state.projects.find((p) => p.id === projectId)
    const startedAt = new Date().toISOString()

    setTimerDescription(description)
    setTimerClientId(project?.clientId ?? '')
    setTimerProjectId(projectId)
    setTimerTaskId(taskId ?? '')
    setTimerTagIds(singleTagIds(tagIds))
    setTimerBillable(billable)
    setTimerOvertime25(overtime25)
    setTimerStartedAt(null)
    timerInputDirtyRef.current = false

    const token = nextOperationToken()
    const optimisticEntry: TimeEntry = {
      id: `optimistic-${startedAt}`,
      workspaceMemberId: state.currentMemberId,
      description,
      projectId,
      taskId,
      tagIds: singleTagIds(tagIds),
      billable,
      overtime25,
      startedAt,
      endedAt: null,
      durationSeconds: 0,
      notes: '',
      entrySource: 'TIMER',
      createdAt: new Date().toISOString(),
    }
    setOptimisticActiveEntry(optimisticEntry)
    setTimerOperation({
      kind: 'starting',
      token,
      optimisticId: optimisticEntry.id,
    })
    lastSyncedEntryIdRef.current = optimisticEntry.id
    notifyTracker({
      action: noticeAction,
      task: description,
      offline: !isOnline,
    })

    const nextInput = {
      description,
      projectId,
      taskId,
      tagIds,
      billable,
      overtime25,
      startedAt,
    }

    if (!isOnline) {
      const workspaceId = state.workspace.id
      const memberId = state.currentMemberId
      const captureLocation = state.workspace.locationTrackingEnabled
      setTimerOperation({
        kind: 'runningOptimistic',
        token,
        entryId: optimisticEntry.id,
      })
      void enqueueOfflineMutation(workspaceId, memberId, {
        type: 'startTimer',
        optimisticId: optimisticEntry.id,
        payload: nextInput,
      })
        .then((queued) => {
          if (!captureLocation) return
          void captureDeviceLocation().then((deviceLocation) => {
            if (!deviceLocation) return
            void setOfflineEntryDeviceLocation(
              workspaceId,
              memberId,
              queued.id,
              deviceLocation,
            ).catch(() => undefined)
          })
        })
        .catch((error: unknown) => {
          // Not saved: no running timer may appear. The timer inputs keep the
          // user's description, project and tags for the retry.
          if (operationHasToken(timerOperationRef.current, token)) {
            setOptimisticActiveEntry(null)
            setTimerOperation({ kind: 'idle' })
          }
          reportOfflineSaveFailure({
            title: 'Timer not started',
            error,
            retry: async () => launchTimer(input, noticeAction),
          })
        })
      return
    }

    void mutations.startTimer(nextInput, {
      invalidate: false,
      onSuccess: (newEntry) => {
        const op = timerOperationRef.current
        if (!operationHasToken(op, token)) return

        if (op.kind === 'discarding') {
          setOptimisticActiveEntry(null)
          void deleteEntryFn({ data: { id: newEntry.id } })
            .then(() => publishTaskDataChange(state.workspace.id))
            .finally(() => {
              if (operationHasToken(timerOperationRef.current, token)) {
                setTimerOperation({ kind: 'idle' })
              }
              invalidateDashboard()
            })
          return
        }

        if (op.kind === 'stopping') {
          removeOptimisticStoppedEntry(op.entryId)
          performOptimisticStop(newEntry, token, op.fields, op.endedAt, false)
          return
        }

        setOptimisticActiveEntry(newEntry)
        setTimerOperation({
          kind: 'runningOptimistic',
          token,
          entryId: newEntry.id,
        })
        // Patch the running entry into the cache so serverActiveEntry resolves
        // it without a full dashboard refetch.
        upsertTrackerStateEntry(queryClient, newEntry)
        void router.invalidate()
      },
      onError: () => {
        if (!operationHasToken(timerOperationRef.current, token)) return
        setOptimisticActiveEntry(null)
        setTimerOperation({ kind: 'idle' })
        toast.error('Failed to start timer', {
          description: 'Please try again.',
        })
      },
    })
  }

  async function resumeEntry(entry: TimeEntry) {
    if (activeEntry) {
      if (stopBlocked) {
        toast.error('Finish the running timer details first', {
          description:
            'Add the missing description, project, and tags before switching tasks.',
        })
        return
      }

      if (!isOnline) {
        toast.error('Reconnect to switch timers', {
          description:
            'The one-click switch needs a connection so the current timer can stop before the next one starts.',
        })
        return
      }

      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current)
        saveTimeoutRef.current = null
      }

      const requestedEndedAt = new Date().toISOString()
      const confirmed = await confirmTimeEntryOverlap({
        entryId: activeEntry.id,
      })
      if (!confirmed) return

      try {
        const stoppedEntry = await stopTimerFn({
          data: {
            id: activeEntry.id,
            endedAt: requestedEndedAt,
            description: timerDescription.trim(),
            projectId: timerProjectId,
            taskId: timerTaskId || null,
            tagIds: singleTagIds(timerTagIds),
            billable: timerBillable,
            overtime25: timerOvertime25,
          },
        })
        if (!stoppedEntry) return
        publishTaskDataChange(state.workspace.id)
        upsertOptimisticStoppedEntry(stoppedEntry)
        upsertTrackerStateEntry(queryClient, stoppedEntry)
      } catch (err) {
        toast.error('Failed to stop timer', {
          description: err instanceof Error ? err.message : 'Please try again.',
        })
        return
      }
    }

    launchTimer(
      {
        description: entry.description,
        projectId: entry.projectId,
        taskId: entry.taskId ?? null,
        tagIds: entry.tagIds.filter(Boolean),
        billable: entry.billable,
        // The label belongs to the hours already worked, not the new session.
        overtime25: false,
      },
      'resumed',
    )
  }

  function discardTimer() {
    if (!activeEntryBase) return
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current)
      saveTimeoutRef.current = null
    }
    const entryToDiscard = activeEntryBase
    const currentOp = timerOperationRef.current

    if (entryToDiscard.id.startsWith('optimistic-')) {
      setOptimisticActiveEntry(null)
      setTimerOperation({
        kind: 'discarding',
        token:
          currentOp.kind === 'starting' || currentOp.kind === 'stopping'
            ? currentOp.token
            : nextOperationToken(),
        entryId: entryToDiscard.id,
      })
      // If the start (and any stop) is still waiting in the offline queue,
      // drop those items — otherwise the drain would replay the start and
      // leave a ghost running timer on the server.
      const dropQueued = (): Promise<void> =>
        removeQueuedItemsForEntry(
          state.workspace.id,
          state.currentMemberId,
          entryToDiscard.id,
        ).catch((error: unknown) => {
          reportOfflineSaveFailure({
            title: 'Discard not saved',
            description:
              'This device could not remove the queued timer, so it may still sync when you reconnect. Try again.',
            error,
            retry: dropQueued,
          })
        })
      void dropQueued()
      notifyTracker({
        action: 'discarded',
        task: entryToDiscard.description,
        offline: !isOnline,
      })
      return
    }

    const token = nextOperationToken()
    setOptimisticActiveEntry(null)
    setTimerOperation({
      kind: 'discarding',
      token,
      entryId: entryToDiscard.id,
    })

    notifyTracker({
      action: 'discarded',
      task: entryToDiscard.description,
      offline: !isOnline,
    })

    if (!isOnline) {
      const queueDiscard = () =>
        enqueueOfflineMutation(state.workspace.id, state.currentMemberId, {
          type: 'discardTimer',
          payload: { id: entryToDiscard.id },
        })
      void queueDiscard().catch((error: unknown) => {
        // Not saved: the timer is still running on the server once synced.
        const op = timerOperationRef.current
        if (op.kind === 'discarding' && op.token === token) {
          setTimerOperation({ kind: 'idle' })
          setOptimisticActiveEntry(entryToDiscard)
        }
        reportOfflineSaveFailure({
          title: 'Discard not saved',
          error,
          retry: async () => {
            await queueDiscard()
            setOptimisticActiveEntry(null)
            setTimerOperation({
              kind: 'discarding',
              token: nextOperationToken(),
              entryId: entryToDiscard.id,
            })
          },
        })
      })
      return
    }

    void deleteEntryFn({ data: { id: entryToDiscard.id } })
      .then(() => {
        publishTaskDataChange(state.workspace.id)
        const op = timerOperationRef.current
        if (
          op.kind !== 'discarding' ||
          op.token !== token ||
          op.entryId !== entryToDiscard.id
        ) {
          return
        }
        removeTrackerStateEntry(queryClient, entryToDiscard.id)
        void router.invalidate()
      })
      .catch((err: unknown) => {
        const op = timerOperationRef.current
        if (
          op.kind !== 'discarding' ||
          op.token !== token ||
          op.entryId !== entryToDiscard.id
        ) {
          return
        }
        setTimerOperation({ kind: 'idle' })
        toast.error('Failed to discard timer', {
          description: err instanceof Error ? err.message : 'Please try again.',
        })
      })
  }

  function startTimer() {
    if (activeEntry) return
    launchTimer({
      description: timerDescription.trim(),
      projectId: timerProjectId,
      taskId: timerTaskId || null,
      tagIds: singleTagIds(timerTagIds),
      billable: timerBillable,
      overtime25: timerOvertime25,
    })
  }

  async function finishStopTimer(requestedEndedAt: string) {
    if (!activeEntry) return

    // Cancel any pending debounced autosave — the final field values are sent
    // atomically as part of the stop payload instead, avoiding a race between
    // updateActiveTimerFn and stopTimerFn over the same row.
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current)
      saveTimeoutRef.current = null
    }

    const entryToStop = activeEntry
    const currentOp = timerOperationRef.current
    const fields: StopFields = {
      description: timerDescription.trim(),
      projectId: timerProjectId,
      taskId: timerTaskId || null,
      tagIds: singleTagIds(timerTagIds),
      billable: timerBillable,
      overtime25: timerOvertime25,
    }

    if (entryToStop.id.startsWith('optimistic-')) {
      setOptimisticActiveEntry(null)
      const token =
        currentOp.kind === 'starting' ? currentOp.token : nextOperationToken()
      setTimerOperation({
        kind: 'stopping',
        token,
        entryId: entryToStop.id,
        endedAt: requestedEndedAt,
        fields,
      })
      const stoppedEntry = stopEntryAt(entryToStop, requestedEndedAt)
      notifyTracker({
        action: 'stopped',
        task: fields.description,
        durationSeconds: stoppedEntry.durationSeconds,
        offline: !isOnline,
      })
      upsertOptimisticStoppedEntry(stoppedEntry)
      // The start itself is waiting in the offline queue (offline start →
      // stop before reconnect). Queue the stop behind it — the drain remaps
      // the optimistic id once the start has been replayed. Without this the
      // replayed timer would keep running on the server forever.
      if (
        hasQueuedStart(
          state.workspace.id,
          state.currentMemberId,
          entryToStop.id,
        )
      ) {
        const queueStop = () =>
          enqueueOfflineMutation(state.workspace.id, state.currentMemberId, {
            type: 'stopTimer',
            payload: {
              id: entryToStop.id,
              endedAt: stoppedEntry.endedAt!,
              ...fields,
            },
          })
        void queueStop().catch((error: unknown) => {
          // Not saved: restore the running timer with its final details.
          removeOptimisticStoppedEntry(entryToStop.id)
          const op = timerOperationRef.current
          if (op.kind === 'stopping' && op.token === token) {
            setOptimisticActiveEntry({ ...entryToStop, ...fields })
            setTimerOperation({
              kind: 'runningOptimistic',
              token,
              entryId: entryToStop.id,
            })
          }
          reportOfflineSaveFailure({
            title: 'Timer stop not saved',
            error,
            retry: async () => {
              await queueStop()
              upsertOptimisticStoppedEntry(stoppedEntry)
              setOptimisticActiveEntry(null)
              setTimerOperation({
                kind: 'stopping',
                token: nextOperationToken(),
                entryId: entryToStop.id,
                endedAt: requestedEndedAt,
                fields,
              })
            },
          })
        })
      }
      clearTimerInputs()
      return
    }

    if (isOnline) {
      const confirmed = await confirmTimeEntryOverlap({
        entryId: entryToStop.id,
      })
      if (!confirmed) return
    }

    performOptimisticStop(entryToStop, undefined, fields, requestedEndedAt)
    clearTimerInputs()
  }

  function stopTimer() {
    if (!activeEntry) return
    const requestedEndedAt = new Date().toISOString()
    const elapsedMs =
      new Date(requestedEndedAt).getTime() -
      new Date(activeEntry.startedAt).getTime()
    if (elapsedMs < 1000) {
      setSubsecondStopRequestedAt(requestedEndedAt)
      return
    }
    void finishStopTimer(requestedEndedAt)
  }

  function keepSubsecondEntry() {
    if (!subsecondStopRequestedAt) return
    const requestedEndedAt = subsecondStopRequestedAt
    setSubsecondStopRequestedAt(null)
    void finishStopTimer(requestedEndedAt)
  }

  function discardSubsecondEntry() {
    setSubsecondStopRequestedAt(null)
    discardTimer()
  }

  return {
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
    // Pending-entry store access — used by offline manual creation (to show
    // the queued entry instantly) and by the reconnect drain (to clear
    // optimistic entries once their server counterparts exist).
    upsertOptimisticStoppedEntry,
    removeOptimisticStoppedEntry,
    // State machine pending flags — keyed off the operation state, not raw network calls
    isTimerStarting: timerOperation.kind === 'starting',
    isTimerStopping:
      timerOperation.kind === 'stopping' ||
      timerOperation.kind === 'discarding',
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
    cancelSubsecondStop: () => setSubsecondStopRequestedAt(null),
    resumeEntry,
    flushDescriptionSave,
    // Autosave (exposed for onUpdateStartedAt in inputSectionProps)
    persistActiveTimerStartedAt: (iso: string) => {
      if (!activeEntryBase || activeEntryBase.id.startsWith('optimistic-'))
        return
      setTimerStartedAt(iso)
      void mutations.updateActiveTimer(
        {
          id: activeEntryBase.id,
          description: timerDescription.trim(),
          projectId: timerProjectId,
          taskId: timerTaskId || null,
          tagIds: timerTagIds,
          billable: timerBillable,
          overtime25: timerOvertime25,
          startedAt: iso,
        },
        { invalidate: false },
      )
    },
  }
}
