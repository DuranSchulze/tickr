import { Fragment, useMemo } from 'react'
import { ChevronDown, ChevronRight, Copy, Play } from 'lucide-react'
import { toast } from '#/lib/toast'
import { getEntrySeconds } from '#/lib/time-tracker/store'
import { getFormatterLiveTickMs } from '#/lib/time-tracker/useTimeFormat'
import type { Project, TimeEntry, ViewMode } from '#/lib/time-tracker/types'
import type { SearchableItem } from '#/components/ui/searchable-create-popover'
import {
  Table,
  TableBody,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import {
  getDayKind,
  minimumSecondsFor,
  readDailyReportConfig,
} from '#/lib/time-tracker/daily-report'
import { EntryCard } from './EntryCard'
import { EntryRow } from './EntryRow'
import type { DayGroup, TaskGroup } from './entries-grouping'
import { useNowTick } from './hooks/useNowTick'
import { useIsDesktop } from './hooks/useIsDesktop'
import { useStableCallback } from './hooks/useStableCallback'
import { useHolidays } from './hooks/useHolidays'

// ─── Shared types ────────────────────────────────────────────────────────────

type InlinePatch = Partial<
  Pick<
    TimeEntry,
    | 'description'
    | 'billable'
    | 'projectId'
    | 'taskId'
    | 'tagIds'
    | 'startedAt'
    | 'endedAt'
  >
>

type ClientItem = { id: string; name: string; clientStatus: string }

function formatShortDate(date: Date): string {
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  })
}

function formatTimeDisplay(iso: string): string {
  return new Date(iso).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  })
}

function formatDtrTime(date: Date): string {
  return date.toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  })
}

function formatDtrDuration(totalSeconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(totalSeconds))
  const hours = Math.floor(safeSeconds / 3600)
  const minutes = Math.floor((safeSeconds % 3600) / 60)
  const seconds = safeSeconds % 60
  return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

function formatDtrDate(date: Date): string {
  return date.toLocaleDateString(undefined, {
    month: 'long',
    day: 'numeric',
  })
}

function formatDtrDay(date: Date): string {
  return date.toLocaleDateString(undefined, { weekday: 'long' })
}

function getDayEntries(group: DayGroup) {
  return group.taskGroups.flatMap((taskGroup) => taskGroup.entries)
}

function getDayDtrRow(group: DayGroup, runningEntry?: TimeEntry | null) {
  const entries = getDayEntries(group)
  // The running entry is pinned outside the task groups, so include it here —
  // otherwise a group holding only the pinned row copies "Invalid Date" rows.
  if (runningEntry && !entries.some((entry) => entry.id === runningEntry.id)) {
    entries.push(runningEntry)
  }
  if (entries.length === 0) return ''

  const now = new Date()
  // Single pass for both bounds (spreading into Math.min/Math.max is
  // argument-count limited and built two throwaway arrays) and the total.
  let firstMs = Infinity
  let lastMs = -Infinity
  let totalSeconds = 0
  for (const entry of entries) {
    const startMs = new Date(entry.startedAt).getTime()
    const endMs = entry.endedAt
      ? new Date(entry.endedAt).getTime()
      : now.getTime()
    if (startMs < firstMs) firstMs = startMs
    if (endMs > lastMs) lastMs = endMs
    totalSeconds += entry.endedAt
      ? entry.durationSeconds
      : getEntrySeconds(entry, now.getTime())
  }
  const firstStart = new Date(firstMs)
  const lastEnd = new Date(lastMs)

  return [
    formatDtrDate(firstStart),
    formatDtrDay(firstStart),
    formatDtrTime(firstStart),
    formatDtrTime(lastEnd),
    formatDtrDuration(totalSeconds),
    'WORK',
  ].join('\t')
}

async function writeClipboardText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return
  } catch {
    // Fall through to the textarea fallback for stricter browser contexts.
  }

  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.setAttribute('readonly', '')
  textarea.style.position = 'fixed'
  textarea.style.top = '-9999px'
  textarea.style.opacity = '0'
  document.body.appendChild(textarea)
  textarea.select()
  const copied = document.execCommand('copy')
  document.body.removeChild(textarea)
  if (!copied) throw new Error('Copy command failed')
}

