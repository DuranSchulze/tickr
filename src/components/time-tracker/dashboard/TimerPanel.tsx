import { useMemo, useState } from 'react'
import {
  CircleAlert,
  Loader2,
  MapPin,
  Pencil,
  Play,
  Square,
  Trash2,
} from 'lucide-react'
import { Kbd } from '#/components/ui/kbd'
import type { SearchableItem } from '#/components/ui/searchable-create-popover'
import type { CreateProjectTask } from '../pickers/ClientProjectPicker'
import type { Client, Project, TimeEntry, Tag } from '#/lib/time-tracker/types'
import { ClientProjectPicker } from '../pickers/ClientProjectPicker'
import { TagPicker } from '../pickers/TagPicker'
import { SuspendedClientWarning } from '../catalogs/CatalogFormParts'
import { BillableToggleButton } from './BillableToggleButton'
import { Overtime25ToggleButton } from './Overtime25ToggleButton'
import { DescriptionAutocomplete } from './DescriptionAutocomplete'
import { RunningTimer } from './RunningTimer'
import { PresetDropdown } from './PresetDropdown'
import { TimerMobileControls } from './TimerMobileControls'
import type { EntryLocationCaptureStatus } from '#/lib/time-tracker/device-location'
import {
  isTimeInputMinutes,
  patchDateAndTimeWithMinutes,
  toTimeInputMinutes,
} from '#/lib/time-tracker/entry-timing'

// Small hover hint (same pattern as the pickers' tooltips) that surfaces the
// keyboard shortcut for the timer action buttons.
function ActionHint({ label, shortcut }: { label: string; shortcut: string }) {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute bottom-full right-0 z-50 mb-2 flex items-center whitespace-nowrap rounded-lg border border-stone bg-popover px-2.5 py-1.5 text-xs font-medium text-foreground opacity-0 shadow-[var(--shadow-whisper)] transition-opacity duration-150 group-hover:opacity-100"
    >
      {label}
      <Kbd className="ml-1.5">{shortcut}</Kbd>
    </span>
  )
}

function LocationCaptureStatus({
  status,
}: {
  status: EntryLocationCaptureStatus
}) {
  if (status === 'idle') return null
  const content = {
    locating: {
      label: 'Getting location…',
      icon: (
        <Loader2
          aria-hidden="true"
          className="size-3 motion-safe:animate-spin"
        />
      ),
    },
    attached: {
      label: 'Device estimate attached',
      icon: <MapPin aria-hidden="true" className="size-3" />,
    },
    approximate: {
      label: 'Network estimate attached',
      icon: <MapPin aria-hidden="true" className="size-3" />,
    },
    unavailable: {
      label: 'Unavailable',
      icon: <CircleAlert aria-hidden="true" className="size-3" />,
    },
  }[status]

  return (
    <output
      aria-live="polite"
      className="inline-flex items-center gap-1 text-[11px] font-medium text-smoke"
    >
      {content.icon}
      {content.label}
    </output>
  )
}

