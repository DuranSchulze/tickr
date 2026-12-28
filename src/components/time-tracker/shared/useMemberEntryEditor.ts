import { dateTimeLocalValue } from '#/lib/time-tracker/dates'
import { useMemo, useReducer } from 'react'
import type { SetStateAction } from 'react'
import type { AnalyticsTimeEntryRow } from '#/lib/server/tracker/analytics.server'
import {
  bulkDeleteWorkspaceMemberEntriesFn,
  deleteWorkspaceMemberEntryFn,
  updateWorkspaceMemberEntryFn,
} from '#/lib/server/tracker'
import type { TimeEntry, TrackerState } from '#/lib/time-tracker/types'

import { toast } from '#/lib/toast'
import { useTaskSyncPublisher } from '../TaskSyncCoordinator'
import { emptyDraft, toEntryPayload } from '#/lib/time-tracker/entry-draft'
import type { DraftEntry } from '#/lib/time-tracker/entry-draft'
import { confirmTimeEntryOverlap } from './overlap-confirmation'

type ScreenState = {
  editingEntry: TimeEntry | null
  editingDraft: DraftEntry
  entryPatches: Record<string, AnalyticsTimeEntryRow>
  deletedEntryIds: Record<string, boolean>
  deleteTarget: AnalyticsTimeEntryRow | null
  bulkDeleteTargets: AnalyticsTimeEntryRow[]
  savePending: boolean
  deletePending: boolean
}

type ScreenAction =
  | { type: 'startEdit'; entry: TimeEntry; draft: DraftEntry }
  | { type: 'closeEdit' }
  | { type: 'setEditingDraft'; update: SetStateAction<DraftEntry> }
  | { type: 'patchEntry'; entry: AnalyticsTimeEntryRow }
  | { type: 'openDelete'; entry: AnalyticsTimeEntryRow }
  | { type: 'openBulkDelete'; entries: AnalyticsTimeEntryRow[] }
  | { type: 'closeDelete' }
  | { type: 'deleteEntries'; entryIds: string[] }
  | { type: 'setSavePending'; pending: boolean }
  | { type: 'setDeletePending'; pending: boolean }

function screenReducer(
  current: ScreenState,
  action: ScreenAction,
): ScreenState {
  switch (action.type) {
    case 'startEdit':
      return {
        ...current,
        editingEntry: action.entry,
        editingDraft: action.draft,
      }
    case 'closeEdit':
      return { ...current, editingEntry: null }
    case 'setEditingDraft':
      return {
        ...current,
        editingDraft:
          typeof action.update === 'function'
            ? action.update(current.editingDraft)
            : action.update,
      }
    case 'patchEntry':
      return {
        ...current,
        entryPatches: {
          ...current.entryPatches,
          [action.entry.id]: action.entry,
        },
      }
    case 'openDelete':
      return { ...current, deleteTarget: action.entry, bulkDeleteTargets: [] }
    case 'openBulkDelete':
      return {
        ...current,
        deleteTarget: null,
        bulkDeleteTargets: action.entries,
      }
    case 'closeDelete':
      return { ...current, deleteTarget: null, bulkDeleteTargets: [] }
    case 'deleteEntries': {
      const deletedEntryIds = { ...current.deletedEntryIds }
      for (const entryId of action.entryIds) {
        deletedEntryIds[entryId] = true
      }
      return {
        ...current,
        deleteTarget: null,
        bulkDeleteTargets: [],
        editingEntry:
          current.editingEntry &&
          action.entryIds.includes(current.editingEntry.id)
            ? null
            : current.editingEntry,
        deletedEntryIds,
      }
    }
    case 'setSavePending':
      return { ...current, savePending: action.pending }
    case 'setDeletePending':
      return { ...current, deletePending: action.pending }
  }
}