async function copyDayDtrRow(group: DayGroup, runningEntry?: TimeEntry | null) {
  try {
    await writeClipboardText(getDayDtrRow(group, runningEntry))
    toast.success('DTR row copied')
  } catch {
    toast.error('Could not copy DTR row')
  }
}

const DAY_RULES = readDailyReportConfig({})
const NO_HOLIDAYS = new Set<string>()

function todayKey() {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/**
 * Weekday status against the daily minimum. Today is left to the header's
 * progress strip, and weekends stay quiet because Saturday only counts for
 * people who worked the previous Saturday.
 */
function DayStatusPill({
  dateKey,
  completedSeconds,
  expectedDailyHours,
  isHoliday,
}: {
  dateKey: string
  completedSeconds: number
  expectedDailyHours: number
  isHoliday: boolean
}) {
  // Holidays are rest days: never flag them as "Short".
  if (isHoliday) return null
  if (getDayKind(dateKey, NO_HOLIDAYS) !== 'weekday') return null
  const minimum = minimumSecondsFor('weekday', DAY_RULES, expectedDailyHours)
  const met = completedSeconds >= minimum
  if (minimum === 0 || (!met && dateKey === todayKey())) return null
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${
        met
          ? 'bg-emerald-600/10 text-emerald-700 dark:text-emerald-400'
          : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
      }`}
    >
      {met ? 'Complete' : 'Short'}
    </span>
  )
}

/**
 * Informational holiday label (TIM-24). Text, not colour alone; time can
 * still be logged on a holiday.
 */
function HolidayBadge({ name }: { name: string }) {
  return (
    <span
      className="inline-flex min-w-0 max-w-full shrink items-center truncate rounded-full bg-sky-600/10 px-2 py-0.5 text-[11px] font-semibold text-sky-800 dark:text-sky-300"
      title={`Holiday: ${name}`}
    >
      <span className="truncate">Holiday · {name}</span>
    </span>
  )
}

function DayGroupHeaderRow({
  group,
  view,
  entryCount,
  dayCollapsed,
  runningEntry,
  expectedDailyHours,
  holidayName,
  formatTime,
  onToggle,
}: {
  group: DayGroup
  view?: ViewMode
  entryCount: number
  dayCollapsed: boolean
  expectedDailyHours: number
  holidayName?: string | null
  runningEntry?: TimeEntry | null
  formatTime: (seconds: number) => string
  onToggle: () => void
}) {
  const copyButton = (
    <button
      type="button"
      onClick={() => void copyDayDtrRow(group, runningEntry)}
      className="inline-flex size-11 shrink-0 items-center justify-center rounded-full border border-stone text-smoke transition-colors hover:bg-accent hover:text-foreground max-sm:absolute max-sm:end-3 max-sm:top-3 sm:size-8"
      title="Copy DTR row for Google Sheets"
      aria-label="Copy DTR row for Google Sheets"
    >
      <Copy aria-hidden="true" className="size-3.5" />
    </button>
  )

  if (view === 'day') {
    return (
      <div className="relative grid w-full min-w-0 grid-cols-1 gap-2 bg-warm-taupe/30 px-3 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:px-4">
        <div className="flex min-w-0 flex-1 items-center gap-3 max-sm:min-h-11 max-sm:me-14">
          <span className="min-w-0 truncate text-sm font-bold text-foreground">
            {group.label}
          </span>
          <span className="shrink-0 text-xs text-smoke">
            {entryCount} {entryCount === 1 ? 'entry' : 'entries'}
          </span>
        </div>
        <div className="flex min-w-0 items-center justify-end gap-2">
          {holidayName && <HolidayBadge name={holidayName} />}
          <DayStatusPill
            dateKey={group.dateKey}
            completedSeconds={group.completedSeconds}
            expectedDailyHours={expectedDailyHours}
            isHoliday={!!holidayName}
          />
          {copyButton}
          <LiveGroupTotal
            completedSeconds={group.completedSeconds}
            runningEntry={runningEntry ?? null}
            formatTime={formatTime}
          />
        </div>
      </div>
    )
  }

  return (
    <div className="relative grid w-full min-w-0 grid-cols-1 gap-2 bg-warm-taupe/30 px-3 py-3 transition-colors hover:bg-warm-taupe/50 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:px-4">
      <button
        type="button"
        onClick={onToggle}
        className="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left max-sm:me-14 sm:min-h-6"
      >
        <span className="shrink-0">
          {dayCollapsed ? (
            <ChevronRight className="size-4 text-smoke" />
          ) : (
            <ChevronDown className="size-4 text-smoke" />
          )}
        </span>
        <span className="min-w-0 truncate text-sm font-bold text-foreground">
          {group.label}
        </span>
        <span className="shrink-0 text-xs text-smoke">
          {entryCount} {entryCount === 1 ? 'entry' : 'entries'}
          {group.taskGroups.length > 1 && (
            <span className="ml-1 text-smoke/60">
              · {group.taskGroups.length} tasks
            </span>
          )}
        </span>
      </button>
      <div className="flex min-w-0 items-center justify-end gap-2">
        {holidayName && <HolidayBadge name={holidayName} />}
        <DayStatusPill
          dateKey={group.dateKey}
          completedSeconds={group.completedSeconds}
          expectedDailyHours={expectedDailyHours}
          isHoliday={!!holidayName}
        />
        {copyButton}
        <LiveGroupTotal
          completedSeconds={group.completedSeconds}
          runningEntry={runningEntry ?? null}
          formatTime={formatTime}
        />
      </div>
    </div>
  )
}

function isSameLocalDate(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

function getTaskGroupTimeBounds(group: TaskGroup) {
  const starts = group.entries.map((entry) => new Date(entry.startedAt))
  const endedEntries = group.entries.filter((entry) => !!entry.endedAt)
  const start = new Date(Math.min(...starts.map((date) => date.getTime())))
  const end = group.runningEntry
    ? null
    : endedEntries.length > 0
      ? new Date(
          Math.max(
            ...endedEntries.map((entry) => new Date(entry.endedAt!).getTime()),
          ),
        )
      : null

  return { start, end }
}

// ─── Live total (ticks when a timer is running) ───────────────────────────────

export function LiveGroupTotal({
  completedSeconds,
  runningEntry,
  formatTime,
}: {
  completedSeconds: number
  runningEntry: TimeEntry | null
  formatTime: (seconds: number) => string
}) {
  const tick = useNowTick(
    runningEntry ? getFormatterLiveTickMs(formatTime) : null,
  )
  const total =
    completedSeconds + (runningEntry ? getEntrySeconds(runningEntry, tick) : 0)
  return (
    <span className="shrink-0 text-sm font-bold tabular-nums text-foreground">
      {formatTime(total)}
    </span>
  )
}

function GroupTimeSummary({ group }: { group: TaskGroup }) {
  const { start, end } = getTaskGroupTimeBounds(group)
  const spansDates = !!end && !isSameLocalDate(start, end)
  const startLabel = spansDates
    ? `${formatShortDate(start)} ${formatTimeDisplay(start.toISOString())}`
    : formatTimeDisplay(start.toISOString())
  const endLabel = group.runningEntry
    ? 'now'
    : end
      ? spansDates
        ? `${formatShortDate(end)} ${formatTimeDisplay(end.toISOString())}`
        : formatTimeDisplay(end.toISOString())
      : '—'

  return (
    <div className="grid justify-items-end gap-0.5 text-xs leading-tight tabular-nums">
      <span className="font-semibold text-foreground">{startLabel}</span>
      <span className="text-smoke">{endLabel}</span>
    </div>
  )
}

// ─── Task group header row (desktop table) ────────────────────────────────────

function TaskGroupHeaderRow({
  group,
  projects,
  formatTime,
  isExpanded,
  onToggle,
  onResume,
}: {
  group: TaskGroup
  projects: Project[]
  formatTime: (seconds: number) => string
  isExpanded: boolean
  onToggle: () => void
  onResume: () => void
}) {
  const project = projects.find((p) => p.id === group.projectId)
  const affectedCount = group.affectedCount

  return (
    <TableRow
      className="cursor-pointer bg-warm-taupe/30 transition-colors hover:bg-warm-taupe/50"
      onClick={onToggle}
    >
      {/* Task details + count + expand toggle */}
      <td className="px-4 py-3 w-[44%]">
        <div className="flex min-w-0 items-start gap-2">
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation()
              onToggle()
            }}
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-stone text-smoke transition-colors hover:bg-accent hover:text-foreground"
            aria-label={
              isExpanded ? 'Collapse task group' : 'Expand task group'
            }
            title={isExpanded ? 'Collapse task group' : 'Expand task group'}
          >
            {isExpanded ? (
              <ChevronDown className="size-4" />
            ) : (
              <ChevronRight className="size-4" />
            )}
          </button>
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-2">
              <span className="truncate text-sm font-semibold text-foreground">
                {group.description || (
                  <span className="text-smoke font-normal">No description</span>
                )}
              </span>
              <span
                className="shrink-0 rounded-full bg-warm-taupe px-2 py-0.5 text-xs font-bold text-graphite"
                title={`${group.entries.length} similar records`}
              >
                ×{group.entries.length}
              </span>
              {affectedCount > 0 && (
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation()
                    if (!isExpanded) onToggle()
                  }}
                  className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-bold text-amber-700 dark:text-amber-300"
                >
                  {affectedCount} need{affectedCount === 1 ? 's' : ''} review
                </button>
              )}
            </div>
            <div className="mt-1 flex min-w-0 flex-wrap items-center gap-2 text-xs text-smoke">
              {project ? (
                <span className="inline-flex min-w-0 max-w-full items-center gap-1.5">
                  <span
                    className="size-2 shrink-0 rounded-full"
                    style={{ backgroundColor: project.color }}
                  />
                  <span className="truncate">{project.name}</span>
                </span>
              ) : (
                <span>No project</span>
              )}
              <span className="text-smoke/60">·</span>
              <span>
                {group.tagIds.length} tag{group.tagIds.length !== 1 ? 's' : ''}
              </span>
              <span className="text-smoke/60">·</span>
              <span>Grouped task</span>
            </div>
          </div>
        </div>
      </td>

      {/* Billable */}
      <td className="px-2 py-3 w-[6%] text-center">
        {group.billable && (
          <span className="text-xs font-bold text-primary">$</span>
        )}
      </td>

      {/* Time (per-entry only) */}
      <td className="px-2 py-3 w-[28%] text-center">
        <GroupTimeSummary group={group} />
      </td>

      {/* Duration */}
      <td className="px-2 py-3 w-[12%] text-right">
        <LiveGroupTotal
          completedSeconds={group.completedSeconds}
          runningEntry={group.runningEntry}
          formatTime={formatTime}
        />
      </td>

      {/* Resume */}
      <td className="px-2 py-3 w-[10%]" onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onResume}
            title="Resume this task"
            className="rounded-full border border-stone p-1.5 text-primary transition-colors hover:bg-warm-taupe disabled:cursor-not-allowed disabled:opacity-50"
            aria-label="Resume task"
          >
            <Play className="size-3.5" />
          </button>
        </div>
      </td>
    </TableRow>
  )
}

// ─── Task group header card (mobile) ─────────────────────────────────────────

function TaskGroupHeaderCard({
  group,
  projects,
  tags,
  formatTime,
  isExpanded,
  onToggle,
  onResume,
}: {
  group: TaskGroup
  projects: Project[]
  tags: SearchableItem[]
  formatTime: (seconds: number) => string
  isExpanded: boolean
  onToggle: () => void
  onResume: () => void
}) {
  const project = projects.find((p) => p.id === group.projectId)
  const affectedCount = group.affectedCount
  const entryTags = tags.filter((t) => group.tagIds.includes(t.id))
  const tick = useNowTick(
    group.runningEntry ? getFormatterLiveTickMs(formatTime) : null,
  )
  const totalSeconds =
    group.completedSeconds +
    (group.runningEntry ? getEntrySeconds(group.runningEntry, tick) : 0)
  const { start, end } = getTaskGroupTimeBounds(group)
  const spansDates = !!end && !isSameLocalDate(start, end)
  const timeSummary = `${spansDates ? `${formatShortDate(start)} ` : ''}${formatTimeDisplay(start.toISOString())} - ${
    group.runningEntry
      ? 'now'
      : end
        ? `${spansDates ? `${formatShortDate(end)} ` : ''}${formatTimeDisplay(end.toISOString())}`
        : '—'
  }`

  return (
    <div className="min-w-0 overflow-hidden rounded-xl border border-stone bg-warm-taupe/30">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full min-w-0 items-center justify-between gap-3 px-3 py-2.5 text-left"
      >
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-stone text-smoke">
            {isExpanded ? (
              <ChevronDown className="size-4" />
            ) : (
              <ChevronRight className="size-4" />
            )}
          </span>
          <span className="truncate font-semibold text-foreground">
            {group.description || (
              <span className="text-smoke">No description</span>
            )}
          </span>
          <span
            className="shrink-0 rounded-full bg-warm-taupe px-2 py-0.5 text-xs font-bold text-graphite"
            title={`${group.entries.length} similar records`}
          >
            ×{group.entries.length}
          </span>
          {affectedCount > 0 && (
            <span className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-bold text-amber-700 dark:text-amber-300">
              {affectedCount} need{affectedCount === 1 ? 's' : ''} review
            </span>
          )}
        </div>
        <span className="shrink-0 font-mono text-sm font-bold tabular-nums text-foreground">
          {formatTime(totalSeconds)}
        </span>
      </button>

      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-t border-stone/40 px-3 py-2">
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <p className="m-0 text-xs text-smoke">{timeSummary}</p>
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            {project && (
              <span className="inline-flex max-w-full items-center gap-1 rounded-full bg-warm-taupe px-2 py-0.5 text-xs font-semibold text-foreground">
                <span
                  className="size-2 shrink-0 rounded-full"
                  style={{ backgroundColor: project.color }}
                />
                <span className="min-w-0 truncate">{project.name}</span>
              </span>
            )}
            {entryTags.map((tag) => (
              <span
                key={tag.id}
                className="max-w-full truncate rounded-full border px-2 py-0.5 text-xs font-semibold"
                style={{ color: tag.color, borderColor: `${tag.color}55` }}
                title={tag.name}
              >
                {tag.name}
              </span>
            ))}
            {group.billable && (
              <span className="rounded-full bg-primary/15 px-1.5 py-0.5 text-xs font-bold text-primary">
                Billable
              </span>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={onResume}
          title="Resume this task"
          className="rounded-full border border-stone p-1.5 text-primary transition-colors hover:bg-warm-taupe disabled:cursor-not-allowed disabled:opacity-50"
          aria-label="Resume task"
        >
          <Play className="size-3.5" />
        </button>
      </div>
    </div>
  )
}

// ─── Shared day-grouped list ─────────────────────────────────────────────────
// Single source of truth for the day-grouped entry list shown by
// AllEntriesSection (all). Renders per-day headers (static in day view,
// collapsible otherwise) with collapsible ×N task groups, a desktop table and
// mobile cards.

function toLocalDateKey(iso: string): string {
  const d = new Date(iso)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// Column header shared by the entries table and the pinned running-now table.
function EntryTableHeader() {
  return (
    <TableHeader className="bg-warm-taupe/50 [&_tr]:border-b-0">
      <TableRow className="border-b-0 text-xs uppercase tracking-wide text-smoke hover:bg-transparent">
        <TableHead className="px-4 py-2.5 w-[44%] text-smoke font-medium">
          Task / Client / Tags
        </TableHead>
        <TableHead className="px-2 py-2.5 w-[6%] text-center text-smoke font-medium">
          Billable
        </TableHead>
        <TableHead className="px-2 py-2.5 w-[28%] text-center text-smoke font-medium">
          Time
        </TableHead>
        <TableHead className="px-2 py-2.5 w-[12%] text-right text-smoke font-medium">
          Duration
        </TableHead>
        <TableHead className="px-2 py-2.5 w-[10%]" />
      </TableRow>
    </TableHeader>
  )
}

export function DayGroupsList({
  groups,
  activeEntry,
  view,
  clients,
  projects,
  projectTasks,
  tags,
  currency,
  rateLookup,
  pending,
  pendingEntryIds,
  deletingEntryId,
  formatTime,
  expectedDailyHours = 8,
  isDayCollapsed,
  toggleDayGroup,
  isTaskGroupExpanded,
  toggleTaskGroup,
  onStartEdit,
  onUpdate,
  onResume,
  onDuplicate,
  onDelete,
}: {
  groups: DayGroup[]
  activeEntry?: TimeEntry
  view?: ViewMode
  clients: ClientItem[]
  projects: Project[]
  projectTasks: Array<{ id: string; projectId: string; name: string }>
  tags: SearchableItem[]
  currency: string
  rateLookup: (memberId: string, projectId?: string, dateIso?: string) => number
  pending: boolean
  pendingEntryIds?: Set<string>
  deletingEntryId?: string | null
  formatTime: (seconds: number) => string
  expectedDailyHours?: number
  isDayCollapsed: (dateKey: string) => boolean
  toggleDayGroup: (dateKey: string) => void
  isTaskGroupExpanded: (dateKey: string, groupKey: string) => boolean
  toggleTaskGroup: (dateKey: string, groupKey: string) => void
  onStartEdit: (entry: TimeEntry) => void
  onUpdate: (entryId: string, patch: InlinePatch) => void
  onResume: (entry: TimeEntry) => void
  onDuplicate: (id: string) => void
  onDelete: (id: string) => void
}) {
  // Mount only the layout that's actually visible — rendering both the table
  // and the card list (one hidden by CSS) doubled the rows held in the DOM.
  const { containerRef, isDesktop, isMeasured } = useIsDesktop<HTMLDivElement>()

  // Stable identities so the memoized rows/cards skip re-rendering when an
  // unrelated piece of dashboard state (timer inputs, pickers) changes —
  // the dashboard recreates these handlers on every render.
  const handleStartEdit = useStableCallback(onStartEdit)
  const handleUpdate = useStableCallback(onUpdate)
  const handleResume = useStableCallback(onResume)
  const handleDuplicate = useStableCallback(onDuplicate)
  const handleDelete = useStableCallback(onDelete)

  const visibleDateKeys = useMemo(
    () => groups.map((group) => group.dateKey),
    [groups],
  )
  const holidayByDate = useHolidays(visibleDateKeys)

  // The running entry is pinned as the first row(s) of the day group it
  // belongs to (falling back to the newest visible group). It stays visible
  // even when history filters hide everything else.
  const pinnedGroupKey = useMemo(() => {
    if (!activeEntry) return null
    const byDate = groups.find(
      (group) => group.dateKey === toLocalDateKey(activeEntry.startedAt),
    )
    if (byDate) return byDate.dateKey
    return groups.length > 0 ? groups[0].dateKey : null
  }, [activeEntry, groups])

  const renderActiveEntryRow = () => {
    if (!activeEntry) return null
    return (
      <EntryRow
        key={activeEntry.id}
        entry={activeEntry}
        clients={clients}
        projects={projects}
        projectTasks={projectTasks}
        tags={tags}
        pending={pending}
        isPending={pendingEntryIds?.has(activeEntry.id)}
        isDeleting={deletingEntryId === activeEntry.id}
        formatTime={formatTime}
        currency={currency}
        rateLookup={rateLookup}
        onStartEdit={handleStartEdit}
        onUpdate={handleUpdate}
        onResume={handleResume}
        onDuplicate={handleDuplicate}
        onDelete={handleDelete}
      />
    )
  }

  const renderActiveEntryCard = () => {
    if (!activeEntry) return null
    return (
      <EntryCard
        key={activeEntry.id}
        entry={activeEntry}
        projects={projects}
        tags={tags}
        currency={currency}
        rateLookup={rateLookup}
        pending={pending}
        isPending={pendingEntryIds?.has(activeEntry.id)}
        isDeleting={deletingEntryId === activeEntry.id}
        formatTime={formatTime}
        onStartEdit={handleStartEdit}
        onResume={handleResume}
        onDuplicate={handleDuplicate}
        onDelete={handleDelete}
      />
    )
  }

  // Until the container width is known, render only the measuring container.
  // Entries arrive with the SSR loader data, so choosing a layout from a
  // viewport guess here would render different markup than the server produced
  // and hydrate-mismatch. The measurement runs before paint, so this frame is
  // never visible.
  if (!isMeasured) {
    return (
      <div
        ref={containerRef}
        className="grid min-w-0 gap-3 bg-transparent sm:gap-4"
      />
    )
  }

  return (
    <div
      ref={containerRef}
      className="grid min-w-0 gap-3 bg-transparent sm:gap-4"
    >
      {/* No history at all — keep the running entry visible in its own table. */}
      {groups.length === 0 && activeEntry && (
        <div className="min-w-0 overflow-hidden rounded-xl border border-stone bg-eggshell">
          {isDesktop ? (
            <Table className="table-fixed">
              <EntryTableHeader />
              <TableBody className="[&_tr]:border-b-0">
                {renderActiveEntryRow()}
              </TableBody>
            </Table>
          ) : (
            <div className="grid min-w-0 gap-2 p-2.5">
              {renderActiveEntryCard()}
            </div>
          )}
        </div>
      )}

      {groups.map((group) => {
        const dayCollapsed = isDayCollapsed(group.dateKey)
        const isPinnedGroup = group.dateKey === pinnedGroupKey
        // The pinned running entry renders outside the task groups, so count
        // it separately — a day whose only entry is the running one shows
        // "1 entry", not "0 entries".
        const entryCount =
          group.taskGroups.reduce((n, tg) => n + tg.entries.length, 0) +
          (isPinnedGroup && activeEntry ? 1 : 0)
        return (
          <div
            key={group.dateKey}
            className="min-w-0 overflow-hidden rounded-xl border border-stone bg-eggshell"
          >
            {/* Day group header — static in day view, collapsible otherwise */}
            <DayGroupHeaderRow
              group={group}
              view={view}
              entryCount={entryCount}
              dayCollapsed={dayCollapsed}
              expectedDailyHours={expectedDailyHours}
              holidayName={holidayByDate.get(group.dateKey) ?? null}
              runningEntry={
                group.runningEntry ?? (isPinnedGroup ? activeEntry : null)
              }
              formatTime={formatTime}
              onToggle={() => toggleDayGroup(group.dateKey)}
            />

            {/* Expanded day content — always visible in day view */}
            {(view === 'day' || !dayCollapsed) && (
              <>
                {/* Desktop table */}
                {isDesktop && (
                  <div className="min-w-0">
                    <Table className="table-fixed">
                      <EntryTableHeader />
                      <TableBody className="[&_tr]:border-b-0">
                        {isPinnedGroup && activeEntry && renderActiveEntryRow()}
                        {group.taskGroups.map((taskGroup) => {
                          const isGrouped = taskGroup.entries.length > 1
                          const expanded = isTaskGroupExpanded(
                            group.dateKey,
                            taskGroup.key,
                          )

                          if (!isGrouped) {
                            const entry = taskGroup.entries[0]
                            return (
                              <EntryRow
                                key={entry.id}
                                entry={entry}
                                clients={clients}
                                projects={projects}
                                projectTasks={projectTasks}
                                tags={tags}
                                pending={pending}
                                isPending={pendingEntryIds?.has(entry.id)}
                                isDeleting={deletingEntryId === entry.id}
                                formatTime={formatTime}
                                currency={currency}
                                rateLookup={rateLookup}
                                onStartEdit={handleStartEdit}
                                onUpdate={handleUpdate}
                                onResume={handleResume}
                                onDuplicate={handleDuplicate}
                                onDelete={handleDelete}
                              />
                            )
                          }

                          return (
                            <Fragment key={taskGroup.key}>
                              <TaskGroupHeaderRow
                                key={`header-${taskGroup.key}`}
                                group={taskGroup}
                                projects={projects}
                                formatTime={formatTime}
                                isExpanded={expanded}
                                onToggle={() =>
                                  toggleTaskGroup(group.dateKey, taskGroup.key)
                                }
                                onResume={() =>
                                  handleResume(taskGroup.entries[0])
                                }
                              />
                              {expanded &&
                                taskGroup.entries.map((entry) => (
                                  <EntryRow
                                    key={entry.id}
                                    entry={entry}
                                    clients={clients}
                                    projects={projects}
                                    projectTasks={projectTasks}
                                    tags={tags}
                                    pending={pending}
                                    isPending={pendingEntryIds?.has(entry.id)}
                                    isDeleting={deletingEntryId === entry.id}
                                    formatTime={formatTime}
                                    isSubEntry
                                    currency={currency}
                                    rateLookup={rateLookup}
                                    onStartEdit={handleStartEdit}
                                    onUpdate={handleUpdate}
                                    onResume={handleResume}
                                    onDuplicate={handleDuplicate}
                                    onDelete={handleDelete}
                                  />
                                ))}
                            </Fragment>
                          )
                        })}
                      </TableBody>
                    </Table>
                  </div>
                )}

                {/* Mobile cards */}
                {!isDesktop && (
                  <div className="grid min-w-0 gap-2 p-2.5">
                    {isPinnedGroup && activeEntry && renderActiveEntryCard()}
                    {group.taskGroups.map((taskGroup) => {
                      const isGrouped = taskGroup.entries.length > 1
                      const expanded = isTaskGroupExpanded(
                        group.dateKey,
                        taskGroup.key,
                      )

                      if (!isGrouped) {
                        const entry = taskGroup.entries[0]
                        return (
                          <EntryCard
                            key={entry.id}
                            entry={entry}
                            projects={projects}
                            tags={tags}
                            currency={currency}
                            rateLookup={rateLookup}
                            pending={pending}
                            isPending={pendingEntryIds?.has(entry.id)}
                            isDeleting={deletingEntryId === entry.id}
                            formatTime={formatTime}
                            onStartEdit={handleStartEdit}
                            onResume={handleResume}
                            onDuplicate={handleDuplicate}
                            onDelete={handleDelete}
                          />
                        )
                      }

                      return (
                        <div
                          key={`group-${taskGroup.key}`}
                          className="grid min-w-0 gap-1.5"
                        >
                          <TaskGroupHeaderCard
                            group={taskGroup}
                            projects={projects}
                            tags={tags}
                            formatTime={formatTime}
                            isExpanded={expanded}
                            onToggle={() =>
                              toggleTaskGroup(group.dateKey, taskGroup.key)
                            }
                            onResume={() => handleResume(taskGroup.entries[0])}
                          />
                          {expanded &&
                            taskGroup.entries.map((entry) => (
                              <EntryCard
                                key={entry.id}
                                entry={entry}
                                projects={projects}
                                tags={tags}
                                currency={currency}
                                rateLookup={rateLookup}
                                pending={pending}
                                isPending={pendingEntryIds?.has(entry.id)}
                                isDeleting={deletingEntryId === entry.id}
                                formatTime={formatTime}
                                isSubEntry
                                onStartEdit={handleStartEdit}
                                onResume={handleResume}
                                onDuplicate={handleDuplicate}
                                onDelete={handleDelete}
                              />
                            ))}
                        </div>
                      )
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        )
      })}
    </div>
  )
}
