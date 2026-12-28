import { useMemo } from 'react'
import { Loader2, Play, Square } from 'lucide-react'
import type { SearchableItem } from '#/components/ui/searchable-create-popover'
import type { CreateProjectTask } from '../pickers/ClientProjectPicker'
import type { Client, Project, Tag, TimeEntry } from '#/lib/time-tracker/types'
import { ClientProjectPicker } from '../pickers/ClientProjectPicker'
import { TagPicker } from '../pickers/TagPicker'
import { SuspendedClientWarning } from '../catalogs/CatalogFormParts'
import { BillableToggleButton } from './BillableToggleButton'
import { Overtime25ToggleButton } from './Overtime25ToggleButton'
import { PresetDropdown } from './PresetDropdown'

export function TimerMobileControls({
  workspaceId,
  clients,
  projects,
  projectTasks,
  tags,
  clientId,
  projectId,
  taskId,
  tagIds,
  billable,
  canManageCatalog,
  activeEntry,
  startPending,
  stopPending,
  stopBlocked,
  stopBlockedReason,
  onClientIdChange,
  onProjectIdChange,
  onTaskIdChange,
  onTagIdsChange,
  onBillableChange,
  overtime25,
  onOvertime25Change,
  onCreateTask,
  onDeleteTask,
  onCreateTag,
  onApplyPreset,
  onStart,
  onStop,
}: {
  workspaceId: string
  clients: Client[]
  projects: Project[]
  projectTasks: Array<{ id: string; projectId: string; name: string }>
  tags: SearchableItem[]
  clientId: string
  projectId: string
  taskId: string
  tagIds: string[]
  billable: boolean
  canManageCatalog: boolean
  activeEntry: TimeEntry | undefined
  startPending: boolean
  stopPending: boolean
  stopBlocked: boolean
  stopBlockedReason: string
  onClientIdChange: (id: string) => void
  onProjectIdChange: (id: string) => void
  onTaskIdChange: (id: string) => void
  onTagIdsChange: (ids: string[]) => void
  onBillableChange: (next: boolean) => void
  overtime25: boolean
  onOvertime25Change: (next: boolean) => void
  onCreateTask: CreateProjectTask
  onDeleteTask: (id: string) => Promise<void>
  onCreateTag: (name: string, color: string) => Promise<void>
  onApplyPreset: (preset: {
    clientId: string
    projectId: string
    taskId: string
    tagIds: string[]
    billable: boolean
  }) => void
  onStart: () => void
  onStop: () => void
}) {
  const selectableClients = useMemo(
    () => clients.filter((c) => c.clientStatus !== 'INACTIVE'),
    [clients],
  )
  const selectedClient = useMemo(
    () => clients.find((c) => c.id === clientId),
    [clients, clientId],
  )

  return (
    <div className="grid min-w-0 grid-cols-1 gap-2 sm:hidden">
      <div className="grid min-w-0 grid-cols-1 gap-2">
        <div className="grid min-w-0 grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-2">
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
            wrap="stacked"
          />
          <TagPicker
            tags={tags}
            value={tagIds}
            onChange={onTagIdsChange}
            onCreate={canManageCatalog ? onCreateTag : undefined}
            wrap
          />
        </div>
        {selectedClient?.clientStatus === 'SUSPENDED' && (
          <SuspendedClientWarning clientName={selectedClient.name} />
        )}
        <div className="flex min-h-control items-center gap-2 rounded-md border border-stone bg-eggshell px-3">
          <span className="min-w-0 text-sm font-semibold text-foreground">
            Billable
          </span>
          <BillableToggleButton
            pressed={billable}
            onPressedChange={onBillableChange}
            className="ml-auto size-control"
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

      <button
        type="button"
        onClick={activeEntry ? onStop : onStart}
        disabled={activeEntry ? stopPending || stopBlocked : startPending}
        title={stopBlocked ? stopBlockedReason : undefined}
        className={`inline-flex h-control w-full items-center justify-center gap-2 rounded-full px-4 text-sm font-bold transition-colors disabled:cursor-not-allowed disabled:bg-warm-taupe disabled:text-smoke ${
          activeEntry
            ? 'bg-destructive text-destructive-foreground'
            : 'bg-primary-action text-primary-action-foreground hover:bg-primary-action/85'
        }`}
      >
        {activeEntry ? (
          stopPending ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Square className="size-4 fill-current" />
          )
        ) : startPending ? (
          <Loader2 className="size-4 animate-spin" />
        ) : (
          <Play className="size-4" />
        )}
        {activeEntry ? 'Stop' : 'Start'}
      </button>
    </div>
  )
}