function createInitialScreenState(): ScreenState {
  return {
    editingEntry: null,
    editingDraft: emptyDraft(),
    entryPatches: {},
    deletedEntryIds: {},
    deleteTarget: null,
    bulkDeleteTargets: [],
    savePending: false,
    deletePending: false,
  }
}

function buildUpdatedAnalyticsEntry(
  entry: AnalyticsTimeEntryRow,
  draft: DraftEntry,
  state: TrackerState,
  dateFormatter: Intl.DateTimeFormat,
): AnalyticsTimeEntryRow {
  const payload = toEntryPayload(draft)
  const project = state.projects.find((item) => item.id === payload.projectId)
  const client = project
    ? state.clients.find((item) => item.id === project.clientId)
    : null
  const tagNames = payload.tagIds.flatMap((tagId) => {
    const tag = state.tags.find((item) => item.id === tagId)
    return tag ? [tag.name] : []
  })
  const effectiveRate = payload.billable ? entry.effectiveRate : null

  return {
    ...entry,
    date: dateFormatter.format(new Date(payload.startedAt)),
    description: payload.description,
    projectId: payload.projectId,
    taskId: payload.taskId,
    projectName: project?.name ?? null,
    clientName: client?.name ?? null,
    tagIds: payload.tagIds,
    tagNames,
    startedAt: payload.startedAt,
    endedAt: payload.endedAt,
    durationSeconds: payload.durationSeconds,
    billable: payload.billable,
    notes: payload.notes,
    billableAmount:
      payload.billable && effectiveRate !== null
        ? (payload.durationSeconds / 3600) * effectiveRate
        : null,
    effectiveRate,
  }
}