export function TimerPanel({
  workspaceId,
  clients,
  projects,
  tags,
  description,
  onDescriptionChange,
  onDescriptionBlur,
  descriptionSuggestions,
  onApplySuggestion,
  clientId,
  onClientIdChange,
  projectId,
  onProjectIdChange,
  taskId,
  onTaskIdChange,
  projectTasks,
  tagIds,
  onTagIdsChange,
  billable,
  onBillableChange,
  overtime25,
  onOvertime25Change,
  onCreateTask,
  onDeleteTask,
  onCreateTag,
  canManageCatalog = true,
  activeEntry,
  startPending,
  stopPending,
  formatTime,
  onApplyPreset,
  onStart,
  onStop,
  onDiscard,
  onUpdateStartedAt,
  locationStatus,
  descriptionDropdownUp = false,
}: {
  workspaceId: string
  clients: Client[]
  projects: Project[]
  tags: SearchableItem[]
  description: string
  onDescriptionChange: (value: string) => void
  onDescriptionBlur?: () => void
  descriptionSuggestions: string[]
  onApplySuggestion: (description: string) => void
  clientId: string
  onClientIdChange: (id: string) => void
  projectId: string
  onProjectIdChange: (id: string) => void
  taskId: string
  onTaskIdChange: (id: string) => void
  projectTasks: Array<{ id: string; projectId: string; name: string }>
  tagIds: string[]
  onTagIdsChange: (ids: string[]) => void
  billable: boolean
  onBillableChange: (next: boolean) => void
  overtime25: boolean
  onOvertime25Change: (next: boolean) => void
  onCreateTask: CreateProjectTask
  onDeleteTask: (id: string) => Promise<void>
  onCreateTag: (name: string, color: string) => Promise<void>
  canManageCatalog?: boolean
  activeEntry: TimeEntry | undefined
  startPending: boolean
  stopPending: boolean
  formatTime: (seconds: number) => string
  onApplyPreset: (preset: {
    clientId: string
    projectId: string
    taskId: string
    tagIds: string[]
    billable: boolean
  }) => void
  onStart: () => void
  onStop: () => void
  onDiscard: () => void
  onUpdateStartedAt: (iso: string) => void
  locationStatus: EntryLocationCaptureStatus
  descriptionDropdownUp?: boolean
}) {
  const [editStarted, setEditStarted] = useState(false)
  const [draftStarted, setDraftStarted] = useState('')

  function openStartedEdit() {
    if (!activeEntry) return
    setDraftStarted(toTimeInputMinutes(activeEntry.startedAt))
    setEditStarted(true)
  }

  function commitStartedAt() {
    setEditStarted(false)
    if (!activeEntry || !isTimeInputMinutes(draftStarted)) return
    const updated = new Date(
      patchDateAndTimeWithMinutes(
        activeEntry.startedAt,
        new Date(activeEntry.startedAt),
        draftStarted,
      ),
    )
    if (updated >= new Date()) return
    onUpdateStartedAt(updated.toISOString())
  }
  const selectableClients = useMemo(
    () => clients.filter((c) => c.clientStatus !== 'INACTIVE'),
    [clients],
  )
  const selectedClient = useMemo(
    () => clients.find((c) => c.id === clientId),
    [clients, clientId],
  )

  const stopBlocked =
    !!activeEntry &&
    (!description.trim() ||
      !clientId ||
      !projectId ||
      tagIds.filter(Boolean).length === 0)

  const stopBlockedReason = activeEntry
    ? !description.trim()
      ? 'Add a task description before stopping.'
      : !clientId || !projectId
        ? 'Pick a client and project before stopping.'
        : tagIds.filter(Boolean).length === 0
          ? 'Add at least one tag before stopping.'
          : ''
    : ''

  return (
    <div className="grid min-w-0 gap-3">
      <div className="grid min-w-0 grid-cols-1 gap-2">
        <div className="flex min-w-0 items-center sm:p-1 rounded-full border border-stone bg-eggshell transition-shadow focus-within:border-primary/60 focus-within:shadow-[0_0_0_3px_color-mix(in_oklab,var(--color-primary)_12%,transparent)]">
          <div className="h-control min-w-0 flex-1">
            <DescriptionAutocomplete
              value={description}
              onChange={onDescriptionChange}
              onBlur={onDescriptionBlur}
              suggestions={descriptionSuggestions}
              onApplySuggestion={onApplySuggestion}
              onSubmit={activeEntry ? onStop : onStart}
              bare
              dropdownUp={descriptionDropdownUp}
            />
          </div>
          <button
            type="button"
            onClick={activeEntry ? onStop : onStart}
            disabled={activeEntry ? stopPending || stopBlocked : startPending}
            title={stopBlocked ? stopBlockedReason : undefined}
            className={`hidden h-control shrink-0 sm:inline-flex items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-warm-taupe disabled:text-smoke ${
              activeEntry
                ? 'bg-destructive text-destructive-foreground hover:bg-destructive/90'
                : 'bg-primary-action text-primary-action-foreground hover:bg-primary-action/85'
            }`}
          >
            {activeEntry ? (
              stopPending ? (
                <Loader2
                  aria-hidden="true"
                  className="size-4 motion-safe:animate-spin"
                />
              ) : (
                <Square aria-hidden="true" className="size-4 fill-current" />
              )
            ) : startPending ? (
              <Loader2
                aria-hidden="true"
                className="size-4 motion-safe:animate-spin"
              />
            ) : (
              <Play aria-hidden="true" className="size-4" />
            )}
            {activeEntry ? 'Stop timer' : 'Start timer'}
            <Kbd className="hidden bg-transparent text-current opacity-70 shadow-none lg:inline-flex">
              ↵
            </Kbd>
          </button>
        </div>

        <div className="hidden min-w-0 items-center gap-2 sm:flex">
          <div className="flex h-control min-w-0 flex-[3] focus-within:ring-2 focus-within:ring-ring overflow-hidden rounded-full border border-stone bg-eggshell">
            <ClientProjectPicker
              clients={selectableClients}
              projects={projects}
              tasks={projectTasks}
              clientId={clientId}
              projectId={projectId}
              taskId={taskId}
              onChange={(cid, pid, tid) => {
                onClientIdChange(cid)
                onProjectIdChange(pid)
                onTaskIdChange(tid ?? '')
              }}
              onCreateTask={onCreateTask}
              onDeleteTask={onDeleteTask}
              bare
            />
          </div>

          <div className="flex h-control min-w-0 flex-[2] focus-within:ring-2 focus-within:ring-ring overflow-hidden rounded-full border border-stone bg-eggshell">
            <TagPicker
              tags={tags}
              value={tagIds}
              onChange={onTagIdsChange}
              onCreate={canManageCatalog ? onCreateTag : undefined}
              bare
            />
          </div>

          <div className="flex shrink-0 items-center gap-1 rounded-full ring-1 ring-inset ring-stone">
            <BillableToggleButton
              pressed={billable}
              onPressedChange={onBillableChange}
              className="size-control"
            />
            <Overtime25ToggleButton
              pressed={overtime25}
              onPressedChange={onOvertime25Change}
              className="size-control"
            />
            <PresetDropdown
              workspaceId={workspaceId}
              clientId={clientId}
              projectId={projectId}
              taskId={taskId}
              tagIds={tagIds}
              billable={billable}
              clients={clients}
              projects={projects}
              projectTasks={projectTasks}
              tags={tags as Tag[]}
              onApplyPreset={onApplyPreset}
              bare
            />
          </div>
        </div>
      </div>

      {selectedClient?.clientStatus === 'SUSPENDED' && (
        <div className="hidden sm:block">
          <SuspendedClientWarning clientName={selectedClient.name} />
        </div>
      )}

      <TimerMobileControls
        workspaceId={workspaceId}
        clients={clients}
        projects={projects}
        projectTasks={projectTasks}
        tags={tags}
        clientId={clientId}
        projectId={projectId}
        taskId={taskId}
        tagIds={tagIds}
        billable={billable}
        canManageCatalog={canManageCatalog}
        activeEntry={activeEntry}
        startPending={startPending}
        stopPending={stopPending}
        stopBlocked={stopBlocked}
        stopBlockedReason={stopBlockedReason}
        onClientIdChange={onClientIdChange}
        onProjectIdChange={onProjectIdChange}
        onTaskIdChange={onTaskIdChange}
        onTagIdsChange={onTagIdsChange}
        onBillableChange={onBillableChange}
        overtime25={overtime25}
        onOvertime25Change={onOvertime25Change}
        onCreateTask={onCreateTask}
        onDeleteTask={onDeleteTask}
        onCreateTag={onCreateTag}
        onApplyPreset={onApplyPreset}
        onStart={onStart}
        onStop={onStop}
      />

      {stopBlocked && (
        <p role="status" className="m-0 text-xs font-bold text-destructive">
          {stopBlockedReason}
        </p>
      )}

      {activeEntry && (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl bg-primary/10 px-3 py-2 sm:px-4">
          <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
            <p className="m-0 inline-flex items-center gap-2 text-sm font-semibold text-foreground">
              <span
                aria-hidden="true"
                className="size-2 rounded-full bg-primary motion-safe:animate-pulse"
              />
              Running now
            </p>
            {/* Editable start time */}
            <div className="flex min-h-control items-center gap-2 text-xs text-smoke">
              <span>Started at</span>
              {editStarted ? (
                <input
                  type="time"
                  name="startedAt"
                  autoComplete="off"
                  step="60"
                  className="h-control w-[7.375rem] rounded-md border border-stone bg-eggshell px-2 text-sm font-semibold tabular-nums text-foreground outline-none transition-colors hover:border-stone/80 focus:border-primary focus:bg-eggshell focus:ring-2 focus:ring-primary/15"
                  value={draftStarted}
                  onChange={(e) => setDraftStarted(e.target.value)}
                  onBlur={commitStartedAt}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitStartedAt()
                    if (e.key === 'Escape') setEditStarted(false)
                  }}
                  aria-label="Started at"
                />
              ) : (
                <button
                  type="button"
                  onClick={openStartedEdit}
                  className="inline-flex h-control items-center gap-2 rounded-md border border-stone bg-eggshell px-2 text-sm font-semibold tabular-nums text-foreground outline-none transition-colors hover:border-stone/80 focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/15"
                  aria-label="Edit start time"
                  title="Edit start time"
                >
                  <span>
                    {new Date(activeEntry.startedAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                  <Pencil
                    aria-hidden="true"
                    className="size-3 shrink-0 text-smoke"
                  />
                </button>
              )}
            </div>
            <LocationCaptureStatus status={locationStatus} />
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <RunningTimer entry={activeEntry} formatTime={formatTime} />
            <button
              type="button"
              onClick={onDiscard}
              disabled={stopPending}
              aria-label="Discard timer (Esc)"
              className="group relative grid size-control place-items-center rounded-full text-destructive transition-colors hover:bg-destructive/10 focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Trash2 aria-hidden="true" className="size-4" />
              <ActionHint label="Discard" shortcut="Esc" />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
