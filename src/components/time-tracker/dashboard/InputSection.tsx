import { useState, useCallback, useId } from 'react'
import { Play, Pencil } from 'lucide-react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import type { SearchableItem } from '#/components/ui/searchable-create-popover'
import type { Client, Project, TimeEntry } from '#/lib/time-tracker/types'
import { ManualEntryPanel } from './ManualEntryPanel'
import { TimerPanel } from './TimerPanel'
import type { DraftEntry } from '#/lib/time-tracker/entry-draft'
import type { CreateProjectTask } from '../pickers/ClientProjectPicker'
import type { EntryLocationCaptureStatus } from '#/lib/time-tracker/device-location'

export function InputSection({
  workspaceId,
  clients,
  projects,
  tags,
  // timer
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
  activeEntry,
  onApplyPreset,
  onStart,
  onStop,
  onDiscard,
  onUpdateStartedAt,
  locationStatus,
  // manual
  draft,
  setDraft,
  onAddManual,
  // shared

  onCreateTask,
  onDeleteTask,
  onCreateTag,
  canManageCatalog = true,
  pending,
  startPending,
  stopPending,
  formatTime,
  descriptionDropdownUp = false,
}: {
  workspaceId: string
  clients: Client[]
  projects: Project[]
  tags: SearchableItem[]
  description: string
  onDescriptionChange: (v: string) => void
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
  activeEntry: TimeEntry | undefined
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
  draft: DraftEntry
  setDraft: (draft: DraftEntry) => void
  onAddManual: () => void

  onCreateTask: CreateProjectTask
  onDeleteTask: (id: string) => Promise<void>
  onCreateTag: (name: string, color: string) => Promise<void>
  canManageCatalog?: boolean
  pending: boolean
  startPending: boolean
  stopPending: boolean
  formatTime: (seconds: number) => string
  descriptionDropdownUp?: boolean
}) {
  const [mode, setMode] = useState<'timer' | 'manual'>('timer')
  const id = useId()
  const reducedMotion = useReducedMotion()
  const effectiveMode = activeEntry ? 'timer' : mode

  const applyPresetToDraft = useCallback(
    (preset: {
      clientId: string
      projectId: string
      taskId: string
      tagIds: string[]
      billable: boolean
    }) => {
      setDraft({
        ...draft,
        clientId: preset.clientId,
        projectId: preset.projectId,
        taskId: preset.taskId || '',
        tagIds: preset.tagIds,
        billable: preset.billable,
      })
    },
    [draft, setDraft],
  )

  const modeTabClass = (selected: boolean, disabled = false) =>
    `inline-flex h-control touch-manipulation items-center justify-center gap-1.5 rounded-full px-2 sm:px-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
      disabled
        ? 'cursor-not-allowed text-smoke/50'
        : selected
          ? 'bg-eggshell text-foreground ring-1 ring-stone'
          : 'text-smoke hover:text-foreground'
    }`

  const modeToggle = (
    <div
      className="grid w-full grid-cols-2 items-center sm:inline-flex sm:w-fit rounded-full border border-stone bg-warm-taupe p-1"
      role="tablist"
      aria-label="Entry mode"
      onKeyDown={(event) => {
        if (activeEntry) return
        const { key } = event
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key)) return
        event.preventDefault()
        const manual =
          key === 'End' || (key !== 'Home' && effectiveMode === 'timer')
        setMode(manual ? 'manual' : 'timer')
        event.currentTarget.querySelectorAll('button')[manual ? 1 : 0].focus()
      }}
    >
      <button
        type="button"
        onClick={() => setMode('timer')}
        role="tab"
        id={`${id}-timer`}
        aria-controls={`${id}-panel`}
        tabIndex={effectiveMode === 'timer' ? 0 : -1}
        aria-selected={effectiveMode === 'timer'}
        className={modeTabClass(effectiveMode === 'timer')}
      >
        <Play aria-hidden="true" className="size-3.5" />
        Timer
      </button>
      <button
        type="button"
        onClick={() => setMode('manual')}
        role="tab"
        id={`${id}-manual`}
        aria-controls={`${id}-panel`}
        tabIndex={effectiveMode === 'manual' ? 0 : -1}
        aria-selected={effectiveMode === 'manual'}
        title={activeEntry ? 'Stop the timer first' : undefined}
        disabled={!!activeEntry}
        className={modeTabClass(effectiveMode === 'manual', !!activeEntry)}
      >
        <Pencil aria-hidden="true" className="size-3.5" />
        Manual entry
      </button>
    </div>
  )

  return (
    <section className="grid min-w-0 grid-cols-1 gap-3 rounded-[20px] border border-stone bg-eggshell p-3 sm:p-4">
      {modeToggle}
      <div
        role="tabpanel"
        id={`${id}-panel`}
        aria-labelledby={`${id}-${effectiveMode}`}
        className="min-w-0"
      >
        <AnimatePresence initial={false} mode="wait">
          {effectiveMode === 'timer' && (
            <motion.div
              key="timer"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{
                duration: reducedMotion ? 0 : 0.18,
                ease: 'easeInOut',
              }}
            >
              <TimerPanel
                workspaceId={workspaceId}
                clients={clients}
                projects={projects}
                tags={tags}
                description={description}
                onDescriptionChange={onDescriptionChange}
                onDescriptionBlur={onDescriptionBlur}
                descriptionSuggestions={descriptionSuggestions}
                onApplySuggestion={onApplySuggestion}
                clientId={clientId}
                onClientIdChange={onClientIdChange}
                projectId={projectId}
                onProjectIdChange={onProjectIdChange}
                taskId={taskId}
                onTaskIdChange={onTaskIdChange}
                projectTasks={projectTasks}
                tagIds={tagIds}
                onTagIdsChange={onTagIdsChange}
                billable={billable}
                onBillableChange={onBillableChange}
                overtime25={overtime25}
                onOvertime25Change={onOvertime25Change}
                onCreateTask={onCreateTask}
                onDeleteTask={onDeleteTask}
                onCreateTag={onCreateTag}
                canManageCatalog={canManageCatalog}
                activeEntry={activeEntry}
                startPending={startPending}
                stopPending={stopPending}
                formatTime={formatTime}
                onApplyPreset={onApplyPreset}
                onStart={onStart}
                onStop={onStop}
                onDiscard={onDiscard}
                onUpdateStartedAt={onUpdateStartedAt}
                locationStatus={locationStatus}
                descriptionDropdownUp={descriptionDropdownUp}
              />
            </motion.div>
          )}

          {effectiveMode === 'manual' && (
            <motion.div
              key="manual"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{
                duration: reducedMotion ? 0 : 0.18,
                ease: 'easeInOut',
              }}
            >
              <ManualEntryPanel
                workspaceId={workspaceId}
                draft={draft}
                setDraft={setDraft}
                clients={clients}
                projects={projects}
                projectTasks={projectTasks}
                tags={tags}
                onCreateTask={onCreateTask}
                onDeleteTask={onDeleteTask}
                onCreateTag={onCreateTag}
                onApplyPreset={applyPresetToDraft}
                canManageCatalog={canManageCatalog}
                pending={pending}
                onSubmit={onAddManual}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </section>
  )
}