export function useMemberEntryEditor({
  detail,
  state,
  refresh,
  onUpdated,
}: {
  detail: {
    timezone: string
    entries: AnalyticsTimeEntryRow[]
    entriesTotal: number
  }
  state: TrackerState
  refresh: () => Promise<void>
  onUpdated: (description: string) => void
}) {
  const publishTaskChange = useTaskSyncPublisher()
  const [screenState, dispatch] = useReducer(
    screenReducer,
    undefined,
    createInitialScreenState,
  )
  const dateFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat('en-CA', {
        timeZone: detail.timezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }),
    [detail.timezone],
  )

  const tableData = useMemo(() => {
    const entries: AnalyticsTimeEntryRow[] = []
    let deletedVisibleCount = 0

    for (const entry of detail.entries) {
      if (screenState.deletedEntryIds[entry.id]) {
        deletedVisibleCount += 1
        continue
      }
      entries.push(screenState.entryPatches[entry.id] ?? entry)
    }

    return {
      entries,
      total: Math.max(0, detail.entriesTotal - deletedVisibleCount),
    }
  }, [
    detail.entries,
    detail.entriesTotal,
    screenState.deletedEntryIds,
    screenState.entryPatches,
  ])

  function setEditingDraft(update: SetStateAction<DraftEntry>) {
    dispatch({ type: 'setEditingDraft', update })
  }

  function openEdit(entry: AnalyticsTimeEntryRow) {
    const project = state.projects.find((p) => p.id === entry.projectId)
    dispatch({
      type: 'startEdit',
      entry: {
        id: entry.id,
        workspaceMemberId: entry.workspaceMemberId,
        description: entry.description,
        projectId: entry.projectId,
        taskId: entry.taskId,
        tagIds: entry.tagIds,
        billable: entry.billable,
        startedAt: entry.startedAt,
        endedAt: entry.endedAt,
        durationSeconds: entry.durationSeconds,
        notes: entry.notes,
        entrySource: null,
      },
      draft: {
        description: entry.description,
        clientId: project?.clientId ?? '',
        projectId: entry.projectId,
        taskId: entry.taskId ?? '',
        tagIds: entry.tagIds,
        billable: entry.billable,
        startedAt: dateTimeLocalValue(new Date(entry.startedAt)),
        endedAt: dateTimeLocalValue(new Date(entry.endedAt ?? Date.now())),
        notes: entry.notes,
      },
    })
  }

  async function saveEdit() {
    const { editingDraft, editingEntry } = screenState
    if (!editingEntry || !editingDraft.description.trim()) return

    dispatch({ type: 'setSavePending', pending: true })
    try {
      const confirmed = await confirmTimeEntryOverlap({
        memberId: editingEntry.workspaceMemberId,
        excludeEntryId: editingEntry.id,
        startedAt: new Date(editingDraft.startedAt).toISOString(),
        endedAt: new Date(editingDraft.endedAt).toISOString(),
      })
      if (!confirmed) return
      await updateWorkspaceMemberEntryFn({
        data: {
          id: editingEntry.id,
          ...toEntryPayload(editingDraft),
        },
      })
      publishTaskChange()
      const currentEntry = tableData.entries.find(
        (entry) => entry.id === editingEntry.id,
      )
      if (currentEntry) {
        dispatch({
          type: 'patchEntry',
          entry: buildUpdatedAnalyticsEntry(
            currentEntry,
            editingDraft,
            state,
            dateFormatter,
          ),
        })
      }
      dispatch({ type: 'closeEdit' })
      await refresh()
      onUpdated(editingDraft.description)
    } catch (err) {
      toast.error('Action failed', {
        description:
          err instanceof Error ? err.message : 'Something went wrong.',
      })
    } finally {
      dispatch({ type: 'setSavePending', pending: false })
    }
  }

  async function deleteEntry() {
    const target = screenState.deleteTarget
    if (!target) return

    dispatch({ type: 'setDeletePending', pending: true })
    try {
      await deleteWorkspaceMemberEntryFn({ data: { id: target.id } })
      publishTaskChange()
      dispatch({ type: 'deleteEntries', entryIds: [target.id] })
      await refresh()
      toast.success('Entry deleted')
    } catch (err) {
      toast.error('Could not delete entry', {
        description:
          err instanceof Error ? err.message : 'Something went wrong.',
      })
    } finally {
      dispatch({ type: 'setDeletePending', pending: false })
    }
  }

  async function bulkDeleteEntries() {
    const targets = screenState.bulkDeleteTargets
    if (targets.length === 0) return

    const ids = targets.map((entry) => entry.id)
    dispatch({ type: 'setDeletePending', pending: true })
    try {
      await bulkDeleteWorkspaceMemberEntriesFn({ data: { ids } })
      publishTaskChange()
      dispatch({ type: 'deleteEntries', entryIds: ids })
      await refresh()
      toast.success(`${ids.length} entries deleted`)
    } catch (err) {
      toast.error('Could not delete selected entries', {
        description:
          err instanceof Error ? err.message : 'Something went wrong.',
      })
    } finally {
      dispatch({ type: 'setDeletePending', pending: false })
    }
  }

  const deleteDescription =
    screenState.deleteTarget?.description.trim() ||
    screenState.deleteTarget?.projectName ||
    screenState.deleteTarget?.date ||
    'this task'
  const bulkDeleteCount = screenState.bulkDeleteTargets.length

  return {
    editingEntry: screenState.editingEntry,
    editingDraft: screenState.editingDraft,
    savePending: screenState.savePending,
    deletePending: screenState.deletePending,
    deleteTarget: screenState.deleteTarget,
    tableData,
    setEditingDraft,
    openEdit,
    closeEdit: () => dispatch({ type: 'closeEdit' }),
    openDelete: (entry: AnalyticsTimeEntryRow) =>
      dispatch({ type: 'openDelete', entry }),
    openBulkDelete: (entries: AnalyticsTimeEntryRow[]) =>
      dispatch({ type: 'openBulkDelete', entries }),
    closeDelete: () => dispatch({ type: 'closeDelete' }),
    saveEdit,
    deleteEntry,
    bulkDeleteEntries,
    deleteDescription,
    bulkDeleteCount,
  }
}
